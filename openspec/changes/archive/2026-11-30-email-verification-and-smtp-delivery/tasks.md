# Tasks

## 1. ADR y contratos de interfaz

- [x] 1.1 Redactar `docs/adr/0020-verificacion-correo-y-entrega-smtp-brevo.md` documentando la verificación obligatoria de correo (A1), el uso de Brevo por SMTP estándar con STARTTLS, la red de salida controlada (`egress`) y el manejo resiliente de errores; verificar que `docs/adr/README.md` quede actualizado y el archivo exista.
- [x] 1.2 Actualizar `contracts/openapi/identity.openapi.json`, `contracts/operations.json` y `contracts/security-matrix.json` añadiendo `POST /api/v1/auth/verify-email` (`identity_verify_email`), `POST /api/v1/auth/resend-verification` (`identity_resend_verification`), `email_verified` en `ProfileResponse` y la respuesta `403 EMAIL_NOT_VERIFIED` en `POST /api/v1/auth/login`; verificar ejecutando `bash scripts/check_contracts.sh` en verde.

## 2. Servicio Identity: migración, adaptador SMTP Brevo y verificación A1

- [x] 2.1 Crear la migración Alembic `services/identity/migrations/versions/0006_email_verification.py` (añadiendo `users.email_verified_at`, rellenando `email_verified_at = created_at` para usuarios `ACTIVE` existentes y creando `email_verification_tokens` con índices) y actualizar `services/identity/app/domain/models.py` y `services/identity/app/cli.py` (`create-admin` crea administradores ya verificados); verificar `upgrade`/`downgrade` y pruebas de modelos en `services/identity/tests/`.
- [x] 2.2 Implementar `SmtpEmailSender` (STARTTLS en `smtp-relay.brevo.com:587`, lectura de `SMTP_PASSWORD` / `SMTP_PASSWORD_FILE`, timeout 10 s, plantillas multipart `text/plain` + `text/html` en español con `PUBLIC_APP_URL` para verificación y recuperación, enmascaramiento de correo y cero tokens en logs) en `services/identity/app/infrastructure/email.py`; verificar con pruebas unitarias positivas y negativas (mock SMTP, fallo de autenticación, timeout, sin filtrar tokens).
- [x] 2.3 Actualizar `services/identity/app/api/{auth.py,profile.py,internal.py,schemas.py}`: emisión de token SHA-256 (24 h) y envío en `register` (`email_verified: false`), bloqueo `403 EMAIL_NOT_VERIFIED` en `login` solo tras validar contraseña Argon2id, nuevos endpoints `POST /api/v1/auth/verify-email` (atómico `SELECT ... FOR UPDATE`) y `POST /api/v1/auth/resend-verification` (`202` genérico con enfriamiento de 60 s e invalidación previa), confirmación de `email_verified_at` en `password-recovery/confirm`, revocación en `profile/delete`, y `active = (status == "ACTIVE" and email_verified_at is not None)` en `GET /internal/users/{id}/contact`; verificar con pruebas pytest en `services/identity/tests/` (positivas, negativas, anti-enumeración y degradación SMTP).

## 3. Servicio Notification: plantilla SMTP con enlace y contacto verificado

- [x] 3.1 Actualizar `services/notification/app/infrastructure/email.py` para que `SmtpEmailDeliveryAdapter` lea `PUBLIC_APP_URL` y envíe correo multipart (`text/plain` + `text/html`) en español con enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}` sin adjuntar fotografías ni secretos; verificar con pruebas unitarias en `services/notification/tests/` (envío válido, enlace correcto, omisión cuando `active = false`, reintento ante fallo SMTP sin perder aviso interno).

## 4. Entorno Docker Compose, red de salida y secretos locales

- [x] 4.1 Actualizar `docker-compose.yml`, `.env.example` y `scripts/prepare_local.py` para generar el archivo secreto opcional `smtp_password` (ignorado por Git), pasar `EMAIL_SENDER_MODE`, `EMAIL_DELIVERY_MODE`, `PUBLIC_APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `SMTP_USER`, `SMTP_USE_TLS` y `SMTP_PASSWORD_FILE` a `identity` y `notification-consumer`, y conectar ambos servicios a la red `edge` (egress SMTP sin exponer puertos de host); verificar que `python3 scripts/prepare_local.py` y `docker compose config` pasen sin errores.

## 5. Cliente web React: verificación, reenvío y manejo de EMAIL_NOT_VERIFIED

- [x] 5.1 Actualizar `frontend/src/shared/api/types.ts`, `frontend/src/shared/api/endpoints/auth.ts`, `frontend/src/shared/messages/errorCatalog.ts` y `frontend/src/app/router.tsx` añadiendo `email_verified`, `verifyEmail`, `resendVerification`, catálogo para `EMAIL_NOT_VERIFIED` y ruta pública `/verificar-correo`; crear `frontend/src/features/auth/VerifyEmailPage.tsx` y actualizar `RegisterPage.tsx` (estado post-registro con botón de reenvío) y `LoginPage.tsx` (botón directo de reenvío ante `403 EMAIL_NOT_VERIFIED`).
- [x] 5.2 Añadir y actualizar pruebas Vitest en `frontend/tests/` cubriendo `/verificar-correo` (éxito automático desde `?token=`, error `INVALID_TOKEN` con reenvío), flujo post-registro y reenvío desde `/login` ante `EMAIL_NOT_VERIFIED`; verificar con `npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend run test && npm --prefix frontend run build`.

## 6. Verificación integrada de punta a punta

- [x] 6.1 Ejecutar las suites completas de contratos, `identity`, `notification`, `frontend` y validación OpenSpec (`openspec validate --all --strict --no-interactive`), reconstruir contenedores afectados (`identity`, `identity-migrate`, `notification-consumer`, `nginx`) y comprobar E2E en vivo en `http://localhost:8080` el ciclo registro → `403 EMAIL_NOT_VERIFIED` → verificación de token → login exitoso → recuperación de contraseña y verificación de envío SMTP con Brevo. *(Confirmados en vivo los 3 envíos reales desde `no-reply@agrodiagnostico.tech` con dominio autenticado en Brevo + Cloudflare: verificación de registro, recuperación de contraseña y aviso de diagnóstico finalizado).*
