# Proposal

## Why

En campo, muchos agricultores utilizan WhatsApp y su número telefónico con mucha mayor frecuencia que el correo electrónico. Capturar desde ahora un número de teléfono normalizado (formato internacional E.164) de forma opcional al crear la cuenta —y editable en Mi cuenta— prepara la plataforma para futuras notificaciones por WhatsApp y mecanismos de verificación OTP sin fricción innecesaria ni cambios disruptivos, preservando el correo electrónico como canal actual de autenticación y recuperación.

## What Changes

- **Propiedad y almacenamiento en `services/identity` (migración aditiva Alembic `0004`):**
  - Añadir a `identity.users` los campos `phone_number` (`VARCHAR(20)`, nullable, normalizado en formato E.164 `^\+[1-9]\d{7,14}$`) y `phone_verified_at` (`TIMESTAMPTZ`, nullable, inicialmente `NULL` hasta que exista verificación OTP real).
  - Añadir índice único parcial sobre `phone_number` cuando `phone_number IS NOT NULL` (`uq_users_phone_number_not_null`) para garantizar unicidad por cuenta sin impedir múltiples cuentas sin teléfono.
- **Contratos OpenAPI y validación estricta en `services/identity`:**
  - `POST /api/v1/auth/register`: aceptar `phone_number` opcional (nullable / omitible). Si se envía un formato inválido, responder `400 INVALID_REQUEST`. Si `phone_number` (o `email`) ya existe en otra cuenta, responder `409 ACCOUNT_UNAVAILABLE` con mensaje neutro sin revelar qué campo causó la colisión (anti-enumeración).
  - `GET /api/v1/profile`: incluir `phone_number` (`string | null`) y `phone_verified` (`boolean`, derivado de `phone_verified_at IS NOT NULL`) en `ProfileResponse`.
  - `PATCH /api/v1/profile`: admitir actualización parcial de `display_name` y/o `phone_number` (permitiendo añadir, cambiar o limpiar con `null`, reiniciando `phone_verified_at = NULL` si el número cambia). Si el nuevo número pertenece a otra cuenta, responder `409` genérico (`ACCOUNT_UNAVAILABLE` / `CONFLICT`) sin exponer datos del propietario.
  - `GET /api/v1/admin/users`: incluir `phone_number` (`string | null`) y `phone_verified` (`boolean`) en `AdminUserResponse` en modo solo lectura para soporte administrativo.
  - Actualizar los contratos fuente (`contracts/schemas/common.schema.json`, `contracts/openapi/identity.openapi.json` y fixtures de `scripts/check_contracts.sh`) y registrar la decisión de propiedad/seguridad en un ADR (`docs/adr/0017-telefono-usuario-y-preparacion-whatsapp.md`).
- **Frontend React (`frontend/`):**
  - **Registro (`/registro`, `RegisterPage`):** añadir campo opcional de teléfono con prefijo de país configurable (ej. `+51` por defecto editable) y validación Zod E.164, aclarando honestamente que es opcional y servirá para avisos futuros por WhatsApp.
  - **Mi cuenta (`/cuenta`, `AccountPage`):** mostrar y permitir editar o quitar el número telefónico junto al nombre visible, mostrando la etiqueta honesta de estado («Sin verificar · avisos por WhatsApp próximamente»).
  - **Gestión de usuarios (`/admin/usuarios`, `AdminUsersPage`):** mostrar el número telefónico (o `—`) en solo lectura para soporte administrativo.
- **Fuera de alcance explícito (no incluido en este cambio):**
  - No se integra WhatsApp Cloud API, Twilio ni envío real de SMS/OTP.
  - No se habilita recuperación de contraseña ni login por teléfono (`phone_verified_at` permanece `NULL` y el correo sigue siendo el único canal de login y recuperación).
  - No se modifican las tablas ni el servicio `services/notification` (en el futuro leerá el teléfono vía `GET /internal/users/{id}/contact` firmado con Ed25519).

## Capabilities

### New Capabilities
<!-- Ninguna capacidad completamente nueva; amplía capacidades existentes de identidad, perfil, administración y cliente web. -->

### Modified Capabilities
- `user-authentication-and-sessions`: Amplía el requisito de registro público (`POST /api/v1/auth/register`) para aceptar `phone_number` opcional en formato E.164 con unicidad parcial y respuesta neutra `409 ACCOUNT_UNAVAILABLE` sin enumeración.
- `user-profile-and-password-management`: Amplía consulta y actualización de perfil propio (`GET/PATCH /api/v1/profile`) para exponer `phone_number` y `phone_verified`, permitir editar/quitar el teléfono (reiniciando `phone_verified_at = NULL`) y evitar colisiones sin enumeración.
- `role-authorization-and-user-administration`: Amplía la consulta administrativa de usuarios (`GET /api/v1/admin/users`) para incluir `phone_number` y `phone_verified` en solo lectura para soporte.
- `web-client-and-offline-queue`: Amplía el flujo de registro, Mi cuenta y Gestión de usuarios en la SPA para capturar, validar (E.164) y mostrar el teléfono opcional con honestidad sobre su estado no verificado.

## Impact

- **Backend y migraciones:** `services/identity/app/domain/models.py`, `services/identity/app/api/schemas.py`, `services/identity/app/api/auth.py`, `services/identity/app/api/profile.py`, `services/identity/app/api/admin.py`, nueva migración `services/identity/migrations/versions/0004_user_phone_number.py` y pruebas en `services/identity/tests/`.
- **Contratos y documentación:** `contracts/schemas/common.schema.json`, `contracts/openapi/identity.openapi.json`, fixtures/scripts de contratos (`scripts/check_contracts.sh`), nuevo ADR `docs/adr/0017-telefono-usuario-y-preparacion-whatsapp.md` y evidencia.
- **Frontend:** `frontend/src/shared/api/types.ts`, `frontend/src/shared/api/endpoints/auth.ts`, `frontend/src/features/auth/RegisterPage.tsx`, `frontend/src/features/account/AccountPage.tsx`, `frontend/src/features/admin/AdminUsersPage.tsx` y pruebas Vitest correspondientes.
- **Compatibilidad:** 100 % retrocompatible; `phone_number` es opcional/nullable tanto en solicitudes existentes como en cuentas ya persistidas en PostgreSQL.
