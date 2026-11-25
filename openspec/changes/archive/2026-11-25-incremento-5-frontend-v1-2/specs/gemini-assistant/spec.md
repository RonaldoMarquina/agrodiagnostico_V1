# Spec Delta

## ADDED Requirements

### Requirement: Widget conversacional cliente con guardas RBAC y degradación limpia (AT-20)
El cliente web SHALL exponer el asistente conversacional como un botón y panel flotante accesible exclusivamente para usuarios autenticados, consumiendo `POST /api/v1/assistant/messages` con el formato cerrado `{ "message": "..." }` sin persistir historiales en almacenamiento local ni adjuntar tokens o secretos en el texto. Cuando el servidor responda `status = "SUCCESS"` con una acción `{"type": "NAVIGATE", "target": "<TARGET>"}`, el cliente SHALL resolver `<TARGET>` únicamente contra una tabla cerrada de rutas internas válidas de la SPA y SHALL verificar en cliente que el rol efectivo del usuario (`USER` o `ADMIN`) esté autorizado para ese destino antes de navegar, sin ejecutar nunca mutaciones de negocio ni navegar a URLs externas. Ante respuestas `503 ASSISTANT_UNAVAILABLE`, `429`, `504` o fallos de red, el widget SHALL mostrar un mensaje en español claro indicando la indisponibilidad temporal y SHALL mantener completamente operativa la navegación manual y el resto de la aplicación.

#### Scenario: Navegación controlada y guarda de rol en cliente
- **WHEN** un usuario autenticado abre el widget del asistente, envía una solicitud de navegación y recibe `action = {"type": "NAVIGATE", "target": "HISTORY"}` (para `USER`/`ADMIN`) o `target: "AUDIT"` (solo `ADMIN`)
- **THEN** el cliente navega a la ruta SPA correspondiente (`/historial` o `/admin/auditoria`) únicamente si el target pertenece al mapa cerrado y coincide con el rol efectivo de la sesión, rechazando cualquier target desconocido, URL externa o destino administrativo si el usuario es `USER`

#### Scenario: Degradación limpia ante extensión inactiva o límite de tasa
- **WHEN** el perfil `--profile assistant` está desactivado o el servidor responde `503 ASSISTANT_UNAVAILABLE`, `429` o `504` a un mensaje enviado desde el widget
- **THEN** el panel muestra el aviso degradado en español sin bloquear la pantalla subyacente y el usuario puede cerrar el widget (`Escape` o botón de cierre) y continuar usando todas las rutas manuales del sistema
