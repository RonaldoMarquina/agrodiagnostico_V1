## ADDED Requirements

### Requirement: Entrega versionada del frontend
El workflow SHALL entregar el frontend compilado con una suma SHA-256 tras validar main.

#### Scenario: Push aprobado
- **WHEN** un push a main supera la CI
- **THEN** se publica un artefacto del cliente identificado por el commit durante 14 días

#### Scenario: Revisión o fallo
- **WHEN** el evento es un pull request o falla una comprobación
- **THEN** no se entrega el paquete
