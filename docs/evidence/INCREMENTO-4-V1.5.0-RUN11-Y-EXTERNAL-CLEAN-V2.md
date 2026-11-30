# Run-11 (`soup_r11_opt`) y evaluación académica sellada `EXTERNAL-v2` (`PlantDoc` + `iNaturalist`, 250 fotos)

28 de noviembre de 2026. Este expediente documenta: (1) la ampliación de `TRAIN` en `run-11` y el nuevo Model Soup ganador en `VAL DEC` (**`soup_r11_opt`**, `EfficientNet-B0`, `F1 0,8159`, `ECE 0,0810`, `7/8` criterios), (2) la auditoría visual de `10.5281/zenodo.7938231` (plántulas en maceta/invernadero, excluido de campo) y (3) la evaluación académica de intento único sobre el panel limpio **`v1.5.0-external-clean-v2-250`** (`50/50/50/100 = 250` fotos inéditas). **Decisión automática: `ACADEMIC_FAIL` (`4/8` criterios cumplidos). `G2` permanece ABIERTO, `REAL_INFERENCE_AUTHORIZED=false`, `ml-real` sigue inactivo y `run-05` + `Lemberge` se conservan intactos.**

## 1. Run-11: diversificación de `TRAIN` y selección en `VAL DEC`

- **Ampliación de `TRAIN` (`1.328` originales en `414` bloques disjuntos, `+21` fotos nuevas verificadas visualmente y por metadatos de hospedador en papa):**
  - `+12` `POTATO_EARLY_BLIGHT` (*Alternaria solani* en follaje de papa: `10` observaciones iNaturalist + `2` Wikimedia Commons `CC BY-SA`; excluidos tomate, *Solanum nigrum*, álamo, frutos y microscopía).
  - `+9` `POTATO_LATE_BLIGHT` (*Phytophthora infestans* en follaje de papa: `9` observaciones iNaturalist; excluidos frutos, tubérculos, macetas y periódicos).
  - `VAL_CAL` (`212`), `VAL_DEC` (`287`) y `Campo 84` (`84`) se conservaron byte a byte idénticos a `run-05..10`.
- **Entrenamiento (`EfficientNet-B0`, 14 épocas, EMA `0,94`, muestreo `sqrt(n_source)`, `label_smoothing=0,06`) y Model Soup:**
  - `effb0_r11_bal` (`seed=1511`, pesos `[1,22, 1,28, 1,00, 1,10]`): mejor época 5 (`6/8`, `F1 0,8026`, `recE 62/80`, `fH 2/88`, `fO 2/43`).
  - `effb0_r11_strong_reject` (`seed=1512`, pesos `[1,18, 1,32, 1,00, 1,18]`): mejor época 5 (`5/8`, `F1 0,7831`, `recL 58/76`, `fO 2/43`).
  - **Ganador en `VAL DEC` — `soup_r11_opt` (`0,4·r09 + 0,2·r11a + 0,4·r11b`, `T=0,50`, umbral `0,35`, `11,62 ms` mediana CPU):**
    - **`VAL DEC`**: **`7/8` criterios G0**, **`F1 macro 0,8159`** (nuevo máximo con `7/8`), `recL 63/76 (82,9 %)`, `recE 55/80 (68,8 %)`, cobertura `128/156 (82,1 %)`, error selectivo `10/128 (7,8 %)`, sanas publicadas `3/88 (3,4 %)`, otros publicados `2/43 (4,7 %)`, **`ECE 0,0810`**.
    - **`Campo 84`**: `F1 0,4641`, **`0/22` (`0,0 %`) sanas publicadas**, `6/9` tardío con `0` confusiones a temprano, `2/3` temprano.

## 2. Auditoría de reserva `10.5281/zenodo.7938231`

Se descargó `pot_data_withimgnames_fullset.csv` (`110` plantas `Plant_no 1..110`) y `6` fotografías de muestra (`IMG_8001..8276.JPG`). El cribado visual confirmó que se trata de **plántulas de papa en maceta sobre hojas blancas de calibración con marco negro en invernadero**, por lo que no califica como panel de campo abierto y queda registrado como excluido de `EXTERNAL` de campo.

## 3. Panel `v1.5.0-external-clean-v2-250`: composición, fugas y huellas

| Artefacto | SHA-256 |
| --- | --- |
| `run-11/TRAIN.json` (`1.328` fotos) | `0bbf1624f35f694de2b8757961106cc3dc851ab5cf4b4c021ba795eaac218c6b` |
| `run-11/soup_r11_opt.safetensors` | `56208cd8d5102bf0355bb3bb3e1c0987989d7c3d9c3e39645884c8a5e4052b8e` |
| `run-11/bundle.json` | `eaa1f5ce049e2d55ecef98fa31eefa88fce57484012f46a64d94bb4f2d6c41c9` |
| `external-v150-clean-v2/sealed/manifest.json` (`250` fotos) | `e17b90949e6ba915af5ec45b1007706b4068ca77f672da975ad23536ea8d65b7` |
| `external-v150-clean-v2/sealed/audit.json` (`472` candidatas) | `3ad71e3331b50efbce9932f41f6f350d14896ebcbbc41c8e78b0b6647c4f6bf6` |
| `external-v150-clean-v2/sealed/seal.json` | `16cd38eaeb81f87e7b9ccf590ecf5cb40e1712231e2d3ef8b4eebc2a1293fc41` |
| `external-v150-clean-v2/sealed/attempt.json` | `02a2a564183e9c8b08badba574e5b69869cf850c9233cbfdf44d82c2fee45677` |
| `external-v150-clean-v2/sealed/predictions.json` (`250/250`) | `8e7212dd7b6e2be35e256f63822e3345c78d62a8115bd71e4478c8189879f7ee` |
| `external-v150-clean-v2/sealed/evaluation.json` | `f0e016b78519e2d38fbe96409b0c94acd9751770b4663659e49c141c9de5b524` |

- **Fuentes completamente inéditas para `EXTERNAL-v2`:**
  - `github:pratikkayal/PlantDoc-Dataset` (`CC-BY-4.0`, ACM CoDS-COMAD 2020): `50` `POTATO_EARLY_BLIGHT`, `50` `POTATO_LATE_BLIGHT` y `100` `OTHER_CROP` (`19` clases de follaje de otros cultivos sanos y enfermos: maíz, calabaza, tomate Septoria/mancha bacteriana, manzana, pimiento, uva, cereza, arándano, fresa, durazno, frambuesa, soya).
  - `iNaturalist:2026-11-28:potato-healthy-external-v2` (`CC-BY` / `CC0`, grado investigación): `50` plantas sanas de *Solanum tuberosum* en exterior de **`50` observadores únicos completamente disjuntos** de los `580` tokens de observadores previos de `TRAIN`/`VAL`.
- **Control de fugas (`11.073` SHA-256 y `2.779` dHash de desarrollo/histórico/Lemberge/EXTERNAL-v1):** se detectó y excluyó `1` solapamiento perceptual antes del sello (`0` fugas admitidas), `7` fallos de decodificación/límite, `10` duplicados internos (`5` SHA-256 + `5` dHash), `150` descartes objetivos por cribado visual (marcas de agua Alamy/Shutterstock/Getty/SPL, recortes blancos/azules de estudio, diapositivas con texto, frutos/tubérculos/taza de té y nombres de archivo mal etiquetados) y `54` excedentes por submuestreo determinista equiespaciado.

## 4. Resultados del intento único (`250/250`)

### 4.1 Criterios académicos G0 (`4/8` cumplidos -> `ACADEMIC_FAIL`)

| Criterio | Límite | Medido | Numerador / Denominador | Resultado |
| --- | --- | --- | --- | --- |
| Recall `POTATO_LATE_BLIGHT` | `≥ 0,7600` (`≥ 38/50`) | **`0,7600`** | **`38 / 50`** | **CUMPLE** |
| Cobertura soportada | `≥ 0,7000` (`≥ 70/100`) | **`0,8100`** | **`81 / 100`** | **CUMPLE** |
| Falsas publicaciones en `POTATO_HEALTHY` | `≤ 0,1000` (`≤ 5/50`) | **`0,0200`** | **`1 / 50`** (`49/50` `NO_CONCLUYENTE`) | **CUMPLE** |
| Falsas publicaciones en `OTHER_CROP` | `≤ 0,0500` (`≤ 5/100`) | **`0,0500`** | **`5 / 100`** (`95/100` `NO_CONCLUYENTE`) | **CUMPLE** |
| Macro F1 (clases soportadas) | `≥ 0,7500` | **`0,5923`** | media(`0,5000`, `0,6847`) | NO CUMPLE |
| Recall `POTATO_EARLY_BLIGHT` | `≥ 0,7600` (`≥ 38/50`) | **`0,3800`** | `19 / 50` (precisión `19/26 = 73,1 %`) | NO CUMPLE |
| Error selectivo soportado | `≤ 0,1000` | **`0,2963`** | `24 / 81` (`22` E→L, `2` L→E) | NO CUMPLE |
| ECE en publicaciones | `≤ 0,1000` | **`0,2961`** | `n = 87` (Brier pub `0,2943`; Brier 4c `0,4869`) | NO CUMPLE |

- **Latencia CPU (4 hilos, incluyendo decodificación JPEG + preprocesado + inferencia):** `19,30 ms` mediana (`28,61 ms` media, `89,44 ms` p95), memoria máxima `684,7 MiB`.

### 4.2 Matriz visible (`4 × 3`) y `argmax` (`4 × 4`)

| Estrato real (`n`) | Visible `EARLY` | Visible `LATE` | Visible `NO_CONCLUYENTE` | `argmax` `EARLY` | `argmax` `LATE` | `argmax` `HEALTHY` | `argmax` `OTHER` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `POTATO_EARLY_BLIGHT` (`50`) | 19 | 22 | 9 | 19 | 22 | 0 | 9 |
| `POTATO_LATE_BLIGHT` (`50`) | 2 | **38** | 10 | 2 | **38** | 1 | 9 |
| `POTATO_HEALTHY` (`50`) | 1 | 0 | **49** | 1 | 0 | **38** | 11 |
| `OTHER_CROP` (`100`) | 4 | 1 | **95** | 4 | 1 | 13 | **82** |

Desglose destacado de `OTHER_CROP` (`95/100` rechazados correctamente): maíz (`40/40`: `13/13` Gray leaf spot, `13/13` Corn leaf blight, `14/14` Corn rust), pimiento (`7/7`), tomate mancha bacteriana (`5/5`), manzana roya (`5/5`), calabaza oídio (`14/15`), uva podredumbre negra (`4/5`), tomate Septoria (`2/4`, `2` FP temprano).

## 5. Diagnóstico y estado de gobierno

1. **Salto real y verificable en datos inéditos:** frente al `2/8` (`F1 0,1665`) del panel anterior, `soup_r11_opt` en `EXTERNAL-v2` alcanzó **`4/8` (`F1 0,5923`)**, validando fuera de distribución la detección de **tizón tardío (`38/50 = 76 %`)**, el rechazo de **papa sana (`49/50 = 98 %`)**, el rechazo de **otros cultivos (`95/100 = 95 %` en 19 clases)** y la **cobertura (`81 %`)**.
2. **Cuello de botella único y localizado:** **`22/50` fotos de tizón temprano fueron clasificadas como tizón tardío** (frente a solo `2/50` en sentido inverso). Esto refleja dos causas directas: (a) el sesgo de pesos hacia `LATE` en `r09`/`r11b` (`1,35`/`1,32`) y (b) que el `91 %` (`283/311`) de `POTATO_EARLY_BLIGHT` en `TRAIN` proviene todavía de una sola campaña (`zenodo.8286529`).
3. **Gobierno:** `v1.5.0-external-clean-v2-250`, `PlantDoc` y `iNaturalist:2026-11-28:potato-healthy-external-v2` pasan a **`observed: true` / `eligible_for_future_external: false`**. `G2` permanece abierto, `REAL_INFERENCE_AUTHORIZED=false` y `ml-real` sigue inactivo.
