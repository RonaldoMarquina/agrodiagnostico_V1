# Auditoría de repositorios científicos abiertos para panel móvil EXTERNAL (v1.5.0)

28 de noviembre de 2026. Auditoría por metadatos públicos y lectura parcial HTTP Range 206 (sin descargar lotes masivos ni mezclar archivos con desarrollo). **Ninguna imagen de estas reservas se usó en entrenamiento, calibración, selección ni inferencia. G2 sigue abierto y `REAL_INFERENCE_AUTHORIZED=false`.**

## 1. Resumen de fuentes auditadas

| Fuente / DOI | Licencia | Cobertura | Hallazgo técnico verificado | Estado para EXTERNAL |
| --- | --- | --- | --- | --- |
| **`10.5281/zenodo.21893516`** (*Pineapple Leaf Disease Dataset*, Kerala, India, 2026-08-11) | `CC BY 4.0` | `OTHER_CROP` (sanas + `Leaf Blight`, `Mealy Bug Wilt`, `Fusarium`) | CSV completo (`4.476` filas, todas `Original_Image=Yes`, `Augmented=No`) con **201 `Specimen_ID` únicos** (`50` sanas, `50` tizón foliar, `50` marchitez, `51` Fusarium) y 3 cámaras (`motorola edge 50 pro`, `Redmi Note 14 5G`, `Canon EOS 70D`). | **Candidato fuerte para `100` grupos independientes de `OTHER_CROP`** (1 foto original por espécimen único tras preflight) |
| **`10.5281/zenodo.17553016`** (*Irish Potato Leaf Image Dataset*, Mduma & Mtali, 2025-11-16, 21 ZIP) | `CC BY 4.0` | Papa: `Early Blight`, `Late Blight`, `Healthy` | Lectura Range 206 de los 21 ZIP: `EARLYBLT_1..9.zip` (`2024:12:13`, Sony Xperia `SOG04` `4000×3000` y Samsung `SM-A115F` `4160×1920`) y `LATEBLT_1..6.zip` (`2024:12:05` y `2024:12:13`, `SOG04`) corresponden a una **campaña nueva de diciembre de 2024**, distinta en fecha y cámara de `zenodo.8286529` (`2022–2023`, `SM-A032F`). `HEALTHY_1..6.zip` carecen de EXIF y presentan dimensiones recortadas variadas (`2355×2911`, `1595×1082`, etc.). | **Candidato parcial sujeto a decisión G0:** campaña 2024 nueva, pero comparte grupo de investigación/región (Mbeya) con `8286529`, carece de ID de planta por archivo y `HEALTHY` exige cribado visual y cotejo SHA-256/dHash previo |
| **`10.5281/zenodo.22056372`** (*SmartBerry*, Nigeria, 2026-08-22) | `CC BY 4.0` | `OTHER_CROP` (fresa en campo) | Range 206 muestra subcarpetas `train/test` y archivos renombrados (`IMG-20250915-WA*`, `000040.jpg`) sin EXIF ni ID de planta. | Reserva secundaria inferior a `21893516` por ausencia de `Specimen_ID` y recompresión WhatsApp |
| **`doi:10.21223/INDAQM`** (CIP Dataverse, Perú) | Sin licencia explícita en API | Papa (tizón tardío) | Los archivos son ortomosaicos UAV multiespectrales de 40–50 m (`*.TIF`), no fotos móviles de hoja. | **Descartado** para panel móvil |
| **`10.5281/zenodo.10727413`** (Lemberge, Bélgica) | `CC BY 4.0` | Parches UAV de `Alternaria` | Intacta en `.local/ml-v1.5.0-experiment/reserve-lemberge/` (SHA-256 verificados). | **Reservada exclusivamente como prueba aérea separada** |

## 2. Propuesta concreta de panel EXTERNAL móvil (sin Google Images)

1. **Estrato `OTHER_CROP` (`100` fotos en `100` grupos verificables):** muestrear exactamente **1 foto original por `Specimen_ID`** de `10.5281/zenodo.21893516` (25 `Healthy`, 25 `Leaf Blight`, 25 `Mealy Bug Wilt`, 25 `Fusarium Rot`), cubriendo tanto hojas sanas como hojas enfermas de otro cultivo con licencia `CC BY 4.0` y procedencia por archivo en CSV.
2. **Estratos de papa (`POTATO_EARLY_BLIGHT`, `POTATO_LATE_BLIGHT`, `POTATO_HEALTHY`):**
   - **Vía académica rápida (requiere aprobación explícita de alcance en G0):** usar muestras verificadas por SHA-256/dHash y cribado visual de `10.5281/zenodo.17553016` (campaña diciembre 2024, cámaras `SOG04`/`SM-A115F`), declarando explícitamente que comparte región/institución con `8286529`, que la unidad verificable es archivo/fecha/cámara (sin ID de planta) y excluyendo cualquier coincidencia exacta o perceptual frente a desarrollo.
   - **Vía productiva recomendada (para máxima solidez G2 en Perú/Andes):** una mini-campaña móvil local (p. ej., 30–50 plantas distintas por clase fotografiadas con celular en 2–3 parcelas con validación agronómica y permiso escrito), combinada con los `100` especímenes verificables de `21893516` (o cultivos locales).

## 3. Evidencia privada generada

- `.local/ml-v1.5.0-experiment/external-audit/external-repositories-audit.json`
- `.local/ml-v1.5.0-experiment/external-audit/z17-full-probe.json`
- `.local/ml-v1.5.0-experiment/external-audit/pineapple-metadata.csv`
- `.local/ml-v1.5.0-experiment/external-audit/pineapple-README.txt`
