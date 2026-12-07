import { useCallback, useEffect, useRef, useState } from "react";
import {
  getRoundProctoringStatus,
  logProctoringEvent,
  type AssessmentRoundName,
  type ProctoringEventPayload,
} from "../services/proctoringService";

export interface ProctoringLogItem {
  id: number;
  type: string;
  message: string;
  timestamp: string;
  round?: string;
}

interface UseRoundProctoringOptions {
  round: AssessmentRoundName;
  isActive: boolean;
  isDemoMode?: boolean;
  stream?: MediaStream | null;
}

const HIGH_SEVERITY_FLAGS = new Set([
  "MULTIPLE_PERSON_DETECTED",
  "ADDITIONAL_PERSON",
  "PHONE_DETECTED",
  "CAMERA_BLOCKED",
  "FACE_COVERED",
]);

function normalizeEventType(type: string) {
  const legacyTypes: Record<string, string> = {
    face: "FACE_NOT_VISIBLE",
    "tab-switch": "TAB_SWITCH",
    "window-blur": "WINDOW_BLUR",
    fullscreen: "FULLSCREEN_EXIT",
    "copy-paste": "COPY_ACTION",
    device: "POLICY_EVENT",
    policy: "POLICY_EVENT",
  };
  return legacyTypes[type.toLowerCase()] || type.toUpperCase().replace(/-/g, "_");
}

async function captureSnapshot(stream: MediaStream) {
  const video = document.createElement("video");
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;

  try {
    await video.play();
    if (!video.videoWidth || !video.videoHeight) return undefined;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(video.videoWidth, 640);
    canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
    const context = canvas.getContext("2d");
    if (!context) return undefined;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob((blob) => resolve(blob || undefined), "image/jpeg", 0.72);
    });
  } finally {
    video.pause();
    video.srcObject = null;
  }
}

export function useRoundProctoring({ round, isActive, isDemoMode = false, stream = null }: UseRoundProctoringOptions) {
  const [violationCount, setViolationCount] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [violations, setViolations] = useState<ProctoringLogItem[]>([]);
  const lastRecordedAtRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (isDemoMode) return;
    let mounted = true;
    getRoundProctoringStatus(round)
      .then(({ data }) => {
        if (!mounted) return;
        setIsConnected(true);
        setViolationCount(data.eventCount);
        setViolations(data.recentEvents.map((event, index) => ({
          id: index + 1,
          type: event.eventType,
          message: event.message,
          timestamp: event.occurredAt,
          round,
        })));
      })
      .catch((error: unknown) => {
        if (mounted) {
          setIsConnected(false);
          setWarningMessage("Proctoring history could not be loaded. Integrity flags will be sent when the connection is restored.");
        }
        console.error("[proctoring] Failed to load round status:", error);
      });

    return () => {
      mounted = false;
    };
  }, [isDemoMode, round]);

  const recordViolation = useCallback(
    async (rawType: string, rawReason: string, metadata?: Record<string, unknown>) => {
      if (!isActive) return;

      const eventType = normalizeEventType(rawType);
      const now = Date.now();
      const lastRecordedAt = lastRecordedAtRef.current.get(eventType) || 0;
      if (now - lastRecordedAt < 1600) return;
      lastRecordedAtRef.current.set(eventType, now);

      const severity: ProctoringEventPayload["severity"] = HIGH_SEVERITY_FLAGS.has(eventType) ? "high" : "medium";
      let snapshot: Blob | undefined;
      if (severity === "high" && stream) {
        try {
          snapshot = await captureSnapshot(stream);
        } catch (error) {
          console.error("[proctoring] Could not capture a flag snapshot:", error);
        }
      }

      const occurredAt = new Date().toISOString();
      const payload: ProctoringEventPayload = {
        round,
        eventType,
        severity,
        confidence: typeof metadata?.confidence === "number" ? metadata.confidence : undefined,
        message: rawReason,
        metadata,
        occurredAt,
        snapshot,
      };

      if (isDemoMode) {
        setViolations((previous) => [
          { id: Date.now(), type: eventType, message: rawReason, timestamp: occurredAt, round },
          ...previous,
        ]);
        setViolationCount((count) => count + 1);
        return;
      }

      try {
        const { data } = await logProctoringEvent(payload);
        setIsConnected(true);
        if (data.deduplicated) return;
        setViolationCount((count) => count + 1);
        setWarningMessage("Integrity flag recorded for recruiter review. It does not affect your assessment result.");
        setViolations((previous) => [
          { id: Date.now(), type: eventType, message: rawReason, timestamp: occurredAt, round },
          ...previous,
        ]);
      } catch (error) {
        setIsConnected(false);
        setWarningMessage("An integrity flag could not be saved because of a connection issue. Your assessment can continue.");
        console.error("[proctoring] Failed to record integrity flag:", error);
      }
    },
    [isActive, isDemoMode, round, stream],
  );

  useEffect(() => {
    if (!isActive) return;
    const handleClipboard = (event: ClipboardEvent) => {
      const eventType = event.type === "copy" ? "COPY_ACTION" : event.type === "paste" ? "PASTE_ACTION" : "CUT_ACTION";
      void recordViolation(eventType, `${event.type} action during assessment.`);
    };
    document.addEventListener("copy", handleClipboard);
    document.addEventListener("paste", handleClipboard);
    document.addEventListener("cut", handleClipboard);
    return () => {
      document.removeEventListener("copy", handleClipboard);
      document.removeEventListener("paste", handleClipboard);
      document.removeEventListener("cut", handleClipboard);
    };
  }, [isActive, recordViolation]);

  return {
    violationCount,
    isConnected,
    warningMessage,
    violations,
    isTerminated: false,
    recordViolation,
  };
}
