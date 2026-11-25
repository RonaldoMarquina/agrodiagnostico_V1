# Proposal

## Why

Los servicios de backend y la extensión desacoplada del asistente ya cuentan con las `60/60` operaciones contratadas verificadas (`57` del núcleo en `identity`, `diagnosis` y `notification` más `3` de `extensions/assistant/`), pero `frontend/` sigue mostrando únicamente la página técnica provisional del Incremento 0 («Entorno técnico»). Es necesario construir la aplicación web completa definida en `docs/AgroDiagnostico_Diseno_Frontend_V1.2_Codex.md` de forma incremental y verificable en cinco etapas (Etapas 0 a 4) para habilitar el flujo real del agricultor, el panel administrativo diferido y el widget conversacional del asistente sin romper los invariantes de seguridad, honestidad del modelo ni despliegue.

## What Changes

- **Aplicación web completa en `frontend/` (React 19 + TypeScript 5.9 + Vite 8 + Tailwind CSS + React Router + Zod + `lucide-react`)**:
  - Sustituir la página técnica provisional por las 20 pantallas del diseño V1.2 (públicas 1–5, agricultor 6–12 y administración 13–20), con tokens visuales exactos (§14.4), diseño móvil-primero (`390 px`) y escritorio (`1280 px`), cuatro estados obligatorios por vista (carga, contenido, vacío, error) y accesibilidad WCAG AA.
  - **Capa HTTP y sesión segura en memoria**: cliente tipado para los `60` endpoints contratados con `access_token` y `csrf_token` exclusivamente en memoria (prohibido `localStorage`/`sessionStorage`), auto-refresh único en `401` mediante cookie `httpOnly` `__Secure-agro_refresh` + `X-CSRF-Token`, propagación de `X-Correlation-ID` y catálogo único de errores (§13) con código de soporte (`correlation_id`).
  - **Flujo principal del agricultor e idempotencia offline consentida**: registro, login, recuperación y restablecimiento de contraseña, inicio, carga de foto (JPEG/PNG/WebP hasta 10 MiB, optimización en cliente, clave de idempotencia UUID y cola local consentida en IndexedDB con expiración de 24 h y purga al completar o cerrar sesión), detalle con polling en 6 variantes (`PENDIENTE`, `PROCESANDO`, `COMPLETADO`, `NO_CONCLUYENTE`, `FALLIDO`, `CANCELADO`), cancelación en `PENDIENTE`, borrado lógico, feedback «¿Te sirvió?», historial con paginación keyset, notificaciones con contador y «marcar todas como leídas», perfil/seguridad/preferencias y ayuda.
  - **Panel administrativo con carga diferida (`React.lazy`)**: resumen ejecutivo con KPIs y serie diaria SVG ligera, gestión de usuarios con estadísticas, motivo de bloqueo y anti auto-bloqueo (`409`), supervisión de diagnósticos (metadatos por defecto y apertura explícita auditada de fotografía `D-19`), catálogo agrícola, recomendaciones con citas obligatorias, auditoría unificada con pestañas Identity y Diagnosis, vista de modelos IA de solo lectura respetando el cierre ML v1.4.3 (`REAL_INFERENCE_AUTHORIZED=false`) y monitoreo de servicios.
  - **Widget conversacional flotante del asistente (`AT-20`)**: botón y panel accesible para usuarios autenticados (`POST /api/v1/assistant/messages`), mapeo cerrado de los 16 intents a rutas SPA con guarda RBAC en cliente, sin ejecución de mutaciones y con degradación limpia ante `503 ASSISTANT_UNAVAILABLE`, `429` o `504`.
- **Entrega SPA segura en `infra/nginx/default.conf`**:
  - Habilitar fallback SPA (`try_files $uri $uri/ /index.html;`) para rutas de navegador de React Router, aislar `/assets/` con `try_files $uri =404;` y cabeceras de caché inmutable, y mantener intactos los bloqueos `404` sobre `/internal`, `/health`, `/ai` y `/api/*` no contratadas.
- **Pruebas automatizadas y evidencia por etapa**:
  - Cobertura unitaria e integración de UI con Vitest y Testing Library, validación en contenedor `infra/docker/frontend.Dockerfile` (`npm ci --ignore-scripts`), verificación visual en navegador real a `390 px` y `1280 px` sobre el stack Docker Compose, regresión de `scripts/check_environment.py` y reporte de evidencia `docs/evidence/INCREMENTO-5-FRONTEND-V1.2.md`.
- **Fuera de alcance explícito**:
  - No modifica contratos OpenAPI ni servicios de backend; no habilita inferencia real (`REAL_INFERENCE_AUTHORIZED=false` permanece vigente); no promete conversión HEIC en servidor (pendiente en OpenAPI); no implementa PWA offline completa, entrada por voz ni detector de plagas.

## Capabilities

### New Capabilities
- `web-client-and-offline-queue`: Cliente web SPA de AgroDiagnóstico V1.2 (20 pantallas con guardas RBAC `USER`/`ADMIN`, sesión en memoria con auto-refresh único y CSRF, catálogo único de errores, flujo del agricultor con cola local consentida en IndexedDB, panel administrativo con carga diferida y fotografía auditada `D-19`, honestidad de `NO_CONCLUYENTE` / cierre ML y accesibilidad WCAG AA).

### Modified Capabilities
- `gemini-assistant`: Incorpora el requisito de comportamiento cliente del widget conversacional flotante (`AT-20`) con guardas RBAC en navegación SPA, prohibición de mutaciones o envío de secretos y degradación limpia sin bloquear la navegación manual.
- `integrated-development-environment`: Amplía el requisito de publicación del proxy Nginx para entregar rutas profundas de la SPA mediante fallback controlado a `/index.html` preservando el aislamiento estricto de rutas internas, de salud y de API no contratadas.

## Impact

- **Código afectado**: `frontend/` (`package.json`, `package-lock.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `src/app/`, `src/features/`, `src/shared/`, `tests/`), `infra/nginx/default.conf`, `docs/Incrementos.md` y nueva evidencia `docs/evidence/INCREMENTO-5-FRONTEND-V1.2.md`.
- **APIs consumidas**: Los `60` endpoints vigentes en `contracts/openapi/` (`57` del núcleo + `3` de `extensions/assistant/`), sin cambios de contrato ni de esquemas de base de datos.
- **Dependencias frontend nuevas**: `react-router-dom`, `zod`, `lucide-react` y `tailwindcss` (junto con su configuración de PostCSS/Vite compatible con `npm ci --ignore-scripts` en Node 24 dentro de `infra/docker/frontend.Dockerfile`).
- **Verificación CI**: Compatible con todos los pasos de `tooling/ci/plan.json` (`frontend-install`, `frontend-lint`, `frontend-types`, `frontend-tests`, `frontend-build`, `openspec`, `environment`).
