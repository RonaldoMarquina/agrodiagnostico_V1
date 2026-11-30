# v1.5.0 · ampliación de TRAIN y evaluación externa exploratoria

El 28 de noviembre de 2026 se entrenó `run-04` con 249 fotos licenciadas del panel de campo ya observado. En la misma VAL de decisión, `run-03` conservó la selección. Su única evaluación en el panel nuevo quedó completa con 394 fotos. El recall de tardío fue **36/220** y **35/96** sanas se habrían publicado como tardío. G0 sigue propuesto, G1 y G2 siguen abiertos, y la inferencia real y su publicación siguen deshabilitadas. Todos los resultados de publicación de este documento se refieren a decisiones simuladas por la evaluación privada.

## Auditoría de fuentes

| Fuente y revisión | Etiquetas y conteos | Licencia, captura y decisión |
| --- | --- | --- |
| **Tanzania** `10.5281/zenodo.8286529` | En TRAIN, 211 temprano, 145 tardío, 180 sanas. En VAL se conservan los lotes previos. | CC BY 4.0, Laizer et al. Bloques conservadores por indicios de captura ODK, GPS, fecha y cámara. Sin acreditación por planta. [Depósito](https://zenodo.org/records/8286529) · [Método](https://pmc.ncbi.nlm.nih.gov/articles/PMC12020891/) |
| Tanzania, siguiente depósito, `10.5281/zenodo.17553016` | Temprano, tardío y sana según publicador. Sin cotejo de archivos en esta corrida. | CC BY 4.0 según el depósito. Misma línea académica que el lote previo, sin cruce de campañas comprobado. Fuera de EXTERNAL y de esta corrida. [Depósito](https://zenodo.org/records/17553016) |
| **INRAE, Francia** `10.57745/D6DVD5` v4 | En TRAIN final, 66 temprano, 16 tardío y 19 sanas. Las 49 fotos adicionales están rotuladas `ALTESO` en el registro de papa. | CC BY-NC según los términos específicos de la distribución, Lydia Bousset-Vaslin/INRAE. Nueve jornadas del mismo campo en el panel adicional. Uso local académico. [Depósito](https://doi.org/10.57745/D6DVD5) |
| **Java Central** `10.17632/ptz377bwb8.1` | 77 tardío y 75 sanas en TRAIN final. El panel aporta 50 de cada clase. | CC BY 4.0, atribución por archivo. Campaña mantenida como un bloque conservador de fuente. [Depósito](https://data.mendeley.com/datasets/ptz377bwb8/1) |
| **CCMT Ghana** `10.17632/bwh3zbpkpv.1` | 163 otros cultivos en TRAIN final, incluidos 100 del panel de desarrollo. | CC BY 4.0, atribución por archivo. Capturas sin planta o sesión verificable, mantenidas juntas por fuente. [Depósito](https://data.mendeley.com/datasets/bwh3zbpkpv/1) |
| **Digital Green**, Farmer.Chat `2b18be861bddeb525c83cf2d7e07eb7f649dfed9` y **Pl@ntNet** `10.15468/gtebaa` | Digital Green aporta 10 temprano, 8 tardío, 23 sanas y 100 otros a TRAIN. Pl@ntNet aporta 90 otros. | Digital Green, CC BY 4.0, bloque de fuente TRAIN. Pl@ntNet, licencia y atribución por foto, con observaciones vinculadas mantenidas en el mismo bloque. [Digital Green](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images) · [Términos Pl@ntNet](https://gbif.plantnet.org/about) |
| **Cajamarca** `10.17632/kh8xjh2zyh.1` | ZIP exacto con 268 `Phytophthora` y 216 `Health`. Se admitieron 220 tardío y 96 sanas exclusivamente para la exploración. | CC BY 4.0, Sanchez-Sanchez, Minguillo-Rubio y Arcila-Diaz. Una campaña en Sapalí. El archivo no contiene la bitácora o el método de confirmación por foto. El tamaño de los archivos admitidos no coincide con la resolución nativa declarada. Se reportan como vistas de campo de la distribución, sin acreditar archivos nativos ni independencia de planta. [Depósito](https://data.mendeley.com/datasets/kh8xjh2zyh/1) |
| **iNaturalist**, consultas fijadas del 28 de noviembre | 147 fotos candidatas en las consultas de tomate, girasol y maíz. De 134 archivos recuperados, se admitieron 37, 12 y 29 respectivamente. | `cc-by` comprobado en cada foto, con ID de observación, URL, autor y enlace del medio en el registro privado. Es la mayor versión servida por el portal, que puede haber redimensionado el original del fotógrafo. 77 bloques observador-fecha para 78 fotos. La revisión interna acredita follaje visible y la fuente etiqueta el taxón, sin prueba de planta ni parcela. [Licencia por medio](https://help.inaturalist.org/en/support/solutions/articles/151000169918) · [Tamaño publicado](https://help.inaturalist.org/en/support/solutions/articles/151000233085-how-to-download-a-photo-from-inaturalist) |
| **iNaturalist**, búsqueda de `Alternaria solani` | Un resultado CC BY de grado de investigación. El campo de hospedador indica `Solanum lycopersicum` y la foto muestra frutos. | Excluido de hoja de papa y del panel de follaje. Se documentó el host y se inspeccionó el archivo, sin inferencia. [Consulta original](https://api.inaturalist.org/v1/observations?taxon_id=360210&quality_grade=research&photo_license=cc-by&per_page=100) |
| **Banja, Etiopía** y **colección local de Wang et al.** | Banja declara 247 fotos de las tres clases; Wang et al. declaran 207 tempranas, 109 tardías y 363 sanas de campo, aparte de virus y de PlantVillage. | Las publicaciones describen las capturas. Falta un paquete accesible con licencia de imágenes, etiquetas por archivo y grupos. Candidatas para una reserva nueva cuando se pueda verificar. [Banja](https://arxiv.org/html/2610.20544v1) · [Wang et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC9771599/) |
| **Okara, Pakistán** y **Kharagpur, India** | Okara declara 1.628 temprano, 1.414 tardío y 1.020 sanas, con capturas de cámara y fotogramas. Kharagpur, 1.561 archivos con 1.544 huellas distintas. | Okara queda pendiente de vincular los derechos de la copia a las fotos originales y agrupar fotogramas. Kharagpur CC BY 4.0 queda excluido por ausencia de etiquetas por archivo en el ZIP. [Okara](https://www.mdpi.com/2079-9292/10/17/2064) · [Kharagpur](https://zenodo.org/records/22059910) |
| **Carchi, Ecuador** y **FarmerZone, India** | Carchi describe 57 tempranas, 72 tardías y 231 sanas provenientes de campo, capturadas sobre fondo blanco, en una colección que también incluye PlantVillage. FarmerZone publica una muestra de segmentación. | Carchi CC BY-NC 4.0. Falta el cruce verificable por archivo para aislar las capturas de Carchi de PlantVillage. FarmerZone CC BY 4.0, sus regiones anotadas como `blight` y `healthy` no prueban la distinción etiológica ni una hoja sana completa. [Carchi](https://zenodo.org/records/20247346) · [FarmerZone](https://data.mendeley.com/datasets/pbnw43s6kt/1) |
| **Zhang et al.**, Zenodo v3, y **BD-PlantDX** | Zhang publica fotos y datos de riesgo. BD-PlantDX describe múltiples tomas por espécimen para varios cultivos, incluida papa tardía. | Zhang CC BY 4.0, el ZIP devolvió 403 y no se pudo comprobar correspondencia por archivo con enfermedad observada. El repositorio enlazado de BD-PlantDX estaba vacío y sin licencia. Sin admisiones. [Zhang](https://zenodo.org/records/22106786) · [BD-PlantDX](https://arxiv.org/html/2609.10469v1) · [Repositorio](https://github.com/Abdullah2104/agrovisnet) |
| **University of Pretoria**, **FieldMaizeLeaf-8**, **Multi-Stage Maize** | Para otro cultivo, Pretoria documenta 2.355 fotos de hojas de maíz, FieldMaizeLeaf-8 describe ocho estratos en Bangladesh y Multi-Stage tres estadios en China. Por alcance se conservaría solamente el rótulo `OTHER_CROP`. | CC BY 4.0 según depósitos. Pretoria devolvió 403 al solicitar el ZIP y la tabla. El archivo de FieldMaizeLeaf-8 y los miembros de Multi-Stage quedaron sin auditar. Fuera de esta evaluación. [Pretoria](https://researchdata.up.ac.za/articles/dataset/Diseases_of_maize_in_the_field/20237613) · [FieldMaizeLeaf-8](https://zenodo.org/records/22162541) · [Multi-Stage](https://data.mendeley.com/datasets/xwnvpkpkxk/2) |

Las auditorías previas de BARI, Holeta, tomate de Bangladesh, frijol Makerere, Bugwood y Commons quedan asociadas a la VAL de 84. Paikarapur sigue fuera por falta de equivalencia con los tizones de papa. Los nombres de enfermedad genéricos no se mapean por semejanza. [VAL anterior](INCREMENTO-4-V1.5.0-VAL-CAMPO-COMUN.md) · [Auditoría de Paikarapur](INCREMENTO-4-V1.5.0-PREPARACION-EXTERNAL-BASE.md)

## Particiones y entrenamiento

| Partición | Temprano | Tardío | Sana | Otro | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| TRAIN | 287 / 12 | 246 / 8 | 297 / 10 | 353 / 66 | **1.183 fotos** |
| VAL Calibración | 15 / 1 | 108 / 2 | 74 / 4 | 15 / 14 | **212 fotos** |
| VAL Decisión | 14 / 1 | 30 / 2 | 39 / 2 | 13 / 13 | **96 fotos** |
| VAL Campo común, solo comparación | 3 | 9 | 22 | 50 | **84 fotos** |

Las celdas con barras indican fotos/bloques del manifiesto por clase. Algunos bloques agrupan más de una clase. El antiguo panel de 249 se mantiene íntegro como resultado histórico y su copia auditada se incorporó solo a TRAIN, con 49 tempranos, 50 tardíos, 50 sanas y 100 otros. La admisión comprobó 249/249 archivos sin colisiones de SHA-256, dHash a distancia Hamming ≤6 o bloques compartidos con las VAL. Se conserva la revisión original de etiquetas con control visual interno. El cotejo perceptual reduce el riesgo de copias y tiene sensibilidad limitada ante grandes recortes. Las fotos de una misma fuente con sesiones desconocidas se dejaron juntas. Las VAL CAL/DEC aún concentran los tres estratos de papa en Tanzania. En TRAIN hay tres fuentes de temprano, cuatro de tardío, cuatro de sana y tres de otros, con pesos de exposición balanceados por fuente y bloque. El panel de 84 aporta seis fuentes, con poca representación de temprano.

MobileNetV3-Small partió del checkpoint oficial ImageNet SHA-256 `047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f`. Se usó semilla 1502026, RGB 224×224 con normalización ImageNet, volteo solo en TRAIN y 80 exposiciones por clase y época. CPU AMD Ryzen 7 5800XT, cuatro hilos, 30.973 MiB de RAM instalada visible y 2.096,1 MiB RSS máximo durante entrenamiento. Python 3.12.14, PyTorch 2.15.0+cpu, TorchVision 0.29.2+cpu y Pillow 12.3.0. [Checkpoint oficial](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth)

| Época | Fase | Pérdida TRAIN | F1 macro VAL DEC | Temp. | Umbral | Tiempo s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | HEAD | 1,0544 | 0,8178 | 0,50 | 0,35 | 1,272 |
| 2 | HEAD | 0,5855 | 0,9369 | 0,50 | 0,45 | 1,317 |
| 3 | FINE_TUNE | 0,5275 | 0,9282 | 0,50 | 0,60 | 1,657 |
| 4 | FINE_TUNE | 0,4552 | 0,9199 | 0,50 | 0,55 | 1,663 |
| 5 | FINE_TUNE | 0,4479 | 0,9369 | 0,50 | 0,60 | 1,855 |
| 6 | FINE_TUNE | 0,4448 | 0,9369 | 0,50 | 0,60 | 1,811 |

La época 2 ganó en `run-04` según límites de referencia, recall mínimo, F1, falsos diagnósticos en negativos, error de calibración (ECE) y umbral. Se ajustó temperatura con NLL en VAL CAL, y época y umbral con VAL DEC. En el desempate de la misma F1 y recalls, la época 2 obtuvo menor ECE que 5 y 6. Se aplicó la misma regla a las tres políticas congeladas en la VAL DEC común. Ganó `run-03` con recall mínimo **0,90** y F1 **0,9552**. El recall mínimo de `run-02` y `run-04` fue 12/14 = 0,8571. El panel de 84 se usó solo para comparar y su informe histórico permanece intacto.

## Comparación en VAL

En cada celda de matriz, el orden de salida es **temprano / tardío / NO_CONCLUYENTE**. El recall usa todos los casos verdaderos de su clase. Un tizón que se abstiene o se publica como el tizón equivocado cuenta como FN. F1 por clase es `2TP / (2TP + FP + FN)`, incluyendo como FP las publicaciones incorrectas de sanas y otros cultivos. El F1 macro promedia los dos tizones.

| VAL | Candidato | Temprano | Tardío | Sana | Otro | Recall temprano / tardío | F1 macro | Abstenciones |
| --- | --- | --- | --- | --- | --- | --- | ---: | ---: |
| DEC | run-02 | 12/2/0 | 0/30/0 | 0/0/39 | 0/0/13 | 12/14 · 30/30 | 0,9454 | 52/96 |
| DEC | run-03 | 13/0/1 | 0/27/3 | 0/0/39 | 0/0/13 | 13/14 · 27/30 | **0,9552** | 56/96 |
| DEC | run-04 | 12/2/0 | 0/29/1 | 0/0/39 | 0/0/13 | 12/14 · 29/30 | 0,9369 | 53/96 |
| Campo | run-02 | 0/1/2 | 0/3/6 | 4/2/16 | 19/4/27 | 0/3 · 3/9 | 0,1579 | 51/84 |
| Campo | run-03 | 0/1/2 | 0/3/6 | 0/0/22 | 10/1/39 | 0/3 · 3/9 | **0,2143** | 69/84 |
| Campo | run-04 | 0/1/2 | 0/3/6 | 0/0/22 | 13/2/35 | 0/3 · 3/9 | 0,2000 | 65/84 |

El nuevo entrenamiento mantuvo el rechazo de sanas de `run-03` en VAL Campo (0/22 publicadas), pero publicó 15/50 de otros frente a 11/50. En VAL DEC los tres obtuvieron 0/39 sanas y 0/13 otros como tizón. El resultado común mostró que los recalls en el panel de campo seguían bajos antes de abrir EXTERNAL.

## EXTERNAL nuevo, ejecución única

El preflight decodificó el ZIP exacto de Cajamarca y los 134 archivos recuperados de iNaturalist. En Cajamarca se excluyeron 166 por tamaño reducido 224×224 o fecha ausente, una coincidencia perceptual y una foto por dimensión fuera de rango. En iNaturalist se excluyeron 56 por encuadre sin follaje suficientemente visible y quedaron 13 archivos sin recuperar (HTTP 404). Los 394 admitidos se cotejaron con TRAIN, ambas VAL, la VAL de 84 y las huellas disponibles de lotes históricos. Las huellas históricas se consultaron como control, sin cargar las fotografías históricas. Cajamarca tiene 315 fotos fechadas el 5 de noviembre de 2025 y una el 4. La campaña se trató como un solo bloque y prevalecen los conteos por imagen. iNaturalist incluye tomas de exterior con condiciones variables, incluso jardines y vegetación espontánea.

Bundle `run-03` congelado, RGB 224×224, normalización ImageNet, temperatura 0,50 y umbral 0,75. Sello a las 10:01:15 y ejecución de 10:01:31 a 10:01:38 de Lima. El panel se evaluó **394/394**, sin errores de ejecución. Los límites exploratorios fijados antes de inferir fueron recall tardío ≥75 %, falsas publicaciones de sana ≤10 % y de otro cultivo ≤5 %. La exploración carece de temprano etiquetado y de independencia acreditada por planta. No otorga aprobación G2.

| Fuente y verdad | Temprano | Tardío | NO_CONCLUYENTE | Total |
| --- | ---: | ---: | ---: | ---: |
| Temprano, sin lote admitido | 0 | 0 | 0 | 0 |
| Cajamarca, tardío | 1 | **36** | 183 | 220 |
| Cajamarca, sana | 0 | **35** | 61 | 96 |
| iNaturalist, maíz | 0 | 0 | 29 | 29 |
| iNaturalist, girasol | **1** | 0 | 11 | 12 |
| iNaturalist, tomate | 0 | 0 | 37 | 37 |
| **Total** | **2** | **71** | **321** | **394** |

- El **recall de tardío** fue 36/220 = 16,36 % y F1 72/291 = 0,2474, con 36 TP, 35 FP y 184 FN. El recall quedó por debajo del 75 %. Recall temprano y F1 macro de dos tizones no se pueden medir con este panel.
- En **papa sana** hubo 35/96 falsas publicaciones = 36,46 %, por encima del 10 %. Rechazo 61/96.
- En **otros cultivos** hubo 1/78 falsas publicaciones = 1,28 %. Rechazo 77/78. Cumplió la referencia exploratoria del 5 %, con 78 fotos y sin comprobación por planta.
- **Cobertura** en la clase publicable presente 37/220 = 16,82 %. **Abstención** global 321/394 = 81,47 %. **Error selectivo** en casos tardíos publicados 1/37 = 2,70 %. Al incluir las sanas y los otros cultivos que recibieron diagnóstico, 37/73 = 50,68 % de todas las publicaciones fueron erróneas.
- La **latencia en CPU** tuvo mediana de 7,77 ms y p95 de 55,95 ms por foto, incluyendo decodificación y predicción. El RSS máximo fue 404,1 MiB. Latencia de la aplicación completa sin medir.

Cajamarca e iNaturalist pasan a evidencia observada para análisis. El próximo panel final requiere una fuente nueva con tizón temprano de papa confirmado por archivo, cobertura de ambos tizones y negativos, y mejores datos de parcelas o sesiones. Okara, Banja y la colección local de Wang siguen como candidatas de adquisición, sin imágenes admitidas ni inferidas. Se mantienen G2 y G3 abiertos.

## Reproducción y huellas

Los expedientes privados se guardan en `.local/ml-v1.5.0-experiment/`. Los comandos de esta corrida fueron `scripts/run_v150_field_development.py` con `--root`, `--field-seal-sha256` y `--output run-04`, y `scripts/evaluate_v150_cajamarca.py preflight` con el hash de `comparison.json`, la custodia iNaturalist y salida `run-04-external`. `evaluate` usó el mismo directorio y el SHA-256 íntegro del sello. El marcador `external-reserve-cajamarca/evaluation-start.json` impide una segunda apertura de la campaña.

| Artefacto | SHA-256 |
| --- | --- |
| Plan de entrenamiento | `230bf3538e8ff9b4eb7abd63845941836476fcbb3949c4b3da79bf00b52968e6` |
| TRAIN | `a9a2a8ba26440d2ae8b2530f79151faaedaf07e93a8c450f6c35c008f8aae15b` |
| VAL CAL | `f22f22130bf1de0bb513129842bff4ec82979427e08b62ed497b5e7e2ffa0168` |
| VAL DEC | `f8fc313f08463fe32061b9bc32bd24bbb3e7daa8fa158f4bbd539ee07cfeff47` |
| Pesos nuevos | `56ef51de81736ef55653441f36b78d5445e7c4ebdc1de9ecd8286e311501ae2e` |
| Bundle nuevo | `fdb01647c681d20beae47451d049eb08a400d45a287e5b52dca9c83aeff8b0dd` |
| Comparación VAL | `84d1b2b9ccccff8c4ee7e2127bd7c4097ce1fa2ea3ce463c6af65f8a3d2df1f0` |
| Bundle seleccionado | `fddcbd09a73c7ee76f9ae582cad11f8e9930a83b3da841f0aac670ae77acaa1e` |
| Pesos seleccionados | `2bca6d6f7564d1e550ead8bde7a41436cfee5bc9327a7e42d492ef678dd4f58f` |
| Manifiesto EXTERNAL | `77d7d66dc21171b7044d2fa46390bc46f764eea2ec5224168864dbe38f39ae3c` |
| Sello EXTERNAL | `eb364193d6ad1e701c46a2615f241e948b9cd1ad00e4ed3e4ee0cdc5fc6d2d38` |
| Resultado EXTERNAL | `251d31bd408337f1c414fec6f6a9256f46b34d5d1d3dbbb19a4496f5b4481748` |
| Predicciones EXTERNAL | `3bc52cafee1c9207b0d30b36dd26a0df0a201a10a056cccc43e01d7dadb43a67` |
