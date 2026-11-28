# Spec Delta

## ADDED Requirements

### Requirement: Purga asíncrona e idempotente de datos y fotografías ante eliminación de cuenta
Diagnosis SHALL consumir eventos `UserAccountDeleted` v1 válidos desde la cola durable `diagnosis.user-deleted.v1` (routing key `identity.user-deleted.v1`), deduplicando por `(consumer='diagnosis-user-deleted', event_id)` en `diagnosis_inbox`. Ante un evento válido no procesado previamente, el sistema SHALL localizar todos los diagnósticos (incluidos los marcados con tombstone `deleted_at`) y registros de intención de carga pertenecientes a `user_id`, SHALL eliminar de forma idempotente todas sus fotografías privadas del almacenamiento S3 y, únicamente tras confirmar el borrado en almacenamiento, SHALL eliminar en una transacción atómica todos los diagnósticos y sus dependencias (`diagnosis_feedback`, `idempotency_keys`, `diagnosis_outbox`) e intenciones de carga del propietario, registrar el inbox de deduplicación y registrar la auditoría operativa `USER_DATA_PURGED` sin PII antes de emitir ACK. Ante fallo transitorio de S3, el sistema SHALL NOT confirmar la transacción ni emitir ACK; ante mensaje inválido o colisión de `event_id` con distinto payload, SHALL aislar metadatos seguros en cuarentena con descriptor DLQ y emitir ACK sin eliminar datos.

#### Scenario: Purga completa de diagnósticos y fotografías privadas en S3
- **WHEN** llega un evento `UserAccountDeleted` v1 válido para un `user_id` con diagnósticos activos, terminales o con tombstone y fotografías almacenadas en S3
- **THEN** el consumidor borra todos los objetos S3 del propietario, elimina sus diagnósticos, feedback, llaves idempotentes e intenciones de carga en PostgreSQL, registra `DiagnosisInbox` y `USER_DATA_PURGED` en `diagnosis_audit_logs` en una sola transacción y emite ACK

#### Scenario: Redelivery idempotente de UserAccountDeleted en Diagnosis
- **WHEN** llega nuevamente un `UserAccountDeleted` v1 con el mismo `event_id` y payload idéntico ya procesado
- **THEN** el consumidor reconoce la entrada existente en `diagnosis_inbox` y emite ACK sin fallar ni duplicar auditoría

#### Scenario: Fallo transitorio de S3 difiere el ACK para reintento seguro
- **WHEN** `S3StorageAdapter.delete_object` falla por indisponibilidad transitoria durante la purga de un usuario
- **THEN** el consumidor no confirma la transacción en PostgreSQL ni emite ACK, permitiendo la reentrega segura cuando el almacenamiento se recupere
