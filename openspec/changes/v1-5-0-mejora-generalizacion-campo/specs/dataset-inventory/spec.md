# Delta de inventario de datos

## ADDED Requirements

### Requirement: Admisión de originales de campo en v1.5.0

El expediente v1.5.0 SHALL registrar para cada imagen su fuente y revisión, localizador original, SHA-256, licencia o permiso aplicable, alcance de uso, atribución, etiqueta revisada, evidencia de grupo y decisión motivada. TRAIN y VAL MUST alcanzar los mínimos aprobados de originales de campo para los cuatro estratos técnicos. Las imágenes derivadas SHALL quedar fuera del conteo de originales.

#### Scenario: Archivo de una fuente pública con evidencia incompleta
- **WHEN** un archivo carece de permiso aplicable, revisión de etiqueta o grupo comprobable
- **THEN** queda excluido o pendiente con su motivo y no cuenta para G1

#### Scenario: Etiqueta incierta o fotografía derivada
- **WHEN** una imagen tiene una etiqueta que no puede confirmarse o es una copia aumentada, recortada o reexportada de un original
- **THEN** el inventario registra la causa y la imagen no acredita un original de campo

### Requirement: Separación de fuentes y grupos en v1.5.0

El inventario SHALL mantener íntegros los grupos de captura entre TRAIN, VAL CAL y VAL DEC. Una fuente de desarrollo compartida SHALL acreditar la separación de sus grupos. Si faltan identificadores de planta, el expediente SHALL agrupar capturas relacionadas de forma conservadora a partir de evidencia identificada y reportar esas unidades como bloques inferidos. SHALL detectar coincidencias exactas y visuales entre particiones y bloquear las que queden sin resolver. EXTERNAL MUST proceder de una fuente autorizada nueva ajena al desarrollo. Sikkim, PLDD-UP, sus derivados y los lotes históricos de TEST o EXTERNAL SHALL quedar fuera del ciclo.

#### Scenario: La misma captura llega desde dos fuentes
- **WHEN** el cotejo de origen, hash o revisión visual vincula imágenes de distintas fuentes a la misma captura o grupo
- **THEN** el inventario trata el vínculo como una sola unidad e impide su presencia en más de una partición

#### Scenario: Bloque inferido por fecha, localización o parecido
- **WHEN** las imágenes carecen de identificadores de planta y sus vínculos de captura permiten agruparlas de forma conservadora
- **THEN** el expediente registra la evidencia y conserva el bloque en una sola partición sin acreditarlo como plantas independientes

#### Scenario: EXTERNAL con procedencia compartida
- **WHEN** EXTERNAL comparte familia, campaña o grupo con desarrollo o con una evaluación histórica
- **THEN** el validador impide sellar el manifiesto

### Requirement: Preflight y sello del conjunto de campo externo

El custodio SHALL comprobar procedencia, etiquetas, conteos, unidad de captura, integridad y decodificación de todos los archivos externos antes de sellarlos. El sello SHALL fijar el manifiesto, hashes por archivo, estratos, reglas de decodificación y protocolo. Un lote con cobertura insuficiente para G2 SHALL figurar como candidato exploratorio y SHALL NOT acreditar G2. El acceso previo al congelamiento SHALL limitarse a la custodia e inventario sin inferencia y quedar aislado de entrenamiento y selección.

#### Scenario: Archivo externo incompatible o alterado
- **WHEN** falla la decodificación durante el preflight o un hash difiere del sello
- **THEN** el lote queda bloqueado y se registra el motivo antes de ejecutar predicciones
