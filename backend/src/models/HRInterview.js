import mongoose from "mongoose";

const hrTurnSchema = new mongoose.Schema({
  questionNumber: { type: Number, required: true },
  competencyArea: { type: String, default: "General HR" },
  question: { type: String, required: true },
  spokenAnswer: { type: String, default: "" },
  score: { type: Number, min: 0, max: 10, default: null },
  relevance: { type: Number, min: 0, max: 10, default: null },
  communicationClarity: { type: Number, min: 0, max: 10, default: null },
  confidence: { type: Number, min: 0, max: 10, default: null },
  professionalAttitude: { type: Number, min: 0, max: 10, default: null },
  problemSolving: { type: Number, min: 0, max: 10, default: null },
  teamworkAdaptability: { type: Number, min: 0, max: 10, default: null },
  roleAlignment: { type: Number, min: 0, max: 10, default: null },
  feedback: { type: String, default: "" },
  isSatisfactory: { type: Boolean, default: false },
  answeredAt: { type: Date },
});

const hrInterviewSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },
    driveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "HiringDrive",
      required: true,
      index: true,
    },
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    jobRole: { type: String, required: true },
    status: {
      type: String,
      enum: ["In Progress", "Completed", "Terminated"],
      default: "In Progress",
    },
    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date },
    currentQuestionIndex: { type: Number, default: 0 },
    maxQuestions: { type: Number, default: 8 },
    overallScore: { type: Number, min: 0, max: 100, default: null },
    overallFeedback: { type: String, default: "" },
    communicationAssessment: { type: String, default: "" },
    strengths: { type: [String], default: [] },
    areasForImprovement: { type: [String], default: [] },
    terminationReason: { type: String, default: "" },
    relevanceAvg: { type: Number, default: null },
    communicationClarityAvg: { type: Number, default: null },
    confidenceAvg: { type: Number, default: null },
    professionalAttitudeAvg: { type: Number, default: null },
    problemSolvingAvg: { type: Number, default: null },
    teamworkAdaptabilityAvg: { type: Number, default: null },
    roleAlignmentAvg: { type: Number, default: null },
    questions: [hrTurnSchema],
  },
  { timestamps: true }
);

hrInterviewSchema.index({ studentId: 1, driveId: 1 });

export default mongoose.model("HRInterview", hrInterviewSchema);

