# user-authentication-and-sessions Specification

## Purpose

Proporciona registro público de cuentas de usuario, autenticación segura con Argon2id, emisión stateless de JWT Ed25519, sesiones compartidas en PostgreSQL con rotación atómica, y detección de reuso de credenciales compatible con múltiples instancias.

## Requirements

### Requirement: Registro público de usuarios
El sistema SHALL permitir el registro de nuevos usuarios asignando de forma predeterminada el rol `USER`. La solicitud SHALL requerir un correo electrónico válido, una contraseña de entre 12 y 128 caracteres y un nombre visible (`display_name`), y SHALL aceptar opcionalmente un número de teléfono (`phone_number`, omitible o `null`) normalizado en formato internacional E.164 (`^\+[1-9]\d{7,14}$`). Si la solicitud incluye un rol, campos no permitidos o un `phone_number` con formato inválido, el sistema SHALL rechazarla con código 400 (`INVALID_REQUEST`). Si el correo electrónico o el `phone_number` ya se encuentran registrados en otra cuenta, el sistema SHALL responder con código 409 y mensaje genérico `ACCOUNT_UNAVAILABLE` sin revelar qué dato provocó la colisión ni la existencia previa de la cuenta. Al registrarse con éxito, el sistema SHALL persistir al usuario con `email_verified_at = NULL`, generar un token criptográficamente seguro de un solo uso con vigencia de 24 horas almacenando únicamente su hash `SHA-256(token)` en `email_verification_tokens`, y despachar el enlace de verificación (`{PUBLIC_APP_URL}/verificar-correo?token=<token>`) a través del adaptador de correo configurado; un fallo transitorio del proveedor SMTP SHALL registrarse de forma segura sin revertir la creación de la cuenta ni exponer tokens o credenciales. El registro exitoso SHALL responder con código 201 y el perfil creado incluyendo `email_verified: false`, `phone_number` y `phone_verified: false`, sin iniciar sesión automáticamente.

#### Scenario: Registro exitoso
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con correo no registrado, contraseña válida y `display_name` sin `phone_number`
- **THEN** el sistema persiste al usuario con rol `USER`, `email_verified_at = NULL`, `phone_number = NULL`, `phone_verified_at = NULL`, almacena la contraseña hasheada con Argon2id y el hash SHA-256 de un token de verificación de 24 horas, despacha el correo de verificación y responde 201 con los datos públicos del perfil (`email_verified: false`, `phone_number: null`, `phone_verified: false`) sin tokens de sesión

#### Scenario: Registro exitoso con teléfono E.164 opcional
- **WHEN** un cliente envía una solicitud POST a `/api/v1/auth/register` con correo no registrado, contraseña válida, `display_name` y `phone_number: "+51987654321"`
- **THEN** el sistema valida el formato E.164, persiste el teléfono con `phone_verified_at = NULL` y `email_verified_at = NULL`, despacha la verificación de correo y responde 201 con `email_verified: false`, `phone_number: "+51987654321"` y `phone_verified: false` sin habilitar recuperación ni mensajería no verificada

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

#### Scenario: Fallo transitorio del proveedor SMTP durante registro
- **WHEN** el usuario se registra con datos válidos pero el servidor SMTP no está disponible temporalmente
- **THEN** la cuenta queda creada con `email_verified_at = NULL`, el fallo se registra con correo enmascarado sin exponer el token, el registro responde 201 y el usuario puede solicitar un nuevo envío mediante `/api/v1/auth/resend-verification`

### Requirement: Autenticación segura de usuarios (Login)
El sistema SHALL autenticar a usuarios existentes mediante correo electrónico y contraseña verificados con Argon2id. Si la cuenta no existe, está bloqueada (`BLOCKED`), eliminada (`DELETED`) o las credenciales no coinciden, el sistema SHALL retornar código 401 genérico (`INVALID_CREDENTIALS`) sin distinguir entre usuario inexistente, cuenta inactiva/eliminada o contraseña incorrecta. Únicamente cuando la cuenta está en estado `ACTIVE`, la contraseña coincide con el hash Argon2id y `email_verified_at IS NULL`, el sistema SHALL rechazar el acceso con código 403 y código de error `EMAIL_NOT_VERIFIED` sin emitir tokens ni cookies de sesión. La solicitud SHALL validar el encabezado `Origin` contra la lista de orígenes permitidos. Ante autenticación exitosa de un usuario activo y con correo verificado, el sistema SHALL emitir en el cuerpo JSON un token de acceso (`access_token`) con formato JWT firmado asimétricamente con Ed25519 (algoritmo EdDSA) con claims mínimos `sub`, `role`, `iss`, `aud`, `exp` (15 minutos), `iat` y `jti`. Asimismo, SHALL generar un refresh token aleatorio seguro (256 bits), almacenar en PostgreSQL únicamente su hash `SHA-256(refresh_token)` con un `family_id` único, e inyectar el valor real en la cookie `__Secure-agro_refresh` con atributos `HttpOnly`, `Secure`, `SameSite=Lax` y `Path=/api/v1/auth` junto a un token CSRF devuelto en el JSON.

#### Scenario: Inicio de sesión exitoso
- **WHEN** un usuario activo con `email_verified_at` establecido envía credenciales válidas y encabezado Origin permitido a `/api/v1/auth/login`
- **THEN** el sistema responde 200 con `access_token` JWT Ed25519 (15 min), `csrf_token`, `token_type: Bearer`, tiempo de expiración y la cookie `__Secure-agro_refresh` persistida en PostgreSQL como hash

#### Scenario: Inicio de sesión bloqueado por correo sin verificar tras contraseña correcta
- **WHEN** un usuario activo con `email_verified_at = NULL` envía su contraseña correcta y encabezado Origin permitido a `/api/v1/auth/login`
- **THEN** el sistema responde 403 con código `EMAIL_NOT_VERIFIED`, registra el intento denegado en `audit_logs` y no emite tokens ni cookies de sesión

#### Scenario: Contraseña incorrecta para cuenta sin verificar mantiene anti-enumeración
- **WHEN** un cliente envía una contraseña incorrecta para una cuenta con `email_verified_at = NULL` a `/api/v1/auth/login`
- **THEN** el sistema responde 401 genérico con código `INVALID_CREDENTIALS` sin revelar si la cuenta existe ni su estado de verificación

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

### Requirement: Verificación obligatoria de correo electrónico y reenvío de enlace
El sistema SHALL proporcionar los endpoints públicos `POST /api/v1/auth/verify-email` y `POST /api/v1/auth/resend-verification` para completar y reenviar la verificación de correo electrónico. En `POST /api/v1/auth/verify-email`, el cliente SHALL enviar un objeto JSON cerrado con `token`; el sistema SHALL buscar su hash `SHA-256(token)` en `email_verification_tokens` con bloqueo de fila (`SELECT ... FOR UPDATE`), verificar que no haya sido consumido (`used_at IS NULL`), que no haya expirado (`expires_at > NOW()`) y que el usuario esté en estado `ACTIVE`. Si el token es válido, el sistema SHALL fijar atómicamente `users.email_verified_at = COALESCE(email_verified_at, NOW())`, marcar el token y los demás tokens de verificación vigentes del usuario con `used_at = NOW()`, registrar el evento normativo `EMAIL_VERIFIED` en `audit_logs` y responder `200` con un mensaje de confirmación. Si el token no existe, ya fue consumido, expiró o la cuenta no está activa, SHALL responder `400` con código `INVALID_TOKEN`. En `POST /api/v1/auth/resend-verification`, el cliente SHALL enviar un objeto JSON cerrado con `email`; el sistema SHALL responder SIEMPRE `202 Accepted` con un mensaje genérico sin revelar si la cuenta existe o si ya está verificada. Únicamente si existe un usuario `ACTIVE` con `email_verified_at IS NULL` y no existe un token emitido dentro de la ventana mínima de enfriamiento (60 segundos), el sistema SHALL invalidar tokens previos vigentes, persistir un nuevo token SHA-256 con vigencia de 24 horas, registrar `EMAIL_VERIFICATION_RESENT` en `audit_logs` y despachar el enlace mediante el adaptador de correo configurado, absorbiendo errores transitorios del proveedor sin filtrar existencia de cuentas.

#### Scenario: Verificación exitosa con token vigente de un solo uso
- **WHEN** un usuario recién registrado presenta su token vigente en `POST /api/v1/auth/verify-email`
- **THEN** el sistema establece `email_verified_at`, marca el token como usado, registra `EMAIL_VERIFIED` en `audit_logs`, responde 200 y habilita el posterior inicio de sesión en `/api/v1/auth/login`

#### Scenario: Rechazo de token reutilizado o expirado en verificación
- **WHEN** un cliente envía a `POST /api/v1/auth/verify-email` un token ya consumido, alterado o expirado
- **THEN** el sistema responde 400 con código `INVALID_TOKEN` sin modificar el estado del usuario

#### Scenario: Reenvío de enlace sin enumeración de cuentas y con enfriamiento
- **WHEN** un cliente invoca `POST /api/v1/auth/resend-verification` con un correo inexistente, ya verificado o recién reenviado hace menos de 60 segundos
- **THEN** el sistema responde siempre 202 con el mismo mensaje genérico sin enviar correo adicional ni confirmar si la cuenta existe

#### Scenario: Reenvío válido invalida el token previo
- **WHEN** un usuario `ACTIVE` con `email_verified_at = NULL` solicita `POST /api/v1/auth/resend-verification` fuera de la ventana de enfriamiento
- **THEN** el sistema marca como usados los tokens de verificación previos, genera un nuevo token de 24 horas, despacha el nuevo correo y el token anterior pasa a ser rechazado con 400 `INVALID_TOKEN`

### Requirement: Descubrimiento de proveedores de autenticación y acceso federado con Google (OIDC)
El sistema SHALL exponer el endpoint público `GET /api/v1/auth/providers` devolviendo `{"google_enabled": <boolean>, "google_client_id": <string | null>}` con `X-Correlation-ID` y `Cache-Control: private, no-store`, permitiendo al cliente descubrir en tiempo de ejecución si el inicio de sesión con Google está habilitado sin acoplar la configuración al empaquetado estático. Asimismo, el sistema SHALL exponer `POST /api/v1/auth/google` exigiendo encabezado `Origin` permitido y un objeto JSON cerrado con `credential` (ID Token emitido por Google Identity Services). Si `GOOGLE_CLIENT_ID` no está configurado, `POST /api/v1/auth/google` SHALL responder `503 GOOGLE_AUTH_UNAVAILABLE`. Cuando está habilitado, el sistema SHALL verificar criptográficamente el ID Token (`RS256` contra claves públicas de Google, `aud == GOOGLE_CLIENT_ID`, `iss` oficial de Google, vigencia `exp`, `sub` no vacío y `email_verified == true`), rechazando cualquier token inválido, expirado, de audiencia distinta o con correo no verificado con `401 INVALID_GOOGLE_TOKEN`. Para un token válido, el sistema SHALL resolver la cuenta priorizando `google_sub` y luego `email`:
- Si la cuenta encontrada está en estado `BLOCKED` o `DELETED`, SHALL registrar `GOOGLE_LOGIN_FAILED` en `audit_logs` y responder `401 INVALID_CREDENTIALS` sin emitir tokens ni reactivar la cuenta.
- Si existe una cuenta `ACTIVE` con rol `ADMIN` no vinculada previamente por `google_sub`, el sistema SHALL rechazar la vinculación implícita con `403 ADMIN_LOCAL_LOGIN_REQUIRED`.
- Si existe una cuenta `ACTIVE` con rol `USER` y el mismo correo sin `google_sub` en conflicto, el sistema SHALL vincular `google_sub`, confirmar `email_verified_at` si estaba `NULL`, actualizar `auth_provider` a `BOTH` cuando posee contraseña local y registrar `GOOGLE_ACCOUNT_LINKED`.
- Si no existe ninguna cuenta con ese `google_sub` ni correo, el sistema SHALL crear un usuario `ACTIVE` con rol `USER`, `email_verified_at = NOW()`, `google_sub`, `auth_provider = "GOOGLE"`, sin contraseña local utilizable, y registrar `USER_REGISTERED_GOOGLE`.
En todo acceso federado exitoso, el sistema SHALL auditar `GOOGLE_LOGIN_SUCCESS` y emitir la misma sesión estándar (`access_token` JWT Ed25519, `csrf_token` y cookies `__Secure-agro_refresh` y `csrf_token`).

#### Scenario: Descubrimiento de proveedores habilitado y deshabilitado
- **WHEN** un cliente consulta `GET /api/v1/auth/providers` con `GOOGLE_CLIENT_ID` configurado o vacío
- **THEN** responde `200` con `google_enabled: true` y el `google_client_id` configurado en el primer caso, o `google_enabled: false` y `google_client_id: null` en el segundo

#### Scenario: Registro automático e inicio de sesión exitoso con cuenta Google nueva
- **WHEN** un visitante envía un ID Token de Google válido con `email_verified: true` y `Origin` permitido a `POST /api/v1/auth/google` para un correo no registrado
- **THEN** el sistema crea al usuario con rol `USER`, `email_verified_at` establecido, `auth_provider = "GOOGLE"` y `google_sub`, registra `USER_REGISTERED_GOOGLE` y `GOOGLE_LOGIN_SUCCESS` en `audit_logs` y responde `200` con `access_token`, `csrf_token` y cookie `__Secure-agro_refresh`

#### Scenario: Vinculación segura de cuenta USER existente por correo verificado
- **WHEN** un usuario `USER` activo previamente registrado con correo y contraseña inicia sesión con Google usando el mismo correo verificado
- **THEN** el sistema vincula `google_sub`, actualiza `auth_provider = "BOTH"`, confirma `email_verified_at`, registra `GOOGLE_ACCOUNT_LINKED` y emite una sesión válida `200`

#### Scenario: Protección de cuentas ADMIN, bloqueadas, eliminadas y tokens inválidos
- **WHEN** se envía a `POST /api/v1/auth/google` un token inválido/expirado/sin `email_verified`, o un token válido cuyo correo corresponde a una cuenta `BLOCKED`, `DELETED` o `ADMIN` no vinculada
- **THEN** el sistema rechaza el acceso (`401 INVALID_GOOGLE_TOKEN`, `401 INVALID_CREDENTIALS` o `403 ADMIN_LOCAL_LOGIN_REQUIRED` según el caso) sin emitir tokens ni cookies de sesión

