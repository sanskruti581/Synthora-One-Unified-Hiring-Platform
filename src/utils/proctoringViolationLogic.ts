export interface ProctoringSignalState {
  lastTriggeredAt: number | null;
  active: boolean;
}

export interface ProctoringConfig {
  warningGracePeriodMs: number;
}

export function isScreenshotShortcut(event: Pick<KeyboardEvent, "code" | "key" | "ctrlKey" | "metaKey" | "shiftKey">) {
  return event.code === "PrintScreen" || event.key === "PrintScreen" || (event.key?.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && event.shiftKey);
}

export const DEFAULT_PROCTORING_CONFIG: ProctoringConfig = {
  warningGracePeriodMs: 5000,
};

export function evaluateSignalState(
  previousState: ProctoringSignalState,
  isActive: boolean,
  now: number,
  config: ProctoringConfig = DEFAULT_PROCTORING_CONFIG,
): ProctoringSignalState & { shouldAlert: boolean } {
  if (!isActive) {
    return { shouldAlert: false, lastTriggeredAt: null, active: false };
  }
  if (!previousState.lastTriggeredAt) {
    return { shouldAlert: false, lastTriggeredAt: now, active: true };
  }

  const elapsed = now - previousState.lastTriggeredAt;
  const shouldAlert = elapsed >= config.warningGracePeriodMs;
  return {
    shouldAlert,
    lastTriggeredAt: shouldAlert ? now : previousState.lastTriggeredAt,
    active: true,
  };
}
