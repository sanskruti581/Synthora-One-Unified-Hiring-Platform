import api from "./api";

export interface HRQuestionTurn {
  _id?: string;
  questionNumber: number;
  competencyArea: string;
  question: string;
  spokenAnswer?: string;
  score?: number | null;
  relevance?: number | null;
  communicationClarity?: number | null;
  confidence?: number | null;
  professionalAttitude?: number | null;
  problemSolving?: number | null;
  teamworkAdaptability?: number | null;
  roleAlignment?: number | null;
  feedback?: string;
  isSatisfactory?: boolean;
  answeredAt?: string;
}

export interface HRInterviewSession {
  sessionId: string;
  jobRole: string;
  status: "In Progress" | "Completed" | "Terminated";
  currentQuestionIndex: number;
  maxQuestions: number;
  currentQuestion?: HRQuestionTurn | null;
  answeredCount: number;
  overallScore?: number | null;
  overallFeedback?: string;
  communicationAssessment?: string;
  strengths?: string[];
  areasForImprovement?: string[];
  relevanceAvg?: number | null;
  communicationClarityAvg?: number | null;
  confidenceAvg?: number | null;
  professionalAttitudeAvg?: number | null;
  problemSolvingAvg?: number | null;
  teamworkAdaptabilityAvg?: number | null;
  roleAlignmentAvg?: number | null;
  questions?: HRQuestionTurn[];
  isFinished?: boolean;
  result?: string;
}

export interface HRAnswerResponse {
  isFinished: boolean;
  currentQuestionIndex?: number;
  nextQuestion?: HRQuestionTurn;
  answeredCount?: number;
  message?: string;
  interview?: HRInterviewSession;
}

export async function startHRInterview() {
  return api.post<HRInterviewSession>("/students/hr/start");
}

export async function submitHRAnswer(sessionId: string, spokenAnswer: string) {
  return api.post<HRAnswerResponse>(`/students/hr/${sessionId}/answer`, { spokenAnswer });
}

export async function getHRSession(sessionId: string) {
  return api.get<HRInterviewSession>(`/students/hr/${sessionId}`);
}

export async function finishHRInterview(sessionId: string, terminationReason?: string) {
  return api.post<HRInterviewSession>(`/students/hr/${sessionId}/finish`, terminationReason ? { terminationReason } : {});
}

export async function getRecruiterHRDetails(driveId: string, studentId: string) {
  return api.get<{ interview: HRInterviewSession }>(`/company/drives/${driveId}/hr/${studentId}`);
}

