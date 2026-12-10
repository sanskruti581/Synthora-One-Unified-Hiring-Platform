import api from "./api";

export type RoundResult = {
  roundName: string;
  status: string;
  startedAt?: string;
  completedAt?: string;
};

export type StudentDashboardData = {
  companyName: string;
  driveName: string;
  driveId: string;
  jobRole: string;
  examDate: string;
  examTime: string;
  examEndTime?: string;
  durationMinutes: number;
  examStartAt?: string;
  examEndAt?: string;
  rounds: string[];
  assessmentStatus: string;
  startedAt?: string;
  completedAt?: string;
  codingStatus?: string;
  codingAccessStartsAt?: string;
  codingAccessExpiresAt?: string;
  technicalOralStatus?: string;
  technicalAssessmentStatus?: string;
  technicalAssessmentInvitedAt?: string;
  technicalAssessmentAccessStartsAt?: string;
  technicalAssessmentAccessExpiresAt?: string;
  hrStatus?: string;
  hrInvitedAt?: string;
  hrAccessStartsAt?: string;
  hrAccessExpiresAt?: string;
  codingDurationMinutes?: number;
  roundViolations?: Record<string, number>;
  disqualifiedRounds?: string[];
  profileSummary?: {
    skills: string[];
    githubUrl: string;
    resumeFileName: string;
    githubProjectsCount: number;
    projectsSummary: string;
    experienceSummary: string;
  };
  currentRound?: string;
  roundResults?: RoundResult[];
};

export type StudentProfileData = {
  name: string;
  email: string;
  skills: string[];
  githubUrl: string;
  githubProjects: { name: string; description: string; language: string; url: string; stars: number }[];
  resumeFileName: string;
  hasResume: boolean;
  projectsSummary: string;
  experienceSummary: string;
};

export async function getStudentProfile() {
  return api.get<StudentProfileData>("/students/me/profile");
}

export async function updateStudentProfile(payload: {
  skills: string[];
  githubUrl: string;
  projectsSummary: string;
  experienceSummary: string;
  resumeFile?: File | null;
}) {
  const formData = new FormData();
  formData.append("skills", JSON.stringify(payload.skills));
  formData.append("githubUrl", payload.githubUrl);
  formData.append("projectsSummary", payload.projectsSummary);
  formData.append("experienceSummary", payload.experienceSummary);
  if (payload.resumeFile) {
    formData.append("resume", payload.resumeFile);
  }
  return api.put<{ message: string; profile: StudentProfileData }>("/students/me/profile", formData);
}

export type AssessmentData = {
  studentName: string;
  companyName: string;
  driveName: string;
  driveId: string;
  examDate: string;
  examTime: string;
  examEndTime?: string;
  durationMinutes: number;
  assessmentStatus: string;
  startedAt?: string;
  examStartAt: string;
  examEndAt?: string;
  canStartAssessment: boolean;
  answers: Record<string, string>;
  rounds?: string[];
  aptitudeCutoff?: number;
  technicalOralCutoff?: number;
  codingStatus?: string;
  codingAccessStartsAt?: string;
  codingAccessExpiresAt?: string;
  technicalOralStatus?: string;
  technicalAssessmentStatus?: string;
  technicalAssessmentInvitedAt?: string;
  technicalAssessmentAccessStartsAt?: string;
  technicalAssessmentAccessExpiresAt?: string;
  currentRound?: string;
  roundResults?: RoundResult[];
  aptitudeExpiresAt?: string;
};

export async function getStudentDashboard() {
  return api.get<StudentDashboardData>("/students/me/dashboard");
}

export async function startStudentAssessment() {
  return api.post("/students/assessment/start");
}

export async function completeStudentAssessment(score: number) {
  return api.post("/students/assessment/complete", { score });
}

export async function getAssessment(driveId: string) {
  return api.get<AssessmentData>(`/students/assessment/${driveId}`);
}

export async function startAssessmentForDrive(driveId: string) {
  return api.post(`/students/assessment/${driveId}/start`);
}

export async function saveAssessmentAnswers(driveId: string, answers: Record<string, string>) {
  return api.post(`/students/assessment/${driveId}/answers`, { answers });
}

export interface SubmitAssessmentResponse {
  message?: string;
  nextRound?: string;
  codingEmailStatus?: string;
  codingEmailSent?: boolean;
  codingEmailError?: string;
  codingAccessStartsAt?: string;
  codingAccessExpiresAt?: string;
}

export async function submitAssessment(score: number, answers: Record<string, string>) {
  // Keep the score parameter for API compatibility; the server calculates it authoritatively.
  void score;
  return api.post<SubmitAssessmentResponse>("/students/assessment/complete", { answers });
}

export async function completeAptitudeRound(driveId: string, score: number, answers: Record<string, string>) {
  return api.post("/students/assessment/complete", { score, answers, round: "Aptitude" });
}
