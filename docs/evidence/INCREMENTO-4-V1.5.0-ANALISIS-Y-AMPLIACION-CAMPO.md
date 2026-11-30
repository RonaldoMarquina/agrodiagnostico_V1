# v1.5.0. Análisis del panel observado y ampliación de TRAIN

Revisión del 28 de noviembre de 2026, America/Lima. El bundle base de `run-02` y su evaluación de 249 fotos quedan como referencia histórica. El panel pasa a **desarrollo para análisis de errores**. Los 249 originales quedan excluidos de TRAIN, VAL y futuras evaluaciones independientes. Digital Green sigue en desarrollo. G2 y G3 están abiertos, con worker real y publicación inactivos. [Evaluación histórica](INCREMENTO-4-V1.5.0-RESULTADO-EXTERNAL-BASE.md) · [Registro de roles](../../ml/manifests/source-roles.v1.5.json)

## Auditoría de los errores guardados

El cruce verificó SHA-256, orden, etiquetas de origen y predicción persistida de las 249 fotos. Para Java Central, se cotejaron el ID, el SHA-256 del editor y la carpeta exacta. Para temprano de INRAE, se verificaron el registro `Alt` y el código `ALTESO`. Se revisaron visualmente las 12 sanas emitidas como tizón, los 12 tempranos emitidos como tardío, los ocho negativos de otros cultivos emitidos como tizón y una muestra determinista de ocho controles por resultado restante. El examen fue interno y visual. Las etiquetas de origen conservan su alcance, especialmente la referencia visual de los autores de Java Central. No se volvió a inferir sobre el panel.

| Fuente y clase | Error o abstención | Observación comprobada |
| --- | --- | --- |
| INRAE · temprano, 3456 × 3456 | 12/49 como tardío y 23/49 abstenciones | Las confusiones abarcan una lesión pequeña o marginal, varios puntos y daño extenso. En 12 confusiones la mediana de la varianza de bordes fue ≈533, frente a ≈866 en 14 aciertos. Esa medida combina la textura de la hoja y el fondo y no demuestra desenfoque ni una causa del error. |
| Java Central · tardío, 1500 × 1500 | 0/50 como temprano, 26/50 abstenciones | Hay primeros planos de lesiones marrones tanto en aciertos como en abstenciones. Varias abstenciones muestran follaje con más de una hoja. La mediana de luminancia fue 144,6 en abstenciones y 140,6 en aciertos, sobre 255. |
| Java Central · sana, 1500 × 1500 | 3/50 como temprano, 9/50 como tardío y 38/50 abstenciones | Las 12 pertenecen a `Healthy` según la procedencia y cruzan los tres prefijos de fecha admitidos, 3/20, 4/14 y 5/16. El examen no identificó un rasgo inequívoco que justificara reclasificar ninguna. La luminancia mediana fue 132,5 en errores y 132,8 en rechazos. Hay brillo, sombra, ángulos oblicuos y hojas muy próximas al encuadre en ambos grupos. |
| CCMT Ghana · maíz y tomate, 400 × 400 | 5/87 maíces y 3/13 tomates como tizón | En los errores de maíz hay estrías, punteado o tejido seco visible. Hay hojas verdes o con amarilleo en los errores de tomate. También se rechazaron correctamente imágenes con manchas y con venas o bordes visibles. |

La luminancia se midió en gris tras orientar por EXIF y reducir a 224 × 224. Se calculó varianza de bordes como descriptor de contraste local. Son estadísticas descriptivas por resultado, sin tratar fotos del mismo campo o de grupos desconocidos como observaciones independientes. Tamaño y fuente están asociados al estrato. Las fotos del panel son cuadradas, así que el ajuste de relación de aspecto no habría cambiado su geometría. El efecto de reducir el detalle hasta 224 × 224, la iluminación y el tamaño de la lesión permanecen como hipótesis.

### Los 12 casos de papa sana

| Caso y prefijo SHA-256 | Salida y puntuación guardada | Observación visual |
| --- | --- | --- |
| HP01 `a6c9979122` | Tardío, 0,719 | Hoja dominante, nervaduras marcadas, suelo y lámina en el fondo. |
| HP02 `0744a7722d` | Tardío, 0,565 | Primer plano de hoja verde y textura visible. |
| HP03 `8c0950f1b1` | Tardío, 0,774 | Luz lateral intensa, hojas superpuestas y sombras. |
| HP04 `4fa56dc9a9` | Tardío, 0,604 | Encuadre más abierto con varias hojas enfocadas. |
| HP05 `bfdfcc34ec` | Temprano, 0,736 | Primer plano de nervaduras marcadas y brillo sobre la lámina. |
| HP06 `e03971191d` | Tardío, 0,741 | Dos zonas de brillo en la misma hoja, follaje alrededor. |
| HP07 `6d952e978d` | Tardío, 0,700 | Hoja oblicua, verde claro y fondo desenfocado. |
| HP08 `b25e6c518c` | Temprano, 0,779 | Primer plano con reflejos fríos y textura marcada. |
| HP09 `4267f02b1f` | Temprano, 0,549 | Hoja verde iluminada con suelo visible detrás. |
| HP10 `ae6b78ea04` | Tardío, 0,552 | Hoja de tamaño medio con suelo y lámina de cultivo en segundo plano. |
| HP11 `8e954e1ee5` | Tardío, 0,786 | Hoja recortada por el encuadre, venas claras y fondo de follaje. |
| HP12 `3604d923b8` | Tardío, 0,614 | Hoja cercana recortada por el borde, varias hojas detrás. |

Controles ilustrativos. HR20 `03e55dc8b6` y HR36 `18d44b8edd` también muestran textura y hojas próximas, con rechazo correcto. EL04 `d21a5f6a90` fue un temprano registrado por INRAE con puntos pequeños y salida tardío de 0,978. EL10 `7fe7aada91` muestra daño mucho más extendido, también emitido como tardío. EC07 `3403281d06` muestra puntos pequeños y fue temprano correcto. LR23 `1333aad5d5` y LC22 `197fb44195` muestran ambos un primer plano con tejido marrón, uno abstuvo y otro acertó tardío. Estos ejemplos documentan diferencias y contraejemplos sin atribuir causalidad ni corregir la etiqueta agronómica.

Los registros con SHA-256 completo, las estadísticas y las hojas de contacto quedan en custodia privada, bajo `.local/ml-v1.5.0-experiment/run-03-prep/`. Las fotos de terceros permanecen fuera de Git y los resultados almacenados de la evaluación no se modificaron.

## Diseño fijado antes de entrenar

Se conservaron MobileNetV3-Small, inicialización oficial ImageNet, receta RGB 224 × 224 con orientación EXIF y normalización ImageNet, seis épocas, dos de cabeza y cuatro de ajuste parcial, semilla 1502026, lotes 32, cuatro hilos y 80 exposiciones por clase y época. El volteo se aplica solo en TRAIN. El muestreo reparte cada clase aproximadamente por igual entre sus fuentes y luego entre los bloques de esa fuente. Se fijó la comparación sobre los mismos manifiestos de **212 VAL CAL y 96 VAL DEC**, byte por byte. Temperatura se ajusta en VAL CAL y época y umbral se eligen en VAL DEC con las referencias de cobertura, error selectivo, mínimos de recall y rechazo, F1 y ECE de la corrida previa.

La decisión comparativa conserva la referencia si el nuevo candidato incumple alguna referencia VAL, aumenta las emisiones de sana u otro cultivo, reduce el recall de un tizón o empeora el error selectivo o el F1 macro. La elección se limita a la comparación técnica de desarrollo. VAL CAL y VAL DEC han sido usadas para selección en corridas previas, temprano conserva un solo bloque en VAL DEC y hay 13 negativos de otros cultivos.

| Fuente TRAIN | Temprano | Tardío | Sana | Otro cultivo |
| --- | ---: | ---: | ---: | ---: |
| Tanzania | 211 | 145 | 180 | 0 |
| Digital Green | 10 | 8 | 23 | 100 |
| Pl@ntNet | 0 | 0 | 0 | 90 |
| INRAE, nuevos originales | 17 | 16 | 19 | 0 |
| Java Central, nuevos originales | 0 | 27 | 25 | 0 |
| CCMT Ghana, nuevos originales | 0 | 0 | 0 | 63 |
| **Total** | **238** | **196** | **247** | **253** |

Se cribaron 259 candidatos y se admitieron 167 para TRAIN. Las exclusiones fueron 64 por contexto controlado o no verificable, 19 por rasgo o foco insuficiente, seis por descarga o integridad y tres por vistas posiblemente vinculadas. Los nuevos estratos tienen primeros planos y tomas con follaje circundante en proporciones distintas. En temprano la revisión interna consignó 12 primeros planos / 5 de contexto, en tardío 28/15, en sana 21/23 y en otro cultivo 59/4. Ghana aporta 56 maíces y 7 tomates. Es una ampliación de contextos, con desequilibrio residual en encuadre y especie.

INRAE aporta originales inéditos de las tres etiquetas `Alt / ALTESO`, `Mil / PHYTIN` y `Syl` seleccionados de un mismo campo en cinco jornadas donde están representadas las tres clases. Se usaron los términos no comerciales publicados para el entrenamiento académico privado de estos originales, con atribución a Lydia Bousset-Vaslin. No se usó ninguno de los 249 archivos observados. El bloque de campo se mantiene íntegro en TRAIN. Java y Ghana, CC BY 4.0, aportaron originales del mismo depósito con grupos de captura desconocidos. Cada fuente se mantuvo como un solo bloque TRAIN, con los archivos del panel observado excluidos por SHA-256 y dHash. [INRAE y términos](https://entrepot.recherche.data.gouv.fr/dataset.xhtml?persistentId=doi%3A10.57745%2FD6DVD5) · [Java Central](https://data.mendeley.com/datasets/ptz377bwb8/1) · [CCMT Ghana](https://data.mendeley.com/datasets/bwh3zbpkpv/1)

El preflight y el validador comprobaron los SHA-256 y coincidencias visuales dHash a distancia de Hamming ≤ 6 frente a TRAIN/VAL original, el panel observado y las nuevas adiciones. La verificación no permite inferir independencia por planta ni detectar todos los reencuadres. Los manifiestos conservan procedencia, evidencia de licencia, región sin coordenadas precisas, decisiones, motivo y bloque.

## Reserva externa para el siguiente candidato

- **Kharagpur, Zenodo v1** `10.5281/zenodo.22059910`. Reservada de forma lógica por familia completa. Los metadatos oficiales DataCite confirman CC BY 4.0. El depósito anuncia 1 561 fotos de campo. El estudio distingue sana, tizón tardío inicial y avanzado, con anotación a nivel de hoja, dos jornadas y un solo campo. Antes de admitir una foto se requiere confirmar que su etiqueta sirve para clasificación de imagen completa y revisar archivos y duplicados. La etapa inicial de tizón tardío nunca acredita tizón temprano. [Depósito](https://zenodo.org/records/22059910) · [Metadatos de licencia](https://api.datacite.org/dois/10.5281/zenodo.22059910) · [Método de los autores](https://doi.org/10.1080/23311932.2026.2752632)
- **Tomate de campo de Bangladesh, Mendeley v1** `10.17632/rnbsw72zb5.1`. Reservada de forma lógica para negativos. La licencia publicada es CC BY 4.0. Se informan 1 028 rutas en la descripción general y se conservan como cifra editorial hasta reconciliar las carpetas y anotaciones. Para este estrato importa la especie verificable. El inventario por captura todavía no está disponible. [Depósito original](https://data.mendeley.com/datasets/rnbsw72zb5/1)
- **PLD de Okara, Kaggle v1**, quedó reservado como candidato para temprano, pendiente de derechos. El estudio original describe capturas de campo de los tres estratos de papa y apunta a un depósito distinto. Los metadatos de Kaggle, SHA-256 `f416f54e6805ebcb5dbba0ec11bb85dc3ca66c040d4d515a0606a33ea2d10596`, identifican a Rizwan Saeed como depositante y declaran `Database: Open Database, Contents: Database Contents`. Falta vincular los derechos de imagen de esa copia con el depósito original y distinguir capturas independientes de recortes o cuadros del mismo vídeo. [Método y depósito citado por los autores](https://www.mdpi.com/2079-9292/10/17/2064) · [Metadatos de la distribución candidata](https://www.kaggle.com/api/v1/datasets/view/rizwan123456789/potato-disease-leaf-datasetpld) · [Términos de contenidos](https://opendatacommons.org/licenses/dbcl/1-0/)

La reserva se hizo con metadatos y la literatura de los autores. Sigue pendiente cubrir tizón temprano con una fuente independiente viable. No se montaron fotos de las fuentes reservadas ni se usaron para escoger pesos, calibración o umbral.

## Comparación en VAL DEC común

Se reconstruyó la referencia a partir de sus logits guardados y su configuración congelada de época 4. El candidato ampliado seleccionó la época 6 con temperatura 0,50 y umbral 0,75. Los dos excluyen diagnósticos para sana y otro cultivo cuando ganan esas clases técnicas. Se muestran los resultados visibles.

| Métrica en VAL DEC | Referencia `run-02` | Ampliado `run-03` |
| --- | ---: | ---: |
| F1 macro de ambos tizones | 0,9454 | **0,9552** |
| F1 temprano / tardío | 0,9231 / 0,9677 | 0,9630 / 0,9474 |
| Recall temprano | 12/14 | **13/14** |
| Recall tardío | **30/30** | 27/30 |
| Cobertura entre los 44 tizones | **44/44** | 40/44 |
| Error selectivo entre los emitidos | 2/44 | **0/40** |
| Sanas emitidas como tizón | 0/39 | 0/39 |
| Otros cultivos emitidos como tizón | 0/13 | 0/13 |
| Abstenciones globales | 52/96 | 56/96 |
| ECE técnico en 96 fotos | 0,0213 | 0,0387 |
| Brier técnico multiclase en 96 fotos | 0,0503 | 0,0653 |

| Verdad de referencia | Base temprano | Base tardío | Base NO_CONCLUYENTE | Ampliado temprano | Ampliado tardío | Ampliado NO_CONCLUYENTE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tizón temprano (14) | 12 | 2 | 0 | 13 | 0 | 1 |
| Tizón tardío (30) | 0 | 30 | 0 | 0 | 27 | 3 |
| Papa sana (39) | 0 | 0 | 39 | 0 | 0 | 39 |
| Otro cultivo (13) | 0 | 0 | 13 | 0 | 0 | 13 |

Los tres tardíos perdidos por el candidato ampliado se abstuvieron. Uno tuvo argmax tardío de 0,556, otro argmax temprano de 0,388 y el tercero argmax de papa sana de 0,661. Los tres cuentan como falsos negativos. El temprano abstuvo con argmax tardío de 0,704. La temperatura y el umbral seleccionados se conservaron. Como comprobación descriptiva sobre los logits de la misma VAL, con el umbral 0,50 de la referencia el ampliado habría acertado 28/30 tardíos y emitido un negativo de otro cultivo (1/13). Ese punto no satisface el límite de 5 % para otro cultivo.

**Decisión: conservar la referencia histórica.** La ampliación cumplió las referencias numéricas de esta VAL reutilizada y redujo las confusiones publicables, a costa de una pérdida de recall tardío y de cobertura. La regla previa retiene la referencia ante la pérdida de recall de cualquiera de los tizones. El candidato ampliado queda reproducible y limitado al ámbito académico local no comercial. Ambos siguen sin autorización de producción. La comparación no permite inferir desempeño externo de la ampliación.

| Época | Fase | Pérdida TRAIN | Umbral VAL | Recall temprano | Recall tardío | Sana como tizón | Otro como tizón | F1 macro | Segundos |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Cabeza | 1,0833 | 0,45 | 9/14 | 29/30 | 0/39 | 0/13 | 0,8516 | 1,332 |
| 2 | Cabeza | 0,7103 | 0,45 | 13/14 | 25/30 | 0/39 | 1/13 | 0,8947 | 1,517 |
| 3 | Afinado | 0,4828 | 0,55 | 12/14 | 28/30 | 0/39 | 1/13 | 0,9190 | 2,018 |
| 4 | Afinado | 0,4725 | 0,60 | 11/14 | 28/30 | 0/39 | 0/13 | 0,9146 | 1,992 |
| 5 | Afinado | 0,4374 | 0,70 | 12/14 | 27/30 | 0/39 | 0/13 | 0,9271 | 1,831 |
| 6 | Afinado | 0,4099 | 0,75 | 13/14 | 27/30 | 0/39 | 0/13 | 0,9552 | 2,076 |

La temperatura ajustada fue 0,50 en las seis épocas. El proceso se ejecutó en AMD Ryzen 7 5800XT con 30,2 GiB de RAM, cuatro hilos y RSS máximo de 1579,8 MiB. Usó Python 3.12.14, PyTorch 2.15.0+cpu, torchvision 0.29.2+cpu, Pillow 12.3.0 y safetensors 0.8.0. Los tiempos son de entrenamiento y puntuación VAL por época dentro de la CLI. [Comando de comparación](../../scripts/run_v150_expanded_development.py)

| Artefacto | SHA-256 |
| --- | --- |
| Plan previo realizado a las 01:31:23 en Lima | `5ee6046343a45b54470b255772cbc0fb8beb8eaee817272bb206979fff60bfb3` |
| Auditoría del panel por foto | `284e6a795f0929dbf2c58e60cef5f264378a970334e51d44842943a2113a572b` |
| Estadísticas de auditoría | `1afebb1b67378db52ae8bae11a204069fcdb8a8435aa19ebe2ca19eef3f0aa54` |
| Manifiesto TRAIN ampliado | `73e00dd2cece03fa323b0a62a75a08638adf4f627126371788ecf21a76371d77` |
| Decisiones de admisión | `6576cb86e4cff2278840767127e990d5bc8da6e13a78bb483df949ef32006179` |
| Manifiesto VAL CAL, congelado | `076ccb71a6c8c00b88201c9e61a502dedea03a742a8b9a036b7df00d504fc1ac` |
| Manifiesto VAL DEC, congelado | `28c940c6536f2e4cb78587fb50e56f24187de6244ab70d646962b09ebdba51b5` |
| Bundle ampliado | `fddcbd09a73c7ee76f9ae582cad11f8e9930a83b3da841f0aac670ae77acaa1e` |
| Pesos ampliados | `2bca6d6f7564d1e550ead8bde7a41436cfee5bc9327a7e42d492ef678dd4f58f` |
| Reporte VAL de la ampliación | `2f75d6235e1ae0ce149b6c824368ce93a8f30d73937dcf2218b6b2ff4431d601` |
| Predicciones VAL CAL de la ampliación | `3f7767ba8f28f8f497778500177fb0f2432ec1dfdcf71afa17fa1fa26bedac61` |
| Predicciones VAL DEC de la ampliación | `790e497e4771e12ef5a2aa3fb2705d464b4bd320e38b8ba1c2546159b9a25237` |

El inventario vive en `.local/ml-v1.5.0-experiment/development-v3/`. El candidato y los recibos están en `run-03/` dentro de esa raíz experimental. El proceso de aplicación se mantuvo fuera de la corrida.
