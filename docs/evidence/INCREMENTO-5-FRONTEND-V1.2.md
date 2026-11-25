# Evidencia reproducible — Incremento 5: Frontend React V1.2 (20 pantallas + AT-20)

Fecha: 2026-11-24

Cambio OpenSpec: `openspec/changes/incremento-5-frontend-v1-2`

Diseño base: [AgroDiagnostico_Diseno_Frontend_V1.2_Codex.md](../AgroDiagnostico_Diseno_Frontend_V1.2_Codex.md)

## Resumen de alcance implementado

Se reemplazó la pantalla técnica provisional de `frontend/` por la aplicación SPA completa **AgroDiagnóstico V1.2** (React 19 + TypeScript 5.9 + Vite 8 + Tailwind CSS v3 + React Router v7 + Zod v4 + `lucide-react`), entregada detrás de Nginx (`infra/nginx/default.conf`) con fallback SPA seguro, aislamiento estricto de `/assets/` y preservación total de bloqueos `404` sobre `/internal`, `/health`, `/ai` y rutas `/api/*` no contratadas.

El producto mantiene alcance honesto en esta versión: **enfoque activo en cultivo de papa** (con estructura y catálogo preparados para ampliar más adelante a maíz y otros cultivos una vez validados), aviso permanente de que el resultado es apoyo orientativo que no sustituye a un profesional agronómico, y respeto estricto al cierre experimental ML v1.4.3 (`REAL_INFERENCE_AUTHORIZED=false`, `INACTIVE_GATE_BLOCKED`, `active_model: null`).

## Matriz de las 20 pantallas + Widget AT-20

| # | Pantalla | Ruta SPA | Componente | Endpoints consumidos | Carga |
| --- | --- | --- | --- | --- | --- |
| 1 | Página pública de bienvenida | `/` | `features/public/LandingPage.tsx` | — (contextual según `AuthProvider`) | Eager |
| 2 | Iniciar sesión | `/login` | `features/auth/LoginPage.tsx` | `POST /api/v1/auth/login`, `GET /api/v1/profile` | Eager |
| 3 | Crear cuenta | `/registro` | `features/auth/RegisterPage.tsx` | `POST /api/v1/auth/register` | Eager |
| 4 | Recuperar contraseña | `/recuperar-contrasena` | `features/auth/PasswordRecoveryPage.tsx` | `POST /api/v1/auth/password-recovery` | Eager |
| 5 | Restablecer contraseña | `/restablecer-contrasena` | `features/auth/PasswordResetPage.tsx` | `POST /api/v1/auth/password-recovery/confirm` | Eager |
| 6 | Inicio del agricultor | `/inicio` | `features/dashboard/HomePage.tsx` | `GET /api/v1/diagnoses`, cola IndexedDB | Eager |
| 7 | Nuevo diagnóstico | `/diagnosticos/nuevo` | `features/diagnoses/NewDiagnosisPage.tsx` | `GET /api/v1/crops`, `POST /api/v1/diagnoses` (`Idempotency-Key`) | Eager |
| 8 | Detalle de diagnóstico (6 variantes + acciones) | `/diagnosticos/:id` | `features/diagnoses/DiagnosisDetailPage.tsx` | `GET /api/v1/diagnoses/{id}`, `GET /api/v1/diagnoses/{id}/image`, `POST .../cancel`, `DELETE ...`, `POST .../feedback` | Eager |
| 9 | Historial | `/historial` | `features/history/HistoryPage.tsx` | `GET /api/v1/diagnoses` (keyset `next_cursor`) | Eager |
| 10 | Notificaciones | `/notificaciones` | `features/notifications/NotificationsPage.tsx` | `GET /api/v1/notifications`, `GET .../unread-count`, `PATCH .../{id}/read`, `PATCH .../read-all` | Eager |
| 11 | Mi cuenta (3 pestañas) | `/cuenta` | `features/account/AccountPage.tsx` | `GET/PATCH /api/v1/profile`, `PUT /api/v1/profile/password`, `GET/PATCH /api/v1/notification-preferences` | Eager |
| 12 | Centro de ayuda | `/ayuda` | `features/help/HelpPage.tsx` | Guía fotográfica, estados oficiales, privacidad y alcance | Eager |
| 13 | Resumen administrativo | `/admin` | `features/admin/AdminDashboardPage.tsx` | `GET /api/v1/admin/metrics/summary` | `React.lazy` (`4.37 kB` gzip) |
| 14 | Gestión de usuarios | `/admin/usuarios` | `features/admin/AdminUsersPage.tsx` | `GET /api/v1/admin/users`, `GET .../stats`, `PATCH .../{id}/block` (`409` anti auto-bloqueo, motivo `5..300`), `PATCH .../{id}/activate` | `React.lazy` (`3.97 kB` gzip) |
| 15 | Supervisión de diagnósticos (`D-19`) | `/admin/diagnosticos` | `features/admin/AdminDiagnosesPage.tsx` | `GET /api/v1/admin/diagnoses` (metadatos), `GET /api/v1/admin/diagnoses/{id}/image` bajo clic explícito auditado | `React.lazy` (`3.05 kB` gzip) |
| 16 | Catálogo agrícola | `/admin/catalogo` | `features/admin/AdminCatalogPage.tsx` | CRUD `/api/v1/admin/crops`, `/api/v1/admin/problems` | `React.lazy` (`3.60 kB` gzip) |
| 17 | Recomendaciones aprobadas | `/admin/recomendaciones` | `features/admin/AdminRecommendationsPage.tsx` | CRUD `/api/v1/admin/recommendations` (citas `source_refs` obligatorias) | `React.lazy` (`4.28 kB` gzip) |
| 18 | Auditoría (Identity + Diagnosis) | `/admin/auditoria` | `features/admin/AdminAuditPage.tsx` | `GET /api/v1/admin/audit/identity`, `GET /api/v1/admin/audit/diagnosis` | `React.lazy` (`2.92 kB` gzip) |
| 19 | Modelos IA (solo lectura) | `/admin/modelos` | `features/admin/AdminModelsPage.tsx` | `GET /api/v1/admin/models` (`INACTIVE_GATE_BLOCKED`, `active_model: null`, cero botones de activación) | `React.lazy` (`2.09 kB` gzip) |
| 20 | Monitoreo operativo | `/admin/monitoreo` | `features/admin/AdminMonitoringPage.tsx` | `GET /api/v1/admin/system/status` (`overall_status`, servicios, outbox, cuarentena/DLQ) | `React.lazy` (`2.06 kB` gzip) |
| AT-20 | Widget conversacional flotante | Montado en `UserLayout` y `AdminLayout` | `features/assistant/AssistantWidget.tsx` | `POST /api/v1/assistant/messages` (mapa cerrado de 12 destinos, guarda RBAC cliente, degradación `503`/`429`/`504`, cierre `Escape`) | Eager (solo autenticados) |

## Cumplimiento de gates `G-FE01` a `G-FE07`

| Gate | Estado | Evidencia verificada |
| --- | --- | --- |
| `G-FE01` Identidad y sesión | **PASS** | `AuthProvider` estrictamente en memoria (cero `localStorage`/`sessionStorage`), `single-flight` refresh en `401` con `X-CSRF-Token` y cookie `httpOnly`, `Origin: http://localhost:8080`, guardas RBAC `RequireAuth`/`RequireAdmin`, `PUT /api/v1/profile/password` sin refresh espurio en `401 INVALID_CREDENTIALS`. |
| `G-FE02` Diagnósticos | **PASS** | Validación mágica JPEG/PNG/WebP `<= 10 MiB` y `<= 24 MP` (rechazo explícito HEIC antes de red), optimización `<canvas>` a `1920 px`, `POST /api/v1/diagnoses` con `Idempotency-Key` UUID verificada en vivo, polling en 6 estados, cancelación en `PENDIENTE`, borrado lógico, historial keyset y feedback «¿Te sirvió?». |
| `G-FE03` IA activa y cierre ML | **PASS** | `/admin/modelos` es estrictamente de solo lectura, muestra `INACTIVE_GATE_BLOCKED` y `Ninguno (null)` cuando `real_inference_authorized = false` y no expone botones de activación/promoción. |
| `G-FE04` Orientación con fuentes | **PASS** | Detalle muestra recomendaciones versionadas con citas bibliográficas y aviso permanente no clínico; `/admin/recomendaciones` exige fuentes y evidencia de revisión mediante Zod antes de guardar. |
| `G-FE05` Privacidad e idempotencia offline | **PASS** | Imágenes privadas servidas vía `AuthenticatedImage` (`fetch` Bearer + `URL.createObjectURL` + `URL.revokeObjectURL` al desmontar/cerrar); lectura admin `D-19` solo bajo clic explícito con registro verificado `ADMIN_VIEW_DIAGNOSIS_IMAGE`; cola IndexedDB (`offlineQueue.ts`) estrictamente consentida, sin credenciales, con TTL de 24 h, aislamiento por `ownerUserId` y purga en `logout`. |
| `G-FE06` Observabilidad y auditoría | **PASS** | `/admin/auditoria` separa Identity y Diagnosis con filtros y cursores independientes; `/admin/monitoreo` refleja `overall_status`, latencia por servicio, `outbox_pending_count`, `quarantine_count` y servicios degradados/opcionales (`assistant`). |
| `G-FE07` UX/QA, accesibilidad y build | **PASS con nota** | `19/19` suites Vitest/Testing Library (`66/66` pruebas), `eslint` + `tsc --noEmit` + `vite build` (`150.71 kB` gzip inicial `< 250 kB`, 8 chunks admin diferidos), `npm ci --ignore-scripts` en Node 24 y contenedor `frontend.Dockerfile`, auditoría estática WCAG AA/higiene (`0` `dangerouslySetInnerHTML`, `0` `localStorage`/`sessionStorage`, `alt` en todos los `<img>`, `1 <h1>` por vista renderizada), `scripts/check_environment.py` y E2E en vivo vía Nginx (con y sin `--profile assistant`). **Pendiente de inspección visual en Chrome:** véase sección *Límites honestos y pendientes*. |

## Comandos ejecutados y resultados reproducibles

| Verificación | Comando | Resultado |
| --- | --- | --- |
| Instalación reproducible + lint + tipos + pruebas + build | `npm --prefix frontend ci --ignore-scripts && npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend test && npm --prefix frontend run build` | **PASS** — `265` paquetes en `6 s`, `eslint` 0 errores, `tsc --noEmit` 0 errores, **19/19 archivos (`66/66` pruebas)**, `vite build` `780 ms` (`index` `150.71 kB` gzip; 8 chunks `/admin/*` separados entre `2.06` y `4.37 kB` gzip) |
| Auditoría estática WCAG AA y seguridad | Script Python sobre `frontend/src/**/*.ts*` (`52` archivos) | **PASS** — `0` usos de `dangerouslySetInnerHTML`, `localStorage` o `sessionStorage`; `2/2` `<img>` con `alt`; `1 <h1>` por vista activa en las `20` pantallas |
| Entorno integrado Docker Compose + Nginx + persistencia | `python3 scripts/check_environment.py` | **PASS** — `project=agro-env-test-7f5d98cd915e`, `duration_seconds=141.931` (arranque `19.077 s`, proxy loopback-only, rutas bloqueadas `404`, S3/RabbitMQ/PostgreSQL, degradación/recuperación, cero credenciales en logs) |
| E2E en vivo contra stack Compose SIN `--profile assistant` (`--profile demo`) | `verify_live_e2e.py core` contra `http://localhost:8080` | **PASS 5/5** — fallback SPA en 7 rutas + `nosniff`/`DENY`/`CSP`, `/assets/*` inmutable y `404` en activo inexistente, `/internal`/`/health`/`/ai` `404`; registro/login agricultor, subida JPEG `POTATO` + replay idempotente, estado terminal `NO_CONCLUYENTE`, imagen privada, notificaciones + `read-all`; admin anti auto-bloqueo `409` (`SELF_BLOCK_NOT_ALLOWED`), `D-19` `404` en ruta de usuario y `200` auditado con `ADMIN_VIEW_DIAGNOSIS_IMAGE` en `/admin/audit/diagnosis`, `models` `INACTIVE_GATE_BLOCKED` (`active_model: null`); asistente `503 ASSISTANT_UNAVAILABLE` y `assistant: DOWN` en `system/status`; logout `204` |
| E2E en vivo contra stack Compose CON `--profile demo --profile assistant` (`ASSISTANT_ENABLED=true`, `ASSISTANT_PROVIDER=fake`) | `verify_live_e2e.py assistant` contra `http://localhost:8080` | **PASS 5/5** — `POST /api/v1/assistant/messages` `USER` → `HISTORY` (`200`), `USER` → `AUDIT` (`403`), `ADMIN` → `AUDIT` (`200`), `system/status` con los 5 servicios en `OK` (`identity`, `diagnosis`, `ai_inference`, `notification`, `assistant`) |
| Validación estricta OpenSpec | `openspec validate --all --strict --no-interactive` | **PASS** — `20 passed, 0 failed` |

### Hallazgo real detectado y corregido durante E2E en vivo
- Al ejercitar `PATCH /api/v1/admin/users/{id}/block` contra el contenedor real `identity`, se detectó que `AdminBlockUserRequest` exige `5..300` caracteres no blancos cuando se envía `reason`. Se corrigió el modal de [AdminUsersPage.tsx](../../frontend/src/features/admin/AdminUsersPage.tsx) (`maxLength={300}` y validación interactiva si el motivo tiene entre `1` y `4` caracteres), se recompiló la imagen `nginx` y se revalidó `lint`, `typecheck`, `test` (`66/66`), `build` y E2E en vivo.

## Límites honestos y elementos pendientes

1. **Inspección visual interactiva en Google Chrome (`390 px` / `1280 px`):** el subagente `browser` (Chrome DevTools MCP) no pudo conectarse porque Google Chrome (`DevToolsActivePort` y binario) no está instalado en este host (solo `/usr/bin/firefox`). La comprobación responsiva se verificó en clases Tailwind móvil-primero (`390 px` con barra inferior fija y tablas/tarjetas apiladas, `1280 px` con barra lateral) y el stack real quedó verificado vía HTTP contra Nginx (`http://localhost:8080`); queda recomendada una revisión visual rápida manual en Firefox o en un host con Chrome/Playwright.
2. **Cierre experimental ML v1.4.3 vigente:** `REAL_INFERENCE_AUTHORIZED=false`; en modo `--profile demo` los diagnósticos finalizan honestamente en `NO_CONCLUYENTE` y `/admin/modelos` muestra `INACTIVE_GATE_BLOCKED` y `active_model: null`.
3. **Alcance actual de cultivo:** el flujo activo del agricultor está enfocado en **papa (`POTATO`)**; **maíz (`MAIZE`)** y otros cultivos quedan previstos para ampliación futura tras validación técnica y documental.
4. **Capacidades fuera de alcance del Frontend V1.2:** conversión HEIC/HEIF en servidor (pendiente en OpenAPI), despliegue productivo (dominio real, Cloudflare Full strict, TLS origen, CDN), smoke real opt-in `VERIFIED_REAL` con `GEMINI_API_KEY`, PWA offline completa, entrada por voz y detector de plagas.
