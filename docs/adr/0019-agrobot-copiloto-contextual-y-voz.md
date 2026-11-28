# ADR-0019 · AgroBot V2: Copiloto contextual, resúmenes operativos de solo lectura y dictado por voz

- **Estado**: Aceptada
- **Fecha**: 2026-11-28
- **Relacionado con**: ADR-0015 (Asistente conversacional y adaptador Gemini), ADR-0016 (Observabilidad, auditoría y operaciones administrativas), ADR-0018 (Seguridad de cuenta y borrado por evento)

## Contexto

La primera versión del asistente conversacional (ADR-0015) demostró ser segura, desacoplada y resistente a prompt injection, pero presentaba limitaciones prácticas en el uso diario:

1. No conocía en qué pantalla estaba el usuario ni cuál había sido su última intención, impidiendo repreguntas naturales como «interprétalos» o «resúmeme esto».
2. Solo ofrecía navegación y cuatro explicaciones estáticas, obligando al administrador a revisar manualmente varias pantallas (auditoría, monitoreo, métricas, usuarios y modelos/catálogo) y al agricultor a navegar para conocer su actividad reciente.
3. No ofrecía entrada por voz para agricultores que consultan la aplicación desde campo.

## Decisión

Se evoluciona AgroBot a un **copiloto contextual de solo lectura** manteniendo intactos los invariantes de seguridad y aislamiento de ADR-0015:

1. **Contexto cerrado opcional y memoria corta efímera (`POST /api/v1/assistant/messages`)**:
   - Se añade `context` opcional (`current_screen`: enum cerrado `AssistantScreen`, `last_intent`: enum cerrado `AssistantIntent`, `offline_pending_count`: entero `0..1000` de la cola local del dispositivo, y `recent_turns`: hasta 6 turnos efímeros en RAM `{role, text}` validados contra fuga de secretos, `additionalProperties: false`).
   - Se mantiene retrocompatibilidad total con solicitudes que solo envían `message`.
   - Se añade `suggested_action` opcional en `AssistantResponse` para sugerir navegación mediante un botón clicable en explicaciones o análisis, manteniendo `action: null` para evitar redirecciones sorpresa.
   - **Redacción natural aterrizada en hechos (*Grounded AI*) + Guardrail de salida**: en modo `gemini`, el modelo redacta respuestas conversacionales naturales apoyándose únicamente en el contexto cerrado, los últimos turnos y los hechos numéricos/de estado verificados por el backend (sin PII). Antes de devolver cualquier texto generado, un guardrail determinista en Python bloquea URLs, HTML/scripts, certeza clínica, diagnósticos de enfermedades o recomendaciones de fungicidas/dosis, aplicando fallback automático al texto curado cuando corresponde.

2. **Categoría `INSIGHT` de solo lectura con doble candado RBAC y cero PII hacia el LLM**:
   - Se incorporan 6 intents `INSIGHT`: `SUMMARIZE_MY_ACTIVITY` (`USER`/`ADMIN`) y `ANALYZE_AUDIT`, `ANALYZE_MONITORING`, `ANALYZE_METRICS`, `ANALYZE_USERS`, `ANALYZE_MODELS_AND_CATALOG` (exclusivos `ADMIN`), además de 5 nuevos destinos de navegación y 4 explicaciones curadas (31 intents en total).
   - **Frontera estricta con Gemini**: el proveedor LLM solo clasifica la intención a partir del mensaje y el contexto cerrado (`role`, `current_screen`, `last_intent`). Nunca recibe JWTs, correos, teléfonos, UUIDs de usuarios, fotografías ni cargas de auditoría/métricas.
   - **Autorización doble**: `extensions/assistant` valida el rol del JWT antes de realizar cualquier consulta interna (`USER` → `403 FORBIDDEN` inmediato para cualquier intent `ADMIN`) y luego llama únicamente a endpoints `GET` internos (`identity`, `diagnosis`, `notification`) reenviando el `Authorization: Bearer <token>` y `X-Correlation-ID` del usuario. No se conceden credenciales de BD ni privilegios elevados a `assistant`.
   - **Síntesis determinista en Python**: los resúmenes numéricos y de estado se redactan en Python sobre respuestas JSON reales de los microservicios, garantizando cero alucinación de métricas y cero exposición de PII.

3. **Dictado por voz y lectura en audio nativos en navegador (Web Speech API)**:
   - El widget de AgroBot incorpora dictado opcional en español (`es-PE`) usando `SpeechRecognition` / `webkitSpeechRecognition` y lectura en voz alta mediante `window.speechSynthesis`.
   - El audio jamás se envía al backend ni a Gemini. Al terminar una frase dictada, la consulta se envía automáticamente y AgroBot lee su respuesta en voz alta (modo manos libres); las consultas escritas por teclado se mantienen silenciosas salvo que el usuario active el botón de altavoz en la cabecera o pulse «Escuchar» en una burbuja específica. Los controles de voz se ocultan con degradación elegante en navegadores sin soporte.

4. **Modelo por defecto del adaptador Gemini**:
   - Se actualiza el modelo por defecto a `gemini-3.5-flash-lite` tras verificar en pruebas reales que `gemini-2.5-flash` dejó de estar disponible en la API (`404`) y que los modelos con razonamiento prolongado superan el presupuesto de latencia del asistente.

## Consecuencias

- **Positivas**: AgroBot responde repreguntas contextuales reales («interprétalos» en auditoría), ahorra tiempo operativo a administradores y orienta mejor a agricultores (incluyendo dictado por voz en móvil) sin debilitar RBAC ni exponer PII al LLM.
- **Compensaciones**: los resúmenes en vivo dependen de la disponibilidad momentánea de `identity`, `diagnosis` o `notification` en la red interna `application`; ante fallos o timeouts internos (>3 s), AgroBot degrada con un mensaje claro y `suggested_action` hacia la vista manual sin devolver error 500 ni bloquear el núcleo.
- **Compatibilidad**: ningún microservicio del núcleo pasa a depender de `assistant`; la extensión puede apagarse o quitarse sin afectar el funcionamiento principal.
