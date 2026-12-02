'use strict';
/** Connects to MongoDB (e.g. a free MongoDB Atlas cluster) when MONGODB_URI is set. */
const { MongoClient } = require('mongodb');

let client = null;

async function connect(uri, dbName = process.env.MONGODB_DB || 'portfolio') {
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000 });
  await client.connect();
  return client.db(dbName);
}

async function close() {
  if (client) await client.close().catch(() => {});
}

module.exports = { connect, close };
