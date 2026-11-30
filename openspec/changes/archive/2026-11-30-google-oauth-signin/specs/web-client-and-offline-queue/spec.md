# Spec Delta

## ADDED Requirements

### Requirement: Inicio de sesión híbrido con Google y gestión de cuenta Google en el cliente web
El cliente web SHALL consultar `GET /api/v1/auth/providers` en las vistas `/login` y `/registro`. Cuando `google_enabled` sea `true` y exista un `google_client_id`, SHALL mostrar el botón oficial «Continuar con Google» junto al formulario tradicional, cargar el script oficial de Google Identity Services y, al recibir el ID Token, invocar `POST /api/v1/auth/google` almacenando los tokens resultantes exclusivamente en memoria (sin `localStorage`/`sessionStorage`), cargando el perfil y redirigiendo a `/inicio` (o la ruta interna segura `next`). Cuando `google_enabled` sea `false` o la consulta de proveedores falle, la interfaz SHALL omitir el botón de Google degradándose limpiamente al formulario tradicional sin bloquear el acceso. En la pestaña Seguridad de `/cuenta`, cuando `profile.has_password === false`, el cliente SHALL informar que el acceso se gestiona con Google (con enlace para definir contraseña opcional vía `/recuperar-contrasena`) y SHALL permitir eliminar la cuenta confirmando exactamente `ELIMINAR` sin exigir una contraseña local inexistente.

#### Scenario: Acceso con Google habilitado desde /login y /registro
- **WHEN** `GET /api/v1/auth/providers` devuelve `google_enabled: true` y el usuario completa el flujo de Google Identity Services
- **THEN** el cliente envía el `credential` a `POST /api/v1/auth/google`, mantiene el `access_token` solo en memoria, carga el perfil y navega a `/inicio`

#### Scenario: Degradación limpia cuando Google no está habilitado
- **WHEN** `GET /api/v1/auth/providers` devuelve `google_enabled: false` o falla temporalmente
- **THEN** `/login` y `/registro` no renderizan el botón de Google ni cargan scripts externos y el flujo tradicional con correo y contraseña funciona normalmente

#### Scenario: Pestaña Seguridad adaptada para cuenta creada solo con Google
- **WHEN** un usuario autenticado con `auth_provider = "GOOGLE"` y `has_password = false` abre `/cuenta?tab=security`
- **THEN** la vista muestra el aviso de acceso vinculado a Google en lugar del formulario de cambio de contraseña actual, y el diálogo de «Eliminar mi cuenta» habilita la confirmación al escribir `ELIMINAR` sin pedir contraseña actual
