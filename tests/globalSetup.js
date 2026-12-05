// Starts one throw-away MongoDB for the whole test run (or uses TEST_MONGO_URI, e.g. a CI service container).
module.exports = async () => {
  if (process.env.TEST_MONGO_URI) return;
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongod = await MongoMemoryServer.create();
  global.__MONGOD__ = mongod;
  process.env.TEST_MONGO_URI = mongod.getUri();
  // globalSetup env changes are inherited by the workers started afterwards
};
