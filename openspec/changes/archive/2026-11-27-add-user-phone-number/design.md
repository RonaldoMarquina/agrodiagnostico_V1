# Design

## Context

Ver `proposal.md` para la motivación de producto. Actualmente `services/identity` almacena `email`, `password_hash`, `display_name`, `role`, `status`, `created_at` y `updated_at` en la tabla `users` (última migración: `services/identity/migrations/versions/0003_audit_context.py`). Los contratos OpenAPI viven en `contracts/schemas/common.schema.json` (`Profile`, `Register`, `ProfilePatch`, `AdminUser`) y `contracts/openapi/identity.openapi.json`, validados por `scripts/check_contracts.sh`.

Este cambio introduce la captura opcional, normalización y almacenamiento del número telefónico en `identity` sin acoplar `notification` ni habilitar mensajería/OTP prematuros.

## Goals / Non-Goals

**Goals:**
- Persistir `phone_number` (E.164, opcional, único cuando no es nulo) y `phone_verified_at` (nullable, siempre `NULL` en esta fase) en `identity.users` mediante migración aditiva reversible (`0004_user_phone_number.py`).
- Mantener 100 % compatibilidad hacia atrás con clientes y pruebas existentes que no envían `phone_number`.
- Preservar propiedades de seguridad anti-enumeración: una colisión de `phone_number` en `/auth/register` o `/profile` devuelve `409 ACCOUNT_UNAVAILABLE` con mensaje neutro idéntico al de colisión de correo.
- Exponer `phone_number` y `phone_verified` en `GET/PATCH /api/v1/profile` y en `GET /api/v1/admin/users` (solo lectura).
- Actualizar contratos OpenAPI, ADR `0017` y vistas React (`/registro`, `/cuenta`, `/admin/usuarios`) con validación Zod E.164 y comunicación honesta sobre el estado no verificado.

**Non-Goals:**
- Integrar Meta WhatsApp Cloud API, Twilio, SMS ni envío de códigos OTP.
- Habilitar login o recuperación de contraseña mediante teléfono.
- Modificar `services/notification` o `GET /internal/users/{id}/contact` (se ampliará únicamente cuando se diseñe el canal WhatsApp real).

## Decisions

### 1. Normalización y validación estricta en formato E.164
- **Decisión:** Definir un tipo compartido `PhoneE164` en `contracts/schemas/common.schema.json` y en `services/identity/app/api/schemas.py` con patrón `^\+[1-9]\d{7,14}$` (longitud total `9..16` caracteres incluyendo `+`). En entrada de backend, recortar espacios extremos (`strip`) y normalizar cadena vacía `""` a `None` (o exigir `null`/omitido en JSON estricto, mientras el frontend normaliza espacios internos del usuario antes de enviar).
- **Alternativa considerada:** Guardar números locales sin prefijo (`987654321`) o texto libre con guiones/paréntesis. Se descarta porque complica la unicidad (duplicados disfrazados con espacios) y falla con APIs futuras de WhatsApp/SMS que exigen E.164.

### 2. Unicidad parcial en PostgreSQL y protección contra carreras
- **Decisión:** Crear un índice único parcial en PostgreSQL (`CREATE UNIQUE INDEX uq_users_phone_number_not_null ON users (phone_number) WHERE phone_number IS NOT NULL`) y manejar `IntegrityError` tanto en `POST /api/v1/auth/register` como en `PATCH /api/v1/profile` traduciéndolo a `409 ACCOUNT_UNAVAILABLE` con mensaje neutro («No fue posible completar la operación con los datos proporcionados.» / «No fue posible registrar la cuenta con los datos proporcionados.»).
- **Alternativa considerada:** Verificar solo con `SELECT` previo en Python. Se descarta porque sufre condiciones de carrera bajo concurrencia; la restricción única parcial en PostgreSQL garantiza integridad atómica.
- **Compatibilidad SQLite en tests unitarios:** En SQLAlchemy `Index(..., unique=True, sqlite_where=..., postgresql_where=...)` funciona tanto en PostgreSQL 16 como en SQLite 3.8+, preservando todas las pruebas unitarias locales sin divergencias.

### 3. Separación entre dato capturado (`phone_number`) y verificación (`phone_verified_at`)
- **Decisión:** Almacenar `phone_verified_at` como `DateTime(timezone=True), nullable=True` y exponer en API el booleano derivado `phone_verified = user.phone_verified_at is not None`. Cualquier actualización de `phone_number` en `PATCH /api/v1/profile` cuyo valor difiera del actual establece `phone_verified_at = None`.
- **Alternativa considerada:** No incluir `phone_verified_at` todavía. Se descarta porque obliga a una segunda migración cuando llegue OTP y aumenta el riesgo de que un consumidor futuro asuma erróneamente que un teléfono almacenado está verificado.

### 4. `PATCH /api/v1/profile` verdaderamente parcial
- **Decisión:** `ProfilePatchRequest` acepta `display_name: Optional[str] = None` y `phone_number: Optional[str] = None` con `extra="forbid"`, validando mediante `model_fields_set` que al menos uno de los dos campos fue enviado (`minProperties: 1` en OpenAPI). Si `phone_number` está presente con valor `null`, limpia el teléfono del usuario; si se omite (`"phone_number" not in payload.model_fields_set`), conserva el teléfono existente sin alterarlo.
- **Alternativa considerada:** Exigir siempre ambos campos en `PATCH`. Se descarta porque rompe clientes que solo envían `{ "display_name": "..." }`.

### 5. UX en Frontend (`/registro`, `/cuenta`, `/admin/usuarios`)
- **Decisión:** Proveer un selector de código de país compacto (con `+51` Perú por defecto y opción de editar el prefijo) + campo numérico para el número local que se compone en E.164 (`+51987654321`) antes de validar con Zod y enviar a la API. Mostrar texto de ayuda explícito: *«Opcional. Hoy usamos tu correo para acceder y recuperar tu cuenta; el teléfono servirá más adelante para avisos por WhatsApp.»*
- En `/admin/usuarios`, añadir columna/dato de teléfono en solo lectura (`user.phone_number ?? '—'`) respetando responsividad móvil y escritorio.

## Risks / Trade-offs

- **[Posible enumeración de teléfonos mediante `PATCH /api/v1/profile`]** → Mitigación: devolver `409 ACCOUNT_UNAVAILABLE` genérico sin detalles del titular y conservar el rate limiting / autenticación obligatoria. En futuro hardening productivo se recomienda además rate limit por usuario en `/profile`.
- **[Pruebas de contratos estrictas (`additionalProperties: false`)]** → Mitigación: actualizar primero `contracts/schemas/common.schema.json`, `contracts/openapi/identity.openapi.json` y sus ejemplos/fixtures, y ejecutar `scripts/check_contracts.sh` junto con las pruebas de Identity y Frontend.
- **[Usuarios que asuman que WhatsApp ya funciona al escribir su número]** → Mitigación: copy explícito en `/registro` y etiqueta «Sin verificar · WhatsApp próximamente» en `/cuenta`.

## Migration Plan

1. Actualizar contratos OpenAPI y crear ADR `docs/adr/0017-telefono-usuario-y-preparacion-whatsapp.md`.
2. Crear migración Alembic `services/identity/migrations/versions/0004_user_phone_number.py` (aditiva: `ADD COLUMN phone_number`, `ADD COLUMN phone_verified_at`, `CREATE UNIQUE INDEX ... WHERE phone_number IS NOT NULL`) con `downgrade()` limpio.
3. Actualizar modelos, esquemas y endpoints de `services/identity` (`auth.py`, `profile.py`, `admin.py`) y ampliar pruebas unitarias + multi-instancia.
4. Actualizar tipos, cliente y vistas de `frontend/` (`RegisterPage`, `AccountPage`, `AdminUsersPage`) y ampliar pruebas Vitest.
5. Verificar `scripts/check_contracts.sh`, pruebas de `services/identity`, `frontend` (`lint`, `typecheck`, `test`, `build`), migración sobre PostgreSQL real (`docker compose up --build`) y `openspec validate --all --strict --no-interactive`.
