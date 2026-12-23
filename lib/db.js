// MongoDB access. One client per process, cached on `global` so that warm
// serverless invocations (Vercel) and `node --watch` reloads reuse it instead of
// opening a new connection pool per request.
const { MongoClient } = require('mongodb');

const DB_NAME = process.env.MONGODB_DB || 'calorie-buddy';

function getClient() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in.');
  }
  if (!global._calorieBuddyClient) {
    global._calorieBuddyClient = new MongoClient(process.env.MONGODB_URI, {
      maxPoolSize: 5,
      // Fail within a few seconds (and show the error page) instead of hanging past the function time limit.
      serverSelectionTimeoutMS: 5000,
    })
      .connect()
      .catch((err) => {
        // Drop the failed promise so the next request retries instead of failing forever.
        global._calorieBuddyClient = null;
        throw err;
      });
  }
  return global._calorieBuddyClient;
}

async function getCollections() {
  const db = (await getClient()).db(DB_NAME);
  return { foods: db.collection('foods'), users: db.collection('users') };
}

// Case-insensitive collation: "Apple" and "apple" count as the same food name.
const NAME_COLLATION = { locale: 'en', strength: 2 };

async function ensureIndexes() {
  const { foods, users } = await getCollections();
  await users.createIndex({ username: 1 }, { unique: true });
  await foods.createIndex({ name: 1 }, { unique: true, collation: NAME_COLLATION });
  await foods.createIndex({ author: 1, name: 1 });
}

module.exports = { getClient, getCollections, ensureIndexes, DB_NAME, NAME_COLLATION };
