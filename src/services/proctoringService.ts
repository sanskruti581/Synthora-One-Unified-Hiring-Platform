import api from "./api";

function getStoredEvents() {
  if (typeof window === "undefined") {
    return [] as Array<Record<string, unknown>>;
  }

  try {
    const raw = window.localStorage.getItem("synthora-proctoring-events");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistEvents(events: Array<Record<string, unknown>>) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem("synthora-proctoring-events", JSON.stringify(events));
}

export type AssessmentRoundName = "Aptitude" | "Coding" | "Technical Oral" | "HR";

export interface ProctoringEventPayload {
  round?: AssessmentRoundName;
  eventType: string;
  severity?: "low" | "medium" | "high";
  message: string;
  metadata?: Record<string, unknown>;
  occurredAt?: string;
}

export interface ProctoringEventResponse {
  message: string;
  deduplicated?: boolean;
  round?: string;
  roundViolationCount?: number;
  maxAllowedViolations?: number;
  actionTaken?: "warning" | "final-warning" | "terminated" | "logged";
  shouldTerminate?: boolean;
  event?: Record<string, unknown>;
}

export interface RoundProctoringStatusResponse {
  round: string;
  roundViolationCount: number;
  maxAllowedViolations: number;
  terminationThreshold: number;
  isDisqualified: boolean;
  recentEvents: Array<{
    _id: string;
    eventType: string;
    message: string;
    occurredAt: string;
    roundViolationCount: number;
    actionTaken: string;
  }>;
}

export async function getRoundProctoringStatus(round: AssessmentRoundName) {
  try {
    return await api.get<RoundProctoringStatusResponse>(`/proctoring/status/${encodeURIComponent(round)}`);
  } catch {
    return {
      data: {
        round,
        roundViolationCount: 0,
        maxAllowedViolations: 2,
        terminationThreshold: 3,
        isDisqualified: false,
        recentEvents: [],
      },
    };
  }
}

export async function logProctoringEvent(payload: ProctoringEventPayload): Promise<{ data: ProctoringEventResponse }> {
  try {
    return await api.post<ProctoringEventResponse>("/proctoring/events", payload);
  } catch {
    const events = getStoredEvents();
    events.push({
      ...payload,
      occurredAt: payload.occurredAt || new Date().toISOString(),
      storedLocally: true,
    });
    persistEvents(events);

    return { data: { message: "Violation stored locally", event: events[events.length - 1] } };
  }
}

export async function getProctoringReport(driveId: string) {
  try {
    return await api.get(`/proctoring/report/${driveId}`);
  } catch {
    const events = getStoredEvents().filter((event: Record<string, unknown>) => {
      const driveIdValue = event.driveId ?? (event.metadata as Record<string, unknown> | undefined)?.driveId;
      return driveIdValue === driveId;
    });
    return { data: { driveId, events } };
  }
}
