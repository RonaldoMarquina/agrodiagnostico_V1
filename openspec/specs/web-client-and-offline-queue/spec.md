# web-client-and-offline-queue Specification

## Purpose

Proveer la aplicación web SPA de AgroDiagnóstico V1.2 para agricultores y administradores sobre los contratos HTTP existentes, cubriendo autenticación segura en memoria, carga fotográfica validada con cola local consentida e idempotente, seguimiento de diagnósticos, notificaciones, perfil, panel administrativo diferido, honestidad del cierre ML y accesibilidad WCAG AA en móvil y escritorio.

## Requirements

### Requirement: Autenticación en memoria, auto-refresh único y guardas de rol
El cliente web SHALL mantener `access_token` y `csrf_token` exclusivamente en memoria del proceso del navegador y SHALL NOT almacenar tokens, contraseñas ni secretos en `localStorage`, `sessionStorage` ni IndexedDB. Ante una respuesta HTTP `401` por expiración del token de acceso, el cliente SHALL ejecutar un único intento coordinado de renovación mediante `POST /api/v1/auth/refresh` enviando credenciales de cookie `httpOnly` y cabecera `X-CSRF-Token`, reintentando la solicitud original si la renovación tiene éxito o cerrando la sesión local y redirigiendo a `/login` preservando la ruta solicitada si falla. Las rutas privadas SHALL exigir sesión autenticada y las rutas `/admin/*` SHALL exigir además rol `ADMIN`, bloqueando el acceso de usuarios `USER` sin mostrar vistas ni acciones administrativas.

#### Scenario: Renovación silenciosa única ante token de acceso expirado
- **WHEN** un usuario autenticado dispara una o varias peticiones concurrentes y el backend responde `401 TOKEN_EXPIRED`
- **THEN** el cliente ejecuta una sola llamada a `POST /api/v1/auth/refresh` con `X-CSRF-Token`, actualiza los tokens en memoria y reintenta las solicitudes fallidas sin perder el contexto de la pantalla

#### Scenario: Cierre de sesión y aislamiento de almacenamiento del navegador
- **WHEN** un usuario inicia sesión y posteriormente ejecuta «Cerrar sesión» (o la renovación falla por sesión revocada o expirada)
- **THEN** ni `localStorage` ni `sessionStorage` contienen credenciales en ningún momento, la sesión en memoria se limpia por completo, se invoca `POST /api/v1/auth/logout` cuando corresponde y el usuario es redirigido a `/login`

#### Scenario: Guarda RBAC entre usuario estándar y administrador
- **WHEN** un usuario autenticado con rol `USER` navega manualmente a `/admin` o `/admin/usuarios`, o un visitante anónimo navega a `/inicio`
- **THEN** el visitante anónimo es redirigido a `/login` preservando la ruta destino y el usuario con rol `USER` es redirigido fuera del área administrativa sin renderizar vistas ni controles administrativos

### Requirement: Catálogo único de errores, trazabilidad y cuatro estados por pantalla
Todas las pantallas de la aplicación SHALL implementar explícitamente los cuatro estados observables (carga, contenido, vacío y error) y SHALL traducir todo error HTTP o de conectividad a través de un catálogo centralizado de mensajes claros en español, sin exponer trazas técnicas, stack traces, códigos internos crudos ni secretos. Cuando el backend entregue `correlation_id`, el aviso de error SHALL ofrecerlo como código de soporte copiable. El cliente SHALL propagar `X-Correlation-ID` en las solicitudes salientes y SHALL NOT renderizar HTML no confiable procedente de entradas de usuario o respuestas del servidor.

#### Scenario: Error del servidor con trazabilidad para soporte
- **WHEN** una petición falla con `429`, `500` o `503` devolviendo el envelope de error estándar con `correlation_id`
- **THEN** la pantalla muestra el mensaje en español correspondiente del catálogo único junto con la acción sugerida y el código de soporte `correlation_id`, sin mostrar trazas técnicas ni dejar la vista bloqueada

#### Scenario: Estado vacío y estado de carga explícitos
- **WHEN** un usuario consulta un historial o bandeja de notificaciones mientras la petición está en curso o cuando el servidor devuelve una lista vacía
- **THEN** la interfaz muestra primero un indicador de carga accesible y luego un estado vacío orientativo con llamada a la acción pertinente en lugar de una pantalla en blanco

### Requirement: Flujo del agricultor, estados oficiales del diagnóstico y acciones completas
La aplicación SHALL proveer las vistas públicas y del agricultor necesarias para el ciclo completo: página pública (`/`), registro (`/registro`), inicio de sesión (`/login`), recuperación (`/recuperar-contrasena`) y restablecimiento (`/restablecer-contrasena`) de contraseña, inicio (`/inicio`), nuevo diagnóstico (`/diagnosticos/nuevo`), detalle de diagnóstico (`/diagnosticos/:id`), historial (`/historial`) y ayuda (`/ayuda`). El detalle SHALL consultar periódicamente el estado mientras el diagnóstico esté en `PENDIENTE` o `PROCESANDO`, detener el sondeo al alcanzar un estado terminal y renderizar de forma diferenciada las seis variantes oficiales (`PENDIENTE`, `PROCESANDO`, `COMPLETADO`, `NO_CONCLUYENTE`, `FALLIDO`, `CANCELADO`), permitiendo cancelar en `PENDIENTE`, eliminar lógicamente desde estados permitidos, enviar retroalimentación «¿Te sirvió?» con nota opcional y cargar la fotografía autenticada sin exponer tokens en la URL. El historial SHALL paginar mediante cursor keyset y admitir filtros por cultivo y estado.

#### Scenario: Transición observada de diagnóstico en curso a estado terminal
- **WHEN** un agricultor crea un diagnóstico y permanece en `/diagnosticos/:id` mientras el estado pasa de `PENDIENTE` a `PROCESANDO` y finalmente a `NO_CONCLUYENTE` o `COMPLETADO`
- **THEN** la vista actualiza el progreso automáticamente, detiene el sondeo al recibir el estado terminal, presenta el resultado o la razón de `NO_CONCLUYENTE` (`LOW_CONFIDENCE`, `UNSUPPORTED_CROP`, `BAD_IMAGE`) con aviso de apoyo no sustituto de un profesional agronómico y muestra la recomendación versionada del catálogo cuando corresponda

#### Scenario: Cancelación en pendiente y envío de retroalimentación
- **WHEN** el agricultor pulsa «Cancelar diagnóstico» en un registro en estado `PENDIENTE` o envía retroalimentación útil/no útil con comentario en un diagnóstico terminal
- **THEN** el cliente solicita confirmación en la cancelación, ejecuta la operación contratada correspondiente y refleja el nuevo estado o la confirmación guardada sin recargar toda la aplicación

#### Scenario: Navegación del historial con filtros y cursor
- **WHEN** el agricultor filtra `/historial` por cultivo o estado y solicita la siguiente página
- **THEN** el cliente solicita `GET /api/v1/diagnoses` usando los filtros activos y el `next_cursor` vigente, sin mezclar resultados de filtros previos

### Requirement: Carga fotográfica validada, idempotencia y cola local consentida
La vista `/diagnosticos/nuevo` SHALL validar antes del envío que el archivo seleccionado sea JPEG, PNG o WebP y no supere 10 MiB, informando de forma clara si el formato (incluyendo HEIC/HEIF aún no habilitado en servidor) o el tamaño no son compatibles. El cliente SHALL optimizar la fotografía antes de enviarla cuando exceda las dimensiones de referencia sin perder legibilidad, generar una clave `Idempotency-Key` UUID única por intención de envío y reutilizarla en reintentos de esa misma intención. Ante falta de conexión o fallo de red, el cliente SHALL ofrecer explícitamente al usuario guardar la solicitud pendiente en una cola local en IndexedDB (almacenando solo la imagen optimizada, el cultivo, las notas, la clave idempotente, el propietario y la marca temporal, sin credenciales), mostrar el estado pendiente, permitir reintentar o descartar manualmente y purgar automáticamente los elementos al enviarse con éxito, al expirar a las 24 horas o al cerrar sesión.

#### Scenario: Archivo inválido rechazado antes de subir
- **WHEN** el agricultor selecciona un archivo que no es JPEG/PNG/WebP o supera los 10 MiB
- **THEN** la interfaz rechaza el archivo antes de contactar al servidor y muestra el mensaje correspondiente del catálogo de errores con orientación sobre formatos admitidos

#### Scenario: Guardado local consentido sin conexión y reenvío idempotente
- **WHEN** el envío de `POST /api/v1/diagnoses` falla por ausencia de conectividad y el agricultor acepta guardar la solicitud pendiente localmente
- **THEN** el registro se guarda en IndexedDB sin tokens ni contraseñas, reaparece como pendiente al volver la conexión, se reenvía con la misma `Idempotency-Key` al reintentar y se elimina de IndexedDB al confirmarse el envío o al cerrar sesión

#### Scenario: Expiración automática de elementos pendientes a las 24 horas
- **WHEN** el usuario abre la aplicación y existen elementos en IndexedDB con antigüedad superior a 24 horas
- **THEN** el cliente elimina los elementos vencidos y comunica al usuario que deberá volver a seleccionar la fotografía si aún desea analizarla

### Requirement: Notificaciones internas, perfil y preferencias del usuario
La aplicación SHALL mostrar en la barra de navegación autenticada el contador de notificaciones no leídas (`GET /api/v1/notifications/unread-count`), proveer `/notificaciones` con listado, enlace al diagnóstico relacionado, marcado individual (`PATCH /api/v1/notifications/{id}/read`) y marcado masivo (`PATCH /api/v1/notifications/read-all`), y proveer `/cuenta` con pestañas diferenciadas para datos del perfil, cambio de contraseña y preferencias de notificación por correo. Una indisponibilidad temporal del servicio de notificaciones SHALL degradarse en la campana o vista correspondiente sin impedir el acceso a diagnósticos ni al historial.

#### Scenario: Marcar notificaciones leídas y actualizar contador
- **WHEN** un usuario autenticado abre `/notificaciones` y pulsa «Marcar todas como leídas»
- **THEN** el cliente invoca `PATCH /api/v1/notifications/read-all`, actualiza visualmente los elementos como leídos y deja el contador de la campana en `0`

#### Scenario: Actualización de perfil, contraseña y preferencias
- **WHEN** un usuario edita su nombre visible, actualiza su contraseña o modifica las preferencias de correo desde `/cuenta`
- **THEN** el cliente valida los formularios antes de enviar, ejecuta los endpoints contratados de Identity o Notification y presenta confirmación clara o error de validación por campo

### Requirement: Panel administrativo diferido, supervisión con fotografía auditada y gestión de catálogo
El código del panel administrativo (`/admin/*`) SHALL cargarse de forma diferida para no penalizar el paquete inicial del agricultor. Para usuarios con rol `ADMIN`, la aplicación SHALL implementar `/admin` (KPIs y tendencia diaria desde `GET /api/v1/admin/metrics/summary`), `/admin/usuarios` (estadísticas, listado paginado, activación y bloqueo con motivo opcional evitando auto-bloqueo y manejando `409 SELF_BLOCK_NOT_ALLOWED`), `/admin/diagnosticos` (listado de solo metadatos por defecto y apertura explícita de fotografía mediante `GET /api/v1/admin/diagnoses/{id}/image` con aviso previo de registro en auditoría `D-19`), `/admin/catalogo` (CRUD de cultivos y problemas) y `/admin/recomendaciones` (CRUD de recomendaciones versionadas exigiendo fuentes bibliográficas válidas).

#### Scenario: Apertura explícita y auditada de fotografía en supervisión administrativa
- **WHEN** un administrador abre `/admin/diagnosticos` y revisa el listado
- **THEN** el cliente solicita únicamente metadatos (`GET /api/v1/admin/diagnoses`) sin descargar fotografías automáticamente, y solo al pulsar explícitamente «Ver fotografía (acción auditada)» solicita `GET /api/v1/admin/diagnoses/{id}/image` mostrando la imagen en un visor con aviso de auditoría y revocando el objeto temporal al cerrarlo

#### Scenario: Protección ante auto-bloqueo administrativo
- **WHEN** un administrador visualiza su propia cuenta en `/admin/usuarios` o intenta bloquearla
- **THEN** la interfaz impide el auto-bloqueo en el control correspondiente y, si el servidor responde `409 SELF_BLOCK_NOT_ALLOWED`, muestra el mensaje explicativo del catálogo único sin alterar la sesión

### Requirement: Auditoría unificada, honestidad del modelo IA y monitoreo operativo
El panel administrativo SHALL incluir `/admin/auditoria` con pestañas independientes para auditoría de identidad (`GET /api/v1/admin/audit/identity`) y auditoría de diagnósticos (`GET /api/v1/admin/audit/diagnosis`) con filtros y paginación por cursor, `/admin/modelos` en modo estrictamente de solo lectura (`GET /api/v1/admin/models`) y `/admin/monitoreo` (`GET /api/v1/admin/system/status`). Cuando `real_inference_authorized` sea `false` o `active_model` sea `null`, `/admin/modelos` SHALL informar explícitamente que la inferencia real no está autorizada (`INACTIVE_GATE_BLOCKED`) y SHALL NOT mostrar botones de activación ni atribuir métricas de producción no medidas. `/admin/monitoreo` SHALL mostrar el estado global, el estado individual de cada servicio, los servicios degradados y la marca temporal de verificación.

#### Scenario: Vista de modelos IA respetando el cierre ML vigente
- **WHEN** un administrador abre `/admin/modelos` mientras `REAL_INFERENCE_AUTHORIZED=false`
- **THEN** la vista muestra el aviso explícito de compuerta bloqueada (`INACTIVE_GATE_BLOCKED`), indica ausencia de modelo productivo activo (`active_model: null`) y no renderiza controles para activar ni promover modelos

#### Scenario: Consulta de auditoría por origen y estado operativo de servicios
- **WHEN** un administrador cambia entre las pestañas Identity y Diagnosis en `/admin/auditoria` o consulta `/admin/monitoreo`
- **THEN** cada pestaña consulta exclusivamente su endpoint auditado con cursores independientes y `/admin/monitoreo` refleja `overall_status`, `degraded_services` y cada servicio reportado por `system/status`

### Requirement: Diseño móvil-primero, accesibilidad WCAG AA y cumplimiento de tokens visuales
La aplicación SHALL adaptarse de forma fluida a pantallas móviles (`390 px`, con barra de navegación inferior en el área del agricultor y sin desbordamiento horizontal) y escritorio (`1280 px`, con navegación lateral), respetando la paleta de colores, contraste mínimo WCAG AA, tipografía base legible (`16 px`) y objetivos táctiles mínimos de `44 px` en controles interactivos definidos en el diseño V1.2. Todos los formularios, diálogos y estados dinámicos SHALL ser navegables por teclado, mantener foco visible, asociar etiquetas accesibles a cada campo y anunciar errores y cambios de estado mediante regiones `aria-live`.

#### Scenario: Navegación móvil y escritorio sin desbordamiento horizontal
- **WHEN** la aplicación se renderiza en anchos de `390 px` y `1280 px` en vistas públicas, del agricultor y administrativas
- **THEN** el contenido mantiene jerarquía legible, botones táctiles accesibles (`>= 44 px`), contraste WCAG AA y ausencia de desbordamiento horizontal no deseado en el documento principal

#### Scenario: Accesibilidad por teclado en formularios y diálogos
- **WHEN** un usuario navega mediante teclado (`Tab`, `Enter`, `Escape`) en el formulario de acceso, carga fotográfica o diálogo de confirmación
- **THEN** cada campo cuenta con etiqueta explícita, el foco visible permanece trazable, los errores se anuncian en una región `aria-live` y los diálogos pueden cerrarse con `Escape` restaurando el foco

### Requirement: Captura, validación y visualización de teléfono opcional en el cliente web
El cliente web SHALL permitir introducir un número de teléfono opcional en formato internacional E.164 (con prefijo de país editable, por defecto `+51`) durante el registro (`/registro`) y editarlo o eliminarlo desde la pestaña de datos personales en Mi cuenta (`/cuenta`). La interfaz SHALL validar el formato E.164 antes de contactar al servidor cuando el campo no esté vacío, SHALL omitir o enviar `null` cuando el usuario lo deje en blanco y SHALL mostrar con claridad que el número permanece sin verificar y que los avisos o códigos por WhatsApp se habilitarán en etapas futuras. En `/admin/usuarios`, la tabla administrativa SHALL mostrar el teléfono registrado (o `—` si no existe) en modo estrictamente de solo lectura para soporte.

#### Scenario: Registro opcional con o sin teléfono E.164 válido
- **WHEN** un visitante completa `/registro` dejando el teléfono vacío o ingresando un número E.164 válido (ej. `+51987654321`)
- **THEN** el cliente valida el formato con Zod (rechazando formatos inválidos antes de red), envía `POST /api/v1/auth/register` sin `phone_number` o con el valor E.164 normalizado y traduce cualquier `409 ACCOUNT_UNAVAILABLE` mediante el mensaje neutro del catálogo único

#### Scenario: Edición o eliminación de teléfono en Mi cuenta y lectura en Administración
- **WHEN** un usuario autenticado abre `/cuenta` para añadir, modificar o borrar su teléfono, o un administrador consulta `/admin/usuarios`
- **THEN** `/cuenta` muestra el número actual y su estado «Sin verificar», persiste el cambio mediante `PATCH /api/v1/profile` y `/admin/usuarios` visualiza el teléfono registrado en solo lectura sin controles de edición administrativa

### Requirement: Controles de seguridad de cuenta, cierre global de sesiones y eliminación voluntaria en el cliente web
En la pestaña Seguridad de `/cuenta`, el cliente web SHALL: (1) al completarse exitosamente `PUT /api/v1/profile/password`, limpiar inmediatamente la sesión en memoria y la cola local offline del usuario y redirigir a `/login` con un aviso claro indicando volver a iniciar sesión; (2) ofrecer la acción «Cerrar sesión en todos los dispositivos» con diálogo de confirmación que invoque `POST /api/v1/auth/logout-all`, limpie la sesión y cola local y redirigija a `/login` con confirmación; y (3) ofrecer una sección «Zona de peligro» con «Eliminar mi cuenta» protegida por un diálogo accesible que exija la contraseña actual y escribir exactamente `ELIMINAR`, invoque `POST /api/v1/profile/delete`, traduzca errores como `401 INVALID_CREDENTIALS` o `409 LAST_ADMIN_CANNOT_DELETE` mediante el catálogo único y, ante éxito (`204`), limpie la sesión en memoria y la cola local offline redirigiendo a `/login` con aviso informativo.

#### Scenario: Cambio de contraseña cierra sesión local y redirige a /login
- **WHEN** un usuario autenticado actualiza correctamente su contraseña desde la pestaña Seguridad en `/cuenta`
- **THEN** el cliente limpia la sesión en memoria y los envíos locales pendientes del usuario y navega a `/login` mostrando un aviso de éxito solicitando iniciar sesión nuevamente

#### Scenario: Cierre de sesión en todos los dispositivos desde /cuenta
- **WHEN** un usuario autenticado confirma «Cerrar sesión en todos los dispositivos» en `/cuenta`
- **THEN** el cliente invoca `POST /api/v1/auth/logout-all`, limpia la sesión y la cola local offline y redirige a `/login` mostrando la confirmación correspondiente

#### Scenario: Eliminación voluntaria de cuenta con doble confirmación y manejo de último administrador
- **WHEN** un usuario abre «Eliminar mi cuenta», ingresa su contraseña actual y escribe `ELIMINAR`
- **THEN** el botón de confirmación solo se habilita al cumplirse ambas condiciones, invoca `POST /api/v1/profile/delete`, limpia sesión/cola local y redirige a `/login` ante 204, o muestra el mensaje del catálogo único ante contraseña incorrecta (401) o último administrador activo (409)

### Requirement: Verificación obligatoria de correo y reenvío de enlace en el cliente web
El cliente web SHALL proveer la ruta pública `/verificar-correo` para completar la verificación de correo electrónico. Cuando el visitante abre `/verificar-correo?token=<token>`, la pantalla SHALL invocar automáticamente `POST /api/v1/auth/verify-email` con dicho token y mostrar explícitamente los estados de carga, éxito (con acción directa para ir a `/login`) o error (traduciendo `400 INVALID_TOKEN` mediante el catálogo único y ofreciendo solicitar un nuevo enlace). Cuando no exista `token` en la URL, la vista SHALL permitir pegarlo manualmente o solicitar un reenvío mediante correo electrónico (`POST /api/v1/auth/resend-verification`). Tras completar un registro exitoso en `/registro`, el cliente SHALL informar claramente que se envió un enlace de verificación al correo registrado y SHALL ofrecer una acción accesible para reenviarlo sin exponer tokens ni iniciar sesión automáticamente. En `/login`, cuando el servidor responda `403 EMAIL_NOT_VERIFIED`, el cliente SHALL mostrar el aviso claro del catálogo único junto con un botón directo «Reenviar correo de verificación» que invoque `POST /api/v1/auth/resend-verification` usando el correo ingresado.

#### Scenario: Verificación automática al abrir el enlace del correo
- **WHEN** un usuario recién registrado abre `/verificar-correo?token=tok-valido` desde su correo
- **THEN** el cliente invoca `POST /api/v1/auth/verify-email`, muestra confirmación clara de cuenta verificada y presenta un enlace para iniciar sesión en `/login`

#### Scenario: Token expirado o inválido en /verificar-correo con opción de reenvío
- **WHEN** un visitante abre `/verificar-correo?token=tok-expirado` y el backend responde `400 INVALID_TOKEN`
- **THEN** la pantalla muestra el mensaje en español del catálogo único y un formulario accesible para solicitar un nuevo enlace mediante `POST /api/v1/auth/resend-verification`

#### Scenario: Flujo post-registro y manejo de EMAIL_NOT_VERIFIED en /login
- **WHEN** un usuario se registra en `/registro` o intenta iniciar sesión en `/login` antes de verificar su correo y recibe `403 EMAIL_NOT_VERIFIED`
- **THEN** la interfaz explica que debe confirmar su correo electrónico antes de entrar y permite reenviar el enlace mediante `POST /api/v1/auth/resend-verification` mostrando confirmación genérica al completarse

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
