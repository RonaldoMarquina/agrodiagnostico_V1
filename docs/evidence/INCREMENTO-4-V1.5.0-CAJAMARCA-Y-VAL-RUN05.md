# Auditoría de Cajamarca y comparación de campo run-05

28 de noviembre de 2026. Uso académico local. G2 sigue abierto. Los dos candidatos nuevos fallaron en rechazo de sanas y otros cultivos. La comparación usa el plan privado de `run-05-heldout` y conserva las predicciones y los parámetros históricos de run-02, run-03 y run-04.

## Auditoría de errores

Se reconciliaron en SHA-256 e identificador las predicciones guardadas de run-03 con la carpeta y etiqueta de origen de Cajamarca. Se revisaron las 35/35 sanas publicadas como tardío y las primeras 24/183 abstenciones de tardío ordenadas por SHA-256, sin elegirlas por confianza. Las hojas de revisión privadas enlazan foto, etiqueta, puntuaciones, motivo de abstención, encuadre y vecino por dHash en las **934 fotos realmente usadas por run-03**. La revisión es de procedencia y calidad visual. El depósito carece de confirmación etiológica por imagen. Se conservaron todas las etiquetas del editor. [Fuente de Cajamarca](https://data.mendeley.com/datasets/kh8xjh2zyh/1)

- **Sanas publicadas.** En 21/35 predomina un encuadre con varias hojas y entorno apreciable. Se observan suelo expuesto, sombras duras y hojas superpuestas en varios ejemplos. En las 35 la clase técnica ganadora fue tardío, con confianza de 0,752 a 0,997 y mediana 0,897. Las fotos 79 y 84 presentan una composición muy similar. También la 63 y la 62. Sus huellas difieren. Sin bitácora de captura, el número de plantas detrás de esos cuatro errores es desconocido. [Revisión privada de las 35 sanas](../../.local/ml-v1.5.0-experiment/campo-05-audit/healthy-errors-review.json)
- **Tardíos rechazados.** En los 183, el argmax fue una clase de rechazo en **98** y un tizón por debajo del umbral en **85**. En la muestra, 17/24 tienen varias hojas y bastante entorno. La foto 20 asignó 0,351 a tardío como máximo. En la 204, con manchas visibles, dominó sana (0,924). En la 93, de encuadre amplio, dominó otro cultivo (0,939). Estos dos últimos casos seguirían rechazándose aunque se bajara el umbral de confianza. [Revisión privada de los 24 tardíos](../../.local/ml-v1.5.0-experiment/campo-05-audit/late-rejected-review.json)
- **Iluminación y detalle.** En gris a 128×128, la mediana de luminancia fue 123,89/255 para las 35 sanas mal publicadas y 137,96 para las 61 rechazadas correctamente. En tardío fue 147,04 en las 183 abstenciones y 146,97 en los 36 aciertos. El contraste mediano en esos dos grupos tardíos fue 37,41 y 37,31. El brillo global por sí solo ofrece poca separación en los tardíos de esta campaña.
- **Similitud con TRAIN.** La distancia mínima al vecino por dHash de 64 bits estuvo entre 14 y 21 para las 35 sanas (mediana 19) y entre 16 y 20 para los 24 tardíos (mediana 18), por encima del corte de auditoría de 6. Este cotejo caracteriza composición global y copias próximas. Recortes y cambios de punto de vista pueden superar el corte. En las hojas de muestra de TRAIN se ven tanto acercamientos que llenan el cuadro con una lámina como vistas de planta entera. La escala del síntoma, las sombras y el fondo son hipótesis pendientes de una prueba con capturas pareadas.

## Desarrollo por fuente

TRAIN de run-04. Las celdas indican fotos/bloques del manifiesto. La revisión de encuadres tomó las dos primeras fotos por SHA-256 de cada combinación fuente-clase presente, 28 en total. Describe esos ejemplos, sin estimar la frecuencia del fondo en toda la colección. [Índice privado de las muestras](../../.local/ml-v1.5.0-experiment/campo-05-audit/train-frames.json)

| Fuente | Temprano | Tardío | Sana | Otro | Encuadres observados y límites del bloque |
| --- | ---: | ---: | ---: | ---: | --- |
| Tanzania | 211/1 | 145/5 | 180/7 | 0 | Primeros planos de hoja, lesiones y nervaduras ocupando gran parte de la imagen. Bloques aproximados por ubicación y fecha. |
| INRAE | 66/10 | 16/1 | 19/1 | 0 | Hojas en vegetación real, con entorno y distancias variables. Los identificadores del manifiesto mezclan el bloque general y jornadas. El cruce de los 101 nombres con el TSV los sitúa en **un campo, nueve jornadas**, sin ID de planta. |
| Java Central | 0 | 77/1 | 75/1 | 0 | Hojas individuales en primer plano, a veces con mano o fondo desenfocado. Una campaña conservadora. |
| Digital Green | 10/1 | 8/1 | 23/1 | 100/1 | Imágenes verticales de planta y entorno, con variación de distancia. Bloque de procedencia sin sesión demostrada. |
| CCMT Ghana | 0 | 0 | 0 | 163/1 | En las muestras revisadas, primeros planos de hoja alargada. Un solo bloque de fuente. |
| Pl@ntNet | 0 | 0 | 0 | 90/64 | Plantas entre otras hojas y sobre suelo. Observaciones agrupadas por vínculos conocidos. |

La fuente y la clase están asociadas en TRAIN. Una regla descriptiva que asignase a cada foto la clase mayoritaria de su propia fuente acertaría **707/1.183** frente a **353/1.183** para la clase mayoritaria global. En el TRAIN anterior de run-03 los conteos fueron 510/934 y 253/934. Estas cifras describen la composición del lote. No demuestran que la red identifique la fuente. La concentración de 211 tempranos de Tanzania en un bloque limita la diversidad efectiva de TRAIN.

## Nueva VAL y comparación

Se apartaron del nuevo TRAIN todo INRAE y todo CCMT Ghana. Dos candidatos nuevos comenzaron desde el mismo ImageNet oficial. Recibieron las mismas **919 fotos** de TRAIN. La VAL CAL conservó 212 fotos. Para VAL DEC se mantuvieron las 96 anteriores, se añadieron las 101 de INRAE y, por orden SHA-256 con prefijo fijo, 30 otros de Ghana y 30 tardíos y 30 sanas de Cajamarca. La campaña completa de Cajamarca queda registrada como desarrollo. No se usaron sus predicciones para escoger esas 60 imágenes.

| Partición | Temprano | Tardío | Sana | Otro | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| TRAIN nuevo | 221 | 230 | 278 | 190 | 919 |
| VAL CAL | 15 | 108 | 74 | 15 | 212 |
| VAL DEC nueva | 80 | 76 | 88 | 43 | 287 |

Los 80 tempranos de VAL DEC proceden de dos fuentes y dos bloques conservadores, 14 de Tanzania y 66 de Le Rheu. Se cotejaron bloque, SHA-256 y dHash frente a TRAIN y VAL CAL. Ninguna foto seleccionada cruzó el corte perceptual de 6. Cada campo completo con captura incierta queda en una sola partición de la nueva comparación. Los 80 tempranos amplían la cobertura visual, aunque 66 provienen del mismo campo. Los modelos históricos que vieron filas de INRAE o Ghana en TRAIN solo se comparan en la VAL común de 84.

**Hipótesis experimental.** Con igual MobileNetV3-Small, semilla 1502026, exposiciones balanceadas 80×4 por época, volteos, dos épocas de cabeza y cuatro de ajuste fino, se varió únicamente la transformación geométrica de entrada. El redimensionado directo deforma las imágenes rectangulares. El ajuste proporcional con relleno conserva la forma de hojas y lesiones y puede reducir el área útil de la foto. La temperatura se eligió en CAL. Época y umbral se eligieron por separado para cada brazo en DEC mediante la regla previa. Las diferencias medidas incluyen esa selección de políticas. En las dos variantes ganó la época 2 y temperatura 0,50.

| Verdad VAL DEC | Directo, predicciones temprano/tardío/abstención | Proporcional, predicciones temprano/tardío/abstención | Recall directo → proporcional | Cobertura directa → proporcional |
| --- | --- | --- | --- | --- |
| Temprano | 50/11/19 | 55/13/12 | 50/80 → 55/80 | 61/80 → 68/80 |
| Tardío | 7/53/16 | 13/56/7 | 53/76 → 56/76 | 60/76 → 69/76 |
| Sana | 1/19/68 | 2/19/67 | Rechazo 68/88 → 67/88 | Publicaciones erróneas 20/88 → 21/88 |
| Otro | 4/1/38 | 4/5/34 | Rechazo 38/43 → 34/43 | Publicaciones erróneas 5/43 → 9/43 |

Directo (umbral 0,30) obtuvo F1 macro 0,6834, cobertura de tizones 121/156, error selectivo 18/121 y abstenciones 141/287. Proporcional (umbral 0,40) obtuvo F1 macro **0,6885**, cobertura **137/156**, error selectivo **26/137** y abstenciones **120/287**. En temprano de INRAE mejoró de 37/66 a 41/66. La regla de desarrollo seleccionó el proporcional. Ambos incumplieron los límites de aceptación. El error selectivo anterior usa los casos de tizón publicados. Entre todas las publicaciones, incluyendo los falsos diagnósticos de sanas y otros, hubo 43/146 errores con directo y 56/167 con proporcional.

| VAL común de 84 | Recall temprano | Recall tardío | Sanas publicadas | Otros publicados | Abstenciones | F1 macro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| run-02 | 0/3 | 3/9 | 6/22 | 23/50 | 51/84 | 0,1579 |
| run-03 | 0/3 | 3/9 | 0/22 | 11/50 | 69/84 | 0,2143 |
| run-04 | 0/3 | 3/9 | 0/22 | 15/50 | 65/84 | 0,2000 |
| run-05 directo | 0/3 | 3/9 | 1/22 | 30/50 | 48/84 | 0,2000 |
| run-05 proporcional | 0/3 | 2/9 | 3/22 | 27/50 | 50/84 | 0,1111 |

Este panel de 84 se mantuvo fuera de selección. Entre corridas también cambió TRAIN al retener campos completos. La pequeña ventaja de F1 del proporcional en DEC no se reprodujo en el panel de 84. La evidencia favorece conservar el modo demostración.

## Reserva independiente

Se descargó y fijó la distribución v1 CC BY 4.0 de Wieme et al., Lemberge, Bélgica. Los dos ZIP coinciden con sus checksums publicados. Se cruzaron 7.660 miembros JPG con etiqueta, parcela, vuelo e imagen madre del CSV y se guardó su SHA-256. Hubo cero coincidencias exactas con los manifiestos cotejados de desarrollo y el panel de 394. La fuente completa queda en custodia separada, fuera de TRAIN, calibración, selección e inferencia. [Depósito y descripción de adquisición](https://zenodo.org/records/10727413)

| Campaña | Parches con Alternaria | Parches sin Alternaria | Vuelos con positivos | Imágenes madre con positivos |
| --- | ---: | ---: | ---: | ---: |
| 2019 | 2.795 | 1.708 | 3 | 354 |
| 2022 | 1.027 | 2.130 | 4 | 187 |

Son parches de 256×256 de una cámara aérea modificada. Permiten diseñar una prueba específica de transferencia para temprano. La etiqueta 0 expresa ausencia de Alternaria y no acredita papa sana. Antes de evaluar falta revisar duplicados visuales, agrupar por vuelo/parcela e imagen madre y fijar un protocolo para ese tipo de entrada. Para el uso del producto sigue faltando un panel independiente de fotos móviles con ambos tizones, sanas y otros cultivos.

## Reproducción

La auditoría usa `scripts/audit_v150_cajamarca_errors.py`. La comparación usa `scripts/compare_v150_heldout_field.py` y escribe en un directorio privado nuevo. La planificación precede al ajuste. Las huellas del plan, predicciones, pesos y resultados quedan junto a los manifiestos. SHA-256 de VAL DEC `ba51777e223cf156266de2a7f96cf983bc3324db6584d472fa17b208bc7b59ea` y de resultados `1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`. [Plan privado](../../.local/ml-v1.5.0-experiment/run-05-heldout/plan.json) · [Resultados por época](../../.local/ml-v1.5.0-experiment/run-05-heldout/results.json)
