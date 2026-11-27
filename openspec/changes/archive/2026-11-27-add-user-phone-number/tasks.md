# Tasks

## 1. Contratos OpenAPI y decisión arquitectónica (ADR)

- [x] 1.1 Redactar el ADR `docs/adr/0017-telefono-usuario-y-preparacion-whatsapp.md` (y registrarlo en `docs/adr/README.md`) documentando propiedad de `phone_number` y `phone_verified_at` en `identity`, normalización E.164, unicidad parcial anti-enumeración, separación frente a verificación OTP/WhatsApp y lectura administrativa solo lectura; verificar enlaces y formato Markdown.
- [x] 1.2 Actualizar `contracts/schemas/common.schema.json` (definir `PhoneE164`, ampliar `Register`, `Profile`, `ProfilePatch` y `AdminUser`) y `contracts/openapi/identity.openapi.json` (incluyendo ejemplos actualizados y respuesta `409 ACCOUNT_UNAVAILABLE` en `PATCH /api/v1/profile`); verificar ejecutando `bash scripts/check_contracts.sh` con `0` fallos.

## 2. Backend `services/identity` y migración Alembic

- [x] 2.1 Añadir `phone_number` (`String(20)`, nullable) y `phone_verified_at` (`DateTime(timezone=True)`, nullable) más el índice único parcial `uq_users_phone_number_not_null` en `services/identity/app/domain/models.py` y crear la migración aditiva reversible `services/identity/migrations/versions/0004_user_phone_number.py`; verificar `upgrade`/`downgrade`/`upgrade` en SQLite/PostgreSQL.
- [x] 2.2 Actualizar esquemas Pydantic (`services/identity/app/api/schemas.py`) y endpoints `POST /api/v1/auth/register` (`auth.py`), `GET/PATCH /api/v1/profile` (`profile.py`) y `GET /api/v1/admin/users` (`admin.py`) con validación E.164 estricta, actualización parcial mediante `model_fields_set`, reinicio de `phone_verified_at = NULL` al cambiar/eliminar el número y manejo de `IntegrityError` devolviendo `409 ACCOUNT_UNAVAILABLE` neutro sin enumeración.
- [x] 2.3 Añadir pruebas positivas y negativas en `services/identity/tests/` (registro sin teléfono, registro con E.164 válido, formato inválido `400`, teléfono duplicado `409 ACCOUNT_UNAVAILABLE` sin enumeración, `GET/PATCH /api/v1/profile` añadiendo/cambiando/limpiando teléfono y reiniciando `phone_verified`, colisión `409` en perfil, intento de inyectar `phone_verified` `400`, y lectura en `GET /api/v1/admin/users`); verificar ejecutando `python -m unittest discover -s tests -v` en `services/identity`.

## 3. Frontend React (`frontend/`)

- [x] 3.1 Actualizar tipos y cliente HTTP en `frontend/src/shared/api/types.ts`, `frontend/src/shared/api/endpoints/auth.ts` y `frontend/src/shared/messages/errorCatalog.ts` (`RegisterPayload`, `ProfileResponse`, `ProfilePatchPayload`, `AdminUserItem`) y crear helper compartido de normalización/validación E.164 (`frontend/src/shared/lib/phone.ts`) con pruebas unitarias en Vitest.
- [x] 3.2 Actualizar `RegisterPage.tsx` (`/registro`) con campo opcional de teléfono (prefijo de país editable `+51` por defecto + número local, validación Zod E.164 y aviso honesto sobre uso futuro para WhatsApp), `AccountPage.tsx` (`/cuenta`) para visualizar, editar o quitar el teléfono mostrando estado «Sin verificar · avisos por WhatsApp próximamente», y `AdminUsersPage.tsx` (`/admin/usuarios`) mostrando el teléfono en modo solo lectura; verificar con pruebas Vitest/Testing Library (`RegisterAndHome.test.tsx`, `AccountAndHelp.test.tsx`, `AdminUsersPage.test.tsx`) y `npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend test && npm --prefix frontend run build`.

## 4. Verificación integrada en entorno Docker Compose

- [x] 4.1 Reconstruir e iniciar el stack local (`docker compose up -d --build --wait`) comprobando que `identity-migrate` aplica `0004_user_phone_number` sobre PostgreSQL 16 sin pérdida de datos existentes, verificar E2E contra `http://localhost:8080` (registro con y sin teléfono, colisión `409`, `PATCH /api/v1/profile` con edición y limpieza, y lectura en `GET /api/v1/admin/users`), ejecutar `bash scripts/check_contracts.sh` y validar `openspec validate --all --strict --no-interactive`.
