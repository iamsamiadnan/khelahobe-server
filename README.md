# KhelaHobe API

Express + TypeScript + PostgreSQL backend for the KhelaHobe turf booking app.

## The problem

Booking a sports turf usually means phoning around to ask who is free. Players cannot see open hours or prices in one place, and owners track bookings by hand, which leads to double bookings. KhelaHobe lists turfs, shows the free hours, takes payment online and lets the owner approve each booking.

## Roles

| Role | Can do |
|---|---|
| Player | browse turfs, book hours, pay, cancel unpaid bookings, manage their profile |
| Turf owner | add, edit and delete their turfs; approve, complete or cancel bookings on them |
| Admin | manage users (add, edit, change role, block, delete); see all bookings and payments |

## Features

- Email and password login, plus Google login
- JWT in an httpOnly cookie, with role checks on every private API
- A dashboard per role with its own menu and figures from the database
- Turf listing with server-side search, filters, sort and pagination
- Hourly booking with a time range slider and live price
- No double booking, enforced by the database
- SSLCommerz sandbox payment, verified on the server before a booking is marked paid
- Booking status flow: pending, paid, approved, completed or cancelled
- Turf image upload
- Payments page for owners (their turfs) and admin (all)
- Invoice download as PDF for paid bookings
- Bookings-per-month chart on every dashboard
- Booking notifications for owners; real-time push with Socket.IO when run locally (the Vercel deployment shows them on page load)
- Uploaded images are temporary on the live site

## Tech stack

| Part | Used |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, Zod |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL with plain SQL (`pg`) |
| Auth | JWT, bcrypt, Firebase Authentication (Google) |
| Payment | SSLCommerz sandbox |
| Tooling | Docker Compose |

## Links

| | |
|---|---|
| Live site | https://khelahobe-client.vercel.app |
| Live API | https://khelahobe-server.vercel.app/api |
| Frontend code | https://github.com/iamsamiadnan/khelahobe-client |
| Backend code | https://github.com/iamsamiadnan/khelahobe-server |

## Login credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@turf.test` | `password123` |
| Turf owner | `owner@turf.test` | `password123` |
| Player | `player@turf.test` | `password123` |

## Test payment cards (SSLCommerz sandbox)

Sandbox only; no real money moves. Start a payment with **Pay** on a pending booking.

| Field | Value |
|---|---|
| VISA | `4111 1111 1111 1111` |
| Mastercard | `5111 1111 1111 1111` |
| Expiry | `12/26` |
| CVV | `111` |
| OTP | `111111` or `123456` |

Source: https://developer.sslcommerz.com/docs

## Run with Docker

```bash
cp .env.example .env   # then set JWT_SECRET
docker compose up -d --build
```

The API is at `http://localhost:5000/api`, the database at `localhost:5434`.
The schema and seed run only when the database volume is empty. `docker compose down -v` resets it (this deletes the data).

## Run without Docker

Needs Node.js 22 or newer and PostgreSQL.

```bash
createdb -U postgres khelahobe
psql -U postgres -d khelahobe -v ON_ERROR_STOP=1 -f db/schema.sql
psql -U postgres -d khelahobe -v ON_ERROR_STOP=1 -f db/seed.sql

cp .env.example .env   # set JWT_SECRET, and point DATABASE_URL at your PostgreSQL
npm install
npm run dev
```

For a local PostgreSQL, `DATABASE_URL` is usually `postgresql://postgres:<password>@localhost:5432/khelahobe`.

To run against the Docker database instead, start only `docker compose up -d db` and keep the `DATABASE_URL` from `.env.example`.

If `npm run dev` reports `password authentication failed` against the Docker database, another PostgreSQL is probably already listening on port 5434. Set `DB_PORT` to a free port in `.env`, use the same port in `DATABASE_URL`, and run `docker compose up -d db` again.

Production build: `npm run build`, then `npm start` with the variables set in the environment.

## Environment variables

| Name | Used by | Meaning |
|---|---|---|
| `DATABASE_URL` | API without Docker | PostgreSQL connection string (Compose builds its own) |
| `JWT_SECRET` | API | Required. Signs login tokens: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `FIREBASE_PROJECT_ID` | API | Optional. Turns on Google login |
| `PORT` | API without Docker | Default 5000 |
| `NODE_ENV` | API | `production` marks the cookie Secure (HTTPS only) |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DB_PORT` | Docker database | Credentials and host port |

## Google login (optional)

1. Create a project in the [Firebase console](https://console.firebase.google.com/) and enable Authentication > Sign-in method > Google.
2. Set `FIREBASE_PROJECT_ID` in `.env` and restart the API.

The client signs in through Firebase and sends the ID token to `POST /api/auth/google`. The server checks its signature and project with `firebase-admin`; no service account key is needed.

A new email becomes a player, or an owner if the request sends `"role": "owner"`; `admin` is rejected. Existing accounts keep their role. An email that is already registered is linked only if it ends in `@gmail.com`; otherwise the user must log in with their password, because Firebase tokens do not say whether Google manages that mailbox.

## Payment (SSLCommerz sandbox)

Set `SSLCOMMERZ_STORE_ID` and `SSLCOMMERZ_STORE_PASSWORD` from a [sandbox store](https://developer.sslcommerz.com/docs). `SERVER_URL` (default `http://localhost:5000`) is where the gateway posts results; `CLIENT_URL` (default `http://localhost:3000`) is where the payer returns.

1. `POST /api/bookings/:id/pay` returns the gateway page URL.
2. The gateway posts to `/api/payments/success`, `/fail` or `/cancel`.
3. A booking becomes `paid` only after the server confirms the transaction with the Order Validation API (status, transaction id, amount, currency). Posted values are never trusted.

The IPN (`/api/payments/ipn`) only arrives if `SERVER_URL` is reachable from the internet.

## Turf images

`POST` and `PATCH` on turfs take `multipart/form-data`: the text fields, plus an optional `image` file (JPG, PNG or WebP, up to 2 MB). `removeImage=true` on `PATCH` removes the current image.

The type is read from the file's content and the file gets a random name. It is saved in `uploads/` (the `uploads` volume in Docker), the database stores `/uploads/<file>`, and the API serves it at that path.

Files live on the server's disk, so a host that clears its disk on restart needs a persistent disk or an image service.

On Vercel they go to the temp folder, so uploaded images are temporary: they can disappear at any time.

## Where the login token is stored, and why

A JWT, valid for 7 days, in a cookie named `token`:

- `httpOnly`: page JavaScript cannot read it, so an injected script cannot steal it (the risk with `localStorage`).
- `SameSite=Lax`: browsers do not send it with POST or PATCH requests from other sites (CSRF).
- `Secure` in production: sent over HTTPS only.

The browser calls `/api/*` on the frontend's own origin, which forwards to this server, so no CORS setup is needed.

The token holds only the user id. Role and blocked status are read from the database on every request, so an admin's change applies immediately. Logout clears the cookie; a copy of the token made earlier stays valid until it expires.

## Endpoints

| Method and path | Who |
|---|---|
| POST `/api/auth/register` (role `player` or `owner`), `/login`, `/google` `{ credential, role? }`, `/logout` | public |
| GET `/api/auth/me` | logged in |
| GET `/api/users?search=&role=&page=&limit=` | admin |
| GET `/api/users/:id` | admin |
| POST `/api/users` `{ name, email, phone, role, password }` | admin |
| PATCH `/api/users/:id` `{ name?, email?, phone?, role?, isBlocked? }` | admin, not on own account |
| DELETE `/api/users/:id` (409 if the user has turfs or bookings) | admin, not on own account |
| GET `/api/stats` | logged in, figures depend on role |
| GET `/api/bookings?status=&page=&limit=` | player: own; owner: on own turfs; admin: all |
| GET `/api/turfs/mine` | owner |
| GET `/api/turfs/:id` | public |
| GET `/api/turfs?search=&city=&sport=&minPrice=&maxPrice=&sort=&page=&limit=` | public |
| GET `/api/turfs/:id/slots?date=YYYY-MM-DD` | public |
| POST `/api/bookings` `{ turfId, date, startHour, endHour }` | player |
| POST `/api/bookings/:id/pay` `{ phone? }` | player, own pending booking |
| POST `/api/payments/success`, `/fail`, `/cancel`, `/ipn` | SSLCommerz |
| PATCH `/api/bookings/:id/status` `{ status }` | player: cancel own pending; owner: cancel pending or paid, approve paid, complete approved after its slot |
| GET `/api/payments?page=&limit=` | admin |
| PATCH `/api/users/me` `{ name, phone }` | logged in |
| DELETE `/api/users/me` | logged in, not admin |
| POST `/api/turfs` (multipart) | owner |
| PATCH `/api/turfs/:id` (multipart) | owner, own turfs |
| DELETE `/api/turfs/:id` (409 if it has bookings) | owner, own turfs |

Errors are `{ message, errors? }`; lists are `{ items, total, page, limit }`.
