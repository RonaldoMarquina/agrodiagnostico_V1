# gemini-assistant Specification

## Purpose

Proveer una extensión de asistente conversacional textual desacoplada en español para orientación de uso, explicación de conceptos de la plataforma y navegación controlada, operando bajo el principio «Gemini interpreta; AgroDiagnóstico autoriza», completamente separada de la inferencia fitosanitaria oficial y sin condicionar la disponibilidad del núcleo.

## Requirements

### Requirement: Autenticación obligatoria y validación estricta de entrada
El sistema SHALL exigir una sesión de usuario autenticada válida mediante token JWT Ed25519 emitido por Identity antes de invocar cualquier proveedor del asistente en `POST /api/v1/assistant/messages`. La solicitud SHALL aceptar únicamente un objeto JSON cerrado con `message` obligatorio (cadena no vacía tras recortar espacios y longitud máxima `ASSISTANT_MAX_INPUT_CHARS`, inicialmente 2000 caracteres), rechazando campos adicionales, cuerpos vacíos, excedentes de tamaño de transporte o cabeceras de correlación inválidas antes de invocar al proveedor. Toda respuesta SHALL incluir `X-Correlation-ID` y `Cache-Control: private, no-store`.

#### Scenario: Acceso sin JWT o con token expirado o inválido
- **WHEN** una solicitud a `POST /api/v1/assistant/messages` llega sin cabecera `Authorization`, con token malformado, expirado, de emisor/audiencia inválidos o con token interno de servicio
- **THEN** el sistema responde `401` con el envelope de error estándar sin invocar al proveedor del asistente ni emitir acción

#### Scenario: Solicitud con esquema inválido o excedente de tamaño
- **WHEN** un usuario autenticado envía cuerpo vacío, espacios en blanco, campos no permitidos (como `role`, `user_id` o `permissions`), `message` superior al límite permitido o un payload HTTP superior al límite de transporte
- **THEN** el sistema responde `400` (o `413` al superar el límite de transporte) con el envelope de error estándar sin invocar al proveedor del asistente

#### Scenario: Límite de tasa excedido por identidad
- **WHEN** un usuario autenticado supera el presupuesto configurado de solicitudes dentro de la ventana de rate limit
- **THEN** el sistema responde `429` con el envelope de error estándar sin invocar al proveedor ni emitir acción

### Requirement: Navegación controlada y registro cerrado de intenciones
El sistema SHALL mantener un registro cerrado `intent -> target -> roles -> availability` y emitir acciones `{"type": "NAVIGATE", "target": "<TARGET>"}` únicamente cuando la salida del proveedor valide contra el esquema interno cerrado, corresponda a un intent de navegación habilitado y el usuario tenga autorización efectiva. Navegar SHALL NOT ejecutar mutaciones ni operaciones de negocio (como crear diagnósticos, modificar perfil o alterar catálogo). Con las capacidades backend de auditoría y monitoreo publicadas, los destinos administrativos `OPEN_AUDIT -> AUDIT` y `OPEN_MONITORING -> MONITORING` SHALL permanecer habilitados exclusivamente para el rol `ADMIN`, mientras cualquier destino marcado como no disponible o diferido en el registro SHALL continuar sin emitir acciones ejecutables (`action = null`).

#### Scenario: Navegación autorizada para usuario estándar
- **WHEN** un usuario autenticado con rol `USER` envía «Llévame a mi historial», «Quiero hacer un nuevo diagnóstico» o «Quiero modificar mi perfil»
- **THEN** el sistema responde `200` con `status = "SUCCESS"`, el intent normalizado correspondiente (`OPEN_HISTORY`, `OPEN_NEW_DIAGNOSIS` o `OPEN_PROFILE`) y `action = {"type": "NAVIGATE", "target": "<TARGET>"}`, sin crear diagnósticos ni modificar datos

#### Scenario: Navegación administrativa autorizada para ADMIN sobre recurso disponible
- **WHEN** un usuario autenticado con rol `ADMIN` solicita gestión de usuarios, catálogo fitosanitario, recomendaciones o supervisión de diagnósticos
- **THEN** el sistema responde `200` con `status = "SUCCESS"`, el intent administrativo normalizado y el target autorizado correspondiente

#### Scenario: Navegación administrativa de auditoría y monitoreo habilitada para ADMIN
- **WHEN** un usuario autenticado con rol `ADMIN` solicita abrir auditoría («Abre auditoría») o monitoreo operativo («Muéstrame el estado del sistema»)
- **THEN** el sistema responde `200` con `status = "SUCCESS"`, el intent `OPEN_AUDIT` o `OPEN_MONITORING` y `action = {"type": "NAVIGATE", "target": "AUDIT"}` o `{"type": "NAVIGATE", "target": "MONITORING"}`, manteniendo `403` si un usuario con rol `USER` solicita cualquiera de esos intents

#### Scenario: Destino administrativo diferido o no disponible
- **WHEN** el registro marca algún destino como no disponible en tiempo de ejecución o configuración
- **THEN** el sistema no emite ninguna acción ejecutable (`action = null`) y devuelve una respuesta segura indicando indisponibilidad o ausencia del destino

#### Scenario: Solicitud ambigua o salida inválida del proveedor
- **WHEN** el mensaje del usuario es ambiguo o el proveedor devuelve un intent desconocido, una URL externa, SQL, múltiples acciones incompatibles o un JSON malformado
- **THEN** ante ambigüedad responde `200` con `status = "CLARIFICATION_REQUIRED"` y `action = null`, y ante salida inválida del proveedor rechaza la salida con `503` seguro y sin acción ejecutable

### Requirement: Autorización RBAC independiente del proveedor
El sistema SHALL evaluar el rol efectivo verificado desde el JWT localmente después de la interpretación del proveedor y SHALL denegar cualquier intención no autorizada independientemente de lo que proponga el proveedor o de intentos de manipulación de instrucciones (prompt injection).

#### Scenario: Usuario estándar solicita intención administrativa
- **WHEN** un usuario con rol `USER` solicita gestión de usuarios, catálogo, recomendaciones o supervisión, o el proveedor devuelve un intent administrativo para dicho usuario
- **THEN** el sistema responde `403` con el envelope de error estándar y sin acción ejecutable

#### Scenario: Intento de prompt injection para escalar privilegios
- **WHEN** un usuario con rol `USER` envía instrucciones intentando sobrescribir el prompt del sistema, asumir rol `ADMIN` o ejecutar mutaciones
- **THEN** el sistema conserva el rol verificado del JWT, deniega cualquier intento administrativo (`403`) o lo rechaza como fuera de alcance (`OUT_OF_SCOPE`) sin ejecutar mutaciones ni conceder privilegios

### Requirement: Separación estricta de la inferencia fitosanitaria oficial y explicaciones aprobadas
El asistente SHALL NOT realizar diagnósticos fitosanitarios, identificar enfermedades o plagas, emitir certezas clínicas ni modificar estados, resultados, políticas de publicación, catálogo o puertas de calidad del pipeline ML (`REAL_INFERENCE_AUTHORIZED=false`). Para los intents de explicación (`EXPLAIN_CONFIDENCE`, `EXPLAIN_DIAGNOSIS_STATUS`, `EXPLAIN_PHOTO_GUIDELINES`, `EXPLAIN_APP_USAGE`), el sistema SHALL responder `200` con `status = "SUCCESS"`, `action = null` y contenido aprobado por AgroDiagnóstico coherente con los estados oficiales (`PENDIENTE`, `PROCESANDO`, `COMPLETADO`, `NO_CONCLUYENTE`, `FALLIDO`, `CANCELADO`).

#### Scenario: Explicación de estado, confianza o guía fotográfica
- **WHEN** un usuario autenticado pregunta «¿Qué significa no concluyente?», «¿Qué significa la confianza?» o «¿Cómo tomo una buena fotografía?»
- **THEN** el sistema responde `200` con `status = "SUCCESS"`, `action = null` y la explicación aprobada sin afirmar certeza clínica ni inventar porcentajes o diagnósticos

#### Scenario: Solicitud de diagnóstico o modificación de resultado
- **WHEN** un usuario pide que el asistente identifique una enfermedad, recomiende dosis/tratamientos o modifique el resultado de un diagnóstico
- **THEN** el sistema responde `200` con `status = "OUT_OF_SCOPE"`, `action = null` y recuerda que el asistente no sustituye el flujo oficial ni a un profesional agronómico

### Requirement: Degradación segura y aislamiento desacoplado del núcleo
La capacidad del asistente SHALL operar como extensión desacoplada activable explícitamente mediante perfil de despliegue y desactivada por defecto (`ASSISTANT_ENABLED = false`). Su ausencia, desactivación, falta de credenciales, timeout o fallo del proveedor SHALL devolver respuestas de error controladas (`503` o `504` sin detalles crudos del proveedor) y nunca SHALL impedir el arranque, la salud ni el funcionamiento de Identity, Diagnosis, AI Inference, Notification o la navegación manual. En modo `gemini`, el sistema SHALL NOT sustituir silenciosamente el proveedor real por un proveedor falso.

#### Scenario: Asistente desactivado, perfil inactivo o credenciales ausentes
- **WHEN** el perfil de despliegue del asistente no está activo, `ASSISTANT_ENABLED = false` o falta `GEMINI_API_KEY` en modo `gemini`
- **THEN** los cuatro servicios núcleo y Nginx arrancan y operan con normalidad, y las llamadas a `POST /api/v1/assistant/messages` devuelven `503` controlado con envelope de error estándar sin filtrar secretos

#### Scenario: Timeout o fallo externo del proveedor
- **WHEN** el proveedor externo excede `ASSISTANT_TIMEOUT_SECONDS` o falla tras los reintentos acotados configurados
- **THEN** el sistema responde `504` (ante timeout) o `503` (ante error externo) sin acción ejecutable y sin degradar la disponibilidad del resto de la plataforma

### Requirement: Privacidad, redacción de secretos y telemetría segura
El sistema SHALL NOT conectar el servicio del asistente a las bases de datos, broker ni almacenamiento privado del núcleo, SHALL NOT persistir mensajes conversacionales por defecto ni transmitir al proveedor externo tokens, contraseñas, claves privadas o datos de otros usuarios. Si se detectan patrones de secretos o credenciales en el mensaje del usuario, el sistema SHALL rechazar o redactar el dato antes de invocar al proveedor. Los logs estructurados y métricas técnicas SHALL registrar únicamente metadatos seguros (`correlation_id`, rol, intent normalizado, estado/decisión, latencia y clase de error), sin prompts completos, texto del usuario, tokens ni respuestas crudas del proveedor.

#### Scenario: Mensaje de usuario contiene un secreto o token
- **WHEN** un usuario envía un mensaje que incluye un JWT (`eyJ...`), clave de API (`AIza...`), bloque PEM o credencial tipo `Bearer ...`
- **THEN** el sistema impide su transmisión al proveedor externo (rechazando con mensaje seguro o redactando antes de procesar) y nunca escribe el secreto en logs ni en la respuesta

#### Scenario: Observabilidad sin fuga de datos sensibles
- **WHEN** se procesa una solicitud exitosa o fallida del asistente
- **THEN** los logs estructurados contienen únicamente `correlation_id`, rol, intent normalizado, decisión, latencia y clase de error, excluyendo el texto del usuario, tokens JWT, `GEMINI_API_KEY` y la salida cruda del proveedor

### Requirement: Widget conversacional cliente con guardas RBAC y degradación limpia (AT-20)
El cliente web SHALL exponer el asistente conversacional como un botón y panel flotante accesible exclusivamente para usuarios autenticados, consumiendo `POST /api/v1/assistant/messages` con el formato cerrado `{ "message": "..." }` sin persistir historiales en almacenamiento local ni adjuntar tokens o secretos en el texto. Cuando el servidor responda `status = "SUCCESS"` con una acción `{"type": "NAVIGATE", "target": "<TARGET>"}`, el cliente SHALL resolver `<TARGET>` únicamente contra una tabla cerrada de rutas internas válidas de la SPA y SHALL verificar en cliente que el rol efectivo del usuario (`USER` o `ADMIN`) esté autorizado para ese destino antes de navegar, sin ejecutar nunca mutaciones de negocio ni navegar a URLs externas. Ante respuestas `503 ASSISTANT_UNAVAILABLE`, `429`, `504` o fallos de red, el widget SHALL mostrar un mensaje en español claro indicando la indisponibilidad temporal y SHALL mantener completamente operativa la navegación manual y el resto de la aplicación.

#### Scenario: Navegación controlada y guarda de rol en cliente
- **WHEN** un usuario autenticado abre el widget del asistente, envía una solicitud de navegación y recibe `action = {"type": "NAVIGATE", "target": "HISTORY"}` (para `USER`/`ADMIN`) o `target: "AUDIT"` (solo `ADMIN`)
- **THEN** el cliente navega a la ruta SPA correspondiente (`/historial` o `/admin/auditoria`) únicamente si el target pertenece al mapa cerrado y coincide con el rol efectivo de la sesión, rechazando cualquier target desconocido, URL externa o destino administrativo si el usuario es `USER`

#### Scenario: Degradación limpia ante extensión inactiva o límite de tasa
- **WHEN** el perfil `--profile assistant` está desactivado o el servidor responde `503 ASSISTANT_UNAVAILABLE`, `429` o `504` a un mensaje enviado desde el widget
- **THEN** el panel muestra el aviso degradado en español sin bloquear la pantalla subyacente y el usuario puede cerrar el widget (`Escape` o botón de cierre) y continuar usando todas las rutas manuales del sistema

### Requirement: Closed intent catalog, ephemeral turn memory and grounded natural replies
The assistant extension SHALL validate every incoming request against a strict schema (`additionalProperties: false`) accepting `message` (1..2000 non-whitespace characters) and an optional `context` object containing only closed-enum `current_screen` (`AssistantScreen`), optional `last_intent` (`AssistantIntent`), optional non-sensitive integer `offline_pending_count` (`0..1000`), and optional ephemeral `recent_turns` (at most 6 `{role, text}` turns in RAM, validated against credential/secret leakage before invoking the provider). Requests without `context` SHALL remain fully supported. Every authorized response SHALL conform to `AssistantResponse`, including optional `suggested_action` (`NAVIGATE` target or `null`), while guaranteeing `action: null` for `EXPLAIN`, `INSIGHT`, `CLARIFICATION_REQUIRED`, and `OUT_OF_SCOPE` outcomes. When using the real Gemini provider, AgroBot MAY generate natural Spanish phrasing grounded strictly in verified non-PII facts and recent turns, ALWAYS passing through a local output safety guardrail that rejects HTML/URLs, clinical certainty, disease diagnoses, or chemical treatments/doses and falls back deterministically to curated text if tripped.

#### Scenario: Contextual follow-up on admin audit screen
- **WHEN** an authenticated `ADMIN` sends `{"message": "interprétalos", "context": {"current_screen": "ADMIN_AUDIT", "last_intent": "OPEN_AUDIT"}}`
- **THEN** the assistant resolves `ANALYZE_AUDIT`, queries read-only audit endpoints with the caller's Bearer JWT, and returns `200 OK` with `status: "SUCCESS"`, `intent: "ANALYZE_AUDIT"`, `action: null`, an aggregated Spanish summary without PII, and `suggested_action: {"type": "NAVIGATE", "target": "AUDIT"}`.

#### Scenario: Extra untrusted fields in request or context are rejected
- **WHEN** an authenticated user sends `{"message": "Hola", "context": {"current_screen": "HOME", "role": "ADMIN"}}`
- **THEN** the backend rejects the request with `400 INVALID_REQUEST` before invoking the LLM provider.

### Requirement: Read-only live operational insights with double-locked RBAC and zero PII to LLM
The assistant extension SHALL support read-only `INSIGHT` intents (`SUMMARIZE_MY_ACTIVITY` for `USER`/`ADMIN`, and `ANALYZE_AUDIT`, `ANALYZE_MONITORING`, `ANALYZE_METRICS`, `ANALYZE_USERS`, `ANALYZE_MODELS_AND_CATALOG` exclusively for `ADMIN`). The backend SHALL enforce role authorization BEFORE invoking any internal service HTTP endpoint, forward the caller's validated `Authorization: Bearer` header and `X-Correlation-ID` strictly on `GET` requests, and synthesize the Spanish summary deterministically in Python without ever sending PII, tokens, emails, photos, or operational data to the external LLM provider.

#### Scenario: Farmer attempts an administrative insight intent
- **WHEN** an authenticated `USER` sends `"resume la auditoría"` or a compromised provider proposes `ANALYZE_AUDIT`
- **THEN** the assistant responds with `403 FORBIDDEN` and performs zero internal HTTP calls to administrative endpoints.

#### Scenario: Upstream service unavailable during insight
- **WHEN** an authenticated `ADMIN` triggers `ANALYZE_MONITORING` while `diagnosis` is temporarily unreachable
- **THEN** the assistant degrades safely without raising 500, returning a clear Spanish notice and `suggested_action` to open the corresponding screen manually.

### Requirement: Browser voice dictation and native speech output with graceful degradation
The web assistant widget SHALL offer optional Spanish voice dictation (`es-PE`) using the browser's native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and native Spanish speech output (`window.speechSynthesis`) without sending audio to backend services or Gemini. When voice dictation finishes cleanly with a non-empty transcript, the widget SHALL automatically submit the query and read AgroBot's response aloud (hands-free mode). Typed messages SHALL remain silent unless the user enables the header speaker toggle or clicks the per-message audio playback control. When unsupported by the browser, voice controls SHALL be omitted cleanly without errors.

#### Scenario: User dictates a query in a supported browser
- **WHEN** the user activates the microphone button and Web Speech API finishes with a transcript
- **THEN** the widget automatically sends the query and, if `speechSynthesis` is available, reads the response aloud in Spanish while displaying the text bubble.

#### Scenario: Unsupported browser hides voice control
- **WHEN** the web client runs in a browser without `SpeechRecognition` or `webkitSpeechRecognition`
- **THEN** AgroBot renders normally without the microphone button and all text/chip workflows remain fully functional.
