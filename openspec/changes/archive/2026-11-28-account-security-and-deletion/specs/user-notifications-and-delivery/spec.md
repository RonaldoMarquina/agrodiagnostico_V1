# Spec Delta

## ADDED Requirements

### Requirement: Purga asíncrona e idempotente de avisos y preferencias ante eliminación de cuenta
Notification SHALL consumir eventos `UserAccountDeleted` v1 válidos desde la cola durable `notification.user-deleted.v1` (routing key `identity.user-deleted.v1`), deduplicando por `(consumer='notification-user-deleted', event_id)` en `notification_inbox`. Ante un evento válido no procesado previamente, el sistema SHALL eliminar en una sola transacción atómica todos los avisos internos (`notifications`, propagando en cascada `notification_delivery_attempts`) y las preferencias (`notification_preferences`) pertenecientes a `owner_id == user_id`, persistir la entrada de deduplicación en `notification_inbox` y emitir ACK únicamente después del commit. Ante redelivery idéntico SHALL emitir ACK sin efectos adicionales; ante payload inválido o colisión de `event_id` con contenido distinto SHALL aislar el mensaje en cuarentena con descriptor DLQ sin eliminar datos de ningún usuario.

#### Scenario: Purga completa de avisos, intentos de entrega y preferencias
- **WHEN** llega un evento `UserAccountDeleted` v1 válido para un `user_id` que posee avisos internos, intentos de correo y preferencias guardadas
- **THEN** el consumidor elimina en una sola transacción todos sus avisos, intentos de entrega y preferencias, registra la deduplicación en `notification_inbox` y emite ACK

#### Scenario: Redelivery idempotente de UserAccountDeleted en Notification
- **WHEN** llega nuevamente el mismo evento `UserAccountDeleted` v1 con igual `event_id` y payload
- **THEN** el consumidor detecta la entrada en `notification_inbox` y emite ACK sin fallar ni alterar datos de otros propietarios
