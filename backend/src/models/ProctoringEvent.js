import mongoose from "mongoose";

const proctoringEventSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    drive: { type: mongoose.Schema.Types.ObjectId, ref: "HiringDrive", required: true },
    round: {
      type: String,
      enum: ["Aptitude", "Coding", "Technical Oral", "HR", "Unknown"],
      default: "Unknown",
      index: true,
    },
    eventType: { type: String, required: true },
    severity: { type: String, enum: ["low", "medium", "high"], default: "medium" },
    confidence: { type: Number, min: 0, max: 1, default: null },
    message: { type: String, required: true },
    roundViolationCount: { type: Number, default: 0 },
    actionTaken: {
      type: String,
      enum: ["warning", "final-warning", "terminated", "logged"],
      default: "logged",
    },
    snapshotId: { type: mongoose.Schema.Types.ObjectId, default: null },
    snapshotExpiresAt: { type: Date, default: null },
    status: { type: String, enum: ["pending", "reviewed", "dismissed"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null },
    reviewNotes: { type: String, default: "", maxlength: 2000 },
    metadata: { type: Object, default: {} },
    occurredAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 365 * 86400000) },
  },
  { timestamps: true },
);

proctoringEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
proctoringEventSchema.index({ drive: 1, student: 1, occurredAt: -1 });
proctoringEventSchema.index({ snapshotExpiresAt: 1 });

export default mongoose.model("ProctoringEvent", proctoringEventSchema);
