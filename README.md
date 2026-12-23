# Calorie Buddy

A calorie-counter web app built with Node.js, Express and MongoDB. Anyone can browse and search the foods and their nutritional values, or read them as JSON from the API. Registered users can add foods, and update or delete the ones they added.

I first built it in 2022 for a university module. In 2026 I rewrote the backend to deploy it properly: the original opened a new database connection on every request, had the database credentials in the source, and could be crashed or tricked through its forms.

## Features

- Register and log in, with bcrypt-hashed passwords and sessions stored in MongoDB
- Food list, case-insensitive search, and a read-only JSON API (`/api`, `/api?keyword=apple`)
- Add, update and delete foods, limited to the foods you added
- Validation on every form, with errors shown next to the form instead of a dead-end page

## Stack

Node.js 20+, Express 4, EJS templates, MongoDB (official driver 6) on MongoDB Atlas, express-session with connect-mongo, express-validator, helmet. Deployed on Vercel.

## What changed in the 2026 rewrite

- **One shared database client** instead of a new connection per request (the free Atlas tier allows 500 connections).
- **Secrets in environment variables**, not in the code.
- **Ownership rules enforced on the server.** The update form used to accept any field name, including `author`.
- **No more crashes on bad input.** Deleting a food that didn't exist used to take the server down.
- **Safer input handling.** Search text is escaped before it goes into a regex, output is HTML-escaped, and login redirects only go to local paths.
- **Numbers stored as numbers**, with a case-insensitive unique index on food names.
- **Route tests** that run against an in-memory stand-in for the database.

## Running it locally

```bash
npm install
cp .env.example .env     # then fill in MONGODB_URI and SESSION_SECRET
npm run seed             # creates indexes, a demo account and starter foods
npm run dev              # http://localhost:8000
npm test
```

The demo account is `demo-user` / `try-calorie-buddy`. The starter foods use approximate values per 100 g (per 100 ml for liquids).

## Project layout

```
index.js            app setup, sessions, error handling
lib/db.js           shared MongoDB client and indexes
lib/food.js         food fields, validation rules, API shape
lib/http.js         small route helpers (async errors, login check, messages)
routes/             pages, auth, foods, api
views/              EJS templates (partials/ holds the shared layout)
public/             static files
scripts/seed.js     indexes, demo account and starter data
test/               route tests
```

## Deployment

The app runs on Vercel, which serves the whole Express app as one function, with the database on a free MongoDB Atlas cluster. Set `MONGODB_URI`, `MONGODB_DB` and `SESSION_SECRET` in the Vercel project's environment variables.
