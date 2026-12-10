import { Router } from "express";
import mongoose from "mongoose";
import { requireCompany } from "../middleware/auth.js";
import Student from "../models/Student.js";
import HiringDrive from "../models/HiringDrive.js";
import ProctoringEvent from "../models/ProctoringEvent.js";
import { getProctoringSnapshotStream } from "../services/proctoringMedia.js";

const router = Router();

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
      .populate("reviewedBy", "hrName companyName email")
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
    await event.populate("reviewedBy", "hrName companyName email");
    res.json({ message: "Proctoring review saved", event });
  } catch (error) {
    res.status(500).json({ message: "Failed to save proctoring review", error: error.message });
  }
});

export default router;
