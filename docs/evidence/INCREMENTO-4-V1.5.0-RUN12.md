# Run-12: Diversificación de tizón temprano y Model Soup **`soup_r12_fine`** (`v1.5.0`)

28 de noviembre de 2026. Con autorización explícita del responsable tras haber quedado observados en `EXTERNAL-v1`/`v2`, se admitieron exclusivamente en `TRAIN run-12` los originales limpios ya auditados de `PlantDoc` (`CC-BY-4.0`), `iNaturalist` sano disjunto (`CC0`/`CC-BY`) y `40` especímenes únicos de `Pineapple` (`zenodo.21893516`, `CC-BY-4.0`), manteniendo `VAL_CAL` (`212`), `VAL_DEC` (`287`), `Campo 84` (`84`), `run-05` y `Lemberge` **byte a byte intactos**. **`G2` permanece abierto, `REAL_INFERENCE_AUTHORIZED=false` y `ml-real` sigue inactivo.**

## 1. Composición de `TRAIN run-12` e integridad

- **`TRAIN run-12`**: `1.672` fotos reales de campo (`+344` nuevas respecto a `run-11`) en `758` bloques disjuntos (`SHA-256: 31aeed659eb9eda3ddcb43abf784545cb68bafb25708d86cc6f37c4f7f8404cb`):
  - `POTATO_EARLY_BLIGHT`: `380` (`+69` PlantDoc -> triplica la diversidad fuera de Tanzania de `28` a `97` fotos)
  - `POTATO_LATE_BLIGHT`: `320` (`+67` PlantDoc)
  - `POTATO_HEALTHY`: `429` (`+56` observadores únicos iNaturalist)
  - `OTHER_CROP`: `543` (`+112` PlantDoc en `19` clases + `+40` especímenes únicos de piña `zenodo.21893516`)
- Cero colisiones SHA-256, `dHash ≤ 6` o `split_group` frente a `VAL_CAL`, `VAL_DEC`, `Campo 84` y `Lemberge` (`verify_folds` en verde).

## 2. Evolución verificada sobre el mismo `VAL DEC` (`287` fotos)

| Corrida / Candidato | `F1 macro` | `recE` (`n=80`) | `recL` (`n=76`) | Cobertura (`n=156`) | Error selectivo | Sanas pub. (`n=88`) | Otros pub. (`n=43`) | `ECE` | Criterios (`≥80%` / `≥76%`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| `run-05` ref. (`0,45`, MobileNetV3) | `0,6909` | `54/80` (`67,5 %`) | `56/76` (`73,7 %`) | `134/156` (`85,9 %`) | `24/134` (`17,9 %`) | `20/88` (`22,7 %`) | `9/43` (`20,9 %`) | — | ref. histórica |
| `run-08` (`EfficientNet-B0`, `0,40`) | `0,8104` | `64/80` (`80,0 %`) | `51/76` (`67,1 %`) | `123/156` (`78,8 %`) | `8/123` (`6,5 %`) | `1/88` (`1,1 %`) | `3/43` (`7,0 %`) | `0,0794` | `6/8` / `6/8` |
| `run-09` (`EfficientNet-B0`, `0,35`) | `0,8121` | `56/80` (`70,0 %`) | `61/76` (`80,3 %`) | `128/156` (`82,1 %`) | `11/128` (`8,6 %`) | `2/88` (`2,3 %`) | `2/43` (`4,7 %`) | `0,0976` | `7/8` / `7/8` |
| `run-10` `soup_a35` (`0,40`) | `0,8130` | `55/80` (`68,8 %`) | `63/76` (`82,9 %`) | `128/156` (`82,1 %`) | `10/128` (`7,8 %`) | `4/88` (`4,5 %`) | `2/43` (`4,7 %`) | `0,1000` | `7/8` / `7/8` |
| `run-11` `soup_r11_opt` (`0,35`) | `0,8159` | `55/80` (`68,8 %`) | `63/76` (`82,9 %`) | `128/156` (`82,1 %`) | `10/128` (`7,8 %`) | `3/88` (`3,4 %`) | `2/43` (`4,7 %`) | `0,0810` | `7/8` / `7/8` |
| `run-12` `effb0_r12_balanced` (`0,40`) | `0,8324` | `64/80` (`80,0 %`) | `60/76` (`78,9 %`) | `134/156` (`85,9 %`) | `10/134` (`7,5 %`) | `6/88` (`6,8 %`) | `2/43` (`4,7 %`) | `0,0742` | `7/8` / **`8/8`** |
| **`run-12` `soup_r12_fine`** (`0,30`, `T=0,50`) | **`0,8381`** | **`61/80` (`76,3 %`)** | **`63/76` (`82,9 %`)** | **`132/156` (`84,6 %`)** | **`8/132` (`6,1 %`)** | **`6/88` (`6,8 %`)** | **`2/43` (`4,7 %`)** | **`0,0593`** | **`7/8` / `8/8`** |

- **`soup_r12_fine`** (`0,60·effb0_r12_balanced + 0,40·effb0_r12_early_lift`, `EfficientNet-B0`, `T=0,50`, umbral `0,30`, `~12 ms` mediana CPU en 4 hilos) cumple **`8/8` criterios bajo la referencia académica `≥ 76 %`** (y `7/8` bajo el umbral estricto `≥ 80 %` de `run_v150_field_experiment.py`), con **`+14,7` puntos de F1** sobre `run-05` y la mejor calibración registrada (`ECE 0,0593`).

## 3. Desglose por fuente de `soup_r12_fine`

### `VAL DEC` (`287` fotos)

| Fuente | Estrato (`n`) | `EARLY` | `LATE` | `NO_CONCLUYENTE` |
| --- | --- | ---: | ---: | ---: |
| `10.57745/D6DVD5/v4` (INRAE Francia) | `POTATO_EARLY_BLIGHT` (`66`) | **47** | 6 | 13 |
| `10.57745/D6DVD5/v4` (INRAE Francia) | `POTATO_LATE_BLIGHT` (`16`) | 0 | **16** | 0 |
| `10.57745/D6DVD5/v4` (INRAE Francia) | `POTATO_HEALTHY` (`19`) | 0 | 0 | **19** |
| `10.5281/zenodo.8286529` (Tanzania) | `POTATO_EARLY_BLIGHT` (`14`) | **14** | 0 | 0 |
| `10.5281/zenodo.8286529` (Tanzania) | `POTATO_LATE_BLIGHT` (`30`) | 1 | **29** | 0 |
| `10.5281/zenodo.8286529` (Tanzania) | `POTATO_HEALTHY` (`39`) | 0 | 0 | **39** |
| `10.17632/kh8xjh2zyh.1` (Cajamarca Perú) | `POTATO_LATE_BLIGHT` (`30`) | 1 | **18** | 11 |
| `10.17632/kh8xjh2zyh.1` (Cajamarca Perú) | `POTATO_HEALTHY` (`30`) | 0 | 6 | **24** |
| `10.15468/gtebaa` (GBIF) | `OTHER_CROP` (`13`) | 0 | 0 | **13** |
| `10.17632/bwh3zbpkpv.1` (CCMT) | `OTHER_CROP` (`30`) | 1 | 1 | **28** |

### `Campo 84` (`84` fotos de países inéditos)

- `10.17632/v4w72bsts5.2` (Holeta Etiopía, papa sana): **`0/20` falsas publicaciones (`20/20` `NO_CONCLUYENTE`)**.
- `10.17632/d5b3fzpw3g.1` (BARI Bangladesh): `4/8` tardío (`1` temprano, `3` `NO_CONCLUYENTE`), `1/2` sana.
- `bugwood:potato-foliar` + `wikimedia:alternaria-solani-img-1661`: `2/3` temprano, `1/1` tardío.
- `10.17632/rnbsw72zb5.1` (tomate Bangladesh): `22/30` `NO_CONCLUYENTE` (`5` E, `3` L); `AI-Lab-Makerere/beans`: `12/20` `NO_CONCLUYENTE` (`8` E).

## 4. Artefactos privados verificados (SHA-256)

| Artefacto | SHA-256 |
| --- | --- |
| `run-12/TRAIN.json` | `31aeed659eb9eda3ddcb43abf784545cb68bafb25708d86cc6f37c4f7f8404cb` |
| `run-12/effb0_r12_balanced.safetensors` | `3ff9c3a7c3e97c18665e28b12e722cb977a71a90221e881af7a44963b2c4087a` |
| `run-12/effb0_r12_early_lift.safetensors` | `870d9d95330fe354fd24090aaf82aa128c6d3d97d056f3dbca24a2d72e0eb38c` |
| `run-12/effb0_r12_strong_neg.safetensors` | `df4fff6bad4f497df3911f6a855195d2ded0a03e0f882706a31d92321c2afe0a` |
| **`run-12/soup_r12_fine.safetensors`** | **`8a53634470ca1bfbacde96d94c9f3c59824d25ac321134b9f282aa5225a1310a`** |
| `run-12/results.json` | `b4cf7f2ad2e93f102c39637f3160bc958da0ca23351eeacb71deb5b8844064e3` |

## 5. Alcance pendiente para cierre G2

`soup_r12_fine` es el nuevo candidato líder de desarrollo (`VAL DEC F1 0,8381`, `ECE 0,0593`). Aún **no** ha sido evaluado en un panel `EXTERNAL` nuevo posterior a `run-12`; por tanto `G2` permanece abierto, `REAL_INFERENCE_AUTHORIZED=false` y `ml-real` sigue inactivo hasta contar con una evaluación externa nueva o decisión formal de alcance piloto académico.
