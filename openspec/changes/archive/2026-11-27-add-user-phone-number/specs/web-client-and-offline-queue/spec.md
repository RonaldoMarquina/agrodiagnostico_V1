# Spec Delta

## ADDED Requirements

### Requirement: Captura, validación y visualización de teléfono opcional en el cliente web
El cliente web SHALL permitir introducir un número de teléfono opcional en formato internacional E.164 (con prefijo de país editable, por defecto `+51`) durante el registro (`/registro`) y editarlo o eliminarlo desde la pestaña de datos personales en Mi cuenta (`/cuenta`). La interfaz SHALL validar el formato E.164 antes de contactar al servidor cuando el campo no esté vacío, SHALL omitir o enviar `null` cuando el usuario lo deje en blanco y SHALL mostrar con claridad que el número permanece sin verificar y que los avisos o códigos por WhatsApp se habilitarán en etapas futuras. En `/admin/usuarios`, la tabla administrativa SHALL mostrar el teléfono registrado (o `—` si no existe) en modo estrictamente de solo lectura para soporte.

#### Scenario: Registro opcional con o sin teléfono E.164 válido
- **WHEN** un visitante completa `/registro` dejando el teléfono vacío o ingresando un número E.164 válido (ej. `+51987654321`)
- **THEN** el cliente valida el formato con Zod (rechazando formatos inválidos antes de red), envía `POST /api/v1/auth/register` sin `phone_number` o con el valor E.164 normalizado y traduce cualquier `409 ACCOUNT_UNAVAILABLE` mediante el mensaje neutro del catálogo único

#### Scenario: Edición o eliminación de teléfono en Mi cuenta y lectura en Administración
- **WHEN** un usuario autenticado abre `/cuenta` para añadir, modificar o borrar su teléfono, o un administrador consulta `/admin/usuarios`
- **THEN** `/cuenta` muestra el número actual y su estado «Sin verificar», persiste el cambio mediante `PATCH /api/v1/profile` y `/admin/usuarios` visualiza el teléfono registrado en solo lectura sin controles de edición administrativa
