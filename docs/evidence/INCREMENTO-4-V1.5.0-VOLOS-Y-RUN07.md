# Run-07 · Auditoría de Volos, diversidad de encuadres y comparación frente a run-05

28 de noviembre de 2026. Uso académico local. **Se conserva `run-05 proporcional` con umbral exploratorio `0,45` como referencia de desarrollo**, junto con todos sus resultados históricos sin modificar. **G2 sigue abierto** y `REAL_INFERENCE_AUTHORIZED=false` no se promociona para uso real.

## 1. Auditoría de Volos y búsqueda de fuentes autorizadas

### Volos / La Palma (`10.5281/zenodo.18323649`, v1.0, CC BY 4.0)

Se verificó localmente el archivo `Potato Crop abiotic stressors interveinal Chlorosis and Leaf Curling.rar` (1.978.837.172 bytes, MD5 `301e75c055b0971c5e8a107ddd0c7bfb`, SHA-256 `7bef8a0572a22701b0b328cfe4c562b19d4de97767d47776609effa831ea006b`) mediante `libarchive`. Se extrajeron los 149 archivos `labels/IMG_*.txt` y se auditaron los 149 `images/IMG_*.png` (149 SHA-256 distintos, 0 EXIF, modo RGB). Las 4.244 instancias coinciden con el registro: `0` Unknown (`1.239`), `1` Interveinal chlorosis (`802`), `2` Leaf curling (`820`), `3` Healthy (`1.383`).

La auditoría por resolución, fecha de exportación y etiquetas separa nítidamente ambos sitios:

| Sitio inferido | Imágenes | Resolución | Condición de etiquetas | Decisión en run-07 | Grupos conocidos |
| --- | ---: | --- | --- | --- | --- |
| Volos, Grecia (`IMG_001`–`IMG_022`) | 17 | `3060×4080` | 100 % clase `3` (Healthy), 0 desconocidas, 0 estrés, ≤ 15 MiB | **Admitidas a TRAIN** (`POTATO_HEALTHY`) | Desconocidos por planta; **1 bloque conservador de sitio** |
| Volos (`IMG_015`) | 1 | `3060×4080` | 57 Healthy + 1 Unknown; `16,23 MB` (> límite `15 MiB` del decodificador) | Excluida | Mismo sitio |
| Volos (`IMG_003`, `004`, `013`, `014`) | 4 | `3060×4080` | 49–78 Healthy + 1–3 Interveinal chlorosis | Excluidas por etiqueta mixta | Mismo sitio |
| La Palma, España (`IMG_023`–`IMG_149`) | 127 | `3456×3456` | Estrés abiótico (`1` clorosis y/o `2` enrollamiento foliar) | **Excluidas** (síntomas abióticos en papa no cuentan como sana ni otro cultivo) | 1 bloque conservador de sitio |

Las 17 fotos admitidas de Volos muestran plantas enteras de papa en campo abierto con suelo, sombras, flores y follaje superpuesto, con cero cruces exactos frente a desarrollo/VAL y distancia mínima dHash de 16 (corte 6), sin duplicados internos (dHash ≤ 10). [Registro Zenodo](https://zenodo.org/records/18323649)

### Otras fuentes auditadas para plantas sanas completas y tizón temprano en campo

| Fuente | Clases útiles auditadas | Licencia y alcance | Revisadas / admitidas a TRAIN | Grupos conocidos o desconocidos |
| --- | --- | --- | --- | --- |
| **iNaturalist `Solanum tuberosum`** (grado investigación, consulta 2026-11-28) | Plantas enteras de papa sana en suelo/exterior (`POTATO_HEALTHY`) | `CC BY` por foto (autor, URL y evidencia de licencia registrados) | 50 revisadas visualmente / **22 admitidas** (28 excluidas por flor dominante, tubérculo, estrés o poca claridad) | **22 bloques observador/día** (`INAT-POT:<usuario>:<fecha>`); sin ID de planta |
| **Wikimedia Commons** (`File:Healthy Potato Plants.jpg`) | Candidata a `POTATO_HEALTHY` | `CC BY-SA 4.0` | 1 revisada / **0 admitidas** (cribado visual: follaje poco identificable como papa) | 1 bloque autor/día |
| **Tanzania `earlyblt.zip`** (`10.5281/zenodo.8286529`) | Tizón temprano en campo (`POTATO_EARLY_BLIGHT`), días de campaña no muestreados antes | `CC BY 4.0` (patólogos de la fuente + revisión visual interna) | 17.772 JPG escaneados (31 días EXIF); 26 días ajenos a VAL/2023-02-15; 4 días descartados visualmente (incl. `2023-02-24` no foliar y 3 días sin lesiones claras); 82 revisadas / **72 admitidas** (10 casi-duplicados visuales de la misma hoja excluidos) | **22 días EXIF distintos** (3 vinculados a bloques TRAIN existentes por fecha/GPS ≤ 1 km, **19 nuevos bloques por día**; 0 cruces con VAL) |
| **iNaturalist Valonia/Gembloux** (`Alternaria solani` sobre papa) | Follaje de papa en campo con tizón temprano (`POTATO_EARLY_BLIGHT`) | `CC-BY-NC` (uso académico local no comercial únicamente) | 14 fotos de 5 observaciones con fichas detalladas de síntomas / **6 admitidas** (8 excluidas por paisaje lejano, matas secas o ambigüedad) | **5 bloques observador/día** (`INAT-ALT:<usuario>:<fecha>`); sin ID de planta |

## 2. Variedad de encuadres y fondos, y ampliación de TRAIN

Se midió en todas las particiones la fracción verde global (`green`) y en el borde exterior (`border_green`, 12,5 % perimetral) como indicador descriptivo de encuadre: `< 0,35` sugiere fondo complejo (suelo/cielo/entorno), `0,35–0,65` encuadre mixto y `≥ 0,65` primer plano foliar.

| Partición y clase | Fotos | Bloques | `green` med. | `border_green` p25 / med. / p75 | Fondo `< 0,35` | Mixto `0,35–0,65` | Primer plano `≥ 0,65` |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| `TRAIN run-05` · Temprano | 221 | 2 | 0,87 | 0,75 / 0,85 / 0,94 | 5 (2 %) | 22 (10 %) | 194 (88 %) |
| `TRAIN run-05` · Tardío | 230 | 7 | 0,73 | 0,59 / 0,74 / 0,84 | 6 (3 %) | 75 (33 %) | 149 (65 %) |
| `TRAIN run-05` · Sana | 278 | 9 | 0,99 | 0,88 / 0,99 / 1,00 | 5 (2 %) | 22 (8 %) | 251 (90 %) |
| `TRAIN run-05` · Otro cultivo | 190 | 65 | 0,63 | 0,32 / 0,57 / 0,79 | 52 (27 %) | 63 (33 %) | 75 (39 %) |
| **`TRAIN run-07` · Temprano** | **299** | **26** | **0,85** | **0,69 / 0,83 / 0,94** | **9 (3 %)** | **49 (16 %)** | **241 (81 %)** |
| **`TRAIN run-07` · Tardío** | **230** | **7** | **0,74** | **0,59 / 0,74 / 0,84** | **6 (3 %)** | **73 (32 %)** | **151 (66 %)** |
| **`TRAIN run-07` · Sana** | **317** | **32** | **0,99** | **0,80 / 0,98 / 1,00** | **16 (5 %)** | **35 (11 %)** | **266 (84 %)** |
| **`TRAIN run-07` · Otro cultivo** | **190** | **65** | **0,63** | **0,32 / 0,58 / 0,80** | **51 (27 %)** | **64 (34 %)** | **75 (39 %)** |
| `VAL DEC` · Sana (incl. 30 Cajamarca) | 88 | 4 | 0,98 | 0,60 / 0,97 / 1,00 | 2 (2 %) | 24 (27 %) | 62 (70 %) |
| `VAL DEC` · Cajamarca sana (`n=30`) | 30 | 1 | 0,62 | — / 0,51 / — | 2 (7 %) | 22 (73 %) | 6 (20 %) |

**Hallazgo de encuadres:** en `run-05`, papa sana en `TRAIN` era casi exclusivamente primer plano verde (`border_green` mediana `0,99`, 90 % `≥ 0,65`), mientras Cajamarca sana en `VAL DEC` tenía mediana `0,51` (80 % con suelo/entorno visible), más parecida a `POTATO_LATE_BLIGHT` de Java Central (`0,57`) que a la papa sana de `TRAIN`. `run-07` amplía `TRAIN` de 919 a **1.036 originales** (+39 sanas de planta entera y +78 tempranos en 24 bloques nuevos) y eleva la presencia de fondos complejos/mixtos en sana (de 10 % a 16 %, y 40 % de las exposiciones muestreadas por fuente al repartir entre 5 fuentes) y en temprano (de 12 % a 19 % y de 2 a 26 bloques), aunque **aún persiste asimetría** frente a `OTHER_CROP` (61 % fondos complejos/mixtos).

`VAL_CAL` (212), `VAL_DEC` (287) y `Campo 84` (84) permanecen **idénticas byte a byte** a `run-05`. Se verificaron los seis cruces por pares entre las cuatro particiones (0 SHA-256 compartidos, 0 bloques compartidos, 0 pares dHash ≤ 6) y cero solapamiento SHA-256 con la reserva de Lemberge.

## 3. Comparación en la misma VAL (`run-05` ref. `0,45` vs. `run-07`)

`run-07` conserva la misma arquitectura y protocolo que `run-05 proporcional`: MobileNetV3-Small con checkpoint oficial ImageNet, `ASPECT_FIT_224_NEUTRAL_PAD`, semilla `1502026`, 80 exposiciones/clase/época balanceadas por fuente y bloque, volteo horizontal solo en TRAIN, 2 épocas de cabeza + 4 de ajuste fino, temperatura en `VAL_CAL` (`0,50`) y época por `VAL_DEC` (ganó época 2, umbral inicial `0,35`).

Para la selección de umbral se aplicó en `VAL_DEC` la misma regla exploratoria que en `run-06` (grilla `0,25–0,95` paso `0,05`, tolerancia máxima de 5 pp de pérdida de recall por tizón frente a `run-05 proporcional 0,45`: `54/80` y `56/76`, minimizando la tasa media de falsos diagnósticos en sanas y otros). En `run-07` el **único umbral elegible dentro del margen fue `0,35`** (`50/80 = 62,5 %`, justo en −5,0 pp; `55/76 = 72,4 %`, −1,3 pp). A umbral `0,45` baja a `49/80` y `53/76` (fuera del margen); a `0,55` alcanza mayor F1 (`0,6557`) y reduce sanas publicadas a `16/88`, pero cae a `49/80` y `49/76`.

### Resumen agregado en `VAL DEC` (287 fotos) y `Campo 84` (84 fotos)

| Panel y modelo | Umbral | Recall temprano | Recall tardío | Cobertura tizones | Confusión entre tizones (err. sel.) | Sana publicada | Otro publicado | Abstención total | F1 macro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `VAL DEC` · `05 proporcional` (orig.) | 0,40 | 55/80 (68,8 %) | 56/76 (73,7 %) | 137/156 (87,8 %) | 26/137 (19,0 %) | 21/88 (23,9 %) | 9/43 (20,9 %) | 120/287 | 0,6885 |
| **`VAL DEC` · `05 proporcional` (ref.)** | **0,45** | **54/80 (67,5 %)** | **56/76 (73,7 %)** | **134/156 (85,9 %)** | **24/134 (17,9 %)** | **20/88 (22,7 %)** | **9/43 (20,9 %)** | **124/287** | **0,6909** |
| `VAL DEC` · `07 proporcional` (sel. DEC) | 0,35 | 50/80 (62,5 %) | 55/76 (72,4 %) | 142/156 (91,0 %) | 37/142 (26,1 %) | 22/88 (25,0 %) | 6/43 (14,0 %) | 117/287 | 0,6458 |
| `VAL DEC` · `07 proporcional` (contraste) | 0,45 | 49/80 (61,3 %) | 53/76 (69,7 %) | 134/156 (85,9 %) | 32/134 (23,9 %) | 21/88 (23,9 %) | 6/43 (14,0 %) | 126/287 | 0,6461 |
| `Campo 84` · `05 proporcional` (ref.) | 0,45 | 0/3 (0,0 %) | 2/9 (22,2 %) | 3/12 (25,0 %) | 1/3 (33,3 %) | 2/22 (9,1 %) | 26/50 (52,0 %) | 53/84 | 0,1176 |
| `Campo 84` · `07 proporcional` (sel. DEC) | 0,35 | 1/3 (33,3 %) | 5/9 (55,6 %) | 10/12 (83,3 %) | 4/10 (40,0 %) | 5/22 (22,7 %) | 30/50 (60,0 %) | 39/84 | 0,2386 |
| `Campo 84` · `07 proporcional` (contraste) | 0,45 | 1/3 (33,3 %) | 4/9 (44,4 %) | 8/12 (66,7 %) | 3/8 (37,5 %) | 5/22 (22,7 %) | 27/50 (54,0 %) | 44/84 | 0,2152 |

### Desglose por fuente y clase en `VAL DEC` (`05 ref. 0,45` → `07 sel. 0,35`)

Cada celda muestra `publica_temprano / publica_tardio / abstención_clase_rechazo / abstención_confianza`:

| Fuente | Etiqueta real | Fotos / bloques | `05 proporcional (0,45)` | `07 proporcional (0,35)` | Lectura |
| --- | --- | ---: | --- | --- | --- |
| Tanzania (`8286529`) | Temprano | 14 / 1 | `14 / 0 / 0 / 0` | `14 / 0 / 0 / 0` | Igual (100 %) |
| Tanzania (`8286529`) | Tardío | 30 / 2 | `1 / 28 / 1 / 0` | `0 / 30 / 0 / 0` | Mejora (`30/30`, 0 errores) |
| Tanzania (`8286529`) | Sana | 39 / 2 | `0 / 0 / 39 / 0` | `0 / 0 / 39 / 0` | Igual (100 % rechazo) |
| INRAE (`D6DVD5/v4`) | Temprano | 66 / 1 | `40 / 13 / 12 / 1` | `36 / 25 / 5 / 0` | Empeora (más confusión a tardío) |
| INRAE (`D6DVD5/v4`) | Tardío | 16 / 1 | `0 / 14 / 2 / 0` | `3 / 12 / 1 / 0` | Empeora ligeramente |
| INRAE (`D6DVD5/v4`) | Sana | 19 / 1 | `1 / 2 / 16 / 0` | `1 / 4 / 14 / 0` | Empeora (+2 falsos tardíos) |
| Cajamarca (`kh8xjh2zyh.1`) | Tardío | 30 / 1 | `10 / 14 / 4 / 2` | `9 / 13 / 8 / 0` | Similar (`-1` acierto, `-1` confusión) |
| Cajamarca (`kh8xjh2zyh.1`) | Sana | 30 / 1 | `1 / 16 / 12 / 1` | `3 / 14 / 13 / 0` | Similar (`17/30` falsas publicaciones; `16/30` a `0,45`) |
| CCMT Ghana (`bwh3zbpkpv.1`) | Otro cultivo | 30 / 1 | `4 / 5 / 21 / 0` | `4 / 2 / 24 / 0` | Mejora (`9/30 → 6/30` falsos) |
| Pl@ntNet (`gtebaa`) | Otro cultivo | 13 / 13 | `0 / 0 / 12 / 1` | `0 / 0 / 12 / 1` | Igual (`0/13` falsos) |

En `Campo 84`, `run-07 (0,35)` mejora el recall de tardío en BARI (`2/8 → 4/8`) y Bugwood (`0/1 → 1/1`) y acierta `1/2` temprano de Bugwood (`0/2 → 1/2`), elevando F1 macro de `0,1176` a `0,2386`, pero incrementa los falsos diagnósticos en papa sana de Holeta (`1/20 → 4/20`) y en tomate de Bangladesh (`14/30 → 18/30`). Matriz completa por fuente, clase, política y causa de abstención en [INCREMENTO-4-V1.5.0-RUN07-POR-FUENTE.csv](INCREMENTO-4-V1.5.0-RUN07-POR-FUENTE.csv).

**Conclusión de la comparación:** se conserva **`run-05 proporcional (0,45)`** como referencia de desarrollo. Aunque `run-07` supera a `run-06` (`0,6458` vs. `0,607` en `VAL DEC` y `0,2386` vs. `0,121` en `Campo 84`), reduce falsos de `OTHER_CROP` en `VAL DEC` (`9/43 → 6/43`) y mejora el dominio de Tanzania y `Campo 84`, pierde precisión discriminativa entre tizón temprano y tardío en INRAE (`13 → 25` confusiones) y aún no resuelve el rechazo en Cajamarca sana (`17/30`).

## 4. Conservación de Lemberge y búsqueda de panel móvil independiente

- **Lemberge (`10.5281/zenodo.10727413`, CC BY 4.0)** permanece intacta y aislada en `.local/ml-v1.5.0-experiment/reserve-lemberge/`, sin usarse en entrenamiento, calibración, selección ni inferencia. SHA-256 verificados en esta corrida: `Alternaria_2019.zip` = `55f2db2603c3d9f871d24d585bffe77643308ec075f1f5d7287653aa4e78e23f` y `Alternaria_2022.zip` = `d2d2e8bd1bf76e63a9c9987e3dee67d01aa841c8afaeaeaff9e9acf38ec9410c`. Se mantiene exclusivamente como prueba aérea UAV separada para transferencia de `Alternaria`.
- **Búsqueda de un nuevo panel móvil para evaluación posterior:** se auditaron registros abiertos vía API de Zenodo y Mendeley Data sin descargar lotes masivos ni mezclarlos con desarrollo:
  - **Candidatos independientes para `OTHER_CROP` móvil:** `10.5281/zenodo.21893516` (*Pineapple Leaf Disease Dataset*, Kerala, India, 2026-08-11, CC BY 4.0, declara 50 especímenes únicos por clase = 200 especímenes con CSV de metadatos) y `10.5281/zenodo.22056372` (*SmartBerry*, Nigeria, 2026-08-22, CC BY 4.0, pendiente de auditar grupos). `10.5281/zenodo.23322122` (chile en Indonesia, CC BY 4.0) proviene de 20 videos rotativos (límite de grupos).
  - **Candidatos de papa con bloqueos pendientes antes de admitirse como panel móvil:** `10.5281/zenodo.17553016` (*Mduma y Mtali*, 2025-11-16, CC BY 4.0, cubre temprano/tardío/sana pero comparte autora principal e institución con Tanzania `8286529`, exigiendo auditoría de solapamiento); `10.17632/sd5m3mgvvx.1` (SFLD, CC BY 4.0, comparte autora con BARI `d5b3fzpw3g.1`, sin tizón temprano en papa y API pública sin listado de archivos); `10.17632/5m38z6jthb.1` (*Healthy Potato Image Dataset*, CC BY 4.0, pendiente confirmar si es follaje o tubérculos); `10.5281/zenodo.7938231` (*Williams et al.*, CC BY, aporta CSV por planta pero falta verificar si es campo abierto o maceta/invernadero).
  - **Descartados para panel móvil:** `10.5281/zenodo.16909345` (SRPLD, super-resolución sintética ×2/×3/×4), `10.5281/zenodo.23195679` (UAV multiespectral, no móvil), `10.5281/zenodo.22108165` (etiquetas derivadas de riesgo meteorológico, no incidencia observada), `10.5281/zenodo.23941775` (sin archivos públicos).
  - **Brecha abierta:** sigue faltando una fuente móvil independiente y verificable con ambos tizones (`early` y `late`) más papa sana y unidades de captura demostrables para cerrar un panel EXTERNAL habilitante para G2.

## 5. Estado en vivo de operación, worker y política

Comprobación en vivo realizada el 2026-11-28:

- Configuración local: `.env`, `.env.example` y `docker-compose.yml` confirman `REAL_INFERENCE_AUTHORIZED=false`.
- Docker (`docker ps -a`):
  - **Worker real (`ml-real`)**: inexistente (ni creado ni en ejecución).
  - **Worker demo (`agrodiagnostico-v1-ai_inference-worker-demo-1`)**: en estado `Up 6 hours (unhealthy)` porque sus dependencias están detenidas.
  - **Bloqueo para consultar políticas en vivo en PostgreSQL**: `agrodiagnostico-v1-postgres-1`, `agrodiagnostico-v1-rabbitmq-1`, `agrodiagnostico-v1-redis-1`, `agrodiagnostico-v1-s3-1`, `agrodiagnostico-v1-diagnosis-1`, `agrodiagnostico-v1-ai_inference-1`, `agrodiagnostico-v1-identity-1`, `agrodiagnostico-v1-notification-1` y `agrodiagnostico-v1-nginx-1` están detenidos (`Exited (0) 6 hours ago`). No se arrancó infraestructura para no alterar el entorno del usuario; la consulta en vivo de la tabla de políticas en PostgreSQL queda bloqueada mientras `agrodiagnostico-v1-postgres-1` permanezca detenido.

## 6. Reproducción e integridad

- Scripts reproducibles: [compare_v150_run07.py](../../scripts/compare_v150_run07.py) y [report_v150_run07.py](../../scripts/report_v150_run07.py).
- Pruebas unitarias: `tests/ml/test_v150_run07.py` junto con toda la suite `tests/ml/test_v150_*.py`.
- Huellas SHA-256 verificadas:
  - Histórico `run-05-heldout/results.json` (intacto): `1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`
  - `run-07/TRAIN.json`: `d48defd655763f0e3f93bcdc7c06649ec694c4895f41745054e47c81e91e2243`
  - `run-07/VAL_CAL.json` (idéntico a run-05): `076ccb71a6c8c00b88201c9e61a502dedea03a742a8b9a036b7df00d504fc1ac`
  - `run-07/VAL_DEC.json` (idéntico a run-05): `ba51777e223cf156266de2a7f96cf983bc3324db6584d472fa17b208bc7b59ea`
  - `run-07/aspect.safetensors`: `9dfaccb4d8968cd24bfce380e47d7724fb8f25e937b183f3b1845885ae5e564b`
  - `run-07/admission.json`: `59bde72189ba2d39bcdcc2026cd5a6ec6a2390bc3aea5a74c69cc045672c345b`
  - `run-07/policy-comparison.json`: `a82615319cc8fab0f398c8471396507a3a5f47d9b269c22edae57209d270aef7`
