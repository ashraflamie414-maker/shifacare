const mongoose = require('mongoose');
const config = require('./config');

mongoose.set('strictQuery', true);
mongoose.set('autoIndex', false); // indexes are created by `npm run migrate`, not on every cold start

let pending = null;

// Cached connection: safe for long-running servers and for serverless cold starts.
async function connect(uri = config.mongoUri) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!pending) {
    pending = mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 })
      .then(() => mongoose.connection)
      .finally(() => { pending = null; });
  }
  return pending;
}

const disconnect = () => mongoose.disconnect();
const isUp = () => mongoose.connection.readyState === 1;

module.exports = { connect, disconnect, isUp };
