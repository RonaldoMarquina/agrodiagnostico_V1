# Design — AgroBot V2: Copiloto Contextual y Dictado por Voz

## Architecture Decisions

1. **Separación estricta entre clasificación NLU y lectura de datos reales (Zero-PII LLM Boundary)**:
   - El proveedor LLM (Gemini o Fake) **únicamente** clasifica la intención del usuario en un intent cerrado (`AssistantIntent`) y parámetros acotados (`window_days` en `{7, 30, 90}`), recibiendo exclusivamente: mensaje del usuario (previamente validado contra secretos), `role` (`USER` | `ADMIN`), `current_screen` (enum cerrado opcional), `last_intent` (enum cerrado opcional) y el catálogo de intents autorizados para ese rol.
   - Una vez que el backend valida el esquema y autoriza el intent contra el `role` real del JWT (Verificación #1), el motor local de `insights.py` consulta los endpoints REST de solo lectura existentes (`identity`, `diagnosis`, `notification`) usando el **mismo header `Authorization: Bearer <jwt>`** del llamante (Verificación #2) y propaga `X-Correlation-ID`.
   - Los datos obtenidos se agregan y redactan deterministamente en Python en `extensions/assistant/app/application/insights.py`. Nunca se envían datos operativos, correos, teléfonos, UUIDs de usuarios ni resultados de diagnóstico al proveedor LLM.

2. **Aislamiento y no acoplamiento del núcleo**:
   - `assistant` sigue siendo un servicio opcional (`profiles: [assistant]`) conectado únicamente a las redes `application` y `edge`. No tiene credenciales de PostgreSQL, RabbitMQ ni S3 y jamás accede a tablas de otros servicios.
   - Si un servicio interno consultado por un intent `INSIGHT` falla o tarda más de `internal_timeout_seconds` (por defecto `3.0s`), AgroBot degrada de forma segura informando la indisponibilidad temporal y sugiriendo abrir la pantalla manual correspondiente (`suggested_action`), sin afectar al resto de la plataforma.

3. **Navegación controlada vs. acción sugerida (`action` vs `suggested_action`)**:
   - Los intents `NAVIGATE` siguen devolviendo `action: { type: "NAVIGATE", target }` para navegación directa controlada por la whitelist del frontend.
   - Los intents `EXPLAIN` e `INSIGHT` siempre devuelven `action: null` (nunca navegan inesperadamente mientras el usuario lee un resumen) y pueden devolver `suggested_action: { type: "NAVIGATE", target }` renderizado como un botón clicable opcional validado por `resolveAssistantNavigation`.

4. **Dictado por voz 100 % en el navegador (Web Speech API)**:
   - Se utiliza `window.SpeechRecognition || window.webkitSpeechRecognition` directamente en `AssistantWidget.tsx` con idioma `es-PE`, `interimResults: true` y `continuous: false`.
   - No se graba ni transmite audio a los servidores de AgroDiagnóstico ni a Gemini.
   - El texto dictado se coloca en el campo de entrada del chat para que el agricultor o administrador pueda revisarlo y enviarlo conscientemente (o corregirlo), evitando envíos accidentales. Si el navegador no soporta la API, el botón de micrófono simplemente no se muestra.

## Endpoint Mapping for Read-Only Insights

| Intent | Rol | Servicios consultados (GET con Bearer del usuario) |
| --- | --- | --- |
| `SUMMARIZE_MY_ACTIVITY` | `USER`, `ADMIN` | `diagnosis: GET /api/v1/diagnoses?limit=5`, `notification: GET /api/v1/notifications/unread-count` |
| `ANALYZE_AUDIT` | `ADMIN` | `identity: GET /api/v1/admin/audit/identity?limit=25`, `diagnosis: GET /api/v1/admin/audit/diagnosis?limit=25` |
| `ANALYZE_MONITORING` | `ADMIN` | `diagnosis: GET /api/v1/admin/system/status` |
| `ANALYZE_METRICS` | `ADMIN` | `diagnosis: GET /api/v1/admin/metrics/summary?from=<utc>&to=<utc>` |
| `ANALYZE_USERS` | `ADMIN` | `identity: GET /api/v1/admin/users/stats` |
| `ANALYZE_MODELS_AND_CATALOG` | `ADMIN` | `diagnosis: GET /api/v1/admin/models`, `diagnosis: GET /api/v1/admin/problems`, `diagnosis: GET /api/v1/admin/recommendations` |
