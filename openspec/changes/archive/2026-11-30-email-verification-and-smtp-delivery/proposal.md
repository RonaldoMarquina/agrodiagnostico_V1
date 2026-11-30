# Proposal

## Why

AgroDiagnóstico V1 ya implementa registro, recuperación de contraseña y notificaciones de diagnóstico, pero actualmente ningún correo llega a destinatarios reales: `services/identity` solo posee adaptadores en memoria/log sin envío SMTP ni verificación de correo al registrarse, y `services/notification` tiene un adaptador SMTP en código que no recibe variables/secretos ni cuenta con salida de red (`egress`) en Docker Compose. Antes del despliegue público con dominio propio, es necesario cerrar de extremo a extremo la verificación obligatoria de correo en el registro (opción A1) y el envío transaccional real mediante SMTP (Brevo) para verificación, recuperación de contraseña y avisos de diagnóstico finalizado.

## What Changes

- **Verificación obligatoria de correo en registro (A1 — `services/identity`)**:
  - Migración Alembic `0006` en `identity`: añade `email_verified_at` a `users` (rellenando cuentas existentes con `created_at` para no romper usuarios actuales) y crea la tabla `email_verification_tokens` (tokens criptográficos de 256 bits almacenados solo como hash SHA-256, vigencia de 24 horas y uso único).
  - `POST /api/v1/auth/register` persiste `email_verified_at = NULL`, genera token de verificación y despacha el correo con enlace `{PUBLIC_APP_URL}/verificar-correo?token=<token>` (sin fallar el registro si el proveedor SMTP tiene un error transitorio).
  - Nuevos endpoints públicos:
    - `POST /api/v1/auth/verify-email`: valida y consume el token de un solo uso, marca `email_verified_at = NOW()`, registra `EMAIL_VERIFIED` en `audit_logs` y responde `200`.
    - `POST /api/v1/auth/resend-verification`: acepta `{email}` y responde siempre `202` genérico sin enumeración de cuentas; si la cuenta existe, está `ACTIVE` y no verificada (respetando cooldown anti-abuso), invalida tokens previos y reenvía un nuevo enlace.
  - **BREAKING (comportamiento de login para cuentas nuevas sin verificar)**: `POST /api/v1/auth/login` verifica primero credenciales Argon2id; si la cuenta no existe, está bloqueada/eliminada o la contraseña no coincide sigue respondiendo `401 INVALID_CREDENTIALS`, y únicamente cuando la contraseña coincide para una cuenta `ACTIVE` con `email_verified_at IS NULL` responde `403 EMAIL_NOT_VERIFIED`.
  - `POST /api/v1/auth/password-recovery/confirm` marca `email_verified_at = COALESCE(email_verified_at, NOW())` al comprobar propiedad del buzón, y `POST /api/v1/profile/delete` revoca también `email_verification_tokens` y limpia `email_verified_at = NULL`.
  - `ProfileResponse` incluye el campo de solo lectura `email_verified: boolean`.
- **Entrega transaccional real por SMTP Brevo (`services/identity` y `services/notification`)**:
  - Nuevo `SmtpEmailSender` en `services/identity/app/infrastructure/email.py` (STARTTLS en `smtp-relay.brevo.com:587`, secretos por archivo o entorno, timeouts acotados, enmascaramiento de correos y cero tokens en logs) con plantillas limpias en español (texto plano + HTML) para verificación de cuenta y recuperación de contraseña (`{PUBLIC_APP_URL}/restablecer-contrasena?token=<token>`).
  - Mejora de `SmtpEmailDeliveryAdapter` en `services/notification/app/infrastructure/email.py` para incluir enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}` y cuerpo multipart texto+HTML en español, asegurando que `GET /internal/users/{id}/contact` solo reporte `active = true` cuando `status == "ACTIVE"` y `email_verified_at IS NOT NULL`.
  - Cableado en `docker-compose.yml`, `.env.example` y `scripts/prepare_local.py`: variables `EMAIL_SENDER_MODE`, `EMAIL_DELIVERY_MODE`, `PUBLIC_APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_USE_TLS`, secreto externo `smtp_password` (opcional/ignorado por Git) y acceso controlado a red con salida (`egress`) para `identity` y `notification-consumer`.
- **Contratos, proxy y cliente web (`contracts/`, `infra/nginx/`, `frontend/`)**:
  - Actualización de `contracts/openapi/identity.openapi.json`, `contracts/operations.json` y `contracts/security-matrix.json` (+2 operaciones públicas).
  - Publicación de las rutas nuevas bajo `/api/v1/auth/` (ya cubiertas por el prefijo `/api/v1/auth/` en `infra/nginx/default.conf`, verificado con pruebas).
  - Frontend React: nueva pantalla `/verificar-correo`, estado claro post-registro con botón de reenvío, manejo de `403 EMAIL_NOT_VERIFIED` en `/login` con reenvío en un clic y actualización de `errorCatalog.ts`, `auth.ts`, `types.ts` y pruebas Vitest.
  - Nuevo ADR `docs/adr/0020-verificacion-correo-y-entrega-smtp-brevo.md`.

## Capabilities

### New Capabilities
<!-- Ninguna capacidad independiente nueva; el comportamiento extiende las capacidades existentes de identidad, perfil/recuperación, notificaciones y cliente web. -->

### Modified Capabilities
- `user-authentication-and-sessions`: añade verificación obligatoria de correo en registro (`email_verified_at`), nuevos endpoints `POST /api/v1/auth/verify-email` y `POST /api/v1/auth/resend-verification`, y respuesta `403 EMAIL_NOT_VERIFIED` en login cuando la contraseña coincide para una cuenta no verificada.
- `user-profile-and-password-management`: añade `email_verified` de solo lectura en `ProfileResponse`, revoca tokens de verificación al eliminar la cuenta y exige entrega SMTP configurable con enlace `{PUBLIC_APP_URL}/restablecer-contrasena?token=...` y captura resiliente de fallos en recuperación de contraseña.
- `user-notifications-and-delivery`: restringe el envío de correo únicamente a usuarios activos con correo verificado, añade enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}` en el correo SMTP y habilita conectividad controlada de salida (`egress`) y configuración SMTP en Compose.
- `web-client-and-offline-queue`: añade la ruta pública `/verificar-correo`, experiencia post-registro con reenvío y manejo de `403 EMAIL_NOT_VERIFIED` con botón de reenvío en `/login`.

## Impact

- **Backend**: `services/identity` (migración `0006`, modelos, `auth.py`, `internal.py`, `profile.py`, `schemas.py`, `email.py`, pruebas unitarias/integración), `services/notification` (`email.py`, pruebas).
- **Contratos y docs**: `contracts/openapi/identity.openapi.json`, `contracts/operations.json`, `contracts/security-matrix.json`, `docs/adr/0020-verificacion-correo-y-entrega-smtp-brevo.md`, `tests/contracts/`.
- **Infraestructura**: `docker-compose.yml`, `.env.example`, `scripts/prepare_local.py`.
- **Frontend**: `frontend/src/app/router.tsx`, `frontend/src/features/auth/{RegisterPage,LoginPage,VerifyEmailPage}.tsx`, `frontend/src/shared/api/{types.ts,endpoints/auth.ts}`, `frontend/src/shared/messages/errorCatalog.ts`, `frontend/tests/`.
- **Compatibilidad**: cuentas existentes en PostgreSQL se marcan verificadas automáticamente en la migración `0006`; en entorno de pruebas unitarias el modo por defecto (`memory`/`logging`) evita llamadas de red externas y mantiene todas las suites determinísticas.
