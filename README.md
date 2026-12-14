# Sun Dental House

A responsive React and Express clinical portal for Sun Dental House in Vizianagaram, Andhra Pradesh.

## Configure services

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to the Atlas URI, `SMTP_PASS` to the Titan email app password, `PORTAL_JWT_SECRET` to a long random secret, and `APP_BASE_URL` to the deployed site URL. `ROOT_ADMIN_EMAIL` defaults to `diwakarpathangay@gmail.com`.
3. Keep Atlas network access limited to trusted IPs. URL-encode reserved characters in database credentials. Never commit `.env`; it is git-ignored.

`npm run dev` starts Vite on port 5173 and the API on port 3000. Check MongoDB connectivity at `http://localhost:3000/api/health`. Appointment requests require a one-use arithmetic challenge and an empty honeypot field; the API also rate-limits requests by IP, rejects obvious fake mobile numbers, caps active requests per phone/email, and prevents duplicate phone/treatment/date bookings. The API assigns daily sequential E-Tokens and emails the clinic. Patient records are not publicly listed.

The Doctor Portal at `/doctor-portal` uses email/password plus a one-time email verification code. The first-run Root Admin is seeded from `ROOT_ADMIN_EMAIL` (default `diwakarpathangay@gmail.com`) with initial password/PIN `123456`, which must be changed after first sign-in. Passwords and OTPs are bcrypt-hashed in MongoDB; JWTs are kept in `sessionStorage` for the current browser tab. Root Admin has full portal access and manages reception accounts; `STAFF_VIEWER` users can only see the sanitized read-only queue for today, which refreshes every 30 seconds. In local development without `SMTP_PASS`, the OTP is printed to the API console. Doctor profile, clinic branches, care journeys, blogs, case categories, treatments, and treatment categories are managed in MongoDB; published care journeys require an explicit patient-consent flag. News can be published as articles, lazy-loaded YouTube videos, or uploaded MP4/WebM clips (up to 15 MB, stored under `server/uploads/videos`). On first database initialization, the existing 61-treatment catalog and default categories are seeded only when their collections are empty. Appointment confirmation, rescheduling, completion, and optional cancellation/no-show updates email patients who provided an email address; the end-of-day action completes tokens confirmed that day and sends any outstanding completion emails for those visits. Image uploads are converted to PNG, JPEG, or WebP data URLs (maximum 2 MB per image) and stored in MongoDB; secure HTTPS image URLs are also supported.

The patient form collects contact details and optional symptom notes, so deploy behind HTTPS and protect portal credentials and environment secrets. SMTP is configured for port 465 with TLS; configure matching credentials for the clinic's mail provider.

## Run and validate

```sh
npm install
cp .env.example .env
# Fill in the private values in .env
npm run dev
```

Create a production build with `npm run build`, then run `npm start` to serve the built site and API. Run backend validation tests with `npm test`.

The app uses React, Vite, TypeScript, Tailwind CSS, Lucide icons, Framer Motion, Express, Mongoose, and Nodemailer. User-provided clinic details and treatment names are presented as supplied.
