# Propuesta

## Why

La evaluación EXTERNAL v1.4.3 registró F1 macro de 0,2937, recall de 10/50 para tizón tardío y publicaciones erróneas de 44/50 hojas de papa sana y 126/200 imágenes de otros cultivos. El resultado limita el uso del modelo en fotografías de campo. El ciclo v1.5.0 incorpora datos de campo autorizados al desarrollo y reserva una fuente nueva para medir generalización y rechazo. [Cierre v1.4.3](../../../docs/evidence/INCREMENTO-4-CIERRE-V1.4.3.md)

## What Changes

- Incorporar originales de campo en TRAIN y VAL para cuatro clases técnicas, con trazabilidad por archivo y separación por bloques de captura. Tanzania y Pl@ntNet pueden aportar a ambas particiones mediante bloques disjuntos y documentados. PlantVillage podrá aportar originales controlados al TRAIN si cumplen la política de admisión.
- Comparar aumentos de iluminación y fondo, muestreo balanceado, pérdida ponderada y fine tuning. Seleccionar arquitectura, pesos, calibración y umbral exclusivamente con VAL.
- Medir el candidato congelado en un EXTERNAL nuevo, autorizado y sellado de cualquier región. Fijar en G0 la unidad de evaluación, conteos y criterios antes del entrenamiento. Publicar solo tizón temprano y tardío. Los resultados técnicos `POTATO_HEALTHY` y `OTHER_CROP` producen `NO_CONCLUYENTE`.
- Preservar como evidencia histórica G2 v1.4.3, Sikkim, PLDD-UP EXTERNAL, los bundles rechazados y sus reportes. Excluir esos datos, sus derivados y los TEST históricos del desarrollo y de la acreditación de G2 v1.5.0.

## Capabilities

### New Capabilities

- `field-model-generalization`: selección con VAL, congelamiento, evaluación independiente de generalización a campo y decisión de G2 del nuevo ciclo.

### Modified Capabilities

- `dataset-inventory`: requisitos de procedencia, separación, revisión y sellado para incorporar fotos reales de campo en v1.5.0.

## Impact

El trabajo futuro afecta `ml/`, la evidencia de datos y experimentos y el control de aprobación del modelo. El flujo mantiene la entrada de papa previamente identificada, los contratos públicos vigentes y el modo demostración hasta que un ciclo supere G2 y G3. Esta propuesta deja G0 por aprobar y G1 abierto.
