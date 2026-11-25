# Design

## Context

Ver `proposal.md` para la motivación y alcance. Actualmente `frontend/` contiene una aplicación Vite + React 19.3 + TypeScript 5.9 mínima que renderiza únicamente la pantalla provisional «Entorno técnico», mientras que el backend cuenta con las `60/60` operaciones OpenAPI verificadas (`57` core + `3` de `extensions/assistant/`).

Restricciones técnicas reales verificadas en el repositorio que condicionan el diseño:
- **Build en contenedor y CI (`infra/docker/frontend.Dockerfile` y `tooling/ci/plan.json`)**: ejecutan `npm ci --ignore-scripts` en `node:24.21.0-bookworm-slim`, seguido de `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`. Toda dependencia añadida debe funcionar limpiamente con `--ignore-scripts` sin requerir compilación postinstall ni binarios descargados en tiempo de instalación.
- **Verificación de entorno (`scripts/check_environment.py`)**: valida que `GET /` contiene `<div id="root">` y referencias `/assets/...` que devuelven `200`, y que `/internal/*`, `/health/ready` y `/ai` devuelven `404`, `/api/v1/diagnoses` y `/api/v1/notifications` devuelven `401` con `Cache-Control: private, no-store` y `correlation_id` UUID, y `GET /api/v1/auth/login` devuelve `405`.
- **Contrato de cookies y origen en `services/identity/app/api/auth.py` y `deps.py`**:
  - `POST /api/v1/auth/login` y `POST /api/v1/auth/refresh` exigen cabecera `Origin` incluida en `ALLOWED_ORIGINS` (por defecto incluye `http://localhost:8080` y `http://localhost:5173`, no `http://127.0.0.1:8080`).
  - Identity fija las cookies `__Secure-agro_refresh` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/v1/auth`) y `csrf_token` (`HttpOnly=False`, `Secure`, `SameSite=Lax`, `Path=/api/v1/auth`), además de devolver `access_token` y `csrf_token` en el JSON `SessionResponse`.
- **Cierre ML v1.4.3**: `REAL_INFERENCE_AUTHORIZED=false`, `GET /api/v1/admin/models` reporta `active_model: null` y `INACTIVE_GATE_BLOCKED`, y el formato `image/heic` / `image/heif` permanece en `v1_pending_media_types` en OpenAPI.

## Goals / Non-Goals

**Goals:**
- Implementar la arquitectura modular por dominio definida en `docs/AgroDiagnostico_Diseno_Frontend_V1.2_Codex.md` §17.1 y entregarla en cinco etapas verificables (§17.2) sin romper CI en ninguna etapa intermedia.
- Garantizar la seguridad del cliente (§14.1): tokens exclusivamente en memoria, auto-refresh único sin carreras, sin `dangerouslySetInnerHTML`, cola IndexedDB estrictamente consentida y sin credenciales, y lectura de fotografías privadas vía `fetch` autenticado + `URL.createObjectURL` revocado al desmontar.
- Aislar el código administrativo (`/admin/*`) mediante `React.lazy` para mantener ligero el bundle inicial del agricultor y evitar gráficas pesadas (usando SVG ligero para la serie diaria de `/admin`).
- Habilitar enrutamiento profundo SPA en Nginx manteniendo intactas todas las reglas de aislamiento y las aserciones de `scripts/check_environment.py`.

**Non-Goals:**
- Modificar servicios backend, contratos OpenAPI, migraciones de PostgreSQL ni la política `REAL_INFERENCE_AUTHORIZED=false`.
- Implementar PWA/Service Worker offline completo, soporte nativo de conversión HEIC en servidor, entrada por voz ni detector de plagas.
- Añadir frameworks de estado globales pesados (Redux/Zustand) o librerías de gráficos pesadas innecesarias para una sola gráfica temporal.

## Decisions

### 1. Stack de UI y compatibilidad estricta con `npm ci --ignore-scripts`
- **Decisión**: Mantener React 19.3 + TypeScript 5.9 + Vite 8.3 + Vitest 5 / Testing Library, incorporando `react-router-dom` (enrutamiento declarativo y guardas), `zod` (validación tipada de formularios y contratos clave), `lucide-react` (iconografía ligera tree-shakeable) y **Tailwind CSS v3 (`tailwindcss@^3.4`, `postcss`, `autoprefixer`)** configurado con las variables y tokens exactos de §14.4 (`#2E7D32`, `#1B5E20`, `#F6F8F5`, `#FFFFFF`, `#1F2A24`, `#5B6B61`, `#D5DDD3`, `#8A5300`, `#FFF3D6`, `#C62828`, `#1565C0`).
- **Alternativa considerada**: Tailwind CSS v4 (`@tailwindcss/vite`) o CSS puro sin utilidades. Se prefiere Tailwind v3 + CSS custom properties porque es 100% JavaScript puro (cero binarios nativos `@tailwindcss/oxide` ni scripts postinstall), evitando riesgos de plataforma en `npm ci --ignore-scripts` dentro de `node:24.21.0-bookworm-slim` y CI, al tiempo que acelera el maquetado responsivo consistente en las 20 pantallas.

### 2. Estructura de carpetas modular (§17.1) y separación de bundles
- **Decisión**: Organizar `frontend/src/` en:
  - `src/app/` (`App.tsx`, `router.tsx`, `providers/AuthProvider.tsx`, `guards/RequireAuth.tsx`, `guards/RequireAdmin.tsx`, `layouts/PublicLayout.tsx`, `layouts/UserLayout.tsx`, `layouts/AdminLayout.tsx`).
  - `src/shared/` (`api/httpClient.ts`, `api/types.ts`, `api/endpoints/*`, `messages/errorCatalog.ts`, `lib/correlation.ts`, `lib/imageOptimizer.ts`, `lib/offlineQueue.ts`, `ui/*` — botones, tarjetas, badges de estado, alertas `aria-live`, modales accesibles, visor de imagen autenticada, estados carga/vacío/error).
  - `src/features/` (`public/`, `auth/`, `dashboard/`, `diagnoses/`, `history/`, `notifications/`, `account/`, `help/`, `assistant/`, `admin/`).
- Todas las páginas bajo `src/features/admin/` se importan con `React.lazy` dentro de `<Suspense>`, generando chunks separados que nunca se descargan durante el flujo del agricultor.
- **Alternativa considerada**: Agrupación plana por `components/` y `pages/`. Se descarta porque 20 pantallas + cola offline + asistente + 8 módulos admin se vuelven difíciles de mantener y probar por etapas.

### 3. Sesión en memoria, single-flight refresh y comportamiento ante recarga completa
- **Decisión**: `AuthProvider` guarda `{ accessToken, csrfToken, user }` exclusivamente en memoria React/módulo (nunca en `localStorage` ni `sessionStorage`).
  - El `httpClient` inyecta `Authorization: Bearer <accessToken>` y `X-Correlation-ID` (UUID v4) en toda petición.
  - Si una petición protegida recibe `401` (y no es `/auth/login`, `/auth/refresh` ni `/auth/logout`), `httpClient` serializa mediante una promesa compartida (`refreshPromise`) una única llamada `POST /api/v1/auth/refresh` con `credentials: 'include'` y cabecera `X-CSRF-Token: <csrfTokenEnMemoria>`. Todas las peticiones `401` concurrentes esperan esa misma promesa y se reintentan una sola vez; si el refresh falla, se limpia la sesión en memoria y se redirige a `/login?next=<ruta>`.
  - **Nota sobre recarga completa del navegador (F5)**: dado que `services/identity` emite la cookie `csrf_token` con `Path=/api/v1/auth`, tras un F5 el documento en `/` o `/inicio` no tiene acceso por `document.cookie` a `csrf_token` y la memoria JS se reinicia. Manteniendo intacto `services/identity` y sin violar la regla de cero persistencia de tokens en `localStorage`/`sessionStorage`, tras una recarga completa el usuario vuelve limpiamente a `/login` preservando la ruta destino. Las verificaciones interactivas locales en navegador usarán `http://localhost:8080` (presente en `DEFAULT_ALLOWED_ORIGINS` y tratado como contexto seguro por Chromium para cookies `Secure`).
- **Alternativa considerada**: Modificar `services/identity` para cambiar el `Path` de `csrf_token` o guardar `csrf_token` en `sessionStorage`. Se descarta para no introducir cambios fuera del frontend ni debilitar la regla estricta de §14.1.

### 4. Visualización segura de fotografías privadas y lectura auditada `D-19`
- **Decisión**: Nunca usar `<img src="/api/v1/...?token=...">`. Crear un componente reutilizable `AuthenticatedImage` que obtiene la fotografía mediante `httpClient.fetchBlob(path)` (con `Authorization: Bearer` y auto-refresh), crea un `blob:` con `URL.createObjectURL(blob)` y ejecuta `URL.revokeObjectURL` en el cleanup de `useEffect` y al cerrar modales.
- En `/admin/diagnosticos`, el listado solo consume `GET /api/v1/admin/diagnoses` (metadatos); únicamente al pulsar «Ver fotografía (acción auditada)» se monta el modal con `AuthenticatedImage` apuntando a `/api/v1/admin/diagnoses/{id}/image`, respetando la auditoría obligatoria `ADMIN_VIEW_DIAGNOSIS_IMAGE` (`D-19`).

### 5. Cola local consentida en IndexedDB e idempotencia
- **Decisión**: Implementar `src/shared/lib/offlineQueue.ts` sobre IndexedDB nativo (DB `agrodiagnostico_pending_uploads`, store `pending_diagnoses`, clave `idempotencyKey`) sin dependencias externas adicionales.
  - Cada registro guarda `{ idempotencyKey, ownerUserId, cropCode, notes, imageBlob, fileName, mimeType, sizeBytes, createdAt, expiresAt }` (`expiresAt = createdAt + 24h`). Cero tokens, cero contraseñas.
  - Antes de subir, `imageOptimizer.ts` valida tipo (`image/jpeg`, `image/png`, `image/webp`) y tamaño (`<= 10 MiB`), y si la imagen supera `1920 px` de lado mayor la redimensiona en `<canvas>` preservando relación de aspecto antes del `multipart/form-data`.
  - Si `POST /api/v1/diagnoses` falla por error de red/offline, la UI pregunta explícitamente al usuario si desea guardar la solicitud localmente; solo tras confirmación se escribe en IndexedDB.
  - Al iniciar sesión o abrir `/inicio` y `/diagnosticos/nuevo`, se purgan automáticamente entradas expiradas (`> 24 h`) o de otro `ownerUserId`; al completar un reenvío exitoso (reutilizando exactamente `Idempotency-Key`) o al cerrar sesión (`logout`), se elimina el registro o se vacía la cola del usuario.

### 6. Catálogo único de errores (§13) y visualización ligera de métricas
- **Decisión**: Centralizar en `src/shared/messages/errorCatalog.ts` el mapeo de códigos HTTP y `error.code` del backend (`INVALID_CREDENTIALS`, `ACCOUNT_UNAVAILABLE`, `SELF_BLOCK_NOT_ALLOWED`, `ASSISTANT_UNAVAILABLE`, `UNSUPPORTED_MEDIA_TYPE`, `PAYLOAD_TOO_LARGE`, `CONFLICT`, `RATE_LIMITED`, errores de red/timeout) a `{ title, message, actionHint }`, extrayendo `correlation_id` del cuerpo JSON o de la cabecera `X-Correlation-ID`.
- Para la gráfica de tendencia diaria de `/admin` (`metrics/summary.daily_series`), usar un componente SVG responsivo propio con etiquetas accesibles (`<svg role="img" aria-label="...">` + tabla resumen accesible) en lugar de una librería de charts pesada.

### 7. Enrutamiento SPA seguro en Nginx (`infra/nginx/default.conf`)
- **Decisión**:
  - Añadir bloque `location ^~ /assets/ { try_files $uri =404; add_header Cache-Control "public, max-age=31536000, immutable"; }` para que activos inexistentes devuelvan `404` y los compilados aprovechen caché por hash de Vite.
  - Cambiar únicamente la línea final `location / { try_files $uri $uri/ =404; }` a `location / { add_header Cache-Control "no-cache"; try_files $uri $uri/ /index.html; }` junto con cabeceras defensivas (`X-Content-Type-Options "nosniff"`, `X-Frame-Options "DENY"`, `Referrer-Policy "strict-origin-when-cross-origin"`).
  - Como `/internal`, `/health`, `/ai` y `/api/` usan `^~` antes de `location /`, todas las fronteras verificadas por `scripts/check_environment.py` permanecen inalteradas.

## Risks / Trade-offs

- **[Cookies `Secure` en desarrollo local sobre HTTP]** → Chromium trata `http://localhost:8080` como contexto seguro, mientras que `http://127.0.0.1:8080` además queda fuera de `DEFAULT_ALLOWED_ORIGINS`. Mitigación: documentar `http://localhost:8080` (y proxy Vite en `http://localhost:5173`) como origen local oficial para pruebas de navegador y verificación visual.
- **[Recarga F5 cierra sesión al estar `csrf_token` con `Path=/api/v1/auth`]** → Comportamiento seguro por diseño (cero tokens en almacenamiento web). Mitigación: preservar la ruta destino en `/login?next=...` para reingreso inmediato y dejar explícita esta decisión sin alterar `services/identity`.
- **[Tamaño del alcance (20 pantallas + cola offline + asistente)]** → Riesgo de regresiones o desorden si se implementa en un solo bloque. Mitigación: dividir la ejecución en 5 etapas secuenciales (§17.2) en `tasks.md`, cada una con pruebas Vitest/Testing Library y verificación de `lint`, `typecheck`, `test` y `build` antes de pasar a la siguiente.
- **[`npm ci --ignore-scripts` en `frontend.Dockerfile` y CI]** → Un paquete con binarios nativos o scripts postinstall rompería el build Docker. Mitigación: validar la instalación con `npm --prefix frontend ci --ignore-scripts` y `docker compose build nginx` desde la Etapa 0.

## Migration Plan

1. **Etapa 0**: Actualizar dependencias (`package.json` y `package-lock.json`), tokens Tailwind §14.4, `infra/nginx/default.conf` (SPA fallback), `httpClient`, `errorCatalog`, `AuthProvider`, layouts, guardas RBAC y pantalla `/login`. Validar `lint`, `typecheck`, `test`, `build` y `check_environment.py`.
2. **Etapa 1**: Implementar pantallas 3, 6, 7, 8 y 9 (registro, inicio, nuevo diagnóstico con optimización + idempotencia + IndexedDB consentida, detalle con polling y 6 variantes, historial keyset) y pruebas de flujo.
3. **Etapa 2**: Implementar pantallas 4, 5, 10, 11 y 12 (recuperar/restablecer contraseña, notificaciones con `unread-count` y `read-all`, mi cuenta con 3 pestañas, ayuda, cancelación, borrado lógico y feedback) y pruebas.
4. **Etapa 3**: Implementar pantallas 13–20 bajo `React.lazy` (`/admin`, `/admin/usuarios`, `/admin/diagnosticos` con `D-19`, `/admin/catalogo`, `/admin/recomendaciones`, `/admin/auditoria`, `/admin/modelos` solo lectura, `/admin/monitoreo`) y pruebas.
5. **Etapa 4**: Implementar página pública (`/`, pantalla 1), widget flotante del asistente (`AT-20`), auditoría de accesibilidad WCAG AA, verificación en navegador real a `390 px` y `1280 px` contra Compose (con y sin `--profile assistant`), regresión completa de CI frontend + `check_environment.py` y redacción de `docs/evidence/INCREMENTO-5-FRONTEND-V1.2.md`.
- **Rollback**: Cada etapa mantiene `frontend/` compilable y probado; ante un fallo en cualquier etapa basta revertir los cambios de esa etapa sin afectar bases de datos ni contratos backend.
