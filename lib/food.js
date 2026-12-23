// Food document schema: field definitions, validation rules and formatting.
const { body } = require('express-validator');

const MAX_NUMBER = 100000;

// Order here is the order used in forms, lists and the API.
const FIELDS = [
  { key: 'name', label: 'Name', type: 'text', max: 60 },
  { key: 'value', label: 'Typical value per', type: 'number' },
  { key: 'typValue', label: 'Unit of the typical value', type: 'text', max: 20 },
  { key: 'calories', label: 'Calories', type: 'number', unit: 'kcal' },
  { key: 'carbs', label: 'Carbs', type: 'number', unit: 'g' },
  { key: 'fat', label: 'Fat', type: 'number', unit: 'g' },
  { key: 'protein', label: 'Protein', type: 'number', unit: 'g' },
  { key: 'salt', label: 'Salt', type: 'number', unit: 'g' },
  { key: 'sugar', label: 'Sugar', type: 'number', unit: 'g' },
];

const FIELD_BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

// Validation chain for one field, read from `source` (a body parameter name).
function fieldRule(field, source = field.key) {
  const chain = body(source).trim();
  if (field.type === 'text') {
    return chain
      .notEmpty().withMessage(`${field.label} is required.`)
      .isLength({ max: field.max }).withMessage(`${field.label} must be at most ${field.max} characters.`);
  }
  const min = field.key === 'value' ? 0.01 : 0;
  return chain
    .notEmpty().withMessage(`${field.label} is required.`)
    .isFloat({ min, max: MAX_NUMBER }).withMessage(`${field.label} must be a number between ${min} and ${MAX_NUMBER}.`)
    .toFloat();
}

const addFoodRules = FIELDS.map((f) => fieldRule(f));

// Builds the stored document from validated input.
function toFoodDoc(input, author) {
  const doc = {};
  for (const f of FIELDS) doc[f.key] = input[f.key];
  doc.author = author;
  doc.createdAt = new Date();
  return doc;
}

// Public shape used by the JSON API (no internal ids).
function toApi(food) {
  const out = {};
  for (const f of FIELDS) out[f.key] = food[f.key];
  out.author = food.author;
  return out;
}

// Escapes user input before it is used inside a RegExp.
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { FIELDS, FIELD_BY_KEY, fieldRule, addFoodRules, toFoodDoc, toApi, escapeRegex };
