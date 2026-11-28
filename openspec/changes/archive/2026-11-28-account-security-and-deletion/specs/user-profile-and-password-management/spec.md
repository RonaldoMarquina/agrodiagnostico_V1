# Spec Delta

## MODIFIED Requirements

### Requirement: Cambio autenticado de contraseña con revocación de sesiones
El sistema SHALL permitir al usuario autenticado cambiar su contraseña mediante el endpoint `PUT /api/v1/profile/password`. La solicitud SHALL requerir un token de acceso válido (`UserBearer`) y un cuerpo JSON con la contraseña actual (`current_password`) y la nueva contraseña (`new_password`) de entre 12 y 128 caracteres. El sistema SHALL verificar que la contraseña actual sea correcta contra el hash Argon2id; de no coincidir, SHALL rechazar la solicitud con código 400 o 401 genérico `INVALID_CREDENTIALS`. Ante una solicitud válida, el sistema SHALL calcular el nuevo hash Argon2id, persistirlo, revocar atómicamente en PostgreSQL todas las refresh sessions activas del usuario (`revoked_at = NOW()`), registrar el evento en `audit_logs`, limpiar las cookies de sesión (`__Secure-agro_refresh` y `csrf_token` con `Max-Age=0`) en la respuesta y responder con código 200.

#### Scenario: Cambio de contraseña exitoso con revocación de sesiones
- **WHEN** un usuario autenticado envía su contraseña actual correcta y una nueva contraseña válida que cumple las políticas
- **THEN** el sistema actualiza el hash Argon2id en PostgreSQL, revoca todas sus refresh sessions activas, registra la auditoría inmutable, limpia las cookies de sesión en la respuesta y responde 200

#### Scenario: Contraseña actual incorrecta
- **WHEN** un usuario autenticado envía una contraseña actual que no coincide con su hash registrado
- **THEN** el sistema rechaza la solicitud con código de error de credenciales inválidas y mantiene inalteradas la contraseña y las sesiones

## ADDED Requirements

### Requirement: Eliminación voluntaria de cuenta con anonimización de PII y emisión de evento
El sistema SHALL permitir al usuario autenticado eliminar permanentemente su propia cuenta mediante `POST /api/v1/profile/delete`. La solicitud SHALL exigir un token `UserBearer` válido, un encabezado `Origin` permitido y un objeto JSON cerrado con `current_password` y `confirmation` exactamente igual a `"ELIMINAR"`. Si `confirmation` no coincide o existen campos adicionales, el sistema SHALL responder `400 INVALID_REQUEST`; si `current_password` no coincide con el hash Argon2id, SHALL responder `401 INVALID_CREDENTIALS`. Si el usuario tiene rol `ADMIN` y es el último administrador en estado `ACTIVE`, el sistema SHALL rechazar la operación con `409 LAST_ADMIN_CANNOT_DELETE` sin alterar la cuenta. Ante una solicitud válida, en una sola transacción atómica el sistema SHALL anonimizar los datos personales (`email` sintético único no reutilizable, `display_name = "Usuario eliminado"`, `phone_number = NULL`, `phone_verified_at = NULL`, `password_hash` inutilizable, `status = "DELETED"`, `deleted_at = NOW()`), revocar todas sus `refresh_sessions` y `password_recovery_tokens`, insertar el evento normativo `USER_DELETED` en `audit_logs` e insertar el evento versionado `UserAccountDeleted` v1 (`identity.user-deleted.v1`, sin PII) en `identity_outbox`; finalmente SHALL limpiar las cookies de sesión y responder `204 No Content`.

#### Scenario: Eliminación voluntaria exitosa de cuenta estándar
- **WHEN** un usuario autenticado con rol `USER` envía `POST /api/v1/profile/delete` con `Origin` permitido, su `current_password` correcta y `confirmation: "ELIMINAR"`
- **THEN** el sistema anonimiza su PII y marca `status = "DELETED"` y `deleted_at`, revoca todas sus sesiones y tokens de recuperación, registra `USER_DELETED` en `audit_logs`, persiste `UserAccountDeleted` v1 en `identity_outbox` en la misma transacción, limpia las cookies y responde 204

#### Scenario: Protección contra auto-eliminación del último administrador activo
- **WHEN** el único usuario con rol `ADMIN` en estado `ACTIVE` envía `POST /api/v1/profile/delete` con contraseña y confirmación válidas
- **THEN** el sistema rechaza la operación con código `409` (`LAST_ADMIN_CANNOT_DELETE`) sin anonimizar la cuenta, sin revocar sesiones ni emitir eventos

#### Scenario: Contraseña actual incorrecta o confirmación inválida al eliminar cuenta
- **WHEN** un usuario envía `POST /api/v1/profile/delete` con `current_password` errónea o con `confirmation` distinto de `"ELIMINAR"`
- **THEN** el sistema responde `401 INVALID_CREDENTIALS` o `400 INVALID_REQUEST` respectivamente sin alterar la cuenta ni generar eventos
