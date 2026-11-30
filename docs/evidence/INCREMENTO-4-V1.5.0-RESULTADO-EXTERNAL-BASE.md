# Evaluación externa exploratoria del candidato base v1.5.0

El 28 de noviembre de 2026 se completó un único intento sobre las 249 imágenes del panel académico, con 249 predicciones persistidas y cero fallos técnicos. **El candidato incumplió los ocho criterios exploratorios. G2 permanece abierto.** El resultado queda como evidencia experimental. El worker real y la política de publicación permanecen inactivos.

## Alcance, licencia y sello

El responsable autorizó esta prueba académica local con el bundle experimental congelado. El catálogo de INRAE declara `CC-BY-NC` para `S.tuberosum_Multi_Cla_Field_Leaves` v4.0, de Lydia Bousset-Vaslin, DOI `10.57745/D6DVD5`. La revisión contrastó los términos del catálogo con los de Creative Commons y verificó que el registro público v4.0 incluía el ZIP exacto, ID 658429, sin restricción por archivo o términos de acceso adicionales. El uso realizado fue evaluación académica local, sin finalidad de ventaja comercial o compensación monetaria, sin entrenamiento ni difusión de fotografías. El término NC se registró con su denominación publicada. El preprocesado transforma las fotos solo en memoria. [Catálogo y términos del depósito](https://entrepot.recherche.data.gouv.fr/dataset.xhtml?persistentId=doi%3A10.57745%2FD6DVD5) · [Creative Commons sobre la cláusula no comercial](https://creativecommons.org/faq/#does-my-use-violate-the-noncommercial-clause-of-the-licenses)

El sello limita el permiso a este panel y candidato. Java Central y CCMT conservan la evidencia CC BY 4.0 y su atribución por archivo. Antes de inferir se verificaron los SHA-256 de las 249 fotos, los tres manifiestos congelados de TRAIN/VAL y el bundle con sus pesos. Se decodificaron las 249 fotos y se recalculó el dHash de 64 bits. Hubo cero cruces exactos, cero pares detectados a distancia de Hamming ≤ 6 dentro del panel o frente a los 1 075 registros de desarrollo y cero cruces de ámbito de fuente o ID de bloque con esos manifiestos. La huella visual tiene alcance limitado para detectar recortes o reencuadres. La preparación contrastó además los índices históricos conservados. [Expediente de procedencia y preflight](INCREMENTO-4-V1.5.0-PREPARACION-EXTERNAL-BASE.md)

| Evidencia | SHA-256 |
| --- | --- |
| Sello `seal.json` | `574a38ef61d05468e6d8cc74244b3385ddb75fd841fd89ea56f9c932485a1444` |
| Panel `candidate-panel.json` | `3ba135204008db404db1d98cdf85eeb9e5e8d444a2fefa096603530e90569ad1` |
| Bundle `run-02/bundle.json` | `9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5` |
| Pesos `run-02/base.safetensors` | `04598d06bbdb823e4fda99c81c939d597cfe76f153e7056b967b449fa619e0cf` |
| Inicio `attempt.json` | `97749364db1766dc1a1ee8de5b263a32597eb62eaf354fd413944efe2ebc940c` |
| Predicciones `predictions.jsonl` | `ab0fcb42a2ed2adac51b395a16609e9ce3f21e113d4180c73ec93bebc23cf907` |
| Reporte `evaluation.json` | `dcf812f5621fd490395dacd492fa558c38b0dce488b881749f4564c0d3662035` |

El protocolo del sello es `v1.5.0-exploratory-base-249`. Fija temperatura **0,50**, umbral **0,50**, mapa de cuatro clases técnicas y receta `DIRECT_RESIZE_224`. Los recibos están en `.local/ml-v1.5.0-experiment/external-base-preflight/sealed-academic-v1/`, con los logits, probabilidades, motivos de abstención, desglose por fuente y jornadas. La ejecución comenzó a las 01:20:02 y terminó a las 01:20:14 en America/Lima. Usó cuatro hilos en CPU. La mediana fue **30,98 ms** y el p95 **168,29 ms** por imagen, desde lectura y preprocesado hasta construir la predicción. El RSS máximo del proceso fue **558,5 MiB**. Son medidas locales de la CLI y quedan fuera de la medición del flujo de aplicación de extremo a extremo.

## Matriz visible completa

Cada fila muestra la etiqueta de referencia. Las columnas temprano y tardío son las emisiones que habría producido el candidato dentro de la evaluación privada.

| Fuente y estrato verdadero | Temprano | Tardío | NO_CONCLUYENTE | Fallo técnico | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| INRAE · tizón temprano | 14 | 12 | 23 | 0 | 49 |
| Java Central · tizón tardío | 0 | 24 | 26 | 0 | 50 |
| Java Central · papa sana | 3 | 9 | 38 | 0 | 50 |
| CCMT Ghana · otros cultivos | 7 | 1 | 92 | 0 | 100 |
| **Total** | **24** | **46** | **179** | **0** | **249** |

Entre los negativos de Ghana, se publicaron como tizón **5/87** fotos de maíz (4 temprano, 1 tardío) y **3/13** de tomate (3 temprano). Hubo **82/87** y **10/13** abstenciones, respectivamente. De los 179 `NO_CONCLUYENTE`, 170 correspondieron al argmax de una clase técnica de rechazo y 9 a una confianza por debajo del umbral. En los dos tizones hubo 49 falsos negativos por abstención, 23 temprano y 26 tardío. Los otros 12 falsos negativos de temprano fueron publicaciones como tardío. En las nueve jornadas de INRAE el recall observado pasó de 0/1 a 3/6. El reporte privado conserva las nueve filas con sus denominadores y el código anónimo de cada jornada.

## Criterios del sello y resultados

| Criterio | Resultado | Límite previo | Decisión |
| --- | --- | --- | --- |
| F1 macro de los dos tizones | **0,4418** | ≥ 0,75 | Incumple |
| Recall temprano | **14/49 (28,57 %)** | ≥ 38/49 | Incumple |
| Recall tardío | **24/50 (48,00 %)** | ≥ 38/50 | Incumple |
| Cobertura entre ambos tizones | **50/99 (50,51 %)** | ≥ 70/99 | Incumple |
| Error selectivo entre ambos tizones | **12/50 (24,00 %)** | ≤ 10 % | Incumple |
| Papa sana publicada como tizón | **12/50 (24,00 %)** | ≤ 5/50 | Incumple |
| Papa sana como `NO_CONCLUYENTE` | **38/50 (76,00 %)** | ≥ 45/50 | Incumple |
| Otro cultivo publicado como tizón | **8/100 (8,00 %)** | ≤ 5/100 | Incumple |

El F1 temprano fue **28/73 = 0,3836**, con 14 VP, 10 FP y 35 FN. El F1 tardío fue **48/96 = 0,5000**, con 24 VP, 22 FP y 26 FN. Cada F1 usa `2 × VP / (2 × VP + FP + FN)` y el macro es la media de ambos. La precisión fue **14/24** temprano y **24/46** tardío. La abstención global fue **179/249 (71,89 %)**. El Brier técnico multiclase fue **0,6096** y el ECE técnico de 10 intervalos, **0,2534**, ambos calculados sobre 249 originales.

La unidad observada fue el archivo. Las 49 imágenes de temprano proceden de nueve jornadas del mismo campo, con plantas desconocidas. Las 200 imágenes de Java Central y Ghana carecen de identificadores verificables de planta, parcela o sesión. Los estratos y las fuentes están asociados, y los 13 negativos de tomate tienen un denominador pequeño. Los porcentajes describen el panel y no estiman el rendimiento por planta o en otros campos. La etiqueta tardía de Java Central sigue siendo la referencia visual de los autores.

Digital Green permanece en desarrollo con su evaluación histórica intacta. Las tres familias de este panel quedan registradas con el sello consumido y fuera de otra evaluación independiente. Se conservaron los pesos, la calibración, el umbral y el preprocesado. La evaluación usó solo el proceso local de experimentación y no realizó cambios en los servicios ni en la política.
