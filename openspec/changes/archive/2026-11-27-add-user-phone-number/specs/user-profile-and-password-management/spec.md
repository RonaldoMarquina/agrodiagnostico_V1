# Spec Delta

## MODIFIED Requirements

### Requirement: Consulta y actualización de perfil propio
El sistema SHALL permitir al usuario autenticado consultar los datos de su perfil mediante `GET /api/v1/profile` y actualizar parcialmente su información mediante `PATCH /api/v1/profile`. Ambas operaciones SHALL requerir un token de acceso de usuario válido (`UserBearer`). La consulta SHALL devolver `id`, `email`, `display_name`, `phone_number` (`string | null`), `phone_verified` (`boolean`), `role` y `created_at`. La actualización mediante PATCH SHALL admitir únicamente la modificación de `display_name` (de 1 a 100 caracteres) y/o `phone_number` (formato E.164 `^\+[1-9]\d{7,14}$` o `null` para quitarlo), exigiendo al menos un campo en el cuerpo. Cuando el valor efectivo de `phone_number` cambie o se elimine, el sistema SHALL reiniciar `phone_verified_at = NULL`. Si el `phone_number` ya está asociado a otra cuenta, el sistema SHALL responder con código 409 (`ACCOUNT_UNAVAILABLE`) con mensaje neutro sin revelar al otro propietario. Si la solicitud PATCH intenta modificar campos no permitidos como `email`, `role`, `password` o `phone_verified`, o envía un teléfono con formato inválido, el sistema SHALL rechazar la solicitud con código 400 sin aplicar cambios.

#### Scenario: Consulta de perfil exitosa
- **WHEN** un usuario autenticado realiza una solicitud GET a `/api/v1/profile` con su Bearer token válido
- **THEN** el sistema responde 200 con el objeto de perfil que contiene `id`, `email`, `display_name`, `phone_number`, `phone_verified`, `role` y `created_at`

#### Scenario: Actualización de display_name
- **WHEN** un usuario autenticado envía PATCH a `/api/v1/profile` con un nuevo `display_name`
- **THEN** el sistema actualiza el nombre visible en la base de datos conservando el `phone_number` actual y responde 200 con el perfil actualizado

#### Scenario: Actualización y limpieza de teléfono E.164 en perfil
- **WHEN** un usuario autenticado envía PATCH a `/api/v1/profile` estableciendo un `phone_number` E.164 disponible o `phone_number: null`
- **THEN** el sistema actualiza el teléfono en PostgreSQL, reinicia `phone_verified_at = NULL` si el valor cambió y responde 200 con el perfil actualizado

#### Scenario: Colisión de teléfono en actualización de perfil sin enumeración
- **WHEN** un usuario autenticado envía PATCH a `/api/v1/profile` con un `phone_number` que ya pertenece a otra cuenta
- **THEN** el sistema responde 409 con código `ACCOUNT_UNAVAILABLE` y mensaje neutro sin revelar identidad ni datos de la otra cuenta y sin alterar el perfil actual

#### Scenario: Intento de modificación de campos no editables
- **WHEN** un usuario envía PATCH a `/api/v1/profile` intentando modificar `role`, `email` o `phone_verified`
- **THEN** el sistema rechaza la solicitud con código 400 y código de error `INVALID_REQUEST` sin alterar los datos del usuario

#### Scenario: Teléfono con formato inválido en perfil
- **WHEN** un usuario envía PATCH a `/api/v1/profile` con un `phone_number` que no cumple el formato E.164
- **THEN** el sistema rechaza la solicitud con código 400 y código de error `INVALID_REQUEST` sin alterar los datos del usuario
