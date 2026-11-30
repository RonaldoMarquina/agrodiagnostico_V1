# Diseño

## Context

La decisión de abrir este ciclo se basa en el [cierre histórico v1.4.3](../../../docs/evidence/INCREMENTO-4-CIERRE-V1.4.3.md). Los expedientes de datos y el registro de ejecución seguirán el [inventario de ML](../../../ml/manifests/README.md). La salida técnica conserva las cuatro etiquetas y el [contrato del bundle](../../../contracts/ml/model-bundle.v1.schema.json) conserva dos diagnósticos publicables.

## Goals / Non-Goals

- Medir desempeño y rechazo en fotografías de campo, con bloques de captura disjuntos en TRAIN y VAL y una fuente nueva custodiada para EXTERNAL.
- Comparar el aporte de los datos de campo y las estrategias de entrenamiento con presupuesto y reglas de decisión predefinidos.
- Preservar los ciclos previos como evidencia de sus propias evaluaciones. La detección automática de cultivo, los diagnósticos de papa sana y de otros cultivos y la ampliación a otras enfermedades quedan fuera del alcance.

## Decisions

### 1. Fuentes candidatas y función propuesta

La asignación es provisional hasta verificar procedencia, autorización, originales, etiquetas y grupos. Las cifras publicadas describen las distribuciones y todavía no acreditan mínimos de G1.

| Fuente | Uso candidato | Clases y evidencia disponible | Pendiente para admisión |
| --- | --- | --- | --- |
| Irish Potato Imagery Dataset, Tanzania, Zenodo revisión 8286529 | TRAIN y VAL por bloques | Temprano, tardío y sana. Zenodo declara CC BY 4.0 para el registro exacto cuyos tres ZIP contienen las imágenes. | Ampliar cobertura de capturas, especialmente temprano. Obtener el cruce ODK o documentar los bloques conservadores y su incertidumbre. [Depósito original](https://zenodo.org/records/8286529) · [Metadatos de Zenodo](https://zenodo.org/api/records/8286529) · [Licencia del DOI exacto](https://api.datacite.org/dois/10.5281/zenodo.8286529) |
| Pl@ntNet publicado en GBIF, DOI 10.15468/gtebaa | TRAIN y VAL por bloques | `OTHER_CROP` mediante hojas de cultivos distintos de papa. El editor declara CC BY 4.0 para registros y CC BY-SA con atribución por fotografía. | Ampliar la selección de follaje, revisar el contexto y las condiciones de uso por medio y conservar juntas observaciones vinculadas. [Condiciones del editor](https://gbif.plantnet.org/about) · [Términos del portal de origen](https://identify.plantnet.org/terms_of_use) |
| Potato Leaf Disease Dataset, BARI, Bangladesh, revisión 1 | VAL campo complementario | Tardío y sana. El ZIP con licencia CC BY 4.0 aporta como máximo 20 y 4 SHA-256 distintos marcados `orig_*` en esas clases. | Recuperar capturas sin procesar y grupos verificables. El ZIP actual resulta insuficiente como única fuente para estas clases. [Depósito original](https://doi.org/10.17632/d5b3fzpw3g.1) |
| Colección de desarrollo de campo bajo acuerdo, fuente por confirmar | Complemento TRAIN y VAL | Las cuatro clases. Prioridad a aportar bloques nuevos para temprano y `OTHER_CROP` y a cubrir contextos similares para los cuatro estratos. | Conseguir un lote con permiso, etiquetas revisables y bitácora de grupos. Si aporta a dos particiones, separar bloques completos y documentar su relación. |
| PlantVillage, revisión ya inventariada por el proyecto | TRAIN controlado opcional | Originales autorizados por clase, con `leaf_id` verificable y procedencia histórica de TRAIN. | Verificar licencia y elegibilidad con hashes y grupos. Excluir los grupos y derivados de evaluaciones históricas. El piloto debe alcanzar los mínimos de campo por separado. |
| Digital Green, colección Farmer.Chat, revisión `2b18be861bddeb525c83cf2d7e07eb7f649dfed9` | EXTERNAL exploratorio candidato | Fotos de campo y etiquetas de agrónomos. La tarjeta original declara CC BY 4.0. Hay 11 tempranos, 8 tardíos y 27 sanas sin etiqueta contradictoria en el índice. | Confirmar grupos, revisar fotos bajo custodia y decidir si procede un informe exploratorio. [Colección original](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images) · [Índice fijado](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images/resolve/2b18be861bddeb525c83cf2d7e07eb7f649dfed9/annotations.csv) |
| Colección o campaña institucional nueva de cualquier región | EXTERNAL para G2, fuente por confirmar | Cuatro estratos y captura de campo. INIA EEA Canaán en Ayacucho es una vía posible por sus parcelas de papa y otros cultivos. | Confirmar lote, autorización, grupos y custodia ajena al desarrollo. [Estación Canaán](https://sedes.inia.gob.pe/EEA-CANAAN) |

#### Auditoría del 24 de noviembre de 2026

| Fuente y clase candidata | Inventario observado | SHA-256 de imágenes comprobados | Grupos de captura verificables | Admisibles |
| --- | ---: | ---: | ---: | ---: |
| Tanzania, temprano | 17 772 JPG en índice ZIP | 2 muestras | 0 | 0 |
| Tanzania, tardío | 20 499 JPG en índice ZIP | 2 muestras | 0 | 0 |
| Tanzania, sana | 20 438 JPG en índice ZIP | 2 muestras | 0 | 0 |
| Bangladesh, tardío | 20 `orig_*` y 372 `aug_*` | 20 distintos de 20 `orig_*` | 0 | 0 |
| Bangladesh, sana | 16 `orig_*` y 376 `aug_*` | 4 distintos de 16 `orig_*` | 0 | 0 |
| Pl@ntNet, otros cultivos | 11 medios de 8 observaciones públicas de tomate | 11 distintos | 0 entre observaciones | 0 |
| Fuente EXTERNAL nueva | Lote por confirmar | Sin archivos | 0 | 0 |

- **Tanzania.** Se consultó el registro exacto `8286529` en Zenodo y DataCite. La licencia CC BY 4.0 del depósito declara derechos sobre los tres ZIP que el editor identifica como contenedores de las imágenes. Cada muestra se vincula con el DOI, ZIP, ruta y SHA-256, y con la atribución a Hudson Laizer, Neema Mduma, Dina Machuve, Tumaini Lyimo, Claire Babirye, Jenifa Swai y Adam Siwingwa. Se leyeron los últimos 10 000 000 bytes de cada ZIP y dos JPG por clase mediante HTTP Range 206, sin bajar el lote completo. Los índices contienen nombres secuenciales y metadatos auxiliares, sin cruce de captura. Las seis muestras decodificaron, presentan fecha EXIF y cinco tienen campo GPS. Son indicios para localizar el registro de captura, insuficientes para demostrar grupos o certificar originalidad. Los autores describen limpieza y un cruce de nombres y GPS. Falta recuperar ese cruce y verificar IDs de planta, sesión o parcela, además de revisar las etiquetas seleccionadas. La licencia quedó confirmada y el bloqueo actual es de procedencia por captura. [Registro de archivos y licencia](https://zenodo.org/api/records/8286529) · [Método de los autores](https://pmc.ncbi.nlm.nih.gov/articles/PMC12020891/)
- **Bangladesh.** El ZIP exacto `3696ddd4-6e96-4682-b778-5187d088f624`, atribuido a Ayesha Banu y Kaushik Deb, tiene SHA-256 local `549c7f3343422fa2b77b6fb2c5009a52215aa00626b2646435ba19f4826f8192`, igual al publicado. Se contaron 2 351 imágenes, incluidas 84 con prefijo `orig_` y 2 267 con `aug_`, en seis etiquetas. Para sana y tardío se decodificaron y hashearon los 36 `orig_*`. Doce archivos sanos se excluyeron por SHA-256 repetido. Los 36 archivos son de 224 × 224 y carecen de fecha, cámara y GPS en EXIF. La revisión visual interna detectó vistas muy próximas, también con hashes distintos, y ninguna ruta prueba una agrupación independiente. Los 804 originales que menciona la ficha describen la captura global y no son 804 originales trazados dentro de este ZIP. El máximo provisional previo a grupos y revisión es 4 sanas y 20 tardías. Las carpetas con otras enfermedades de papa quedan fuera de los cuatro estratos. [Ficha y licencia](https://data.mendeley.com/datasets/d5b3fzpw3g/1) · [Índice y SHA-256 del ZIP](https://data.mendeley.com/public-api/datasets/d5b3fzpw3g/files?folder_id=root&version=1)
- **Pl@ntNet.** La consulta al UUID de `Pl@ntNet observations`, taxón GBIF `2930137` (`Solanum lycopersicum`), con imagen y coordenadas, reportó 168 observaciones en ese corte. Se examinaron ocho y se verificó para los 11 medios URL de origen, autor, titular, declaración `cc-by-sa` y SHA-256 de los bytes servidos. Los términos generales de la plataforma informan CC BY-SA 2.0 y la ficha GBIF registra el literal por medio sin versión. Se conserva el literal y debe verificarse su versión aplicable en la ficha de origen antes de admitir un lote. La revisión interna excluyó cuatro vistas dominadas por flores o fruto de una misma observación. Quedan siete vistas con follaje y con contexto agrícola, originalidad y grupo pendientes. `occurrenceID` vincula las vistas de una observación. Las ocho carecen de `eventID` y `organismID` y la independencia entre observaciones sigue sin comprobarse. El taxón de la fuente es evidencia para `OTHER_CROP` y la revisión hecha es visual interna. [Consulta reproducible](https://api.gbif.org/v1/occurrence/search?datasetKey=7a3679ef-5582-4aaa-81f0-8c2545cafc81&taxonKey=2930137&mediaType=StillImage&hasCoordinate=true&limit=8) · [Licencias por medio y atribución](https://docs.plantnet.org/en/reference/data-and-image-licensing/)
- **EXTERNAL.** La búsqueda documental encontró colecciones de papa que no demuestran el cuarto estrato o acceso y permiso para el lote completo. La campaña en Ayacucho sigue siendo candidata, sin acuerdo, archivos, conteos ni sello. Para acreditarla se requiere un listado con autor o titular, permiso, taxón, etiqueta revisada y claves de planta y campaña o parcela-sesión. Su custodia y procedencia deben ser distintas de TRAIN, VAL y de los lotes históricos. [Ejemplo de estudio con solo tres estratos y datos por solicitud](https://www.mdpi.com/2076-3417/15/19/10697)

Los registros iniciales se conservan en `.local/ml-v1.5.0-audit/`, fuera de Git. Contienen tres inventarios y seis muestras de Tanzania, las 36 filas candidatas de Bangladesh y las 11 filas del primer muestreo de Pl@ntNet. Son evidencia de esa fecha. La ampliación siguiente sustenta la propuesta vigente de desarrollo.

#### Inventario ampliado y partición provisional

Muestras descargadas el 25 de noviembre y conciliadas el 28 de noviembre de 2026. La revisión es de calidad visual y consistencia con la etiqueta publicada. En Tanzania se conserva la validación de los patólogos de la fuente. No hubo una nueva evaluación agronómica. Ninguna fila está admitida para entrenamiento.

| Estrato | Archivos revisados | SHA-256 distintos | Candidatas tras exclusiones | Bloques inferidos |
| --- | ---: | ---: | ---: | ---: |
| Tizón temprano, Tanzania | 224 | 206 | 182 | 3 |
| Tizón tardío, Tanzania | 224 | 222 | 214 | 8 |
| Papa sana, Tanzania | 224 | 224 | 213 | 13 |
| Otros cultivos, Pl@ntNet | 84 | 84 | 57 | 54 |

- **Tanzania.** Se revisaron 28 JPG en cada uno de ocho tramos distribuidos por archivo, en cada uno de los tres ZIP originales. Se buscó el cruce ODK en el depósito, el artículo, el repositorio institucional y un espejo. El artículo describe el cruce y la validación de etiquetas. No se localizó una tabla pública que ligue los JPG a planta, parcela o sesión. Las 672 imágenes tienen fecha EXIF compatible con la campaña publicada. Se pudieron usar coordenadas compatibles con la región en 0 tempranas, 7 tardías y 6 sanas. En temprano, 200/224 fotos de la muestra comparten fecha. El control visual detectó repeticiones, tomas casi idénticas y un encuadre sistemáticamente más cerrado para mucha papa sana. Se conservan las etiquetas de origen y se apartaron fotos borrosas o ambiguas. Para afinar los bloques haría falta el cruce de nombre de archivo a IDs seudonimizados de sesión, parcela y planta cuando exista. [Artículo de los autores](https://pmc.ncbi.nlm.nih.gov/articles/PMC12020891/) · [Repositorio institucional](https://dspace.nm-aist.ac.tz/items/ba9b8050-182e-4215-902f-2dc0737c247e) · [Espejo de la colección](https://huggingface.co/datasets/ByteFox11/potato_leaf_blight)
- **Pl@ntNet.** Se revisó un medio por observación en 28 registros de tomate, 28 de pimiento y 28 de maíz. Se conservan 24, 18 y 15, respectivamente, con follaje visible. Se excluyeron 27 vistas dominadas por fruto, flor o foliación distante o ambigua. Cada registro guarda URL de origen, atribución, licencia declarada por el medio y SHA-256. Se conserva la evidencia de CC BY-SA 2.0 de los términos para contenido contribuido y el literal `cc-by-sa` del medio. Los registros GBIF no aportaron `eventID` ni `organismID`. El contexto de captura y el alcance para usos derivados quedan por confirmar antes de la admisión. [Condiciones de las observaciones](https://identify.plantnet.org/terms_of_use) · [Atribución y licencias del editor](https://docs.plantnet.org/en/reference/data-and-image-licensing/)
- **Deduplicación y agrupación.** Se unieron transitivamente SHA-256 iguales, pares distintos con dHash de 64 bits a distancia Hamming ≤6 y señales de captura. Tanzania une la misma fecha EXIF en todas las clases y ubicaciones compatibles separadas por ≤1 km aun entre días. Pl@ntNet une observación, atribución o ubicación próxima. Se detectaron 32 pares exactos y 47 pares de similitud visual sin identidad de bytes. Se conservó una representante por componente visual compatible con la etiqueta y se excluyeron 90 archivos por calidad, ambigüedad o duplicación en total. El inventario conserva 666 imágenes candidatas en 76 bloques distintos. Un bloque compartido por dos clases cuenta en ambas filas de estrato, una sola vez en el total. **No se puede demostrar independencia por planta.** Las fechas EXIF y los bloques visuales son indicios de separación, con posible repetición entre días.

La asignación determinista mantiene los bloques completos. Buscó una proporción 70/15/15 y priorizó incluir las cuatro clases en cada subconjunto. Los registros privados verificaron cero SHA-256, bloques o pares dHash detectados cruzados. La detección visual reduce fuga probable dentro de la muestra y no certifica ausencia de otras vistas repetidas.

| Estrato | TRAIN fotos/bloques | VAL CAL fotos/bloques | VAL DEC fotos/bloques |
| --- | ---: | ---: | ---: |
| Tizón temprano | 161/1 | 12/1 | 9/1 |
| Tizón tardío | 114/4 | 75/2 | 25/2 |
| Papa sana | 130/8 | 56/3 | 27/2 |
| Otro cultivo | 39/36 | 10/10 | 8/8 |

La división prueba que pueden separarse los bloques conocidos. El entrenamiento sigue bloqueado. Con un solo bloque de temprano en cada VAL, la calibración y la selección quedarían condicionadas por pocas capturas. Otro cultivo aporta 39 fotos a TRAIN y 18 a VAL. La selección de desarrollo debe ampliar los bloques de temprano, el follaje de otros cultivos y la variedad de encuadres, especialmente de papa sana.

Los tres manifiestos privados `proposal-*.json` están marcados `CANDIDATE_ONLY` en `.local/ml-v1.5.0-audit/development-sample-2026-11-25/`. El informe `partition-audit.json`, SHA-256 `3a835f7e1c221ac1a98d3f35bff6596dffac3fd1e17bf1762597a31c418525c7`, registra fila, etiqueta, condiciones, hash, exclusión y bloque. `partition_candidates.py` reproduce la asignación y comprueba las huellas de las imágenes. Los registros de captura precisos permanecen privados.

#### Candidato EXTERNAL y criterios para una muestra pequeña

Digital Green es una fuente nueva de campo. Solo se descargó el índice CC BY 4.0 fijado, cuyo SHA-256 es `dafe1504aeae926e304f1ae852692a8d4bc48a764a5d5ff4bb6d66983d766657`. Deduplicando anotaciones por ruta y excluyendo diagnósticos contradictorios para papa, hay **11 tempranos, 8 tardíos y 27 sanas** en 989 rutas distintas. Hay 322 rutas con anotaciones consistentes de un solo cultivo entre tomate, maíz, ají, pimiento y berenjena. Son conteos de etiquetas y rutas. La fuente retira EXIF e identificadores de agricultor. Quedan **0 grupos verificables**, sin verificación de SHA-256 de fotos, sin imagen abierta y sin sello. Solo se reserva como candidata externa. [Licencia, capturas y tratamiento de metadatos](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images)

Si el custodio admite y sella 11/8/27/100 originales para una evaluación exploratoria autorizada, los porcentajes de referencia equivalen a 9/11 tempranos acertados, 7/8 tardíos, máximo 2/27 sanas publicadas, mínimo 25/27 sanas con `NO_CONCLUYENTE` y máximo 5/100 otros cultivos publicados. Reportar también F1 macro, cobertura, error selectivo, matrices, conteos y límites de generalización al lote. Los conteos iniciales de etiquetas no fijan denominadores finales. La muestra exploratoria no acredita G2. Para G2 hace falta un lote nuevo con unidad verificable, cobertura por estrato y criterios aprobados antes de evaluar. Puede proceder de cualquier región. Si la colección verificable tiene menos de 250 grupos, presentar las cifras observadas, denominadores enteros y alcance de generalización antes de fijar su aceptación.

### 2. Admisión, agrupación y aislamiento

- Crear un registro privado por archivo con versión y URL de origen, ruta o identificador original, autor, licencia o permiso y alcance, SHA-256, etiqueta original y normalizada, revisión de etiqueta, entorno de captura, grupo documentado, decisión y motivo. Verificar que las condiciones permiten el uso previsto de imágenes y pesos resultantes antes de elegir una ruta de publicación.
- Agrupar las imágenes que puedan compartir hoja, planta o sesión mediante metadatos de origen. Si la clave de captura falta, unir coincidencias de fecha, localización, autor y similitud visual de forma conservadora. Reportar bloques inferidos aparte de los grupos de captura demostrables. Una imagen, ruta o hash por sí solos no prueban independencia. Los casos sin evidencia para asignar un bloque quedan fuera de la propuesta.
- Mantener disjuntos los bloques de cada fuente entre TRAIN, VAL CAL y VAL DEC. Reservar familias completas, incluidos espejos y derivados, para EXTERNAL con respecto a todo desarrollo. Usar metadatos, hashes y revisión visual en el inventario conjunto. Usar índices de exclusión ya conservados para comprobar coincidencias con lotes históricos, sin abrir sus fotografías. Excluir familias de Sikkim y PLDD-UP, lotes históricos de TEST/EXTERNAL y CornLeafDiseaseCollection, utilizado previamente como negativo externo.
- Revisar las etiquetas de campo con procedencia y criterio agronómico documentados. Registrar responsable, método, fecha, etiqueta y dudas. No contar imágenes ambiguas, con atribución insuficiente, derivadas o cuya calidad impida revisar el rasgo. Otros síntomas en papa requieren identificación separada y no cuentan como papa sana ni como otro cultivo.
- Separar VAL en CAL y DEC por grupos. CAL se usa para ajustar la calibración de cada candidato. DEC se usa para elegir arquitectura, época, estrategia, calibración y política de umbral según G0. Mantener en el entrenamiento únicamente TRAIN y los dos subconjuntos VAL. El custodio de EXTERNAL realiza inventario y preflight completo de decodificación, sin ejecutar el modelo, y entrega inicialmente solo el sello, los conteos y la evidencia de integridad.

### 3. G0 propuesto para aprobación del responsable

La revisión del diseño admite bloques conservadores para la división de desarrollo y exige documentar su evidencia, sin inferir independencia por planta. La tabla mantiene los mínimos de referencia mientras se confirma la cobertura de campo. PlantVillage y los aumentos en memoria aportan cero a estos conteos.

| Partición | Temprano | Tardío | Sana | Otro cultivo |
| --- | ---: | ---: | ---: | ---: |
| TRAIN campo | 150/50 | 150/50 | 150/50 | 150/50 |
| VAL CAL campo | 30/15 | 30/15 | 30/15 | 30/15 |
| VAL DEC campo | 30/15 | 30/15 | 30/15 | 30/15 |
| EXTERNAL | 50/50 | 50/50 | 50/50 | 100/100 |

La propuesta conserva 150 fotos/50 grupos por clase en TRAIN y 60/30 por clase en VAL si el inventario demuestra su viabilidad. La referencia EXTERNAL es **250 originales en 250 grupos**, un original por unidad de captura documentada mediante regla previa al sello y sin inferencia. La ubicación se registra para interpretar alcance y representatividad. Ayacucho es opcional. Presentar inventario admisible por clase, evidencia de los grupos y fuente externa antes de solicitar la aprobación de G0. El cálculo exploratorio de Digital Green forma parte de la propuesta y no cambia la regla de G2. G0 sigue propuesto y G1 abierto.

| Métrica visible | VAL DEC | EXTERNAL |
| --- | ---: | ---: |
| F1 macro de los dos tizones | ≥ 0,80 | ≥ 0,75 |
| Recall de cada tizón | ≥ 0,80 | ≥ 0,76 |
| Cobertura entre los dos estratos de tizón | ≥ 0,70 | ≥ 0,70 |
| Error selectivo entre los dos estratos de tizón | ≤ 0,10 | ≤ 0,10 |
| Papa sana publicada como tizón | ≤ 0,10 | ≤ 0,10 |
| Papa sana como `NO_CONCLUYENTE` | ≥ 0,90 | ≥ 0,90 |
| Otro cultivo publicado como tizón | ≤ 0,05 | ≤ 0,05 |
| ECE técnico con diez intervalos de igual amplitud | ≤ 0,15 | Medir y publicar |

El recall usa todos los originales del estrato como denominador, incluidas abstenciones. El F1 por tizón se calcula sobre la salida pública y el conjunto completo, con las publicaciones erróneas de otros estratos como falsos positivos. Cobertura es publicaciones entre todos los originales de los dos tizones. Error selectivo es publicaciones equivocadas de esos dos estratos entre sus publicaciones totales. Un denominador cero en una condición obligatoria impide aprobarla. Para sana y otro cultivo se usa el total del estrato correspondiente. Los errores técnicos se informan por separado, cuentan en el total del estrato y jamás se cuentan como abstenciones válidas. Un informe incompleto impide cerrar G2.

Con los tamaños EXTERNAL mínimos, el criterio equivale a ≥ 38/50 aciertos por cada tizón, ≤ 5/50 sanas publicadas, ≥ 45/50 sanas como `NO_CONCLUYENTE` y ≤ 5/100 publicaciones de otro cultivo. Para otros tamaños se aplica el porcentaje sin redondear antes de comparar. Registrar numeradores y denominadores, matriz de las cuatro filas de verdad con salidas visibles, abstenciones por estrato, Brier multiclase y ECE sobre el argmax técnico previo a la decisión, latencia y RSS con perfil de CPU versionado. Informar variación por fuente y condiciones de captura cuando haya soporte suficiente y limitar las conclusiones a la población evaluada.

### 4. Comparaciones previstas

| Factor | Opciones a comparar | Controles |
| --- | --- | --- |
| Aporte de campo | Referencia PlantVillage elegible y candidato de campo. Brazo mixto si los originales controlados aportan una comparación válida. | La referencia controlada solo mide la brecha en VAL y queda fuera de la promoción. En el brazo mixto, al menos la mitad de las exposiciones por clase en TRAIN proceden de originales de campo. |
| Balance | Muestreo simple con pérdida ponderada frente a muestreo balanceado por clase y grupo con pérdida sin ponderar. | Calcular pesos y frecuencias solo con TRAIN. Conservar `OTHER_CROP` como clase técnica en los candidatos. Registrar exposiciones por clase, grupo y fuente. |
| Aumentos | Referencia sin aumentos de campo, perturbaciones conservadoras de iluminación y variación de fondo si puede preservarse la hoja. | Aplicar únicamente en TRAIN. Auditar visualmente que no se oculten lesiones ni se introduzcan bordes correlacionados con la clase. Registrar receta, semilla y probabilidad. |
| Arquitectura y ajuste | MobileNetV3-Small y una alternativa ligera compatible con CPU, como ResNet18. Comparar cabeza congelada y fine tuning de baja tasa de aprendizaje con inicialización documentada. | Verificar y registrar derechos y hashes de cualquier checkpoint explícito. Excluir los bundles históricos rechazados, las descargas implícitas y sus configuraciones calibradas. |

Antes de entrenar, fijar la matriz acotada de experimentos, semillas, presupuesto y número de exposiciones comparables. Ajustar pesos solo en TRAIN. Comparar calibración sin reajuste y escalado de temperatura ajustado en VAL CAL. Evaluar una grilla de umbrales prefijada en VAL DEC. Entre configuraciones que cumplen todos los límites de VAL DEC, ordenar por menor tasa de publicación de sana, menor tasa de publicación de otro cultivo, mayor recall mínimo entre tizones, mayor F1 macro, menor error selectivo y menor p95. Registrar matriz, pérdidas por época, dependencias, CPU, memoria, tiempos y pesos por candidato. Si ninguna configuración cumple, registrar el fallo de VAL y dejar EXTERNAL sellado.

### 5. Congelamiento y evaluación

Congelar pesos, arquitectura, dependencias, mapa, preprocesado, calibración, umbral y huellas de manifiestos. Usar un preprocesado compartido entre entrenamiento e inferencia y registrar modos válidos de imagen, conversión RGB y frame permitido. Probar compuertas con fixtures antes de exponer el lote real. Vincular el bundle con el sello EXTERNAL y ejecutar un solo intento autorizado después del congelamiento. Registrar el inicio antes de inferir y conservar también el registro si hay una falla técnica. La aceptación G2 requiere evidencia completa y revisión del responsable.

## Risks / Trade-offs

- Cámara o fondo correlacionados con la etiqueta → buscar diversidad de captura dentro de cada clase y condiciones comparables entre clases, revisar los errores por fuente y evitar que un único entorno identifique `OTHER_CROP`.
- Volumen publicado con grupos o permisos incompletos → contar únicamente originales autorizados con identificadores verificables y dejar G1 abierto si faltan estratos.
- EXTERNAL reúne un ámbito limitado de campo → conservar el origen exacto, documentar cobertura geográfica y reportar incertidumbre reagrupada por fuente o grupo según el diseño. Evitar inferir desempeño en regiones ausentes.

## Migration Plan

El trabajo de diseño deja el modo demostración operando. Una aprobación G2 en el nuevo ciclo habilita la aceptación operativa G3, que verifica integración, pruebas de fallos, latencia de extremo a extremo y activación o retiro auditados. Hasta que G3 cumpla, se conserva la configuración de demostración.

## Ejecución experimental del 28 de noviembre de 2026

El responsable autorizó entrenar con el volumen licenciado disponible y limitar la integración a pruebas controladas. Se ejecutó esta vía experimental con manifiestos en una raíz privada nueva. En VAL se seleccionó MobileNetV3-Small con muestreo balanceado por bloques. En Digital Green obtuvo 0/10 aciertos tempranos, 0/8 tardíos y 138/141 abstenciones. El modelo queda disponible únicamente por CLI controlada y el modo de la aplicación permanece en demostración. G0, G1 y G2 conservan su estado pendiente. [Resultados, matriz y procedencia](../../../docs/evidence/INCREMENTO-4-V1.5.0-CAMPO-EXPERIMENTAL.md)

Después de la ejecución original, Digital Green pasó a desarrollo para revisar los errores. Toda la familia queda fuera de futuras evaluaciones EXTERNAL, aunque se regenere el sello. Holeta y Paikarapur se reservan como candidatas independientes, todavía sin admisión. La revisión del fallo y las condiciones del siguiente entrenamiento constan en el expediente de auditoría. [Registro de roles](../../../ml/manifests/source-roles.v1.5.json) · [Auditoría de generalización](../../../docs/evidence/INCREMENTO-4-V1.5.0-AUDITORIA-GENERALIZACION.md)

## Comparación experimental de preprocesado

Los dos brazos parten del mismo MobileNetV3-Small, pesos iniciales verificados, seis épocas y 80 exposiciones por clase y época. El muestreo común reparte esas exposiciones entre fuentes dentro de cada clase y conserva el muestreo por bloque dentro de cada fuente. Base usa el redimensionado directo 224 × 224 y volteo de TRAIN del ciclo anterior. Variante usa ajuste bilineal con relación de aspecto preservada, relleno centrado con el color medio ImageNet y, además del volteo, escala isotrópica y brillo entre 0,85 y 1,15 únicamente en TRAIN. La comparación mide el efecto conjunto de la geometría y los aumentos.

Los nuevos manifiestos trasladan Digital Green solo a TRAIN, como un bloque completo con identificadores de captura desconocidos. Los dos brazos reutilizan los mismos archivos de VAL CAL y VAL DEC de la corrida anterior. La calibración se ajusta con VAL CAL. La época y el umbral se eligen en VAL DEC con la regla experimental anterior de cumplimiento, recall mínimo, F1, rechazo y ECE. Paikarapur permanece reservado y sin inferencia. La prueba continúa en ámbito privado y no acredita G2.

La corrida seleccionó el brazo base. La variante aumentó el F1 macro en VAL, con 1/13 otros cultivos emitibles como tizón tardío, por encima del 5 % de referencia. Paikarapur sigue reservado después de verificar el índice y una muestra, con etiqueta y grupos pendientes. [Comparación y auditoría](../../../docs/evidence/INCREMENTO-4-V1.5.0-COMPARACION-ASPECTO.md)

## Preparación externa del candidato base

Paikarapur documenta el cultivo de papa. Sus etiquetas de mancha temprana y tardía carecen de equivalencia documentada con los dos tizones. El panel exploratorio en custodia reúne 49 tempranos de INRAE, 50 tardíos y 50 sanas de Java Central y 100 negativos de maíz y tomate de CCMT. Las 249 fotos decodificaron con la receta congelada. INRAE aporta nueve jornadas de un campo con términos no comerciales. Java Central y CCMT carecen de grupos de captura verificables. Los conteos sustentan una propuesta de prueba académica exploratoria. Para G2 siguen pendientes la independencia de captura y el cumplimiento del protocolo aprobado. El panel queda reservado, pendiente de sello y autorización, con el candidato y Digital Green en sus roles vigentes. [Inventario, huellas, límites y criterios](../../../docs/evidence/INCREMENTO-4-V1.5.0-PREPARACION-EXTERNAL-BASE.md)

Tras la autorización del responsable, se selló el panel y se completó un único intento académico con el candidato base congelado. Se verificaron los términos CC-BY-NC de INRAE para ese alcance. Las 249 imágenes se procesaron sin fallos técnicos. El candidato obtuvo F1 macro 0,4418, recall temprano 14/49 y tardío 24/50, 12/50 sanas emitidas como tizón y 8/100 negativos de otros cultivos emitidos como tizón. Incumplió los ocho criterios exploratorios. El sello queda consumido, G2 abierto y la publicación desactivada. [Resultados, recibos y decisión](../../../docs/evidence/INCREMENTO-4-V1.5.0-RESULTADO-EXTERNAL-BASE.md)

## Análisis y ampliación del desarrollo de campo

El panel observado de 249 imágenes permanece disponible para análisis privado de errores, excluido por huellas de futuras particiones y de la evaluación independiente. El ajuste experimental con TRAIN ampliado usó originales distintos y permitidos de INRAE, Java Central y CCMT. Se conservaron bloques completos de fuente para los nuevos datos y las dos particiones VAL originales. La comparación VAL retuvo la referencia histórica al bajar el recall tardío de 30/30 a 27/30, aunque la ampliación obtuvo 13/14 aciertos de temprano y redujo las confusiones entre tizones. El candidato ampliado se conserva como evidencia experimental de uso académico local. Kharagpur y una colección de tomate de Bangladesh se reservaron por familia completa para auditoría externa. Tizón temprano sigue pendiente de una fuente independiente verificable. [Análisis, inventario y comparación](../../../docs/evidence/INCREMENTO-4-V1.5.0-ANALISIS-Y-AMPLIACION-CAMPO.md)

La comparación posterior usó los dos bundles congelados en 84 fotos nuevas de seis fuentes. Solo tres fotos correspondían a temprano. Ambos candidatos obtuvieron 0/3 temprano y 3/9 tardío. El ampliado redujo emisiones erróneas de sana de 6/22 a 0/22 y de otros cultivos de 23/50 a 11/50. Kharagpur quedó fuera por falta de verdad de referencia por archivo, y Okara por derechos y trazabilidad pendientes. El lote de Cajamarca quedó reservado en una custodia separada para sana y tardío. Para una evaluación externa completa faltan temprano y otros cultivos de familias nuevas. G2 y la publicación permanecen bloqueados. [Preservación y comparación de los candidatos congelados](../../../docs/evidence/INCREMENTO-4-V1.5.0-VAL-CAMPO-COMUN.md)
