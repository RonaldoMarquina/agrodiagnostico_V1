# ADR-0022: Despliegue en producción sobre AWS EC2, Cloudflare Full (strict) y Cloudflare R2

- **Estado:** Aceptado
- **Fecha:** 2026-12-04
- **Dominio productivo:** `https://agrodiagnostico.tech`

## Contexto

AgroDiagnóstico V1 cerró su núcleo funcional (Identity con verificación de correo Brevo y Google OIDC, Diagnosis con catálogo versionado y control de publicación auditado, AI Inference real v1.5.0 EfficientNet-B0 `soup_b0_r13`, Notification y el asistente desacoplado AgroBot con Gemini) y requiere desplegarse públicamente bajo `https://agrodiagnostico.tech` respetando las invariantes de seguridad y operación del proyecto:

1. Dominio real detrás de Cloudflare como DNS y proxy naranja.
2. HTTPS extremo a extremo en modo **Full (strict)** con certificado válido en el origen (Cloudflare Origin CA).
3. Sin caché de `/api/v1/*`, rutas internas ni fotografías privadas; caché inmutable para estáticos `/assets/*`.
4. Almacenamiento de fotografías en objetos privados fuera de PostgreSQL y sin exponer puertos de bases de datos, colas ni servicios internos.
5. Presupuesto acotado y operación reproducible en un solo nodo administrable.

## Decisión

Se adopta la siguiente topología de producción declarada en [docker-compose.prod.yml](../../docker-compose.prod.yml) e [infra/nginx/prod.conf](../../infra/nginx/prod.conf):

1. **Cómputo único:** Instancia AWS EC2 `m7i-flex.large` elegible Free Tier (`us-east-1`, Ubuntu 24.04 LTS x86_64, 2 vCPU, 8 GiB RAM + 4 GiB swap en disco, volumen EBS `gp3` cifrado de 30 GiB) ejecutando los 16 contenedores permanentes con `restart: unless-stopped` y rotación de logs JSON (`10m × 3`).
2. **Almacenamiento privado de imágenes en Cloudflare R2:** Se desactivan los contenedores locales `s3` (SeaweedFS) y `s3-bootstrap` mediante perfil `local-s3`. `diagnosis` y `diagnosis-consumer` se conectan por HTTPS saliente (red `edge`) al bucket privado de Cloudflare R2 (`S3_REGION=auto`, `addressing_style=path`, `request_checksum_calculation=when_required`, `response_checksum_validation=when_required`). Ninguna imagen es pública; el acceso continúa mediado por autorización de `diagnosis` (con auditoría `ADMIN_VIEW_DIAGNOSIS_IMAGE` en administración y 404 genérico para ajenos).
3. **Borde TLS y Nginx:** Solo los puertos `80` y `443` del contenedor `nginx` quedan abiertos al exterior (restringidos en AWS Security Group a los rangos IPv4 oficiales de Cloudflare, más `22` restringido a la IP del operador). Nginx termina TLS 1.2/1.3 con certificado **Cloudflare Origin CA**, redirige HTTP y `www.agrodiagnostico.tech` a `https://agrodiagnostico.tech`, bloquea `/internal`, `/health` y `/ai`, aplica HSTS/CSP/Permissions-Policy y marca `/assets/*` como `public, max-age=31536000, immutable`.
4. **Entorno de ejecución `APP_ENV=production`:** Los 4 servicios núcleo (`identity`, `diagnosis`, `ai_inference`, `notification`) validan explícitamente `APP_ENV in {"local", "production"}`, preservando la doble guardia que impide la inferencia simulada fuera de `APP_ENV=test`.
5. **Respaldos de PostgreSQL:** [scripts/backup_postgres_prod.sh](../../scripts/backup_postgres_prod.sh) genera respaldos diarios comprimidos de las 4 bases (`identity`, `diagnosis`, `ai_inference`, `notification`) con permisos `0600` y retención de 14 días.

## Consecuencias

### Positivas
- Elimina el consumo de RAM y disco de SeaweedFS en la instancia EC2 y desacopla la durabilidad de las fotografías del volumen EBS.
- Cumple íntegramente los controles de borde Cloudflare (`CF-01` a `CF-06`): HTTPS Full (strict), `no-store` en APIs y fotos privadas, caché de estáticos `/assets/*` y bloqueo de rutas internas.
- Mantiene intacto el perfil local (`docker-compose.yml` + `.env`) sin romper pruebas ni CI.

### Riesgos y mitigaciones
- **Dependencia de red saliente a R2:** Un corte temporal de R2 no corrompe PostgreSQL; `diagnosis` responde error controlado sin confirmar registros huérfanos.
- **Un solo nodo EC2:** El volumen `postgres_data` y el modelo v1.5.0 viven en la instancia; se mitiga con el respaldo diario automático de PostgreSQL y la posibilidad de sincronizar los `.sql.gz` hacia un bucket privado secundario de R2.
- **Protección de secretos:** `.env.prod`, `.local/persistence/*` y `.local/certs/*` permanecen fuera de Git con permisos `0600`/`0700`.
