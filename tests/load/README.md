# Pruebas de Carga con k6 — AgroDiagnóstico V1

Este directorio contiene la suite reproducible de pruebas de carga en **k6** alineada con [docs/TESTING.md](../../docs/TESTING.md).

## Escenarios cubiertos (`agrodiagnostico_load.js`)

1. **`public_edge_cdn` (hasta 40 VUs):**
   - `GET /` (SPA HTML servido por Nginx + Cloudflare).
   - `GET /assets/<bundle>.js` (descubierto dinámicamente, verificando `Cache-Control: immutable` y tasa `CF-Cache-Status: HIT`).
   - `GET /api/v1/auth/providers` (API pública `identity`, verificando `Cache-Control: private, no-store`).
   - `GET /internal/diagnoses` (guardia de borde: debe devolver `404`).
2. **`authenticated_api_read` (hasta 60 VUs; pico combinado de 100 VUs concurrentes):**
   - Autenticación única en `setup()` vía `POST /api/v1/auth/login` (o `K6_AUTH_TOKEN`).
   - `GET /api/v1/profile` (`identity`).
   - `GET /api/v1/crops` y `GET /api/v1/crops/POTATO/problems` (`diagnosis`).
   - `GET /api/v1/diagnoses?limit=20` (`diagnosis`, paginación *keyset* con cursor HMAC).
   - `GET /api/v1/notifications?limit=20` y `GET /api/v1/notifications/unread-count` (`notification`).
   - `GET /api/v1/diagnoses/00000000-0000-4000-8000-000000000000` (seguridad bajo carga: `404` genérico).

## Umbrales (`thresholds`)

| Métrica | Umbral | Referencia |
| --- | --- | --- |
| `api_sync_duration` | `p(95) < 500 ms` | Meta de API síncrona en `docs/TESTING.md` |
| `cdn_asset_duration` | `p(95) < 300 ms` | Entrega de activos versionados en borde CDN |
| `http_req_failed` | `< 1%` | Tasa de fallos inesperados |
| `checks` | `> 99%` | Aserciones funcionales y de seguridad |
| `api_no_store_rate` | `100%` | Cero caché compartida en APIs privadas (`CF-05`) |

## Ejecución reproducible con Docker (sin instalación global)

```bash
mkdir -p .local/k6-results
docker run --rm \
  -v "$(pwd)/tests/load:/scripts:ro" \
  -v "$(pwd)/.local/k6-results:/results" \
  -e K6_BASE_URL="https://agrodiagnostico.tech" \
  -e K6_PROFILE="standard" \
  -e K6_TEST_EMAIL="tu-correo@ejemplo.com" \
  -e K6_TEST_PASSWORD="tu-password" \
  -e K6_SUMMARY_OUT="/results/k6-summary.json" \
  grafana/k6:latest run /scripts/agrodiagnostico_load.js
```

Para una verificación corta (`30 s`, 10 VUs), usar `-e K6_PROFILE="smoke"`.

Los JSON originales conservan el umbral filtrado por respuesta esperada. La métrica global http_req_failed registró cero errores y ahora se evalúa sin ese filtro. Los 404 previstos se declaran expresamente.

## Escalabilidad local, 14 de diciembre de 2026

Desde la raíz del proyecto con Docker y Node, preparar las imágenes y el frontend antes de ejecutar la prueba en red interna sin publicar puertos.

```bash
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend run build
docker build -t agrodiagnostico-v1-identity:latest -f services/identity/Dockerfile .
docker build -t agrodiagnostico-v1-nginx:latest -f infra/docker/frontend.Dockerfile .
bash tests/load/scale.sh
```

[Resultados locales](../../docs/evidence/scale-local.txt) con código bdf42de e imágenes locales. Nginx repartió 240 consultas de portada (113 y 127) y 240 de proveedores públicos de Identity (120 y 120) entre dos réplicas por componente. Se verificaron contenido y estado con 12 clientes tras esperar a ambas API. Esto mide distribución en un host, sin comparar rendimiento con una réplica.

PostgreSQL 16.15 partió de 100 000 filas sintéticas en una tabla simplificada que reproduce el índice del historial de Diagnosis. Cada transacción inserta una fila y consulta las últimas 20 del propietario. El plan usó el índice. Con 1, 8 y 32 clientes se confirmaron 500, 4 000 y 16 000 transacciones sin errores. El recuento final fue 120 500. El ensayo no mide replicación ni capacidad de EC2.

[Dos pruebas adicionales](../../docs/evidence/policy-local.txt) con modelos de Diagnosis y PostgreSQL desechable verificaron la finalización concurrente con la activación y el retiro de políticas. Para reproducirlas usar `bash scripts/check_policy_concurrency_pg.sh` con el entorno Python 3.12 de Diagnosis instalado.
