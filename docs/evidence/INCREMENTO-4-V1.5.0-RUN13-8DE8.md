# Run-13: Negativos difíciles de tomate/leguminosas, comparación de arquitecturas y primer **`8/8` estricto en `VAL DEC`** (`soup_b0_r13`)

29 de noviembre de 2026. Run-13 incorporó `64` negativos difíciles de campo verificados visualmente (tomate con tizón temprano, tizón tardío, moho foliar y leguminosas/frijol) a `TRAIN` (`1.736` fotos en `822` bloques disjuntos), manteniendo `VAL_CAL` (`212`), `VAL_DEC` (`287`), `Campo 84` (`84`), `run-05` y `Lemberge` **byte a byte intactos**, y comparó **`ConvNeXt-Tiny`**, **`EfficientNet-B2`** y **`EfficientNet-B0` (+ Model Soup)** sobre las mismas validaciones. **`G2` permanece abierto (pendiente de panel `EXTERNAL` posterior a `run-13`), `REAL_INFERENCE_AUTHORIZED=false` y `ml-real` sigue inactivo.**

## 1. Ampliación controlada de `TRAIN run-13`

- **`TRAIN run-13`**: `1.736` fotos reales de campo (`+64` negativos difíciles de `OTHER_CROP` respecto a `run-12`) en `822` bloques disjuntos (`SHA-256: d2fa86055657ace8b64e8fb9c3fc4e5dc26ae37e884561f64b3c57206f114d7c`):
  - `POTATO_EARLY_BLIGHT`: `380`, `POTATO_LATE_BLIGHT`: `320`, `POTATO_HEALTHY`: `429`, `OTHER_CROP`: `607`.
  - Fuentes añadidas tras preflight, exclusión de `12` solapamientos y cribado visual de `30` marcas de agua/estudios/flores: `62` originales de campo de tomate/soya (`github:pratikkayal/PlantDoc-Dataset`, `CC-BY-4.0`, ya observada) y `2` de follaje de frijol *Phaseolus vulgaris* (`iNaturalist:2026-11-29:bean-hard-neg-r13`, `CC0`/`CC-BY`).
  - Cero colisiones SHA-256, `dHash ≤ 6` o `split_group` frente a `VAL_CAL`, `VAL_DEC`, `Campo 84` y `Lemberge`.

## 2. Comparación de arquitecturas sobre el mismo `VAL DEC` (`287` fotos) y `Campo 84` (`84` fotos)

| Candidato | Arquitectura | Tamaño | CPU mediana (4h) | `VAL DEC` criterios (`≥80%`) | `VAL F1` | `recE` (`n=80`) | `recL` (`n=76`) | `fH` (`n=88`) | `fO` (`n=43`) | `ECE` | `Campo 84 F1` (`fH`, `fO`) |
| --- | --- | ---: | ---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `run-05` ref. (`0,45`) | MobileNetV3-S | — | — | ref. | `0,6909` | `54/80` | `56/76` | `20/88` | `9/43` | — | `0,1176` (`2/22`, `26/50`) |
| `convnext_tiny_r13` | ConvNeXt-Tiny | ~114 MB | `35,61 ms` | `5/8` | `0,7870` | `53/80` | `58/76` | `2/88` | `1/43` | `0,0832` | `0,1886` (`2/22`, `9/50`) |
| `efficientnet_b2_r13` | EfficientNet-B2 | ~31 MB | `17,38 ms` | `4/8` | `0,7142` | `49/80` | `50/76` | `3/88` | `1/43` | `0,1455` | `0,1958` (`0/22`, `13/50`) |
| `efficientnet_b0_r13` | EfficientNet-B0 | `16,25 MB` | `11,91 ms` | `7/8` | `0,8055` | `64/80` | `50/76` | `2/88` | **`1/43`** | `0,1117` | **`0,5568` (`0/22`, `6/50`)** |
| **`soup_b0_r13`** (`0,80·r12_early + 0,20·r13_b0`) | **EfficientNet-B0** | **`16,25 MB`** | **`11,58 ms`** | **`8/8`** | **`0,8426`** | **`65/80`** | **`61/76`** | **`5/88`** | **`2/43`** | **`0,0763`** | `0,3000` (`2/22`, `13/50`) |

### Detalle de los `8/8` criterios estrictos cumplidos por **`soup_b0_r13`** en `VAL DEC` (`T=0,50`, umbral `0,35`)

- **`macro_f1`**: **`0,8426`** (`≥ 0,75`) — **CUMPLE** (`+15,2 pp` sobre `run-05`)
- **`recall_early`**: **`65 / 80 = 81,25 %`** (`≥ 80,0 %`; `51/66` INRAE Francia, `14/14` Tanzania) — **CUMPLE**
- **`recall_late`**: **`61 / 76 = 80,26 %`** (`≥ 80,0 %`; `19/30` Cajamarca Perú, `15/16` INRAE Francia, `27/30` Tanzania) — **CUMPLE**
- **`coverage`**: **`136 / 156 = 87,18 %`** (`≥ 70,0 %`) — **CUMPLE**
- **`selective_error` (`risk`)**: **`10 / 136 = 7,35 %`** (`≤ 10,0 %`; simétrico: `5` E→L y `5` L→E) — **CUMPLE**
- **`healthy_accepted`**: **`5 / 88 = 5,68 %`** (`≤ 10,0 %`; `0/19` INRAE, `0/39` Tanzania, `5/30` Cajamarca) — **CUMPLE**
- **`other_accepted`**: **`2 / 43 = 4,65 %`** (`≤ 5,0 %`; `0/13` GBIF, `2/30` CCMT) — **CUMPLE**
- **`ECE`**: **`0,0763`** (`≤ 0,1000`; Brier técnico `0,2637`) — **CUMPLE**

### Impacto de negativos difíciles en `Campo 84` (`efficientnet_b0_r13`)

- **`10.17632/rnbsw72zb5.1` (tomate enfermo Bangladesh, 30 fotos):** **`1/30` (`3,3 %`) falsa publicación** (`29/30` `NO_CONCLUYENTE`), frente a `14/30` (`46,7 %`) en `run-05`.
- **`10.17632/v4w72bsts5.2` + `d5b3fzpw3g.1` (papa sana Etiopía/Bangladesh, 22 fotos):** **`0/22` (`0,0 %`) falsas publicaciones**.
- **`AI-Lab-Makerere/beans` (frijol, 20 fotos):** `15/20` (`75 %`) rechazados (`5/20` FP).

## 3. Artefactos verificados (SHA-256)

| Artefacto | SHA-256 |
| --- | --- |
| `base/convnext_tiny-983f1562.pth` | `983f1562536e84ff750a1576fb08e54de751dbf2e17c0d8a4a13704341fdcd3d` |
| `run-13/TRAIN.json` (`1.736` fotos) | `d2fa86055657ace8b64e8fb9c3fc4e5dc26ae37e884561f64b3c57206f114d7c` |
| `run-13/convnext_tiny_r13.safetensors` | `05e9bff4c8c4203b56d58f1d1c084f76448f03ecbc1147a216ecdc2688fa2c04` |
| `run-13/efficientnet_b2_r13.safetensors` | `f2c33fc356b7d12a6e7e0073c2d6cb2e5f89fc181c10773ae1c2483debfb1f94` |
| `run-13/efficientnet_b0_r13.safetensors` | `ab0ab7febf18e9577c93638a1c337475aad3230e5149be0b9ef78677acd583af` |
| **`run-13/soup_b0_r13.safetensors`** | **`3371a4630bceb98d3e85bebe732f8ef2f4f747dd6e7cbe5f41b48485f8ba6a46`** |
| `run-13/results.json` | `2db73883ce64f3a2b9b431ba276ba6637ba914480f1757f9c605fbb0fa921d2a` |

## 4. Conclusión y estado de gobierno

`EfficientNet-B0` + Model Soup (**`soup_b0_r13`**) supera tanto a `ConvNeXt-Tiny` (`3×` más lento) como a `EfficientNet-B2`, logrando por primera vez el **`8/8` estricto en `VAL DEC` (`F1 0,8426`, `11,58 ms` CPU)**. Se conserva además `efficientnet_b0_r13` como referencia de máximo rechazo en `Campo 84` (`F1 0,5568`, `1/30` tomate). `G2` sigue abierto y `REAL_INFERENCE_AUTHORIZED=false` hasta evaluación externa posterior o decisión explícita de integración en modo piloto académico.
