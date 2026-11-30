# Design

## Context

Véase `proposal.md` (sección *Why*) para la motivación. Actualmente:
- `services/identity` registra usuarios directamente con `status = "ACTIVE"` sin campo `email_verified_at` y su módulo `app/infrastructure/email.py` solo incluye `InMemoryEmailSender` y `LoggingEmailSender`.
- `services/notification` ya incluye `SmtpEmailDeliveryAdapter` (`app/infrastructure/email.py`), pero `docker-compose.yml` no le inyecta variables/secretos SMTP y tanto `identity` como `notification-consumer` están conectados exclusivamente a las redes `persistence` y `application`, ambas declaradas `internal: true` (sin salida a Internet).
- `frontend/src/features/auth/PasswordResetPage.tsx` ya lee `?token=` desde la URL en `/restablecer-contrasena`, pero aún no existe `/verificar-correo` ni manejo dedicado para `403 EMAIL_NOT_VERIFIED`.

## Goals / Non-Goals

**Goals:**
- Exigir verificación de correo (opción A1) para nuevas cuentas antes del primer login, preservando anti-enumeración en registro (`409 ACCOUNT_UNAVAILABLE`), reenvío (`202` genérico), recuperación (`202` genérico) y credenciales incorrectas (`401 INVALID_CREDENTIALS`).
- Habilitar envío SMTP real con STARTTLS (Brevo `smtp-relay.brevo.com:587`) desde `services/identity` y `services/notification` usando secretos fuera de Git y conectividad `egress` controlada en Docker Compose.
- Incluir enlaces navegables (`PUBLIC_APP_URL`) y contenido limpio en español (multipart `text/plain` + `text/html`) para verificación de correo, recuperación de contraseña y avisos de diagnóstico finalizado.
- Mantener 100 % determinísticas las pruebas automatizadas y el entorno local sin credenciales SMTP (modos `memory`/`logging` por defecto) y migrar sin fricción las cuentas ya existentes en PostgreSQL.

**Non-Goals:**
- Compra de dominio, certificados TLS de Nginx, DNS Cloudflare (SPF/DKIM/DMARC) ni `docker-compose.prod.yml` (se abordarán en el cambio separado de despliegue productivo).
- Verificación de número de teléfono o envío por WhatsApp/SMS (se conserva `phone_verified_at = NULL`).
- Cola asíncrona separada para correos de `identity` (el volumen de registro/recuperación es bajo y los timeouts SMTP se acotan a 10 s con absorción segura de errores).

## Decisions

### D1. Verificación bloqueante (A1) con respuesta `403 EMAIL_NOT_VERIFIED` solo tras Argon2id
- **Decisión**: `users.email_verified_at` (`DateTime(timezone=True)`, nullable) se fija en `NULL` en nuevos registros. En `POST /api/v1/auth/login` se verifica primero que exista el usuario, `status == "ACTIVE"` y que la contraseña coincida con Argon2id; si cualquiera de esas condiciones falla se devuelve `401 INVALID_CREDENTIALS`. Solo si la contraseña coincide y `email_verified_at IS NULL`, se devuelve `403` con código `EMAIL_NOT_VERIFIED` y se registra `LOGIN_UNVERIFIED_BLOCKED` en `audit_logs`.
- **Alternativas descartadas**:
  - Devolver `401` genérico también para no verificados: impide que el usuario legítimo sepa que debe confirmar su correo y bloquea el botón directo de reenvío en `/login`.
  - Verificar `email_verified_at` antes de comprobar contraseña: filtraría qué correos existen y están pendientes de verificación (enumeración).

### D2. Tokens de verificación de correo hasheados (SHA-256), TTL 24 h y cooldown de 60 s
- **Decisión**: Crear tabla `email_verification_tokens(id, user_id FK CASCADE, token_hash UNIQUE, created_at, expires_at, used_at)` siguiendo el patrón exacto de `password_recovery_tokens`. Los tokens crudos tienen 256 bits (`generate_secure_token(32)`), nunca se guardan en claro ni se registran en logs y caducan en 24 horas. `POST /api/v1/auth/verify-email` usa `SELECT ... FOR UPDATE` para consumo atómico de un solo uso e invalida el resto de tokens abiertos del mismo usuario. `POST /api/v1/auth/resend-verification` aplica una ventana de enfriamiento de 60 segundos basada en el último `created_at` del usuario (sin requerir Redis como dependencia obligatoria) y responde siempre `202` genérico.
- **Alternativas descartadas**:
  - JWT auto-contenido sin tabla: no permite invalidación inmediata al reenviar ni consumo estricto de un solo uso.
  - Rate limit dependiente de Redis: violaría la invariante de `AGENTS.md` de no romper flujos base ante caída de Redis.

### D3. Convergencia entre recuperación de contraseña, contacto interno y borrado de cuenta
- **Decisión**:
  - `POST /api/v1/auth/password-recovery/confirm` ejecuta `email_verified_at = COALESCE(email_verified_at, NOW())` e invalida tokens de verificación pendientes, evitando que un usuario que olvidó su clave antes de verificar quede atrapado (al recibir el enlace de recuperación en su buzón ya demostró posesión del correo).
  - `GET /internal/users/{id}/contact` devuelve `active = (user.status == "ACTIVE" and user.email_verified_at is not None)` sin alterar el esquema JSON vigente, evitando automáticamente que `notification` envíe correos a buzones no verificados.
  - `POST /api/v1/profile/delete` limpia `email_verified_at = NULL` y revoca todos los `email_verification_tokens` en la misma transacción atómica de anonimización.

### D4. Proveedor SMTP transaccional (Brevo STARTTLS) y plantillas compartidas por servicio
- **Decisión**: Documentar la selección de **Brevo** (`smtp-relay.brevo.com`, puerto `587`, `STARTTLS`) en `docs/adr/0020-verificacion-correo-y-entrega-smtp-brevo.md` como proveedor inicial gratuito (300 correos/día) totalmente portable mediante protocolo SMTP estándar (`smtplib` de la biblioteca estándar de Python, sin nuevas dependencias externas en `pyproject.toml`).
  - `services/identity/app/infrastructure/email.py` añade `SmtpEmailSender` (seleccionado cuando `EMAIL_SENDER_MODE=smtp`), enviando `EmailMessage` multipart (`text/plain` + `text/html`) con enlaces `{PUBLIC_APP_URL}/verificar-correo?token=...` y `{PUBLIC_APP_URL}/restablecer-contrasena?token=...`, timeout de `10 s`, máscara de correo en logs y retorno booleano `False` sin lanzar excepciones no controladas hacia el endpoint HTTP.
  - `services/notification/app/infrastructure/email.py` extiende `SmtpEmailDeliveryAdapter` para leer `PUBLIC_APP_URL` y construir cuerpo multipart (`text/plain` + `text/html`) con enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}`, manteniendo intacta la clase `EmailDeliveryError` para reintentos acotados en `notification-consumer`.
- **Alternativas descartadas**:
  - SDK propietario de Brevo/Resend: acopla los servicios a un solo proveedor y añade dependencias; SMTP estándar permite cambiar entre Brevo, Resend, SES o Mailpit solo ajustando variables de entorno.

### D5. Red de salida controlada (`egress`) y secretos SMTP en Docker Compose
- **Decisión**: Conectar `identity` y `notification-consumer` a la red `edge` (que permite salida DNS/TCP 587 hacia `smtp-relay.brevo.com`, sin exponer ningún puerto `ports:` en el host — únicamente `nginx` publica puerto externo). El secreto `smtp_password` se lee desde archivo (`SMTP_PASSWORD_FILE=/run/secrets/smtp_password`, generado vacío por `scripts/prepare_local.py` si no existe para que Compose siempre arranque sin romperse, o desde variable `SMTP_PASSWORD` si el operador lo prefiere en `.env`). Por defecto en `.env.example`: `EMAIL_SENDER_MODE=logging`, `EMAIL_DELIVERY_MODE=logging`, `PUBLIC_APP_URL=http://localhost:8080`, `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USE_TLS=true`.
- **Alternativas descartadas**:
  - Quitar `internal: true` a `persistence` o `application`: debilitaría el aislamiento de PostgreSQL, RabbitMQ y S3.

### D6. Migración de cuentas existentes y compatibilidad de pruebas
- **Decisión**: La migración Alembic `0006_email_verification.py` añade `email_verified_at` como nullable, ejecuta `UPDATE users SET email_verified_at = created_at WHERE status = 'ACTIVE' AND email_verified_at IS NULL` para no bloquear usuarios ya existentes (`admin`, cuentas locales previas) y crea `email_verification_tokens` con índices en `user_id` y `token_hash`. Las cuentas creadas por `python -m app.cli create-admin` quedan verificadas al crearse (`email_verified_at = NOW()`). En las pruebas de integración/E2E existentes se actualiza el flujo de registro para verificar el correo (o consultar el token del `InMemoryEmailSender` en unit tests) validando el comportamiento real A1.

## Risks / Trade-offs

- **[Fallo o lentitud del servidor SMTP en `/register` o `/password-recovery`]** → Timeout estricto de `10 s` en `smtplib.SMTP`, captura de `OSError`/`SMTPException`, respuesta normal (`201` o `202`) y botón de reenvío en frontend; nunca se bloquea la creación de la cuenta ni se filtra si un correo existe.
- **[Brevo sin remitente/dominio verificado rebota o va a spam]** → En local usar un remitente verificado en Brevo (`Senders`), y documentar el paso de SPF/DKIM en Cloudflare para producción.
- **[Pruebas heredadas de `identity` o scripts de entorno que asumen login inmediato tras `/register`]** → Auditar y actualizar pruebas unitarias/integración de `services/identity`, `frontend/tests` y `scripts/check_environment.py` (o proveer bandera explícita solo para entornos de smoke sin buzón si algún script externo no lee tokens — evaluando durante la implementación para mantener `EMAIL_VERIFICATION_REQUIRED=true` por defecto en runtime).
- **[Exposición accidental de tokens en logs o historial del navegador]** → Nunca loguear `raw_token`; en `/verificar-correo` consumir el token al montar y reemplazar el historial (`window.history.replaceState`) o navegar al completar.

## Migration Plan

1. Ejecutar `alembic upgrade head` en `services/identity` (migración `0006_email_verification.py`): aditiva, rellena `email_verified_at = created_at` para usuarios `ACTIVE` existentes y crea `email_verification_tokens`.
2. Desplegar `identity`, `notification-consumer` y `nginx` (frontend). Con `EMAIL_SENDER_MODE=logging` y `EMAIL_DELIVERY_MODE=logging` el arranque es seguro sin credenciales SMTP.
3. Activar envío real configurando `EMAIL_SENDER_MODE=smtp`, `EMAIL_DELIVERY_MODE=smtp`, `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_FROM`, `PUBLIC_APP_URL` y el secreto `smtp_password` en `.local/persistence/smtp_password` (fuera de Git).
4. **Rollback**: revertir `EMAIL_SENDER_MODE=logging` / `EMAIL_DELIVERY_MODE=logging` desactiva inmediatamente el tráfico SMTP sin pérdida de datos; `alembic downgrade -1` elimina `email_verification_tokens` y `users.email_verified_at` de forma limpia.
