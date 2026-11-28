# Proposal — AgroBot V2: Copiloto Contextual y Dictado por Voz

## Why

AgroBot (la extensión opcional de asistencia basada en ADR-0015) ya ofrece guía básica, navegación controlada y tolerancia ortográfica en español, pero todavía tiene cuatro limitaciones importantes para agricultores (`USER`) y administradores (`ADMIN`):

1. **Sin contexto de pantalla ni de turno previo**: si un administrador abre `/admin/auditoria` y escribe «interprétalos» o «resúmeme esto», AgroBot desconoce en qué pantalla está el usuario y cuál fue su última intención, por lo que no puede dar seguimiento útil.
2. **Solo navega, no sintetiza datos operativos de solo lectura**: los administradores necesitan interpretar rápidamente eventos de auditoría, estado de microservicios/latencias, métricas de diagnósticos, estadísticas de usuarios y estado del gate ML/catálogo sin revisar manualmente varias pantallas; los agricultores necesitan un resumen rápido de sus últimos diagnósticos y avisos sin leer.
3. **Cobertura incompleta de rutas y guías**: faltan atajos directos para inicio (`/inicio`), seguridad de cuenta (`/cuenta?tab=security`), preferencias de correo (`/cuenta?tab=notifications`), dashboard admin (`/admin`), modelos ML (`/admin/modelos`) y explicaciones curadas sobre privacidad, modo offline, alcance de cultivos y seguridad de cuenta.
4. **Barrera de escritura en campo**: muchos agricultores operan desde teléfono móvil en campo y se benefician de dictado por voz en español sin subir audio a servidores externos ni crear dependencias adicionales en el backend.

## What Changes

- **Contexto cerrado y opcional en el contrato (`POST /api/v1/assistant/messages`)**:
  - Se agrega el objeto opcional `context` (`additionalProperties: false`) con `current_screen` (enum cerrado `AssistantScreen`) y `last_intent` (enum cerrado `AssistantIntent`). Retrocompatible al 100 % con solicitudes que solo envían `{"message": "..."}`.
  - Se agrega `suggested_action` opcional en `AssistantResponse` (`AssistantAction | null`) para ofrecer un botón de navegación sugerido en respuestas informativas o de análisis, manteniendo `action: null` para no redirigir automáticamente sin consentimiento.
- **Ampliación del registro cerrado de intents (de 16 a 31 intents)**:
  - **Navegación adicional (`NAVIGATE`)**: `OPEN_HOME`, `OPEN_ACCOUNT_SECURITY`, `OPEN_NOTIFICATION_PREFERENCES` (`USER`/`ADMIN`); `OPEN_ADMIN_DASHBOARD`, `OPEN_MODELS` (`ADMIN`).
  - **Explicaciones curadas adicionales (`EXPLAIN`)**: `EXPLAIN_PRIVACY`, `EXPLAIN_OFFLINE_QUEUE`, `EXPLAIN_CROPS_SCOPE`, `EXPLAIN_ACCOUNT_SECURITY` (`USER`/`ADMIN`).
  - **Resúmenes en vivo de solo lectura (`INSIGHT`)**:
    - `SUMMARIZE_MY_ACTIVITY` (`USER`/`ADMIN`): resume últimos diagnósticos propios y avisos no leídos.
    - `ANALYZE_AUDIT` (`ADMIN`): sintetiza eventos recientes de auditoría de identidad y diagnóstico agrupados por acción, destacando eventos críticos sin exponer PII.
    - `ANALYZE_MONITORING` (`ADMIN`): sintetiza salud global, servicios degradados/caídos, servicio con mayor latencia, outbox pendiente y cuarentena.
    - `ANALYZE_METRICS` (`ADMIN`): sintetiza volumen y proporciones `COMPLETADO` / `NO_CONCLUYENTE` / `FALLIDO` y motivo dominante (ventana opcional `7`, `30` o `90` días).
    - `ANALYZE_USERS` (`ADMIN`): sintetiza estadísticas agregadas de cuentas (activas, bloqueadas, agricultores, administradores).
    - `ANALYZE_MODELS_AND_CATALOG` (`ADMIN`): sintetiza estado del gate ML (`INACTIVE_GATE_BLOCKED` / `AUTHORIZED`), modelo/política activa, clases soportadas y problemas activos sin recomendación vigente.
- **Doble candado de autorización y privacidad estricta (Cero PII hacia Gemini)**:
  - El modelo externo (Gemini) **solo** recibe el mensaje del usuario y el contexto cerrado (`role`, `current_screen`, `last_intent`, catálogo de intents) para clasificar el intent; **nunca** recibe tokens, emails, teléfonos, UUIDs de terceros, fotografías ni resultados de auditoría/métricas.
  - Cuando el backend autoriza un intent `INSIGHT`, valida primero el rol del JWT en `assistant` (si un `USER` pide cualquier `ANALYZE_*`, recibe `403 FORBIDDEN` antes de emitir cualquier llamada HTTP interna) y luego consulta los endpoints de solo lectura de `diagnosis`, `identity` o `notification` reenviando el mismo `Authorization: Bearer <token>` y `X-Correlation-ID` del usuario.
  - El resumen en español se construye de forma determinista en Python sobre agregados numéricos/estados reales: cero métricas inventadas y cero fuga de PII.
- **Frontend AgroBot V2 + Dictado por voz (Web Speech API)**:
  - Envío automático de `current_screen` (mapeado desde la ruta actual) y `last_intent` (en memoria, borrado al reiniciar chat o cerrar sesión).
  - Bienvenida, aclaraciones y chips de sugerencia dinámicos según `(rol, pantalla actual)`.
  - Renderizado estructurado de viñetas/líneas en texto plano escapado (sin HTML crudo, respetando `INV-10`) y botón opcional `suggested_action` validado por `resolveAssistantNavigation`.
  - Botón de micrófono con `SpeechRecognition` / `webkitSpeechRecognition` del navegador (`es-PE`), con degradación elegante si el navegador no lo soporta, escribiendo la transcripción en la barra de entrada para revisión y envío consciente del usuario.

## Capabilities

### Modified Capabilities
- `gemini-assistant`: contexto cerrado (`current_screen`, `last_intent`), `suggested_action` opcional, nuevos intents de navegación, explicaciones curadas, resúmenes operativos de solo lectura (`INSIGHT`) con reenvío de Bearer JWT y cero PII hacia el proveedor LLM, más soporte de dictado por voz en cliente web.

## Impact

- **ADR y Contratos**: `docs/adr/0019-agrobot-copiloto-contextual-y-voz.md`, `docs/adr/README.md`, `contracts/schemas/common.schema.json`, `contracts/openapi/extensions/assistant.openapi.json`.
- **Extensión backend**: `extensions/assistant/` (configuración de URLs internas, esquemas, registro de intents, explicaciones, cliente HTTP interno de solo lectura, agregadores deterministas de `INSIGHT`, adaptadores Gemini/Fake y pruebas unitarias/API).
- **Infraestructura local**: `docker-compose.yml` (variables opcionales `IDENTITY_INTERNAL_URL`, `DIAGNOSIS_INTERNAL_URL`, `NOTIFICATION_INTERNAL_URL` en el servicio `assistant`).
- **Frontend**: `frontend/src/shared/api/types.ts`, `frontend/src/shared/api/endpoints/assistant.ts`, `frontend/src/features/assistant/assistantTargets.ts`, `frontend/src/features/assistant/AssistantWidget.tsx`, `frontend/src/features/account/AccountPage.tsx` (sincronización de query `?tab=`), y pruebas Vitest en `frontend/tests/AssistantWidget.test.tsx`.
