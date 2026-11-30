# v1.5.0. Comparación experimental de preprocesado

**28 de noviembre de 2026.** Se seleccionó el brazo base, época 4, temperatura 0,50 y umbral 0,50. La variante acertó un temprano adicional, pero excedió el máximo experimental de 5 % de otros cultivos aceptados como tizón. La selección usa exclusivamente VAL. El bundle es privado y la aplicación sigue en modo demostración. [Resultados de referencia de la corrida anterior](INCREMENTO-4-V1.5.0-CAMPO-EXPERIMENTAL.md) · [Tareas OpenSpec](../../openspec/changes/v1-5-0-mejora-generalizacion-campo/tasks.md)

## Datos comunes

Se conservaron las 626 fotos de TRAIN anteriores y se añadieron **141** fotos CC BY 4.0 de Digital Green a **TRAIN exclusivamente**. Se comprobaron etiquetas contra el índice fijado, procedencia y SHA-256 de cada imagen. Se mantuvo un solo bloque para toda esta fuente, pues se desconocen sitio preciso, sesión y planta por foto. En Tanzania y Pl@ntNet se conservaron los bloques inferidos y sus limitaciones. La preparación verificó que no cruzan particiones SHA-256, bloques ni vecinos visuales detectados con dHash Hamming ≤6. No se demuestra independencia por planta o sesión con estos bloques. [Auditoría previa de fuentes](INCREMENTO-4-V1.5.0-AUDITORIA-GENERALIZACION.md) · [Licencia y procedencia de Digital Green](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images)

| Clase | TRAIN anterior | Digital Green añadido | TRAIN común | VAL CAL común | VAL DEC común |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tizón temprano | 211 | 10 | 221 | 15 | 14 |
| Tizón tardío | 145 | 8 | 153 | 108 | 30 |
| Papa sana | 180 | 23 | 203 | 74 | 39 |
| Otro cultivo | 90 | 100 | 190 | 15 | 13 |
| **Total** | **626** | **141** | **767** | **212** | **96** |

VAL CAL y VAL DEC se conservaron byte a byte desde la corrida anterior. Contienen 20 y 17 bloques distintos, respectivamente. TRAIN contiene 78 bloques. Temprano conserva un único bloque en VAL DEC. Ambos brazos vieron idénticas selecciones por época con 80 exposiciones por clase. Dentro de cada clase, se asignaron 40 a Digital Green y 40 a su contraparte de Tanzania para papa o de Pl@ntNet para otros cultivos. El segundo nivel de muestreo conservó los bloques dentro de cada fuente. El objetivo fue incorporar fotos más abiertas y variación de fondo en las cuatro clases. Se balanceó por fuente, sin un conteo exhaustivo de encuadres por foto. Las ocho fotos tardías de Digital Green se usaron con reposición.

La matriz anterior se conserva como referencia histórica. Los brazos nuevos parten del mismo checkpoint oficial de MobileNetV3-Small, sin continuar los pesos ajustados del modelo histórico. Así se compara el cambio conjunto de preprocesado y aumentos con datos y muestreo iguales. El checkpoint verificado tiene SHA-256 `047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f`. Su uso permanece académico y privado. [Procedencia original del checkpoint](../../ml/evaluation/base-weight-provenance.v1.4.2.json)

| Variable | Base | Variante |
| --- | --- | --- |
| Geometría | Resize bilineal directo a 224 × 224 | Ajuste bilineal preservando la relación de aspecto, con relleno centrado de media ImageNet |
| Color y decodificación | RGB, orientación EXIF y normalización ImageNet | Los mismos pasos |
| Aumentos TRAIN | Volteo horizontal según semilla y lote | Mismo volteo, más escala isotrópica y brillo de 0,85 a 1,15 |
| VAL e inferencia | Sin aumentos | Sin aumentos |

Semilla 1502026, cuatro hilos CPU, lotes de 32, seis épocas con 320 exposiciones por época, dos de cabeza y cuatro de ajuste parcial. Misma arquitectura, pérdida y optimizador. La temperatura se elige con pérdida logarítmica en VAL CAL. La época y el umbral salen de VAL DEC, priorizando que se cumplan todos los límites experimentales. Se conserva el registro por época de la pérdida, tiempos, exposiciones y métricas, y las predicciones individuales seleccionadas.

## Resultados sobre la misma VAL DEC

| Candidato | Época | Temperatura | Umbral | F1 macro | Recall temprano | Recall tardío | Rechazo sanas | Rechazo otros | Abstención global | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Balanceado anterior, referencia | 4 | 0,50 | 0,60 | 0,9454 | 12/14 | 30/30 | 39/39 | 13/13 | 52/96 | 0,0099 |
| Base | 4 | 0,50 | 0,50 | 0,9454 | 12/14 | 30/30 | 39/39 | 13/13 | 52/96 | 0,0213 |
| Variante | 2 | 0,50 | 0,65 | 0,9654 | 13/14 | 30/30 | 39/39 | 12/13 | 51/96 | 0,0302 |

Rechazo indica `NO_CONCLUYENTE` en las clases de rechazo. El recall de argmax técnico para sana fue 39/39 en los dos brazos. Para otro cultivo fue 12/13 en base y 11/13 en variante. Ambos proponen diagnósticos en 44/44 tizones. El error selectivo entre esos 44 fue 2/44 para base y 1/44 para variante.

| Clase real | Base temprano | Base tardío | Base NO_CONCLUYENTE | Variante temprano | Variante tardío | Variante NO_CONCLUYENTE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tizón temprano | 12 | 2 | 0 | 13 | 1 | 0 |
| Tizón tardío | 0 | 30 | 0 | 0 | 30 | 0 |
| Papa sana | 0 | 0 | 39 | 0 | 0 | 39 |
| Otro cultivo | 0 | 0 | 13 | 0 | 1 | 12 |

Ninguna época y umbral de la variante cumplió todos los límites de referencia. En el punto variante de mayor rango se habría publicado un tardío en 1/13 negativos de otros cultivos (7,69 %). El base cumple las referencias numéricas de esta muestra y se eligió para pruebas privadas. Un solo bloque VAL de temprano y la reutilización de VAL para selección limitan la generalización. Esta comparación no muestra desempeño externo ni separa el efecto del relleno y el de los aumentos.

## Paikarapur. Reserva externa

La revisión `10.17632/mwbwbdzz7z.1` declara CC BY 4.0. El índice del editor contiene **4 000 JPG por carpeta**, 12 000 en total. En `LATE LEAF SPOT` hay 3 675 hashes publicados distintos, con 325 entradas de más por repetición. Las otras dos carpetas cuentan con 4 000 hashes distintos cada una. No hubo hashes iguales entre carpetas ni con los manifiestos de desarrollo. Se verificaron localmente nueve JPG frente a los hashes publicados. Son RGB de 2500 × 2500, con acercamientos de hojas y fondo vegetal en la muestra revisada. Esas nueve fotos carecen de fecha y GPS EXIF. Queda pendiente la deduplicación visual completa, el agrupamiento por parcela o sesión y demostrar la equivalencia de `Early Leaf Spot` y `Late Leaf Spot` con los tizones del piloto. El depósito tampoco cubre otros cultivos. Toda la fuente sigue reservada, fuera de entrenamiento e inferencia. [Paikarapur v1](https://data.mendeley.com/datasets/mwbwbdzz7z/1)

## Integridad y pruebas

La corrida y sus manifiestos viven en `.local/ml-v1.5.0-experiment/`, fuera de Git. Los scripts de preparación privada son `prepare_aspect_comparison.py` y `audit-paikarapur/index.py`. La CLI admite `train --compare-aspect` con `development-v2`, el checkpoint verificado y una salida nueva. Se verificó la carga del mejor candidato mediante `control` y la respuesta `NO_CONCLUYENTE` con diagnóstico nulo. Pasaron 19 pruebas, incluidas paridad VAL/inferencia, aumentos exclusivos de TRAIN, exposiciones emparejadas y bloqueo EXTERNAL de Digital Green. [CLI](../../scripts/run_v150_field_experiment.py)

| Artefacto | SHA-256 |
| --- | --- |
| Manifiesto TRAIN | `8802ad08908ae90cb0470965c2a8381506f900a0d34a11079bf0b4d680f0d30f` |
| Manifiesto VAL CAL | `076ccb71a6c8c00b88201c9e61a502dedea03a742a8b9a036b7df00d504fc1ac` |
| Manifiesto VAL DEC | `28c940c6536f2e4cb78587fb50e56f24187de6244ab70d646962b09ebdba51b5` |
| Reporte de comparación | `10103d0f34c9a90f1ce169be0116f8b241a9c9de06b0b9c4a29dfa8be1b9b7fe` |
| Bundle elegido | `9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5` |
| Pesos base | `04598d06bbdb823e4fda99c81c939d597cfe76f153e7056b967b449fa619e0cf` |
| Pesos variante | `1b68bcc2459a4c84a9181e61c6bcde2cbbf0da56c3d917688a988a9720aeee9c` |
| Auditoría de Paikarapur | `0bf16a4316f931c056f11df5d291adc28eac166b3819f4267c94d9f1ea49fc9d` |

Los informes históricos de v1.4.3, el bundle y la evaluación exploratoria anterior se conservaron por sus hashes. G0 sigue propuesto. G1 y G2 permanecen abiertos. El worker real y la política de publicación se mantienen desactivados hasta la evaluación externa independiente y las verificaciones aplicables.
