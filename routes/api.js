// Read-only JSON API: GET /api returns all foods, GET /api?keyword=app filters by name.
const router = require('express').Router();
const { getCollections, NAME_COLLATION } = require('../lib/db');
const { toApi, escapeRegex } = require('../lib/food');
const { asyncHandler } = require('../lib/http');

router.get('/api', asyncHandler(async (req, res) => {
  const keyword = typeof req.query.keyword === 'string' ? req.query.keyword.trim().slice(0, 60) : '';
  const filter = keyword ? { name: { $regex: escapeRegex(keyword), $options: 'i' } } : {};
  const { foods } = await getCollections();
  const results = await foods.find(filter).collation(NAME_COLLATION).sort({ name: 1 }).limit(500).toArray();
  res.set('Cache-Control', 'no-store');
  res.json({ count: results.length, foods: results.map(toApi) });
}));

module.exports = router;
