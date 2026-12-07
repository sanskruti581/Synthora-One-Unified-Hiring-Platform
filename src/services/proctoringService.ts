import api from "./api";

export type AssessmentRoundName = "Aptitude" | "Coding" | "Technical Oral" | "HR";
export type ProctoringSeverity = "low" | "medium" | "high";
export type ProctoringReviewStatus = "pending" | "reviewed" | "dismissed";

export interface ProctoringEventPayload {
  round?: AssessmentRoundName;
  eventType: string;
  severity?: ProctoringSeverity;
  confidence?: number;
  message: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
  snapshot?: Blob;
}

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
  reviewedBy?: string | null;
  reviewNotes: string;
  metadata: Record<string, unknown>;
}

export interface ProctoringEventResponse {
  message: string;
  deduplicated?: boolean;
  actionTaken?: "logged";
  event?: ProctoringEvent;
}

export interface RoundProctoringStatusResponse {
  round: string;
  eventCount: number;
  recentEvents: Array<{
    _id: string;
    eventType: string;
    message: string;
    occurredAt: string;
    roundViolationCount: number;
    actionTaken: string;
  }>;
}

export interface ProctoringReport {
  assessmentId: string;
  driveName: string;
  summary: Record<string, number>;
  events: ProctoringEvent[];
}

export interface ProctoringConfig {
  faceMissingTime: number;
  lookingAwayTime: number;
  candidateMissingTime: number;
  brightnessThreshold: number;
  phoneConfidence: number;
  personConfidence: number;
  multipleFaceThreshold: number;
  detectionIntervalMs: number;
  snapshotRetentionDays: number;
  eventRetentionDays: number;
}

export async function getProctoringConfig() {
  return api.get<ProctoringConfig>("/proctoring/config");
}

export async function getRoundProctoringStatus(round: AssessmentRoundName) {
  return api.get<RoundProctoringStatusResponse>(`/proctoring/status/${encodeURIComponent(round)}`);
}

export async function logProctoringEvent(payload: ProctoringEventPayload) {
  const { snapshot, ...event } = payload;
  const formData = new FormData();
  formData.append("event", JSON.stringify(event));
  if (snapshot) formData.append("snapshot", snapshot, "proctoring-snapshot.jpg");
  return api.post<ProctoringEventResponse>("/proctoring/event", formData);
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
