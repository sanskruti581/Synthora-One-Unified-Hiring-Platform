import api from "./api";

export type CodingTestCaseInput = {
  _id?: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  weightage: number;
};

export type CodingQuestionInput = {
  _id?: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";
  problemStatement: string;
  description: string;
  instructions: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  sampleInput: string;
  sampleOutput: string;
  sampleExplanation: string;
  allowedLanguages: string[];
  marks: number;
  timeLimit: number;
  testCases: CodingTestCaseInput[];
};

export type CodingConfigPayload = {
  enabled: boolean;
  allowedLanguages: string[];
  timeLimitMinutes: number;
  codingCutoff: number;
  maxMarks?: number;
};

export type HRInterviewConfigPayload = {
  questionCategories: string[];
  numberOfQuestions: number;
  difficulty: "Easy" | "Medium" | "Hard";
  includeTechnicalQuestions: boolean;
  includeBehaviouralQuestions: boolean;
};

export type HiringDrivePayload = {
  driveName: string;
  jobRole: string;
  jobDescription: File | null;
  studentFile: File | null;
  examDate: string;
  examTime: string;
  timeZone: string;
  examEndTime?: string;
  durationMinutes: string;
  rounds: string[];
  aptitudeCutoff: string;
  technicalOralCutoff?: string;
  hrCutoff?: string;
  hrInterviewConfig?: HRInterviewConfigPayload;
  requiredSkills?: string[];
  codingConfig?: CodingConfigPayload;
  codingQuestions?: CodingQuestionInput[];
  lastRegistrationDate?: string;
};

export type InvitationEmailResult = {
  email: string;
  name?: string;
  status: "sent" | "failed";
  error?: string;
  reason?: string;
};

export type InvitationEmailReport = {
  total: number;
  sent: number;
  failed: number;
  invitations: InvitationEmailResult[];
};

export async function createHiringDrive(payload: HiringDrivePayload) {
  const formData = new FormData();

  Object.entries(payload).forEach(([key, value]) => {
    if (key === "rounds" || key === "requiredSkills" || key === "codingConfig" || key === "codingQuestions" || key === "hrInterviewConfig") {
      if (value !== undefined) {
        formData.append(key, JSON.stringify(value));
      }
      return;
    }

    if (value instanceof File) {
      formData.append(key, value);
      return;
    }

    if (typeof value === "string" && value) {
      formData.append(key, value);
    }
  });

  return api.post<{
    message: string;
    drive: HiringDrive;
    studentsInvited: number;
    emailReport: InvitationEmailReport;
  }>("/company/drives", formData);
}

export type HiringDrive = {
  _id: string;
  driveName: string;
  jobRole: string;
  requiredSkills?: string[];
  jobDescriptionFile?: {
    originalName?: string;
    mimeType?: string;
    size?: number;
  };
  studentFile?: {
    originalName?: string;
    mimeType?: string;
    size?: number;
  };
  examDate: string;
  examTime: string;
  timeZone?: string;
  examEndTime?: string;
  examEndDate?: string;
  durationMinutes: number;
  rounds: string[];
  aptitudeCutoff: number;
  codingCutoff?: number;
  codingDurationMinutes?: number;
  codingConfig?: CodingConfigPayload;
  technicalOralCutoff?: number;
  hrCutoff?: number;
  hrInterviewConfig?: HRInterviewConfigPayload;
  lastRegistrationDate?: string;
  status: string;
  studentsInvited?: number;
  studentsLoggedIn?: number;
  studentsWaiting?: number;
  studentsStarted?: number;
  studentsCompleted?: number;
  averageScore?: number;
  highestScore?: number;
  lowestScore?: number;
  qualifiedStudents?: number;
  rejectedStudents?: number;
  createdAt: string;
};

export async function getHiringDrives() {
  return api.get<HiringDrive[]>("/company/drives");
}

export type DriveStudent = {
  _id: string;
  studentName: string;
  email: string;
  invitationStatus: string;
  emailSent: boolean;
  emailSentStatus: string;
  emailError?: string;
  deliveryStatus: string;
  sentTime?: string;
  assessmentStatus: string;
  submissionStatus?: string;
  startedAt?: string;
  completedAt?: string;
  timeSpentMinutes?: number | null;
  score?: number | null;
  aptitudeScore?: number | null;
  aptitudeMaxScore?: number | null;
  aptitudePercentage?: number | null;
  aptitudeCutoff?: number | null;
  aptitudePassed?: boolean | null;
  aptitudeStartedAt?: string;
  aptitudeCompletedAt?: string;
  technicalOralScore?: number | null;
  technicalOralStatus?: string;
  technicalOralCutoff?: number | null;
  technicalOralPassed?: boolean | null;
  technicalAssessmentStatus?: string;
  technicalAssessmentInvitedAt?: string;
  technicalAssessmentAccessStartsAt?: string;
  technicalAssessmentAccessExpiresAt?: string;
  technicalAssessmentEmailSent?: boolean;
  technicalAssessmentEmailStatus?: string;
  hrScore?: number | null;
  hrStatus?: string;
  hrCutoff?: number | null;
  hrPassed?: boolean | null;
  hrInterview?: string;
  roundViolations?: Record<string, number>;
  disqualifiedRounds?: string[];
  result: string;
  currentRound?: string;
  recruitmentStage?: string;
  aptitudeRoundStatus?: string;
  codingRoundStatus?: string;
  codingStatus?: string;
  technicalOralRoundStatus?: string;
  hrRoundStatus?: string;
  finalSelectionStatus?: "Pending" | "Selected" | "Not Selected";
  finalSelectionEmailStatus?: string;
  notSelectedEmailStatus?: string;
  codingEmailSent?: boolean;
  codingEmailStatus?: string;
  hrEmailSent?: boolean;
  hrEmailStatus?: string;
  codingScore?: number | null;
  codingCutoff?: number | null;
  codingPassed?: boolean | null;
  overallScore?: number | null;
  roundResults?: { roundName: string; status: string; score?: number | null; maxScore?: number | null; startedAt?: string; completedAt?: string }[];
};

export type DriveStats = {
  studentsInvited: number;
  studentsLoggedIn: number;
  studentsWaiting?: number;
  studentsStarted: number;
  studentsCompleted: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  qualifiedStudents: number;
  rejectedStudents: number;
};

export async function getHiringDriveDetails(driveId: string) {
  return api.get<{ drive: HiringDrive; codingQuestions?: CodingQuestionInput[]; stats: DriveStats; students: DriveStudent[] }>(`/company/drives/${driveId}`);
}

export async function updateDriveCodingConfig(
  driveId: string,
  payload: {
    codingConfig: CodingConfigPayload;
    codingQuestions: CodingQuestionInput[];
    requiredSkills?: string[];
    technicalOralCutoff?: number;
    hrCutoff?: number;
    rounds?: string[];
  }
) {
  return api.put(`/company/drives/${driveId}/coding`, payload);
}

export async function deleteHiringDrive(driveId: string) {
  return api.delete(`/company/drives/${driveId}`);
}

export async function sendReminderEmails(driveId: string) {
  return api.post<{ message: string; sent: number; failed: number; total: number }>(`/company/drives/${driveId}/reminders`);
}

export async function selectForTechnicalAssessment(driveId: string, studentId: string, forceResend = false) {
  return api.post<{
    message: string;
    technicalAssessmentStatus: string;
    technicalAssessmentAccessStartsAt: string;
    technicalAssessmentAccessExpiresAt: string;
    technicalAssessmentEmailStatus: string;
    technicalAssessmentEmailSent: boolean;
  }>(`/company/drives/${driveId}/technical-assessment/${studentId}/invite`, { forceResend });
}

export async function inviteForHRInterview(driveId: string, studentId: string, forceResend = false) {
  return api.post(`/company/drives/${driveId}/hr/${studentId}/invite`, { forceResend });
}

export async function resendCodingInvitation(driveId: string, studentId: string) {
  return api.post<{
    message: string;
    codingEmailSent: boolean;
    codingEmailStatus: string;
  }>(`/company/drives/${driveId}/coding/${studentId}/invite`, { forceResend: true });
}

export async function setCandidateFinalDecision(
  driveId: string,
  studentId: string,
  decision: "Selected" | "Not Selected",
  retryEmail = false,
) {
  return api.patch<{
    message: string;
    decision: "Selected" | "Not Selected";
    emailStatus: string;
    emailSent: boolean;
  }>(`/company/drives/${driveId}/students/${studentId}/final-decision`, { decision, retryEmail });
}

export async function downloadDriveFile(driveId: string, type: "jd" | "students-file" | "qualified" | "results" | "report", filename: string) {
  const response = await api.get<Blob>(`/company/drives/${driveId}/download/${type}`, {
    responseType: "blob",
  });
  const url = window.URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export type UpdateDriveSchedulePayload = {
  examTime?: string;
  examEndTime?: string;
  examDate?: string;
  timeZone?: string;
  durationMinutes?: number;
  notifyStudents?: boolean;
};

export async function updateDriveSchedule(driveId: string, payload: UpdateDriveSchedulePayload) {
  return api.patch<{
    message: string;
    drive: HiringDrive;
    notifiedStudents?: number;
    totalInvitations?: number;
    failedNotifications?: number;
    notificationFailures?: { email: string; error: string }[];
  }>(
    `/company/drives/${driveId}/schedule`,
    payload
  );
}
