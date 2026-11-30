# v1.5.0. Comparación de los candidatos congelados en una VAL de campo nueva

**28 de noviembre de 2026, America/Lima.** Se compararon `run-02` y `run-03` sobre **84 imágenes nuevas de seis fuentes**. Se mantuvieron los pesos, arquitectura, mapa y receta `DIRECT_RESIZE_224` con orientación EXIF, RGB y normalización ImageNet. Temperatura **0,50** en ambos, umbrales **0,50** y **0,75**, respectivamente. La corrida es de desarrollo, sin entrenamiento, calibración ni ajuste. Se conservan los reportes históricos. G2 sigue abierto y la aplicación sigue en demostración. [Comparación histórica](INCREMENTO-4-V1.5.0-ANALISIS-Y-AMPLIACION-CAMPO.md) · [Registro de papeles y reservas](../../ml/manifests/source-roles.v1.5.json)

## Fuentes solicitadas

| Fuente y derechos | Inventario, etiquetas y duplicados | Unidad de captura y disposición |
| --- | --- | --- |
| **Kharagpur v1**, Sunny Kumar Sharma, CC BY 4.0 | El ZIP coincide con el MD5 del depósito. Se decodificaron las **1 561** fotos. **1 544** SHA-256 distintos y 17 parejas de bytes idénticos. El cribado dHash ≤ 6 no detectó parejas adicionales y no encontró cruces con TRAIN. El README y `DATA_PROVENANCE.md` confirman que faltan etiquetas, cajas y el cruce por imagen con las particiones. | Una parcela y dos jornadas en el estudio, sin relación archivo–jornada o planta. Solo un archivo tiene campos EXIF, sin una clave de grupo verificable. **0 en VAL**. Los estadios inicial y avanzado del estudio corresponden ambos a tizón tardío. [Depósito y archivos originales](https://zenodo.org/records/22059910) · [Método](https://doi.org/10.1080/23311932.2026.2752632) |
| **Tomate de Bangladesh v1**, Mangsura Kabir Oni y Tabia Tanzin Prama, CC BY 4.0 | El índice remoto del ZIP exacto contiene **1 030 JPG y 1 028 anotaciones**, con 546 pares D y 482 pares H. Dos imágenes adicionales con sufijo `(1)` carecen de anotación y repiten CRC32 y tamaño de sus homólogas. Se verificaron por CRC32 los 48 pares muestreados y se calcularon 48 SHA-256 distintos. El dHash no detectó parejas en esa muestra. La criba visual apartó vistas estrechamente relacionadas. | Se admitieron **30 tomates**. Las fotos seleccionadas tienen fecha EXIF del 3 o 6 de febrero de 2024, 15 por fecha, y 26/30 tienen GPS. No se comprobó vínculo por planta, parcela o sesión. Se guardaron juntas en un solo bloque de fuente, con fecha como indicio. [Depósito y licencia](https://data.mendeley.com/datasets/rnbsw72zb5/1) |
| **PLD de Okara**, copia Kaggle v1 | El estudio de origen informa 1 628 tempranos, 1 414 tardíos y 1 020 sanas con etiquetado de patólogos. La carpeta original `PLD_3_Classes_256` lista Training, Validation y Testing y carece de una licencia de imágenes visible en la ficha. La copia Kaggle de Rizwan Saeed declara términos de base y de contenido. El estudio remite a otro depósito y no acredita la cadena de derechos de esa copia. | Los autores combinan fotos y vídeo, y la distribución original identifica clases y particiones sin aportar un mapa observable de planta, vídeo o sesión. **0 en VAL**. Quedan pendientes los duplicados y el cruce por captura porque no se admitieron ni descargaron sus bytes de imagen. [Estudio y enlace de origen](https://www.mdpi.com/2079-9292/10/17/2064) · [Metadatos de la copia v1](https://www.kaggle.com/api/v1/datasets/view/rizwan123456789/potato-disease-leaf-datasetpld) |

El conteo emparejado de tomate es **546 D y 482 H**, 1 028 en total. Los 484 JPG H del archivo incluyen las dos copias adicionales. En tres de las 48 muestras, el prefijo H no coincide con el identificador de anotación predominante en el conjunto. Las tres quedaron registradas en los negativos admitidos, pues la verdad de referencia empleada fue el cultivo tomate. La auditoría no usa esos indicadores para evaluar sanidad del tomate. La inspección del archivo de 1,08 GB se hizo por rangos HTTP 206 con verificación del miembro y su CRC. El SHA-256 integral del ZIP proviene del editor. Se calculó el SHA-256 local de cada foto y anotación muestreada.

## Composición y separación de la nueva VAL

| Fuente | Temprano | Tardío | Sana | Otro |
| --- | ---: | ---: | ---: | ---: |
| Bugwood, registros de Schwartz y Perumal | 2 | 1 | 0 | 0 |
| Wikimedia, Linnea Almqvist (Stridh) | 1 | 0 | 0 | 0 |
| BARI Chattogram, solo prefijo `orig_` | 0 | 8 | 2 | 0 |
| Holeta, contexto de campo visible | 0 | 0 | 20 | 0 |
| Tomate de Bangladesh | 0 | 0 | 0 | 30 |
| Makerere, frijol | 0 | 0 | 0 | 20 |
| **Total** | **3** | **9** | **22** | **50** |

- **Tizones de archivo institucional.** Para temprano se usaron dos fotos de Bugwood con identificación de *Alternaria solani* en papa. Tardío aporta otra foto de Bugwood de *P. infestans* en hoja de papa. La tercera foto temprana es de Linnea Almqvist (Stridh), CC BY-SA 4.0. Se conservaron atribución y condiciones por foto. Las tres fotos de Bugwood son las versiones publicadas por el catálogo, con tamaños de presentación. Los archivos no se redistribuyen. Los dos autores de Bugwood se trataron como bloques conservadores separados. [Schwartz, temprano](https://www.forestryimages.org/browse/image/5362486) · [Perumal, temprano](https://www.insectimages.org/browse/detail.cfm?imgnum=5628343) · [Almqvist, temprano](https://commons.wikimedia.org/wiki/File:Alternaria_solani_IMG_1661.jpg) · [Schwartz, tardío](https://commons.wikimedia.org/wiki/File:Late_blight_on_potato_leaf_2.jpg)
- **BARI y Holeta.** El archivo BARI CC BY 4.0 aportó 36 candidatos de líneas originales según el nombre del editor, con 24 SHA-256 distintos. Se eligieron diez vistas con referencia usable, evitando escenas repetidas y manteniendo un bloque de fuente. Las fotos depositadas son de 224 × 224 y faltan las claves de captura. En Holeta CC BY 4.0 se revisaron 42 fotos sanas extraídas del RAR verificado, con 20 admitidas y el resto fuera por contexto o tope. Las vistas tardías sobre fondo claro quedaron fuera del panel. Holeta queda en desarrollo. [BARI](https://data.mendeley.com/datasets/d5b3fzpw3g/1) · [Holeta v2](https://data.mendeley.com/datasets/v4w72bsts5/2)
- **Frijol de Makerere.** Se revisaron 30 fotos de la partición de validación publicada y se admitieron 20, con referencia de especie y contexto de campo. La revisión fijada `27aa014ce09b193e1a6f58112d4a66e0eddb69c5` declara MIT. El ZIP verificado localmente contiene 133 JPG. La fuente no identifica la planta o sesión por archivo en el lote usado. [Autores y licencia de los datos](https://github.com/AI-Lab-Makerere/ibean) · [Distribución fijada](https://huggingface.co/datasets/AI-Lab-Makerere/beans/tree/27aa014ce09b193e1a6f58112d4a66e0eddb69c5)
- **Otras candidatas sin admisión.** MLD CC BY 4.0 aportó un archivo verificado y 44 fotos revisadas, todas en un montaje de fondo claro. En Carchi prevalecen los términos CC BY-NC 4.0 del depósito oficial. Su protocolo describe hojas fotografiadas sobre fondo blanco, preprocesado y mezcla con PlantVillage. Ambas fuentes quedaron fuera de esta VAL de campo. [MLD](https://data.mendeley.com/datasets/3myfctrgk3/1) · [Depósito de Carchi y términos](https://api.datacite.org/dois/10.5281/zenodo.20247346) · [Método de Carchi](https://www.mdpi.com/2073-8994/18/10/1652)

Se revisaron 204 candidatos de los lotes de criba y se descartaron 88 por vista relacionada, contexto controlado o evidencia visual insuficiente y 32 por el tope de la fuente. Las 84 fotos admitidas pasaron el decodificador congelado. Se cotejaron ambos TRAIN y sus VAL previas, los 249 originales del panel observado y los índices históricos disponibles. Cero coincidencias de SHA-256, pares dHash ≤ 6 o bloques compartidos llegaron a la VAL final. Las seis fuentes admitidas son ajenas a ambos TRAIN. Los siete bloques de fuente o autor conservan juntas las tomas relacionadas. Carecen de demostración de independencia por planta o sesión. El dHash tiene alcance limitado para otros recortes y reencuadres. Las tres fotos de temprano y el desequilibrio entre fuentes y estratos limitan la interpretación.

## Resultados de los bundles congelados

| Verdad de referencia | Base temprano | Base tardío | Base abstiene | Ampliado temprano | Ampliado tardío | Ampliado abstiene |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tizón temprano (3) | 0 | 1 | 2 | 0 | 1 | 2 |
| Tizón tardío (9) | 0 | 3 | 6 | 0 | 3 | 6 |
| Papa sana (22) | 4 | 2 | 16 | 0 | 0 | 22 |
| Otro cultivo (50) | 19 | 4 | 27 | 10 | 1 | 39 |
| **Total (84)** | **23** | **10** | **51** | **10** | **5** | **69** |

| Métrica | Base | Ampliado |
| --- | ---: | ---: |
| Recall temprano | 0/3 | 0/3 |
| Recall tardío | 3/9 | 3/9 |
| Cobertura en ambos tizones | 4/12 | 4/12 |
| Error selectivo en ambos tizones | 1/4 | 1/4 |
| Sanas emitidas como tizón | 6/22 | 0/22 |
| Otros cultivos emitidos como tizón | 23/50 | 11/50 |
| Abstenciones | 51/84 | 69/84 |
| F1 temprano / tardío | 0 / 0,3158 | 0 / 0,4286 |
| F1 macro | 0,1579 | 0,2143 |

El ampliado convirtió 18 emisiones erróneas en abstenciones. Los dos candidatos produjeron las mismas decisiones en las 12 fotos de tizón, incluida una confusión de temprano a tardío y ocho abstenciones. Cada abstención de un tizón cuenta como falso negativo. El F1 macro aumentó por la reducción de falsos positivos. Ambos quedan fuera de selección para una evaluación habilitante de G2. El alcance comparativo permite identificar el mayor rechazo del ampliado en el panel.

| Fuente y estrato | Base, temprano / tardío / abstención | Ampliado, temprano / tardío / abstención |
| --- | ---: | ---: |
| Bugwood, temprano (2) | 0 / 1 / 1 | 0 / 1 / 1 |
| Wikimedia, temprano (1) | 0 / 0 / 1 | 0 / 0 / 1 |
| Bugwood, tardío (1) | 0 / 1 / 0 | 0 / 1 / 0 |
| BARI, tardío (8) | 0 / 2 / 6 | 0 / 2 / 6 |
| BARI, sana (2) | 0 / 0 / 2 | 0 / 0 / 2 |
| Holeta, sana (20) | 4 / 2 / 14 | 0 / 0 / 20 |
| Bangladesh, tomate (30) | 12 / 3 / 15 | 5 / 1 / 24 |
| Makerere, frijol (20) | 7 / 1 / 12 | 5 / 0 / 15 |

## Reserva EXTERNAL separada y custodia

**Cajamarca, Mendeley v1**, de Joselyn Sanchez-Sanchez, Cesar Minguillo-Rubio y Juan Arcila-Diaz, quedó reservado con licencia CC BY 4.0. Se descargó el ZIP a un directorio separado, se verificó el SHA-256 contra el del editor y se inventarió solo el índice. Contiene **216** rutas en `dataset/Health` y **268** en `dataset/Phytophthora`. El índice no contiene README ni tablas por foto que permitan distinguir capturas y versiones procesadas, a pesar de la descripción del depósito. Falta revisar la verdad por imagen, los originales, los duplicados y los grupos de captura. La colección aporta dos estratos candidatos. Sigue pendiente la cobertura independiente de temprano y otros cultivos. Las fotos de Cajamarca se mantuvieron fuera de la comparación y el ajuste. [Depósito](https://data.mendeley.com/datasets/kh8xjh2zyh/1) · [Artículo de los autores](https://doi.org/10.1016/j.jafr.2026.103109)

| Evidencia | SHA-256 |
| --- | --- |
| Sello de VAL | `778a55f6f7394068a327844abc327bc5d57d53495ca5689abf0e5bb1fdf44b0e` |
| Manifiesto privado `VAL.json` | `79c585e4600fc2cd52eb20bf6f4bd06f267ccc519b61503952bc0fab2f4cb4a3` |
| Decisiones de criba | `a334986635c984c7317dca9614ce5f9d222e488b1efc253e95cbfe89bdb1d670` |
| Bundle base | `9ee203156be0734ecc4d57f9e293a8a8924b23700922d31a90dabcc663570af5` |
| Bundle ampliado | `fddcbd09a73c7ee76f9ae582cad11f8e9930a83b3da841f0aac670ae77acaa1e` |
| Reporte de la comparación | `ad62148b6ca171b373876b9c78b122af98508e92644526b057044536e046a335` |
| Predicciones base | `b3c7c88eaf2be19dd8d07a54619455fd802690ab0575b7018e21125b86df53d1` |
| Predicciones ampliado | `1f7a99407c29980f51a34b6e67c14cd0aac68c86d0c425a267df6f09d5731f62` |
| ZIP de Cajamarca en reserva | `bf30aec64dc4d008b4d42c3571e76b259f88b96460efbafd7ab8530a817b5433` |
| Índice privado de Cajamarca | `d6a5c7e6f68e65744a8dc9942f6b72de126b7c84283a6855605f2a886a800cc3` |

Evidencia privada en `.local/ml-v1.5.0-experiment/field-val-comparison/` y `.local/ml-v1.5.0-experiment/external-reserve-cajamarca/`. La CLI de comparación valida el sello, los roles y los bundles antes de cargar las imágenes y los pesos. [Comando reproducible](../../scripts/compare_v150_frozen_val.py)
