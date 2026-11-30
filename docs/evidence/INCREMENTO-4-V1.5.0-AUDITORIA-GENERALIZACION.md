# v1.5.0. Auditoría de VAL y del fallo de generalización

**28 de noviembre de 2026.** Se recontó VAL desde la matriz original y se reconstruyeron las predicciones con los pesos congelados. No se repitió el entrenamiento. Digital Green pasó a desarrollo antes de inspeccionar sus puntuaciones. La evaluación externa original, el sello, los pesos y la política de publicación quedan intactos. [Ejecución original](INCREMENTO-4-V1.5.0-CAMPO-EXPERIMENTAL.md) · [Roles de las fuentes](../../ml/manifests/source-roles.v1.5.json)

## VAL DEC. Recuento de 96 fotos

Pérdida ponderada y muestreo balanceado tienen la misma matriz visible. El informe original guardó las celdas y métricas agregadas. Los logits y decisiones por foto se reconstruyeron con los pesos y umbrales guardados, en archivos separados. Ambos candidatos reprodujeron la matriz y el F1 original.

| Clase real | Temprano emitible | Tardío emitible | NO_CONCLUYENTE | Total |
| --- | ---: | ---: | ---: | ---: |
| Tizón temprano | 12 | 2 | 0 | 14 |
| Tizón tardío | 0 | 30 | 0 | 30 |
| Papa sana | 0 | 0 | 39 | 39 |
| Otro cultivo | 0 | 0 | 13 | 13 |
| **Total** | **12** | **32** | **52** | **96** |

Para cada tizón, `precisión = VP / (VP + FP)`, `recall = VP / (VP + FN)` y `F1 = 2·VP / (2·VP + FP + FN)`. El F1 macro es la media sin ponderar de los dos F1. Toda abstención de un tizón verdadero suma un FN de ese tizón. Una abstención en papa sana u otro cultivo es un rechazo correcto, sin VP ni FP para los tizones. Una publicación errónea en una de esas clases es FP del tizón publicado. Clasificar un temprano como tardío cuenta simultáneamente como FN de temprano y FP de tardío.

| Clase | VP | FP | FN | Precisión | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Temprano | 12 | 0 | 2 | 12/12 | 12/14 | 24/26 = 0,9231 |
| Tardío | 30 | 2 | 0 | 30/32 | 30/30 | 60/62 = 0,9677 |

F1 macro `(24/26 + 60/62) / 2 = 381/403 = 0,945409`. Abstención global 52/96. Cobertura de tizones 44/44. Error entre tizones aceptados 2/44. VAL DEC tiene un solo bloque inferido de temprano. El resultado describe ese conjunto y su política seleccionada, con incertidumbre por la escasa diversidad de captura.

## Digital Green. Por qué se abstuvo el modelo

- **Equivalencia nominal.** Se verificaron los 141 registros contra el CSV fijado. Las filas de papa tenían una etiqueta única compatible entre `Early Blight`, `Late Blight` y `Healthy`. Los negativos tenían un cultivo distinto de papa. La coincidencia verifica la taxonomía y el mapeo. La confirmación agronómica sigue sustentada en el anotador original. [Dataset y anotaciones](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images)
- **Preprocesado y orientación.** Las 141 fotos eran JPEG RGB, sin etiqueta EXIF de orientación. No hubo errores de carga ni cambios de dimensiones debidos a orientación. La mediana de tamaño original de los dos tizones fue 750 × 1000 en Digital Green y 1000 × 750 en VAL DEC. Los tensores de Digital Green producidos por las rutas VAL y EXTERNAL fueron idénticos bit a bit en las 141 fotos. Ambas rutas usan orientación EXIF, resize bilineal a 224 × 224 y normalización ImageNet.
- **Decisión.** Con los pesos balanceados congelados y temperatura 0,50, `OTHER_CROP` fue el argmax en las **41/41** fotos de papa, incluidos **18/18** tizones. Las **138** abstenciones del lote se produjeron por clase técnica de rechazo. Hubo **0** abstenciones por confianza inferior al umbral cuando ganaba un tizón. Bajar 0,60 no haría publicables los 18 tizones porque el orden de las puntuaciones no cambiaría.

| Clase real (n) | Argmax | Confianza máxima calibrada mín./med./máx. | Probabilidad mediana de la clase real |
| --- | --- | --- | ---: |
| Temprano (10) | 10 otro cultivo | 0,70827 / 0,99942 / ≈1 | 0,00010 |
| Tardío (8) | 8 otro cultivo | 0,99985 / 0,99994 / ≈1 | 0,00003 |
| Papa sana (23) | 23 otro cultivo | 0,91330 / 0,99995 / ≈1 | <0,00001 |
| Otros cultivos (100) | 97 otro cultivo, 3 temprano | 0,84251 / 0,99997 / ≈1 | 0,99997 |

La revisión confirma un error de clasificación con alta confianza. El encuadre es una hipótesis de generalización a comprobar. El desarrollo concentra acercamientos en los positivos de Tanzania, mientras Digital Green incluye encuadres de plantas y follaje con más fondo. La clase `OTHER_CROP` también está asociada a otra fuente en TRAIN. Los datos actuales no aíslan el efecto del fondo, escala, dispositivo y sitio.

Digital Green y sus derivados se excluyen de futuras evaluaciones independientes. El diagnóstico posterior quedó en `.local/ml-v1.5.0-experiment/audit-run-01/`, con logits, probabilidades y causa por imagen. El SHA-256 de la evaluación original sigue siendo `4029e466097082f1e19728cd07df035bccafa4a5f62361155eb9ee89a1766f51`. El del nuevo resumen forense es `eeb45216b59027e8fd28eac9af9cfa172155a4f408b73e060730759c3233ef69`.

## Holeta y fuentes nuevas

Holeta v2, DOI 10.17632/v4w72bsts5.2, atribuido a Natnael Tilahun, declara CC BY 4.0. El RAR verificado contiene **363 archivos sanos y 67 tardíos**. Los 430 decodifican como imágenes de 256 × 256. Hay **362 sanos únicos por bytes y píxeles**, por un duplicado exacto, y **67 tardíos únicos**. El cribado dHash encontró 26 pares candidatos dentro de sanas y ninguno dentro de tardío al umbral aplicado. Varias parejas sanas muestran la misma hoja con cambios de encuadre. Se conservan para exclusión o agrupamiento en una eventual admisión. Las 67 tardías tienen nombres 449–515 y contienen hojas aisladas en fondo claro. La ficha indica 63, pero los cuatro archivos de diferencia no se explican por corrupción, bytes repetidos ni píxeles idénticos. El conteo para esta revisión se toma del RAR y la causa de la discrepancia editorial sigue sin confirmar. Ni los nombres ni el EXIF aportan grupos de planta o sesión. Holeta queda reservado como complemento potencial, con un sesgo de captura ligado a la clase y sin evaluación. [Depósito de Holeta](https://data.mendeley.com/datasets/v4w72bsts5/2)

| Fuente y rol propuesto | Evidencia y condición |
| --- | --- |
| INRAE, Francia, candidato de desarrollo académico para temprano | Tabla v4 verificada con 545 códigos de papa `ALTESO` (*Alternaria solani*) y 345 `PHYTIN` (*Phytophthora infestans*). El origen registrado es un solo par localidad–campo, con nueve fechas para temprano y cinco para tardío. Mantener todo el campo en una misma partición. El depósito indica CC BY-NC. Falta auditoría de originales y duplicados. La licencia no habilita un uso comercial. [Depósito, etiquetas y términos](https://doi.org/10.57745/D6DVD5) |
| TOM2024, Burkina Faso, candidato de desarrollo para otros cultivos | CC BY 4.0 para tomate, maíz y cebolla. La categoría C ofrece la búsqueda de 25 844 capturas sin procesar. El estudio vincula archivos procesados a originales por el identificador en el nombre. Reservar el archivo original como unidad de linaje y usar metadatos de sitio o sesión si están disponibles. Priorizar hojas de tomate con síntomas que se parezcan a los de papa. Las categorías A procesada y B aumentada no cuentan como nuevas capturas. [Depósito](https://data.mendeley.com/datasets/3d4yg89rtr/1) · [Método](https://doi.org/10.1016/j.dib.2025.111357) · [Portal original](https://ppedmas.org/download_phone_images.php) |
| Paikarapur, India, pre-reserva EXTERNAL | El editor declara CC BY 4.0 y 12 000 JPG de hojas procedentes de cultivos. La revisión usa `Early Leaf Spot` y `Late Leaf Spot`. La ficha no confirma que correspondan a los dos tizones del piloto. Toda la familia queda reservada fuera de TRAIN y VAL mientras se confirma equivalencia, fondo, procedencia y grupos. Por sí sola no cubre otros cultivos. [Depósito original](https://data.mendeley.com/datasets/mwbwbdzz7z/1) |

## Propuesta para la siguiente corrida

1. Fijar el alcance visual según la entrada del sistema y añadir fotos de campo de las cuatro clases con escalas comparables, de primeros planos a plantas con follaje legible. Anotar encuadre y contexto. Contar originales y grupos por clase y fuente. Si se admite Digital Green, usar su lote auditado como desarrollo, asignarlo como familia íntegra a una sola partición y documentar que se utilizó en el análisis previo. Mantener Paikarapur y Holeta fuera del ajuste.
2. Mantener sitios, plantas, sesiones y todos los derivados de una captura en un solo lado de TRAIN, VAL CAL y VAL DEC. Cuando sólo haya bloques conservadores, reportarlos y mantener juntos los casos dudosos. Buscar un VAL DEC con varios bloques de temprano y negativos difíciles de cultivo similar fotografiados en condiciones comparables.
3. Comparar MobileNetV3-Small balanceado como referencia con un candidato que preserve relación de aspecto y use aumentos de escala e iluminación solo en TRAIN. Mantener el mismo inventario, presupuesto y métricas. Medir por clase, fuente y tipo de encuadre. Calibrar en VAL CAL y seleccionar solo con VAL DEC. Digital Green no se usa para reajustar el umbral congelado de la corrida anterior.
4. Pre-reservar una colección de campo de los cuatro estratos bajo custodia ajena a desarrollo, de cualquier región. Paikarapur y Holeta podrían aportar lotes complementarios si pasan la auditoría, con resultados separados por fuente. Faltan cartas de acceso cuando corresponda, un lote completo y grupos verificables. Los límites de aceptación se fijan antes de evaluar. El preflight de EXTERNAL no entrega fotos al equipo que selecciona el modelo.

La CLI experimental ya registra predicciones seleccionadas por foto con SHA-256, logits, probabilidades y causa de abstención. Su compuerta rechaza fuentes retiradas o sin elegibilidad explícita antes de cargar pesos. G0 sigue propuesto. G1 y G2 siguen abiertos. La aplicación permanece en demostración.
