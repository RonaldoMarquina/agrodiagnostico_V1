# Run-08 · Ampliación de campo, aumentaciones reales y comparación de 4 arquitecturas

28 de noviembre de 2026. Uso académico local. **`EfficientNet-B0` en `run-08` logra el mejor resultado de desarrollo del proyecto en `VAL DEC` (`F1 macro 0,8104`, cumpliendo 6 de 8 criterios G0 en `VAL DEC` y bajando falsas publicaciones de papa sana de `20/88` a `1/88` —y `0/88` a umbral `0,45`—).** Los artefactos históricos de `run-05` se conservan intactos. **G2 sigue abierto** (faltan 2 criterios en `VAL DEC` y un panel móvil EXTERNAL independiente) y `REAL_INFERENCE_AUTHORIZED=false`.

## 1. Diagnóstico previo y cambios en el entrenamiento

Las corridas `run-05`–`run-07` estaban limitadas por cuatro cuellos de botella del pipeline:
1. **Backbone casi congelado y muy pocos pasos:** solo 6 épocas × 320 exposiciones (`60` pasos totales, 40 en fine-tuning a `lr=1e-5` en los últimos 3 bloques de MobileNetV3-Small).
2. **Sin aumentaciones reales de campo en `run-05/06/07`:** solo volteo horizontal, sin recortes aleatorios, cambios de iluminación/color ni rotaciones.
3. **Sobre-repetición de fuentes pequeñas:** el muestreo uniforme por fuente repetía fuentes de 6 fotos ~27 veces por época.
4. **Sin suavizado de etiquetas:** producía probabilidades sobreconfiadas (`0,98+`) sobre hojas sanas en suelo/sombra.

`run-08` corrige los cuatro puntos de forma controlada sobre las **mismas particiones `VAL_CAL` (212), `VAL_DEC` (287) y `Campo 84` (84) byte a byte**:
- **Ampliación de `TRAIN` (`1.197` originales de campo en `293` bloques distintos):** sobre `run-07` (`1.036`) se añadieron `78` fotos CC BY auditadas de `OTHER_CROP` (maíz, girasol, tomate de `run-04-external`), `56` plantas enteras sanas CC BY de `Solanum tuberosum` (cribado visual de 100 observaciones nuevas en iNaturalist), `21` fotos CC BY de follaje de pimiento/tomate (tras cribado visual y deduplicación dHash/bloque) y `6` fotos de campo de `Phytophthora infestans` en follaje de papa (CC-BY-NC académico local; 45 en tomate o no foliares excluidas).
  - Conteos finales en `TRAIN run-08`: `POTATO_HEALTHY` **373 / 88 bloques**, `POTATO_EARLY_BLIGHT` **299 / 29 bloques**, `OTHER_CROP` **289 / 163 bloques**, `POTATO_LATE_BLIGHT` **236 / 13 bloques**.
  - Aislamiento verificado en los 6 pares (`TRAIN`, `VAL_CAL`, `VAL_DEC`, `Campo 84`): 0 SHA-256 compartidos, 0 bloques compartidos, 0 pares dHash ≤ 6, y 0 cruces con la reserva aérea de Lemberge.
- **Muestreo balanceado por raíz de tamaño de fuente (`sqrt(n_source)`) y bloques:** `240` exposiciones/clase/época (`960`/época), con tope de repetición `≤ 4×` por época para fuentes pequeñas.
- **Aumentaciones exclusivas de `TRAIN`:** 50 % `RandomResizedCrop(224, scale=0.55..1.0)` / 50 % `ASPECT_FIT_224_NEUTRAL_PAD` con zoom aleatorio, volteos H/V, rotación `±20°`, `ColorJitter(0.30, 0.30, 0.25, 0.04)` y `RandomErasing(p=0.20)`. En `VAL` e inferencia se conserva `ASPECT_FIT_224_NEUTRAL_PAD` determinista.
- **Fine-tuning en dos fases + regularización:** `CrossEntropyLoss(label_smoothing=0.08)`, 3 épocas `HEAD` (`lr=1.5e-3`) + 13 épocas `FINE_TUNE` desbloqueando ~60 % superior del backbone (`lr=2e-4` backbone, `6e-4` cabeza, `AdamW`, `CosineAnnealingLR`, `BatchNorm` congelado para estabilidad entre dominios).

### Procedencia de checkpoints ImageNet oficiales (TorchVision, uso académico no comercial)

| Arquitectura | Archivo | SHA-256 verificado | Latencia CPU (4 hilos, med / p95) |
| --- | --- | --- | ---: |
| `mobilenet_v3_small` | `mobilenet_v3_small-047dcff4.pth` | `047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f` | `3,17 ms` / `3,21 ms` |
| `mobilenet_v3_large` | `mobilenet_v3_large-5c1a4163.pth` | `5c1a416349c4cf298f2a6a5e2600ed0ee55e604713578f5e74e6bc8bcaef7997` | `6,17 ms` / `7,34 ms` |
| `resnet18` | `resnet18-f37072fd.pth` | `f37072fd47e89c5e827621c5baffa7500819f7896bbacec160b1a16c560e07ec` | `14,85 ms` / `16,29 ms` |
| **`efficientnet_b0`** | `efficientnet_b0_rwightman-7f5810bc.pth` | `7f5810bc96def8f7552d5b7e68d53c4786f81167d28291b21c0d90e1fca14934` | **`13,44 ms` / `14,24 ms`** |

## 2. Comparación de las 4 arquitecturas en `VAL DEC` (287) y `Campo 84` (84)

Todos los modelos calibran temperatura en `VAL_CAL` (`T = 0,50`) y seleccionan época/umbral exclusivamente en `VAL_DEC` mediante `val_rank`. `Campo 84` es descriptivo y nunca participa en selección.

| Panel y modelo | Ép. / Umb. | Recall temprano | Recall tardío | Cobertura | Confusiones (err. sel.) | Sana pub. | Otro pub. | ECE | F1 macro |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `VAL DEC` · `05 prop.` (ref. hist.) | ep2 / 0,45 | 54/80 (67,5 %) | 56/76 (73,7 %) | 134/156 (85,9 %) | 24/134 (17,9 %) | 20/88 (22,7 %) | 9/43 (20,9 %) | — | 0,6909 |
| `VAL DEC` · `08 mobilenet_v3_small` | ep4 / 0,30 | 41/80 (51,2 %) | 50/76 (65,8 %) | 112/156 (71,8 %) | 21/112 (18,8 %) | 19/88 (21,6 %) | 8/43 (18,6 %) | 0,2055 | 0,6184 |
| `VAL DEC` · `08 mobilenet_v3_large` | ep1 / 0,35 | 53/80 (66,2 %) | 46/76 (60,5 %) | 128/156 (82,1 %) | 29/128 (22,7 %) | 9/88 (10,2 %) | 9/43 (20,9 %) | 0,1601 | 0,6560 |
| `VAL DEC` · `08 resnet18` | ep6 / 0,35 | 45/80 (56,2 %) | 45/76 (59,2 %) | 101/156 (64,7 %) | 11/101 (10,9 %) | 1/88 (1,1 %) | 6/43 (14,0 %) | 0,1894 | 0,6824 |
| **`VAL DEC` · `08 efficientnet_b0`** | **ep6 / 0,40** | **64/80 (80,0 %)** | **51/76 (67,1 %)** | **123/156 (78,8 %)** | **8/123 (6,5 %)** | **1/88 (1,1 %)** | **3/43 (7,0 %)** | **0,0794** | **0,8104** |
| `VAL DEC` · `08 efficientnet_b0` | ep6 / 0,45 | 63/80 (78,8 %) | 50/76 (65,8 %) | 121/156 (77,6 %) | 8/121 (6,6 %) | **0/88 (0,0 %)** | 3/43 (7,0 %) | 0,0794 | 0,8048 |
| `Campo 84` · `05 prop.` (ref. hist.) | ep2 / 0,45 | 0/3 | 2/9 | 3/12 | 1/3 | 2/22 (9,1 %) | 26/50 (52,0 %) | — | 0,1176 |
| `Campo 84` · `08 resnet18` | ep6 / 0,45 | 1/3 | 3/9 | 5/12 | 1/5 | **0/22 (0,0 %)** | **9/50 (18,0 %)** | — | **0,2876** |
| **`Campo 84` · `08 efficientnet_b0`** | **ep6 / 0,40** | **1/3** | **3/9** | **6/12** | **2/6** | **0/22 (0,0 %)** | **20/50 (40,0 %)** | — | **0,2708** |

### Cumplimiento de criterios G0 propuestos en `VAL DEC` (`08 efficientnet_b0`, umbral `0,40`)

- **Cumplen (6/8):** F1 macro (`0,8104 ≥ 0,80`), Recall temprano (`64/80 = 80,0 % ≥ 80 %`), Cobertura (`123/156 = 78,8 % ≥ 70 %`), Error selectivo (`8/123 = 6,5 % ≤ 10 %`), Papa sana publicada (`1/88 = 1,1 % ≤ 10 %`, y `0/88` a `0,45`) + Papa sana como `NO_CONCLUYENTE` (`87/88 = 98,9 % ≥ 90 %`), y ECE (`0,0794 ≤ 0,15`).
- **Pendientes (2/8):**
  1. **Recall tardío (`51/76 = 67,1 %` vs. `≥ 80 %`)**: Tanzania logra `27/30` (`90 %`) e INRAE `12/16` (`75 %`), pero **Cajamarca tardío** queda en `12/30` (con `18/30` abstenciones y `0` confusiones a temprano).
  2. **Otro cultivo publicado (`3/43 = 7,0 %` vs. `≤ 5 %`)**: Pl@ntNet logra `0/13` y Ghana baja de `9/30` a `3/30` (falta bajar 1 caso en `VAL DEC`, y en `Campo 84` siguen `11/30` en tomate de Bangladesh y `9/20` en frijol Makerere).

## 3. Desglose por fuente de `08 efficientnet_b0 (0,40)` frente a `05 prop. (0,45)`

Cada celda muestra `temprano / tardío / abstención_rechazo / abstención_confianza`:

| Panel y fuente | Etiqueta real | Fotos | `05 prop. (0,45)` | `08 efficientnet_b0 (0,40)` | Cambio |
| --- | --- | ---: | --- | --- | --- |
| `VAL DEC` · Tanzania (`8286529`) | Temprano | 14 | `14 / 0 / 0 / 0` | `14 / 0 / 0 / 0` | Igual (`100 %`) |
| `VAL DEC` · Tanzania (`8286529`) | Tardío | 30 | `1 / 28 / 1 / 0` | `3 / 27 / 0 / 0` | Similar (`90 %`) |
| `VAL DEC` · Tanzania (`8286529`) | Sana | 39 | `0 / 0 / 39 / 0` | `0 / 0 / 39 / 0` | Igual (`100 %` rechazo) |
| `VAL DEC` · INRAE (`D6DVD5/v4`) | Temprano | 66 | `40 / 13 / 12 / 1` | **`50 / 2 / 14 / 0`** | **+10 aciertos, -11 confusiones** |
| `VAL DEC` · INRAE (`D6DVD5/v4`) | Tardío | 16 | `0 / 14 / 2 / 0` | `3 / 12 / 1 / 0` | -2 aciertos |
| `VAL DEC` · INRAE (`D6DVD5/v4`) | Sana | 19 | `1 / 2 / 16 / 0` | **`0 / 0 / 19 / 0`** | **100 % rechazo (0 falsos)** |
| `VAL DEC` · Cajamarca (`kh8xjh2zyh.1`) | Tardío | 30 | `10 / 14 / 4 / 2` | `0 / 12 / 18 / 0` | 0 confusiones, más abstención |
| `VAL DEC` · Cajamarca (`kh8xjh2zyh.1`) | Sana | 30 | `1 / 16 / 12 / 1` | **`0 / 1 / 29 / 0`** | **Falsos `17/30 → 1/30` (`0/30` a `0,45`)** |
| `VAL DEC` · CCMT Ghana (`bwh3zbpkpv.1`) | Otro cultivo | 30 | `4 / 5 / 21 / 0` | **`2 / 1 / 27 / 0`** | **Falsos `9/30 → 3/30`** |
| `VAL DEC` · Pl@ntNet (`gtebaa`) | Otro cultivo | 13 | `0 / 0 / 12 / 1` | **`0 / 0 / 13 / 0`** | **100 % rechazo** |
| `Campo 84` · Holeta (`v4w72bsts5.2`) | Sana | 20 | `0 / 1 / 19 / 0` | **`0 / 0 / 20 / 0`** | **100 % rechazo** |
| `Campo 84` · BARI (`d5b3fzpw3g.1`) | Sana / Tardío | 2 / 8 | `1/0/0/1` · `0/2/3/3` | **`0/0/2/0`** · `1/2/5/0` | Sana `100 %` rechazo |
| `Campo 84` · Tomate BD / Frijol Makerere | Otro cultivo | 30 / 20 | `13/1/15/1` · `9/3/8/0` | `11/0/19/0` · `9/0/11/0` | Mejora (`26/50 → 20/50`) |

Matriz completa en [INCREMENTO-4-V1.5.0-RUN08-POR-FUENTE.csv](INCREMENTO-4-V1.5.0-RUN08-POR-FUENTE.csv).

## 4. Reproducción, integridad y límites vigentes

- Script reproducible: [train_v150_run08.py](../../scripts/train_v150_run08.py) y pruebas en `tests/ml/test_v150_run08.py`.
- Pesos ganadores `run-08/efficientnet_b0.safetensors`: SHA-256 `7758e44123f8bc1aa4ae5791563473dc59164c05c10d821b6bab15815015595e`.
- `run-05-heldout/results.json` intacto (`1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`) y reserva aérea de Lemberge intacta.
- **Estado operativo sin cambios:** G2 sigue abierto, `REAL_INFERENCE_AUTHORIZED=false`, el worker `ml-real` sigue inactivo y no se promociona ningún peso a producción. Para aspirar a G2 faltan: (a) reforzar `POTATO_LATE_BLIGHT` de campo (planta entera/entorno andino) y follaje enfermo de `OTHER_CROP` (tomate/frijol) para superar los últimos 2 criterios en `VAL DEC`, y (b) disponer de un panel móvil EXTERNAL independiente con los 4 estratos y grupos de captura verificables.
