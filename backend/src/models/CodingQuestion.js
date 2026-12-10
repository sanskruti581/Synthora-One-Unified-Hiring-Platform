import mongoose from "mongoose";

const testCaseSchema = new mongoose.Schema(
  {
    input: { type: String, default: "" },
    expectedOutput: { type: String, default: "" },
    isHidden: { type: Boolean, default: false },
    weightage: { type: Number, default: 0 },
  },
  { _id: true }
);

const codingQuestionSchema = new mongoose.Schema(
  {
    drive: { type: mongoose.Schema.Types.ObjectId, ref: "HiringDrive", index: true, default: null },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", default: null },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    difficulty: { type: String, enum: ["Easy", "Medium", "Hard"], default: "Medium" },
    problemStatement: { type: String, default: "" },
    description: { type: String, default: "" },
    instructions: { type: String, default: "" },
    inputFormat: { type: String, default: "" },
    outputFormat: { type: String, default: "" },
    constraints: [{ type: String }],
    sampleInput: { type: String, default: "" },
    sampleOutput: { type: String, default: "" },
    sampleExplanation: { type: String, default: "" },
    examples: [
      {
        input: String,
        output: String,
        explanation: String,
      },
    ],
    allowedLanguages: {
      type: [String],
      default: ["javascript", "python", "java", "c", "cpp"],
    },
    starterCode: {
      javascript: String,
      python: String,
      java: String,
      c: String,
      cpp: String,
    },
    functionSignature: {
      name: { type: String, trim: true, default: "" },
      returnType: { type: String, trim: true, default: "" },
      parameters: [
        {
          name: { type: String, trim: true, default: "" },
          type: { type: String, trim: true, default: "" },
        },
      ],
    },
    testCases: [testCaseSchema],
    marks: { type: Number, default: 10 },
    timeLimit: { type: Number, default: 2000 }, // execution timeout per test case in ms
    roundTimeLimitMinutes: { type: Number, default: 45 },
    memoryLimit: { type: Number, default: 256 }, // MB
  },
  { timestamps: true }
);

codingQuestionSchema.index({ drive: 1, slug: 1 }, { unique: true });

export default mongoose.model("CodingQuestion", codingQuestionSchema);
