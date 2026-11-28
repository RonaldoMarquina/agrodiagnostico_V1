# Proposal

## Why

En la pestaña de Seguridad de «Mi cuenta» (`/cuenta`), actualmente el cambio de contraseña revoca las sesiones en PostgreSQL pero no limpia las cookies ni cierra de inmediato la sesión local del navegador, no existe una acción para cerrar sesión en todos los dispositivos ante pérdida o uso en un teléfono compartido, ni un flujo de auto-eliminación de cuenta que elimine los datos personales y fotografías privadas del usuario en todos los microservicios. Incorporar estas tres capacidades cierra brechas clave de seguridad, privacidad y control de cuenta antes de abrir AgroDiagnóstico a usuarios reales en producción.

## What Changes

- **Cierre de sesión inmediato tras cambio de contraseña (#1)**: `PUT /api/v1/profile/password` continúa revocando todas las `refresh_sessions` activas en PostgreSQL y registrando `PASSWORD_CHANGED`, y ahora además limpia las cookies de sesión (`__Secure-agro_refresh` y `csrf_token`). En el cliente web (`/cuenta`), tras un cambio exitoso se limpia la sesión en memoria y la cola offline local y se redirige a `/login` con un aviso claro solicitando iniciar sesión nuevamente.
- **Cerrar sesión en todos los dispositivos (#3)**: nuevo endpoint `POST /api/v1/auth/logout-all` en `services/identity` que exige token Bearer de usuario válido y `Origin` permitido, revoca atómicamente todas las `refresh_sessions` activas del usuario en PostgreSQL, registra el evento inmutable `LOGOUT_ALL` en `audit_logs`, limpia las cookies del dispositivo actual y responde `204 No Content`. Se expone en la pestaña *Seguridad* de `/cuenta` con confirmación explícita.
- **Eliminación voluntaria de cuenta con borrado completo por evento (#4)**:
  - Nuevo endpoint `POST /api/v1/profile/delete` en `services/identity` que exige `UserBearer`, `Origin` permitido, `current_password` verificada con Argon2id y confirmación explícita (`confirmation: "ELIMINAR"`).
  - Bloquea con `409 LAST_ADMIN_CANNOT_DELETE` si el solicitante es el último administrador `ACTIVE`.
  - En una sola transacción en `identity`: anonimiza PII del usuario (`email` sintético único no reutilizable, `display_name` neutro, `phone_number = NULL`, `phone_verified_at = NULL`, `password_hash` inutilizable, `status = "DELETED"`, `deleted_at = NOW()`), revoca todas sus `refresh_sessions` y `password_recovery_tokens`, registra `USER_DELETED` en `audit_logs` (conservando la inmutabilidad append-only) e inserta el evento versionado `UserAccountDeleted` v1 en la nueva tabla `identity_outbox`. Limpia cookies y devuelve `204 No Content`.
  - Se impide que un administrador reactive o bloquee una cuenta en estado `DELETED` (`409 ACCOUNT_DELETED`).
  - Nuevo publicador outbox en `services/identity` (`identity-publisher`) con usuario RabbitMQ dedicado de mínimos privilegios (`rabbit_identity`) que publica `UserAccountDeleted` v1 (`identity.user-deleted.v1`) con confirmaciones de publicación y `mandatory=True`.
  - Nuevo contrato de evento `contracts/events/UserAccountDeleted.v1.schema.json`, actualización de `contracts/events/routing.json`, `contracts/openapi/identity.openapi.json`, `contracts/schemas/common.schema.json`, `infra/rabbitmq/bootstrap.py` y nuevo ADR (`docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md`).
  - Consumidores idempotentes con deduplicación en inbox:
    - `services/diagnosis` (`diagnosis.user-deleted.v1` + `.dlq`): elimina las fotografías privadas en S3 (`S3StorageAdapter.delete_object`, idempotente) y borra los registros de diagnósticos, feedback, idempotencia e intenciones de carga del propietario en PostgreSQL, registrando auditoría operativa `USER_DATA_PURGED` sin PII.
    - `services/notification` (`notification.user-deleted.v1` + `.dlq`): borra todas las notificaciones, intentos de entrega y preferencias del propietario en PostgreSQL.
  - En el cliente web (`/cuenta` → pestaña *Seguridad*), nueva sección «Zona de peligro» con modal de confirmación que exige contraseña actual y escribir `ELIMINAR`, limpia sesión + cola offline y redirige a `/login` con confirmación clara.

## Capabilities

### New Capabilities
<!-- Ninguna capacidad raíz nueva; el comportamiento extiende las capacidades existentes del dominio. -->

### Modified Capabilities
- `user-authentication-and-sessions`: añadir `POST /api/v1/auth/logout-all` para revocar todas las sesiones activas del usuario y limpiar cookies, y rechazar autenticación/refresh sobre cuentas en estado `DELETED`.
- `user-profile-and-password-management`: limpiar cookies en `PUT /api/v1/profile/password` y añadir `POST /api/v1/profile/delete` con verificación de contraseña, confirmación explícita, guardia de último administrador, anonimización de PII y emisión transaccional de `UserAccountDeleted` v1.
- `role-authorization-and-user-administration`: incluir los eventos normativos `LOGOUT_ALL` y `USER_DELETED` en `audit_logs` y rechazar con `409 ACCOUNT_DELETED` intentos administrativos de activar o bloquear cuentas ya eliminadas.
- `diagnosis-lifecycle-and-idempotency`: consumir idempotentemente `UserAccountDeleted` v1 para purgar diagnósticos, metadatos relacionados y fotografías privadas en S3 del usuario eliminado con auditoría operativa sin PII.
- `user-notifications-and-delivery`: consumir idempotentemente `UserAccountDeleted` v1 para purgar avisos internos, intentos de entrega y preferencias de correo del usuario eliminado.
- `web-client-and-offline-queue`: cerrar sesión local y redirigir a `/login` tras cambio de contraseña, ofrecer «Cerrar sesión en todos los dispositivos» y «Eliminar mi cuenta» (Zona de peligro con contraseña + confirmación `ELIMINAR`) en `/cuenta`, limpiando cola offline local.

## Impact

- **Contratos y ADR**: `docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md`, `docs/adr/README.md`, `contracts/openapi/identity.openapi.json`, `contracts/schemas/common.schema.json`, `contracts/events/UserAccountDeleted.v1.schema.json`, `contracts/events/routing.json`.
- **Servicios backend**:
  - `services/identity/`: nueva migración `0005` (`deleted_at` en `users` + tabla `identity_outbox`), dependencia `pika`, módulo outbox/publisher (`identity-publisher`), endpoints `POST /api/v1/auth/logout-all`, `POST /api/v1/profile/delete`, limpieza de cookies en `PUT /api/v1/profile/password`, guardia `ACCOUNT_DELETED` en `admin.py`.
  - `services/diagnosis/`: consumidor adicional para `diagnosis.user-deleted.v1` + borrado S3/DB idempotente en `diagnosis-consumer`.
  - `services/notification/`: migración menor para permitir `diagnosis_id` nullable en `notification_inbox` (o soporte de eventos sin diagnóstico), consumidor adicional para `notification.user-deleted.v1` en `notification-consumer`.
- **Infraestructura local**: `scripts/prepare_local.py` (`rabbit_identity_password`), `infra/rabbitmq/bootstrap.py` (usuario `rabbit_identity`, colas `diagnosis.user-deleted.v1`, `notification.user-deleted.v1` y sus DLQs), `docker-compose.yml` (servicio `identity-publisher` y secreto `rabbit_identity_password`), `infra/nginx/default.conf` (rutas `/api/v1/auth/` y `/api/v1/profile` ya proxied a `identity`).
- **Frontend**: `frontend/src/shared/api/endpoints/auth.ts`, `frontend/src/features/account/AccountPage.tsx`, `frontend/src/features/auth/LoginPage.tsx`, `frontend/src/shared/messages/errorCatalog.ts`, pruebas Vitest.
