import { useEffect, useRef, useState } from "react";

interface UseTabFocusMonitorOptions {
  isActive: boolean;
  cooldownMs?: number;
  onViolation?: (reason: string, details?: { eventType?: string; metadata?: Record<string, unknown> }) => void;
}

export function useTabFocusMonitor({ isActive, cooldownMs = 1800, onViolation }: UseTabFocusMonitorOptions) {
  const [isTabActive, setIsTabActive] = useState(true);
  const [focusEvents, setFocusEvents] = useState(0);
  const onViolationRef = useRef(onViolation);
  const lastTriggeredAtRef = useRef<number>(0);
  const isAwayRef = useRef<boolean>(false);

  onViolationRef.current = onViolation;

  useEffect(() => {
    if (!isActive) {
      setIsTabActive(true);
      isAwayRef.current = false;
      return;
    }

    const emitSingleViolation = (reason: string, eventType: string, metadata: Record<string, unknown>) => {
      const now = Date.now();
      // Deduplicate simultaneous visibilitychange + blur + fullscreen events for the same focus-loss incident
      if (isAwayRef.current || now - lastTriggeredAtRef.current < cooldownMs) {
        return;
      }
      isAwayRef.current = true;
      lastTriggeredAtRef.current = now;
      setIsTabActive(false);
      setFocusEvents((current) => current + 1);
      onViolationRef.current?.(reason, { eventType, metadata });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        emitSingleViolation(
          "Tab switching is not allowed during the live assessment.",
          "tab-switch",
          { visibilityState: document.visibilityState }
        );
      } else {
        isAwayRef.current = false;
        setIsTabActive(true);
      }
    };

    const handleBlur = () => {
      emitSingleViolation(
        "The assessment window lost focus. Please stay on this screen.",
        "window-blur",
        { reason: "window-blur" }
      );
    };

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        isAwayRef.current = false;
        setIsTabActive(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
    };
  }, [cooldownMs, isActive]);

  return { isTabActive, focusEvents };
}
