#!/usr/bin/env bash
# One-command launcher for Mac/Linux:  ./start.sh
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js is not installed. Get it from https://nodejs.org"; exit 1; }
[ -d node_modules ] || { echo "Installing dependencies..."; npm install; }
echo "Starting MeetSpace on http://localhost:${PORT:-4000}"
exec node server.js
