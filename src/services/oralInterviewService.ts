import api from "./api";

export interface OralQuestionTurn {
  _id?: string;
  questionNumber: number;
  category: "Fundamental" | "Conceptual" | "Practical" | "Scenario" | "Adaptive Follow-up" | string;
  question: string;
  spokenAnswer?: string;
  score?: number | null;
  technicalAccuracy?: number | null;
  conceptualKnowledge?: number | null;
  communicationSkill?: number | null;
  completeness?: number | null;
  relevance?: number | null;
  feedback?: string;
  isSatisfactory?: boolean;
  answeredAt?: string;
}

export interface OralInterviewSession {
  sessionId: string;
  jobRole: string;
  status: "In Progress" | "Completed" | "Terminated";
  currentQuestionIndex: number;
  maxQuestions: number;
  currentQuestion?: OralQuestionTurn | null;
  answeredCount: number;
  overallScore?: number | null;
  overallFeedback?: string;
  strengths?: string[];
  areasForImprovement?: string[];
  technicalAccuracyAvg?: number | null;
  conceptualKnowledgeAvg?: number | null;
  communicationSkillAvg?: number | null;
  completenessAvg?: number | null;
  relevanceAvg?: number | null;
  questions?: OralQuestionTurn[];
  isFinished?: boolean;
  nextRound?: string | null;
}

export interface OralAnswerResponse {
  isFinished: boolean;
  currentQuestionIndex?: number;
  nextQuestion?: OralQuestionTurn;
  answeredCount?: number;
  message?: string;
  interview?: OralInterviewSession;
}

export async function startOralInterview() {
  return api.post<OralInterviewSession>("/students/oral/start");
}

export async function submitOralAnswer(sessionId: string, spokenAnswer: string) {
  return api.post<OralAnswerResponse>(`/students/oral/${sessionId}/answer`, { spokenAnswer });
}

export async function getOralSession(sessionId: string) {
  return api.get<OralInterviewSession>(`/students/oral/${sessionId}`);
}

export async function finishOralInterview(sessionId: string, terminationReason?: string) {
  return api.post<OralInterviewSession>(`/students/oral/${sessionId}/finish`, terminationReason ? { terminationReason } : {});
}

export async function getRecruiterOralDetails(driveId: string, studentId: string) {
  return api.get<{ interview: OralInterviewSession }>(`/company/drives/${driveId}/oral/${studentId}`);
}
