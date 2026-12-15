#!/usr/bin/env bash
# Desde la raíz del proyecto. Solo red interna y datos sintéticos.
set -euo pipefail
test -s frontend/dist/index.html
tmp=$(mktemp -d)
net="agro-scale-$(basename "$tmp" | tr . -)"
ids=()
cleanup() {
  if (( $? != 0 )); then for cid in "${ids[@]}"; do docker logs --tail 3 "$cid" 2>&1; done; fi
  if (( ${#ids[@]} )); then docker rm -f "${ids[@]}" >/dev/null || true; fi
  docker network rm "$net" >/dev/null || true
  rm -f "$tmp/default.conf"
  rmdir "$tmp"
}
docker network create --internal "$net" >/dev/null
trap cleanup EXIT
start() {
  local alias=$1 id
  shift
  id=$(docker run -d --network "$net" --network-alias "$alias" "$@")
  ids+=("$id")
}
nginx=agrodiagnostico-v1-nginx:latest
identity=agrodiagnostico-v1-identity:latest
start db -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
pg=${ids[0]}
for i in 1 2; do
  start "web$i" -v "$PWD/frontend/dist:/usr/share/nginx/html:ro" "$nginx" sh -c 'printf "server { listen 80; root /usr/share/nginx/html; }" >/etc/nginx/conf.d/default.conf && exec nginx -g "daemon off;"'
  start "api$i" -v "$PWD/services/identity/app:/service/app:ro" "$identity" python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
done
cat > "$tmp/default.conf" <<'NGINX'
upstream web { server web1:80; server web2:80; }
upstream api { server api1:8000; server api2:8000; }
server {
  listen 80;
  add_header X-Replica $upstream_addr always;
  location / { proxy_pass http://web; }
  location /api/ { proxy_pass http://api; }
}
NGINX
start edge -v "$tmp/default.conf:/etc/nginx/conf.d/default.conf:ro" "$nginx"
docker run --rm -i --network "$net" "$identity" python - <<'PY'
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from collections import Counter
from time import sleep
import json
for replica in ['api1','api2']:
    for attempt in range(30):
        try:
            with urlopen('http://'+replica+':8000/api/v1/auth/providers',timeout=2) as response:
                assert response.status==200
            break
        except OSError:
            if attempt==29: raise
            sleep(.5)
for path in ['/',  '/api/v1/auth/providers']:
    def read(_):
        with urlopen('http://edge'+path,timeout=5) as res:
            data=res.read()
            assert res.status == 200
            if path=='/':
                assert b'/assets/' in data
            else:
                assert 'google_enabled' in json.loads(data)
            return res.headers['X-Replica']
    for attempt in range(30):
        try:
            read(0)
            break
        except OSError:
            sleep(.5)
    with ThreadPoolExecutor(12) as pool:
        counts=Counter(pool.map(read,range(240)))
    assert len(counts)==2 and all(k and ',' not in k for k in counts),counts
    print(path,'200 OK, requests per replica:', sorted(counts.values()))
PY
sql() { docker exec -i "$pg" psql -X -U postgres -v ON_ERROR_STOP=1 -At "$@"; }
sql <<'SQL'
CREATE TABLE history(id bigint generated always as identity primary key,owner_id int not null,deleted_at timestamptz,created_at timestamptz default clock_timestamp());
INSERT INTO history(owner_id) SELECT i%1000 FROM generate_series(1,100000) i;
CREATE INDEX ix_diagnoses_owner_keyset ON history(owner_id,deleted_at,created_at,id);
ANALYZE history;
SELECT version();
EXPLAIN ANALYZE SELECT id FROM history WHERE owner_id=42 AND deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 20;
SQL
docker exec -i "$pg" sh -c 'cat >/tmp/history.sql' <<'SQL'
\set owner random(0,999)
BEGIN;
INSERT INTO history(owner_id) VALUES (:owner);
SELECT id FROM history WHERE owner_id=:owner AND deleted_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 20;
COMMIT;
SQL
for clients in 1 8 32; do
  docker exec "$pg" pgbench -U postgres -n -c "$clients" -j 1 -t 500 -f /tmp/history.sql postgres
done
count=$(sql -c 'SELECT count(*) FROM history')
echo "rows=$count"
test "$count" = 120500
