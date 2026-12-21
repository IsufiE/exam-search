#!/bin/sh
set -eu
(cd backend && python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt pytest httpx && .venv/bin/python -m pytest -q)
(cd frontend && npm ci && npm run lint && npm run build -- --webpack)
docker compose config --quiet
