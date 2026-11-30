# Run-09 · Refuerzo de tizón tardío en campo y negativos difíciles de otros cultivos

28 de noviembre de 2026. Uso académico local. **`EfficientNet-B0 (run-09)` cumple 7 de 8 criterios G0 propuestos en `VAL DEC` (`F1 macro 0,8121`, recall tardío `61/76 = 80,3 %`, papa sana publicada `2/88 = 2,3 %`, otro cultivo publicado `2/43 = 4,7 %`, `ECE 0,0976`) y cuadruplica el F1 en `Campo 84` respecto a `run-05` (`0,1176 → 0,4641`, y `0,4861` a umbral `0,45`).** G2 sigue abierto y `REAL_INFERENCE_AUTHORIZED=false`.

## 1. Ampliación dirigida de `TRAIN` (`1.307` fotos / `400` bloques)

Sobre `TRAIN run-08` (`1.197` fotos) se añadieron **110 originales** curados visualmente y deduplicados frente a `VAL_CAL` (212), `VAL_DEC` (287), `Campo 84` (84) y la reserva aérea de Lemberge (0 cruces de SHA-256, bloque o dHash ≤ 6 en los 6 pares):

- **`POTATO_LATE_BLIGHT` (+8 fotos de planta entera/hoja en campo, +5 bloques → `244` fotos / `18` bloques):** `7` fotos CC-BY-NC de iNaturalist sobre *Solanum tuberosum* y `1` foto CC BY-SA 3.0 de Wikimedia Commons (`Leptinotarsa decemlineata and Phytophthora infestans`). Excluidos 43 archivos (tomate, dibujos históricos, mapas, cítricos y microscopía).
- **`OTHER_CROP` (+102 fotos de negativos difíciles con manchas/roya/tizón foliar, +102 bloques → `391` fotos / `265` bloques):** follaje de frijol común (`Phaseolus vulgaris`, CC BY), roya de frijol (`Uromyces appendiculatus`), mancha foliar de tomate (`Septoria lycopersici`), roya común de maíz (`Puccinia sorghi`) y tizón foliar del norte en maíz (`Exserohilum turcicum`), con licencias CC BY y CC-BY-NC registradas por archivo (uso académico local). Excluidas 29 fotos (esporas en microscopio, vainas, corteza y horizontes lejanos).
- `POTATO_HEALTHY` (`373` / `88` bloques) y `POTATO_EARLY_BLIGHT` (`299` / `29` bloques) se conservaron de `run-08`.

### Ajustes del entrenamiento
- Pérdida ponderada dirigida: `[1,05, 1,35, 1,00, 1,05]` con `label_smoothing=0,06` para reforzar el recall de tizón tardío en encuadres de campo amplio.
- Aumentación adicional exclusiva de `TRAIN`: 25 % de encuadres alejados (`scale 0,58–0,88`) sobre lienzo tierra/neutro + 45 % `RandomResizedCrop` + 30 % `ASPECT_FIT_224_NEUTRAL_PAD`, volteos, rotación `±22°`, `ColorJitter` y `RandomErasing`. En `VAL` e inferencia se mantiene `ASPECT_FIT_224_NEUTRAL_PAD` determinista.
- Comparación de `efficientnet_b0` (`7f5810bc...`) y `efficientnet_b2` (`c35c147384e385a5...`), `14` épocas (`3` `HEAD` + `11` `FINE_TUNE` con `lr=1,2e-4` backbone / `4e-4` cabeza, coseno y evaluación `raw` vs. `EMA`).

## 2. Evolución comparativa en `VAL DEC` (287) y `Campo 84` (84)

| Panel y modelo | Umbral | Recall temprano | Recall tardío | Cobertura | Confusiones (err. sel.) | Sana pub. | Otro pub. | ECE | F1 macro |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `VAL DEC` · `05 prop.` (ref. hist.) | 0,45 | 54/80 (67,5 %) | 56/76 (73,7 %) | 134/156 (85,9 %) | 24/134 (17,9 %) | 20/88 (22,7 %) | 9/43 (20,9 %) | — | 0,6909 |
| `VAL DEC` · `08 efficientnet_b0` | 0,40 | **64/80 (80,0 %)** | 51/76 (67,1 %) | 123/156 (78,8 %) | **8/123 (6,5 %)** | **1/88 (1,1 %)** | 3/43 (7,0 %) | **0,0794** | 0,8104 |
| **`VAL DEC` · `09 efficientnet_b0`** | **0,35** | **56/80 (70,0 %)** | **61/76 (80,3 %)** | **128/156 (82,1 %)** | **11/128 (8,6 %)** | **2/88 (2,3 %)** | **2/43 (4,7 %)** | **0,0976** | **0,8121** |
| `VAL DEC` · `09 efficientnet_b2` (EMA) | 0,40 | 42/80 (52,5 %) | 55/76 (72,4 %) | 116/156 (74,4 %) | 19/116 (16,4 %) | 3/88 (3,4 %) | 3/43 (7,0 %) | 0,1047 | 0,6955 |
| `Campo 84` · `05 prop.` (ref. hist.) | 0,45 | 0/3 (0,0 %) | 2/9 (22,2 %) | 3/12 (25,0 %) | 1/3 (33,3 %) | 2/22 (9,1 %) | 26/50 (52,0 %) | — | 0,1176 |
| `Campo 84` · `08 efficientnet_b0` | 0,40 | 1/3 (33,3 %) | 3/9 (33,3 %) | 6/12 (50,0 %) | 2/6 (33,3 %) | **0/22 (0,0 %)** | 20/50 (40,0 %) | — | 0,2708 |
| **`Campo 84` · `09 efficientnet_b0`** | **0,35** | **2/3 (66,7 %)** | **6/9 (66,7 %)** | **9/12 (75,0 %)** | **1/9 (11,1 %)** | **3/22 (13,6 %)** | **11/50 (22,0 %)** | — | **0,4641** |
| `Campo 84` · `09 efficientnet_b0` | 0,45 | 2/3 (66,7 %) | 6/9 (66,7 %) | 9/12 (75,0 %) | 1/9 (11,1 %) | 3/22 (13,6 %) | **10/50 (20,0 %)** | — | **0,4861** |

### Desglose por fuente de `09 efficientnet_b0 (0,35)`

Cada celda muestra `temprano / tardío / abstención_rechazo / abstención_confianza`:

- **Cajamarca (`VAL DEC`):** sana **`0/0/30/0` (100 % rechazo)**; tardío **`0/17/13/0`** (subió de `12/30` a `17/30` sin confusiones a temprano).
- **INRAE (`VAL DEC`):** tardío **`1/15/0/0` (93,8 %)**; sana **`0/0/19/0` (100 % rechazo)**; temprano **`42/9/15/0`** (único descenso frente a `50/66` en `run-08`).
- **Tanzania (`VAL DEC`):** temprano **`14/0/0/0` (100 %)**; tardío **`1/29/0/0` (96,7 %)**; sana **`2/0/37/0` (94,9 %)**.
- **CCMT Ghana y Pl@ntNet (`VAL DEC`):** Ghana **`1/1/28/0`** (`93,3 %` rechazo) y Pl@ntNet **`0/0/13/0` (100 % rechazo)**.
- **Campo 84 (6 fuentes externas):** Tomate Bangladesh bajó de `14/30` (`run-05`) y `11/30` (`run-08`) a **`4/30`** (`86,7 %` rechazo); BARI tardío subió de `2/8` a **`5/8`** (`0` confusiones); Makerere frijol bajó de `12/20` a **`7/20`**; Bugwood `1/2` temprano y `1/1` tardío; Wikimedia `1/1` temprano; BARI sana `0/2`; Holeta sana `3/20`.

Matriz completa en [INCREMENTO-4-V1.5.0-RUN09-POR-FUENTE.csv](INCREMENTO-4-V1.5.0-RUN09-POR-FUENTE.csv).

## 3. Cumplimiento G0 en `VAL DEC`, integridad y pendientes

- **Cumplen 7 de 8 criterios G0 en `VAL DEC` (`09 efficientnet_b0`, `T=0,67`, umbral `0,35`):** F1 macro (`0,8121 ≥ 0,80`), Recall tardío (`61/76 = 80,3 % ≥ 80 %`), Cobertura (`128/156 = 82,1 % ≥ 70 %`), Error selectivo (`11/128 = 8,6 % ≤ 10 %`), Papa sana publicada (`2/88 = 2,3 % ≤ 10 %`) y como `NO_CONCLUYENTE` (`86/88 = 97,7 % ≥ 90 %`), Otro cultivo publicado (`2/43 = 4,7 % ≤ 5 %`) y ECE (`0,0976 ≤ 0,15`).
- **Único criterio pendiente en `VAL DEC`:** Recall temprano (`56/80 = 70,0 %` vs. `≥ 80 %`, concentrado en INRAE Le Rheu donde `run-08` alcanzó `50/66` y `run-09` obtuvo `42/66`).
- **Latencia CPU (4 hilos):** `09 efficientnet_b0` = **`12,37 ms` mediana / `13,53 ms` p95** (`efficientnet_b2` = `17,33 ms` / `19,02 ms`).
- **Integridad:**
  - `run-09/efficientnet_b0.safetensors` SHA-256: `3584b88837a6447f33be79b3dc88780fa93718c6a54e9c06590e48c486f90ed2`
  - `run-09/efficientnet_b2.safetensors` SHA-256: `9828e09b8c23b332c26d411f469ca94cf33897620cf15dd7f9fc802af468f570`
  - `run-05-heldout/results.json` intacto (`1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`) y Lemberge intacta.
- **Estado operativo:** G2 sigue abierto (falta el panel móvil EXTERNAL nuevo con los 4 estratos y grupos verificables) y `REAL_INFERENCE_AUTHORIZED=false`.
