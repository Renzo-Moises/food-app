// Food list, search, add, update and delete. Users can only change foods they added.
const router = require('express').Router();
const { body, query } = require('express-validator');
const { getCollections, NAME_COLLATION } = require('../lib/db');
const { FIELDS, FIELD_BY_KEY, fieldRule, addFoodRules, toFoodDoc, escapeRegex } = require('../lib/food');
const { asyncHandler, showMessage, validationErrors, requireLogin } = require('../lib/http');

const MAX_FOODS_PER_USER = 100;
const LIST_LIMIT = 500;

const findByName = (foods, name) => foods.findOne({ name }, { collation: NAME_COLLATION });

function renderList(res, { title, intro, foods, emptyText }) {
  return res.render('foods', { title, intro, foods, emptyText, fields: FIELDS });
}

router.get('/list', asyncHandler(async (req, res) => {
  const { foods } = await getCollections();
  const all = await foods.find().collation(NAME_COLLATION).sort({ name: 1 }).limit(LIST_LIMIT).toArray();
  renderList(res, {
    title: 'Food list', intro: 'Every food added to Calorie Buddy, sorted by name.',
    foods: all, emptyText: 'No foods have been added yet.',
  });
}));

router.get('/search', (req, res) => res.render('search', { title: 'Search food' }));

router.get('/search-result',
  query('keyword').trim().isLength({ min: 1, max: 60 }).withMessage('Please enter a search term (up to 60 characters).'),
  asyncHandler(async (req, res) => {
    const errors = validationErrors(req);
    if (errors.length) return res.status(400).render('search', { title: 'Search food', errors });
    const keyword = req.query.keyword;
    const { foods } = await getCollections();
    const results = await foods
      .find({ name: { $regex: escapeRegex(keyword), $options: 'i' } })
      .collation(NAME_COLLATION).sort({ name: 1 }).limit(LIST_LIMIT).toArray();
    return renderList(res, {
      title: 'Search results', intro: `Foods matching "${keyword}".`, foods: results,
      emptyText: 'No food matches that search. Try a different word.',
    });
  }));

router.get('/myfood', requireLogin, asyncHandler(async (req, res) => {
  const { foods } = await getCollections();
  const mine = await foods.find({ author: req.session.userId }).collation(NAME_COLLATION).sort({ name: 1 }).toArray();
  renderList(res, {
    title: 'My food', intro: 'The foods you have added. You can update or delete these.',
    foods: mine, emptyText: "You haven't added any food yet.",
  });
}));

router.get('/addfood', requireLogin, (req, res) => res.render('addfood', { title: 'Add food', fields: FIELDS, values: {} }));

router.post('/foodadded', requireLogin, addFoodRules, asyncHandler(async (req, res) => {
  const errors = validationErrors(req);
  if (errors.length) {
    return res.status(400).render('addfood', { title: 'Add food', fields: FIELDS, values: req.body, errors });
  }
  const { foods } = await getCollections();
  if ((await foods.countDocuments({ author: req.session.userId })) >= MAX_FOODS_PER_USER) {
    return showMessage(res, {
      status: 403, title: 'Limit reached',
      message: `Each account can add up to ${MAX_FOODS_PER_USER} foods. Delete one to add another.`,
      links: [{ href: '/myfood', label: 'My food' }],
    });
  }
  const doc = toFoodDoc(req.body, req.session.userId);
  try {
    await foods.insertOne(doc);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).render('addfood', {
        title: 'Add food', fields: FIELDS, values: req.body, errors: [`A food called "${doc.name}" already exists.`],
      });
    }
    throw err;
  }
  return showMessage(res, {
    status: 201, title: 'Food added', message: `"${doc.name}" has been added.`,
    details: FIELDS.slice(1).map((f) => `${f.label}: ${doc[f.key]}${f.unit ? ` ${f.unit}` : ''}`),
    links: [{ href: '/addfood', label: 'Add another' }, { href: '/myfood', label: 'My food' }],
  });
}));

router.get('/updatefood', requireLogin, (req, res) => {
  res.render('updatefood', { title: 'Update food', fields: FIELDS, values: { name: req.query.name || '' } });
});

const updateRules = [
  body('name').trim().notEmpty().withMessage('Please enter the name of the food to update.'),
  body('updatefield').isIn(FIELDS.map((f) => f.key)).withMessage('Please choose which field to update.'),
  // The new value is validated with the rule of whichever field was chosen.
  (req, res, next) => {
    const field = FIELD_BY_KEY[req.body.updatefield];
    if (!field) return next();
    return fieldRule(field, 'updatevalue')(req, res, next);
  },
];

router.post('/updated', requireLogin, updateRules, asyncHandler(async (req, res) => {
  const errors = validationErrors(req);
  const renderForm = (status, list) => res.status(status).render('updatefood', {
    title: 'Update food', fields: FIELDS, values: req.body, errors: list,
  });
  if (errors.length) return renderForm(400, errors);

  const { foods } = await getCollections();
  const food = await findByName(foods, req.body.name);
  if (!food) return renderForm(404, [`No food called "${req.body.name}" was found.`]);
  if (food.author !== req.session.userId) return renderForm(403, ['You can only update foods you added.']);

  const field = FIELD_BY_KEY[req.body.updatefield];
  try {
    await foods.updateOne({ _id: food._id, author: req.session.userId }, { $set: { [field.key]: req.body.updatevalue } });
  } catch (err) {
    if (err.code === 11000) return renderForm(409, [`A food called "${req.body.updatevalue}" already exists.`]);
    throw err;
  }
  return showMessage(res, {
    title: 'Food updated',
    message: `"${food.name}" updated: ${field.label} is now ${req.body.updatevalue}${field.unit ? ` ${field.unit}` : ''}.`,
    links: [{ href: '/updatefood', label: 'Update another' }, { href: '/myfood', label: 'My food' }],
  });
}));

router.get('/deletefood', requireLogin, (req, res) => {
  res.render('deletefood', { title: 'Delete food', values: { name: req.query.name || '' } });
});

router.post('/fooddeleted', requireLogin,
  body('name').trim().notEmpty().withMessage('Please enter the name of the food to delete.'),
  asyncHandler(async (req, res) => {
    const renderForm = (status, list) => res.status(status).render('deletefood', {
      title: 'Delete food', values: req.body, errors: list,
    });
    const errors = validationErrors(req);
    if (errors.length) return renderForm(400, errors);

    const { foods } = await getCollections();
    const food = await findByName(foods, req.body.name);
    if (!food) return renderForm(404, [`No food called "${req.body.name}" was found.`]);
    if (food.author !== req.session.userId) return renderForm(403, ['You can only delete foods you added.']);

    await foods.deleteOne({ _id: food._id, author: req.session.userId });
    return showMessage(res, {
      title: 'Food deleted', message: `"${food.name}" has been deleted.`,
      links: [{ href: '/deletefood', label: 'Delete another' }, { href: '/myfood', label: 'My food' }],
    });
  }));

module.exports = router;
