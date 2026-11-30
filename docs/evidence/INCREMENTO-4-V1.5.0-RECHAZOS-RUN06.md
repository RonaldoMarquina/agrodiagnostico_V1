# Run-06 · Falsos diagnósticos y abstención en fotografías de campo

28 de noviembre de 2026. El candidato ampliado pierde recall de los dos tizones en VAL DEC. Se conserva como referencia experimental el proporcional de run-05. El umbral exploratorio 0,45 aplicado a sus mismos pesos evita una publicación de sana y dos confusiones entre tizones, a costa de un temprano correcto. G2 sigue abierto.

## Qué errores se revisaron

Se reprodujeron las decisiones de ambos run-05 desde sus puntuaciones guardadas. La columna «clase» indica que la puntuación más alta correspondió a sana u otro cultivo. La columna «confianza» cuenta los casos en que ganó un tizón pero su puntuación quedó por debajo del umbral. En ambos casos la salida es NO_CONCLUYENTE y cuenta como fallo de recall para la enfermedad verdadera.

| Panel | Modelo original | Temprano, clase / confianza | Tardío, clase / confianza |
| --- | --- | ---: | ---: |
| DEC | Directo | 19 / 0 | 16 / 0 |
| DEC | Proporcional | 12 / 0 | 7 / 0 |
| Campo 84 | Directo | 2 / 0 | 5 / 0 |
| Campo 84 | Proporcional | 2 / 0 | 4 / 2 |

Se revisó una muestra de 19 falsos diagnósticos de ambos brazos, identificados por SHA-256 y etiqueta del publicador. Los ejemplos describen la imagen y la decisión, sin atribuir una causa al modelo. [Índice privado](../../.local/ml-v1.5.0-experiment/run-06-prep/false-examples.json) · [Hoja de revisión](../../.local/ml-v1.5.0-experiment/run-06-prep/false-examples.jpg)

| Ejemplo (prefijo SHA-256) | Etiqueta y observación visual | Decisión del proporcional original |
| --- | --- | --- |
| Cajamarca, 25654c146543 | Papa sana, follaje al sol con sombras y suelo visible | Tardío, 0,987. Subir el umbral a 0,80 todavía publica este error. |
| BARI, b4b774205b5b | Papa sana entre vegetación de tonos amarillos y verdes | Tardío, 0,431. El umbral 0,45 rechaza el caso. |
| Holeta, d5e699f0bf58 | Papa sana, primer plano de una hoja verde | Tardío, 0,484 |
| Tomate de Bangladesh, 0c6227de3212 | Hoja de otro cultivo en primer plano | Temprano, 0,875 |
| Makerere, 09ccc03800e6 | Frijol de campo, hoja ancha | Tardío, 0,525. El directo publicó temprano sobre la misma foto. |

## Admisión y diseño

TRAIN pasó de 919 a **1.009 originales**. Quedaron 221 tempranos, 230 tardíos, 290 sanas y 268 de otros cultivos. Sana incluye Tanzania, Java Central y Digital Green. Otro cultivo incluye Pl@ntNet, Digital Green e iNaturalist. Las 21 fotos adicionales candidatas de Tanzania muestran acercamientos de hojas. Este material amplía sobre todo ese tipo de encuadre. Sigue faltando diversidad de **plantas sanas enteras con suelo, sombras y entorno visible** como las de Cajamarca.

| Fuente de ampliación | Revisadas | Admitidas en TRAIN | Trazabilidad y exclusiones |
| --- | ---: | ---: | --- |
| Tanzania, carpeta healthy, CC BY 4.0 | 21 | 12 en 5 bloques TRAIN existentes | Etiqueta de origen con control visual interno. Fecha EXIF común o ubicación a 1 km como máximo de un bloque conocido. 7 con captura sin resolver o retenida, 1 con superficie oscura ambigua y 1 similar. |
| iNaturalist, fotos de maíz, girasol y tomate | 78 | 78 en 77 bloques observador/día | 29 maíz, 12 girasol y 37 tomate. CC BY, autor, URL de licencia y de foto por archivo. Taxón de grado de investigación y cribado visual de follaje. Panel ya observado, empleado en desarrollo. |

Se comprobaron los seis cruces por pares entre TRAIN, CAL, DEC y Campo 84. Hubo cero coincidencias de SHA-256, bloque conocido y pares con distancia dHash de 64 bits ≤ 6. El cotejo no identifica plantas individuales desconocidas, recortes severos ni todas las tomas relacionadas. En DEC los **80 tempranos proceden de dos bloques**, 66 de un campo de Le Rheu y 14 de Tanzania. En el segundo panel solo hay tres tempranos. [Distribución original de Tanzania](https://zenodo.org/records/8286529) · [Registro privado por archivo](../../.local/ml-v1.5.0-experiment/run-06/admission.json)

Run-06 conserva MobileNetV3-Small ImageNet, ajuste proporcional a 224, semilla 1502026, 80 exposiciones por clase y época con balance entre fuentes y bloques, y volteos en TRAIN. Se hicieron dos épocas de cabeza y cuatro de ajuste fino. Se eligieron temperatura por CAL (212 fotos) y época por DEC con la regla de run-05. Ganó la época 2, temperatura 0,50 y umbral inicial 0,35. Los dos brazos históricos conservaron sus pesos.

Para comparar políticas se fijó antes del nuevo ajuste una tolerancia exploratoria de **cinco puntos porcentuales de recall por tizón** respecto del proporcional histórico. Entre umbrales de 0,25 a 0,95, paso 0,05, se minimizó la media de las tasas de falsos diagnósticos en sanas y otros. El directo y el candidato ampliado quedaron fuera del margen con todos los umbrales. En el proporcional se eligió 0,45 únicamente con DEC. El panel de 84 sirve como contraste descriptivo y ya había sido observado en corridas previas. [Plan y hashes](../../.local/ml-v1.5.0-experiment/run-06/plan.json) · [Épocas y pesos](../../.local/ml-v1.5.0-experiment/run-06/results.json)

## Resultados en las mismas imágenes

La cobertura usa todos los tizones reales como denominador. El error selectivo cuenta una enfermedad publicada como la otra entre los tizones que recibieron diagnóstico. Las dos columnas de falsos diagnósticos incluyen todos los negativos de su estrato. Para cada tizón, F1 = 2 TP / (2 TP + FP + FN), con abstenciones como FN y con los negativos publicados incluidos entre los FP. Se promedian ambos F1.

| VAL DEC | Recall temprano | Recall tardío | Sana publicada | Otro publicado | Cobertura | Error selectivo | Abstención total | F1 macro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 05 directo 0,30 | 50/80 | 53/76 | 20/88 | 5/43 | 121/156 | 18/121 | 141/287 | 0,683 |
| 05 proporcional 0,40 | 55/80 | 56/76 | 21/88 | 9/43 | 137/156 | 26/137 | 120/287 | 0,689 |
| 05 proporcional 0,45 | 54/80 | 56/76 | 20/88 | 9/43 | 134/156 | 24/134 | 124/287 | 0,691 |
| 06 ampliado 0,35 | 47/80 | 53/76 | 22/88 | 10/43 | 142/156 | 42/142 | 113/287 | 0,607 |

En el proporcional, un umbral de 0,80 reduce las sanas publicadas a 5/88 y los otros a 2/43, pero deja solo 37/80 y 43/76 aciertos de temprano y tardío. Esta pérdida excede el margen exploratorio. En la política seleccionada de 0,45 hubo **53 errores entre 163 publicaciones** al incluir tanto negativos como confusiones entre tizones.

| Campo 84 | Recall temprano | Recall tardío | Sana publicada | Otro publicado | Cobertura | Error selectivo | Abstención total | F1 macro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 05 directo 0,30 | 0/3 | 3/9 | 1/22 | 30/50 | 5/12 | 2/5 | 48/84 | 0,200 |
| 05 proporcional 0,40 | 0/3 | 2/9 | 3/22 | 27/50 | 4/12 | 2/4 | 50/84 | 0,111 |
| 05 proporcional 0,45 | 0/3 | 2/9 | 2/22 | 26/50 | 3/12 | 1/3 | 53/84 | 0,118 |
| 06 ampliado 0,35 | 1/3 | 2/9 | 2/22 | 33/50 | 8/12 | 5/8 | 41/84 | 0,121 |

En Tanzania los dos proporcionales originales acertaron 14/14 tempranos y 28/30 tardíos y rechazaron 39/39 sanas. En Le Rheu el recall temprano bajó de 41/66 a 33/66 y los tempranos publicados como tardíos pasaron de 13 a 25. En Cajamarca el recall tardío cayó de 14/30 a 9/30 y los falsos diagnósticos de sana subieron de 18/30 a 20/30. La diferencia entre fuentes limita la interpretación de la métrica agregada. [Matriz por fuente, clase, modelo, política y causa de abstención](INCREMENTO-4-V1.5.0-RUN06-POR-FUENTE.csv) · [Curva completa de umbrales](../../.local/ml-v1.5.0-experiment/run-06/policy-comparison.json)

## Reserva móvil y operación

Se reservó a nivel de familia el depósito v1.0 de Savvakis, Kapetas y Pechlivani, CC BY 4.0. Documenta fotografías tomadas por fitopatólogos con teléfono. Volos aporta plantas de papa sanas en campo y La Palma aporta síntomas abióticos. El total declarado es de 149 fotos y 4.244 anotaciones de hojas. Las 1.383 anotaciones sanas deben vincularse a sus fotografías y sitios antes de fijar un denominador. Faltan los grupos de captura, la revisión de etiquetas mixtas y la deduplicación frente a desarrollo. Esta reserva serviría para estudiar rechazo. Sigue pendiente una reserva móvil con ambos tizones. El nuevo depósito de Mduma y Mtali comparte institución y responsable con la colección tanzana de desarrollo y requiere descartar parentesco de capturas. Lemberge continúa como posible prueba aérea de transferencia. Ninguna de estas reservas se usó para seleccionar o evaluar los modelos. [Fuente móvil Grecia/España](https://zenodo.org/records/18323649) · [Depósito tanzano candidato](https://zenodo.org/records/17553016) · [Reserva aérea](https://zenodo.org/records/10727413)

Configuración local comprobada: `REAL_INFERENCE_AUTHORIZED=false`. Última observación operativa previa: worker real detenido y cero políticas activas. El estado actual de Docker y PostgreSQL queda pendiente de comprobación en vivo. G2 sigue abierto.

## Reproducción y custodia

Con el entorno ML y el inventario privado preparados, `scripts/compare_v150_rejection.py` materializa TRAIN, verifica las particiones y ejecuta una corrida en un directorio nuevo. `scripts/report_v150_rejection.py` reproduce ambas políticas originales y calcula la curva a partir de los recibos privados. El SHA-256 histórico de resultados run-05 sigue siendo `1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`. En run-06, SHA-256 de pesos `6249bec27460bbb34d2271c12898ed34bfa04c5180f3ea6a9ab2013116880181`, de TRAIN `162c3eb52fb52a524e4e52cafc3a2f481652ac9774b682df342cab473b34aff8` y de comparación `578b364e60298627f305d3bbbbcd61bce494d526d0303c070a5379e6d4ee090a`.
