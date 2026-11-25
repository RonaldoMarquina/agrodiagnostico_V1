# Spec Delta

## MODIFIED Requirements

### Requirement: ENV-01 Arranque integrado conservando la base existente
El entorno SHALL iniciar la aplicación web SPA de AgroDiagnóstico V1.2, Identity, Diagnosis, AI Inference, Notification, PostgreSQL, RabbitMQ, Redis, almacenamiento S3 y Nginx mediante Docker Compose y configuración local documentada. SHALL conservar estructura y auditoría existentes, funcionar en CPU y no requerir GPU, pesos, correo, Cloudflare ni servicios opcionales. Nginx SHALL entregar la SPA con soporte de enrutamiento de cliente (`try_files $uri $uri/ /index.html;`) y aislamiento de activos compilados bajo `/assets/` sin relajar el bloqueo `404` sobre `/internal`, `/health`, `/ai` ni sobre rutas `/api/*` no contratadas.

#### Scenario: Entorno limpio
- **WHEN** se prepara configuración local según documentación y se construye e inicia el proyecto con volúmenes nuevos
- **THEN** los servicios persistentes alcanzan estado saludable dentro del timeout documentado, los inicializadores terminan con código 0 y Nginx entrega la aplicación web SPA en `/` junto con sus activos en `/assets/` manteniendo el despliegue local sin exigir servicios opcionales

#### Scenario: Configuración incompleta
- **WHEN** falta una variable obligatoria para conectar un servicio
- **THEN** el arranque falla con el nombre de la variable y código distinto de cero sin mostrar valores secretos ni usar credenciales implícitas de producción

#### Scenario: Enrutamiento SPA sin relajar fronteras internas
- **WHEN** un navegador solicita una ruta directa de la SPA (como `/login`, `/inicio` o `/admin/modelos`) y simultáneamente se intenta acceder a `/internal/*`, `/health/*`, `/ai`, `/api/v1/no-existe` o a un activo inexistente bajo `/assets/`
- **THEN** Nginx entrega `/index.html` con estado `200` para las rutas válidas de la SPA y mantiene `404` para `/internal/*`, `/health/*`, `/ai`, `/api/*` no contratadas y activos inexistentes bajo `/assets/`
