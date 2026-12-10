#!/usr/bin/env bash
# Runs the schema + RLS checks against a throwaway local Postgres.
# Usage: PGURL=postgres://postgres@localhost:5432 db/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="plusone_rls_test"
psql "$PGURL/postgres" -qc "drop database if exists $DB" -c "create database $DB"
files=(-f platform.sql)
for m in migrations/*.sql; do files+=(-f "$m"); done
psql "$PGURL/$DB" -q -v ON_ERROR_STOP=1 "${files[@]}" -f seed.sql -f movies.sql -f tests/01_test_catalog.sql 2>/dev/null
psql "$PGURL/$DB" -q -f tests/rls_test.sql | grep -v '^$'
