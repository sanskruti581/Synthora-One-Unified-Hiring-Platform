import mongoose from "mongoose";

const simulationRoundSchema = new mongoose.Schema({
  roundName: { type: String, required: true },
  status: { type: String, enum: ["Attempted"], default: "Attempted" },
  score: { type: Number, required: true },
  maxScore: { type: Number, required: true },
  cutoff: { type: Number, required: true },
  passed: { type: Boolean, required: true },
  statusLabel: { type: String, default: "Simulated" },
  answers: { type: [mongoose.Schema.Types.Mixed], default: [] },
  evaluationStatus: { type: String, default: "Simulated" },
  attemptedAt: { type: Date, required: true },
});

const simulationRecordSchema = new mongoose.Schema({
  drive: { type: mongoose.Schema.Types.ObjectId, ref: "HiringDrive", required: true, index: true },
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
  isSimulated: { type: Boolean, required: true, default: true, immutable: true },
  rounds: { type: [simulationRoundSchema], default: [] },
  finalStatus: { type: String, enum: ["Pass", "Fail"], required: true },
}, { timestamps: true });

simulationRecordSchema.index({ drive: 1, student: 1 }, { unique: true });

export default mongoose.model("SimulationRecord", simulationRecordSchema);
