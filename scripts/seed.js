// Creates indexes, a demo account and starter foods. Safe to run more than once.
// Usage: npm run seed   (reads MONGODB_URI from .env)
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getClient, getCollections, ensureIndexes, NAME_COLLATION } = require('../lib/db');

const DEMO = { username: 'demo-user', password: 'try-calorie-buddy', firstname: 'Demo', lastname: 'User', email: 'demo@example.com' };
// Owns the starter foods. Gets a random password nobody knows, so the starter foods
// can't be edited and the username can't be registered by someone else.
const SYSTEM = { username: 'calorie-buddy', firstname: 'Calorie', lastname: 'Buddy', email: 'system@example.com' };

// Approximate values per 100 g (per 100 ml for milk).
// [name, value, unit, kcal, carbs, fat, protein, salt, sugar]
const STARTER_FOODS = [
  ['Apple', 100, 'g', 52, 13.8, 0.2, 0.3, 0, 10.4],
  ['Banana', 100, 'g', 89, 22.8, 0.3, 1.1, 0, 12.2],
  ['Broccoli', 100, 'g', 34, 6.6, 0.4, 2.8, 0.08, 1.7],
  ['Brown rice, cooked', 100, 'g', 123, 25.6, 1, 2.7, 0.01, 0.2],
  ['Cheddar cheese', 100, 'g', 403, 1.3, 33.1, 24.9, 1.8, 0.5],
  ['Chicken breast, cooked', 100, 'g', 165, 0, 3.6, 31, 0.19, 0],
  ['Egg, boiled', 100, 'g', 155, 1.1, 10.6, 12.6, 0.31, 1.1],
  ['Oats', 100, 'g', 389, 66.3, 6.9, 16.9, 0.01, 1],
  ['Olive oil', 100, 'ml', 824, 0, 91.6, 0, 0, 0],
  ['Salmon fillet, raw', 100, 'g', 208, 0, 13.4, 20.4, 0.15, 0],
  ['Semi-skimmed milk', 100, 'ml', 46, 4.7, 1.7, 3.5, 0.1, 4.7],
  ['Wholemeal bread', 100, 'g', 247, 41, 3.4, 13, 1, 6],
];
const DEMO_FOODS = [
  ['Avocado', 100, 'g', 160, 8.5, 14.7, 2, 0.02, 0.7],
  ['Peanut butter', 100, 'g', 588, 20, 50, 25, 1.1, 9.2],
];

const KEYS = ['name', 'value', 'typValue', 'calories', 'carbs', 'fat', 'protein', 'salt', 'sugar'];
const toDoc = (row, author) => ({ ...Object.fromEntries(KEYS.map((k, i) => [k, row[i]])), author });

async function upsertUser(users, user, password) {
  const hashed = await bcrypt.hash(password, 10);
  const { username, ...rest } = user;
  delete rest.password;
  await users.updateOne(
    { username },
    { $set: { ...rest, password: hashed }, $setOnInsert: { username, createdAt: new Date() } },
    { upsert: true },
  );
}

async function upsertFoods(foods, rows, author) {
  for (const row of rows) {
    const doc = toDoc(row, author);
    await foods.updateOne(
      { name: doc.name },
      { $set: doc, $setOnInsert: { createdAt: new Date() } },
      { upsert: true, collation: NAME_COLLATION },
    );
  }
}

async function main() {
  await ensureIndexes();
  const { users, foods } = await getCollections();
  await upsertUser(users, SYSTEM, crypto.randomBytes(24).toString('hex'));
  await upsertUser(users, DEMO, DEMO.password);
  await upsertFoods(foods, STARTER_FOODS, SYSTEM.username);
  await upsertFoods(foods, DEMO_FOODS, DEMO.username);
  console.log(`Seeded ${STARTER_FOODS.length + DEMO_FOODS.length} foods. Demo login: ${DEMO.username} / ${DEMO.password}`);
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(async () => { try { await (await getClient()).close(); } catch { /* not connected */ } });
