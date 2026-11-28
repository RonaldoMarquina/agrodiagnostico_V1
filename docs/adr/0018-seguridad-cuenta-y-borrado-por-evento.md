# ADR-0018 · Seguridad de cuenta, cierre global de sesiones y borrado completo por evento

- **Estado:** Aceptada
- **Fecha:** 2026-11-27
- **Cambio OpenSpec:** `account-security-and-deletion`

## Contexto

En «Mi cuenta» (`/cuenta`), los usuarios podían cambiar su contraseña (revocando sesiones de refresco en PostgreSQL), pero:
1. `PUT /api/v1/profile/password` no limpiaba las cookies de sesión ni cerraba de inmediato la sesión local del navegador.
2. No existía un mecanismo para cerrar sesión en todos los dispositivos (`logout-all`) ante extravío o uso en un equipo compartido.
3. No existía un flujo de auto-eliminación de cuenta que borrara datos personales, diagnósticos, fotografías privadas en S3 y notificaciones respetando la propiedad estricta de datos de cada microservicio y la inmutabilidad de `audit_logs`.

## Decisiones

### D1. Limpieza de cookies en cambio de contraseña y cierre global `POST /api/v1/auth/logout-all`
- `PUT /api/v1/profile/password` conserva la revocación atómica de todas las `refresh_sessions` activas y la auditoría `PASSWORD_CHANGED`, y además expira `__Secure-agro_refresh` y `csrf_token` (`Max-Age=0`) en la respuesta. El frontend limpia su estado en memoria y la cola offline local y redirige a `/login`.
- `POST /api/v1/auth/logout-all` exige `UserBearer` válido y `Origin` permitido, revoca atómicamente todas las `refresh_sessions` activas del usuario en PostgreSQL, inserta `LOGOUT_ALL` en `audit_logs`, limpia cookies y responde `204 No Content`.

### D2. Auto-eliminación de cuenta (`POST /api/v1/profile/delete`) con anonimización PII y guardia de último administrador
- Exige `UserBearer`, `Origin` permitido, `current_password` verificada con Argon2id y `confirmation: "ELIMINAR"`.
- Si el solicitante tiene rol `ADMIN` y es el último administrador `ACTIVE` (comprobado con bloqueo en PostgreSQL), la solicitud se rechaza con `409 LAST_ADMIN_CANNOT_DELETE`.
- Para preservar el trigger inmutable append-only de `audit_logs` (cuya FK `user_id` tiene `ON DELETE SET NULL`), la fila `users` se anonimiza en lugar de borrarse físicamente: `status = 'DELETED'`, `deleted_at = NOW()`, `email = 'deleted-<uuid>@deleted.invalid'`, `display_name = 'Usuario eliminado'`, `phone_number = NULL`, `phone_verified_at = NULL`, `password_hash = '!DELETED!'`. Esto libera inmediatamente el correo y teléfono reales y bloquea cualquier login, refresh, recuperación o reactivación administrativa (`409 ACCOUNT_DELETED`).

### D3. Outbox transaccional en `identity` y evento `UserAccountDeleted` v1
- En la misma transacción que anonimiza al usuario, revoca sesiones/tokens de recuperación y audita `USER_DELETED`, `identity` inserta el evento `UserAccountDeleted` v1 (`routing_key: identity.user-deleted.v1`, payload mínimo `{user_id, deleted_at}` sin PII ni secretos) en `identity_outbox`.
- Un publicador dedicado (`identity-publisher`) con credenciales RabbitMQ de mínimos privilegios (`rabbit_identity`: solo `write` sobre `agrodiagnostico.events`) entrega el evento con `confirm_delivery()` y `mandatory=True`.

### D4. Purga asíncrona e idempotente en `diagnosis` y `notification`
- `diagnosis-consumer` consume `diagnosis.user-deleted.v1` (+ `.dlq`): elimina primero todos los objetos privados del usuario en S3 mediante `S3StorageAdapter.delete_object` (idempotente) y solo tras éxito elimina atómicamente diagnósticos (incluidos tombstones), feedback, llaves de idempotencia e intenciones de carga en PostgreSQL junto con `DiagnosisInbox` (`diagnosis-user-deleted`) y la auditoría operativa `USER_DATA_PURGED` sin PII antes de emitir ACK. Ante fallo transitorio de S3 no confirma ni emite ACK.
- `notification-consumer` consume `notification.user-deleted.v1` (+ `.dlq`): elimina atómicamente avisos internos (en cascada intentos de entrega) y preferencias del propietario junto con `NotificationInbox` (`notification-user-deleted`, con `diagnosis_id` nullable) antes de emitir ACK.

## Consecuencias

- Cero acceso cruzado entre bases de datos ni llamadas síncronas acopladas entre `identity`, `diagnosis` y `notification`.
- La eliminación es permanente y tolera indisponibilidad transitoria de RabbitMQ, S3 o consumidores sin perder la orden de purga.
- Requiere nueva migración en `identity` (`identity_0005`), migración menor en `notification` (`notification_0002`), secreto `rabbit_identity_password` en `scripts/prepare_local.py` y servicio `identity-publisher` en `docker-compose.yml`.
