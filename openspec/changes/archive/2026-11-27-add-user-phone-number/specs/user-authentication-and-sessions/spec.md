# Spec Delta

## MODIFIED Requirements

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
