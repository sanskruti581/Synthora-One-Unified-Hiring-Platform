import { Router } from "express";
import { requireStudent, requireCompany } from "../middleware/auth.js";
import Student from "../models/Student.js";
import HiringDrive from "../models/HiringDrive.js";
import ProctoringEvent from "../models/ProctoringEvent.js";
import Invitation from "../models/Invitation.js";
import { normalizeRoundName } from "../utils/roundUtils.js";

const router = Router();
const MAX_ALLOWED_VIOLATIONS = 2;
const TERMINATION_THRESHOLD = 3;

function resolveRoundName(rawRound, student) {
  const candidate = rawRound || student?.currentRound || "Aptitude";
  const normalized = normalizeRoundName(candidate);
  if (["Aptitude", "Coding", "Technical Oral", "HR"].includes(normalized)) {
    return normalized;
  }
  return "Unknown";
}

function getRoundViolationCount(student, round) {
  if (!student?.roundViolations) return 0;
  if (student.roundViolations instanceof Map) {
    return Number(student.roundViolations.get(round) || 0);
  }
  return Number(student.roundViolations[round] || 0);
}

function setRoundViolationCount(student, round, count) {
  if (!student.roundViolations || !(student.roundViolations instanceof Map)) {
    student.roundViolations = new Map(Object.entries(student.roundViolations || {}));
  }
  student.roundViolations.set(round, count);
}

router.get("/status/:round", requireStudent, async (req, res) => {
  try {
    const student = await Student.findById(req.studentId);
    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const round = resolveRoundName(req.params.round, student);
    const count = getRoundViolationCount(student, round);
    const isDisqualified =
      (student.disqualifiedRounds || []).map(normalizeRoundName).includes(round) ||
      count >= TERMINATION_THRESHOLD;

    const recentEvents = await ProctoringEvent.find({
      student: student._id,
      drive: student.drive,
      round,
    })
      .sort({ occurredAt: -1 })
      .limit(10)
      .lean();

    res.json({
      round,
      roundViolationCount: count,
      maxAllowedViolations: MAX_ALLOWED_VIOLATIONS,
      terminationThreshold: TERMINATION_THRESHOLD,
      isDisqualified,
      recentEvents,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring status", error: error.message });
  }
});

router.post("/events", requireStudent, async (req, res) => {
  try {
    const student = await Student.findById(req.studentId);

    if (!student) {
      return res.status(404).json({ message: "Student not found" });
    }

    const payload = req.body || {};
    const round = resolveRoundName(payload.round || payload.metadata?.round, student);
    const eventType = String(payload.eventType || "unknown");
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : new Date();

    // Backend deduplication guard: ignore identical or simultaneous screen/focus event within 1.5s
    const dedupeSince = new Date(occurredAt.getTime() - 1500);
    const isFocusOrFullscreen = ["tab-switch", "window-blur", "fullscreen", "policy"].includes(eventType);
    const recentDuplicate = await ProctoringEvent.findOne({
      student: student._id,
      drive: student.drive,
      round,
      occurredAt: { $gte: dedupeSince },
      ...(isFocusOrFullscreen
        ? { eventType: { $in: ["tab-switch", "window-blur", "fullscreen", "policy"] } }
        : { eventType }),
    }).lean();

    if (recentDuplicate) {
      const currentCount = getRoundViolationCount(student, round);
      return res.status(200).json({
        message: "Duplicate rapid event ignored",
        deduplicated: true,
        event: recentDuplicate,
        round,
        roundViolationCount: currentCount,
        maxAllowedViolations: MAX_ALLOWED_VIOLATIONS,
        actionTaken: recentDuplicate.actionTaken || "warning",
        shouldTerminate: currentCount >= TERMINATION_THRESHOLD,
      });
    }

    // Only count screen/policy/focus/device/face violations toward round violation limit
    const currentCount = getRoundViolationCount(student, round);
    const nextCount = currentCount + 1;
    setRoundViolationCount(student, round, nextCount);

    let actionTaken = "warning";
    let warningMessage = `Warning (1/${MAX_ALLOWED_VIOLATIONS}) in ${round} Round: ${payload.message || "Screen violation recorded."}`;

    if (nextCount === 2) {
      actionTaken = "final-warning";
      warningMessage = `Final Warning (2/${MAX_ALLOWED_VIOLATIONS}) in ${round} Round: One more violation will terminate and disqualify this round.`;
    } else if (nextCount >= TERMINATION_THRESHOLD) {
      actionTaken = "terminated";
      warningMessage = `Maximum violation limit reached (${nextCount}/${MAX_ALLOWED_VIOLATIONS}) in ${round} Round. Assessment terminated.`;
      if (!student.disqualifiedRounds.map(normalizeRoundName).includes(round)) {
        student.disqualifiedRounds.push(round);
      }
      student.disqualificationReason = `Exceeded maximum screen violations (${nextCount}) during ${round} Round`;
      student.result = "Rejected";
      student.assessmentStatus = "Completed";
      student.completedAt = student.completedAt || new Date();

      await Invitation.findOneAndUpdate(
        { student: student._id, drive: student.drive },
        { result: "Rejected", assessmentStatus: "Completed", completedAt: student.completedAt }
      );
    }

    await student.save();

    const event = await ProctoringEvent.create({
      student: student._id,
      drive: student.drive,
      round,
      eventType,
      severity: nextCount >= 2 ? "high" : (payload.severity || "medium"),
      message: payload.message || "Proctoring event logged",
      roundViolationCount: nextCount,
      actionTaken,
      metadata: { ...(payload.metadata || {}), round },
      occurredAt,
    });

    res.status(201).json({
      message: warningMessage,
      event,
      round,
      roundViolationCount: nextCount,
      maxAllowedViolations: MAX_ALLOWED_VIOLATIONS,
      actionTaken,
      shouldTerminate: nextCount >= TERMINATION_THRESHOLD,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to log proctoring event", error: error.message });
  }
});

router.get("/events", requireCompany, async (req, res) => {
  try {
    const drives = await HiringDrive.find({ company: req.companyId }).select("_id");
    const driveIds = drives.map((d) => d._id);
    const events = await ProctoringEvent.find({ drive: { $in: driveIds } }).sort({ occurredAt: -1 }).lean();
    res.json(events);
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring events", error: error.message });
  }
});

router.get("/report/:driveId", requireCompany, async (req, res) => {
  try {
    const drive = await HiringDrive.findOne({ _id: req.params.driveId, company: req.companyId });

    if (!drive) {
      return res.status(404).json({ message: "Drive not found" });
    }

    const events = await ProctoringEvent.find({ drive: drive._id }).sort({ occurredAt: -1 }).lean();
    res.json({ driveId: drive._id, events });
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring report", error: error.message });
  }
});

export default router;
