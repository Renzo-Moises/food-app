// Calorie Buddy: Express app entry point.
// Runs as a normal server locally (`npm start` / `npm run dev`) and is exported
// for Vercel, which wraps the exported app in a serverless function.
const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { MongoStore } = require('connect-mongo');
const { getClient, DB_NAME } = require('./lib/db');
const { showMessage } = require('./lib/http');

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

// Fail fast with a clear message instead of on the first database call.
if (!isTest && !process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is not set. Copy .env.example to .env and fill it in (see README).');
}
if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set in production.');
}

const app = express();

app.set('trust proxy', 1); // behind Vercel's proxy: needed for secure cookies
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');
app.disable('x-powered-by');

app.use(helmet({
  // Upgrading to https would break plain-http localhost; Vercel is https-only anyway.
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: isProduction ? [] : null } },
}));
// Locally Express serves /public; on Vercel the CDN serves it and this line is ignored.
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// Sessions live in MongoDB so they survive restarts and work across serverless instances.
let sessionStore;
if (!isTest) {
  sessionStore = MongoStore.create({
    clientPromise: getClient(),
    dbName: DB_NAME,
    collectionName: 'sessions',
    ttl: 2 * 60 * 60,
  });
  // If MongoDB is unreachable (wrong password, network access), log it instead of crashing the process.
  sessionStore.collectionP.catch((err) => console.error('Session store could not connect to MongoDB:', err.message));
}

app.use(session({
  name: 'cb.sid',
  secret: process.env.SESSION_SECRET || 'dev-only-secret',
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: { httpOnly: true, sameSite: 'lax', secure: isProduction, maxAge: 2 * 60 * 60 * 1000 },
}));

// Makes the logged-in username and current path available to every view.
app.use((req, res, next) => {
  res.locals.user = req.session.userId || null;
  res.locals.path = req.path;
  next();
});

app.use(require('./routes/pages'));
app.use(require('./routes/auth'));
app.use(require('./routes/foods'));
app.use(require('./routes/api'));

app.use((req, res) => showMessage(res, {
  status: 404, title: 'Page not found', message: "That page doesn't exist.", links: [{ href: '/', label: 'Home' }],
}));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  return showMessage(res, {
    status: 500, title: 'Something went wrong', message: 'Please try again in a moment.', links: [{ href: '/', label: 'Home' }],
  });
});

module.exports = app;

if (require.main === module) {
  const port = process.env.PORT || 8000;
  app.listen(port, () => console.log(`Calorie Buddy running on http://localhost:${port}`));
}
