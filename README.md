<div align="center">

<img src="frontend/public/favicon.svg" width="56" height="56" alt="">

# AgroDiagnóstico

**Análisis de hojas de papa a partir de fotografías**

[![Estado de integración continua](https://github.com/RonaldoMarquina/agrodiagnostico_V1/actions/workflows/application-ci.yml/badge.svg?branch=main)](https://github.com/RonaldoMarquina/agrodiagnostico_V1/actions/workflows/application-ci.yml)

**[Abrir la aplicación](https://agrodiagnostico.tech/)** · [Arquitectura](#arquitectura) · [Pruebas](#pruebas) · [Desarrollo local](#desarrollo-local)

</div>

[![Vista de la página de inicio de AgroDiagnóstico con la guía de fotografía y las etapas del análisis](docs/images/portada.png)](https://agrodiagnostico.tech/)

AgroDiagnóstico ayuda a agricultores a reconocer indicios de **tizón temprano y tardío** en hojas de papa. El usuario sube una fotografía, sigue el análisis y consulta el resultado junto con recomendaciones del catálogo agrícola. Puede volver al historial para comparar sus observaciones.

Cuando la imagen no aporta evidencia suficiente, la aplicación muestra **«No concluyente»** y orienta al usuario para repetir la toma. El resultado es orientativo y requiere criterio agronómico.

## Arquitectura

El usuario puede cerrar la página mientras se procesa la fotografía. El servicio de diagnóstico registra la solicitud, RabbitMQ distribuye el trabajo y el servicio de notificaciones avisa cuando el resultado está listo.

| Componente | Responsabilidad |
| --- | --- |
| [Aplicación web](frontend/) | React y TypeScript gestionan la captura, la cola local y el historial. |
| [Identidad](services/identity/) | Verifica las cuentas y gestiona las sesiones y los permisos. |
| [Diagnóstico](services/diagnosis/) | Guarda la imagen en almacenamiento privado y decide qué resultado publicar. |
| [Inferencia](services/ai_inference/) | Ejecuta el modelo EfficientNet-B0 con PyTorch y devuelve la predicción. |
| [Notificaciones](services/notification/) | Entrega avisos en la aplicación y gestiona los envíos por correo. |

Los cuatro servicios principales mantienen bases independientes en PostgreSQL. En producción, Cloudflare distribuye los recursos estáticos y Nginx dirige las solicitudes a los servicios en AWS EC2. Las fotografías se guardan en un contenedor privado de Cloudflare R2.

[Diseño del sistema](docs/ARCHITECTURE.md) · [Contratos de API y eventos](contracts/) · [Despliegue](docs/adr/0022-despliegue-produccion-aws-ec2-cloudflare-r2.md) · [Decisiones técnicas](docs/adr/)

## Pruebas

Resultados del 14 de diciembre de 2026. Los ensayos locales se ejecutaron en contenedores aislados.

| Entorno | Escenario | Resultado |
| --- | --- | --- |
| [Producción · k6](docs/evidence/k6-summary.json) | Pico de 100 usuarios virtuales durante 20 segundos | 14 695 solicitudes HTTP y 0 errores inesperados |
| [Local · Nginx](docs/evidence/scale-local.txt) | Dos réplicas del frontend y dos de Identity | 480 respuestas correctas |
| [Local · PostgreSQL](docs/evidence/scale-local.txt) | Lecturas y escrituras sintéticas con hasta 32 clientes | 20 500 transacciones confirmadas y 0 fallidas |

La prueba de producción cubrió navegación pública y consultas autenticadas con una sesión compartida. El percentil 95 fue de **1 310 ms en la API** y **354 ms en el recurso estático**, por encima de los objetivos internos de 500 y 300 ms. La prueba no midió la inferencia simultánea de fotografías.

[Reproducir las pruebas](tests/load/) · [Integración y entrega continua](docs/CI.md) · [Ver ejecuciones en GitHub Actions](https://github.com/RonaldoMarquina/agrodiagnostico_V1/actions)

## Desarrollo local

<details>
<summary><strong>Iniciar el entorno con Docker Compose</strong></summary>

Se necesitan Git, Python 3.12 y Docker con Compose. Para preparar el entorno base desde una copia nueva, ejecuta lo siguiente.

```bash
git clone https://github.com/RonaldoMarquina/agrodiagnostico_V1.git
cd agrodiagnostico_V1
test -f .env || cp .env.example .env
python3 scripts/prepare_local.py
docker compose config --quiet
docker compose build
docker compose up -d --wait --wait-timeout 180
```

Abre [localhost en el puerto 8080](http://127.0.0.1:8080). Para detener los servicios y conservar los volúmenes, ejecuta `docker compose down`.

El arranque base no incluye los pesos privados del modelo de producción. Consulta la [guía de desarrollo](docs/DEVELOPMENT.md) para revisar perfiles y requisitos.

</details>

<details>
<summary><strong>Consultar el esquema de datos y las migraciones</strong></summary>

El [script de inicialización](infra/postgres/bootstrap.py) prepara las bases y los roles. Cada servicio mantiene sus propias migraciones Alembic.

- [Identidad](services/identity/migrations/versions/)
- [Diagnóstico](services/diagnosis/migrations/versions/) y [catálogo inicial](services/diagnosis/app/catalog_seed.py)
- [Inferencia](services/ai_inference/migrations/versions/)
- [Notificaciones](services/notification/migrations/versions/)

</details>

<details>
<summary><strong>Explorar especificaciones, seguridad e historial</strong></summary>

- [Requisitos funcionales](openspec/specs/) y [cambios de diseño](openspec/changes/)
- [Seguridad y protección de imágenes](docs/SECURITY.md)
- [Evaluación del modelo](docs/AI_MODEL.md) y [registro de evidencias](docs/evidence/)
- [Historial de incrementos](docs/Incrementos.md) y [documentación original](https://github.com/RonaldoMarquina/agrodiagnostico_V1/blob/053f79651bf903023b8dfe405a22f5c7b12c7059/README.md)
- [Guía de contribución](CONTRIBUTING.md)

</details>
