# Sanjeevani Hospital – Hospital Management Web App

Stack: Node.js + Express, MongoDB (Mongoose), JWT auth, bcrypt, Nodemailer. Frontend is plain HTML/CSS/JS served by Express (no build step).

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and paste your `MONGO_URI` (and SMTP details for real emails).
3. `npm start` → open http://localhost:5000

On first start the app creates the admin and 12 doctors across 12 specializations.

## Logins
- Admin: `admin@sanjeevanihospital.com` / `Admin@123` (change in `.env`)
- Doctors: `<firstname>.<lastname>@sanjeevanihospital.com` / `Doctor@123` (e.g. `anil.sharma@sanjeevanihospital.com`)
- Patients: register on the site (Patient ID generated automatically)

## Emails (Nodemailer)
Registration (patient + admin), appointment booked (patient + admin + doctor), approved/rejected/completed, cancelled, rescheduled, 24-hour reminder (hourly check), new report notice. Reports are never emailed, only a portal link. Without SMTP settings, emails print in the console. For Gmail use an App Password.

## Security notes
Passwords hashed, role-based access on every API route, JWT expiry 7 days. Set a strong `JWT_SECRET` and use HTTPS in production.

## Added later
- Admin: send emails to patients/doctors, re-send registration confirmation, send medical reports (text + optional PDF/image up to 3 MB) straight to a patient's dashboard.
- Doctor: accept/reject, message a patient by email, add report text.
- AI healthcare chatbot (rule-based, no API key needed), emergency + ambulance numbers (set in `.env`).

## Token & queue system
When an appointment is approved it gets the next token number for that doctor and date (#1, #2, #3…). Patients see their token, patients ahead and the token being served. Doctors see today's queue and press 'Call next patient' (marks the previous one complete, emails the next). The Doctors page shows a live 'now serving / waiting' line per doctor. Rescheduling resets the token.

## Website updates
One patient account per 10-digit mobile number. Richer home page (stats, how it works, doctors, FAQ, contact) and a footer. Patient dashboard has tabs: Overview, My token, Appointments, Reports, Profile, Emergency. Set HOSPITAL_PHONE / HOSPITAL_EMAIL / HOSPITAL_ADDRESS in .env.

## More features
Forgot/reset password by email link (1 hour), patient feedback shown on the home page (admin can delete), doctor photos (admin uploads, auto-resized), consultation fee per doctor (sample fees are placeholders: edit with 'Set fee'), admin analytics.

## Privacy & consent
Registration and booking need a consent checkbox (time and policy version are stored). Privacy Policy page at #/privacy and a footer link. Patients can delete their account and data from Dashboard > Profile. IMPORTANT: the policy text is a template. The hospital's legal advisor must review it, and set GRIEVANCE_OFFICER in .env, before real patients use the site. If you change the text, change POLICY in server.js.
# hospital-management-system
# hospital-management-system
