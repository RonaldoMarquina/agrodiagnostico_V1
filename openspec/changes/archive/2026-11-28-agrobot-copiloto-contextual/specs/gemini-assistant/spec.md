# Delta Specification: gemini-assistant

## ADDED Requirements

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
