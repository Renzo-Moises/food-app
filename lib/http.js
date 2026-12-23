// Small request/response helpers shared by the route modules.
const { validationResult } = require('express-validator');

// Lets async route handlers pass rejected promises to the Express error handler.
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Renders the shared message page. `links` is a list of { href, label }.
function showMessage(res, { status = 200, title, message, details = [], links = [] }) {
  return res.status(status).render('message', { title, message, details, links });
}

// Returns the list of validation error messages, or an empty list.
function validationErrors(req) {
  return validationResult(req).array({ onlyFirstError: true }).map((e) => e.msg);
}

// Only allows redirects to local paths (prevents open redirects through ?next=).
function safeNext(value) {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) ? value : null;
}

function requireLogin(req, res, next) {
  if (req.session.userId) return next();
  return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

module.exports = { asyncHandler, showMessage, validationErrors, safeNext, requireLogin };
