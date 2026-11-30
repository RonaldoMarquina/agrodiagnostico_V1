# Preparación de EXTERNAL para el candidato base v1.5.0

Fecha de corte: **28 de noviembre de 2026** (America/Lima).
Estado en la preparación: **panel exploratorio preparado, sin sello ni evaluación autorizada**. El preflight procesó los bytes de las imágenes con el decodificador congelado. El sello y la evaluación posterior se registraron en el [expediente de resultados](INCREMENTO-4-V1.5.0-RESULTADO-EXTERNAL-BASE.md).

## Candidato y custodia

| Componente | Valor verificado |
| --- | --- |
| Candidato | MobileNetV3-Small, brazo base de la corrida `run-02` |
| SHA-256 del bundle | `9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5` |
| SHA-256 de los pesos | `04598d06bbdb823e4fda99c81c939d597cfe76f153e7056b967b449fa619e0cf` |
| Preprocesado | `DIRECT_RESIZE_224`, orientación EXIF, RGB, resize bilineal directo a 224 × 224 y normalización ImageNet |
| Decisión congelada | Temperatura 0,50 y umbral 0,50. Solo los dos tizones son publicables en la salida técnica del experimento |
| Autorización de producción | `false`. La aplicación permanece en modo demostración |

El directorio privado `.local/ml-v1.5.0-experiment/external-base-preflight/` conserva `candidate-panel.json`, `candidate-decisions.json`, `candidate-summary.json`, la adquisición reproducible, el preflight y las evidencias de revisión. Cada fila conserva fuente y revisión, ruta o ID, URL del archivo, alcance de licencia, atribución, etiqueta original y normalizada, SHA-256, grupo o bloque conservador y decisión. Los registros sin bytes válidos conservan el hash publicado cuando existe y el motivo de exclusión. Las fotos permanecen fuera de Git. Digital Green se mantiene en desarrollo, con el resultado exploratorio anterior intacto. [Selección original del candidato](INCREMENTO-4-V1.5.0-COMPARACION-ASPECTO.md) · [Registro de roles](../../ml/manifests/source-roles.v1.5.json)

| Evidencia privada previa al sello | SHA-256 |
| --- | --- |
| Panel candidato | `3ba135204008db404db1d98cdf85eeb9e5e8d444a2fefa096603530e90569ad1` |
| Registro de decisiones por archivo | `26fb4b9c3b1574620305875f283ee1de165e042703640e0adea6c40a98b7b2ac` |

## Paikarapur v1

El depósito `10.17632/mwbwbdzz7z.1` declara CC BY 4.0 y describe las tres carpetas como hojas de **papa** recogidas en Paikarapur, Bengala Occidental. Para mapear las manchas, la auditoría buscó una identificación del agente causal o una equivalencia explícita con el vocabulario del piloto. El depósito publica las etiquetas visuales, sin documentar esa evidencia. La revisión de nueve archivos confirmó sus SHA-256 publicados y encontró tamaños 2500 × 2500 y ausencia de fechas o GPS en EXIF. Los identificadores del índice son nombres de etiqueta y números, sin cruce verificable con plantas, parcelas o sesiones. [Paikarapur v1, licencia, autores y descripción](https://data.mendeley.com/datasets/mwbwbdzz7z/1)

| Etiqueta original | Qué acredita la fuente | Archivos indexados | SHA-256 publicados distintos | Decisión |
| --- | --- | ---: | ---: | --- |
| `HEALTHY` | Hoja de papa etiquetada como sana | 4 000 | 4 000 | Candidata a sana pendiente de revisión del lote y de trazabilidad |
| `EARLY LEAF SPOT` | Mancha foliar temprana de papa, agente sin identificar | 4 000 | 4 000 | Sin equivalencia demostrada con el tizón temprano por *Alternaria solani* |
| `LATE LEAF SPOT` | Mancha foliar tardía de papa, agente sin identificar | 4 000 | 3 675 | Sin equivalencia demostrada con el tizón tardío por *Phytophthora infestans* |

El índice presenta 325 entradas excedentes en 323 grupos de SHA-256 repetidos, todos en `LATE LEAF SPOT`. El cruce de SHA-256 publicados encontró cero coincidencias entre carpetas o frente a desarrollo. Sigue pendiente la deduplicación visual de los 12 000 archivos y hay cero grupos de captura verificables. Paikarapur queda reservado, con cero fotos en el panel. No aporta otros cultivos.

## Fuentes alternativas y conteos verificados

| Estrato | Fuente de campo | Revisadas en custodia | Elegibles antes del tope | Panel | Evidencia de grupos |
| --- | --- | ---: | ---: | ---: | --- |
| Tizón temprano | INRAE / Recherche Data Gouv v4, Francia | 49 | 49 | **49** | Nueve jornadas documentadas de un mismo campo. Sin ID de planta |
| Tizón tardío | Potato Leaf Disease Dataset in Uncontrolled Environment v1, Java Central | 104 | 51 | **50** | 49 nombres del 2 de agosto y 1 del 16 de agosto. Sin enlace por planta, parcela o sesión |
| Papa sana | La misma distribución de Java Central | 104 | 65 | **50** | 20, 14 y 16 nombres de archivo del 2, 15 y 16 de agosto. Sin enlace por planta, parcela o sesión |
| Otro cultivo | CCMT v1, Ghana, carpeta `Raw Data` | 256 | 106 | **100** | 87 maíz y 13 tomate. Sin enlace por planta, sitio o sesión |
| **Total** | | **513** | **271** | **249** | **200 fotos sin grupo de captura identificable** |

- **INRAE, `10.57745/D6DVD5` v4.0, Lydia Bousset-Vaslin.** La tabla cruza los 545 registros `Alt` de papa con el código `ALTESO` de *Alternaria solani* y los respectivos nombres internos del ZIP. Se seleccionaron hasta seis archivos por jornada, se verificaron el miembro y CRC del ZIP y se calculó el SHA-256 de cada original. El término publicado es CC-BY-NC con atribución. La inclusión en este panel se limita a una evaluación académica no comercial. [Depósito exacto y términos](https://doi.org/10.57745/D6DVD5)
- **Java Central, `10.17632/ptz377bwb8.1`, Nabila Husna Shabrina et al., CC BY 4.0.** `Healthy` tiene 201 rutas y 200 hashes distintos en el índice. La carpeta `Phytopthora` tiene 347 rutas y 309 hashes distintos. El artículo la identifica como `Phytophthora` y describe las observaciones asociadas con *P. infestans* y su revisión por especialistas en protección vegetal. Se usa como verdad de referencia visual de los autores, sin confirmación de laboratorio por foto. La etiqueta amplia `Fungi` quedó fuera. Se excluyeron fotos de fondo controlado, fotos sin fecha en el nombre o con fechas incompatibles con la campaña y casos con rasgo poco claro. El prefijo de fecha indica compatibilidad con las fechas publicadas, con independencia de planta y sesión aún desconocida. [Depósito y licencia](https://data.mendeley.com/datasets/ptz377bwb8/1) · [Método, campaña y etiquetas de los autores](https://pmc.ncbi.nlm.nih.gov/articles/PMC10733095/)
- **CCMT, `10.17632/bwh3zbpkpv.1`, Patrick Mensah Kwabena et al., CC BY 4.0.** Los originales se tomaron de `Raw Data/CCMT Dataset`, en los directorios de tomate y maíz `healthy` y `leaf blight`. Se usó la especie publicada para `OTHER_CROP` y se priorizó el entorno visible de campo. Se excluyeron del muestreo el archivo aumentado y, en la revisión interna, los encuadres de fondo uniforme o contexto insuficiente. Los autores documentan capturas en fincas, desidentificación y revisión de etiquetas. No se dispone de un cruce por planta, sitio o sesión en estos archivos. [Depósito, autores, licencia y método](https://data.mendeley.com/datasets/bwh3zbpkpv/1)

El preflight completó **249/249** decodificaciones de las fotos seleccionadas con el decodificador del candidato, todas JPEG RGB. Aplicó la orientación EXIF cuando estaba informada. Se contrastaron SHA-256 y dHash de 64 bits a distancia de Hamming ≤ 6 entre las elegibles y frente a 1 075 registros de TRAIN y VAL que incluyen Digital Green en desarrollo. Se contrastó además SHA-256 frente a 984 filas de los índices conservados de Sikkim, v1.4.3 y TEST v1.3.2, y dHash frente a las 350 filas históricas que ya incluían esa huella. Cero coincidencias llegaron al panel. Solo se leyeron los índices históricos. La comparación de huellas detecta coincidencias en esos índices y tiene alcance limitado para copias recortadas o para inferir un origen de captura.

Quedaron 264 registros fuera del panel. El registro de decisiones contabiliza 149 candidatos de CCMT sin contexto claro de campo, 27 fechas incompatibles, 46 sin fecha en el nombre, 9 con fondo controlado, 12 con rasgo poco claro, 10 fallos de descarga o integridad y 22 elegibles que superaban el tope por estrato. Una imagen puede tener más de un motivo. La revisión visual fue interna y de calidad.

Los nueve bloques de INRAE comparten un campo. Java Central y CCMT se mantienen cada uno como bloque conservador de fuente. El lote separa las familias de desarrollo para medir transferencia preliminar, con clase y fuente fuertemente correlacionadas y tamaños limitados por estrato. Los 249 archivos únicos no representan 249 unidades de captura independientes. Cualquier informe posterior debe llevar esta limitación, mostrar los cortes por fuente, jornada de INRAE y cultivo negativo, y evitar intervalos que supongan independencia entre fotos.

## Criterios propuestos antes de cualquier ejecución

Se aplican los porcentajes de referencia de G0 propuesto a los denominadores observados. El alcance es exploratorio y los mínimos de independencia para G2 siguen vigentes en la propuesta.

| Medida visible | Regla previa |
| --- | --- |
| F1 macro de ambos tizones | ≥ 0,75. Media de los dos F1. Cada F1 es `2×VP / (2×VP + FP + FN)` |
| Recall temprano | ≥ 0,76, al menos **38/49** |
| Recall tardío | ≥ 0,76, al menos **38/50** |
| Cobertura entre los dos tizones | ≥ 0,70, al menos **70/99** fotos de ambos tizones con un diagnóstico emitido |
| Error selectivo entre los dos tizones | ≤ 0,10. Diagnósticos erróneos en esos estratos ÷ diagnósticos emitidos en esos estratos. Cero emitidos incumple |
| Papa sana | Máximo **5/50** publicadas como tizón y mínimo **45/50** como `NO_CONCLUYENTE` |
| Otro cultivo | Máximo **5/100** publicaciones como tizón |
| Informe | Matriz de las cuatro filas reales con ambos tizones, `NO_CONCLUYENTE` y fallo técnico si aparece. Abstenciones con numeradores y denominadores por estrato, confusiones entre tizones, Brier y ECE, latencia y RSS |

Las abstenciones y los fallos técnicos de un tizón cuentan como falsos negativos de esa clase. Publicar un tizón ante el otro tizón o ante un negativo cuenta como falso positivo de la clase publicada. Los fallos técnicos conservan el denominador correspondiente y quedan fuera de las abstenciones válidas. El eventual informe conserva el resultado original, incluidos fallos, mediante un único intento previamente autorizado.

G0 sigue propuesto y G1, G2 y G3 siguen abiertos. Antes de inferir se requiere una autorización del alcance exploratorio, el sello del panel y un control que valide explícitamente los términos no comerciales de INRAE. La ruta actual de evaluación solo admite CC BY 4.0 y fuentes habilitadas. Las tres familias permanecen reservadas y el panel figura como `PREPARED_FOR_REVIEW_NOT_SEALED`.
