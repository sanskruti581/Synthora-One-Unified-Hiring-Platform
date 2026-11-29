import { useCallback, useEffect, useRef, useState } from "react";
import {
  getRoundProctoringStatus,
  logProctoringEvent,
  type AssessmentRoundName,
} from "../services/proctoringService";
import { formatViolationBanner } from "../utils/proctoringViolationLogic";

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
  maxAllowedViolations?: number;
  onTerminate?: (reason: string) => void | Promise<void>;
}

export function useRoundProctoring({
  round,
  isActive,
  isDemoMode = false,
  maxAllowedViolations = 2,
  onTerminate,
}: UseRoundProctoringOptions) {
  const [violationCount, setViolationCount] = useState(0);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [violations, setViolations] = useState<ProctoringLogItem[]>([]);
  const [isTerminated, setIsTerminated] = useState(false);

  const violationCountRef = useRef(0);
  const lastViolationAtRef = useRef(0);
  const terminatedRef = useRef(false);
  const onTerminateRef = useRef(onTerminate);
  onTerminateRef.current = onTerminate;

  // Restore round-specific violation count from MongoDB on load / page refresh
  useEffect(() => {
    if (isDemoMode) return;
    let mounted = true;
    getRoundProctoringStatus(round)
      .then((res) => {
        if (!mounted) return;
        const count = Number(res.data.roundViolationCount || 0);
        violationCountRef.current = count;
        setViolationCount(count);

        if (res.data.recentEvents?.length) {
          setViolations(
            res.data.recentEvents.map((ev, idx) => ({
              id: idx + 1,
              type: ev.eventType,
              message: ev.message,
              timestamp: ev.occurredAt,
              round,
            }))
          );
        }

        if (count > 0 && count <= maxAllowedViolations) {
          setWarningMessage(formatViolationBanner(count, maxAllowedViolations));
        }

        if (res.data.isDisqualified && !terminatedRef.current) {
          terminatedRef.current = true;
          setIsTerminated(true);
          const termMsg = formatViolationBanner(count, maxAllowedViolations);
          setWarningMessage(termMsg);
          void onTerminateRef.current?.(termMsg);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
    };
  }, [isDemoMode, maxAllowedViolations, round]);

  const recordViolation = useCallback(
    async (type: string, rawReason: string, metadata?: Record<string, unknown>) => {
      if (!isActive || terminatedRef.current) return;

      // Client-side cooldown to prevent duplicate events from simultaneous listeners (e.g. blur + visibilitychange + fullscreen)
      const now = Date.now();
      if (now - lastViolationAtRef.current < 1600) {
        return;
      }
      lastViolationAtRef.current = now;

      let nextCount = violationCountRef.current + 1;
      let shouldTerminate = nextCount > maxAllowedViolations;
      let banner = formatViolationBanner(nextCount, maxAllowedViolations, rawReason);

      if (!isDemoMode) {
        try {
          const response = await logProctoringEvent({
            round,
            eventType: type,
            severity: nextCount >= 2 ? "high" : "medium",
            message: rawReason,
            metadata: { ...(metadata || {}), round },
            occurredAt: new Date().toISOString(),
          });

          if (response.data?.deduplicated) {
            const serverCount = Number(response.data.roundViolationCount ?? violationCountRef.current);
            violationCountRef.current = serverCount;
            setViolationCount(serverCount);
            return;
          }

          if (typeof response.data?.roundViolationCount === "number") {
            nextCount = response.data.roundViolationCount;
          }
          if (typeof response.data?.shouldTerminate === "boolean") {
            shouldTerminate = response.data.shouldTerminate;
          }
          if (response.data?.message) {
            banner = response.data.message;
          }
        } catch {
          // Keep local fallback count if network temporarily fails
        }
      }

      violationCountRef.current = nextCount;
      setViolationCount(nextCount);
      setWarningMessage(banner);
      setViolations((prev) => [
        { id: Date.now(), type, message: rawReason, timestamp: new Date().toISOString(), round },
        ...prev,
      ]);

      if (shouldTerminate && !terminatedRef.current) {
        terminatedRef.current = true;
        setIsTerminated(true);
        await onTerminateRef.current?.(banner);
      }
    },
    [isActive, isDemoMode, maxAllowedViolations, round]
  );

  return {
    violationCount,
    maxAllowedViolations,
    warningMessage,
    violations,
    isTerminated,
    recordViolation,
  };
}

