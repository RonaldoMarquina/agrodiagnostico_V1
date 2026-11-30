# Proposal

## Why

Muchos agricultores y usuarios móviles prefieren registrarse e iniciar sesión en un clic usando su cuenta de Google sin crear ni memorizar una contraseña adicional ni esperar un correo de verificación manual. Incorporar **«Continuar con Google»** (modelo híbrido junto al acceso existente con correo y contraseña) reduce la fricción de entrada manteniendo compatibilidad total con cuentas administrativas, usuarios sin Google y los flujos vigentes de verificación y recuperación de contraseña.

## What Changes

- **Autenticación federada con Google (OIDC / Google Identity Services) en `services/identity`**:
  - Migración Alembic `0007_google_oauth_signin.py`: añade `users.google_sub` (índice único parcial cuando no es `NULL`) y `users.auth_provider` (`LOCAL`, `GOOGLE`, `BOTH`, default `'LOCAL'`).
  - Nuevo endpoint público `GET /api/v1/auth/providers` (`identity_auth_providers`): informa en tiempo de ejecución `{ google_enabled, google_client_id }` sin acoplar el `GOOGLE_CLIENT_ID` al build de Vite.
  - Nuevo endpoint público `POST /api/v1/auth/google` (`identity_google_login`): exige `Origin` permitido, verifica criptográficamente el ID Token de Google contra JWKS (`RS256`, `iss`, `aud == GOOGLE_CLIENT_ID`, `exp`, `email_verified == true`), crea cuentas nuevas con rol `USER` y `email_verified_at = NOW()` (sin contraseña local) o vincula cuentas `USER` activas existentes por correo verificado (sin permitir auto-vinculación sobre cuentas `ADMIN` ni revivir cuentas `BLOCKED`/`DELETED`), registra auditoría (`USER_REGISTERED_GOOGLE`, `GOOGLE_ACCOUNT_LINKED`, `GOOGLE_LOGIN_SUCCESS`/`FAILED`) y emite la sesión estándar Ed25519 + cookies `__Secure-agro_refresh` y `csrf_token`.
  - Evolución de `ProfileResponse`: añade `auth_provider` y `has_password` (solo lectura).
  - Ajuste seguro para cuentas `GOOGLE` sin contraseña local: `POST /api/v1/profile/delete` permite omitir `current_password` únicamente cuando `has_password == false` (exigiendo siempre `UserBearer`, `Origin` permitido y `confirmation == "ELIMINAR"`, y limpiando `google_sub = NULL` al anonimizar); `POST /api/v1/auth/password-recovery/confirm` permite a un usuario `GOOGLE` definir una contraseña local actualizando `auth_provider = "BOTH"`.
- **Contratos, Nginx CSP y Docker Compose**:
  - Actualización de `contracts/schemas/common.schema.json`, `contracts/openapi/identity.openapi.json`, `contracts/operations.json`, `contracts/security-matrix.json` y `scripts/validate_contracts.py` (+2 operaciones públicas).
  - Actualización de la cabecera `Content-Security-Policy` en `infra/nginx/default.conf` para autorizar únicamente los recursos oficiales de Google Identity Services (`https://accounts.google.com/gsi/`).
  - Exposición de `GOOGLE_CLIENT_ID` en `docker-compose.yml` y `.env.example` (vacío por defecto para degradación limpia y pruebas sin red externa).
  - Nuevo ADR `docs/adr/0021-autenticacion-hibrida-con-google-oidc.md`.
- **Cliente web React (`frontend/`)**:
  - Nuevo componente `GoogleSignInButton` que consulta `GET /api/v1/auth/providers` (no se renderiza si `google_enabled` es `false`), carga Google Identity Services y dispara `loginWithGoogle(credential)` en `AuthProvider`.
  - Integración del botón **«Continuar con Google»** en `/login` y `/registro` junto al formulario tradicional.
  - Adaptación de `/cuenta` (pestaña Seguridad) para mostrar el proveedor vinculado y manejar usuarios con `has_password === false` en cambio de contraseña y eliminación voluntaria de cuenta.

## Capabilities

### New Capabilities
<!-- Ninguna capacidad aislada nueva; extiende las capacidades existentes de autenticación, gestión de perfil y cliente web. -->

### Modified Capabilities
- `user-authentication-and-sessions`: añade descubrimiento de proveedores (`GET /api/v1/auth/providers`) e inicio de sesión / registro federado mediante ID Token de Google (`POST /api/v1/auth/google`) emitiendo sesiones Ed25519 + cookie refresh estándar.
- `user-profile-and-password-management`: añade `auth_provider` y `has_password` en `ProfileResponse`, limpia `google_sub` y permite eliminación voluntaria sin `current_password` únicamente a cuentas `GOOGLE` sin contraseña local, y actualiza `auth_provider = "BOTH"` si un usuario Google establece contraseña mediante recuperación.
- `web-client-and-offline-queue`: incorpora el botón «Continuar con Google» en `/login` y `/registro` con degradación limpia cuando está deshabilitado y adapta la pestaña Seguridad de `/cuenta` para cuentas sin contraseña local.

## Impact

- **Backend**: `services/identity` (migración `0007`, modelos, `google_auth.py`, `auth.py`, `profile.py`, `schemas.py`, pruebas). Sin nuevas dependencias en `pyproject.toml` (reutiliza `pyjwt` y `cryptography`).
- **Contratos y docs**: `contracts/` (+2 ops en `identity.openapi.json`), `docs/adr/0021-autenticacion-hibrida-con-google-oidc.md`.
- **Infraestructura**: `infra/nginx/default.conf` (CSP para `accounts.google.com/gsi/`), `docker-compose.yml`, `.env.example`.
- **Frontend**: `AuthProvider.tsx`, `auth.ts`, `types.ts`, `errorCatalog.ts`, `GoogleSignInButton.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `AccountPage.tsx` y pruebas Vitest.
