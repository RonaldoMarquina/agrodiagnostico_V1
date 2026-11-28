# user-authentication-and-sessions Specification

## Purpose

Proporciona registro público de cuentas de usuario, autenticación segura con Argon2id, emisión stateless de JWT Ed25519, sesiones compartidas en PostgreSQL con rotación atómica, y detección de reuso de credenciales compatible con múltiples instancias.

## Requirements

### Requirement: Registro público de usuarios
El sistema SHALL permitir el registro de nuevos usuarios asignando de forma predeterminada el rol `USER`. La solicitud SHALL requerir un correo electrónico válido, una contraseña de entre 12 y 128 caracteres y un nombre visible (`display_name`), y SHALL aceptar opcionalmente un número de teléfono (`phone_number`, omitible o `null`) normalizado en formato internacional E.164 (`^\+[1-9]\d{7,14}$`). Si la solicitud incluye un rol, campos no permitidos o un `phone_number` con formato inválido, el sistema SHALL rechazarla con código 400 (`INVALID_REQUEST`). Si el correo electrónico o el `phone_number` ya se encuentran registrados en otra cuenta, el sistema SHALL responder con código 409 y mensaje genérico `ACCOUNT_UNAVAILABLE` sin revelar qué dato provocó la colisión ni la existencia previa de la cuenta. El registro exitoso SHALL responder con código 201 y el perfil creado incluyendo `phone_number` y `phone_verified: false`, sin iniciar sesión automáticamente.

#### Scenario: Registro exitoso
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con correo no registrado, contraseña válida y `display_name` sin `phone_number`
- **THEN** el sistema persiste al usuario con rol `USER`, `phone_number = NULL`, `phone_verified_at = NULL`, almacena la contraseña hasheada con Argon2id y responde 201 con los datos públicos del perfil (`phone_number: null`, `phone_verified: false`) sin tokens de sesión

#### Scenario: Registro exitoso con teléfono E.164 opcional
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con correo no registrado, contraseña válida, `display_name` y `phone_number: "+51987654321"`
- **THEN** el sistema valida el formato E.164, persiste el teléfono con `phone_verified_at = NULL` y responde 201 con `phone_number: "+51987654321"` y `phone_verified: false` sin habilitar recuperación ni mensajería no verificada

#### Scenario: Formato de teléfono inválido en registro
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con un `phone_number` que no cumple E.164 (por ejemplo `"987654321"` sin prefijo `+` o con letras)
- **THEN** el sistema rechaza la solicitud con código 400 y código de error `INVALID_REQUEST` sin crear el usuario

#### Scenario: Intento de escalada de rol en registro
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` incluyendo el campo `role: "ADMIN"`
- **THEN** el sistema rechaza la solicitud con código 400 y código de error `INVALID_REQUEST` sin crear el usuario

#### Scenario: Correo duplicado en registro
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con un correo electrónico previamente registrado
- **THEN** el sistema responde 409 con el código `ACCOUNT_UNAVAILABLE` y mensaje neutro sin confirmar los datos de la cuenta existente

#### Scenario: Teléfono duplicado en registro sin enumeración
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con un `phone_number` previamente registrado en otra cuenta
- **THEN** el sistema responde 409 con el mismo código `ACCOUNT_UNAVAILABLE` y mensaje neutro sin confirmar si la colisión fue por correo o por teléfono ni exponer datos de la cuenta existente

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

### Requirement: Rotación atómica de sesión y detección de reuso (Refresh)
El sistema SHALL permitir la rotación de sesiones activas mediante el endpoint `POST /api/v1/auth/refresh`. La solicitud SHALL requerir la cookie `__Secure-agro_refresh` vigente, el encabezado `X-CSRF-Token` coincidente con la sesión y un encabezado `Origin` autorizado. La operación SHALL ejecutarse de forma atómica en PostgreSQL mediante bloqueo pesimista de fila (`SELECT ... FOR UPDATE`). Si la sesión es válida y no ha sido rotada previamente, el sistema SHALL marcar la sesión actual con `rotated_at = NOW()`, generar una nueva sesión dentro del mismo `family_id` con nuevo hash SHA-256, y devolver atómicamente un nuevo `access_token` y una nueva cookie de refresh. Si el sistema detecta que el token presentado ya había sido rotado (`rotated_at IS NOT NULL`), SHALL identificar la condición de reuso malicioso, revocar inmediatamente todas las sesiones asociadas a ese `family_id` (`revoked_at = NOW()`), registrar el evento en `audit_logs` y responder con código 401.

El Origin SHALL compararse por esquema, host y puerto, sin aceptar otro origen por coincidencia de hostname. El CSRF SHALL estar ligado a la sesión de refresh; coincidencia entre cabecera y cookie arbitrarias no es suficiente. Estas comprobaciones SHALL aplicarse también a logout.

#### Scenario: Renovación exitosa de sesión entre instancias
- **WHEN** una instancia A emitió un login y el cliente presenta la cookie de refresh y X-CSRF-Token válidos ante una instancia B en `/api/v1/auth/refresh`
- **THEN** la instancia B bloquea atómicamente la fila en PostgreSQL, marca la rotación, persiste la nueva sesión en el mismo family_id y devuelve 200 con nuevo access_token y cookie rotada

#### Scenario: Falla de protección CSRF en refresh
- **WHEN** un cliente presenta la cookie de refresh pero omite o envía un `X-CSRF-Token` discrepante
- **THEN** el sistema rechaza la solicitud con código 403 y no emite nuevos tokens

#### Scenario: Detección de reuso de refresh token
- **WHEN** un cliente intenta usar un refresh token que ya había sido rotado previamente
- **THEN** el sistema detecta la condición de reuso, revoca atómicamente todas las sesiones pertenecientes a ese family_id en PostgreSQL, registra en audit_logs y responde 401

#### Scenario: CSRF ajeno a la sesión
- **WHEN** una solicitud presenta cookie y cabecera CSRF iguales pero no correspondientes al refresh
- **THEN** responde 403 sin rotar ni revocar la sesión

#### Scenario: Origin con esquema o puerto distinto
- **WHEN** Origin tiene el mismo host permitido pero distinto esquema o puerto no listado
- **THEN** responde 403 sin ejecutar login, refresh o logout

### Requirement: Cierre seguro de sesión (Logout)
El sistema SHALL permitir el cierre de sesión mediante `POST /api/v1/auth/logout`. La solicitud SHALL exigir la cookie `__Secure-agro_refresh`, el encabezado `X-CSRF-Token` correspondiente y Origin permitido. El sistema SHALL marcar la sesión como revocada (`revoked_at = NOW()`) en PostgreSQL compartido y SHALL limpiar la cookie en la respuesta estableciendo `Max-Age=0`, respondiendo con código 204 sin contenido.

#### Scenario: Cierre de sesión exitoso procesado por cualquier instancia
- **WHEN** un cliente autenticado envía POST a `/api/v1/auth/logout` con cookie válida, CSRF y Origin ante cualquier instancia de Identity
- **THEN** el sistema revoca la sesión en PostgreSQL compartido, envía la cabecera Set-Cookie con Max-Age=0 y retorna código 204

#### Scenario: Logout sin cookie o con cookie inválida
- **WHEN** un cliente realiza POST a `/api/v1/auth/logout` sin la cookie `__Secure-agro_refresh` o con un hash inexistente
- **THEN** el sistema rechaza la solicitud con código 401

### Requirement: Cierre de sesión global en todos los dispositivos (Logout All)
El sistema SHALL proporcionar el endpoint `POST /api/v1/auth/logout-all` para que un usuario autenticado activo revoque simultáneamente todas sus sesiones de refresco activas en todos los dispositivos. La solicitud SHALL exigir un token `UserBearer` válido y un encabezado `Origin` permitido. El sistema SHALL marcar atómicamente todas las filas vigentes de `refresh_sessions` del usuario en PostgreSQL con `revoked_at = NOW()`, SHALL registrar el evento normativo `LOGOUT_ALL` en `audit_logs`, SHALL limpiar las cookies `__Secure-agro_refresh` y `csrf_token` en la respuesta (`Max-Age=0`) y SHALL responder con código `204 No Content`.

#### Scenario: Cierre de sesión global exitoso con revocación de múltiples sesiones
- **WHEN** un usuario autenticado con sesiones activas en dos dispositivos invoca `POST /api/v1/auth/logout-all` con `UserBearer` válido y `Origin` permitido
- **THEN** el sistema revoca todas sus `refresh_sessions` en PostgreSQL, inserta `LOGOUT_ALL` en `audit_logs`, limpia las cookies en la respuesta y responde 204, de modo que cualquier intento posterior de `POST /api/v1/auth/refresh` desde cualquiera de los dispositivos recibe 401

#### Scenario: Cierre global rechazado sin autenticación o con Origin no permitido
- **WHEN** una solicitud a `POST /api/v1/auth/logout-all` omite el Bearer token válido o presenta un `Origin` no autorizado
- **THEN** el sistema responde 401 o 403 respectivamente sin revocar sesiones ni alterar auditoría

