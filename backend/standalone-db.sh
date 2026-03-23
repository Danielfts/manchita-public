docker run -d \
  --name manchita-standalone-db \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_DB=postgres \
  -e TZ='America/Bogota' \
  -v manchita-standalone-db-data:/var/lib/postgresql/data \
  -p 5432:5432 \
  postgres:latest

docker run -d \
  --name manchita-standalone-db-alpine \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_DB=manchitadb \
  -e TZ='America/Bogota' \
  -v manchita-standalone-db-alpine-data:/var/lib/postgresql/data \
  -p 5432:5432 \
  postgres:17-alpine

docker run -d \
  --name manchita-standalone-db-pgvec \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_DB=manchitadb \
  -e TZ='America/Bogota' \
  -v manchita-standalone-vecdb-data:/var/lib/postgresql/data \
  -p 5433:5432 \
  pgvector/pgvector:pg17
