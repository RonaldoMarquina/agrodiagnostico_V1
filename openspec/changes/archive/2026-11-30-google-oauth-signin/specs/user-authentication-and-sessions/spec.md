# Spec Delta

## ADDED Requirements

### Requirement: Descubrimiento de proveedores de autenticación y acceso federado con Google (OIDC)
El sistema SHALL exponer el endpoint público `GET /api/v1/auth/providers` devolviendo `{"google_enabled": <boolean>, "google_client_id": <string | null>}` con `X-Correlation-ID` y `Cache-Control: private, no-store`, permitiendo al cliente descubrir en tiempo de ejecución si el inicio de sesión con Google está habilitado sin acoplar la configuración al empaquetado estático. Asimismo, el sistema SHALL exponer `POST /api/v1/auth/google` exigiendo encabezado `Origin` permitido y un objeto JSON cerrado con `credential` (ID Token emitido por Google Identity Services). Si `GOOGLE_CLIENT_ID` no está configurado, `POST /api/v1/auth/google` SHALL responder `503 GOOGLE_AUTH_UNAVAILABLE`. Cuando está habilitado, el sistema SHALL verificar criptográficamente el ID Token (`RS256` contra claves públicas de Google, `aud == GOOGLE_CLIENT_ID`, `iss` oficial de Google, vigencia `exp`, `sub` no vacío y `email_verified == true`), rechazando cualquier token inválido, expirado, de audiencia distinta o con correo no verificado con `401 INVALID_GOOGLE_TOKEN`. Para un token válido, el sistema SHALL resolver la cuenta priorizando `google_sub` y luego `email`:
- Si la cuenta encontrada está en estado `BLOCKED` o `DELETED`, SHALL registrar `GOOGLE_LOGIN_FAILED` en `audit_logs` y responder `401 INVALID_CREDENTIALS` sin emitir tokens ni reactivar la cuenta.
- Si existe una cuenta `ACTIVE` con rol `ADMIN` no vinculada previamente por `google_sub`, el sistema SHALL rechazar la vinculación implícita con `403 ADMIN_LOCAL_LOGIN_REQUIRED`.
- Si existe una cuenta `ACTIVE` con rol `USER` y el mismo correo sin `google_sub` en conflicto, el sistema SHALL vincular `google_sub`, confirmar `email_verified_at` si estaba `NULL`, actualizar `auth_provider` a `BOTH` cuando posee contraseña local y registrar `GOOGLE_ACCOUNT_LINKED`.
- Si no existe ninguna cuenta con ese `google_sub` ni correo, el sistema SHALL crear un usuario `ACTIVE` con rol `USER`, `email_verified_at = NOW()`, `google_sub`, `auth_provider = "GOOGLE"`, sin contraseña local utilizable, y registrar `USER_REGISTERED_GOOGLE`.
En todo acceso federado exitoso, el sistema SHALL auditar `GOOGLE_LOGIN_SUCCESS` y emitir la misma sesión estándar (`access_token` JWT Ed25519, `csrf_token` y cookies `__Secure-agro_refresh` y `csrf_token`).

#### Scenario: Descubrimiento de proveedores habilitado y deshabilitado
- **WHEN** un cliente consulta `GET /api/v1/auth/providers` con `GOOGLE_CLIENT_ID` configurado o vacío
- **THEN** responde `200` con `google_enabled: true` y el `google_client_id` configurado en el primer caso, o `google_enabled: false` y `google_client_id: null` en el segundo

#### Scenario: Registro automático e inicio de sesión exitoso con cuenta Google nueva
- **WHEN** un visitante envía un ID Token de Google válido con `email_verified: true` y `Origin` permitido a `POST /api/v1/auth/google` para un correo no registrado
- **THEN** el sistema crea al usuario con rol `USER`, `email_verified_at` establecido, `auth_provider = "GOOGLE"` y `google_sub`, registra `USER_REGISTERED_GOOGLE` y `GOOGLE_LOGIN_SUCCESS` en `audit_logs` y responde `200` con `access_token`, `csrf_token` y cookie `__Secure-agro_refresh`

#### Scenario: Vinculación segura de cuenta USER existente por correo verificado
- **WHEN** un usuario `USER` activo previamente registrado con correo y contraseña inicia sesión con Google usando el mismo correo verificado
- **THEN** el sistema vincula `google_sub`, actualiza `auth_provider = "BOTH"`, confirma `email_verified_at`, registra `GOOGLE_ACCOUNT_LINKED` y emite una sesión válida `200`

#### Scenario: Protección de cuentas ADMIN, bloqueadas, eliminadas y tokens inválidos
- **WHEN** se envía a `POST /api/v1/auth/google` un token inválido/expirado/sin `email_verified`, o un token válido cuyo correo corresponde a una cuenta `BLOCKED`, `DELETED` o `ADMIN` no vinculada
- **THEN** el sistema rechaza el acceso (`401 INVALID_GOOGLE_TOKEN`, `401 INVALID_CREDENTIALS` o `403 ADMIN_LOCAL_LOGIN_REQUIRED` según el caso) sin emitir tokens ni cookies de sesión
