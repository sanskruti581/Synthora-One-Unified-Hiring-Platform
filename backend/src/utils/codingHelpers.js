export const ALLOWED_CODING_LANGUAGES = ["c", "cpp", "java", "python", "javascript"];

export const DEFAULT_STARTER_CODES = {
  javascript: `const fs = require('fs');\n\nfunction solve(input) {\n  // Write your solution here\n}\n\nconst raw = fs.readFileSync(0, 'utf8').trim();\nsolve(raw);\n`,
  python: `import sys\n\ndef solve():\n    raw = sys.stdin.read().strip()\n    # Write your solution here\n\nif __name__ == '__main__':\n    solve()\n`,
  java: `import java.util.*;\n\npublic class Solution {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Write your solution here\n    }\n}\n`,
  c: `#include <stdio.h>\n\nint main() {\n    // Write your solution here\n    return 0;\n}\n`,
  cpp: `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    // Write your solution here\n    return 0;\n}\n`,
};

export function slugifyTitle(title, index = 0) {
  const base = String(title || "coding-question")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${base || "question"}-${index + 1}`;
}

export function normalizeAllowedLanguages(langs) {
  if (!Array.isArray(langs)) return [...ALLOWED_CODING_LANGUAGES];
  const filtered = langs
    .map((l) => String(l || "").toLowerCase().trim())
    .filter((l) => ALLOWED_CODING_LANGUAGES.includes(l));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : [];
}

export function normalizeConstraints(constraints) {
  if (Array.isArray(constraints)) {
    return constraints.map((c) => String(c || "").trim()).filter(Boolean);
  }
  if (typeof constraints === "string") {
    return constraints
      .split(/\r?\n/)
      .map((c) => c.trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeCodingQuestionInput(raw, index = 0, driveAllowedLanguages = null) {
  const title = String(raw?.title || "").trim();
  const problemStatement = String(raw?.problemStatement || raw?.description || "").trim();
  const instructions = String(raw?.instructions || raw?.description || "").trim();
  const description = String(raw?.description || raw?.problemStatement || "").trim();
  const inputFormat = String(raw?.inputFormat || "").trim();
  const outputFormat = String(raw?.outputFormat || "").trim();
  const constraints = normalizeConstraints(raw?.constraints);
  const sampleInput = String(raw?.sampleInput ?? raw?.examples?.[0]?.input ?? "");
  const sampleOutput = String(raw?.sampleOutput ?? raw?.examples?.[0]?.output ?? "");
  const sampleExplanation = String(raw?.sampleExplanation ?? raw?.examples?.[0]?.explanation ?? "").trim();

  const questionLangs = normalizeAllowedLanguages(raw?.allowedLanguages);
  const fallbackLangs = normalizeAllowedLanguages(driveAllowedLanguages);
  const allowedLanguages = questionLangs.length > 0 ? questionLangs : fallbackLangs;

  const marks = Number(raw?.marks);
  const timeLimitSeconds = Number(raw?.timeLimitSeconds);
  const timeLimitMs = Number(raw?.timeLimit);
  const timeLimit = Number.isFinite(timeLimitMs) && timeLimitMs > 0
    ? (timeLimitMs <= 30 ? timeLimitMs * 1000 : timeLimitMs)
    : Number.isFinite(timeLimitSeconds) && timeLimitSeconds > 0
      ? timeLimitSeconds * 1000
      : 2000;

  const testCases = Array.isArray(raw?.testCases)
    ? raw.testCases.map((tc) => ({
        input: String(tc?.input ?? ""),
        expectedOutput: String(tc?.expectedOutput ?? ""),
        isHidden: Boolean(tc?.isHidden),
        weightage: Number.isFinite(Number(tc?.weightage)) ? Math.max(0, Number(tc.weightage)) : 0,
      }))
    : [];

  const examples = Array.isArray(raw?.examples) && raw.examples.length > 0
    ? raw.examples
    : (sampleInput || sampleOutput || sampleExplanation)
      ? [{ input: sampleInput, output: sampleOutput, explanation: sampleExplanation }]
      : [];

  const starterCode = {
    javascript: raw?.starterCode?.javascript || DEFAULT_STARTER_CODES.javascript,
    python: raw?.starterCode?.python || DEFAULT_STARTER_CODES.python,
    java: raw?.starterCode?.java || DEFAULT_STARTER_CODES.java,
    c: raw?.starterCode?.c || DEFAULT_STARTER_CODES.c,
    cpp: raw?.starterCode?.cpp || DEFAULT_STARTER_CODES.cpp,
  };

  const functionName = String(raw?.functionSignature?.name || "").trim();
  const returnType = String(raw?.functionSignature?.returnType || "").trim();
  const parameters = Array.isArray(raw?.functionSignature?.parameters)
    ? raw.functionSignature.parameters
        .map((parameter) => ({
          name: String(parameter?.name || "").trim(),
          type: String(parameter?.type || "").trim(),
        }))
        .filter((parameter) => parameter.name && parameter.type)
    : [];
  const functionSignature = functionName
    ? { name: functionName, returnType, parameters }
    : { name: "", returnType: "", parameters: [] };

  return {
    title,
    slug: slugifyTitle(title, index),
    difficulty: ["Easy", "Medium", "Hard"].includes(raw?.difficulty) ? raw.difficulty : "Medium",
    problemStatement,
    description: description || problemStatement,
    instructions,
    inputFormat,
    outputFormat,
    constraints,
    sampleInput,
    sampleOutput,
    sampleExplanation,
    examples,
    allowedLanguages,
    starterCode,
    functionSignature,
    testCases,
    marks: Number.isFinite(marks) && marks > 0 ? marks : 10,
    timeLimit,
    memoryLimit: Number(raw?.memoryLimit) || 256,
  };
}

export function validateCodingConfiguration({ codingQuestions = [], codingConfig = {} }) {
  if (!Array.isArray(codingQuestions) || codingQuestions.length === 0) {
    return "At least one coding question is required when the Coding Round is enabled.";
  }

  const timeLimitMinutes = Number(codingConfig?.timeLimitMinutes ?? codingConfig?.codingDurationMinutes ?? 45);
  if (!Number.isFinite(timeLimitMinutes) || timeLimitMinutes < 5) {
    return "Coding round time limit must be at least 5 minutes.";
  }

  for (let i = 0; i < codingQuestions.length; i++) {
    const q = codingQuestions[i];
    const label = `Coding Question ${i + 1}`;
    if (!q.title) return `${label}: Coding question title is required.`;
    if (!q.problemStatement && !q.description) return `${label}: Problem statement is required.`;
    if (!q.inputFormat) return `${label}: Input format is required.`;
    if (!q.outputFormat) return `${label}: Output format is required.`;
    if (!Array.isArray(q.constraints) || q.constraints.length === 0) return `${label}: At least one constraint is required.`;
    if (!q.sampleOutput) return `${label}: Sample output is required.`;
    if (!Array.isArray(q.allowedLanguages) || q.allowedLanguages.length === 0) {
      return `${label}: Select at least one allowed programming language.`;
    }
    if (!Number.isFinite(Number(q.marks)) || Number(q.marks) <= 0) {
      return `${label}: Maximum marks must be greater than 0.`;
    }
    if (!Array.isArray(q.testCases) || q.testCases.length === 0) {
      return `${label}: Add at least one test case.`;
    }
    for (let j = 0; j < q.testCases.length; j++) {
      const tc = q.testCases[j];
      if (!String(tc.expectedOutput ?? "").trim()) {
        return `${label}, Test Case ${j + 1}: Expected output is required.`;
      }
    }
  }

  return null;
}

export function computeQuestionScore(question, execResults) {
  const maxMarks = Number(question.marks || 10);
  const testCases = Array.isArray(question.testCases) ? question.testCases : [];
  if (testCases.length === 0 || !Array.isArray(execResults) || execResults.length === 0) {
    return 0;
  }

  const totalWeightage = testCases.reduce((sum, tc) => sum + (Number(tc.weightage) > 0 ? Number(tc.weightage) : 0), 0);

  if (totalWeightage > 0) {
    let earnedWeight = 0;
    testCases.forEach((tc, idx) => {
      const weight = Number(tc.weightage) > 0 ? Number(tc.weightage) : 0;
      if (execResults[idx]?.passed) {
        earnedWeight += weight;
      }
    });
    return Math.round(((earnedWeight / totalWeightage) * maxMarks) * 100) / 100;
  }

  const passedCount = execResults.filter((r) => r.passed).length;
  return Math.round(((passedCount / testCases.length) * maxMarks) * 100) / 100;
}

