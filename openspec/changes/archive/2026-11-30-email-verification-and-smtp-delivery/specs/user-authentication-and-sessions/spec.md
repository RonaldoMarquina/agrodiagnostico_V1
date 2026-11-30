# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
