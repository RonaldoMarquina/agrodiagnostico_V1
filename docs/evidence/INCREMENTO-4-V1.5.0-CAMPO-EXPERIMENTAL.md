# v1.5.0. Entrenamiento de campo y prueba externa exploratoria

**28 de noviembre de 2026.** Se entrenaron dos candidatos locales usando exclusivamente datos licenciados de TRAIN. Se seleccionó el candidato con VAL y se evaluó una vez el lote exploratorio de Digital Green. El resultado externo muestra que el candidato no generaliza a ese lote. G0 sigue propuesto, G1 y G2 abiertos y la publicación real inactiva. El candidato se cargó mediante un comando local para pruebas controladas. [Cambio OpenSpec](../../openspec/changes/v1-5-0-mejora-generalizacion-campo/design.md)

## Datos y particiones usadas

La ampliación recuperó 84 JPG adicionales por estrato de papa y 96 fotos adicionales de otros cultivos. Se revisaron **1 104 archivos**, se excluyeron **170** y quedaron **934 imágenes en 114 bloques conservadores distintos**. Se unieron fechas, ubicaciones próximas, observaciones o autores según la fuente, SHA-256 iguales y vecinos dHash Hamming ≤6. Se retuvo un representante por componente visual. La revisión interna verificó pertinencia visual y exclusiones. La validación de etiquetas de Tanzania procede de sus autores. Las plantas y sesiones de todas las fotos **no se pueden distinguir con certeza**. Los bloqueos por fecha y similitud reducen el riesgo de fuga, con un solo bloque de tizón temprano por partición. [Tanzania, DOI 10.5281/zenodo.8286529](https://zenodo.org/records/8286529) · [Pl@ntNet, procedencia y atribución](https://docs.plantnet.org/en/reference/data-and-image-licensing/)

| Clase | TRAIN fotos/bloques | VAL CAL fotos/bloques | VAL DEC fotos/bloques |
| --- | ---: | ---: | ---: |
| Tizón temprano | 211/1 | 15/1 | 14/1 |
| Tizón tardío | 145/5 | 108/2 | 30/2 |
| Papa sana | 180/7 | 74/4 | 39/2 |
| Otro cultivo | 90/64 | 15/14 | 13/13 |

El inventario privado conserva ZIP y ruta, URLs de los medios, atribuciones, licencias, SHA-256, bloques y motivos de exclusión. No se detectó solapamiento de SHA-256, bloques o pares dHash entre particiones. Tanzania se usó conforme a CC BY 4.0. En Pl@ntNet se registró el literal CC BY-SA de cada foto y la atribución del autor y la plataforma. Sus condiciones para las contribuciones indican CC BY-SA 2.0. Las fotos y los pesos se conservan fuera de Git, para uso experimental privado. [Licencia de Tanzania](https://api.datacite.org/dois/10.5281/zenodo.8286529) · [Condiciones de Pl@ntNet](https://identify.plantnet.org/terms_of_use)

## Comparación en VAL

MobileNetV3-Small con pesos iniciales ImageNet oficiales, descargados explícitamente. El SHA-256 verificado del checkpoint de 10 306 551 bytes es `047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f`. El uso del checkpoint y del resultado queda limitado a pruebas privadas académicas no comerciales, conforme al expediente previo de procedencia. Los candidatos comparten semilla 1502026, RGB orientado con EXIF, resize bilineal 224 × 224 y normalización ImageNet. Ambos usaron seis épocas de 320 exposiciones, dos de cabeza y cuatro de ajuste parcial, con volteos horizontales solo durante TRAIN. Un candidato usa pérdida ponderada y muestreo uniforme sin reemplazo por época. El otro usa 80 exposiciones por clase y muestreo por bloque, con reposición. [Referencia oficial del modelo](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.mobilenet_v3_small.html) · [Expediente de procedencia](../../ml/evaluation/base-weight-provenance.v1.4.2.json)

El entrenamiento registró pérdida y distribución de exposiciones por época. La temperatura se eligió por pérdida logarítmica en VAL CAL. Se compararon épocas y umbrales en VAL DEC. La selección priorizó cumplir los límites métricos de referencia, luego el menor recall de los dos tizones, F1 macro, rechazo de negativos y ECE. La muestra pequeña y el único bloque de temprano limitan el significado del resultado.

| Candidato | Época | Temperatura | Umbral | F1 macro | Recall temprano | Recall tardío | Falsos en sanas | Falsos en otros | Abstención | ECE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pérdida ponderada | 3 | 0,50 | 0,40 | 0,9454 | 12/14 | 30/30 | 0/39 | 0/13 | 52/96 | 0,0200 |
| Muestreo balanceado | 4 | 0,50 | 0,60 | 0,9454 | 12/14 | 30/30 | 0/39 | 0/13 | 52/96 | 0,0099 |

Los dos obtuvieron la misma matriz visible en VAL DEC. Se eligió el balanceado por su menor ECE. El temprano tuvo precisión 12/12 y F1 0,9231. El tardío tuvo precisión 30/32 y F1 0,9677. La cobertura de tizones fue 44/44 y el error entre sus diagnósticos aceptados 2/44. Las únicas confusiones fueron dos tempranos como tardíos. Las 39 sanas y los 13 otros cultivos se abstuvieron.

## Digital Green. Única evaluación exploratoria

La revisión `2b18be861bddeb525c83cf2d7e07eb7f649dfed9` declara CC BY 4.0 y documenta fotos de productores revisadas por agrónomos. Se excluyeron 13 fotos por poca visibilidad de follaje o un artefacto de encuadre, una foto por similitud y seis negativos por el límite predefinido. Se sellaron **141 imágenes** después de verificar SHA-256, similitud frente a desarrollo y preflight de decodificación. Hay cero grupos de captura demostrables. Se usó el bundle congelado, con temperatura 0,50 y umbral 0,60. [Tarjeta de Digital Green](https://huggingface.co/datasets/DigiGreen/Crop_Disease_Images)

| Estrato real | Temprano emitible | Tardío emitible | NO_CONCLUYENTE | Total |
| --- | ---: | ---: | ---: | ---: |
| Tizón temprano | 0 | 0 | 10 | 10 |
| Tizón tardío | 0 | 0 | 8 | 8 |
| Papa sana | 0 | 0 | 23 | 23 |
| Otro cultivo | 3 | 0 | 97 | 100 |

Las salidas emitibles son decisiones simuladas en evaluación privada. La salida de la aplicación sigue en demostración.

| Criterio exploratorio fijado antes de inferir | Resultado | Referencia | Decisión |
| --- | ---: | ---: | --- |
| F1 macro de los dos tizones | 0,0000 | ≥0,75 | Incumple |
| Recall temprano | 0/10 | ≥8/10 | Incumple |
| Recall tardío | 0/8 | ≥7/8 | Incumple |
| Cobertura entre tizones | 0/18 | ≥0,70 | Incumple |
| Error selectivo entre tizones aceptados | 0/0 | ≤0,10 | Indefinido por falta de publicaciones |
| Sanas emitibles como tizón | 0/23 | ≤2/23 | Cumple |
| Sanas como NO_CONCLUYENTE | 23/23 | ≥21/23 | Cumple |
| Otros cultivos emitibles como tizón | 3/100 | ≤5/100 | Cumple |

Abstenciones totales 138/141 (97,9 %). No hubo confusión entre tizones porque los 18 se abstuvieron. Las tres aceptaciones de otros cultivos correspondieron a tizón temprano. Brier técnico 0,6070 y ECE técnico 0,3015. Sin errores de decodificación o inferencia durante la evaluación. En CPU, mediana 13,39 ms y p95 18,82 ms por imagen, incluyendo lectura, preprocesado e inferencia en la CLI. RSS máxima de 352,6 MiB en evaluación. El informe no acredita G2 ni mide latencia de extremo a extremo de la aplicación.

### Fuente complementaria encontrada

Holeta, Etiopía, DOI 10.17632/v4w72bsts5.2. El autor declara captura en finca, apoyo de dos patólogos y CC BY 4.0. Se verificó el SHA-256 del archivo y su índice sin usarlo para inferencia ni selección. El índice contiene 363 entradas sanas y 67 tardías. La ficha declara 63 tardías. El archivo carece de una tabla de grupos de captura. Deben conciliarse esas cuatro entradas, auditar originales, duplicados y grupos. La colección complementaría sana y tardío. [Depósito de Holeta](https://data.mendeley.com/datasets/v4w72bsts5/2)

## Reproducción e integridad

La ejecución usó AMD Ryzen 7 5800XT, cuatro hilos, Python 3.12.14, torch 2.15.0+cpu, torchvision 0.29.2+cpu, Pillow 12.3.0 y safetensors 0.8.0. RSS máxima de entrenamiento 1 231,0 MiB. Cada época tardó entre 1,21 y 1,87 s en esta ejecución. El historial privado registra las 12 épocas y métricas. [CLI de entrenamiento y control](../../scripts/run_v150_field_experiment.py)

Los artefactos privados viven en `.local/ml-v1.5.0-experiment/` y el archivo de Holeta en `.local/ml-v1.5.0-audit/external-candidates/`.

| Artefacto privado | SHA-256 |
| --- | --- |
| Manifiesto TRAIN | `db1c620d619302321ae245fd255bbb2a0aab406a3ec5dfa9103f55b4356f0e2f` |
| Manifiesto VAL CAL | `076ccb71a6c8c00b88201c9e61a502dedea03a742a8b9a036b7df00d504fc1ac` |
| Manifiesto VAL DEC | `28c940c6536f2e4cb78587fb50e56f24187de6244ab70d646962b09ebdba51b5` |
| Expediente completo VAL | `0fd23f409e06452a9c7da8c33166107bae38b863aee2f2fc45d1dba8219fa52f` |
| Bundle privado balanceado | `b0c86c0566b018a79aa0eda7ce348bbd1fdd534094f297f0dfbf230af0d5c7f3` |
| Pesos balanceados | `5e27fed06882afcf72a36c33b2815cf6f6b77cffe8b01b6473588f840c979496` |
| Sello EXTERNAL | `772fe65c83967f700f60ae8daea08455e1143360b478fd8383bd6702563d5a14` |
| Reporte EXTERNAL | `4029e466097082f1e19728cd07df035bccafa4a5f62361155eb9ee89a1766f51` |
| Archivo Holeta | `6928a86923c15059a838003b1113ac7fbac8c0790e64190b0c37acb4bbd5f5eb` |

La carga estricta del bundle y de los pesos pasó en un proceso separado. `control` sólo devuelve `NO_CONCLUYENTE`, `diagnosis: null` y el mensaje de diagnóstico real deshabilitado. Se verificó con las cuatro clases de VAL y se rechazó un hash alterado. El sello de Digital Green quedó consumido y se verificó el bloqueo de un segundo intento sin llamar a inferencia. El resultado, los pesos y el sello quedan preservados. Los resultados históricos v1.4.3 siguen intactos.
