# Tasks

## 1. ADR y contratos de interfaz

- [x] 1.1 Redactar `docs/adr/0021-autenticacion-hibrida-con-google-oidc.md` documentando Google Identity Services (ID Token RS256/JWKS), el descubrimiento runtime (`GET /api/v1/auth/providers`), la vinculación segura de cuentas `USER` (protegiendo `ADMIN` y `BLOCKED`/`DELETED`) y el ciclo de vida de cuentas sin contraseña local; verificar actualización en `docs/adr/README.md`.
- [x] 1.2 Actualizar `contracts/schemas/common.schema.json`, `contracts/openapi/identity.openapi.json`, `contracts/operations.json`, `contracts/security-matrix.json`, `scripts/validate_contracts.py` y `tests/contracts/test_contracts.py` añadiendo `GET /api/v1/auth/providers` (`identity_auth_providers`), `POST /api/v1/auth/google` (`identity_google_login`), `auth_provider` y `has_password` en `Profile` y `current_password` opcional en `AccountDeleteRequest`; verificar ejecutando `bash scripts/check_contracts.sh` en verde (`63` operaciones).

## 2. Servicio Identity: migración 0007, verificador JWKS y endpoints Google

- [x] 2.1 Crear migración Alembic `services/identity/migrations/versions/0007_google_oauth_signin.py` añadiendo `users.google_sub` (índice único parcial cuando `NOT NULL`) y `users.auth_provider` (`server_default='LOCAL'`), y actualizar `services/identity/app/domain/models.py` (incluyendo propiedad `has_local_password`); verificar compatibilidad con cuentas existentes y downgrade limpio.
- [x] 2.2 Crear `services/identity/app/infrastructure/google_auth.py` implementando el verificador OIDC inyectable (`GoogleTokenVerifier`, `PyJWKClient` contra `https://www.googleapis.com/oauth2/v3/certs`, validación `RS256`, `aud`, `iss`, `exp`, `sub` y `email_verified == True`, errores tipados `GoogleAuthUnavailableError` / `InvalidGoogleTokenError`) y sus pruebas unitarias en `services/identity/tests/test_google_auth.py`.
- [x] 2.3 Implementar `GET /api/v1/auth/providers` y `POST /api/v1/auth/google` en `services/identity/app/api/auth.py` y actualizar `schemas.py` y `profile.py` (`auth_provider`, `has_password`, elevación a `BOTH` en `password-recovery/confirm`, borrado sin `current_password` solo cuando `has_password == False` limpiando `google_sub = NULL`); verificar con pruebas unitarias e integración completas en `services/identity/tests/` cubriendo creación nueva, vinculación `USER`, protección `ADMIN`/`BLOCKED`/`DELETED`, `Origin` inválido, `503` cuando no está configurado y borrado de cuenta Google.

## 3. Proxy Nginx y Docker Compose

- [x] 3.1 Actualizar `Content-Security-Policy` en `infra/nginx/default.conf` para autorizar `https://accounts.google.com/gsi/` (`script-src`, `style-src`, `frame-src`, `connect-src`) y añadir `GOOGLE_CLIENT_ID` a `docker-compose.yml` y `.env.example` (vacío por defecto); verificar con `docker compose config -q`.

## 4. Cliente web React: botón Google y adaptación de Seguridad en /cuenta

- [x] 4.1 Actualizar `frontend/src/shared/api/types.ts`, `frontend/src/shared/api/endpoints/auth.ts`, `frontend/src/shared/messages/errorCatalog.ts` y `frontend/src/app/providers/AuthProvider.tsx` añadiendo `getAuthProviders`, `loginWithGoogle`, `auth_provider`/`has_password` y mensajes para `INVALID_GOOGLE_TOKEN`, `GOOGLE_AUTH_UNAVAILABLE` y `ADMIN_LOCAL_LOGIN_REQUIRED`; crear `frontend/src/features/auth/GoogleSignInButton.tsx` e integrarlo en `LoginPage.tsx` y `RegisterPage.tsx`; adaptar `AccountPage.tsx` (pestaña Seguridad) cuando `profile.has_password === false`.
- [x] 4.2 Añadir y actualizar pruebas Vitest en `frontend/tests/GoogleSignIn.test.tsx` y `frontend/tests/AccountAndHelp.test.tsx` cubriendo visibilidad/degradación del botón Google, flujo `loginWithGoogle` en memoria y eliminación de cuenta sin contraseña local; verificar con `npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend run test && npm --prefix frontend run build`.

## 5. Verificación integrada en vivo

- [x] 5.1 Ejecutar las suites completas de contratos, `identity`, `frontend` y `openspec validate --all --strict --no-interactive`, reconstruir y levantar `identity-migrate`, `identity` y `nginx`, y verificar en vivo en `http://localhost:8080` (`GET /api/v1/auth/providers`, cabecera CSP en Nginx, flujo de inicio de sesión real con Google cuando `GOOGLE_CLIENT_ID` esté configurado).
