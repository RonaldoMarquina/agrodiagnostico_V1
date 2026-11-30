# Empaquetado congelado y verificación controlada de runtime (`v1.5.0`, `soup_b0_r13`)

29 de noviembre de 2026. Este expediente documenta el empaquetado inmutable de **`soup_b0_r13`** (`EfficientNet-B0`, ganador `8/8` estricto en `VAL DEC`, `F1 0,8426`) conforme a `contracts/ml/model-bundle.v1.schema.json` y su verificación controlada de extremo a extremo sobre `services/ai_inference/` (`InferenceWorker`, outbox `DiagnosisAnalyzed v1`, redelivery idempotente y bloqueo fail-closed). **`G2` permanece abierto, `REAL_INFERENCE_AUTHORIZED=false` y el worker `ml-real` sigue inactivo.**

## 1. Bundle inmutable empaquetado (`PRE_EXTERNAL_FROZEN`)

- **Directorio privado:** `.local/ml-v1.5.0-experiment/bundles/v1.5.0-soup-b0-r13/`
- **Esquema validado:** `contracts/ml/model-bundle.v1.schema.json` (sin modificar `ml/src/agro_ml/data/tensor_preprocessing.py` ni `pilot_release.py`, preservando todos los checksums históricos `v1.2.0`/`v1.4.2`).
- **Identidad y huellas SHA-256:**
  - `model_id`: `agrodiagnostico-effnetb0-r13-cpu`
  - `model_version`: `1.5.0-dev.13` · `dataset_version`: `1.5.0-run13`
  - `architecture`: `efficientnet_b0` · `preprocessing_recipe`: `ASPECT_FIT_224_NEUTRAL_PAD`
  - `calibration`: `TEMPERATURE_SCALING` (`T = 0,50`) · `threshold`: `0,35` · política: `NON_PUBLISHABLE_ARGMAX_OR_LOW_CONFIDENCE`
  - `release_status`: `PRE_EXTERNAL_FROZEN`
  - `model-bundle.json` SHA-256: `99e3f10d196a64cbd202f3df0422c1c84dd41462e95873cf419059f1b216d9f3`
  - `weights.safetensors` SHA-256: `3371a4630bceb98d3e85bebe732f8ef2f4f747dd6e7cbe5f41b48485f8ba6a46` (`16,25 MB`)

## 2. Paridad entrenamiento-inferencia y compuertas verificadas

Ejecutado mediante `scripts/stage_and_verify_v150_bundle.py` (recibo guardado en `.local/ml-v1.5.0-experiment/bundles/v1.5.0-soup-b0-r13/runtime-verification.json`):

| Caso probado | Resultado observado | Paridad vs `run-13/soup_b0_r13-val.json` | Latencia CPU |
| --- | --- | --- | ---: |
| Foto real `POTATO_EARLY_BLIGHT` | `PREDICTION` (`POTATO_EARLY_BLIGHT`, `raw_score=0,999214`) | `abs_diff = 1e-7` | `11 ms` |
| Foto real `POTATO_LATE_BLIGHT` | `PREDICTION` (`POTATO_LATE_BLIGHT`, `raw_score=0,984377`) | `abs_diff = 0,0` | `10 ms` |
| Foto real `POTATO_HEALTHY` | `ABSTENTION` (`LOW_CONFIDENCE` → `NO_CONCLUYENTE`) | Exacta | `10 ms` |
| Foto real `OTHER_CROP` | `ABSTENTION` (`UNSUPPORTED_CROP` → `NO_CONCLUYENTE`) | Exacta | `10 ms` |
| Cultivo declarado `MAIZE` | `ABSTENTION` (`UNSUPPORTED_CROP`, `model_id=None`, sin cómputo) | Compuerta previa | — |
| Bytes corruptos (`b"corrupt-bytes"`) | `ABSTENTION` (`BAD_IMAGE`, `model_id=None`, sin cómputo) | Compuerta previa | — |
| `REAL_INFERENCE_AUTHORIZED=false` en `INFERENCE_MODE=real` | Rechazo fail-closed (`RuntimeError`) | Política preservada | — |

## 3. Flujo de extremo a extremo sobre `InferenceWorker`

- **Entregas procesadas (`BoundedV150InferenceAdapter` en subproceso aislado):** `5` mensajes `DiagnosisRequested v2` (4 estratos reales + 1 redelivery duplicado de `POTATO_EARLY_BLIGHT`).
- **Invariantes comprobados:** `4` claims HTTP con firma Ed25519, `4` filas `InferenceResult`, `4` `InferenceInbox`, `4` `InferenceOutbox`, **`5/5` ACKs**, `0` NACKs y **`100 %` de los sobres del outbox válidos contra `contracts/events/DiagnosisAnalyzed.v1.schema.json`**.

## 4. Módulos y pruebas añadidas

- Empaquetador y cargador fail-closed: `ml/src/agro_ml/v150_bundle.py`
- Adaptador CPU de 4 clases acotado por subproceso: `services/ai_inference/app/v150_runtime.py`
- Integración opt-in (`MODEL_BUNDLE_FORMAT=v150`, manteniendo `REAL_INFERENCE_AUTHORIZED=true` obligatorio): `services/ai_inference/app/worker.py`
- Script de empaquetado y verificación E2E: `scripts/stage_and_verify_v150_bundle.py`
- Pruebas unitarias (paridad tensorial, rechazo de SHA/pesos alterados, fail-closed y guardas negativas): `tests/ml/test_v150_bundle_and_runtime.py`
