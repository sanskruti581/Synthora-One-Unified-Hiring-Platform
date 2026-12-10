import { Router } from "express";
import mongoose from "mongoose";
import { requireStudent } from "../middleware/auth.js";
import CodingQuestion from "../models/CodingQuestion.js";
import HiringDrive from "../models/HiringDrive.js";
import Student from "../models/Student.js";
import Invitation from "../models/Invitation.js";
import { executeCode } from "../utils/codeExecutor.js";
import {
  getNextRound,
  normalizeRoundName,
  calculateOverallScore,
  canAccessRound,
} from "../utils/roundUtils.js";
import {
  ALLOWED_CODING_LANGUAGES,
  computeQuestionScore,
  normalizeAllowedLanguages,
} from "../utils/codingHelpers.js";
import {
  promoteStudentToTechnicalAssessment,
} from "../utils/technicalAssessment.js";
import { sendCandidateStatusEmail } from "../utils/mailer.js";

const router = Router();

function getCodingResult(student) {
  return (student.roundResults || []).find((r) => normalizeRoundName(r.roundName) === "Coding");
}

function getCodingDeadline(student, drive) {
  const durationMinutes = Number(drive.codingConfig?.timeLimitMinutes || drive.codingDurationMinutes || 45);
  const startedAt = student.codingStartedAt || getCodingResult(student)?.startedAt;
  if (!startedAt) return null;
  const sessionEndAt = new Date(new Date(startedAt).getTime() + durationMinutes * 60000);
  if (student.codingAccessExpiresAt && new Date(student.codingAccessExpiresAt).getTime() < sessionEndAt.getTime()) {
    return new Date(student.codingAccessExpiresAt);
  }
  return sessionEndAt;
}

function hasCodingDeadlineExpired(student, drive, graceMs = 0) {
  const deadline = getCodingDeadline(student, drive);
  return Boolean(deadline && Date.now() > deadline.getTime() + graceMs);
}

function getCodingAssessmentWindow(student, drive, invitation) {
  const codingStartedAt = student.codingStartedAt || getCodingResult(student)?.startedAt;
  const codingDurationMinutes = Number(drive.codingConfig?.timeLimitMinutes || drive.codingDurationMinutes || 45);
  const sessionEndAt = codingStartedAt
    ? new Date(new Date(codingStartedAt).getTime() + codingDurationMinutes * 60000)
    : null;
  const accessStartsAt = invitation.codingAccessStartsAt || student.codingAccessStartsAt;
  const accessExpiresAt = invitation.codingAccessExpiresAt || student.codingAccessExpiresAt;
  const examEndAt = sessionEndAt && accessExpiresAt
    ? (new Date(accessExpiresAt).getTime() < sessionEndAt.getTime() ? new Date(accessExpiresAt) : sessionEndAt)
    : sessionEndAt || accessExpiresAt;

  return {
    codingDurationMinutes,
    codingStartedAt,
    examStartAt: accessStartsAt || codingStartedAt,
    examEndAt,
    sessionEndAt,
  };
}

function getDriveAllowedLanguages(drive) {
  const configured = normalizeAllowedLanguages(drive?.codingConfig?.allowedLanguages);
  return configured.length > 0 ? configured : [...ALLOWED_CODING_LANGUAGES];
}

function getQuestionAllowedLanguages(question, drive) {
  const qLangs = normalizeAllowedLanguages(question?.allowedLanguages);
  const dLangs = getDriveAllowedLanguages(drive);
  if (qLangs.length === 0) return dLangs;
  const intersection = qLangs.filter((lang) => dLangs.includes(lang));
  return intersection.length > 0 ? intersection : qLangs;
}

async function fetchDriveCodingQuestions(drive) {
  const driveQuestions = await CodingQuestion.find({ drive: drive._id }).sort({ createdAt: 1 }).lean();
  if (driveQuestions.length > 0) {
    return { questions: driveQuestions, isDriveScoped: true };
  }

  // Only fall back to legacy global template if this drive did not configure drive-specific codingConfig
  if (!drive.codingConfig?.enabled) {
    const legacy = await CodingQuestion.find({ drive: null }).sort({ createdAt: 1 }).lean();
    return { questions: legacy, isDriveScoped: false };
  }

  return { questions: [], isDriveScoped: true };
}

async function loadAuthorizedCodingContext(req, res, driveId) {
  if (!mongoose.Types.ObjectId.isValid(driveId)) {
    res.status(400).json({ error: "Invalid drive ID" });
    return null;
  }

  const student = await Student.findById(req.studentId);
  const drive = await HiringDrive.findById(driveId);

  if (!student || !drive) {
    res.status(404).json({ error: "Student or Drive not found" });
    return null;
  }

  if (String(student.drive) !== String(drive._id)) {
    res.status(403).json({ error: "This coding round is not assigned to your account" });
    return null;
  }

  const driveHasCoding = (drive.rounds || []).some((r) => normalizeRoundName(r) === "Coding") || Boolean(drive.codingConfig?.enabled);
  if (!driveHasCoding) {
    res.status(403).json({ error: "This drive does not have a Coding round" });
    return null;
  }

  const invitation = await Invitation.findOne({ student: student._id, drive: drive._id });
  const codingCompleted = student.codingStatus === "Completed" || getCodingResult(student)?.status === "Completed";
  if (!codingCompleted && (
    !invitation?.codingEmailSent ||
    !student.codingEmailSent ||
    normalizeRoundName(student.currentRound) !== "Coding" ||
    normalizeRoundName(invitation.currentRound) !== "Coding"
  )) {
    res.status(403).json({ error: "A valid Coding invitation is required before accessing this round" });
    return null;
  }
  if (!codingCompleted) {
    const startsAt = invitation.codingAccessStartsAt || student.codingAccessStartsAt;
    const expiresAt = invitation.codingAccessExpiresAt || student.codingAccessExpiresAt;
    if (!startsAt || !expiresAt) {
      res.status(403).json({ error: "Coding access is not active for this invitation" });
      return null;
    }
    if (Date.now() < new Date(startsAt).getTime()) {
      res.status(403).json({ error: "Coding access has not started yet" });
      return null;
    }
    if (Date.now() > new Date(expiresAt).getTime()) {
      student.codingStatus = "Expired";
      invitation.codingStatus = "Expired";
      await Promise.all([student.save(), invitation.save()]);
      res.status(403).json({ error: "Coding invitation has expired" });
      return null;
    }
  }

  if (!codingCompleted && (!canAccessRound(drive, student, "Coding") || student.result === "Rejected")) {
    res.status(403).json({ error: "You must complete and qualify previous rounds before accessing the Coding round" });
    return null;
  }

  return { student, drive, invitation };
}

function sanitizeQuestionForStudent(q, drive) {
  const allCases = Array.isArray(q.testCases) ? q.testCases : [];
  const publicCases = allCases.filter((tc) => !tc.isHidden).map((tc) => ({
    _id: tc._id,
    input: tc.input,
    isHidden: false,
  }));

  return {
    _id: q._id,
    drive: q.drive,
    title: q.title,
    slug: q.slug,
    difficulty: q.difficulty,
    problemStatement: q.problemStatement || q.description,
    description: q.description || q.problemStatement,
    instructions: q.instructions || "",
    inputFormat: q.inputFormat || "",
    outputFormat: q.outputFormat || "",
    constraints: q.constraints || [],
    sampleInput: q.sampleInput || q.examples?.[0]?.input || "",
    sampleOutput: q.sampleOutput || q.examples?.[0]?.output || "",
    sampleExplanation: q.sampleExplanation || q.examples?.[0]?.explanation || "",
    examples: q.examples || [],
    allowedLanguages: getQuestionAllowedLanguages(q, drive),
    starterCode: q.starterCode || {},
    testCases: publicCases,
    publicTestCaseCount: publicCases.length,
    hiddenTestCaseCount: allCases.length - publicCases.length,
    totalTestCaseCount: allCases.length,
    timeLimit: q.timeLimit || 2000,
    memoryLimit: q.memoryLimit || 256,
  };
}

// GET /api/coding/questions/:driveId
router.get("/questions/:driveId", requireStudent, async (req, res) => {
  try {
    const context = await loadAuthorizedCodingContext(req, res, req.params.driveId);
    if (!context) return;
    const { student, drive } = context;

    const normalizedCurrent = normalizeRoundName(student.currentRound);
    const codingResult = getCodingResult(student);
    const hasActiveCoding = codingResult && (codingResult.status === "Completed" || codingResult.status === "In Progress");

    if (normalizedCurrent !== "Coding" && !hasActiveCoding) {
      return res.status(403).json({ error: "Not currently on the Coding round" });
    }
    if (student.codingStatus === "Completed" || codingResult?.status === "Completed") {
      return res.status(403).json({ error: "Coding round has already been submitted" });
    }

    if (hasCodingDeadlineExpired(student, drive) && student.codingStatus !== "Completed") {
      student.codingStatus = "Expired";
      await student.save();
      return res.status(403).json({ error: "Coding round deadline has expired" });
    }

    const { questions } = await fetchDriveCodingQuestions(drive);
    const safeQuestions = questions.map((q) => sanitizeQuestionForStudent(q, drive));

    res.json({
      questions: safeQuestions,
      allowedLanguages: getDriveAllowedLanguages(drive),
      codingDurationMinutes: Number(drive.codingConfig?.timeLimitMinutes || drive.codingDurationMinutes || 45),
    });
  } catch (err) {
    console.error("[coding/questions] Error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/coding/run
router.post("/run", requireStudent, async (req, res) => {
  try {
    const { language, sourceCode, questionId, driveId } = req.body;
    const context = await loadAuthorizedCodingContext(req, res, driveId);
    if (!context) return;
    const { student, drive } = context;

    if (hasCodingDeadlineExpired(student, drive) || student.codingStatus === "Completed") {
      return res.status(403).json({ error: "Coding round is closed or already submitted" });
    }

    if (!mongoose.Types.ObjectId.isValid(questionId)) {
      return res.status(400).json({ error: "Invalid question ID" });
    }

    const { questions, isDriveScoped } = await fetchDriveCodingQuestions(drive);
    const question = questions.find((q) => String(q._id) === String(questionId));
    if (!question || (isDriveScoped && String(question.drive) !== String(drive._id))) {
      return res.status(404).json({ error: "Question not found for this hiring drive" });
    }

    const normLang = String(language || "").toLowerCase().trim();
    const allowedLanguages = getQuestionAllowedLanguages(question, drive);
    if (!allowedLanguages.includes(normLang)) {
      return res.status(400).json({ error: `Language '${language}' is not enabled for this coding question` });
    }

    const allCases = Array.isArray(question.testCases) ? question.testCases : [];
    const visibleTestCases = allCases.filter((tc) => !tc.isHidden);
    const hiddenTestCases = allCases.filter((tc) => tc.isHidden);

    const visibleResult = await executeCode({
      language: normLang,
      sourceCode,
      testCases: visibleTestCases,
      timeLimit: question.timeLimit || 2000,
    });

    // Also evaluate hidden test cases on the backend without EVER returning hidden inputs/outputs/actualOutputs
    let hiddenPassedCount = 0;
    if (hiddenTestCases.length > 0 && !visibleResult.compilationError) {
      const hiddenResult = await executeCode({
        language: normLang,
        sourceCode,
        testCases: hiddenTestCases,
        timeLimit: question.timeLimit || 2000,
      });
      hiddenPassedCount = hiddenResult.passedCount;
    }

    res.json({
      results: visibleResult.results.map((r, idx) => ({
        caseNumber: idx + 1,
        input: r.input,
        actualOutput: r.actualOutput,
        error: r.error || null,
        isHidden: false,
      })),
      compilationError: visibleResult.compilationError,
    });
  } catch (err) {
    console.error("[coding/run] Error:", err);
    res.status(500).json({ error: err.message || "Server error" });
  }
});

// POST /api/coding/save
router.post("/save", requireStudent, async (req, res) => {
  try {
    const { driveId, solutions } = req.body;
    const context = await loadAuthorizedCodingContext(req, res, driveId);
    if (!context) return;
    const { student, drive } = context;

    if (student.codingStatus === "Completed") {
      return res.status(400).json({ error: "Coding round already completed" });
    }

    if (hasCodingDeadlineExpired(student, drive)) {
      return res.status(403).json({ error: "Coding round deadline has expired" });
    }

    student.codingDrafts = {
      solutions: Array.isArray(solutions) ? solutions : [],
      savedAt: new Date(),
    };
    await student.save();

    res.json({ message: "Coding draft saved", savedAt: student.codingDrafts.savedAt });
  } catch (err) {
    console.error("[coding/save] Error:", err);
    res.status(500).json({ error: err.message || "Server error" });
  }
});

// POST /api/coding/submit
router.post("/submit", requireStudent, async (req, res) => {
  try {
    const { driveId, solutions, autoSubmitted } = req.body;
    const context = await loadAuthorizedCodingContext(req, res, driveId);
    if (!context) return;
    const { student, drive, invitation } = context;

    if (normalizeRoundName(student.currentRound) !== "Coding") {
      return res.status(403).json({ error: "Not currently on the Coding round" });
    }

    // Prevent duplicate submissions
    const existingCodingResult = getCodingResult(student);
    if (student.codingStatus === "Completed" || (existingCodingResult && existingCodingResult.status === "Completed")) {
      return res.status(409).json({
        error: "Duplicate submission blocked: Coding round has already been submitted.",
        alreadyCompleted: true,
        completedAt: existingCodingResult?.completedAt ? new Date(existingCodingResult.completedAt).toISOString() : undefined,
      });
    }

    // Allow a small 60s grace buffer for timer-triggered submissions.
    const graceMs = autoSubmitted ? 60000 : 0;
    if (hasCodingDeadlineExpired(student, drive, graceMs)) {
      student.codingStatus = "Expired";
      await student.save();
      return res.status(403).json({ error: "Coding round deadline has expired. Final submission is closed." });
    }

    const { questions } = await fetchDriveCodingQuestions(drive);
    const solutionList = Array.isArray(solutions) ? solutions : [];
    const solutionByQuestionId = new Map(solutionList.map((s) => [String(s.questionId), s]));

    let totalScore = 0;
    let totalMaxScore = 0;
    const submissionDetails = {};
    const storedCodingAnswers = [];

    for (const question of questions) {
      const questionId = String(question._id);
      const sol = solutionByQuestionId.get(questionId) || {};
      const allowedLangs = getQuestionAllowedLanguages(question, drive);
      const requestedLang = String(sol.language || allowedLangs[0] || "javascript").toLowerCase().trim();
      const chosenLang = allowedLangs.includes(requestedLang) ? requestedLang : allowedLangs[0];
      const sourceCode = String(sol.sourceCode || "");

      const maxMarks = Number(question.marks || 10);
      totalMaxScore += maxMarks;

      const execResult = await executeCode({
        language: chosenLang,
        sourceCode,
        testCases: question.testCases || [],
        timeLimit: question.timeLimit || 2000,
      });

      const score = computeQuestionScore(question, execResult.results);
      totalScore += score;
      const publicResults = [];
      let hiddenPassed = 0;
      let hiddenTotal = 0;

      (question.testCases || []).forEach((tc, idx) => {
        const resItem = execResult.results[idx];
        if (tc.isHidden) {
          hiddenTotal++;
          if (resItem?.passed) hiddenPassed++;
        } else {
          publicResults.push({
            caseNumber: idx + 1,
            input: tc.input,
            expectedOutput: tc.expectedOutput,
            actualOutput: resItem?.actualOutput || "",
            passed: Boolean(resItem?.passed),
            error: resItem?.error || null,
          });
        }
      });

      storedCodingAnswers.push({
        questionId,
        title: question.title,
        language: chosenLang,
        sourceCode,
        score,
        maxMarks,
        passedCount: execResult.passedCount,
        totalCount: execResult.totalCount,
      });

      submissionDetails[questionId] = {
        title: question.title,
        language: chosenLang,
        sourceCode,
        score,
        maxMarks,
        results: {
          passedCount: execResult.passedCount,
          totalCount: execResult.totalCount,
          publicPassedCount: publicResults.filter((r) => r.passed).length,
          publicTotalCount: publicResults.length,
          hiddenPassedCount: hiddenPassed,
          hiddenTotalCount: hiddenTotal,
          compilationError: execResult.compilationError || null,
          publicResults,
        },
      };

    }

    totalScore = Math.round(totalScore * 100) / 100;
    const completedAt = new Date();
    student.codingAnswers = storedCodingAnswers;
    student.codingScore = totalScore;
    student.codingStatus = "Completed";

    student.roundResults = (student.roundResults || []).filter((r) => normalizeRoundName(r.roundName) !== "Coding");
    student.roundResults.push({
      roundName: "Coding",
      status: "Completed",
      score: totalScore,
      maxScore: totalMaxScore,
      startedAt: student.codingStartedAt,
      completedAt,
      submission: submissionDetails,
    });

    const aptitudeScore = student.aptitudeScore ?? student.score;
    const aptitudeRound = (student.roundResults || []).find((r) => normalizeRoundName(r.roundName) === "Aptitude");
    const aptitudePercentage = typeof aptitudeScore === "number"
      ? (aptitudeScore / (aptitudeRound?.maxScore || 100)) * 100
      : 100;
    const isAptitudeQualified = typeof aptitudeScore === "number"
      ? (!drive.aptitudeCutoff || aptitudePercentage >= Number(drive.aptitudeCutoff))
      : true;
    const isCodingQualified = !drive.codingCutoff || totalScore >= Number(drive.codingCutoff);
    const isBothQualified = isAptitudeQualified && isCodingQualified;

    if (!isBothQualified) {
      student.result = "Rejected";
      student.finalSelectionStatus = "Not Selected";
      student.assessmentStatus = "Completed";
      student.completedAt = completedAt;
      student.overallScore = calculateOverallScore(drive, student);
      await student.save();

      if (invitation) {
        invitation.assessmentStatus = "Completed";
        invitation.completedAt = completedAt;
        invitation.result = "Rejected";
        invitation.finalSelectionStatus = "Not Selected";
        invitation.codingScore = totalScore;
        invitation.codingStatus = "Completed";
        invitation.overallScore = student.overallScore;
        await invitation.save();
      }

      const company = await mongoose.model("Company").findById(drive.company);
      try {
        const mailResult = await sendCandidateStatusEmail({
          to: student.email,
          studentName: student.name,
          companyName: company?.companyName || "the hiring team",
          driveName: drive.driveName,
          jobRole: drive.jobRole,
          roundName: "Coding Round",
          statusMessage: "Thank you for completing the Coding Round. The company will not be progressing your application to the next recruitment stage.",
        });
        student.notSelectedEmailStatus = mailResult.status;
        student.notSelectedEmailSent = true;
        if (invitation) {
          invitation.notSelectedEmailStatus = mailResult.status;
          invitation.notSelectedEmailSent = true;
        }
      } catch (emailError) {
        console.error(`[coding/submit] Candidate status email failed for ${student.email}:`, emailError?.message || emailError);
        student.notSelectedEmailStatus = "failed";
        student.notSelectedEmailSent = false;
        student.notSelectedEmailError = emailError?.message || "Failed to send email";
        if (invitation) {
          invitation.notSelectedEmailStatus = "failed";
          invitation.notSelectedEmailSent = false;
          invitation.notSelectedEmailError = emailError?.message || "Failed to send email";
        }
      }
      await student.save();
      if (invitation) await invitation.save();

      return res.json({
        message: "Your assessment has been submitted successfully. Please check your registered email for recruitment updates.",
      });
    }

    const nextRound = getNextRound(drive, "Coding");

    if (nextRound) {
      student.currentRound = nextRound;
      student.result = "Pending";
      await student.save();

      if (invitation) {
        invitation.codingScore = totalScore;
        invitation.codingStatus = "Completed";
        invitation.currentRound = nextRound;
        await invitation.save();
      }

      if (nextRound === "Technical Oral") {
        try {
          await promoteStudentToTechnicalAssessment({
            student,
            drive,
            invitation,
            codingScore: totalScore,
          });
        } catch (promoErr) {
          console.warn("[coding/submit] Technical promotion email warning:", promoErr?.message);
        }
      } else if (nextRound === "HR") {
        if (invitation) {
          invitation.currentRound = "HR";
          await invitation.save();
        }
      }
    } else {
      student.assessmentStatus = "Completed";
      student.completedAt = completedAt;
      student.overallScore = calculateOverallScore(drive, student);
      student.result = "Pending";
      student.finalSelectionStatus = "Pending";
      await student.save();

      if (invitation) {
        invitation.codingScore = totalScore;
        invitation.codingStatus = "Completed";
        invitation.overallScore = student.overallScore;
        invitation.assessmentStatus = "Completed";
        invitation.completedAt = completedAt;
        invitation.result = student.result;
        invitation.finalSelectionStatus = student.finalSelectionStatus;
        await invitation.save();
      }
    }

    res.json({
      message: "Your assessment has been submitted successfully. Please check your registered email for recruitment updates.",
    });
  } catch (err) {
    console.error("[coding/submit] Error:", err);
    res.status(500).json({ error: err.message || "Server error" });
  }
});

// GET /api/coding/assessment/:driveId
router.get("/assessment/:driveId", requireStudent, async (req, res) => {
  try {
    const context = await loadAuthorizedCodingContext(req, res, req.params.driveId);
    if (!context) return;
    const { student, drive, invitation } = context;

    const company = await mongoose.model("Company").findById(drive.company);
    const codingResult = getCodingResult(student);

    if (student.codingStatus === "Completed" || codingResult?.status === "Completed") {
      return res.json({
        studentName: student.name,
        companyName: company?.companyName || "Company",
        driveName: drive.driveName,
        driveId: drive._id.toString(),
        examDate: drive.examDate,
        examTime: drive.examTime,
        durationMinutes: drive.durationMinutes,
        codingDurationMinutes: Number(drive.codingConfig?.timeLimitMinutes || drive.codingDurationMinutes || 45),
        allowedLanguages: getDriveAllowedLanguages(drive),
        assessmentStatus: student.assessmentStatus,
        codingStatus: "Completed",
        isCompleted: true,
      });
    }

    const { codingDurationMinutes, codingStartedAt, examStartAt, examEndAt, sessionEndAt } =
      getCodingAssessmentWindow(student, drive, invitation);

    res.json({
      studentName: student.name,
      companyName: company?.companyName || "Company",
      driveName: drive.driveName,
      driveId: drive._id.toString(),
      examDate: drive.examDate,
      examTime: drive.examTime,
      durationMinutes: drive.durationMinutes,
      codingDurationMinutes,
      allowedLanguages: getDriveAllowedLanguages(drive),
      assessmentStatus: student.assessmentStatus,
      codingStatus: student.codingStatus,
      isCompleted: false,
      currentRound: "Coding",
      startedAt: codingStartedAt ? new Date(codingStartedAt).toISOString() : undefined,
      examStartAt: examStartAt ? new Date(examStartAt).toISOString() : undefined,
      examEndAt: examEndAt ? new Date(examEndAt).toISOString() : undefined,
      codingExpiresAt: sessionEndAt?.toISOString(),
      savedSolutions: student.codingDrafts?.solutions || [],
    });
  } catch (err) {
    console.error("[coding/assessment] Error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/assessment/:driveId/start", requireStudent, async (req, res) => {
  try {
    const context = await loadAuthorizedCodingContext(req, res, req.params.driveId);
    if (!context) return;
    const { student, drive, invitation } = context;

    if (student.codingStatus === "Completed" || getCodingResult(student)?.status === "Completed") {
      return res.status(409).json({ error: "Coding assessment has already been submitted" });
    }

    let activeCodingResult = getCodingResult(student);
    if (!activeCodingResult) {
      activeCodingResult = { roundName: "Coding", status: "In Progress", startedAt: new Date() };
      student.roundResults.push(activeCodingResult);
    } else {
      activeCodingResult.status = "In Progress";
      activeCodingResult.startedAt = activeCodingResult.startedAt || new Date();
    }

    student.currentRound = "Coding";
    student.codingStatus = "In Progress";
    student.codingStartedAt = student.codingStartedAt || activeCodingResult.startedAt;

    const sessionEndAt = new Date(
      new Date(student.codingStartedAt).getTime() +
      Number(drive.codingConfig?.timeLimitMinutes || drive.codingDurationMinutes || 45) * 60000,
    );
    student.codingExpiresAt = sessionEndAt;
    await student.save();

    const { codingDurationMinutes, codingStartedAt, examStartAt, examEndAt } =
      getCodingAssessmentWindow(student, drive, invitation);
    res.json({
      message: "Coding assessment started",
      studentName: student.name,
      companyName: (await mongoose.model("Company").findById(drive.company))?.companyName || "Company",
      driveName: drive.driveName,
      driveId: drive._id.toString(),
      examDate: drive.examDate,
      examTime: drive.examTime,
      durationMinutes: drive.durationMinutes,
      codingDurationMinutes,
      allowedLanguages: getDriveAllowedLanguages(drive),
      assessmentStatus: student.assessmentStatus,
      codingStatus: student.codingStatus,
      isCompleted: false,
      currentRound: "Coding",
      startedAt: new Date(codingStartedAt).toISOString(),
      examStartAt: examStartAt ? new Date(examStartAt).toISOString() : undefined,
      examEndAt: examEndAt ? new Date(examEndAt).toISOString() : undefined,
      codingExpiresAt: student.codingExpiresAt.toISOString(),
      savedSolutions: student.codingDrafts?.solutions || [],
    });
  } catch (err) {
    console.error("[coding/assessment/start] Error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
