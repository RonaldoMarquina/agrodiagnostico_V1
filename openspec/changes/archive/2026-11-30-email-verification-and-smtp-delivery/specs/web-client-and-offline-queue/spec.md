# Spec Delta

## ADDED Requirements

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
