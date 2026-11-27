# ADR-0017: Teléfono opcional del usuario (E.164) en Identity y preparación para canales futuros

- **Estado:** Aceptado
- **Fecha:** 2026-11-25
- **Cambio OpenSpec:** `openspec/changes/add-user-phone-number`

## Contexto

En el contexto agrícola de campo, muchos productores utilizan WhatsApp y su número telefónico móvil con mucha mayor frecuencia que el correo electrónico. Sin embargo, en la línea base actual el servicio `services/identity` solo almacena `email`, `password_hash` y `display_name`, mientras que el correo electrónico sigue siendo el canal oficial de inicio de sesión y recuperación de contraseña.

Capturar el teléfono desde ahora prepara la plataforma para futuras notificaciones por WhatsApp y mecanismos de verificación OTP sin romper cuentas existentes ni adelantar integraciones externas no aprobadas.

## Decisión

1. **Propiedad exclusiva en `services/identity`:**
   - Se añaden dos columnas aditivas a `identity.users` mediante la migración Alembic `0004_user_phone_number.py`:
     - `phone_number` (`VARCHAR(20)`, nullable)
     - `phone_verified_at` (`TIMESTAMPTZ`, nullable)
   - Ningún otro servicio lee directamente `identity.users`. Cuando en el futuro se implemente un canal WhatsApp en `services/notification`, deberá leerlo mediante el contrato interno firmado Ed25519 (`GET /internal/users/{id}/contact`).
2. **Formato estricto E.164 y captura opcional:**
   - `phone_number` es opcional al registrarse (`POST /api/v1/auth/register`) y editable o removible (`null`) desde `PATCH /api/v1/profile`.
   - Cuando está presente, debe cumplir estrictamente E.164 (`^\+[1-9]\d{7,14}$`, `9..16` caracteres incluyendo `+`). Valores malformados se rechazan con `400 INVALID_REQUEST`.
3. **Unicidad parcial y anti-enumeración:**
   - Se crea un índice único parcial (`uq_users_phone_number_not_null`) sobre `users(phone_number) WHERE phone_number IS NOT NULL`, garantizando que un mismo número no pueda asignarse a dos cuentas simultáneamente mientras se permiten múltiples cuentas sin teléfono.
   - Tanto en `POST /api/v1/auth/register` como en `PATCH /api/v1/profile`, una colisión de teléfono devuelve `409 ACCOUNT_UNAVAILABLE` con mensaje neutro sin revelar qué campo colisionó ni datos de la otra cuenta.
4. **Separación estricta entre captura y verificación de seguridad:**
   - `phone_verified_at` permanece `NULL` en esta fase (expuesto como `phone_verified: false` en API).
   - Cualquier cambio o eliminación de `phone_number` en `PATCH /api/v1/profile` reinicia `phone_verified_at = NULL`.
   - Un teléfono no verificado (`phone_verified_at IS NULL`) **nunca** puede usarse para recuperación de contraseña, códigos de seguridad ni inicio de sesión.
5. **Visibilidad administrativa solo lectura:**
   - `GET /api/v1/admin/users` (y respuestas `AdminUser` de bloqueo/activación) incluyen `phone_number` y `phone_verified` en solo lectura para soporte, sin habilitar edición administrativa directa ni exponer el número en logs.

## Consecuencias

- **Positivas:** compatibilidad 100 % retroactiva con clientes y registros previos; datos normalizados listos para Meta WhatsApp Cloud API / Twilio en una fase futura; cero exposición de enumeración ni secuestro de cuentas mediante números no verificados.
- **Límites explícitos:** no se integra WhatsApp, SMS ni OTP en este cambio; la UI debe informar con claridad que el teléfono permanece sin verificar y que los avisos por WhatsApp se habilitarán más adelante.
