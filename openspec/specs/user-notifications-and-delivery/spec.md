# user-notifications-and-delivery Specification

## Purpose

Proveer avisos internos idempotentes y entregas de correo opcionales y desacopladas a los usuarios autenticados cuando sus diagnósticos alcanzan un estado terminal notificable, preservando el aislamiento entre servicios y entre propietarios.

## Requirements

### Requirement: Creación idempotente de avisos internos desde DiagnosisFinished
El sistema SHALL consumir eventos `DiagnosisFinished` v1 válidos desde la cola durable de notificaciones y crear exactamente un aviso interno por diagnóstico terminal notificable (`COMPLETADO`, `NO_CONCLUYENTE` o `FALLIDO`), confirmando deduplicación y persistencia en la misma transacción antes de emitir ACK. Un evento duplicado, reentregado tras fallo previo al ACK o repetido para el mismo `diagnosis_id` SHALL NOT crear avisos adicionales ni emitir nuevos intentos de correo. Los diagnósticos `CANCELADO` o eventos con esquema o versión inválida SHALL aislarse en cuarentena con descriptor DLQ recuperable sin generar avisos.

#### Scenario: Primer evento terminal válido
- **WHEN** llega un evento `DiagnosisFinished` v1 válido con `final_status` en `COMPLETADO`, `NO_CONCLUYENTE` o `FALLIDO` para un diagnóstico aún sin aviso
- **THEN** el sistema persiste el registro de inbox y el aviso interno con `read_at = null` en la misma transacción y emite ACK únicamente después del commit

#### Scenario: Redelivery o duplicado por event_id o diagnosis_id
- **WHEN** llega nuevamente un `DiagnosisFinished` v1 con el mismo `event_id` o para un `diagnosis_id` que ya generó aviso
- **THEN** el sistema no crea un segundo aviso ni duplica entregas de correo y confirma el mensaje de manera idempotente

#### Scenario: Colisión de event_id o payload inválido
- **WHEN** llega un mensaje con versión desconocida, `final_status` fuera de enum o el mismo `event_id` con contenido distinto al ya procesado
- **THEN** el sistema aísla metadatos seguros en cuarentena, registra un descriptor DLQ recuperable y no crea ni modifica avisos internos

### Requirement: Consulta paginada y aislamiento de avisos propios
El sistema SHALL exponer `GET /api/v1/notifications` para usuarios autenticados activos, devolviendo únicamente los avisos propios ordenados por `created_at DESC, id DESC` mediante paginación keyset con cursor opaco firmado y ligado al propietario y propósito de consulta. El parámetro `limit` SHALL aceptar valores entre 1 y 100 con valor por defecto 20. Toda respuesta SHALL incluir `X-Correlation-ID` y `Cache-Control: private, no-store`.

#### Scenario: Listado paginado propio
- **WHEN** un usuario autenticado consulta `GET /api/v1/notifications` con `limit` válido y avanza usando `next_cursor`
- **THEN** recibe únicamente sus avisos sin duplicados ni omisiones en orden descendente por `(created_at, id)` hasta obtener `next_cursor = null`

#### Scenario: Cursor alterado o de otro propietario
- **WHEN** un usuario envía un `cursor` malformado, expirado, perteneciente a otro usuario o generado para otro endpoint, o un `limit` fuera del rango `1..100`
- **THEN** el sistema responde `400` con el envelope de error estándar sin revelar datos ajenos

#### Scenario: Acceso sin autenticación válida
- **WHEN** una solicitud sin token válido o con token expirado invoca rutas de notificaciones o preferencias
- **THEN** el sistema responde `401` con el envelope de error estándar

### Requirement: Marcado idempotente de lectura de avisos propios
El sistema SHALL exponer `PATCH /api/v1/notifications/{id}/read` para que un usuario autenticado marque como leído un aviso propio sin requerir cuerpo JSON. La primera invocación SHALL establecer `read_at` en UTC y devolver `200` con el recurso actualizado; invocaciones repetidas sobre el mismo aviso ya leído SHALL ser idempotentes, devolver `200` y conservar inmutable el `read_at` original. Recursos ajenos o inexistentes SHALL devolver `404` genérico.

#### Scenario: Primera lectura de aviso propio
- **WHEN** el propietario invoca `PATCH /api/v1/notifications/{id}/read` sobre un aviso con `read_at = null`
- **THEN** el sistema persiste `read_at` en UTC y devuelve `200` con el aviso actualizado

#### Scenario: Reintento idempotente de lectura
- **WHEN** el propietario vuelve a invocar `PATCH /api/v1/notifications/{id}/read` sobre un aviso ya leído
- **THEN** el sistema devuelve `200` preservando exactamente el valor previo de `read_at`

#### Scenario: Recurso ajeno o inexistente
- **WHEN** un usuario (incluido rol `ADMIN`) invoca `PATCH /api/v1/notifications/{id}/read` sobre un identificador inexistente o de otro propietario
- **THEN** el sistema responde `404` genérico sin revelar si el recurso existe

### Requirement: Preferencias de correo por usuario con opt-in por defecto
El sistema SHALL exponer `GET /api/v1/notification-preferences` y `PATCH /api/v1/notification-preferences` para usuarios autenticados. Los avisos internos SHALL permanecer siempre activos y no desactivables. Para usuarios sin preferencia registrada previamente, `GET /api/v1/notification-preferences` SHALL devolver `email_enabled = false`. `PATCH` SHALL exigir un objeto JSON cerrado no vacío con `email_enabled` booleano estricto y persistir la preferencia del propietario para futuros eventos sin alterar diagnósticos ni avisos ya emitidos.

#### Scenario: Lectura inicial con default opt-in
- **WHEN** un usuario autenticado sin preferencia guardada consulta `GET /api/v1/notification-preferences`
- **THEN** el sistema responde `200` con `{"email_enabled": false}`

#### Scenario: Actualización válida de preferencia
- **WHEN** un usuario autenticado envía `PATCH /api/v1/notification-preferences` con `{"email_enabled": true}`
- **THEN** el sistema persiste el cambio y responde `200` con `{"email_enabled": true}`, aplicando la preferencia a entregas posteriores

#### Scenario: Payload inválido en PATCH
- **WHEN** un usuario envía `{}` vacío, campos no permitidos o `email_enabled` no booleano
- **THEN** el sistema responde `400` con el envelope de error estándar sin modificar preferencias

### Requirement: Resolución interna segura de contacto y entrega de correo desacoplada
Cuando un aviso interno se crea para un propietario con `email_enabled = true`, el sistema SHALL programar y registrar intentos de entrega de correo de forma desacoplada mediante un adaptador configurable (incluyendo SMTP con STARTTLS compatible con Brevo y modos locales `logging`/`memory`), resolviendo el correo del usuario únicamente a través del endpoint interno `GET /internal/users/{id}/contact` de `identity` autenticado con credencial de servicio firmada y audience interna dedicada. `identity` SHALL reportar `active = true` únicamente cuando la cuenta está en estado `ACTIVE` y posee correo verificado (`email_verified_at IS NOT NULL`), de modo que `notification` nunca envíe correos a direcciones no verificadas. Cuando el envío SMTP está habilitado, el mensaje SHALL incluir el estado final del diagnóstico y un enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}` sin adjuntar fotografías ni secretos. El endpoint interno SHALL permanecer inaccesible desde el proxy público y rechazar tokens de usuario o credenciales no autorizadas (`401`/`403`). Un fallo de red, indisponibilidad de `identity`, cuenta inactiva/no verificada o error del proveedor de correo SHALL registrarse en los intentos de entrega con reintentos acotados y nunca SHALL revertir, bloquear ni modificar el aviso interno ni el diagnóstico.

#### Scenario: Resolución interna autorizada y envío exitoso
- **WHEN** `email_enabled = true` para el propietario de un `DiagnosisFinished` v1 y `identity` responde `200` con usuario activo y correo verificado ante credencial de servicio autorizada
- **THEN** el sistema registra el intento de entrega, invoca el adaptador SMTP sin exponer credenciales en logs incluyendo el enlace `{PUBLIC_APP_URL}/diagnosticos/{id}` y marca el envío como entregado

#### Scenario: Omisión de envío cuando la cuenta no tiene correo verificado
- **WHEN** un propietario tiene `email_enabled = true` pero `identity` reporta `active = false` por tener `email_verified_at = NULL` o cuenta inactiva
- **THEN** `notification` conserva el aviso interno en bandeja sin realizar envío SMTP ni alterar el diagnóstico

#### Scenario: Fallo del proveedor de correo o de contacto interno
- **WHEN** el proveedor de correo falla o `identity` no está disponible temporalmente durante el envío
- **THEN** el aviso interno permanece persistido y consultable, el diagnóstico no sufre modificación alguna y el intento fallido queda registrado para reintento acotado posterior

#### Scenario: Protección del endpoint interno de contacto
- **WHEN** se intenta acceder a `GET /internal/users/{id}/contact` desde el proxy externo, sin autenticación, con Bearer de usuario o con una credencial de servicio con audience o principal incorrectos
- **THEN** el proxy devuelve `404` externamente y `identity` rechaza llamadas internas no autorizadas con `401` o `403` sin filtrar correos ni existencia de cuentas

### Requirement: Lectura masiva idempotente y contador de avisos no leídos propios
El sistema SHALL exponer `PATCH /api/v1/notifications/read-all` y `GET /api/v1/notifications/unread-count` para usuarios autenticados activos, aplicando aislamiento estricto por `owner_id == sub` e incluyendo `X-Correlation-ID` y `Cache-Control: private, no-store` en toda respuesta. `PATCH /api/v1/notifications/read-all` SHALL operar sin requerir cuerpo JSON, actualizar atómicamente únicamente los avisos propios con `read_at IS NULL` fijando `read_at` en UTC, conservar inmutable el `read_at` de los avisos ya leídos y responder `200` con `{"updated_count": <entero >= 0>}`. Invocaciones repetidas sin nuevos avisos pendientes SHALL ser idempotentes devolviendo `{"updated_count": 0}`. `GET /api/v1/notifications/unread-count` SHALL responder `200` con `{"unread_count": <entero >= 0>}` contando únicamente los avisos propios con `read_at IS NULL`. Toda invocación sin autenticación válida SHALL responder `401`.

#### Scenario: Lectura masiva idempotente de avisos propios
- **WHEN** un usuario autenticado con 2 avisos no leídos y 1 aviso ya leído invoca `PATCH /api/v1/notifications/read-all` dos veces consecutivas
- **THEN** la primera llamada responde `200` con `{"updated_count": 2}` preservando el `read_at` previo del aviso ya leído, y la segunda llamada responde `200` con `{"updated_count": 0}`

#### Scenario: Consulta de contador de avisos no leídos propios
- **WHEN** un usuario autenticado consulta `GET /api/v1/notifications/unread-count` antes y después de marcar avisos como leídos
- **THEN** el sistema devuelve `200` con el conteo exacto de avisos propios con `read_at IS NULL`, descendiendo a `0` tras `read-all`

#### Scenario: Aislamiento entre propietarios en lectura masiva y contador
- **WHEN** el usuario A invoca `PATCH /api/v1/notifications/read-all` mientras el usuario B tiene avisos no leídos
- **THEN** los avisos del usuario B permanecen intactos y el contador `GET /api/v1/notifications/unread-count` del usuario B no se ve alterado

#### Scenario: Acceso sin autenticación a lectura masiva o contador
- **WHEN** una solicitud sin token JWT válido invoca `PATCH /api/v1/notifications/read-all` o `GET /api/v1/notifications/unread-count`
- **THEN** el sistema responde `401` con el envelope de error estándar

### Requirement: Purga asíncrona e idempotente de avisos y preferencias ante eliminación de cuenta
Notification SHALL consumir eventos `UserAccountDeleted` v1 válidos desde la cola durable `notification.user-deleted.v1` (routing key `identity.user-deleted.v1`), deduplicando por `(consumer='notification-user-deleted', event_id)` en `notification_inbox`. Ante un evento válido no procesado previamente, el sistema SHALL eliminar en una sola transacción atómica todos los avisos internos (`notifications`, propagando en cascada `notification_delivery_attempts`) y las preferencias (`notification_preferences`) pertenecientes a `owner_id == user_id`, persistir la entrada de deduplicación en `notification_inbox` y emitir ACK únicamente después del commit. Ante redelivery idéntico SHALL emitir ACK sin efectos adicionales; ante payload inválido o colisión de `event_id` con contenido distinto SHALL aislar el mensaje en cuarentena con descriptor DLQ sin eliminar datos de ningún usuario.

#### Scenario: Purga completa de avisos, intentos de entrega y preferencias
- **WHEN** llega un evento `UserAccountDeleted` v1 válido para un `user_id` que posee avisos internos, intentos de correo y preferencias guardadas
- **THEN** el consumidor elimina en una sola transacción todos sus avisos, intentos de entrega y preferencias, registra la deduplicación en `notification_inbox` y emite ACK

#### Scenario: Redelivery idempotente de UserAccountDeleted en Notification
- **WHEN** llega nuevamente el mismo evento `UserAccountDeleted` v1 con igual `event_id` y payload
- **THEN** el consumidor detecta la entrada en `notification_inbox` y emite ACK sin fallar ni alterar datos de otros propietarios
