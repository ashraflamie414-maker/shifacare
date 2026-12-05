#!/usr/bin/env bash
# Starts a local database and the server, runs the browser proof, stops everything. Used for the screenshots in docs/.
set -e
cd "$(dirname "$0")/../.."
rm -rf .devdb
node backend/scripts/dev-db.js > /tmp/devdb.log 2>&1 &
DB=$!
sleep 7
export NODE_ENV=development MONGODB_URI=mongodb://127.0.0.1:27018/shifacare JWT_ACCESS_SECRET=local-proof-secret-local-proof-secret-local-proof-1234 PORT=5000 ENABLE_SCHEDULER=false
(cd frontend && API_BASE=/api/v1 npm run build >/dev/null)
npm run migrate >/dev/null && npm run seed >/dev/null
node backend/src/server.js > /tmp/server.log 2>&1 &
SRV=$!
sleep 3
set +e
node backend/scripts/ui-proof.mjs
CODE=$?
kill $SRV $DB 2>/dev/null
# the in-memory mongod is a grandchild; stop it too so a later test run never shares this database
pkill -f "mongod.*--dbpath $(pwd)/.devdb" 2>/dev/null
wait 2>/dev/null
exit $CODE
