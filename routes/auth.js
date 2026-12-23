// Registration, login and logout. Passwords are hashed with bcrypt and never echoed back.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { body } = require('express-validator');
const { getCollections } = require('../lib/db');
const { asyncHandler, showMessage, validationErrors, safeNext } = require('../lib/http');

const SALT_ROUNDS = 10;

const registerRules = [
  body('username').trim()
    .isLength({ min: 5, max: 30 }).withMessage('Username must be 5 to 30 characters.')
    .matches(/^[A-Za-z0-9_.-]+$/).withMessage('Username can only use letters, numbers, dots, dashes and underscores.'),
  body('password')
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters.'),
  body('email').trim().isEmail().withMessage('Please enter a valid email address.').normalizeEmail(),
  body('firstname').trim().notEmpty().withMessage('First name is required.').isLength({ max: 50 }),
  body('lastname').trim().notEmpty().withMessage('Last name is required.').isLength({ max: 50 }),
];

// Starts a fresh session for the user (prevents session fixation).
function logIn(req, username) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = username;
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

router.get('/register', (req, res) => res.render('register', { title: 'Register', values: {} }));

router.post('/registered', registerRules, asyncHandler(async (req, res) => {
  const errors = validationErrors(req);
  if (errors.length) {
    return res.status(400).render('register', { title: 'Register', values: req.body, errors });
  }
  const { username, password, email, firstname, lastname } = req.body;
  const { users } = await getCollections();
  const hashed = await bcrypt.hash(password, SALT_ROUNDS);
  try {
    await users.insertOne({ username, password: hashed, email, firstname, lastname, createdAt: new Date() });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).render('register', {
        title: 'Register', values: req.body, errors: ['That username is already taken. Please choose another.'],
      });
    }
    throw err;
  }
  await logIn(req, username);
  return showMessage(res, {
    status: 201,
    title: 'Registered',
    message: `Welcome, ${firstname} ${lastname}. Your account "${username}" is ready and you are now logged in.`,
    links: [{ href: '/addfood', label: 'Add your first food' }, { href: '/list', label: 'Browse foods' }],
  });
}));

router.get('/login', (req, res) => {
  res.render('login', { title: 'Log in', next: safeNext(req.query.next) || '', values: {} });
});

router.post('/loggedin', asyncHandler(async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);
  const { users } = await getCollections();
  const user = username ? await users.findOne({ username }) : null;
  const ok = user && (await bcrypt.compare(password, user.password));
  if (!ok) {
    // Same message for unknown user and wrong password, so usernames can't be probed.
    return res.status(401).render('login', {
      title: 'Log in', next: next || '', values: { username }, errors: ['Incorrect username or password.'],
    });
  }
  await logIn(req, user.username);
  if (next) return res.redirect(next);
  return showMessage(res, {
    title: 'Logged in',
    message: `Welcome back, ${user.firstname || user.username}.`,
    links: [{ href: '/myfood', label: 'My food' }, { href: '/addfood', label: 'Add food' }],
  });
}));

router.get('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('cb.sid');
    res.locals.user = null;
    return showMessage(res, { title: 'Logged out', message: 'You are now logged out.', links: [{ href: '/', label: 'Home' }] });
  });
});

module.exports = router;
