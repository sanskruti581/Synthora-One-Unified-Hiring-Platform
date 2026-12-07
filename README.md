# Synthora.AI

Synthora.AI is an AI-powered recruitment platform designed to make hiring faster, more consistent, and more insight-driven. The project focuses on automating the complete candidate evaluation journey, from candidate intake and job description analysis to interview rounds, scoring, ranking, and final hiring reports.

## Why Synthora.AI
and 
Hiring teams often spend a large amount of time on repetitive screening, interview coordination, manual evaluation, and comparison of candidates. These steps can slow down hiring drives and may lead to inconsistent decisions when different interviewers evaluate candidates differently.

Synthora.AI addresses this by providing a unified platform where AI helps organizations evaluate candidates using structured, role-specific signals. It reduces manual effort while giving recruiters and hiring managers clearer data for shortlisting the right talent.

## What the Project Does

Synthora.AI automates and supports the major stages of recruitment:

- Candidate profile and resume intake
- Job description based evaluation setup
- AI-driven aptitude, technical, coding, and HR interview rounds
- Consistent candidate scoring and ranking
- Skill, communication, confidence, and role-fit analysis
- Recruiter-ready reports with final shortlist recommendations

The goal is not only to reduce screening time, but also to improve the quality and fairness of hiring decisions by using consistent evaluation criteria across all candidates.

## Core Idea

The platform acts as a smart hiring assistant for organizations. Recruiters provide candidate information and role requirements, and Synthora.AI uses that context to conduct structured assessments. Each candidate is evaluated across relevant hiring dimensions, then ranked with clear insights that help the hiring team make faster and better decisions.

## Key Features

### AI Interviews

Synthora.AI supports automated interview rounds such as aptitude, technical, coding, and HR conversations. These interviews are designed to evaluate both knowledge and communication in a structured way.

### End-to-End Hiring Automation

The project brings multiple hiring steps into one flow. Instead of handling screening, interviews, scoring, and reporting separately, Synthora.AI connects them into a single recruitment process.

### Advanced Candidate Analytics

The platform focuses on data-backed insights such as skill match, confidence, communication quality, technical ability, and role fit. This helps recruiters compare candidates beyond basic resume keywords.

### Candidate Ranking and Shortlisting

After evaluation, candidates are scored and ranked so hiring teams can quickly identify top profiles. The final output is intended to support practical decisions, not just display raw scores.

### Secure and Reliable Workflow

Because hiring involves sensitive candidate information, the project emphasizes professional-grade data handling, reliable workflows, and controlled access patterns.

### Review-Only Assessment Integrity Flags

Assessment rounds can request camera/microphone permission after the candidate accepts the consent notice. During an active round, camera frames are analyzed locally in a throttled Web Worker using MediaPipe face and pose tasks. The browser records visibility, focus, fullscreen, and clipboard events. Flags and optional still snapshots are submitted to the backend for recruiter review; they never terminate an assessment, change a candidate's status, or make hiring decisions.

The current detectors provide heuristic observations (face visibility/count, approximate head direction, pose presence, brightness, near-black frames, and YOLOX-Nano person/cell-phone detections). They are not proof of misconduct and may produce false positives. A missing face is recorded as `FACE_NOT_VISIBLE`; **the system does not claim that a face is covered**, because the available detectors cannot reliably distinguish face covering from turning away or leaving the frame. Do not treat the absence of a flag as evidence that no behavior occurred.

The Apache-2.0 YOLOX-Nano ONNX model is self-hosted at `public/models/yolox_nano.onnx`; its source, checksum, and license are documented in [public/models/README.md](./public/models/README.md). ONNX Runtime Web and object detection execute in a dedicated Web Worker. `PROCTORING_PHONE_CONFIDENCE` and `PROCTORING_PERSON_CONFIDENCE` set the phone/person confidence thresholds. Results are debounced and are still only recruiter-review flags. The UI shows whether both local detectors are ready, whether event reporting is connected, and that video is analyzed locally rather than continuously recorded.

#### Proctoring architecture

```mermaid
flowchart LR
  Candidate[Candidate assessment page] -->|consent + camera frames| Worker[Local MediaPipe and YOLOX Web Workers]
  Worker -->|face, pose, phone, person observations| Browser[Thresholds and browser event monitors]
  Browser -->|integrity flags + high-severity stills| API[Express proctoring API]
  API --> Events[(MongoDB ProctoringEvent)]
  API --> Snapshots[(Private GridFS proctoring_snapshots)]
  Recruiter[Company drive page] -->|scoped report, snapshot, review| API
  API --> Timeline[Recruiter timeline]
```

#### Proctoring event sequence

```mermaid
sequenceDiagram
  participant C as Candidate browser
  participant W as Local worker
  participant A as Express API
  participant D as MongoDB / GridFS
  participant R as Recruiter
  C->>C: Show consent before requesting camera
  C->>W: Transfer throttled frame for local analysis
  W-->>C: Return face, pose, person, and phone observations
  C->>A: POST /api/proctoring/event (flag; high severity may include still)
  A->>D: Save review event and optional private snapshot
  A-->>C: Confirm event logged; assessment continues
  R->>A: GET assessment report and authorized snapshot
  A-->>R: Return timeline and review state
  R->>A: PATCH review notes/status
  A->>D: Save recruiter review
```

#### Proctoring API and data retention

- `GET /api/proctoring/config` — authenticated candidate detection thresholds.
- `POST /api/proctoring/event` — record an integrity flag; accepts one JPEG/PNG still (maximum 2 MB). The legacy `POST /events` alias remains available.
- `GET /api/proctoring/events/:candidate` and `GET /api/proctoring/report/:assessment` — company-scoped candidate timeline and assessment report.
- `GET /api/proctoring/snapshot/:eventId` — private snapshot access for an authorized company.
- `PATCH /api/proctoring/review` — recruiter marks a flag reviewed/dismissed and stores notes.
- Snapshot stills are stored in MongoDB GridFS bucket `proctoring_snapshots` and expire after 90 days by default. Event/review metadata expires after one year. A cleanup job removes expired snapshots every six hours; MongoDB TTL indexes remove expired events.
- Set thresholds in `backend/.env`: `PROCTORING_FACE_MISSING_MS`, `PROCTORING_LOOKING_AWAY_MS`, `PROCTORING_CANDIDATE_MISSING_MS`, `PROCTORING_BRIGHTNESS_THRESHOLD`, `PROCTORING_MULTIPLE_FACE_THRESHOLD`, `PROCTORING_PHONE_CONFIDENCE`, `PROCTORING_PERSON_CONFIDENCE`, `PROCTORING_DETECTION_INTERVAL_MS`, and `PROCTORING_SNAPSHOT_RETENTION_DAYS`.

#### Enable proctoring storage

Configure `MONGO_URI`, then run once from the `backend` directory before deploying the updated API:

```powershell
npm run migrate:proctoring
```

The migration backfills review/retention fields for existing records and creates the model indexes. Camera frames are not continuously uploaded or recorded; only still images attached to high-severity flags are sent to GridFS. The browser may download the self-hosted YOLOX model and ONNX Runtime WASM assets from the application deployment.

#### Proctoring validation checklist

- Verify consent is shown before any camera permission request in each assessment round.
- Verify accepted consent starts the preview and declining consent prevents assessment start.
- Exercise face missing/count, approximate look-away, candidate missing, low-light, near-black, YOLOX phone/person detections, tab/window/fullscreen, and clipboard events; confirm events only add recruiter-review records.
- Confirm high-severity flags attach a still snapshot, and that snapshots are private, company-scoped, and removed after expiry.
- Confirm recruiters can load assessment/candidate timelines, add notes, mark reviewed/dismissed, and cannot access another company's events.
- Confirm a flag does not submit, terminate, disqualify, or change the candidate's assessment result.
- Face covering is intentionally not inferred. A dedicated, validated face-occlusion model would be required before adding a `FACE_COVERED` flag.
- Run the YOLOX model smoke test against the local Vite server with `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173 npx playwright test tests/proctoring/yolox-model.spec.js`.

## How Synthora.AI Helps

Synthora.AI is useful for companies, recruiters, placement teams, and hiring managers who need to handle many candidates efficiently. It is especially valuable when hiring drives require consistent evaluation across large candidate pools.

It helps by:

- Reducing repetitive recruiter workload
- Saving time spent on manual screening
- Improving consistency across interviews
- Supporting faster shortlisting decisions
- Giving clearer candidate comparison data
- Making large-scale hiring more manageable
- Reducing interviewer fatigue during repeated evaluation rounds

## Typical Hiring Flow

1. Candidates are uploaded with their resumes or profile details.
2. The job description is added to define role expectations.
3. Synthora.AI prepares evaluation criteria based on the role.
4. AI interview agents conduct structured assessment rounds.
5. Each candidate receives a score based on relevant hiring signals.
6. The platform ranks candidates according to role fit.
7. Recruiters receive a final report with insights and recommendations.

## Project Vision

The vision of Synthora.AI is to create a unified hiring platform where AI does the repetitive evaluation work while humans stay focused on final judgment, team fit, and strategic hiring decisions.

By combining automation, structured interviews, analytics, and reporting, Synthora.AI aims to make recruitment faster, smarter, and more reliable for modern hiring teams.

## Browser automation

The Playwright suite covers the deployed app's public home, login, and company-registration flows in Chromium, Firefox, and WebKit. Authenticated dashboard checks are opt-in and use an existing company account; they inspect existing data and do not create or modify hiring drives.

```powershell
npm install
npx playwright install
npx playwright test
npx playwright show-report
```

By default, tests run against the production deployment. Set `PLAYWRIGHT_BASE_URL` to test another environment. To enable authenticated dashboard tests, set `E2E_EMAIL` and `E2E_PASSWORD` in the shell before running the suite. The setup logs in once and saves browser storage state under `.auth/`, which is excluded from version control.

Failed runs retain screenshots, videos, and traces under `reports/test-results/`. The HTML report is generated in `playwright-report/`.
