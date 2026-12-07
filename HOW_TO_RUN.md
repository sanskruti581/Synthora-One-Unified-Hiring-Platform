# How To Run Synthora.AI

This project has two parts:

- Frontend: React + Vite
- Backend: Node.js + Express + MongoDB

Run the backend and frontend in two separate terminals.

## 1. Open Project Folder

```powershell
cd C:\Users\DELL\Desktop\Final_year_project\synthora_code\Synthora-One-Unified-Hiring-Platform
```

## 2. Backend Setup

Create this file:

```text
backend\.env
```

Add:

```env
PORT=5000
CLIENT_URL=http://localhost:5173
MONGO_URI=mongodb://127.0.0.1:27017/synthora
JWT_SECRET=your_jwt_secret_key_here
GROQ_API_KEY=your_groq_api_key_here
EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587
SMTP_USER=your_smtp_username
SMTP_PASS=your_smtp_password
MAIL_FROM=verified-sender@your-domain.com
MAIL_FROM_NAME=Synthora Recruitment
# Optional:
MAIL_REPLY_TO=reply-address@your-domain.com
# Required only when running backend/src/scripts/seedDemoDrive.js:
DEMO_COMPANY_EMAIL=company-account-email
DEMO_STUDENT_PASSWORD=choose-a-demo-account-password
```

Email delivery is performed by the backend. Configure a real SMTP account and a sender address authorized by your provider; use an app password where the provider requires one. Port `587` uses STARTTLS and port `465` uses implicit TLS.

Alternatively, to send through Brevo, set `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, and `MAIL_FROM` to a verified Brevo sender. Do not configure email credentials in frontend environment variables. If email configuration is missing or a provider rejects a recipient, the drive is still saved but the API reports failed invitations and the company UI lists the affected addresses.

For Render, add the same selected provider variables in the backend service's Environment settings. Do not change the existing `CLIENT_URL`, `MONGO_URI`, or frontend API configuration for email delivery.

### Provider accepts an invitation, but no email arrives

An API/SMTP acceptance means the provider queued the message; it does not confirm inbox delivery. Check the provider's transactional email logs for each recipient and message ID, then review bounce, blocked, or deferred reasons. Verify that every uploaded recipient address is correct and check spam/promotions folders. For Brevo, authenticate the `MAIL_FROM` domain using the exact SPF/DKIM records shown in the Brevo account; merge its SPF include into the existing SPF record rather than publishing a second SPF record.

Then run:

```powershell
cd backend
npm start
```

Backend should start at:

```text
http://localhost:5000
```

Health check:

```text
http://localhost:5000/api/health
```

## 3. Frontend Setup

Open a new terminal and run:

```powershell
cd C:\Users\DELL\Desktop\Final_year_project\synthora_code\Synthora-One-Unified-Hiring-Platform
npm run dev
```

Frontend should start at:
``  
```text
http://localhost:5173
```

If Vite uses another port, open the URL shown in the terminal.

## 4. Test Technical Oral Demo

This demo link does not need login, email, MongoDB, or Groq:

```text
http://localhost:5173/assessment/demo/oral
```

Use it to test:

- Technical Oral UI
- Question timer
- Speech-to-text
- Text-to-speech
- Camera/proctoring UI
- Demo answer submission flow

## 5. Normal Student Flow

1. Company registers/logs in.
2. Company creates a hiring drive, selects the assessment rounds, and configures HR question categories, difficulty, and question count.
3. Company uploads the job description and candidate list; invitation results appear in the company drive.
4. Candidate opens the emailed secure invitation and completes Aptitude during its scheduled window.
5. Qualified candidates receive an email invitation for each next round. A candidate cannot open a round until its invitation email has been sent and its access window is active.
6. After Technical Oral, the company reviews the private evaluation and may invite the candidate to HR.
7. After HR, the company reviews the private evaluation and records the final decision. Only then is a final selection or status email sent.

Candidates see submission confirmations and recruitment updates only. Scores and evaluation reports are available from the company drive to authorized company users.

## 6. Important Date Format

Use this date format when creating drives:

```text
YYYY-MM-DD
```

Examples:

```text
2026-10-08 = 8 October 2026
2026-08-10 = 10 August 2026
```

If the invitation shows `Closed`, check that the exam date/time is not in the past.

## 7. Build Check

Frontend production build:

```powershell
npm run build
```

Backend start check:

```powershell
cd backend
npm start
```

## 8. Common Problems

### Backend says MongoDB error

Make sure MongoDB is running locally and `MONGO_URI` is correct:

```env
MONGO_URI=mongodb://127.0.0.1:27017/synthora
```

### Technical Oral AI evaluation fails

Make sure `GROQ_API_KEY` is present in:

```text
backend\.env
```

Do not put `GROQ_API_KEY` in frontend `.env`.

### Proctoring storage migration

After configuring `MONGO_URI` in `backend\.env`, run the one-time schema/index migration from the backend folder:

```powershell
cd backend
npm run migrate:proctoring
```

Assessment proctoring is review-only. Candidate frames are analyzed locally; the backend receives event metadata and optional high-severity still snapshots. Snapshots are kept in the MongoDB GridFS `proctoring_snapshots` bucket for 90 days by default, and review-event metadata expires after one year. Configure detection thresholds with the `PROCTORING_*` values in `backend\.env.example`. The current implementation does not include automatic phone detection or reliable face-covering classification.

### Invitation shows Closed

The exam date/time has already passed. Create a new drive with today's date and a future time.
