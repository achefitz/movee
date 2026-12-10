#!/usr/bin/env bash
# Runs the schema + RLS checks against a throwaway local Postgres (no Supabase needed).
# Usage: PGURL=postgres://postgres@localhost:5432 supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="plusone_rls_test"
psql "$PGURL/postgres" -qc "drop database if exists $DB" -c "create database $DB"
psql "$PGURL/$DB" -q -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql -f migrations/0001_init.sql -f migrations/0002_friends.sql -f migrations/0003_phone_accounts.sql -f seed.sql 2>/dev/null
psql "$PGURL/$DB" -q -f tests/rls_test.sql | grep -v '^$'
