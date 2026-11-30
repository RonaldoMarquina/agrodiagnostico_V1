# Generalización del modelo a campo

## Purpose

Medir si un modelo entrenado con datos de campo autorizados generaliza a una fuente independiente y rechaza imágenes fuera de sus dos diagnósticos publicables.

## ADDED Requirements

### Requirement: Protocolo previo al desarrollo

El ciclo SHALL requerir aprobación del responsable sobre G0 y el cierre verificable de G1 antes de entrenar un candidato elegible para G2. G0 SHALL fijar mínimos por estrato y grupo, reglas de selección, unidades de medición y límites de VAL y EXTERNAL. Antes de someter G0 a aprobación, el expediente SHALL presentar el inventario admisible por estrato, los grupos verificables y la fuente externa nueva. El expediente SHALL conservar las configuraciones y resultados de cada candidato.

#### Scenario: Faltan condiciones para entrenar
- **WHEN** el protocolo sigue propuesto o los manifiestos carecen de evidencia suficiente
- **THEN** permanece bloqueado el entrenamiento para G2

#### Scenario: Fuente o grupos sin confirmar para la aprobación de G0
- **WHEN** falta un inventario admisible, evidencia de los grupos o una fuente EXTERNAL confirmada
- **THEN** el protocolo permanece propuesto y el expediente registra los faltantes

### Requirement: Entrenamiento y pruebas controladas de campo

Con autorización del responsable, el ciclo SHALL permitir entrenamiento experimental con imágenes licenciadas de TRAIN y elección exclusiva con VAL, mediante manifiestos fijados y separados por grupos de evidencia o bloques conservadores. El informe SHALL indicar la unidad de agrupación y los límites de generalización. El artefacto experimental SHALL quedar aislado del worker y de la política de publicación real. Su prueba controlada SHALL mantener la salida visible `NO_CONCLUYENTE` y sus resultados técnicos privados.

#### Scenario: Carga independiente del artefacto experimental
- **WHEN** el candidato experimental supera las verificaciones privadas de integridad, carga e inferencia
- **THEN** puede ejecutarse en una prueba local controlada con diagnósticos reales deshabilitados

#### Scenario: Evaluación exploratoria posterior al congelamiento
- **WHEN** se admite un lote externo nuevo con licencia, cobertura limitada y grupos desconocidos
- **THEN** se puede evaluar una vez con el candidato experimental congelado, etiquetando el informe como exploratorio sin acreditar G2

### Requirement: Selección y política de publicación

El ciclo SHALL ajustar pesos solo con TRAIN y utilizar exclusivamente VAL para elegir arquitectura, estrategia, época, calibración y umbral. El mapa SHALL permitir publicar únicamente `POTATO_EARLY_BLIGHT` y `POTATO_LATE_BLIGHT` cuando alcancen el umbral congelado. Una predicción técnica `POTATO_HEALTHY` u `OTHER_CROP` SHALL producir `NO_CONCLUYENTE` con cualquier confianza.

#### Scenario: Una clase de rechazo tiene la confianza más alta
- **WHEN** el argmax técnico corresponde a papa sana u otro cultivo
- **THEN** la decisión publicada es `NO_CONCLUYENTE` incluso si la confianza supera el umbral

#### Scenario: Candidato con fallos en VAL
- **WHEN** ningún candidato cumple todos los límites aprobados de VAL
- **THEN** el ciclo registra los incumplimientos y deja bloqueada la evaluación EXTERNAL para G2

### Requirement: Evaluación externa única con un candidato congelado

El ciclo SHALL exigir equipo de evaluación autorizado, un EXTERNAL sellado y un candidato elegible con pesos, arquitectura, dependencias, preprocesado, calibración, mapa y umbral congelados. SHALL registrar el inicio de la única evaluación por sello antes de producir predicciones y rechazar nuevas ejecuciones con ese lote después del inicio registrado.

#### Scenario: Intento de abrir el conjunto antes del congelamiento
- **WHEN** el comando recibe una huella de bundle diferente o faltan artefactos congelados
- **THEN** rechaza el acceso de evaluación y no ejecuta inferencia

#### Scenario: Ejecución iniciada con un sello ya consumido
- **WHEN** se intenta evaluar un sello que ya tiene una ejecución iniciada, aunque esa ejecución haya fallado
- **THEN** el comando impide repetir el lote y conserva los registros existentes

### Requirement: Informe reproducible y decisión de G2

El informe SHALL identificar el protocolo, bundle, lote y ejecución. SHALL incluir matriz visible, abstenciones, métricas por estrato y macro, calibración, latencia, memoria, numeradores y denominadores. La abstención de un tizón SHALL contar como falso negativo para su recall. G2 SHALL exigir el cumplimiento de todos los límites aprobados y la revisión del responsable. La activación real SHALL requerir además aceptación operativa G3.

El expediente privado SHALL conservar logits, probabilidades, decisión y causa de abstención por foto para los candidatos seleccionados en VAL y las evaluaciones externas completadas. Una fuente usada para revisar errores tras la evaluación SHALL registrarse como desarrollo y quedar fuera de futuras evaluaciones independientes. Los resultados históricos SHALL conservarse.

#### Scenario: Fuente externa reutilizada para análisis de errores
- **WHEN** una fuente previamente evaluada se usa para estudiar los errores del modelo
- **THEN** el registro la marca para desarrollo y la compuerta rechaza su readmisión como EXTERNAL antes de cargar el modelo

#### Scenario: Falla un criterio externo
- **WHEN** una métrica obligatoria falta o incumple un límite externo
- **THEN** el informe conserva el incumplimiento, G2 permanece abierto y la publicación real sigue inactiva
