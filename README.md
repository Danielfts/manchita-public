# Manchita

**English** · [Español](README.es.md)

Manchita is a set of AI assistants that guide university design students through planning their graduation project. It is part of the **Grafiguía** research project, developed by Instituto Departamental de Bellas Artes and Universidad de los Andes.

- **Manchita Guía / Explora**: two ten-chapter gamified stories. Each chapter is a guided LLM conversation that fills in the student's research journal (*bitácora*) and awards medals along the way.
- **Manchita Responde**: question answering over a curated document corpus (RAG).
- **Supervision**: instructors browse students' journals, conversations and time on task, and export them to Excel.

The interface and content are in Spanish.

## Stack

| | |
|---|---|
| `backend/` | NestJS 11, TypeORM, PostgreSQL + pgvector, LangChain / LangGraph, Azure OpenAI |
| `frontend/` | Angular 17, Bootstrap, Angular Material |

In production the backend serves the built frontend, so the app ships as a single deployable.

## Getting started

Requirements: Node.js 22, Docker (or Podman), and an Azure OpenAI resource with a chat deployment and an embeddings deployment.

```bash
# 1. Database (PostgreSQL 17 + pgvector on port 5433)
docker run -d --name manchita-db \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=manchitadb \
  -p 5433:5432 pgvector/pgvector:pg17

# 2. Backend: http://localhost:3000/api
cd backend
cp ../.env.template .env      # then fill in the Azure OpenAI values
npm install
npm run start:dev

# 3. Frontend: http://localhost:4200
cd ../frontend
npm install
npm start
```

With `NODE_ENV=development`, the backend creates the schema on first boot and adds a `root` user whose password is `ROOT_PASSWORD`. Next, load the story content:

```bash
cd backend/sql
for f in populate-chapters.sql populate_medals.sql story2-schema.sql \
         populate-chapters-story2.sql populate-medals-story2.sql; do
  psql -h localhost -p 5433 -U postgres -d manchitadb -f "$f"
done
```

To use Manchita Responde, put your documents (PDF, DOCX or pre-chunked JSON) in `DOCUMENTS_PATH`, list their file names as a JSON array in `DOCUMENT_INDEX_PATH`, then call `POST /api/chats/load-documents`.

## Releases

Versions follow a single repo-wide semver, cut with `npm run release` at the repo root ([Conventional Commits](https://www.conventionalcommits.org) required). See [CHANGELOG.md](CHANGELOG.md).

## Credits

Grafiguía and the Manchita assistants come from **Edier Becerra Álvarez**'s doctoral thesis, directed by **Rubén Francisco Manrique Piramanrique**. The full list of contributors to the stories, art and software is on the app's *Créditos* page.

## License

[MIT](LICENSE)
