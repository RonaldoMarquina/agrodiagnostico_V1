# ADR-0020: Verificación obligatoria de correo electrónico (A1) y entrega SMTP transaccional con Brevo

- **Estado:** Aceptada
- **Fecha:** 2026-11-30
- **Alcance:** `services/identity`, `services/notification`, `contracts/`, `docker-compose.yml`, `frontend/`
- **Referencias:** `openspec/changes/email-verification-and-smtp-delivery/`, `docs/adr/0014-notificaciones-y-contacto-interno.md`, `docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md`

## Contexto

AgroDiagnóstico V1 ya contempla registro, recuperación de contraseña y notificaciones por correo opcionales (`email_enabled`), pero en el estado previo:
1. `POST /api/v1/auth/register` creaba cuentas `ACTIVE` sin comprobar la titularidad del correo electrónico (`email_verified_at` no existía).
2. `services/identity/app/infrastructure/email.py` únicamente contaba con adaptadores `InMemoryEmailSender` y `LoggingEmailSender`, sin envío real SMTP.
3. `services/notification/app/infrastructure/email.py` implementaba `SmtpEmailDeliveryAdapter`, pero `docker-compose.yml` no pasaba variables ni secretos SMTP y tanto `identity` como `notification-consumer` estaban aislados exclusivamente en redes `internal: true` sin conectividad saliente hacia servidores SMTP externos.

## Decisión

1. **Verificación obligatoria de correo en registro (opción A1):**
   - Se añade `users.email_verified_at` (nullable, UTC) y la tabla `email_verification_tokens(id, user_id, token_hash, created_at, expires_at, used_at)` mediante migración Alembic `0006_email_verification.py`. Las cuentas `ACTIVE` ya existentes en PostgreSQL se marcan verificadas (`email_verified_at = created_at`) y `python -m app.cli create-admin` crea administradores ya verificados.
   - `POST /api/v1/auth/register` crea la cuenta con `email_verified_at = NULL`, almacena el hash SHA-256 de un token de 256 bits con vigencia de 24 horas y despacha el correo con enlace `{PUBLIC_APP_URL}/verificar-correo?token=<token>`. Los errores transitorios de SMTP se absorben y registran con correo enmascarado sin revertir el registro ni exponer el token.
   - `POST /api/v1/auth/login` comprueba primero existencia, `status == "ACTIVE"` y hash Argon2id (respondiendo `401 INVALID_CREDENTIALS` en cualquier fallo, sin enumeración); únicamente cuando la contraseña coincide para un usuario `ACTIVE` con `email_verified_at IS NULL` responde `403 EMAIL_NOT_VERIFIED` y registra `LOGIN_UNVERIFIED_BLOCKED` en `audit_logs`.
   - Se incorporan `POST /api/v1/auth/verify-email` (consumo atómico de un solo uso con `SELECT ... FOR UPDATE`, evento `EMAIL_VERIFIED`) y `POST /api/v1/auth/resend-verification` (respuesta `202` genérica siempre sin enumeración, enfriamiento de 60 segundos e invalidación de tokens previos).
   - `POST /api/v1/auth/password-recovery/confirm` marca `email_verified_at = COALESCE(email_verified_at, NOW())` al quedar demostrada la posesión del buzón. `POST /api/v1/profile/delete` limpia `email_verified_at` y revoca también `email_verification_tokens`.
   - `GET /internal/users/{id}/contact` reporta `active = (user.status == "ACTIVE" and user.email_verified_at is not None)`, impidiendo automáticamente que `notification` envíe correos a direcciones no verificadas.

2. **Entrega SMTP estándar con Brevo (`STARTTLS` puerto `587`):**
   - Se selecciona **Brevo** (`smtp-relay.brevo.com:587`, STARTTLS) como proveedor inicial de correo transaccional (plan gratuito de 300 correos/día compatible con SPF/DKIM en Cloudflare) mediante `smtplib` de la biblioteca estándar de Python, evitando acoplamiento a SDKs propietarios y permitiendo cambiar de proveedor únicamente mediante variables de entorno.
   - Tanto `services/identity` (`SmtpEmailSender`) como `services/notification` (`SmtpEmailDeliveryAdapter`) envían mensajes multipart (`text/plain` + `text/html`) en español con enlaces construidos desde `PUBLIC_APP_URL`, timeout de `10 s`, secretos fuera de Git (`SMTP_PASSWORD_FILE` o `SMTP_PASSWORD`) y logs libres de tokens o contraseñas.
   - Por defecto en local y CI se mantienen `EMAIL_SENDER_MODE=logging` / `memory` y `EMAIL_DELIVERY_MODE=logging` / `memory` para evitar tráfico externo en pruebas automatizadas.

3. **Conectividad saliente controlada (`egress`):**
   - `identity` y `notification-consumer` se conectan a la red `edge` de Docker Compose únicamente para tráfico saliente DNS/SMTP (sin publicar puertos `ports:` hacia el host; `nginx` sigue siendo el único punto de entrada HTTP/HTTPS).

## Consecuencias

- **Positivas:** Se cierra el ciclo real de correo de extremo a extremo (registro verificado, recuperación de contraseña y avisos de diagnóstico), se evita el envío a buzones inventados o ajenos y el protocolo SMTP estándar mantiene portabilidad total ante cambios futuros de proveedor.
- **Compromisos:** Los flujos de integración y pruebas E2E que registran cuentas nuevas deben completar la verificación de correo antes del primer login. En despliegue público será obligatorio configurar registros SPF/DKIM/DMARC en Cloudflare para maximizar la entregabilidad.
