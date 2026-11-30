# Evaluación académica de intento único — Panel EXTERNAL móvil 250 (`v1.5.0`, `soup_a35`)

28 de noviembre de 2026. Evaluación de intento único sobre el candidato de desarrollo congelado **`soup_a35`** (`EfficientNet-B0`, `T=0,50`, umbral `0,40`, `ASPECT_FIT_224_NEUTRAL_PAD`) frente al panel móvil sellado `v1.5.0-external-mobile-250` (`50/50/50/100 = 250` fotos). **Decisión automática: `ACADEMIC_FAIL` (`2/8` criterios). G2 permanece ABIERTO, `REAL_INFERENCE_AUTHORIZED=false`, el worker `ml-real` sigue inactivo y `run-05` + `Lemberge` se conservan intactos.**

## 1. Identidad congelada, sello y bloqueos

| Artefacto | SHA-256 |
| --- | --- |
| Bundle congelado (`run-10-soup/bundle.json`) | `25e7f9f8bc97cbcdd34cfb7f1eb342f58277fb219fbd5cf2f3c9319949e5d797` |
| Pesos (`run-10-soup/soup_a35.safetensors`) | `6e420e4964e35914260073ca370e7cc43a31c852a7987c1eb9a54ca715ef0993` |
| Manifiesto sellado (`sealed/manifest.json`, 250 fotos) | `9cf34772b80c221fc1513c50599460422fd1b40b61f6ae53150396913dca737e` |
| Auditoría completa (`sealed/audit.json`, 328 candidatas) | `ba89757241dc5de4b1b7bc974818e224249806904af77da5bb9c4b948be6d00f` |
| Sello inmutable (`sealed/seal.json`) | `06f0da396d917285cc42fd155407ecd3feea35098ab6b50205f17d84e03c299e` |
| Bloqueo atómico (`sealed/attempt.json`) | `26d93b0df4c56484a41a4f757cd63d3497bce14789d55f125f7d7f200765ba6b` |
| Predicciones del intento único (`sealed/predictions.json`, 250/250) | `1fe169a837e0a208bd203c205346af1e5cfe69cb99dcdb212ae2cf5f20efa83c` |
| Resumen verificado (`sealed/evaluation.json`) | `21bd28028544a59c7ab484f08c8ad74772dfa58750ee0c5fdf3eb9be2696f525` |

Nota de ejecución: la inferencia de las `250/250` fotos concluyó en `35,68 s` de reloj de pared (`142,72 ms/foto` incluyendo decodificación JPEG de 12–16 MP y preprocesado `ASPECT_FIT_224_NEUTRAL_PAD`; latencia de tensor CPU de `soup_a35` medida en `run-10-soup/results.json`: `12–14 ms` mediana en 4 hilos). Un error de tipo al formatear `probabilities` (lista vs diccionario) en `compute_calibration` detuvo la escritura de `evaluation.json` *después* de guardar `predictions.json` (`250/250`) y `progress.json` (`complete=true`). El bloqueo `attempt.json` permaneció intacto, el modelo **no se volvió a ejecutar** y `evaluation.json` se resumió en modo solo lectura sobre `predictions.json` verificado por SHA-256.

## 2. Composición, preflight y control de fugas

- **Extracción acotada vía HTTP Range 206 (`328` candidatas, `920,17 MB`, CRC-32 verificado):**
  - `10.5281/zenodo.17553016` (`CC BY 4.0`, Mduma & Mtali, dic-2024): `72` `EARLYBLT_1..9.zip`, `72` `LATEBLT_1..6.zip`, `72` `HEALTHY_1..6.zip`.
  - `10.5281/zenodo.21893516` (`CC BY 4.0`, Raj et al., Kerala, India): `112` originales no aumentados (`1` foto por `Specimen_ID` único; `28` por subclase de piña).
- **Control de fugas contra `10.802` SHA-256 y `2.508` dHash de desarrollo (`run-05..09`, `VAL_CAL`, `VAL_DEC`, `Campo 84`, `run-04-external`, `Lemberge`, histórico `v1.3..v1.4`):**
  - Colisiones exactas SHA-256: **`0`**.
  - Colisiones perceptuales (`dHash ≤ 6`): **`0`**.
- **Exclusiones objetivas previas al sello (`78/328`):**
  - `1` fallo de decodificación/límite (`decode_image_to_rgb`), `2` duplicados internos SHA-256, `5` duplicados internos `dHash ≤ 6`, `5` ráfagas visuales repetidas de la misma hoja en `LATEBLT_6.zip`, `4` recortes no nativos (`1` en `EARLYBLT_2`, `3` en `LATEBLT_5`), `61` excedente por submuestreo determinista equiespaciado hasta la cuota exacta `50/50/50/100`.
- **Limitaciones de alcance declaradas antes del sello:**
  - `10.5281/zenodo.17553016` comparte institución y región (Mbeya, Tanzania) con `zenodo.8286529` (2022–2023) y carece de ID de planta o confirmación etiológica de laboratorio por archivo; `HEALTHY_1..6.zip` carece de EXIF.
  - `10.5281/zenodo.21893516` sí aporta `100` especímenes físicos independientes verificables por `Specimen_ID`.

## 3. Resultados del intento único (`250/250`)

### 3.1 Criterios académicos G0 predeclarados (`2/8` cumplidos -> `ACADEMIC_FAIL`)

| Criterio | Límite predeclarado | Medido | Numerador / Denominador | Resultado |
| --- | --- | --- | --- | --- |
| Macro F1 (clases soportadas) | `≥ 0,7500` | **`0,1665`** | media(`0,0513`, `0,2817`) | **NO CUMPLE** |
| Recall `POTATO_EARLY_BLIGHT` | `≥ 0,7600` (`≥ 38/50`) | **`0,0400`** | `2 / 50` | **NO CUMPLE** |
| Recall `POTATO_LATE_BLIGHT` | `≥ 0,7600` (`≥ 38/50`) | **`0,2000`** | `10 / 50` | **NO CUMPLE** |
| Cobertura soportada | `≥ 0,7000` (`≥ 70/100`) | **`0,4800`** | `48 / 100` | **NO CUMPLE** |
| Error selectivo soportado | `≤ 0,1000` | **`0,7500`** | `36 / 48` | **NO CUMPLE** |
| Falsas publicaciones en `POTATO_HEALTHY` | `≤ 0,1000` (`≤ 5/50`) | **`0,0000`** | **`0 / 50`** (`50/50` `NO_CONCLUYENTE`) | **CUMPLE** |
| Falsas publicaciones en `OTHER_CROP` | `≤ 0,0500` (`≤ 5/100`) | **`0,0100`** | **`1 / 100`** (`99/100` `NO_CONCLUYENTE`) | **CUMPLE** |
| ECE en publicaciones soportadas | `≤ 0,1000` | **`0,5236`** | `n = 49` (Brier pub `0,5193`; Brier 4c `0,5656`) | **NO CUMPLE** |

### 3.2 Matriz visible (`4 × 3`) y matriz técnica `argmax` (`4 × 4`)

| Estrato real (`n`) | Visible `EARLY` | Visible `LATE` | Visible `NO_CONCLUYENTE` | `argmax` `EARLY` | `argmax` `LATE` | `argmax` `HEALTHY` | `argmax` `OTHER` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `POTATO_EARLY_BLIGHT` (`50`) | 2 | 11 | 37 | 3 | 11 | 14 | 22 |
| `POTATO_LATE_BLIGHT` (`50`) | 25 | 10 | 15 | 25 | 10 | 4 | 11 |
| `POTATO_HEALTHY` (`50`) | 0 | 0 | **50** | 0 | 0 | **50** | 0 |
| `OTHER_CROP` (`100`) | 1 | 0 | **99** | 1 | 0 | 0 | **99** |

Causas de abstención (`201/250 = 80,4 %`): `REJECT_CLASS_ARGMAX = 200`, `BELOW_THRESHOLD = 1`.

### 3.3 Desglose por subclase, cámara y fecha EXIF

| Corte | `n` | `EARLY` | `LATE` | `NO_CONCLUYENTE` |
| --- | ---: | ---: | ---: | ---: |
| `OTHER_CROP \| Pineapple:Healthy` | 25 | 0 | 0 | 25 |
| `OTHER_CROP \| Pineapple:Leaf Blight` | 25 | 0 | 0 | 25 |
| `OTHER_CROP \| Pineapple:Mealy Bug Wilt` | 25 | 0 | 0 | 25 |
| `OTHER_CROP \| Pineapple:Fusarium` | 25 | 1 | 0 | 24 |
| `OTHER_CROP \| motorola edge 50 pro` | 52 | 0 | 0 | 52 |
| `OTHER_CROP \| Redmi Note 14 5G` | 27 | 0 | 0 | 27 |
| `OTHER_CROP \| Canon EOS 70D` | 21 | 1 | 0 | 20 |
| `POTATO_HEALTHY \| NO_EXIF` | 50 | 0 | 0 | 50 |
| `POTATO_EARLY_BLIGHT \| SOG04 (2024:12:13)` | 39 | 1 | 7 | 31 |
| `POTATO_EARLY_BLIGHT \| SM-A115F (2024:12:13)` | 11 | 1 | 4 | 6 |
| `POTATO_LATE_BLIGHT \| SOG04 (2024:12:05)` | 32 | 17 | 6 | 9 |
| `POTATO_LATE_BLIGHT \| SOG04 (2024:12:13)` | 18 | 8 | 4 | 6 |

## 4. Diagnóstico técnico honesto y estado de compuertas

1. **Seguridad ante negativos validada fuera de distribución:** el filtro de rechazo (`POTATO_HEALTHY` `0/50`, `OTHER_CROP` `1/100` en 100 especímenes inéditos de piña —75 % con lesiones necróticas severas—) generalizó con precisión casi perfecta (`99,3 %` de rechazo combinado).
2. **Falla severa de generalización y discriminación `EARLY` ↔ `LATE`:** en hojas enfermas de `zenodo.17553016` el modelo falló por dos vías simultáneas:
   - **Sobre-abstención por cambio de encuadre/cámara (`51/100`):** `33/100` hojas de papa enfermas posadas sobre suelo oscuro dispararon `argmax=OTHER_CROP` y `18/100` dispararon `argmax=POTATO_HEALTHY`.
   - **Inversión severa entre tizones (`36/48 = 75 %` de error selectivo):** `25/50` de `LATEBLT` se publicaron como `POTATO_EARLY_BLIGHT` y `11/50` de `EARLYBLT` como `POTATO_LATE_BLIGHT`. Las hojas de contacto previas a la evaluación mostraron además que `EARLYBLT` de `17553016` contiene lesiones marginales pálidas/acuosas y hojas casi asintomáticas sobre suelo, mientras `LATEBLT` contiene hojas amarillentas con motas oscuras densas; sin confirmación etiológica/PCR por archivo no puede separarse cuánto corresponde a error del modelo y cuánto a discrepancia de etiquetado visual de la fuente. En cualquier caso, el modelo **no demuestra discriminación confiable de campo** entre ambos tizones.
3. **Acción de gobierno:**
   - El panel `v1.5.0-external-mobile-250` y sus dos fuentes (`10.5281/zenodo.17553016`, `10.5281/zenodo.21893516`) pasan a estado **`observed: true` / `eligible_for_future_external: false`** en `ml/manifests/source-roles.v1.5.json`.
   - **`G2` permanece ABIERTO**, **`REAL_INFERENCE_AUTHORIZED=false`**, `ml-real` sigue inactivo y `soup_a35` **NO se promociona**.
   - El siguiente paso hacia producción real exige recolectar/auditar fotografías móviles con **confirmación agronómica independiente de síntomas `Alternaria` vs `Phytophthora`** (idealmente en la zona objetivo Perú/Andes con ID de planta/parcela), no volver a evaluar sobre `17553016`/`21893516`.
