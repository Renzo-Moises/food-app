// End-to-end route tests against the in-memory fake database.
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const request = require('supertest');
const { createFakeDb } = require('./fake-db');

const fake = createFakeDb();
const dbPath = path.join(__dirname, '..', 'lib', 'db.js');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake.module };
const app = require('..');

const user = { firstname: 'Ada', lastname: 'Lovelace', email: 'ada@example.com', username: 'ada_l', password: 'correct-horse' };
const food = { name: 'Apple', value: '100', typValue: 'g', calories: '52', carbs: '13.8', fat: '0.2', protein: '0.3', salt: '0', sugar: '10.4' };

async function registered(details = user) {
  const agent = request.agent(app);
  await agent.post('/registered').type('form').send(details).expect(201);
  return agent;
}

test('public pages render', async () => {
  for (const url of ['/', '/about', '/list', '/search', '/login', '/register']) {
    await request(app).get(url).expect(200);
  }
  await request(app).get('/nope').expect(404);
});

test('registration hashes the password and never echoes it', async () => {
  const res = await request(app).post('/registered').type('form').send({ ...user, username: 'hash_check' }).expect(201);
  assert.ok(!res.text.includes(user.password));
  const stored = fake.cols.users.docs.find((u) => u.username === 'hash_check');
  assert.match(stored.password, /^\$2[aby]\$/);
});

test('registration validates input and rejects taken usernames', async () => {
  await request(app).post('/registered').type('form').send({ ...user, email: 'not-an-email', username: 'bad_mail' }).expect(400);
  await registered({ ...user, username: 'taken_name' });
  const res = await request(app).post('/registered').type('form').send({ ...user, username: 'taken_name' }).expect(409);
  assert.match(res.text, /already taken/);
});

test('login: wrong password gets a generic error, right password logs in', async () => {
  await registered({ ...user, username: 'login_me' });
  const bad = await request(app).post('/loggedin').type('form').send({ username: 'login_me', password: 'nope-nope' }).expect(401);
  assert.match(bad.text, /Incorrect username or password/);
  const agent = request.agent(app);
  await agent.post('/loggedin').type('form').send({ username: 'login_me', password: user.password }).expect(200);
  await agent.get('/myfood').expect(200);
});

test('member pages redirect to login when signed out', async () => {
  for (const url of ['/addfood', '/updatefood', '/deletefood', '/myfood']) {
    const res = await request(app).get(url).expect(302);
    assert.match(res.headers.location, /^\/login\?next=/);
  }
  await request(app).post('/foodadded').type('form').send(food).expect(302);
});

test('add, search, update and delete a food', async () => {
  const agent = await registered({ ...user, username: 'cook_one' });
  await agent.post('/foodadded').type('form').send(food).expect(201);
  const stored = fake.cols.foods.docs.find((f) => f.name === 'Apple');
  assert.equal(stored.calories, 52); // stored as a number, not a string
  assert.equal(stored.author, 'cook_one');

  await agent.post('/foodadded').type('form').send({ ...food, name: 'apple' }).expect(409); // case-insensitive duplicate
  await agent.post('/foodadded').type('form').send({ ...food, name: 'Pear', calories: 'lots' }).expect(400);

  const found = await request(app).get('/search-result').query({ keyword: 'APP' }).expect(200);
  assert.match(found.text, /Apple/);

  await agent.post('/updated').type('form').send({ name: 'apple', updatefield: 'calories', updatevalue: '55' }).expect(200);
  assert.equal(stored.calories, 55);
  await agent.post('/updated').type('form').send({ name: 'Apple', updatefield: 'author', updatevalue: 'someone' }).expect(400);
  await agent.post('/updated').type('form').send({ name: 'Apple', updatefield: 'fat', updatevalue: 'abc' }).expect(400);

  await agent.post('/fooddeleted').type('form').send({ name: 'Missing food' }).expect(404); // used to crash the server
  await agent.post('/fooddeleted').type('form').send({ name: 'APPLE' }).expect(200);
  assert.ok(!fake.cols.foods.docs.some((f) => f.name === 'Apple'));
});

test("users can't change or delete other users' foods", async () => {
  const owner = await registered({ ...user, username: 'owner_one' });
  await owner.post('/foodadded').type('form').send({ ...food, name: 'Kiwi' }).expect(201);
  const other = await registered({ ...user, username: 'other_one' });
  await other.post('/updated').type('form').send({ name: 'Kiwi', updatefield: 'calories', updatevalue: '1' }).expect(403);
  await other.post('/fooddeleted').type('form').send({ name: 'Kiwi' }).expect(403);
  assert.ok(fake.cols.foods.docs.some((f) => f.name === 'Kiwi' && f.calories === 52));
});

test('search input is treated as text, not as a regular expression', async () => {
  await request(app).get('/search-result').query({ keyword: '(a+)+$' }).expect(200);
  await request(app).get('/search-result').query({ keyword: '' }).expect(400);
});

test('user input is HTML-escaped in responses', async () => {
  const agent = await registered({ ...user, username: 'xss_check' });
  const res = await agent.post('/foodadded').type('form').send({ ...food, name: '<script>alert(1)</script>' }).expect(201);
  assert.ok(!res.text.includes('<script>alert(1)</script>'));
  assert.ok(res.text.includes('&lt;script&gt;'));
});

test('API returns foods as JSON without internal ids', async () => {
  const res = await request(app).get('/api').expect(200).expect('Content-Type', /json/);
  assert.equal(res.body.count, res.body.foods.length);
  assert.ok(res.body.foods.every((f) => !('_id' in f)));
  const filtered = await request(app).get('/api').query({ keyword: 'kiwi' }).expect(200);
  assert.deepEqual(filtered.body.foods.map((f) => f.name), ['Kiwi']);
});

test('login only redirects to local paths', async () => {
  await registered({ ...user, username: 'redirect_me' });
  const ok = await request(app).post('/loggedin').type('form')
    .send({ username: 'redirect_me', password: user.password, next: '/myfood' }).expect(302);
  assert.equal(ok.headers.location, '/myfood');
  await request(app).post('/loggedin').type('form')
    .send({ username: 'redirect_me', password: user.password, next: '//evil.example' }).expect(200);
});
