// Minimal in-memory stand-in for the MongoDB collections the app uses, so the
// routes can be tested without a database server.
const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : v);

function matches(doc, filter, ci) {
  return Object.entries(filter).every(([key, cond]) => {
    const val = doc[key];
    if (cond && typeof cond === 'object' && '$regex' in cond) {
      return new RegExp(cond.$regex, cond.$options || '').test(val);
    }
    if (key === '_id') return String(val) === String(cond);
    return ci ? lower(val) === lower(cond) : val === cond;
  });
}

function collection(uniqueKey, caseInsensitive) {
  const docs = [];
  let nextId = 1;
  const dupe = (doc, exceptId) => docs.some((d) => d._id !== exceptId
    && (caseInsensitive ? lower(d[uniqueKey]) === lower(doc[uniqueKey]) : d[uniqueKey] === doc[uniqueKey]));
  const dupError = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  return {
    docs,
    async findOne(filter, opts = {}) { return docs.find((d) => matches(d, filter, !!opts.collation)) || null; },
    find(filter = {}) {
      let result = docs.filter((d) => matches(d, filter, false));
      const cursor = {
        collation() { return cursor; },
        sort(spec) { const [k] = Object.keys(spec); result = [...result].sort((a, b) => lower(a[k]).localeCompare(lower(b[k]))); return cursor; },
        limit(n) { result = result.slice(0, n); return cursor; },
        async toArray() { return result.map((d) => ({ ...d })); },
      };
      return cursor;
    },
    async countDocuments(filter = {}) { return docs.filter((d) => matches(d, filter, false)).length; },
    async insertOne(doc) {
      if (dupe(doc)) throw dupError();
      const stored = { ...doc, _id: nextId++ };
      docs.push(stored);
      return { insertedId: stored._id };
    },
    async updateOne(filter, update) {
      const doc = docs.find((d) => matches(d, filter, false));
      if (!doc) return { matchedCount: 0 };
      const next = { ...doc, ...update.$set };
      if (dupe(next, doc._id)) throw dupError();
      Object.assign(doc, update.$set);
      return { matchedCount: 1 };
    },
    async deleteOne(filter) {
      const i = docs.findIndex((d) => matches(d, filter, false));
      if (i >= 0) docs.splice(i, 1);
      return { deletedCount: i >= 0 ? 1 : 0 };
    },
  };
}

function createFakeDb() {
  const cols = { users: collection('username', false), foods: collection('name', true) };
  return {
    cols,
    module: {
      DB_NAME: 'test',
      NAME_COLLATION: { locale: 'en', strength: 2 },
      getClient: async () => ({}),
      ensureIndexes: async () => {},
      getCollections: async () => cols,
    },
  };
}

module.exports = { createFakeDb };
