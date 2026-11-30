# Design

## Context

Véase `proposal.md` (sección *Why*). Actualmente `services/identity` cuenta con autenticación local (Argon2id + Ed25519 + refresh rotativo con cookies `__Secure-agro_refresh` y `csrf_token`), verificación obligatoria de correo (ADR-0020), salida de red `edge` en Docker Compose y dependencias `pyjwt>=2.8.0` + `cryptography>=42.0.0` ya instaladas. `infra/nginx/default.conf` aplica una cabecera `Content-Security-Policy` estricta que actualmente solo autoriza `'self'`.

## Goals / Non-Goals

**Goals:**
- Permitir registro e inicio de sesión en un clic con Google (Google Identity Services / OIDC ID Token) como método híbrido junto al acceso local con correo y contraseña.
- Descubrir la configuración pública de proveedores en tiempo de ejecución (`GET /api/v1/auth/providers`) para mantener la imagen `nginx`/frontend 100 % portable entre entornos sin recompilar Vite al cambiar `GOOGLE_CLIENT_ID`.
- Verificar criptográficamente el ID Token de Google en el backend usando `PyJWT` (`RS256` + `PyJWKClient` con caché de claves públicas de Google) sin añadir dependencias externas nuevas.
- Preservar todos los invariantes de seguridad: validación estricta de `Origin`, sesiones Ed25519 + refresh rotativo idénticas, sin auto-vinculación sobre cuentas `ADMIN` ni reactivación de cuentas `BLOCKED`/`DELETED`, y soporte limpio para cuentas `GOOGLE` sin contraseña local en `/cuenta`.

**Non-Goals:**
- Eliminar el registro o inicio de sesión tradicional con correo y contraseña (se mantiene el modelo híbrido).
- Implementar otros proveedores OAuth (Apple, GitHub, Facebook) o solicitar scopes de Google Drive/Calendar (solo se usa identidad básica OIDC: `sub`, `email`, `email_verified`, `name`).
- Desvinculación manual de Google desde `/cuenta` (puede añadirse luego cuando exista configuración de contraseña directa).

## Decisions

### D1. Google Identity Services (ID Token en `POST /api/v1/auth/google`) sin Client Secret
- **Decisión**: Usar el botón oficial de Google Identity Services (`https://accounts.google.com/gsi/client`) en el frontend para obtener el ID Token firmado por Google y enviarlo a `POST /api/v1/auth/google` con encabezado `Origin` obligatorio. El backend valida firma `RS256` contra `https://www.googleapis.com/oauth2/v3/certs` (`PyJWKClient` cacheado 1 hora, timeout 10 s), `aud == GOOGLE_CLIENT_ID`, `iss in {"https://accounts.google.com", "accounts.google.com"}`, `exp`, `sub` no vacío y `email_verified == True`.
- **Alternativas descartadas**:
  - Authorization Code Flow con redirect en backend: requiere `GOOGLE_CLIENT_SECRET`, estado CSRF de redirección adicional y callback URL por entorno; el flujo GIS ID Token entrega exactamente la misma garantía criptográfica OIDC con menor superficie de ataque y sin secretos OAuth que rotar.

### D2. Descubrimiento en runtime mediante `GET /api/v1/auth/providers`
- **Decisión**: Exponer `GET /api/v1/auth/providers` devolviendo `{"google_enabled": bool, "google_client_id": string | null}` desde `services/identity` según `GOOGLE_CLIENT_ID`. Cuando `GOOGLE_CLIENT_ID` está vacío, el endpoint devuelve `{"google_enabled": false, "google_client_id": null}`, `POST /api/v1/auth/google` responde `503 GOOGLE_AUTH_UNAVAILABLE` y el frontend omite el botón de Google sin cargar scripts externos.
- **Alternativas descartadas**:
  - Variable de compilación `VITE_GOOGLE_CLIENT_ID`: obligaría a reconstruir la imagen Docker de `nginx` cada vez que cambie el entorno o se desactive Google.

### D3. Reglas de creación y vinculación de cuentas (`google_sub` + `auth_provider`)
- **Decisión**: Añadir a `users` la columna `google_sub` (`String(255)`, nullable, índice único parcial `WHERE google_sub IS NOT NULL`) y `auth_provider` (`'LOCAL' | 'GOOGLE' | 'BOTH'`, default `'LOCAL'`).
  1. Búsqueda prioritaria por `google_sub`: si existe y `status == "ACTIVE"`, iniciar sesión (`GOOGLE_LOGIN_SUCCESS`); si `status != "ACTIVE"`, rechazar `401 INVALID_CREDENTIALS` (`GOOGLE_LOGIN_FAILED`).
  2. Si no existe por `google_sub`, buscar por `email`:
     - Si `status != "ACTIVE"`: rechazar `401 INVALID_CREDENTIALS` (nunca reactivar cuentas bloqueadas o eliminadas).
     - Si `role == "ADMIN"`: rechazar `403 ADMIN_LOCAL_LOGIN_REQUIRED` (protege cuentas privilegiadas frente a vinculación implícita por correo).
     - Si `user.google_sub` ya pertenece a otro `sub`: rechazar `409 ACCOUNT_UNAVAILABLE`.
     - Si `role == "USER"` y `status == "ACTIVE"`: vincular `google_sub`, fijar `email_verified_at = COALESCE(email_verified_at, NOW())`, actualizar `auth_provider = "BOTH"` (si tenía contraseña local) y emitir sesión (`GOOGLE_ACCOUNT_LINKED`, `GOOGLE_LOGIN_SUCCESS`).
  3. Si no existe por `google_sub` ni `email`: crear usuario `USER` `ACTIVE` con `email_verified_at = NOW()`, `google_sub = claims.sub`, `auth_provider = "GOOGLE"`, `password_hash = "!GOOGLE_ONLY!"` (sentinela que nunca valida con Argon2id) y `display_name` saneado (1–100 caracteres), auditar `USER_REGISTERED_GOOGLE` + `GOOGLE_LOGIN_SUCCESS` y emitir sesión.

### D4. Ciclo de vida de cuentas `GOOGLE` en perfil, recuperación y borrado
- **Decisión**:
  - `ProfileResponse` añade `auth_provider` (`"LOCAL" | "GOOGLE" | "BOTH"`) y `has_password` (`boolean`, derivado de `password_hash` no sentinela).
  - Si un usuario `GOOGLE` (`has_password == false`) completa `POST /api/v1/auth/password-recovery/confirm`, su nueva contraseña Argon2id eleva `auth_provider` a `"BOTH"` (`has_password = true`).
  - `POST /api/v1/profile/delete` exige `current_password` siempre que `has_password == true` (todas las cuentas locales, híbridas y `ADMIN`); únicamente cuando `has_password == false` (`auth_provider == "GOOGLE"`), permite `current_password` omitido o `null` siempre que `UserBearer`, `Origin` y `confirmation == "ELIMINAR"` sean válidos. En todos los casos limpia `google_sub = NULL` en la transacción de anonimización.

### D5. Política CSP estricta en Nginx y pruebas determinísticas
- **Decisión**: Actualizar `Content-Security-Policy` en `infra/nginx/default.conf` para permitir exclusivamente `https://accounts.google.com/gsi/client` (`script-src`), `https://accounts.google.com/gsi/style` (`style-src`) y `https://accounts.google.com/gsi/` (`frame-src` y `connect-src`). En `services/identity`, encapsular la verificación OIDC tras un protocolo inyectable `GoogleTokenVerifier` (`set_google_token_verifier`) para probar todos los casos positivos y negativos sin red externa.

## Risks / Trade-offs

- **[Indisponibilidad temporal del endpoint JWKS de Google]** → `PyJWKClient` cachea claves por 1 hora con timeout acotado (10 s); ante fallo de red responde `503 GOOGLE_AUTH_UNAVAILABLE` sin afectar login local.
- **[Confusión de un usuario `GOOGLE` en `/cuenta → Seguridad`]** → La UI lee `has_password` y muestra un aviso claro indicando que su acceso está gestionado por Google, con enlace opcional a «Definir contraseña mediante recuperación» y borrado de cuenta adaptado.
- **[Bloqueo por CSP o falta de origen autorizado en Google Cloud Console]** → CSP explícita para `accounts.google.com/gsi/` en Nginx y guía clara de orígenes (`http://localhost:8080` y `https://agrodiagnostico.tech`).

## Migration Plan

1. Ejecutar migración aditiva `services/identity/migrations/versions/0007_google_oauth_signin.py` (añade `users.google_sub` nullable con índice único parcial y `users.auth_provider` con `server_default='LOCAL'`). Todas las cuentas previas quedan automáticamente como `LOCAL`.
2. Desplegar `identity` y `nginx`. Sin `GOOGLE_CLIENT_ID` en `.env`, el servicio mantiene Google desactivado de forma segura.
3. Activar Google definiendo `GOOGLE_CLIENT_ID=<id>.apps.googleusercontent.com` en `.env` y reiniciando únicamente `identity`.
4. **Rollback**: vaciar `GOOGLE_CLIENT_ID` desactiva Google al instante; `alembic downgrade -1` elimina el índice y las dos columnas sin afectar cuentas locales.
