# Manchita

[English](README.md) · **Español**

Manchita es un conjunto de asistentes de IA que acompañan a estudiantes universitarios de diseño en la planeación de su trabajo de grado. Hace parte del proyecto de investigación **Grafiguía**, del Instituto Departamental de Bellas Artes y la Universidad de los Andes.

- **Manchita Guía / Explora**: dos historias gamificadas de diez capítulos. Cada capítulo es una conversación guiada con un LLM que va llenando la bitácora de investigación del estudiante y le otorga medallas en el camino.
- **Manchita Responde**: preguntas y respuestas sobre un corpus documental curado (RAG).
- **Supervisión**: los docentes consultan las bitácoras, conversaciones y tiempo de uso de sus estudiantes, y los exportan a Excel.

La interfaz y los contenidos están en español.

## Tecnologías

| | |
|---|---|
| `backend/` | NestJS 11, TypeORM, PostgreSQL + pgvector, LangChain / LangGraph, Azure OpenAI |
| `frontend/` | Angular 17, Bootstrap, Angular Material |

En producción el backend sirve el frontend compilado, así que la aplicación se despliega como una sola unidad.

## Primeros pasos

Requisitos: Node.js 22, Docker (o Podman) y un recurso de Azure OpenAI con un despliegue de chat y uno de embeddings.

```bash
# 1. Base de datos (PostgreSQL 17 + pgvector en el puerto 5433)
docker run -d --name manchita-db \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=manchitadb \
  -p 5433:5432 pgvector/pgvector:pg17

# 2. Backend: http://localhost:3000/api
cd backend
cp ../.env.template .env      # luego completa los valores de Azure OpenAI
npm install
npm run start:dev

# 3. Frontend: http://localhost:4200
cd ../frontend
npm install
npm start
```

Con `NODE_ENV=development`, el backend crea el esquema en el primer arranque y agrega un usuario `root` cuya contraseña es `ROOT_PASSWORD`. Después, carga el contenido de las historias:

```bash
cd backend/sql
for f in populate-chapters.sql populate_medals.sql story2-schema.sql \
         populate-chapters-story2.sql populate-medals-story2.sql; do
  psql -h localhost -p 5433 -U postgres -d manchitadb -f "$f"
done
```

Para usar Manchita Responde, pon tus documentos (PDF, DOCX o JSON ya fragmentado) en `DOCUMENTS_PATH`, lista sus nombres de archivo como un arreglo JSON en `DOCUMENT_INDEX_PATH` y luego llama a `POST /api/chats/load-documents`.

## Versiones

Las versiones siguen un único semver para todo el repositorio y se generan con `npm run release` en la raíz (requiere [Conventional Commits](https://www.conventionalcommits.org)). Ver [CHANGELOG.md](CHANGELOG.md).

## Créditos

Grafiguía y los asistentes Manchita nacen de la tesis doctoral de **Edier Becerra Álvarez**, dirigida por **Rubén Francisco Manrique Piramanrique**. La lista completa de quienes contribuyeron a las historias, la gráfica y el software está en la página *Créditos* de la aplicación.

## Licencia

[MIT](LICENSE)
