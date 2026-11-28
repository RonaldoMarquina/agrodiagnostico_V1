# Design — Account Security and Event-Driven Account Deletion

## Context

See `proposal.md` (Why & What Changes) for motivation. Currently:
- `PUT /api/v1/profile/password` in `services/identity` revokes all active `refresh_sessions` in PostgreSQL and audits `PASSWORD_CHANGED`, but does not expire auth cookies (`__Secure-agro_refresh`, `csrf_token`) and the frontend keeps the in-memory `access_token` until it naturally expires.
- `services/identity` has no global session revocation endpoint (`logout-all`), no self-service account deletion endpoint, and no transactional outbox to publish domain events to RabbitMQ.
- `audit_logs` in `services/identity` enforces append-only immutability via database trigger (`UPDATE`/`DELETE` forbidden), and `audit_logs.user_id` references `users(id) ON DELETE SET NULL`.
- `services/diagnosis` owns `diagnoses`, `diagnosis_feedback`, `idempotency_keys`, `image_upload_intents`, `diagnosis_outbox`, `diagnosis_inbox`, `diagnosis_audit_logs`, and private photographs in S3 (`S3StorageAdapter.delete_object` already exists and is idempotent).
- `services/notification` owns `notifications`, `notification_delivery_attempts`, `notification_preferences`, and `notification_inbox`.

## Goals / Non-Goals

**Goals:**
- Guarantee immediate local + server-side session termination after password change (`PUT /api/v1/profile/password`) and global logout (`POST /api/v1/auth/logout-all`).
- Allow users to permanently delete their own account (`POST /api/v1/profile/delete`) while respecting strict microservice data ownership (`identity` never touches `diagnosis`/`notification` databases or S3 directly), `audit_logs` immutability, and transactional outbox reliability.
- Guarantee idempotent, eventually complete purge of private S3 photographs, diagnoses, feedback, idempotency records, notifications, delivery attempts, and preferences across `diagnosis` and `notification`.
- Prevent locking the platform out of administration by blocking self-deletion of the last `ACTIVE` `ADMIN`.

**Non-Goals:**
- Email verification or WhatsApp OTP before changing email/phone (deferred to future SMTP/WhatsApp phase).
- Grace-period "soft undo" account recovery after deletion (deletion is permanent and irreversible).
- Direct cross-service synchronous HTTP deletion calls from `identity` to `diagnosis` or `notification` (forbidden by service boundaries; broker + outbox handles transient downtime cleanly).

## Decisions

### D1. Anonymization + Terminal `DELETED` Tombstone in `identity.users` (vs. Physical `DELETE FROM users`)
- **Decision:** Keep the `users.id` row as a PII-free terminal tombstone: set `status = 'DELETED'`, `deleted_at = NOW()`, `email = f"deleted-{user.id}@deleted.invalid"`, `display_name = "Usuario eliminado"`, `phone_number = NULL`, `phone_verified_at = NULL`, and `password_hash` to a non-verifiable marker (`!DELETED!`). Atomically revoke all `refresh_sessions` (`revoked_at = NOW()`) and mark all unused `password_recovery_tokens` (`used_at = NOW()`).
- **Rationale:**
  1. Preserves `audit_logs` immutability trigger (physical `DELETE FROM users` would cascade `ON DELETE SET NULL` to `audit_logs.user_id`, triggering an `UPDATE` blocked by the append-only trigger).
  2. Immediately releases the user's real `email` and `phone_number` (partial unique index `WHERE phone_number IS NOT NULL`) so no PII remains and the person can register again in the future if desired.
  3. Prevents any future login, refresh, password recovery, or Bearer access (`get_current_user` already rejects `user.status != 'ACTIVE'`), and admin endpoints reject `block`/`activate` on `DELETED` accounts with `409 ACCOUNT_DELETED`.
- **Alternatives considered:** Physical delete after dropping `audit_logs.user_id` FK — rejected because it weakens referential integrity and breaks append-only history without adding privacy beyond full PII erasure.

### D2. Endpoint Shapes and Auth Guards (`POST /api/v1/auth/logout-all` and `POST /api/v1/profile/delete`)
- **Decision:**
  - `POST /api/v1/auth/logout-all`: requires valid `UserBearer` (`get_current_user`) + `Origin` allowlist (`validate_origin`), no JSON body. Revokes all active `refresh_sessions` for `current_user.id`, inserts `LOGOUT_ALL` in `audit_logs`, clears `__Secure-agro_refresh` and `csrf_token` cookies (both `/` and `/api/v1/auth`), returns `204 No Content`.
  - `POST /api/v1/profile/delete`: requires valid `UserBearer` (`get_current_user`) + `Origin` allowlist (`validate_origin`) + closed JSON body `{"current_password": "<str>", "confirmation": "ELIMINAR"}` (`extra="forbid"`). Uses `POST` rather than `DELETE` with body so reverse proxies and CDNs never strip the confirmation payload.
  - `PUT /api/v1/profile/password`: keeps existing contract (`200 MessageResponse`) and additionally clears `__Secure-agro_refresh` and `csrf_token` cookies on the response.
- **Rationale:** `UserBearer` is immune to cross-site cookie CSRF, while `Origin` adds defense-in-depth and clearing cookies prevents F5 silent-refresh attempts against revoked sessions.

### D3. Last-Admin Protection (`409 LAST_ADMIN_CANNOT_DELETE`)
- **Decision:** When `current_user.role == 'ADMIN'`, execute a locked count/query on `users WHERE role = 'ADMIN' AND status = 'ACTIVE'` (`SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' FOR UPDATE` on PostgreSQL; standard query on SQLite tests). If count `<= 1`, abort with `409 LAST_ADMIN_CANNOT_DELETE` without modifying data or emitting events.
- **Rationale:** Prevents concurrent last-admin self-deletions from leaving AgroDiagnóstico without any active administrator.

### D4. Transactional Outbox in `services/identity` and `UserAccountDeleted` v1 Event
- **Decision:**
  - Add `identity_outbox` table in `services/identity` (Alembic migration `identity_0005`, mirroring `diagnosis_outbox`: `id`, `event_id`, `event_type`, `schema_version`, `routing_key`, `envelope`, `user_id`, `created_at`, `available_at`, `sent_at`, `claim_token`, `claim_expires_at`).
  - Insert the `UserAccountDeleted` v1 envelope into `identity_outbox` inside the **same DB transaction** as user anonymization, session revocation, and `USER_DELETED` audit log.
  - Event contract (`contracts/events/UserAccountDeleted.v1.schema.json`, using `envelope.schema.json` v1):
    - `event_type`: `"UserAccountDeleted"`, `schema_version`: `1`
    - `routing_key`: `"identity.user-deleted.v1"` on `agrodiagnostico.events`
    - `payload`: `{"user_id": "<UUID>", "deleted_at": "<UTC ISO-8601>"}` (zero PII, zero tokens, zero passwords).
  - Dedicated `identity-publisher` Compose service running `python -m app.publisher` using a new least-privilege RabbitMQ account `rabbit_identity` (`configure: ^$`, `write: ^(agrodiagnostico\.events)$`, `read: ^$`, secret `rabbit_identity_password` generated by `scripts/prepare_local.py`).
- **Rationale:** Matches the exact transactional outbox + publisher-confirm + `mandatory=True` pattern mandated by `AGENTS.md` and `contracts/events/routing.json`. Even if RabbitMQ or a downstream service is temporarily down, account deletion succeeds in `identity` and purge completes reliably once RabbitMQ/consumers recover.

### D5. Downstream Idempotent Purge in `diagnosis` and `notification`
- **Decision:**
  - **RabbitMQ topology (`infra/rabbitmq/bootstrap.py`):**
    - `diagnosis.user-deleted.v1` (+ `.dlq`) bound to `identity.user-deleted.v1`; `rabbit_diagnosis` read regex extended to include these two queues.
    - `notification.user-deleted.v1` (+ `.dlq`) bound to `identity.user-deleted.v1`; `rabbit_notification` read regex extended to include these two queues.
  - **`services/diagnosis` (`diagnosis-consumer`):**
    - Subscribe to both `diagnosis.diagnosis-analyzed.v1` and `diagnosis.user-deleted.v1` on the same AMQP consumer loop (dispatching by routing key / queue).
    - Handler validates `UserAccountDeleted.v1.schema.json`; invalid envelopes are quarantined + DLQ-described and ACKed.
    - Checks `DiagnosisInbox` by `(consumer='diagnosis-user-deleted', event_id)` for idempotent deduplication (and payload-hash collision quarantine).
    - Queries all `Diagnosis` rows (including `deleted_at IS NOT NULL`) and `ImageUploadIntent` rows for `owner_id == user_id`, collects distinct `object_key`s, and deletes each from S3 via `S3StorageAdapter.delete_object(key)` (already idempotent on missing object). If S3 raises `StorageUnavailableError`, do **not** commit or ACK so RabbitMQ redelivers after transient storage recovery.
    - In one DB transaction: deletes all `Diagnosis` rows (cascading `diagnosis_feedback`, `idempotency_keys`, `diagnosis_outbox`), deletes `ImageUploadIntent` rows, inserts `DiagnosisInbox`, inserts `DiagnosisAuditLog` (`action='USER_DATA_PURGED'`, `target_type='USER_ACCOUNT'`, `target_id=str(user_id)`, `details={'purged_diagnoses': N, 'purged_objects': M}`, zero PII), commits, then `basic_ack`.
  - **`services/notification` (`notification-consumer`):**
    - New Alembic migration (`notification_0002`) making `notification_inbox.diagnosis_id` nullable so non-diagnosis events (`UserAccountDeleted`) share the same deduplication table cleanly.
    - Subscribe to both `notification.diagnosis-finished.v1` and `notification.user-deleted.v1` in `notification-consumer`.
    - Handler validates `UserAccountDeleted.v1.schema.json`, checks `NotificationInbox` by `(consumer='notification-user-deleted', event_id)`, deletes all `Notification` rows (cascading `NotificationDeliveryAttempt`) and `NotificationPreference` row for `owner_id == user_id`, inserts `NotificationInbox`, commits, then `basic_ack`.

### D6. Frontend Security UX (`/cuenta` & `/login`)
- **Decision:**
  - `AccountPage.tsx` (Security tab):
    1. Password change success → clear offline queue for user, clear in-memory auth state (without calling `/logout` since backend already revoked sessions & cleared cookies), navigate to `/login` with state notice *"Contraseña actualizada. Inicia sesión nuevamente con tu nueva contraseña."*
    2. New card **«Sesiones activas»** with button **«Cerrar sesión en todos los dispositivos»** + confirmation modal (`AccessibleModal`) → calls `POST /api/v1/auth/logout-all`, clears local offline queue + auth state, navigates to `/login` with notice *"Se cerró tu sesión en todos los dispositivos."*
    3. New card **«Zona de peligro»** with button **«Eliminar mi cuenta»** + confirmation modal (`AccessibleModal`) requiring `current_password` + typing `ELIMINAR` → calls `POST /api/v1/profile/delete`, handles `401 INVALID_CREDENTIALS` and `409 LAST_ADMIN_CANNOT_DELETE` cleanly via `errorCatalog.ts`, and on `204` clears offline queue + auth state and navigates to `/login` with notice *"Tu cuenta fue eliminada. Tus diagnósticos, fotografías y notificaciones se están eliminando de forma segura."*
  - `LoginPage.tsx`: display passed navigation notice (`location.state?.notice`) cleanly in an `AlertBanner`.

## Risks / Trade-offs

- **[In-flight JWT access token after password change / logout-all]** → Mitigated immediately on `identity` routes (`get_current_user` checks `user.status == 'ACTIVE'` for `DELETED`; local frontend drops token & cookies immediately). On stateless services (`diagnosis`/`notification`), remaining access-token TTL is at most 15 minutes and cannot be refreshed because all `refresh_sessions` are revoked atomically.
- **[S3 object deletion fails transiently during `UserAccountDeleted` consumption]** → Consumer does not commit DB or ACK message; redelivery retries `delete_object` idempotently until S3 succeeds, then commits DB rows deletion and ACKs.
- **[In-flight `DiagnosisAnalyzed` arrives after user's diagnoses are purged]** → `DiagnosisAnalyzedConsumer` already handles missing `Diagnosis` rows safely (audits/discards and ACKs without recreating rows).
- **[Existing local `.local/persistence` lacks `rabbit_identity_password`]** → `scripts/prepare_local.py` is idempotent and adds missing secret files without rotating existing credentials; must be re-run before starting `identity-publisher` and `rabbit-bootstrap`.

## Migration Plan

1. Add ADR `docs/adr/0018-seguridad-cuenta-y-borrado-por-evento.md` and update contracts (`identity.openapi.json`, `common.schema.json`, `UserAccountDeleted.v1.schema.json`, `routing.json`); validate with `scripts/check_contracts.sh`.
2. Add Alembic migrations: `services/identity/migrations/versions/0005_account_security_and_outbox.py` (`users.deleted_at` + `identity_outbox`, reversible) and `services/notification/migrations/versions/0002_nullable_inbox_diagnosis_id.py` (reversible).
3. Update `scripts/prepare_local.py`, `infra/rabbitmq/bootstrap.py`, and `docker-compose.yml` (`rabbit_identity_password`, `identity-publisher`).
4. Run `python3 scripts/prepare_local.py` (preserves all existing secrets and adds `rabbit_identity_password`), re-run `rabbit-bootstrap`, run migrations (`identity-migrate`, `notification-migrate`), and rebuild/restart `identity`, `identity-publisher`, `diagnosis-consumer`, `notification-consumer`, and `nginx`.
5. **Rollback:** Revert frontend/service images and run Alembic downgrade (`identity_0004`, `notification_0001`); existing active users and diagnoses are unaffected.

## Open Questions

- None blocking; all product and architectural decisions were confirmed with the user.
