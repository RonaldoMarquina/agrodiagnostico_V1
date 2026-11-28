# Spec Delta

## ADDED Requirements

### Requirement: Controles de seguridad de cuenta, cierre global de sesiones y eliminación voluntaria en el cliente web
En la pestaña Seguridad de `/cuenta`, el cliente web SHALL: (1) al completarse exitosamente `PUT /api/v1/profile/password`, limpiar inmediatamente la sesión en memoria y la cola local offline del usuario y redirigir a `/login` con un aviso claro indicando volver a iniciar sesión; (2) ofrecer la acción «Cerrar sesión en todos los dispositivos» con diálogo de confirmación que invoque `POST /api/v1/auth/logout-all`, limpie la sesión y cola local y redirija a `/login` con confirmación; y (3) ofrecer una sección «Zona de peligro» con «Eliminar mi cuenta» protegida por un diálogo accesible que exija la contraseña actual y escribir exactamente `ELIMINAR`, invoque `POST /api/v1/profile/delete`, traduzca errores como `401 INVALID_CREDENTIALS` o `409 LAST_ADMIN_CANNOT_DELETE` mediante el catálogo único y, ante éxito (`204`), limpie la sesión en memoria y la cola local offline redirigiendo a `/login` con aviso informativo.

#### Scenario: Cambio de contraseña cierra sesión local y redirige a /login
- **WHEN** un usuario autenticado actualiza correctamente su contraseña desde la pestaña Seguridad en `/cuenta`
- **THEN** el cliente limpia la sesión en memoria y los envíos locales pendientes del usuario y navega a `/login` mostrando un aviso de éxito solicitando iniciar sesión nuevamente

#### Scenario: Cierre de sesión en todos los dispositivos desde /cuenta
- **WHEN** un usuario autenticado confirma «Cerrar sesión en todos los dispositivos» en `/cuenta`
- **THEN** el cliente invoca `POST /api/v1/auth/logout-all`, limpia la sesión y la cola local offline y redirige a `/login` mostrando la confirmación correspondiente

#### Scenario: Eliminación voluntaria de cuenta con doble confirmación y manejo de último administrador
- **WHEN** un usuario abre «Eliminar mi cuenta», ingresa su contraseña actual y escribe `ELIMINAR`
- **THEN** el botón de confirmación solo se habilita al cumplirse ambas condiciones, invoca `POST /api/v1/profile/delete`, limpia sesión/cola local y redirige a `/login` ante 204, o muestra el mensaje del catálogo único ante contraseña incorrecta (401) o último administrador activo (409)
