import api from "./api";

export type AssessmentRoundName = "Aptitude" | "Coding" | "Technical Oral" | "HR";
export type ProctoringSeverity = "low" | "medium" | "high";
export type ProctoringReviewStatus = "pending" | "reviewed" | "dismissed";

export interface ProctoringEvent {
  _id: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  assessmentId: string;
  round: AssessmentRoundName | "Unknown";
  eventType: string;
  severity: ProctoringSeverity;
  confidence?: number | null;
  message: string;
  occurredAt: string;
  snapshotUrl: string | null;
  status: ProctoringReviewStatus;
  reviewedBy?: string | {
    _id?: string;
    hrName?: string;
    companyName?: string;
    email?: string;
  } | null;
  reviewNotes: string;
  metadata: Record<string, unknown>;
}

export interface ProctoringReport {
  assessmentId: string;
  driveName: string;
  summary: Record<string, number>;
  events: ProctoringEvent[];
}

export async function getProctoringReport(assessmentId: string) {
  return api.get<ProctoringReport>(`/proctoring/report/${encodeURIComponent(assessmentId)}`);
}

export async function getCandidateProctoringEvents(candidateId: string) {
  return api.get<ProctoringEvent[]>(`/proctoring/events/${encodeURIComponent(candidateId)}`);
}

export async function reviewProctoringEvent(payload: {
  eventId: string;
  status: ProctoringReviewStatus;
  reviewNotes: string;
}) {
  return api.patch<{ message: string; event: ProctoringEvent }>("/proctoring/review", payload);
}

export async function getProctoringSnapshot(snapshotUrl: string) {
  return api.get<Blob>(snapshotUrl, { responseType: "blob" });
}
