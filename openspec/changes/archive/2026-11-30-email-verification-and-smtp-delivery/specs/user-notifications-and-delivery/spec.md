# Spec Delta

## MODIFIED Requirements

### Requirement: Resolución interna segura de contacto y entrega de correo desacoplada
Cuando un aviso interno se crea para un propietario con `email_enabled = true`, el sistema SHALL programar y registrar intentos de entrega de correo de forma desacoplada mediante un adaptador configurable (incluyendo SMTP con STARTTLS compatible con Brevo y modos locales `logging`/`memory`), resolviendo el correo del usuario únicamente a través del endpoint interno `GET /internal/users/{id}/contact` de `identity` autenticado con credencial de servicio firmada y audience interna dedicada. `identity` SHALL reportar `active = true` únicamente cuando la cuenta está en estado `ACTIVE` y posee correo verificado (`email_verified_at IS NOT NULL`), de modo que `notification` nunca envíe correos a direcciones no verificadas. Cuando el envío SMTP está habilitado, el mensaje SHALL incluir el estado final del diagnóstico y un enlace directo `{PUBLIC_APP_URL}/diagnosticos/{id}` sin adjuntar fotografías ni secretos. El endpoint interno SHALL permanecer inaccesible desde el proxy público y rechazar tokens de usuario o credenciales no autorizadas (`401`/`403`). Un fallo de red, indisponibilidad de `identity`, cuenta inactiva/no verificada o error del proveedor de correo SHALL registrarse en los intentos de entrega con reintentos acotados y nunca SHALL revertir, bloquear ni modificar el aviso interno ni el diagnóstico.

#### Scenario: Resolución interna autorizada y envío exitoso
- **WHEN** `email_enabled = true` para el propietario de un `DiagnosisFinished` v1 y `identity` responde `200` con usuario activo y correo verificado ante credencial de servicio autorizada
- **THEN** el sistema registra el intento de entrega, invoca el adaptador SMTP sin exponer credenciales en logs incluyendo el enlace `{PUBLIC_APP_URL}/diagnosticos/{id}` y marca el envío como entregado

#### Scenario: Omisión de envío cuando la cuenta no tiene correo verificado
- **WHEN** un propietario tiene `email_enabled = true` pero `identity` reporta `active = false` por tener `email_verified_at = NULL` o cuenta inactiva
- **THEN** `notification` conserva el aviso interno en bandeja sin realizar envío SMTP ni alterar el diagnóstico

#### Scenario: Fallo del proveedor de correo o de contacto interno
- **WHEN** el proveedor de correo falla o `identity` no está disponible temporalmente durante el envío
- **THEN** el aviso interno permanece persistido y consultable, el diagnóstico no sufre modificación alguna y el intento fallido queda registrado para reintento acotado posterior

#### Scenario: Protección del endpoint interno de contacto
- **WHEN** se intenta acceder a `GET /internal/users/{id}/contact` desde el proxy externo, sin autenticación, con Bearer de usuario o con una credencial de servicio con audience o principal incorrectos
- **THEN** el proxy devuelve `404` externamente y `identity` rechaza llamadas internas no autorizadas con `401` o `403` sin filtrar correos ni existencia de cuentas
