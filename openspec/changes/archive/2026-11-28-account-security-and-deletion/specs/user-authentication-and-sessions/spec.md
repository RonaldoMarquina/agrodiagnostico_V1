# Spec Delta

## MODIFIED Requirements

### Requirement: Autenticación segura de usuarios (Login)
El sistema SHALL autenticar a usuarios existentes mediante correo electrónico y contraseña verificados con Argon2id. Si la cuenta está bloqueada, eliminada (`DELETED`) o las credenciales no coinciden, el sistema SHALL retornar código 401 genérico sin distinguir entre usuario inexistente, cuenta inactiva/eliminada o contraseña incorrecta. La solicitud SHALL validar el encabezado `Origin` contra la lista de orígenes permitidos. Ante autenticación exitosa, el sistema SHALL emitir en el cuerpo JSON un token de acceso (`access_token`) con formato JWT firmado asimétricamente con Ed25519 (algoritmo EdDSA) con claims mínimos `sub`, `role`, `iss`, `aud`, `exp` (15 minutos), `iat` y `jti`. Asimismo, SHALL generar un refresh token aleatorio seguro (256 bits), almacenar en PostgreSQL únicamente su hash `SHA-256(refresh_token)` con un `family_id` único, e inyectar el valor real en la cookie `__Secure-agro_refresh` con atributos `HttpOnly`, `Secure`, `SameSite=Lax` y `Path=/api/v1/auth` junto a un token CSRF devuelto en el JSON.

#### Scenario: Inicio de sesión exitoso
- **WHEN** un usuario activo envía credenciales válidas y encabezado Origin permitido a `/api/v1/auth/login`
- **THEN** el sistema responde 200 con `access_token` JWT Ed25519 (15 min), `csrf_token`, `token_type: Bearer`, tiempo de expiración y la cookie `__Secure-agro_refresh` persistida en PostgreSQL como hash

#### Scenario: Credenciales inválidas o cuenta inexistente
- **WHEN** un cliente envía credenciales erróneas a `/api/v1/auth/login`
- **THEN** el sistema responde 401 genérico con código `INVALID_CREDENTIALS` sin indicar qué campo falló

#### Scenario: Intento de login con cuenta bloqueada
- **WHEN** un usuario con estado `BLOCKED` intenta iniciar sesión con credenciales correctas
- **THEN** el sistema deniega el acceso con código 401 genérico e impide la emisión de tokens y cookies

#### Scenario: Intento de login con cuenta eliminada
- **WHEN** un cliente intenta iniciar sesión con las credenciales previas de una cuenta en estado `DELETED`
- **THEN** el sistema deniega el acceso con código 401 genérico `INVALID_CREDENTIALS` e impide la emisión de tokens y cookies

## ADDED Requirements

### Requirement: Cierre de sesión global en todos los dispositivos (Logout All)
El sistema SHALL proporcionar el endpoint `POST /api/v1/auth/logout-all` para que un usuario autenticado activo revoque simultáneamente todas sus sesiones de refresco activas en todos los dispositivos. La solicitud SHALL exigir un token `UserBearer` válido y un encabezado `Origin` permitido. El sistema SHALL marcar atómicamente todas las filas vigentes de `refresh_sessions` del usuario en PostgreSQL con `revoked_at = NOW()`, SHALL registrar el evento normativo `LOGOUT_ALL` en `audit_logs`, SHALL limpiar las cookies `__Secure-agro_refresh` y `csrf_token` en la respuesta (`Max-Age=0`) y SHALL responder con código `204 No Content`.

#### Scenario: Cierre de sesión global exitoso con revocación de múltiples sesiones
- **WHEN** un usuario autenticado con sesiones activas en dos dispositivos invoca `POST /api/v1/auth/logout-all` con `UserBearer` válido y `Origin` permitido
- **THEN** el sistema revoca todas sus `refresh_sessions` en PostgreSQL, inserta `LOGOUT_ALL` en `audit_logs`, limpia las cookies en la respuesta y responde 204, de modo que cualquier intento posterior de `POST /api/v1/auth/refresh` desde cualquiera de los dispositivos recibe 401

#### Scenario: Cierre global rechazado sin autenticación o con Origin no permitido
- **WHEN** una solicitud a `POST /api/v1/auth/logout-all` omite el Bearer token válido o presenta un `Origin` no autorizado
- **THEN** el sistema responde 401 o 403 respectivamente sin revocar sesiones ni alterar auditoría
