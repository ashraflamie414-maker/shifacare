// Starts a throw-away local MongoDB (no install needed) for development: `npm run dev:db`.
// Data lives in .devdb/ so it survives restarts. For real use, point MONGODB_URI at MongoDB Atlas.
const fs = require('fs');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  const dbPath = path.join(__dirname, '../../.devdb');
  fs.mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { port: 27018, dbPath, storageEngine: 'wiredTiger' } });
  console.log(`Local MongoDB ready: ${mongod.getUri()}shifacare`);
  process.on('SIGINT', async () => { await mongod.stop(); process.exit(0); });
})();
