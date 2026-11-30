# Run-10 · Comparación balanceada y Model Soup (`EfficientNet-B0`)

28 de noviembre de 2026. Uso académico local. Se evaluaron dos brazos balanceados nuevos (`effb0_bal_130` y `effb0_bal_125`) sobre el `TRAIN` de `run-09` (`1.307` fotos) y dos checkpoints únicos reproducibles de **Model Soup** interpolando pesos de `run-08` y `run-09` (`EfficientNet-B0`, misma inicialización ImageNet `7f5810bc`). **Ningún brazo de `run-10` superó a `run-09`, pero `soup_a35` (`0,35 × run-08 + 0,65 × run-09`) y `soup_a75` (`0,75 × run-08 + 0,25 × run-09`) marcan nuevos máximos de desarrollo (`F1 0,8130` con `7/8` criterios y `Campo 84 F1 0,4803` con `0/22` sanas en `soup_a35`; `F1 0,8250` en `soup_a75`).** G2 sigue abierto y `REAL_INFERENCE_AUTHORIZED=false`.

## 1. Comparación en `VAL DEC` (287) y `Campo 84` (84)

| Modelo (un solo checkpoint) | T / Umb. | Criterios VAL | `VAL` F1 | `VAL` recE / recL | `VAL` err. sel. | `VAL` sana / otro | `VAL` ECE | `Campo 84` F1 | `Campo 84` sana / otro |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `05 prop.` (ref. hist.) | 0,50 / 0,45 | 1/8 | 0,6909 | 54/80 · 56/76 | 24/134 | 20/88 · 9/43 | — | 0,1176 | 2/22 · 26/50 |
| `08 efficientnet_b0` | 0,50 / 0,40 | 6/8 | 0,8104 | **64/80** · 51/76 | 8/123 | **1/88** · 3/43 | **0,0794** | 0,2708 | **0/22** · 20/50 |
| `09 efficientnet_b0` | 0,67 / 0,35 | **7/8** | 0,8121 | 56/80 · 61/76 | 11/128 | 2/88 · **2/43** | 0,0976 | 0,4641 | 3/22 · **11/50** |
| `10 effb0_bal_130` | 0,67 / 0,35 | 4/8 | 0,7546 | 50/80 · 59/76 | 18/127 | 4/88 · 2/43 | 0,121 | 0,3611 | 3/22 · 12/50 |
| `10 effb0_bal_125` | 0,50 / 0,35 | 4/8 | 0,7411 | 51/80 · 52/76 | 14/117 | 3/88 · 2/43 | 0,134 | 0,3381 | 0/22 · 11/50 |
| **`10 soup_a35`** (`0,35·r08+0,65·r09`) | **0,50 / 0,40** | **7/8** | **0,8130** | 55/80 · **63/76** | 10/128 | 4/88 · **2/43** | 0,100 | **0,4803** | **0/22** · 14/50 |
| **`10 soup_a75`** (`0,75·r08+0,25·r09`) | **0,50 / 0,40** | 5/8 | **0,8250** | 61/80 · 57/76 | **7/125** | 2/88 · 3/43 | 0,081 | 0,3257 | **0/22** · 20/50 |

### Desglose por fuente de `soup_a35` (nuevo mejor equilibrio de desarrollo)
- **`VAL DEC`:** INRAE tardío **`16/16 (100 %)`**, INRAE sana **`19/19 (100 % rechazo)`**, Tanzania temprano **`14/14 (100 %)`**, Tanzania tardío **`29/30 (96,7 %)`**, Cajamarca tardío **`18/30`** (`0` confusiones), Cajamarca sana **`27/30`**, Pl@ntNet **`13/13 (100 %)`**, CCMT Ghana **`28/30`** (`2/43 = 4,7 %` otros), INRAE temprano `41/66`.
- **`Campo 84`:** Holeta sana **`20/20 (100 %)`**, BARI sana **`2/2 (100 %)`**, BARI tardío **`5/8`** (`0` confusiones), Bugwood `1/2` temprano y `1/1` tardío, Wikimedia `1/1` temprano, Tomate Bangladesh `7/30` (`23/30` rechazados), Makerere frijol `7/20` (`13/20` rechazados).

## 2. Integridad y reproducción

- Scripts: [train_v150_run10.py](../../scripts/train_v150_run10.py) y [build_v150_model_soup.py](../../scripts/build_v150_model_soup.py).
- CSV de brazos `run-10`: [INCREMENTO-4-V1.5.0-RUN10-POR-FUENTE.csv](INCREMENTO-4-V1.5.0-RUN10-POR-FUENTE.csv).
- Pesos Model Soup reproducibles (un solo archivo `safetensors` de `EfficientNet-B0`):
  - `run-10-soup/soup_a35.safetensors`: `6e420e4964e35914260073ca370e7cc43a31c852a7987c1eb9a54ca715ef0993`
  - `run-10-soup/soup_a75.safetensors`: `230b121b7f4d0afd8f98bcf5fb5fc2e60748d9e59e605c5ef5ef7d604f28dc60`
- `run-05-heldout/results.json` intacto (`1c615a3122041ce382eb8f6711f0f9a4e1797f4897cfd47fc0aa9116fd757f9c`), G2 abierto y `REAL_INFERENCE_AUTHORIZED=false`.
