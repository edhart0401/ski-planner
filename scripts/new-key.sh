#!/bin/sh
# Makes a new secret link. Running the printed SQL switches everyone to the new
# link and stops the old one (including existing calendar subscriptions).
set -eu
SITE="${1:-https://edhart0401.github.io/ski-planner/}"
KEY=$(openssl rand -hex 16)
HASH=$(printf %s "$KEY" | shasum -a 256 | cut -d' ' -f1)
echo "Family link (keep it out of git):"
echo "  ${SITE}?k=${KEY}"
echo
echo "Run this in the Supabase SQL editor:"
echo "  insert into public.app_secret (key_hash) values ('${HASH}')"
echo "  on conflict (only_row) do update set key_hash = excluded.key_hash;"
