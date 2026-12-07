import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { requireStudent, requireCompany } from "../middleware/auth.js";
import Student from "../models/Student.js";
import HiringDrive from "../models/HiringDrive.js";
import ProctoringEvent from "../models/ProctoringEvent.js";
import { normalizeRoundName } from "../utils/roundUtils.js";
import { getProctoringSnapshotStream, saveProctoringSnapshot } from "../services/proctoringMedia.js";
import { getProctoringConfig } from "../config/proctoring.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});
const EVENT_TYPES = new Set([
  "FACE_NOT_VISIBLE", "MULTIPLE_PERSON_DETECTED", "FACE_COVERED", "CANDIDATE_LEFT_CAMERA",
  "CAMERA_BLOCKED", "LOW_LIGHT", "LOOKING_AWAY", "PHONE_DETECTED", "ADDITIONAL_PERSON",
  "TAB_SWITCH", "WINDOW_BLUR", "FULLSCREEN_EXIT", "COPY_ACTION", "PASTE_ACTION",
  "CUT_ACTION", "POLICY_EVENT",
]);
const LEGACY_EVENT_TYPES = {
  face: "FACE_NOT_VISIBLE",
  "tab-switch": "TAB_SWITCH",
  "window-blur": "WINDOW_BLUR",
  fullscreen: "FULLSCREEN_EXIT",
  "copy-paste": "COPY_ACTION",
  device: "POLICY_EVENT",
  policy: "POLICY_EVENT",
};

function normalizeEventType(value) {
  const raw = String(value || "").trim();
  const canonical = LEGACY_EVENT_TYPES[raw.toLowerCase()] || raw.toUpperCase().replace(/-/g, "_");
  return EVENT_TYPES.has(canonical) ? canonical : null;
}

function parseEventPayload(req) {
  if (typeof req.body?.event === "string") {
    try {
      return JSON.parse(req.body.event);
    } catch {
      return null;
    }
  }
  return req.body || {};
}

function resolveRoundName(rawRound, student) {
  const normalized = normalizeRoundName(rawRound || student?.currentRound || "Aptitude");
  return ["Aptitude", "Coding", "Technical Oral", "HR"].includes(normalized) ? normalized : "Unknown";
}

function uploadSnapshot(req, res, next) {
  upload.single("snapshot")(req, res, (error) => {
    if (error) {
      const status = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ message: "Snapshot upload failed", error: error.message });
    }
    next();
  });
}

async function getCompanyDriveIds(companyId) {
  const drives = await HiringDrive.find({ company: companyId }).select("_id").lean();
  return drives.map((drive) => drive._id);
}

function serializeEvent(event) {
  const student = event.student && typeof event.student === "object" ? event.student : null;
  return {
    ...event,
    assessmentId: event.drive,
    candidateId: student?._id || event.student,
    candidateName: student?.name || "",
    candidateEmail: student?.email || "",
    snapshotUrl: event.snapshotId ? `/api/proctoring/snapshot/${event._id}` : null,
  };
}

router.get("/config", requireStudent, (_req, res) => {
  res.json(getProctoringConfig());
});

router.get("/status/:round", requireStudent, async (req, res) => {
  try {
    const student = await Student.findById(req.studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    const round = resolveRoundName(req.params.round, student);
    const roundViolationCount = await ProctoringEvent.countDocuments({
      student: student._id,
      drive: student.drive,
      round,
    });
    const recentEvents = await ProctoringEvent.find({ student: student._id, drive: student.drive, round })
      .sort({ occurredAt: -1 })
      .limit(10)
      .lean();

    res.json({
      round,
      eventCount: roundViolationCount,
      recentEvents,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring status", error: error.message });
  }
});

async function createProctoringEvent(req, res) {
  try {
    const student = await Student.findById(req.studentId);
    if (!student) return res.status(404).json({ message: "Student not found" });

    const payload = parseEventPayload(req);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return res.status(400).json({ message: "Event payload must be valid JSON" });
    }

    const eventType = normalizeEventType(payload.eventType);
    if (!eventType) return res.status(400).json({ message: "Unsupported proctoring event type" });
    if (req.file && !["image/jpeg", "image/png"].includes(req.file.mimetype)) {
      return res.status(415).json({ message: "Snapshots must be JPEG or PNG images" });
    }

    const round = resolveRoundName(payload.round || payload.metadata?.round, student);
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) return res.status(400).json({ message: "Event timestamp is invalid" });

    const duplicate = await ProctoringEvent.findOne({
      student: student._id,
      drive: student.drive,
      round,
      eventType,
      occurredAt: { $gte: new Date(occurredAt.getTime() - 1500), $lte: occurredAt },
    }).lean();
    if (duplicate) {
      return res.status(200).json({ message: "Duplicate event ignored", deduplicated: true, event: duplicate });
    }

    const severity = ["low", "medium", "high"].includes(payload.severity) ? payload.severity : "medium";
    const confidence = Number(payload.confidence);
    const event = await ProctoringEvent.create({
      student: student._id,
      drive: student.drive,
      round,
      eventType,
      severity,
      confidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 1 ? confidence : null,
      message: String(payload.message || eventType).slice(0, 500),
      roundViolationCount: 0,
      actionTaken: "logged",
      metadata: payload.metadata && typeof payload.metadata === "object" && !Array.isArray(payload.metadata)
        ? payload.metadata
        : {},
      occurredAt,
    });

    if (req.file) {
      try {
        const snapshotId = await saveProctoringSnapshot(req.file, event._id);
        event.snapshotId = snapshotId;
        event.snapshotExpiresAt = new Date(Date.now() + getProctoringConfig().snapshotRetentionDays * 86400000);
        await event.save();
      } catch (error) {
        console.error("[proctoring] Snapshot persistence failed:", error.message);
        return res.status(500).json({ message: "Event was recorded, but its snapshot could not be stored" });
      }
    }

    res.status(201).json({
      message: "Integrity flag recorded for recruiter review",
      actionTaken: "logged",
      event: serializeEvent(event.toObject()),
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to log proctoring event", error: error.message });
  }
}

router.post("/event", requireStudent, uploadSnapshot, createProctoringEvent);
router.post("/events", requireStudent, uploadSnapshot, createProctoringEvent);

router.get("/events", requireCompany, async (req, res) => {
  try {
    const driveIds = await getCompanyDriveIds(req.companyId);
    const events = await ProctoringEvent.find({ drive: { $in: driveIds } })
      .populate("student", "name email")
      .sort({ occurredAt: -1 })
      .lean();
    res.json(events.map(serializeEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring events", error: error.message });
  }
});

router.get("/events/:candidate", requireCompany, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.candidate)) {
      return res.status(400).json({ message: "Invalid candidate ID" });
    }
    const student = await Student.findOne({ _id: req.params.candidate, company: req.companyId }).select("_id drive");
    if (!student) return res.status(404).json({ message: "Candidate not found" });

    const events = await ProctoringEvent.find({ student: student._id, drive: student.drive })
      .populate("student", "name email")
      .sort({ occurredAt: -1 })
      .lean();
    res.json(events.map(serializeEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load candidate proctoring events", error: error.message });
  }
});

router.get("/report/:assessment", requireCompany, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.assessment)) {
      return res.status(400).json({ message: "Invalid assessment ID" });
    }
    const drive = await HiringDrive.findOne({ _id: req.params.assessment, company: req.companyId }).select("_id driveName");
    if (!drive) return res.status(404).json({ message: "Assessment not found" });

    const events = await ProctoringEvent.find({ drive: drive._id })
      .populate("student", "name email")
      .sort({ occurredAt: -1 })
      .lean();
    const serialized = events.map(serializeEvent);
    const counts = serialized.reduce((summary, event) => {
      summary.total += 1;
      summary[event.eventType] = (summary[event.eventType] || 0) + 1;
      return summary;
    }, { total: 0 });

    res.json({ assessmentId: drive._id, driveName: drive.driveName, summary: counts, events: serialized });
  } catch (error) {
    res.status(500).json({ message: "Failed to load proctoring report", error: error.message });
  }
});

router.get("/snapshot/:eventId", requireCompany, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.eventId)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }
    const event = await ProctoringEvent.findById(req.params.eventId).select("drive snapshotId snapshotExpiresAt");
    if (!event?.snapshotId || (event.snapshotExpiresAt && event.snapshotExpiresAt <= new Date())) {
      return res.status(404).json({ message: "Snapshot not found or expired" });
    }
    const drive = await HiringDrive.findOne({ _id: event.drive, company: req.companyId }).select("_id");
    if (!drive) return res.status(404).json({ message: "Snapshot not found" });

    const snapshot = await getProctoringSnapshotStream(event.snapshotId);
    res.setHeader("Content-Type", snapshot.contentType);
    res.setHeader("Cache-Control", "private, no-store");
    snapshot.stream.on("error", () => {
      if (!res.headersSent) res.status(404).end();
    });
    snapshot.stream.pipe(res);
  } catch (error) {
    res.status(404).json({ message: "Snapshot not found" });
  }
});

router.patch("/review", requireCompany, async (req, res) => {
  try {
    const { eventId, status, reviewNotes } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(eventId)) return res.status(400).json({ message: "Invalid event ID" });
    if (!["pending", "reviewed", "dismissed"].includes(status)) {
      return res.status(400).json({ message: "Review status must be pending, reviewed, or dismissed" });
    }
    if (typeof reviewNotes !== "undefined" && typeof reviewNotes !== "string") {
      return res.status(400).json({ message: "Review notes must be text" });
    }

    const event = await ProctoringEvent.findById(eventId);
    if (!event) return res.status(404).json({ message: "Proctoring event not found" });
    const drive = await HiringDrive.findOne({ _id: event.drive, company: req.companyId }).select("_id");
    if (!drive) return res.status(404).json({ message: "Proctoring event not found" });

    event.status = status;
    event.reviewedBy = status === "pending" ? null : req.companyId;
    event.reviewNotes = String(reviewNotes || "").trim().slice(0, 2000);
    await event.save();
    res.json({ message: "Proctoring review saved", event });
  } catch (error) {
    res.status(500).json({ message: "Failed to save proctoring review", error: error.message });
  }
});

export default router;
