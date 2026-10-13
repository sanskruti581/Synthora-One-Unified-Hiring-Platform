import mongoose from "mongoose";
import { DEFAULT_HR_INTERVIEW_CONFIG, HR_QUESTION_CATEGORIES } from "../utils/hrInterviewConfig.js";

const hiringDriveSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
    driveName: { type: String, required: true, trim: true },
    collegeName: { type: String, default: "", trim: true },
    driveType: { type: String, default: "", trim: true },
    location: { type: String, default: "", trim: true },
    totalStudents: { type: Number, default: 0, min: 0 },
    jobRole: { type: String, required: true, trim: true },
    jobDescriptionFile: {
      originalName: String,
      mimeType: String,
      size: Number,
      data: Buffer,
    },
    jobDescriptionText: { type: String, default: "" },
    requiredSkills: [{ type: String, trim: true }],
    studentFile: {
      originalName: String,
      mimeType: String,
      size: Number,
      data: Buffer,
    },
    examDate: { type: String, required: true },
    examTime: { type: String, required: true },
    timeZone: { type: String, default: "Asia/Kolkata" },
    examEndTime: { type: String },
    examEndDate: { type: String },
    windowDurationHours: { type: Number, default: 6 },
    durationMinutes: { type: Number, required: true },
    rounds: [{ type: String, enum: ["Aptitude", "Technical Oral", "Coding", "HR Interview", "HR"] }],
    roundDefinitions: [{
      name: { type: String, required: true },
      displayName: { type: String, required: true },
      maxMarks: { type: Number, required: true },
      questionCount: { type: Number, default: 0 },
      categories: [{ type: String }],
      topics: [{ type: String }],
      questions: [{
        question: { type: String, required: true },
        category: { type: String, required: true },
        marks: { type: Number, default: 0 },
      }],
    }],
    aptitudeCutoff: { type: Number, required: true },
    technicalOralCutoff: { type: Number, default: 60 },
    technicalOralDurationMinutes: { type: Number, default: 20 },
    technicalOralWindowHours: { type: Number, default: 4 },
    hrInterviewConfig: {
      questionCategories: {
        type: [{ type: String, enum: HR_QUESTION_CATEGORIES }],
        default: DEFAULT_HR_INTERVIEW_CONFIG.questionCategories,
      },
      numberOfQuestions: { type: Number, min: 1, max: 20, default: DEFAULT_HR_INTERVIEW_CONFIG.numberOfQuestions },
      difficulty: { type: String, enum: ["Easy", "Medium", "Hard"], default: DEFAULT_HR_INTERVIEW_CONFIG.difficulty },
      includeTechnicalQuestions: { type: Boolean, default: DEFAULT_HR_INTERVIEW_CONFIG.includeTechnicalQuestions },
      includeBehaviouralQuestions: { type: Boolean, default: DEFAULT_HR_INTERVIEW_CONFIG.includeBehaviouralQuestions },
    },
    hrCutoff: { type: Number, default: 60 },
    hrDurationMinutes: { type: Number, default: 25 },
    hrWindowHours: { type: Number, default: 4 },
    lastRegistrationDate: { type: String, required: false },
    status: { type: String, default: "Scheduled" },
    codingCutoff: { type: Number, default: 0 },
    codingDurationMinutes: { type: Number, default: 45 },
    codingWindowDurationHours: { type: Number, default: 6 },
    codingConfig: {
      enabled: { type: Boolean, default: false },
      allowedLanguages: {
        type: [String],
        default: ["javascript", "python", "java", "c", "cpp"],
      },
      timeLimitMinutes: { type: Number, default: 45 },
      maxMarks: { type: Number, default: 10 },
    },
    scoringWeights: {
      aptitude: { type: Number, default: 25 },
      coding: { type: Number, default: 30 },
      technical: { type: Number, default: 25 },
      hr: { type: Number, default: 20 },
    },
  },
  { timestamps: true },
);

export default mongoose.model("HiringDrive", hiringDriveSchema);
