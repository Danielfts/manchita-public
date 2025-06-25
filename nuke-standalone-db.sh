# Stop and remove container first, then volume
docker stop manchita-standalone-db-pgvec && docker rm manchita-standalone-db-pgvec && docker volume rm manchita-standalone-vecdb-data