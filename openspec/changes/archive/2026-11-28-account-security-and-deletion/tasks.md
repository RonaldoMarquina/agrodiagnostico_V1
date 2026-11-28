# Tasks

## 1. ADR y contratos de interfaz y eventos

- [x] 1.1 Redactar `docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md` y registrarlo en `docs/adr/README.md`, verificando trazabilidad de decisiones de anonimización, outbox en Identity y purga asíncrona.
- [x] 1.2 Actualizar `contracts/schemas/common.schema.json` (estado `DELETED` y esquema `AccountDeleteRequest`), `contracts/openapi/identity.openapi.json` (`POST /api/v1/auth/logout-all`, `POST /api/v1/profile/delete`, `409 ACCOUNT_DELETED` en admin, limpieza de cookies en `PUT /api/v1/profile/password`), crear `contracts/events/UserAccountDeleted.v1.schema.json` y actualizar `contracts/events/routing.json`; verificar ejecutando `bash scripts/check_contracts.sh` con 0 fallos.

## 2. Backend `services/identity` (logout-all, cookie clear, delete account, outbox)

- [x] 2.1 Añadir `pika` a `services/identity/pyproject.toml` y `uv.lock`, añadir `User.deleted_at` y modelo `IdentityOutbox` en `services/identity/app/domain/models.py` y crear la migración reversible `services/identity/migrations/versions/0005_account_security_and_outbox.py`; verificar upgrade/downgrade en pruebas de migración.
- [x] 2.2 Implementar limpieza de cookies en `PUT /api/v1/profile/password`, endpoint `POST /api/v1/auth/logout-all` (`LOGOUT_ALL` auditado, revocación masiva, cookies limpiadas, `204`), endpoint `POST /api/v1/profile/delete` (verificación contraseña + `confirmation == "ELIMINAR"`, guardia `409 LAST_ADMIN_CANNOT_DELETE`, anonimización PII + `status = "DELETED"`, revocación sesiones/tokens recuperación, auditoría `USER_DELETED`, inserción atómica de `UserAccountDeleted` v1 en `identity_outbox`, limpieza de cookies, `204`) y guardia `409 ACCOUNT_DELETED` en `admin.py`; verificar con pruebas positivas y negativas en `services/identity/tests/test_account_security.py`.
- [x] 2.3 Implementar `services/identity/app/infrastructure/outbox.py` y `services/identity/app/publisher.py` (claim atómico con `FOR UPDATE SKIP LOCKED`, publisher confirms + `mandatory=True`, manejo de señales y readiness), verificando publicación y tolerancia a reintentos en pruebas unitarias de `services/identity`.

## 3. Topología RabbitMQ, `services/diagnosis` y `services/notification`

- [x] 3.1 Actualizar `scripts/prepare_local.py` (`rabbit_identity_password`), `infra/rabbitmq/bootstrap.py` (usuario `rabbit_identity` de mínimos privilegios, colas `diagnosis.user-deleted.v1`, `notification.user-deleted.v1` y sus DLQs, permisos ampliados de lectura para `rabbit_diagnosis` y `rabbit_notification`) y `docker-compose.yml` (servicio `identity-publisher` y secreto `rabbit_identity_password`); verificar ejecutando `python3 scripts/prepare_local.py` sin alterar secretos previos.
- [x] 3.2 Implementar validación y consumidor `UserAccountDeleted` v1 en `services/diagnosis` (borrado idempotente de objetos S3, borrado atómico de diagnósticos/feedback/idempotencia/intenciones, inbox dedupe `diagnosis-user-deleted`, auditoría `USER_DATA_PURGED` sin PII, sin ACK ante error transitorio S3) conectado a `diagnosis-consumer`; verificar con pruebas unitarias positivas, redelivery idempotente y fallo transitorio de S3 en `services/diagnosis/tests/`.
- [x] 3.3 Crear migración reversible `services/notification/migrations/versions/0003_nullable_inbox_diagnosis_id.py`, actualizar `NotificationInbox.diagnosis_id` nullable e implementar consumidor idempotente `UserAccountDeleted` v1 en `services/notification` (borrado atómico de notificaciones, intentos de entrega y preferencias, inbox dedupe `notification-user-deleted`) conectado a `notification-consumer`; verificar con pruebas unitarias en `services/notification/tests/`.

## 4. Frontend (`/cuenta` Seguridad y `/login`)

- [x] 4.1 Extender `frontend/src/shared/api/endpoints/auth.ts` (`logoutAll`, `deleteAccount`), `frontend/src/shared/messages/errorCatalog.ts` (`LAST_ADMIN_CANNOT_DELETE`, `ACCOUNT_DELETED`), `frontend/src/features/auth/LoginPage.tsx` (mostrar aviso de navegación `location.state?.notice`) y `frontend/src/features/account/AccountPage.tsx` (cerrar sesión local + cola offline y redirigir a `/login` tras cambio de contraseña; tarjeta «Sesiones activas» con confirmación; sección «Zona de peligro» con contraseña actual + confirmación exacta `ELIMINAR`); verificar con `npm --prefix frontend run lint && typecheck && test && build` y nuevas pruebas en `frontend/tests/AccountAndHelp.test.tsx`.

## 5. Verificación integrada en entorno Docker Compose en vivo

- [x] 5.1 Reconstruir y reiniciar servicios afectados (`rabbit-bootstrap`, `identity-migrate`, `identity`, `identity-publisher`, `diagnosis-consumer`, `notification-migrate`, `notification-consumer`, `nginx`) y ejecutar verificación E2E en vivo comprobando: cambio de contraseña (revoca refresh y limpia cookies), `logout-all` (revoca dos sesiones concurrentes), y auto-eliminación de cuenta (anonimiza en `identity`, purga diagnóstico + foto en S3 en `diagnosis` y borra avisos/preferencias en `notification`, bloqueando login posterior).
