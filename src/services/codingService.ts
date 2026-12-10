import api from "./api";

export type CodingQuestion = {
  _id: string;
  drive?: string;
  title: string;
  slug: string;
  difficulty: "Easy" | "Medium" | "Hard";
  problemStatement?: string;
  description: string;
  instructions?: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints: string[];
  sampleInput?: string;
  sampleOutput?: string;
  sampleExplanation?: string;
  examples: { input: string; output: string; explanation?: string }[];
  allowedLanguages?: string[];
  starterCode: { javascript?: string; python?: string; java?: string; c?: string; cpp?: string };
  functionSignature?: {
    name?: string;
    returnType?: string;
    parameters?: { name: string; type: string }[];
  };
  testCases: { _id?: string; input: string; isHidden?: boolean; weightage?: number }[];
  publicTestCaseCount?: number;
  hiddenTestCaseCount?: number;
  totalTestCaseCount?: number;
  marks: number;
  timeLimit?: number;
};

export type TestResult = {
  caseNumber?: number;
  input: string;
  actualOutput: string;
  passed: boolean;
  error?: string;
  isHidden?: boolean;
};

export type RunCodeResponse = {
  results: TestResult[];
  passedCount: number;
  totalCount: number;
  hiddenPassedCount?: number;
  hiddenTotalCount?: number;
  overallPassedCount?: number;
  overallTotalCount?: number;
  compilationError?: string;
};

export type SubmitCodeResponse = {
  message: string;
};

export type CodingAssessmentData = {
  studentName: string;
  companyName: string;
  driveName: string;
  driveId: string;
  examDate: string;
  examTime: string;
  durationMinutes: number;
  codingDurationMinutes: number;
  allowedLanguages?: string[];
  codingCutoff?: number;
  assessmentStatus: string;
  codingStatus?: string;
  isCompleted?: boolean;
  currentRound: string;
  startedAt?: string;
  examStartAt?: string;
  examEndAt?: string;
  codingExpiresAt?: string;
  savedSolutions?: { questionId: string; language: string; sourceCode: string }[];
  roundViolationCount?: number;
  maxAllowedViolations?: number;
};

export async function getCodingAssessment(driveId: string) {
  return api.get<CodingAssessmentData>(`/coding/assessment/${driveId}`);
}

export async function startCodingAssessment(driveId: string) {
  return api.post<CodingAssessmentData & { message: string }>(`/coding/assessment/${driveId}/start`);
}

export async function getCodingQuestions(driveId: string) {
  return api.get<{ questions: CodingQuestion[]; allowedLanguages?: string[]; codingDurationMinutes?: number }>(`/coding/questions/${driveId}`);
}

export async function runCode(data: {
  questionId: string;
  language: string;
  sourceCode: string;
  driveId: string;
}) {
  return api.post<RunCodeResponse>("/coding/run", data);
}

export async function submitCodingRound(data: {
  driveId: string;
  solutions: { questionId: string; language: string; sourceCode: string }[];
  autoSubmitted?: boolean;
}) {
  return api.post<SubmitCodeResponse>("/coding/submit", data);
}

export async function saveCodingDraft(data: {
  driveId: string;
  solutions: { questionId: string; language: string; sourceCode: string }[];
}) {
  return api.post<{ message: string; savedAt: string }>("/coding/save", data);
}
