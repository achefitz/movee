#!/usr/bin/env bash
# Runs the schema + RLS checks against a throwaway local Postgres (no Supabase needed).
# Usage: PGURL=postgres://postgres@localhost:5432 supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="plusone_rls_test"
psql "$PGURL/postgres" -qc "drop database if exists $DB" -c "create database $DB"
psql "$PGURL/$DB" -q -v ON_ERROR_STOP=1 -f tests/00_supabase_stub.sql -f migrations/0001_init.sql -f migrations/0002_friends.sql -f migrations/0003_phone_accounts.sql -f migrations/0004_host_showtimes.sql -f migrations/0005_email_accounts.sql -f migrations/0006_provider_showtimes.sql -f migrations/0007_movie_list_from_showtimes.sql -f migrations/0008_all_theaters_usernames.sql -f migrations/0009_chats.sql -f migrations/0010_e2ee.sql -f migrations/0011_theater_chains.sql -f seed.sql -f theaters.sql -f zips.sql -f movies.sql -f tests/01_test_catalog.sql 2>/dev/null
psql "$PGURL/$DB" -q -f tests/rls_test.sql | grep -v '^$'
