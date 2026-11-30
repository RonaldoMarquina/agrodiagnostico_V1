# ADR-0021: Autenticación híbrida con Google (OIDC / Google Identity Services)

- **Estado:** Aceptada
- **Fecha:** 2026-11-30
- **Alcance:** `services/identity`, `contracts/`, `infra/nginx/default.conf`, `docker-compose.yml`, `frontend/`
- **Referencias:** `openspec/changes/google-oauth-signin/`, `docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md`, `docs/adr/0020-verificacion-correo-y-entrega-smtp-brevo.md`

## Contexto

AgroDiagnóstico V1 dispone de registro con verificación obligatoria de correo (ADR-0020), recuperación de contraseña y sesiones seguras Ed25519 + refresh rotativo. Para reducir fricción de entrada a agricultores en móvil y escritorio sin sacrificar el acceso tradicional ni la seguridad de cuentas administrativas, se incorpora «Continuar con Google» bajo un modelo híbrido.

## Decisión

1. **Google Identity Services (ID Token OIDC sin Client Secret):**
   - El frontend solicita `GET /api/v1/auth/providers` en tiempo de ejecución para descubrir `{ google_enabled, google_client_id }` sin acoplar el `GOOGLE_CLIENT_ID` al build estático de Vite.
   - El cliente web carga `https://accounts.google.com/gsi/client` únicamente cuando `google_enabled` es `true`, recibe el ID Token firmado por Google y lo envía a `POST /api/v1/auth/google` con encabezado `Origin` validado.
   - `services/identity` verifica criptográficamente el ID Token con `PyJWT` (`RS256` contra `https://www.googleapis.com/oauth2/v3/certs` vía `PyJWKClient` cacheado 1 hora, `aud == GOOGLE_CLIENT_ID`, `iss` oficial de Google, `exp`, `sub` y `email_verified == True`), sin añadir nuevas dependencias externas.

2. **Modelo de cuentas y reglas de vinculación segura:**
   - Migración Alembic `0007_google_oauth_signin.py`: añade `users.google_sub` (índice único parcial `WHERE google_sub IS NOT NULL`) y `users.auth_provider` (`LOCAL | GOOGLE | BOTH`, default `LOCAL`).
   - Las cuentas nuevas creadas vía Google nacen con `role = "USER"`, `status = "ACTIVE"`, `email_verified_at = NOW()`, `auth_provider = "GOOGLE"` y `password_hash = "!GOOGLE_ONLY!"` (inutilizable por Argon2id).
   - Las cuentas `USER` activas existentes con el mismo correo verificado se vinculan automáticamente (`auth_provider = "BOTH"` si ya tienen contraseña local).
   - Se bloquea explícitamente la auto-vinculación sobre cuentas `ADMIN` (`403 ADMIN_LOCAL_LOGIN_REQUIRED`) y cualquier acceso sobre cuentas `BLOCKED` o `DELETED` (`401 INVALID_CREDENTIALS`).

3. **Ciclo de vida de cuentas Google en `/cuenta`:**
   - `ProfileResponse` añade `auth_provider` y `has_password` (solo lectura).
   - Si un usuario `GOOGLE` (`has_password = false`) completa `POST /api/v1/auth/password-recovery/confirm`, pasa a `auth_provider = "BOTH"` (`has_password = true`).
   - `POST /api/v1/profile/delete` exige `current_password` cuando `has_password = true`, y permite omitirlo únicamente cuando `has_password = false` manteniendo `UserBearer`, `Origin` permitido y `confirmation == "ELIMINAR"`, limpiando además `google_sub = NULL` al anonimizar.

4. **Política CSP acotada:**
   - `infra/nginx/default.conf` autoriza exclusivamente `https://accounts.google.com/gsi/` en `script-src`, `style-src`, `frame-src` y `connect-src`.

## Consecuencias

- **Positivas:** Registro e inicio de sesión en un clic manteniendo 100 % operativo el acceso con correo/contraseña, portabilidad completa de la imagen frontend entre local y producción, y cero secretos OAuth adicionales.
- **Compromisos:** La activación real requiere crear un OAuth 2.0 Client ID (Web) en Google Cloud Console autorizando `http://localhost:8080` y `https://agrodiagnostico.tech`.
