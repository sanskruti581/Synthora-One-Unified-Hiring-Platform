import { Router } from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import HiringDrive from "../models/HiringDrive.js";
import Company from "../models/Company.js";
import Student from "../models/Student.js";
import Invitation from "../models/Invitation.js";
import { requireCompany } from "../middleware/auth.js";
import { parseStudentFileDetailed } from "../utils/parseStudentFile.js";
import { createInvitationToken, createStudentPassword, getExamStartDate, getExamEndDate, normalizeTimeString } from "../utils/tokens.js";
import { sendStudentInvitationEmail } from "../utils/mailer.js";
import {
  getTechnicalAssessmentState,
  getHRAssessmentState,
  promoteStudentToCodingAssessment,
  promoteStudentToTechnicalAssessment,
  promoteStudentToHRAssessment,
  TECHNICAL_ACCESS_WINDOW_MS,
} from "../utils/technicalAssessment.js";
import TechnicalOralInterview from "../models/TechnicalOralInterview.js";
import HRInterview from "../models/HRInterview.js";
import CodingQuestion from "../models/CodingQuestion.js";
import SimulationRecord from "../models/SimulationRecord.js";
import ProctoringEvent from "../models/ProctoringEvent.js";
import { extractDocumentText } from "../utils/documentParser.js";
import { getDriveRounds, normalizeRoundName, canAccessRound, calculateOverallScore, determineFinalResult } from "../utils/roundUtils.js";
import { normalizeHRInterviewConfig, validateHRInterviewConfig } from "../utils/hrInterviewConfig.js";
import { sendCandidateStatusEmail } from "../utils/mailer.js";
import {
  normalizeAllowedLanguages,
  normalizeCodingQuestionInput,
  validateCodingConfiguration,
} from "../utils/codingHelpers.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file limit to prevent server OOM and MongoDB 16MB document overflow
  fileFilter: (_req, file, cb) => {
    if (file.originalname.match(/\.(pdf|docx|doc|csv|xlsx|xls|txt)$/i)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type. Please upload a PDF, DOCX, CSV, or Excel spreadsheet."));
    }
  },
});

function addOneDayToDateString(date) {
  const [year, month, day] = date.split("-").map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  return nextDate.toISOString().slice(0, 10);
}

function getExplicitWindowEndDate(examDate, examTime, examEndTime, timeZone) {
  const normalizedStartTime = normalizeTimeString(examTime);
  const normalizedEndTime = normalizeTimeString(examEndTime);
  const endDate = normalizedEndTime <= normalizedStartTime ? addOneDayToDateString(examDate) : examDate;
  return getExamStartDate(endDate, normalizedEndTime, timeZone);
}

export function validateAssessmentWindow({ examDate, examTime, examEndTime, durationMinutes, timeZone, requireEndTime = true }) {
  if (!examDate || !examTime || (requireEndTime && !examEndTime)) {
    return requireEndTime
      ? "Assessment date, starting window time, and ending window time are required."
      : "Assessment date and starting window time are required.";
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
    return "Assessment date must use YYYY-MM-DD format.";
  }

  const start = getExamStartDate(examDate, examTime, timeZone);
  const duration = Number(durationMinutes);

  if (Number.isNaN(start.getTime())) {
    return "Assessment date, start time, or time zone is invalid.";
  }

  if (!Number.isFinite(duration) || duration < 1) {
    return "Assessment duration must be at least 1 minute.";
  }

  const end = examEndTime
    ? getExplicitWindowEndDate(examDate, examTime, examEndTime, timeZone)
    : getExamEndDate({ examDate, examTime, timeZone, durationMinutes: duration });
  if (Number.isNaN(end.getTime())) {
    return "Assessment end time or time zone is invalid.";
  }

  if (end.getTime() <= start.getTime()) {
    return "Ending window time must be after the starting window time.";
  }

  if (end.getTime() - start.getTime() < duration * 60 * 1000) {
    return "Assessment duration must fit within the configured start and end window.";
  }

  return null;
}

export function parseAptitudeCutoff(value) {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
    return null;
  }

  const cutoff = Number(value);
  return Number.isFinite(cutoff) && cutoff >= 0 && cutoff <= 100 ? cutoff : null;
}

function toPublicDrive(drive) {
  const data = drive.toObject();

  if (data.jobDescriptionFile?.data) {
    delete data.jobDescriptionFile.data;
  }

  if (data.studentFile?.data) {
    delete data.studentFile.data;
  }

  return data;
}

function buildStats(students, drive) {
  const scores = students.map((student) => student.overallScore ?? student.aptitudeScore ?? student.score).filter((score) => typeof score === "number");
  const aptitudeScores = students.map((student) => student.aptitudeScore ?? student.score).filter((score) => typeof score === "number");
  const codingScores = students.map((student) => student.codingScore).filter((score) => typeof score === "number");

  const loggedInStudents = students.filter((student) => student.assessmentStatus === "Logged In").length;
  const startedStudents = students.filter((student) => student.assessmentStatus === "Started").length;
  const totalLoggedIn = students.filter((student) => student.lastLogin || ["Logged In", "Started", "Completed"].includes(student.assessmentStatus)).length;
  const roundStatistics = getDriveRounds(drive || {}).reduce((summary, roundName) => {
    const cutoff = roundName === "Aptitude" ? Number(drive?.aptitudeCutoff || 0) :
      roundName === "Coding" ? Number(drive?.codingCutoff || 0) :
      roundName === "Technical Oral" ? Number(drive?.technicalOralCutoff ?? 60) : Number(drive?.hrCutoff ?? 60);
    const outcomes = students.map((student) => {
      const record = (student.roundResults || []).find((item) => normalizeRoundName(item.roundName) === roundName);
      const score = record?.score ?? (roundName === "Aptitude" ? student.aptitudeScore ?? student.score : roundName === "Coding" ? student.codingScore : roundName === "Technical Oral" ? student.technicalOralScore : student.hrScore);
      if ((record?.status !== "Completed" && score == null) || score == null) return "Pending";
      const maxScore = Number(record?.maxScore || (roundName === "Coding" ? drive?.codingConfig?.maxMarks || 10 : 100));
      const meetsCutoff = roundName === "Aptitude" ? (Number(score) / maxScore) * 100 >= cutoff : Number(score) >= cutoff;
      return meetsCutoff ? "Passed" : "Failed";
    });
    const passed = outcomes.filter((outcome) => outcome === "Passed").length;
    const failed = outcomes.filter((outcome) => outcome === "Failed").length;
    const evaluated = passed + failed;
    summary[roundName] = {
      passed,
      failed,
      pending: outcomes.length - evaluated,
      passPercentage: evaluated ? Math.round((passed / evaluated) * 100) : 0,
      failurePercentage: evaluated ? Math.round((failed / evaluated) * 100) : 0,
    };
    return summary;
  }, {});

  return {
    studentsInvited: students.length,
    studentsLoggedIn: totalLoggedIn,
    studentsWaiting: loggedInStudents,
    studentsStarted: startedStudents,
    studentsCompleted: students.filter((student) => student.assessmentStatus === "Completed").length,
    averageScore: scores.length ? Math.round(scores.reduce((total, score) => total + score, 0) / scores.length) : 0,
    highestScore: scores.length ? Math.max(...scores) : 0,
    lowestScore: scores.length ? Math.min(...scores) : 0,
    averageAptitudeScore: aptitudeScores.length ? Math.round(aptitudeScores.reduce((total, score) => total + score, 0) / aptitudeScores.length) : 0,
    averageCodingScore: codingScores.length ? Math.round(codingScores.reduce((total, score) => total + score, 0) / codingScores.length) : 0,
    qualifiedStudents: students.filter((student) => student.result === "Qualified").length,
    rejectedStudents: students.filter((student) => student.result === "Rejected").length,
    roundStatistics,
  };
}

function getRoundScore(student, roundName) {
  const result = (student.roundResults || []).find((round) => normalizeRoundName(round.roundName) === roundName);
  if (result?.score !== null && result?.score !== undefined) {
    const maxScore = Number(result.maxScore || 100);
    return maxScore > 0 ? (Number(result.score) / maxScore) * 100 : Number(result.score);
  }
  if (roundName === "Aptitude") {
    return typeof (student.aptitudeScore ?? student.score) === "number"
      ? Number(student.aptitudeScore ?? student.score)
      : null;
  }
  if (roundName === "Coding") return typeof student.codingScore === "number" ? Number(student.codingScore) : null;
  if (roundName === "Technical Oral") return typeof student.technicalOralScore === "number" ? Number(student.technicalOralScore) : null;
  if (roundName === "HR") return typeof student.hrScore === "number" ? Number(student.hrScore) : null;
  return null;
}

function isCandidateEligibleForFinalSelection(drive, student) {
  const rounds = getDriveRounds(drive);
  if (student.disqualifiedRounds?.length || student.result === "Rejected") return false;

  for (const roundName of rounds) {
    const score = getRoundScore(student, roundName);
    const result = (student.roundResults || []).find((round) => normalizeRoundName(round.roundName) === roundName);
    const isCompleted = result?.status === "Completed" || (
      roundName === "Aptitude" ? student.assessmentStatus === "Completed" :
      roundName === "Coding" ? student.codingStatus === "Completed" :
      roundName === "Technical Oral" ? student.technicalOralStatus === "Completed" :
      roundName === "HR" ? student.hrStatus === "Completed" : false
    );
    if (!isCompleted || score === null) return false;
    if (roundName === "Aptitude" && score < Number(drive.aptitudeCutoff || 0)) return false;
    if (roundName === "Coding" && Number(drive.codingCutoff || 0) > 0 &&
        Number(student.codingScore) < Number(drive.codingCutoff)) return false;
    if (roundName === "Technical Oral") {
      const oralMax = Number(drive.roundDefinitions?.find((round) => round.name === "Technical Oral")?.maxMarks || 100);
      const oralCutoffPercent = (Number(drive.technicalOralCutoff ?? 60) / oralMax) * 100;
      if (score < oralCutoffPercent) return false;
    }
    if (roundName === "HR" && score < Number(drive.hrCutoff ?? 60)) return false;
  }
  return true;
}

function getRecruitmentStage(drive, student, invitation) {
  if (student.finalSelectionStatus === "Selected") return "Selected";
  if (student.finalSelectionStatus === "Not Selected" || student.result === "Rejected") return "Not Selected";

  const rounds = getDriveRounds(drive);
  const completed = (roundName) => (student.roundResults || []).some(
    (round) => normalizeRoundName(round.roundName) === roundName && round.status === "Completed",
  );
  if (!completed("Aptitude")) {
    return student.assessmentStatus === "Started" ? "Aptitude Pending" : "Invited";
  }
  if (rounds.includes("Coding") && !completed("Coding")) return "Coding Not Submitted";
  if (rounds.includes("Technical Oral") && !completed("Technical Oral")) return "Technical Interview Not Submitted";
  if (completed("Technical Oral") && rounds.includes("HR") && !completed("HR")) {
    return student.hrEmailSent ? "HR Round Pending" : "Technical Qualified";
  }
  if (rounds.includes("HR") && !completed("HR")) {
    return student.hrEmailSent ? "HR Round Pending" : "Technical Qualified";
  }
  if (completed("HR")) return "HR Qualified";
  if (completed("Technical Oral")) return "Technical Qualified";
  if (rounds.includes("Coding") && completed("Coding")) return "Technical Qualified";
  if (invitation?.emailSent && completed("Aptitude")) return "Aptitude Qualified";
  return "Aptitude Pending";
}

function csvEscape(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function buildResultRows(students, companyName = "", drive = {}) {
  return [
    ["Company", companyName],
    ["Drive", drive.driveName || ""],
    ["Drive Date", drive.examDate || ""],
    ["Student Name", "Email", "Invitation Status", "Email Sent", "Assessment Status", "Current Round", "Started Time", "Completed Time", "Aptitude Score", "Aptitude Status", "Aptitude Verification", "Coding Score", "Coding Status", "Coding Verification", "Technical Interview Score", "Technical Interview Status", "Technical Interview Verification", "HR Score", "HR Status", "Overall Score", "Final Selection Status", "Result"],
    ...students.map((student) => {
      const round = (name) => (student.roundResults || []).find((item) => normalizeRoundName(item.roundName) === name);
      const aptitude = round("Aptitude");
      const coding = round("Coding");
      const oral = round("Technical Oral");
      const evaluation = (record) => record?.evaluationStatus || (record?.status === "Completed" ? "Completed" : "Pending");
      return [
      student.name,
      student.email,
      student.invitationStatus,
      student.emailSent ? "Yes" : "No",
      student.assessmentStatus,
      student.currentRound || "Aptitude",
      student.startedAt ? new Date(student.startedAt).toISOString() : "",
      student.completedAt ? new Date(student.completedAt).toISOString() : "",
      student.aptitudeScore ?? student.score ?? "",
      aptitude?.status || student.assessmentStatus || "Pending",
      evaluation(aptitude),
      student.codingScore ?? "",
      student.codingStatus || "Pending",
      evaluation(coding),
      student.technicalOralScore ?? "",
      student.technicalOralStatus || "Pending",
      evaluation(oral),
      student.hrScore ?? "",
      student.hrStatus ?? "Not Selected",
      student.overallScore ?? student.score ?? "",
      student.finalSelectionStatus || "Pending",
      student.result,
      ];
    }),
  ];
}

function xmlEscape(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
}

function sendExcelXml(res, filename, rows) {
  const rowXml = rows.map((row) => `<Row>${row.map((value) => `<Cell><Data ss:Type="String">${xmlEscape(value)}</Data></Cell>`).join("")}</Row>`).join("");
  const workbook = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Results"><Table>${rowXml}</Table></Worksheet></Workbook>`;
  res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  return res.send(workbook);
}

function sendCsv(res, filename, rows) {
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(rows.map((row) => row.map(csvEscape).join(",")).join("\n"));
}

function pdfTextEscape(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildSimplePdf(lines) {
  const wrappedLines = lines.flatMap((line) => {
    let remaining = String(line ?? "");
    const wrapped = [];
    while (remaining.length > 88) {
      let splitAt = remaining.lastIndexOf(" ", 88);
      if (splitAt < 1) splitAt = 88;
      wrapped.push(remaining.slice(0, splitAt));
      remaining = remaining.slice(splitAt).trimStart();
    }
    wrapped.push(remaining);
    return wrapped;
  });
  const pageLines = [];
  for (let index = 0; index < wrappedLines.length; index += 28) pageLines.push(wrappedLines.slice(index, index + 28));
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const pageIds = pageLines.map((_, index) => 4 + index * 2);
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  pageLines.forEach((page, index) => {
    const pageId = 4 + index * 2;
    const contentId = pageId + 1;
    const content = ["BT", "/F1 12 Tf", "50 780 Td", ...page.flatMap((line, lineIndex) => [lineIndex === 0 ? "" : "0 -26 Td", `(${pdfTextEscape(line)}) Tj`]).filter(Boolean), "ET"].join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`);
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf);
}

router.post(
  "/",
  requireCompany,
  upload.fields([
    { name: "jobDescription", maxCount: 1 },
    { name: "studentFile", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const company = await Company.findById(req.companyId);
      const jobDescription = req.files?.jobDescription?.[0];
      const studentFile = req.files?.studentFile?.[0];

      if (!company) {
        return res.status(404).json({ message: "Company account not found" });
      }

      if (!req.body.driveName || !req.body.jobRole || !req.body.examDate || !req.body.examTime || !req.body.examEndTime || !req.body.durationMinutes ||
          req.body.aptitudeCutoff === undefined || req.body.aptitudeCutoff === null || String(req.body.aptitudeCutoff).trim() === "") {
        return res.status(400).json({ message: "All hiring drive fields are required" });
      }

      const aptitudeCutoff = parseAptitudeCutoff(req.body.aptitudeCutoff);
      if (aptitudeCutoff === null) {
        return res.status(400).json({ message: "Aptitude cutoff must be a number between 0 and 100." });
      }

      const scheduleError = validateAssessmentWindow({
        examDate: req.body.examDate,
        examTime: req.body.examTime,
        examEndTime: req.body.examEndTime,
        durationMinutes: req.body.durationMinutes,
        timeZone: req.body.timeZone || "Asia/Kolkata",
      });
      if (scheduleError) {
        return res.status(400).json({ message: scheduleError });
      }

      if (!jobDescription) {
        return res.status(400).json({ message: "Job description PDF/DOCX file is required" });
      }

      if (!studentFile) {
        return res.status(400).json({ message: "Student Excel/CSV file is required" });
      }

      let students;
      let invalidEmails;
      try {
        ({ students, invalidEmails } = await parseStudentFileDetailed(studentFile.buffer, studentFile.originalname));
      } catch (error) {
        return res.status(400).json({ message: error.message || "Unable to parse student file" });
      }

      if (students.length === 0) {
        return res.status(400).json({
          message: invalidEmails.length
            ? "Student file has no valid email addresses. Correct the invalid entries and upload it again."
            : "Student file must include at least one valid student email.",
          emailReport: {
            total: invalidEmails.length,
            sent: 0,
            failed: invalidEmails.length,
            invitations: invalidEmails.map((candidate) => ({ ...candidate, status: "failed" })),
          },
        });
      }

      let parsedRounds = [];
      try {
        parsedRounds = JSON.parse(req.body.rounds || "[]");
      } catch {
        return res.status(400).json({ message: "Interview rounds format is invalid" });
      }
      const normalizedRounds = getDriveRounds({ rounds: parsedRounds });

      let parsedHRInterviewConfig = {};
      if (req.body.hrInterviewConfig) {
        try {
          parsedHRInterviewConfig = JSON.parse(req.body.hrInterviewConfig);
        } catch {
          return res.status(400).json({ message: "HR interview configuration format is invalid" });
        }
        const hrConfigError = validateHRInterviewConfig(parsedHRInterviewConfig);
        if (hrConfigError) {
          return res.status(400).json({ message: hrConfigError });
        }
      }
      const hrInterviewConfig = normalizeHRInterviewConfig(parsedHRInterviewConfig);

      let parsedRequiredSkills = [];
      if (req.body.requiredSkills) {
        try {
          const maybeArray = JSON.parse(req.body.requiredSkills);
          parsedRequiredSkills = Array.isArray(maybeArray) ? maybeArray : String(req.body.requiredSkills).split(",");
        } catch {
          parsedRequiredSkills = String(req.body.requiredSkills).split(",");
        }
        parsedRequiredSkills = parsedRequiredSkills.map((s) => String(s || "").trim()).filter(Boolean);
      }

      let parsedCodingConfig = {};
      if (req.body.codingConfig) {
        try {
          parsedCodingConfig = JSON.parse(req.body.codingConfig);
        } catch {
          return res.status(400).json({ message: "Coding configuration format is invalid" });
        }
      }

      let parsedCodingQuestionsRaw = [];
      if (req.body.codingQuestions) {
        try {
          parsedCodingQuestionsRaw = JSON.parse(req.body.codingQuestions);
        } catch {
          return res.status(400).json({ message: "Coding questions format is invalid" });
        }
      }

      const codingEnabled = normalizedRounds.includes("Coding") || Boolean(parsedCodingConfig?.enabled);
      const driveAllowedLanguages = normalizeAllowedLanguages(parsedCodingConfig?.allowedLanguages);
      const codingTimeLimitMinutes = Number(parsedCodingConfig?.timeLimitMinutes ?? req.body.codingDurationMinutes ?? 45);
      const codingCutoff = Number(parsedCodingConfig?.codingCutoff ?? req.body.codingCutoff ?? 0);

      let normalizedCodingQuestions = [];
      if (codingEnabled) {
        normalizedCodingQuestions = (Array.isArray(parsedCodingQuestionsRaw) ? parsedCodingQuestionsRaw : []).map((q, idx) =>
          normalizeCodingQuestionInput(q, idx, driveAllowedLanguages)
        );
        const codingErr = validateCodingConfiguration({
          codingQuestions: normalizedCodingQuestions,
          codingConfig: {
            ...parsedCodingConfig,
            timeLimitMinutes: codingTimeLimitMinutes,
          },
        });
        if (codingErr) {
          return res.status(400).json({ message: codingErr });
        }
      }

      const totalCodingMarks = normalizedCodingQuestions.reduce((sum, q) => sum + Number(q.marks || 10), 0);
      const jobDescriptionText = await extractDocumentText(
        jobDescription.buffer,
        jobDescription.originalname,
        jobDescription.mimeType
      );

      const drive = await HiringDrive.create({
        company: req.companyId,
        driveName: req.body.driveName,
        jobRole: req.body.jobRole,
        jobDescriptionFile: { originalName: jobDescription.originalname, mimeType: jobDescription.mimetype, size: jobDescription.size, data: jobDescription.buffer },
        jobDescriptionText,
        requiredSkills: parsedRequiredSkills,
        studentFile: { originalName: studentFile.originalname, mimeType: studentFile.mimetype, size: studentFile.size, data: studentFile.buffer },
        examDate: req.body.examDate,
        examTime: req.body.examTime,
        timeZone: req.body.timeZone || "Asia/Kolkata",
        examEndTime: String(req.body.examEndTime).trim(),
        durationMinutes: Number(req.body.durationMinutes),
        rounds: normalizedRounds,
        aptitudeCutoff,
        codingCutoff,
        codingDurationMinutes: codingTimeLimitMinutes,
        codingConfig: {
          enabled: codingEnabled,
          allowedLanguages: driveAllowedLanguages.length > 0 ? driveAllowedLanguages : ["javascript", "python", "java", "c", "cpp"],
          timeLimitMinutes: codingTimeLimitMinutes,
          maxMarks: totalCodingMarks || Number(parsedCodingConfig?.maxMarks || 10),
        },
        technicalOralCutoff: Number(req.body.technicalOralCutoff ?? 60),
        hrCutoff: Number(req.body.hrCutoff ?? 60),
        hrInterviewConfig,
        lastRegistrationDate: req.body.lastRegistrationDate || undefined,
      });

      let savedCodingQuestions = [];
      if (codingEnabled && normalizedCodingQuestions.length > 0) {
        savedCodingQuestions = await CodingQuestion.insertMany(
          normalizedCodingQuestions.map((q) => ({
            ...q,
            drive: drive._id,
            company: req.companyId,
            roundTimeLimitMinutes: codingTimeLimitMinutes,
          }))
        );
      }

      const examStart = getExamStartDate(drive.examDate, drive.examTime, drive.timeZone);
      const examEnd = getExamEndDate(drive);
      const activationOpenAt = new Date(examStart.getTime() - 15 * 60 * 1000);
      const expiresAt = examEnd;
      const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");

      const invitations = invalidEmails.map((candidate) => ({
        ...candidate,
        status: "failed",
      }));

      for (const studentData of students) {
        const plainPassword = createStudentPassword();
        const passwordHash = await bcrypt.hash(plainPassword, 12);

        const student = await Student.findOneAndUpdate(
          { email: studentData.email, drive: drive._id },
          {
            ...studentData,
            company: req.companyId,
            drive: drive._id,
            passwordHash,
            plainPasswordForInitialEmail: plainPassword,
            isActive: false,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        );

        const token = createInvitationToken();
        const invitation = await Invitation.create({
          student: student._id,
          company: req.companyId,
          drive: drive._id,
          studentName: student.name,
          studentEmail: student.email,
          token,
          currentRound: "Aptitude",
          activationOpenAt,
          expiresAt,
        });

        const activationLink = `${clientUrl}/invite/${token}`;

        try {
          const mailResult = await sendStudentInvitationEmail({
            to: student.email,
            studentName: student.name,
            companyName: company.companyName,
            driveName: drive.driveName,
            jobRole: drive.jobRole,
            examDate: drive.examDate,
            examTime: drive.examTime,
            timeZone: drive.timeZone,
            examEndTime: drive.examEndTime,
            durationMinutes: drive.durationMinutes,
            activationLink,
          });

          invitation.emailStatus = mailResult.status;
          invitation.emailSent = mailResult.status === "sent";
          invitation.sentAt = mailResult.status === "sent" ? new Date() : undefined;
          invitation.sentTime = invitation.sentAt;
          invitation.deliveryStatus = mailResult.status === "sent" ? "Accepted by email provider" : "Failed";
        } catch (error) {
          invitation.emailStatus = "failed";
          invitation.emailSent = false;
          invitation.deliveryStatus = "Failed";
          invitation.emailError = error.message;
          console.warn(`[drive invitations] Delivery failed for ${student.email}: ${error.message}`);
        }

        await invitation.save();
        invitations.push({
          email: student.email,
          name: student.name,
          status: invitation.emailStatus,
          error: invitation.emailError,
        });
      }

      const sentCount = invitations.filter((invitation) => invitation.status === "sent").length;
      const failedCount = invitations.length - sentCount;
      const emailReport = {
        total: invitations.length,
        sent: sentCount,
        failed: failedCount,
        invitations,
      };

      return res.status(failedCount > 0 ? 502 : 201).json({
        message: failedCount > 0
          ? "Hiring drive was saved, but one or more invitation emails failed."
          : "Hiring drive created and all invitation emails were accepted by the email provider.",
        drive: toPublicDrive(drive),
        codingQuestions: savedCodingQuestions,
        studentsInvited: students.length,
        emailReport,
      });
    } catch (error) {
      console.error("Hiring drive creation failed:", error);
      return res.status(500).json({ message: error.message || "Hiring drive creation failed. Please try again." });
    }
  },
);

router.get("/", requireCompany, async (req, res) => {
  const drives = await HiringDrive.find({ company: req.companyId }).sort({ createdAt: -1 });
  const drivesWithCounts = await Promise.all(
    drives.map(async (drive) => {
      const students = await Student.find({ drive: drive._id });

      return {
        ...toPublicDrive(drive),
        ...buildStats(students, drive),
      };
    }),
  );

  res.json(drivesWithCounts);
});

router.get("/:driveId", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });

  if (!drive) {
    return res.status(404).json({ message: "Hiring drive not found" });
  }

  const invitations = await Invitation.find({ drive: drive._id }).sort({ createdAt: 1 });
  const students = await Student.find({ drive: drive._id }).sort({ createdAt: 1 });
  const codingQuestions = await CodingQuestion.find({ drive: drive._id }).sort({ createdAt: 1 }).lean();

  const invitationByStudentId = new Map(invitations.map((invitation) => [String(invitation.student), invitation]));
  const studentRows = students.map((student) => {
    const invitation = invitationByStudentId.get(String(student._id));
    const technicalAssessmentStatus = getTechnicalAssessmentState(student, invitation);
    const hrAssessmentStatus = getHRAssessmentState(student, invitation);

    const aptitudeScore = student.aptitudeScore ?? student.score;
    const aptitudeRound = (student.roundResults || []).find(r => r.roundName === "Aptitude");
    const aptitudeMaxScore = aptitudeRound?.maxScore ?? 100;
    const aptitudeStartedAt = student.startedAt || aptitudeRound?.startedAt;
    const aptitudeCompletedAt = student.completedAt || aptitudeRound?.completedAt;

    // Time spent calculation (in minutes)
    let timeSpentMinutes = null;
    if (aptitudeStartedAt && aptitudeCompletedAt) {
      timeSpentMinutes = Math.round((new Date(aptitudeCompletedAt).getTime() - new Date(aptitudeStartedAt).getTime()) / 60000);
    }

    // Percentage score
    const aptitudePercentage = (typeof aptitudeScore === "number" && aptitudeMaxScore > 0)
      ? Math.round((aptitudeScore / aptitudeMaxScore) * 100)
      : null;
    const aptitudeCutoff = Number(drive.aptitudeCutoff ?? 0);
    const aptitudeRoundStatus = typeof aptitudePercentage !== "number"
      ? student.assessmentStatus === "Started" ? "In Progress" : "Pending"
      : aptitudePercentage >= aptitudeCutoff ? "Qualified" : "Not Selected";
    const codingRoundStatus = student.codingStatus === "Completed"
      ? (typeof student.codingScore === "number" && student.codingScore >= Number(drive.codingCutoff || 0) ? "Qualified" : "Not Selected")
      : typeof student.codingScore !== "number" && !["Active", "In Progress", "Expired"].includes(student.codingStatus)
        ? "Pending"
        : student.codingStatus || "Pending";
    const technicalOralRoundStatus = student.technicalOralStatus === "Completed"
      ? (typeof student.technicalOralScore === "number" && student.technicalOralScore >= Number(drive.technicalOralCutoff ?? 60) ? "Qualified" : "Not Selected")
      : typeof student.technicalOralScore !== "number" && !["In Progress", "Expired"].includes(student.technicalOralStatus) && technicalAssessmentStatus === "Not Selected"
        ? "Pending"
        : student.technicalOralStatus || "Pending";
    const hrRoundStatus = student.hrStatus === "Completed"
      ? (typeof student.hrScore === "number" && student.hrScore >= Number(drive.hrCutoff ?? 60) ? "Qualified" : "Not Selected")
      : student.hrScore == null && hrAssessmentStatus === "Not Selected" ? "Pending" : hrAssessmentStatus;

    // Submission status
    let submissionStatus = "Not Started";
    const aptitudeAnswerCount = student.answers instanceof Map ? student.answers.size : Object.keys(student.answers || {}).length;
    const codingAnswerCount = Array.isArray(student.codingAnswers) ? student.codingAnswers.length : 0;
    if (student.assessmentStatus === "Completed") {
      submissionStatus = aptitudeAnswerCount > 0 || codingAnswerCount > 0 ? "Submitted" : (aptitudeScore != null || student.codingScore != null || student.technicalOralScore != null) ? "Score Recorded" : "Completed";
    } else if (student.assessmentStatus === "Started") {
      submissionStatus = "In Progress";
    } else if (student.assessmentStatus === "Logged In") {
      submissionStatus = "Not Started";
    }

    return {
      _id: student._id,
      studentName: student.name,
      email: student.email,
      invitationStatus: invitation?.invitationStatus ?? "Pending",
      emailSent: invitation?.emailSent ?? false,
      emailSentStatus: invitation?.emailStatus ?? "smtp_not_configured",
      emailError: invitation?.emailError,
      deliveryStatus: invitation?.deliveryStatus ?? "Not Sent",
      sentTime: invitation?.sentTime,
      assessmentStatus: student.assessmentStatus,
      submissionStatus,
      startedAt: student.startedAt,
      completedAt: student.completedAt,
      timeSpentMinutes,
      currentRound: student.currentRound,
      recruitmentStage: getRecruitmentStage(drive, student, invitation),
      aptitudeRoundStatus,
      codingRoundStatus,
      technicalOralRoundStatus,
      hrRoundStatus,
      finalSelectionStatus: student.finalSelectionStatus || "Pending",
      finalSelectionEmailStatus: student.finalSelectionEmailStatus,
      notSelectedEmailStatus: student.notSelectedEmailStatus,
      // Aptitude round results
      aptitudeScore,
      aptitudeMaxScore,
      aptitudePercentage,
      aptitudeCutoff,
      aptitudePassed: typeof aptitudePercentage === "number" ? aptitudePercentage >= aptitudeCutoff : null,
      aptitudeStartedAt,
      aptitudeCompletedAt,
      // Coding round results
      codingScore: student.codingScore,
      codingCutoff: drive.codingCutoff ?? 0,
      codingPassed: typeof student.codingScore === "number" ? student.codingScore >= Number(drive.codingCutoff ?? 0) : null,
      codingEmailSent: invitation?.codingEmailSent ?? student.codingEmailSent ?? false,
      codingEmailStatus: invitation?.codingEmailStatus ?? student.codingEmailStatus ?? "smtp_not_configured",
      codingEmailAttemptedAt: invitation?.codingEmailAttemptedAt ?? student.codingEmailAttemptedAt,
      codingEmailError: invitation?.codingEmailError ?? student.codingEmailError,
      hrEmailSent: invitation?.hrEmailSent ?? student.hrEmailSent ?? false,
      hrEmailStatus: invitation?.hrEmailStatus ?? student.hrEmailStatus ?? "smtp_not_configured",
      // Technical oral results
      overallScore: student.overallScore ?? student.score,
      roundResults: student.roundResults,
      technicalOralScore: student.technicalOralScore,
      technicalOralStatus: student.technicalOralStatus || "Not Started",
      technicalOralCutoff: drive.technicalOralCutoff ?? 60,
      technicalOralPassed: typeof student.technicalOralScore === "number" ? student.technicalOralScore >= Number(drive.technicalOralCutoff ?? 60) : null,
      technicalAssessmentStatus,
      technicalAssessmentInvitedAt: invitation?.technicalAssessmentInvitedAt || student.technicalAssessmentInvitedAt,
      technicalAssessmentAccessStartsAt: invitation?.technicalAssessmentAccessStartsAt || student.technicalAssessmentAccessStartsAt,
      technicalAssessmentAccessExpiresAt: invitation?.technicalAssessmentAccessExpiresAt || student.technicalAssessmentAccessExpiresAt,
      technicalAssessmentEmailSent: invitation?.technicalAssessmentEmailSent ?? student.technicalAssessmentEmailSent ?? false,
      technicalAssessmentEmailStatus: invitation?.technicalAssessmentEmailStatus ?? student.technicalAssessmentEmailStatus ?? "smtp_not_configured",
      technicalOralInterview: student.technicalOralInterview,
      hrScore: student.hrScore,
      hrStatus: student.hrScore == null && hrAssessmentStatus === "Not Selected" ? "Pending" : hrAssessmentStatus,
      hrCutoff: drive.hrCutoff ?? 60,
      hrPassed: typeof student.hrScore === "number" ? student.hrScore >= Number(drive.hrCutoff ?? 60) : null,
      hrInterview: student.hrInterview,
      roundViolations: student.roundViolations instanceof Map ? Object.fromEntries(student.roundViolations) : (student.roundViolations || {}),
      disqualifiedRounds: student.disqualifiedRounds || [],
      result: student.result,
    };
  });

  res.json({
    drive: toPublicDrive(drive),
    codingQuestions,
    stats: buildStats(students, drive),
    students: studentRows,
  });
});

router.get("/:driveId/simulation-preview", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId }).select("driveName examDate rounds").lean();
  if (!drive) return res.status(404).json({ message: "Hiring drive not found" });
  const records = await SimulationRecord.find({ drive: req.params.driveId, company: req.companyId, isSimulated: true })
    .populate("student", "name email").sort({ createdAt: 1 }).lean();
  const roundStatistics = {};
  for (const roundName of ["Aptitude", "Coding", "Technical Oral"]) {
    const outcomes = records.map((record) => record.rounds.find((round) => round.roundName === roundName)).filter(Boolean);
    const passed = outcomes.filter((round) => round.passed).length;
    const failed = outcomes.length - passed;
    roundStatistics[roundName] = {
      attempted: outcomes.length,
      passed,
      failed,
      passPercentage: outcomes.length ? Math.round((passed / outcomes.length) * 100) : 0,
      failurePercentage: outcomes.length ? Math.round((failed / outcomes.length) * 100) : 0,
    };
  }
  const allScores = records.flatMap((record) => record.rounds.map((round) => round.score));
  return res.json({
    simulated: true,
    notice: "Simulated demonstration data only. These are not actual student submissions or official results.",
    drive,
    stats: {
      students: records.length,
      attempted: records.filter((record) => record.rounds.length === 3).length,
      passed: records.filter((record) => record.finalStatus === "Pass").length,
      failed: records.filter((record) => record.finalStatus === "Fail").length,
      pending: 0,
      averageRoundScore: allScores.length ? Math.round(allScores.reduce((sum, score) => sum + score, 0) / allScores.length) : 0,
      highestRoundScore: allScores.length ? Math.max(...allScores) : 0,
      lowestRoundScore: allScores.length ? Math.min(...allScores) : 0,
      roundStatistics,
    },
    students: records.map((record) => ({
      name: record.student?.name || "Student",
      email: record.student?.email || "",
      finalStatus: record.finalStatus,
      rounds: record.rounds,
      simulated: record.isSimulated,
    })),
  });
});

router.get("/:driveId/students/:studentId/history", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
  if (!drive) return res.status(404).json({ message: "Hiring drive not found" });
  const student = await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId })
    .select("-passwordHash -plainPasswordForInitialEmail -codingToken -technicalOralToken").lean();
  if (!student) return res.status(404).json({ message: "Student not found for this hiring drive" });
  const [invitation, oralInterview, hrInterview] = await Promise.all([
    Invitation.findOne({ student: student._id, drive: drive._id }).select("invitationStatus assessmentStatus currentRound emailSent emailStatus finalSelectionStatus result").lean(),
    TechnicalOralInterview.findOne({ studentId: student._id, driveId: drive._id }).lean(),
    HRInterview.findOne({ studentId: student._id, driveId: drive._id }).lean(),
  ]);
  return res.json({
    student: { ...student, invitation },
    drive: { _id: drive._id, driveName: drive.driveName, jobRole: drive.jobRole, examDate: drive.examDate, status: drive.status, roundDefinitions: drive.roundDefinitions },
    interviews: { technicalOral: oralInterview, hr: hrInterview },
  });
});

router.get("/:driveId/students/:studentId/report", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
  const company = await Company.findById(req.companyId).select("companyName").lean();
  const student = drive && await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId })
    .select("-passwordHash -plainPasswordForInitialEmail -codingToken -technicalOralToken").lean();
  if (!drive) return res.status(404).json({ message: "Hiring drive not found" });
  if (!student) return res.status(404).json({ message: "Student not found for this hiring drive" });
  const lines = [
    "Individual Student Assessment Report",
    `Company: ${company?.companyName || ""}`,
    `Drive: ${drive.driveName}`,
    `Drive Date: ${drive.examDate}`,
    `Student: ${student.name || "Student"}`,
    `Email: ${student.email}`,
    `Final Selection: ${student.finalSelectionStatus || "Pending"}`,
    "Round Results:",
    ...(student.roundResults || []).map((round) => `${round.roundName}: ${round.score ?? "Pending"}/${round.maxScore ?? "-"} | ${round.status} | ${round.evaluationStatus || "Pending"}`),
    `Assessment Result: ${student.result || "Pending"}`,
  ];
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${student.name || "student"}-result.pdf"`);
  return res.send(buildSimplePdf(lines));
});

router.post("/:driveId/coding/:studentId/invite", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    const company = await Company.findById(req.companyId);
    if (!drive || !company) return res.status(404).json({ message: "Hiring drive not found" });
    if (!getDriveRounds(drive).includes("Coding")) {
      return res.status(400).json({ message: "Coding round is not configured for this hiring drive" });
    }

    const student = await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId });
    if (!student) return res.status(404).json({ message: "Student not found for this hiring drive" });
    if (!canAccessRound(drive, student, "Coding")) {
      return res.status(400).json({ message: "Candidate must complete and qualify all previous required rounds before Coding" });
    }
    if (student.codingStatus === "Completed") {
      return res.status(400).json({ message: "Coding round is already completed for this candidate" });
    }
    if (student.codingEmailSent) {
      return res.json({
        message: "Coding invitation email was already accepted by the provider.",
        codingEmailStatus: student.codingEmailStatus,
        codingEmailSent: true,
        codingAccessStartsAt: student.codingAccessStartsAt,
        codingAccessExpiresAt: student.codingAccessExpiresAt,
      });
    }

    const invitation = await Invitation.findOne({ student: student._id, drive: drive._id });
    if (!invitation) return res.status(404).json({ message: "Student invitation record not found" });
    await promoteStudentToCodingAssessment({
      student,
      drive,
      company,
      invitation,
      forceResendEmail: req.body?.forceResend === true,
    });
    if (student.codingEmailStatus === "sending") {
      return res.status(202).json({
        message: "Coding invitation email delivery is already in progress.",
        codingEmailStatus: student.codingEmailStatus,
        codingEmailSent: false,
      });
    }
    if (!student.codingEmailSent) {
      return res.status(502).json({
        message: "Coding access was not enabled because the invitation email could not be sent.",
        codingEmailStatus: student.codingEmailStatus,
        codingEmailError: student.codingEmailError,
      });
    }
    return res.json({
      message: "Coding invitation email accepted by the provider.",
      codingEmailStatus: student.codingEmailStatus,
      codingEmailSent: student.codingEmailSent,
      codingAccessStartsAt: student.codingAccessStartsAt,
      codingAccessExpiresAt: student.codingAccessExpiresAt,
    });
  } catch (error) {
    console.error("Coding invitation resend failed:", error);
    return res.status(500).json({ message: error.message || "Coding invitation resend failed" });
  }
});

router.post("/:driveId/technical-assessment/:studentId/invite", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    const company = await Company.findById(req.companyId);

    if (!drive || !company) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    const hasOralRound = Array.isArray(drive.rounds) && drive.rounds.includes("Technical Oral");
    if (!hasOralRound) {
      return res.status(400).json({ message: "Technical Assessment is not configured for this hiring drive" });
    }

    const student = await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId });
    if (!student) {
      return res.status(404).json({ message: "Student not found for this hiring drive" });
    }

    if (!canAccessRound(drive, student, "Technical Oral")) {
      return res.status(400).json({ message: "Student must complete and qualify all required previous rounds before Technical Assessment" });
    }

    if (student.technicalOralStatus === "Completed" || student.technicalAssessmentStatus === "Completed") {
      return res.status(400).json({ message: "Technical Assessment is already completed for this student" });
    }

    const invitation = await Invitation.findOne({ student: student._id, drive: drive._id });
    if (!invitation) {
      return res.status(404).json({ message: "Student invitation record not found" });
    }

    await promoteStudentToTechnicalAssessment({
      student,
      drive,
      company,
      invitation,
      forceResendEmail: Boolean(req.body?.forceResend),
    });

    if (!student.technicalAssessmentEmailSent) {
      return res.status(502).json({
        message: "Technical Oral access was not enabled because the invitation email could not be sent.",
        technicalAssessmentEmailStatus: student.technicalAssessmentEmailStatus,
      });
    }

    return res.json({
      message: "Technical Assessment invitation activated",
      technicalAssessmentStatus: student.technicalAssessmentStatus,
      technicalAssessmentAccessStartsAt: student.technicalAssessmentAccessStartsAt,
      technicalAssessmentAccessExpiresAt: student.technicalAssessmentAccessExpiresAt,
      technicalAssessmentEmailStatus: student.technicalAssessmentEmailStatus,
      technicalAssessmentEmailSent: student.technicalAssessmentEmailSent,
    });
  } catch (error) {
    console.error("Technical Assessment invitation failed:", error);
    return res.status(500).json({ message: error.message || "Technical Assessment invitation failed" });
  }
});

const updateDriveScheduleHandler = async (req, res) => {
  try {
    const body = req.body || {};
    const hasScheduleUpdate = ["examTime", "examEndTime", "examDate", "durationMinutes", "timeZone"]
      .some((field) => Object.prototype.hasOwnProperty.call(body, field));
    if (!hasScheduleUpdate) {
      return res.status(400).json({ message: "Please provide an exam start time, end time, date, or duration to update." });
    }

    const existingDrive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!existingDrive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    const rawStartTime = Object.prototype.hasOwnProperty.call(body, "examTime")
      ? body.examTime
      : existingDrive.examTime;
    const nextExamTime = typeof rawStartTime === "string" && rawStartTime.trim()
      ? normalizeTimeString(rawStartTime)
      : "";
    const rawEndTime = Object.prototype.hasOwnProperty.call(body, "examEndTime")
      ? String(body.examEndTime ?? "").trim()
      : existingDrive.examEndTime || "";
    const nextExamEndTime = rawEndTime ? normalizeTimeString(rawEndTime) : "";
    const nextExamDate = Object.prototype.hasOwnProperty.call(body, "examDate")
      ? String(body.examDate ?? "").trim()
      : existingDrive.examDate;
    const nextTimeZone = Object.prototype.hasOwnProperty.call(body, "timeZone")
      ? String(body.timeZone ?? "").trim()
      : existingDrive.timeZone || "Asia/Kolkata";
    const nextDurationMinutes = Object.prototype.hasOwnProperty.call(body, "durationMinutes")
      ? Number(body.durationMinutes)
      : Number(existingDrive.durationMinutes);

    const scheduleError = validateAssessmentWindow({
      examDate: nextExamDate,
      examTime: nextExamTime,
      examEndTime: nextExamEndTime,
      durationMinutes: nextDurationMinutes,
      timeZone: nextTimeZone,
      requireEndTime: false,
    });
    if (scheduleError) {
      return res.status(400).json({ message: scheduleError });
    }

    const endDate = nextExamEndTime && nextExamEndTime <= nextExamTime
      ? addOneDayToDateString(nextExamDate)
      : nextExamDate;
    const scheduleUpdate = {
      $set: {
        examTime: nextExamTime,
        examDate: nextExamDate,
        durationMinutes: nextDurationMinutes,
        timeZone: nextTimeZone,
      },
    };
    if (nextExamEndTime) {
      scheduleUpdate.$set.examEndTime = nextExamEndTime;
      scheduleUpdate.$set.examEndDate = endDate;
    } else {
      scheduleUpdate.$unset = { examEndTime: 1, examEndDate: 1 };
    }

    const drive = await HiringDrive.findOneAndUpdate(
      { _id: existingDrive._id, company: req.companyId },
      scheduleUpdate,
      { new: true, runValidators: true },
    );
    if (!drive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    // Recalculate schedule windows (Start Window to End Window)
    const examStart = getExamStartDate(drive.examDate, drive.examTime, drive.timeZone);
    const examEnd = getExamEndDate(drive);
    const activationOpenAt = new Date(examStart.getTime() - 15 * 60 * 1000);
    const expiresAt = examEnd;
    const now = new Date();

    const invitations = await Invitation.find({ drive: drive._id }).populate("student");
    const company = await Company.findById(req.companyId);
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");

    let notifiedCount = 0;
    const notificationFailures = [];

    for (const invitation of invitations) {
      invitation.activationOpenAt = activationOpenAt;
      invitation.expiresAt = expiresAt;

      // Revive invitation and student if new exam schedule window is active/future
      if (now < expiresAt) {
        if (invitation.invitationStatus === "Expired") {
          invitation.invitationStatus = invitation.usedAt ? "Activated" : "Pending";
        }
        if (invitation.assessmentStatus === "Expired" || (invitation.assessmentStatus === "Pending" && !invitation.startedAt)) {
          invitation.assessmentStatus = "Pending";
        }

        if (invitation.student && invitation.student.assessmentStatus !== "Completed") {
          if (invitation.student.result === "Expired") {
            invitation.student.result = "Pending";
          }
          if (invitation.student.assessmentStatus === "Closed" || invitation.student.assessmentStatus === "Expired") {
            invitation.student.assessmentStatus = invitation.student.startedAt ? "Started" : "Pending";
          }
          await invitation.student.save();
        }
      }

      if (body.notifyStudents === true && invitation.student?.email) {
        try {
          const mailResult = await sendStudentInvitationEmail({
            to: invitation.student.email,
            studentName: invitation.student.name,
            companyName: company?.companyName || "Synthora",
            driveName: drive.driveName,
            jobRole: drive.jobRole,
            examDate: drive.examDate,
            examTime: drive.examTime,
            timeZone: drive.timeZone,
            examEndTime: drive.examEndTime,
            durationMinutes: drive.durationMinutes,
            activationLink: `${clientUrl}/invite/${invitation.token}`,
          });

          if (mailResult.status !== "sent") {
            throw new Error(`Email provider returned status ${mailResult.status}.`);
          }
          notifiedCount++;
          invitation.emailStatus = "sent";
          invitation.emailSent = true;
          invitation.emailError = undefined;
          invitation.deliveryStatus = "Accepted by email provider";
          invitation.sentAt = new Date();
          invitation.sentTime = invitation.sentAt;
        } catch (err) {
          const errorMessage = err.message || "Email delivery failed.";
          invitation.emailStatus = "failed";
          invitation.emailSent = false;
          invitation.emailError = errorMessage;
          invitation.deliveryStatus = "Failed";
          notificationFailures.push({ email: invitation.student.email, error: errorMessage });
          console.warn(`[drive schedule] Failed to notify ${invitation.student.email}: ${errorMessage}`);
        }
      } else if (body.notifyStudents === true) {
        notificationFailures.push({
          email: invitation.student?.email || invitation.studentEmail,
          error: "Candidate record or email address is missing.",
        });
      }

      await invitation.save();
    }

    return res.json({
      message: "Exam schedule updated successfully",
      drive: toPublicDrive(drive),
      notifiedStudents: notifiedCount,
      totalInvitations: invitations.length,
      failedNotifications: notificationFailures.length,
      notificationFailures,
    });
  } catch (error) {
    console.error("Failed to update drive schedule:", error);
    return res.status(500).json({ message: error.message || "Failed to update exam schedule" });
  }
};

router.patch("/:driveId/schedule", requireCompany, updateDriveScheduleHandler);
router.put("/:driveId/schedule", requireCompany, updateDriveScheduleHandler);
router.patch("/:driveId", requireCompany, updateDriveScheduleHandler);

router.put("/:driveId/coding", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!drive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    const { codingConfig = {}, codingQuestions = [], requiredSkills, technicalOralCutoff, hrCutoff, rounds } = req.body || {};

    let nextRounds = drive.rounds;
    if (Array.isArray(rounds) && rounds.length > 0) {
      nextRounds = getDriveRounds({ rounds });
    }

    const codingEnabled = codingConfig.enabled !== undefined
      ? Boolean(codingConfig.enabled)
      : nextRounds.includes("Coding");

    if (codingEnabled && !nextRounds.includes("Coding")) {
      nextRounds = getDriveRounds({ rounds: [...nextRounds, "Coding"] });
    } else if (!codingEnabled && codingConfig.enabled === false) {
      nextRounds = nextRounds.filter((r) => normalizeRoundName(r) !== "Coding");
    }

    const driveAllowedLanguages = normalizeAllowedLanguages(
      codingConfig.allowedLanguages ?? drive.codingConfig?.allowedLanguages
    );
    const codingTimeLimitMinutes = Number(
      codingConfig.timeLimitMinutes ?? drive.codingConfig?.timeLimitMinutes ?? drive.codingDurationMinutes ?? 45
    );
    const codingCutoff = Number(codingConfig.codingCutoff ?? drive.codingCutoff ?? 0);

    let normalizedQuestions = [];
    if (codingEnabled) {
      normalizedQuestions = (Array.isArray(codingQuestions) ? codingQuestions : []).map((q, idx) =>
        normalizeCodingQuestionInput(q, idx, driveAllowedLanguages)
      );
      const validationError = validateCodingConfiguration({
        codingQuestions: normalizedQuestions,
        codingConfig: {
          ...codingConfig,
          timeLimitMinutes: codingTimeLimitMinutes,
        },
      });
      if (validationError) {
        return res.status(400).json({ message: validationError });
      }
    }

    if (Array.isArray(requiredSkills)) {
      drive.requiredSkills = requiredSkills.map((s) => String(s || "").trim()).filter(Boolean);
    }
    if (technicalOralCutoff !== undefined && Number.isFinite(Number(technicalOralCutoff))) {
      drive.technicalOralCutoff = Number(technicalOralCutoff);
    }
    if (hrCutoff !== undefined && Number.isFinite(Number(hrCutoff))) {
      drive.hrCutoff = Number(hrCutoff);
    }

    const totalCodingMarks = normalizedQuestions.reduce((sum, q) => sum + Number(q.marks || 10), 0);
    drive.rounds = nextRounds;
    drive.codingCutoff = codingCutoff;
    drive.codingDurationMinutes = codingTimeLimitMinutes;
    drive.codingConfig = {
      enabled: codingEnabled,
      allowedLanguages: driveAllowedLanguages.length > 0 ? driveAllowedLanguages : ["javascript", "python", "java", "c", "cpp"],
      timeLimitMinutes: codingTimeLimitMinutes,
      maxMarks: totalCodingMarks || Number(drive.codingConfig?.maxMarks || 10),
    };
    await drive.save();

    await CodingQuestion.deleteMany({ drive: drive._id });
    let savedQuestions = [];
    if (codingEnabled && normalizedQuestions.length > 0) {
      savedQuestions = await CodingQuestion.insertMany(
        normalizedQuestions.map((q) => ({
          ...q,
          drive: drive._id,
          company: req.companyId,
          roundTimeLimitMinutes: codingTimeLimitMinutes,
        }))
      );
    }

    return res.json({
      message: "Drive coding configuration updated successfully",
      drive: toPublicDrive(drive),
      codingQuestions: savedQuestions,
    });
  } catch (error) {
    console.error("Failed to update coding configuration:", error);
    return res.status(500).json({ message: error.message || "Failed to update coding configuration" });
  }
});

router.delete("/:driveId", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOneAndDelete({ _id: req.params.driveId, company: req.companyId });

  if (!drive) {
    return res.status(404).json({ message: "Hiring drive not found" });
  }

  await Promise.all([
    Invitation.deleteMany({ drive: drive._id }),
    Student.deleteMany({ drive: drive._id }),
    CodingQuestion.deleteMany({ drive: drive._id }),
    ProctoringEvent.deleteMany({ drive: drive._id }),
    TechnicalOralInterview.deleteMany({ driveId: drive._id }),
    HRInterview.deleteMany({ driveId: drive._id }),
  ]);

  res.json({ message: "Hiring drive deleted" });
});

router.post("/:driveId/reminders", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
  const company = await Company.findById(req.companyId);

  if (!drive || !company) {
    return res.status(404).json({ message: "Hiring drive not found" });
  }

  const invitations = await Invitation.find({ drive: drive._id }).populate("student");
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  let sent = 0;
  let failed = 0;

  for (const invitation of invitations) {
    try {
      const mailResult = await sendStudentInvitationEmail({
        to: invitation.student.email,
        studentName: invitation.student.name,
        companyName: company.companyName,
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        examDate: drive.examDate,
        examTime: drive.examTime,
        timeZone: drive.timeZone,
        durationMinutes: drive.durationMinutes,
        activationLink: `${clientUrl}/invite/${invitation.token}`,
      });

      invitation.emailStatus = mailResult.status;
      invitation.emailSent = mailResult.status === "sent";
      invitation.deliveryStatus = mailResult.status === "sent" ? "Accepted by email provider" : "Failed";
      if (mailResult.status === "sent") {
        invitation.emailError = undefined;
      }
      invitation.sentAt = mailResult.status === "sent" ? new Date() : invitation.sentAt;
      invitation.sentTime = invitation.sentAt;
      sent += mailResult.status === "sent" ? 1 : 0;
    } catch (error) {
      invitation.emailStatus = "failed";
      invitation.emailSent = false;
      invitation.deliveryStatus = "Failed";
      invitation.emailError = error.message;
      failed += 1;
      console.warn(`[drive reminders] Delivery failed for ${invitation.student?.email || invitation.studentEmail}: ${error.message}`);
    }

    await invitation.save();
  }

  res.json({ message: "Reminder email process completed", sent, failed, total: invitations.length });
});

router.get("/:driveId/download/:type", requireCompany, async (req, res) => {
  const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });

  if (!drive) {
    return res.status(404).json({ message: "Hiring drive not found" });
  }

  if (req.params.type === "jd") {
    if (!drive.jobDescriptionFile?.data) {
      return res.status(404).json({ message: "Job description file not found" });
    }

    res.setHeader("Content-Type", drive.jobDescriptionFile.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${drive.jobDescriptionFile.originalName || "job-description"}"`);
    return res.send(drive.jobDescriptionFile.data);
  }

  if (req.params.type === "students-file") {
    res.setHeader("Content-Type", drive.studentFile.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${drive.studentFile.originalName || "students"}"`);
    return res.send(drive.studentFile.data);
  }

  const students = await Student.find({ drive: drive._id }).sort({ createdAt: 1 });
  const company = await Company.findById(req.companyId).select("companyName").lean();
  const invitations = await Invitation.find({ drive: drive._id });
  const invitationByStudentId = new Map(invitations.map((invitation) => [String(invitation.student), invitation]));
  const mergedStudents = students.map((student) => {
    const invitation = invitationByStudentId.get(String(student._id));
    return {
      ...student.toObject(),
      invitationStatus: invitation?.invitationStatus ?? "Pending",
      emailSent: invitation?.emailSent ?? false,
    };
  });

  if (req.params.type === "qualified") {
    const qualifiedRows = buildResultRows(mergedStudents.filter((student) => student.result === "Qualified"), company?.companyName, drive);
    return sendCsv(res, `${drive.driveName}-qualified-students.csv`, qualifiedRows);
  }

  if (req.params.type === "results") {
    return sendCsv(res, `${drive.driveName}-results.csv`, buildResultRows(mergedStudents, company?.companyName, drive));
  }

  if (req.params.type === "excel") {
    return sendExcelXml(res, `${drive.driveName}-results.xls`, buildResultRows(mergedStudents, company?.companyName, drive));
  }

  if (req.params.type === "report") {
    const stats = buildStats(students, drive);
    const report = [
      "Synthora Hiring Drive Report",
      `Company: ${company?.companyName || ""}`,
      `Drive: ${drive.driveName}`,
      `Job Role: ${drive.jobRole}`,
      `Drive Date: ${drive.examDate}`,
      `Status: ${drive.status}`,
      `Exam Window: ${drive.examDate} ${drive.examTime} ${drive.timeZone || ""}`,
      `Students Invited: ${stats.studentsInvited}`,
      `Students Logged In: ${stats.studentsLoggedIn}`,
      `Students Started: ${stats.studentsStarted}`,
      `Students Completed: ${stats.studentsCompleted}`,
      `Average Score: ${stats.averageScore}`,
      `Highest Score: ${stats.highestScore}`,
      `Lowest Score: ${stats.lowestScore}`,
      `Qualified Students: ${stats.qualifiedStudents}`,
      `Rejected Students: ${stats.rejectedStudents}`,
      "Student Results (score / status / verification)",
      ...mergedStudents.map((student) => {
        const round = (name) => (student.roundResults || []).find((item) => normalizeRoundName(item.roundName) === name);
        const summary = (name) => {
          const record = round(name);
          return `${record?.score ?? "Pending"}/${record?.maxScore ?? "-"} ${record?.status || "Pending"} ${record?.evaluationStatus || "Pending"}`;
        };
        return `${student.name || "Student"} | ${student.email} | OA ${summary("Aptitude")} | Coding ${summary("Coding")} | Interview ${summary("Technical Oral")} | Final ${student.finalSelectionStatus || "Pending"}`;
      }),
    ].join("\n");

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${drive.driveName}-report.pdf"`);
    return res.send(buildSimplePdf(report.split("\n")));
  }

  return res.status(400).json({ message: "Unsupported download type" });
});

router.get("/:driveId/oral/:studentId", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!drive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    const interview = await TechnicalOralInterview.findOne({
      driveId: drive._id,
      studentId: req.params.studentId,
    }).populate("studentId", "name email");

    if (!interview) {
      return res.status(404).json({ message: "No oral interview record found for this candidate" });
    }

    return res.json({ interview });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch oral interview details", error: error.message });
  }
});

router.get("/:driveId/hr/:studentId", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!drive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    const interview = await HRInterview.findOne({
      driveId: drive._id,
      studentId: req.params.studentId,
    }).populate("studentId", "name email");

    if (!interview) {
      return res.status(404).json({ message: "No HR interview record found for this candidate" });
    }

    return res.json({ interview });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch HR interview details", error: error.message });
  }
});

router.post("/:driveId/hr/:studentId/invite", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    const company = await Company.findById(req.companyId);

    if (!drive || !company) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    if (!getDriveRounds(drive).includes("HR")) {
      return res.status(400).json({ message: "HR Interview is not configured for this hiring drive" });
    }

    const student = await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId });
    if (!student) {
      return res.status(404).json({ message: "Student not found for this hiring drive" });
    }

    if (student.result === "Rejected") {
      return res.status(400).json({ message: "Student is already marked as Rejected" });
    }

    if (student.hrStatus === "Completed") {
      return res.status(400).json({ message: "HR Interview is already completed for this student" });
    }

    if (!canAccessRound(drive, student, "HR")) {
      return res.status(400).json({ message: "Candidate must complete and qualify all previous required rounds before HR selection." });
    }

    const invitation = await Invitation.findOne({ student: student._id, drive: drive._id });
    if (!invitation) {
      return res.status(404).json({ message: "Student invitation record not found" });
    }
    await promoteStudentToHRAssessment({ student, drive, company, invitation, forceResendEmail: Boolean(req.body?.forceResend) });
    if (!student.hrEmailSent) {
      return res.status(502).json({
        message: "HR access was not enabled because the invitation email could not be sent.",
        hrEmailStatus: student.hrEmailStatus,
      });
    }

    return res.json({
      message: "HR Interview invitation activated",
      hrStatus: student.hrStatus,
      hrAccessStartsAt: student.hrAccessStartsAt,
      hrAccessExpiresAt: student.hrAccessExpiresAt,
      hrEmailStatus: student.hrEmailStatus,
      hrEmailSent: student.hrEmailSent,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "HR Interview invitation failed" });
  }
});

router.patch("/:driveId/students/:studentId/results", requireCompany, async (req, res) => {
  try {
    const { roundName: requestedRound, score: rawScore, maxScore: rawMaxScore } = req.body || {};
    const roundName = normalizeRoundName(requestedRound);
    const score = Number(rawScore);
    const maxScore = Number(rawMaxScore);
    if (!requestedRound || !Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0 || score < 0 || score > maxScore) {
      return res.status(400).json({ message: "Provide a round, a score, and a valid maximum score." });
    }
    if (!['Aptitude', 'Coding', 'Technical Oral'].includes(roundName)) {
      return res.status(400).json({ message: "Unsupported assessment round." });
    }

    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!drive) return res.status(404).json({ message: "Hiring drive not found" });
    if (!getDriveRounds(drive).includes(roundName)) {
      return res.status(400).json({ message: "This round is not configured for the drive." });
    }
    const configuredMax = Number(drive.roundDefinitions?.find((round) => round.name === roundName)?.maxMarks || (
      roundName === "Aptitude" ? 100 : roundName === "Coding" ? drive.codingConfig?.maxMarks || 10 : 100
    ));
    if (maxScore !== configuredMax) {
      return res.status(400).json({ message: `Maximum score for ${roundName} must be ${configuredMax}.` });
    }
    const student = await Student.findOne({ _id: req.params.studentId, drive: drive._id, company: req.companyId });
    if (!student) return res.status(404).json({ message: "Student not found for this hiring drive" });

    const verifiedAt = new Date();
    const results = student.roundResults || [];
    let result = results.find((item) => normalizeRoundName(item.roundName) === roundName);
    if (!result) {
      results.push({ roundName, status: "Completed", score, maxScore, completedAt: verifiedAt });
      result = results[results.length - 1];
    }
    result.status = "Completed";
    result.score = score;
    result.maxScore = maxScore;
    result.completedAt = result.completedAt || verifiedAt;
    result.evaluationStatus = "Company verified";
    result.verifiedAt = verifiedAt;
    result.verifiedBy = req.companyId;

    if (roundName === "Aptitude") {
      student.aptitudeScore = score;
      student.score = score;
      student.assessmentStatus = "Completed";
      student.completedAt = student.completedAt || verifiedAt;
    } else if (roundName === "Coding") {
      student.codingScore = score;
      student.codingStatus = "Completed";
    } else {
      student.technicalOralScore = score;
      student.technicalOralStatus = "Completed";
      student.technicalAssessmentStatus = "Completed";
    }
    student.overallScore = calculateOverallScore(drive, student);
    student.result = determineFinalResult(drive, student);
    await student.save();

    await Invitation.updateOne({ student: student._id, drive: drive._id }, {
      $set: {
        ...(roundName === "Aptitude" ? { aptitudeScore: score, score, assessmentStatus: "Completed" } : {}),
        ...(roundName === "Coding" ? { codingScore: score, codingStatus: "Completed" } : {}),
        ...(roundName === "Technical Oral" ? { technicalOralScore: score, technicalOralStatus: "Completed", technicalAssessmentStatus: "Completed" } : {}),
        overallScore: student.overallScore,
        result: student.result,
      },
    });

    return res.json({ message: "Score saved and verified by the company administrator.", studentId: student._id, roundName, score, maxScore, evaluationStatus: "Company verified", result: student.result, overallScore: student.overallScore });
  } catch (error) {
    console.error("Assessment result update failed:", error);
    return res.status(500).json({ message: "Unable to save the assessment result." });
  }
});

router.patch("/:driveId/students/:studentId/final-decision", requireCompany, async (req, res) => {
  try {
    const decision = String(req.body?.decision || "");
    if (!["Selected", "Not Selected"].includes(decision)) {
      return res.status(400).json({ message: "Decision must be Selected or Not Selected." });
    }

    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });
    if (!drive) {
      return res.status(404).json({ message: "Hiring drive not found" });
    }

    let student = await Student.findOne({
      _id: req.params.studentId,
      drive: drive._id,
      company: req.companyId,
    });
    if (!student) {
      return res.status(404).json({ message: "Student not found for this hiring drive" });
    }

    if (decision === "Selected" && !isCandidateEligibleForFinalSelection(drive, student)) {
      return res.status(400).json({
        message: "Final selection requires every configured round to be completed and meet its cutoff.",
      });
    }

    const statusField = decision === "Selected" ? "finalSelectionEmailStatus" : "notSelectedEmailStatus";
    const sentField = decision === "Selected" ? "finalSelectionEmailSent" : "notSelectedEmailSent";
    const errorField = decision === "Selected" ? "finalSelectionEmailError" : "notSelectedEmailError";
    const currentDecision = student.finalSelectionStatus || "Pending";

    if (currentDecision !== "Pending" && currentDecision !== decision) {
      return res.status(409).json({ message: "A final decision has already been recorded for this candidate." });
    }

    if (currentDecision === decision && student[sentField]) {
      return res.json({
        message: `Candidate is already marked ${decision}; no duplicate email was sent.`,
        decision,
        emailStatus: student[statusField],
        emailSent: true,
      });
    }

    if (currentDecision === decision && student[statusField] === "pending") {
      return res.status(202).json({
        message: "The recruitment update email is already being processed.",
        decision,
        emailStatus: "pending",
        emailSent: false,
      });
    }

    if (currentDecision === decision && student[statusField] === "failed" && req.body?.retryEmail !== true) {
      return res.status(502).json({
        message: "The decision is saved, but its email failed. Retry explicitly to avoid duplicate messages.",
        decision,
        emailStatus: "failed",
        emailSent: false,
      });
    }

    if (currentDecision === "Pending") {
      const claim = await Student.findOneAndUpdate(
        {
          _id: student._id,
          drive: drive._id,
          company: req.companyId,
          $or: [{ finalSelectionStatus: "Pending" }, { finalSelectionStatus: { $exists: false } }],
        },
        {
          $set: {
            finalSelectionStatus: decision,
            result: decision === "Selected" ? "Qualified" : "Rejected",
            [statusField]: "pending",
          },
        },
        { new: true },
      );
      if (!claim) {
        return res.status(409).json({ message: "A final decision is already being processed for this candidate." });
      }
      student = claim;
    } else {
      student[statusField] = "pending";
    }

    const invitation = await Invitation.findOneAndUpdate(
      { student: student._id, drive: drive._id },
      {
        $set: {
          finalSelectionStatus: decision,
          result: decision === "Selected" ? "Qualified" : "Rejected",
          [statusField]: "pending",
        },
      },
      { new: true },
    );
    if (!invitation) {
      return res.status(404).json({ message: "Student invitation record not found" });
    }

    await student.save();
    const company = await Company.findById(req.companyId);
    try {
      const mailResult = await sendCandidateStatusEmail({
        to: student.email,
        studentName: student.name,
        companyName: company?.companyName || "the hiring team",
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        roundName: "Recruitment Process",
        selected: decision === "Selected",
        statusMessage: "Thank you for your time and participation. After careful review, the company will not be progressing your application further.",
      });
      student[statusField] = mailResult.status;
      student[sentField] = true;
      student[errorField] = undefined;
      invitation[statusField] = mailResult.status;
      invitation[sentField] = true;
      invitation[errorField] = undefined;
      await Promise.all([student.save(), invitation.save()]);
      return res.json({ message: `Candidate marked ${decision} and the email was accepted by the provider.`, decision, emailStatus: mailResult.status, emailSent: true });
    } catch (error) {
      console.error(`[final decision] Failed to email ${student.email} for ${decision}:`, error?.message || error);
      student[statusField] = "failed";
      student[sentField] = false;
      student[errorField] = error?.message || "Failed to send email";
      invitation[statusField] = "failed";
      invitation[sentField] = false;
      invitation[errorField] = error?.message || "Failed to send email";
      await Promise.all([student.save(), invitation.save()]);
      return res.status(502).json({
        message: `Candidate marked ${decision}, but the recruitment update email failed.`,
        decision,
        emailStatus: "failed",
        emailSent: false,
      });
    }
  } catch (error) {
    console.error("[final decision] Failed to update candidate decision:", error);
    return res.status(500).json({ message: error.message || "Failed to update final decision" });
  }
});

export default router;
