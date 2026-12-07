import { useEffect, useRef, useState } from "react";
import { getProctoringConfig, type ProctoringConfig } from "../services/proctoringService";

type HeadDirection = "CENTER" | "LEFT" | "RIGHT" | "UP" | "DOWN";

interface UseFaceDetectionOptions {
  stream: MediaStream | null;
  isEnabled: boolean;
  onFlag?: (eventType: string, metadata?: Record<string, unknown>) => void;
}

interface FaceDetectionResult {
  faceCount: number;
  isFacePresent: boolean;
  faceConfidence: number | null;
  headDirection: HeadDirection;
  isBodyPresent: boolean;
}

interface WorkerResponse {
  type: "ready" | "error" | "result";
  message?: string;
  faceCount?: number;
  faceConfidence?: number | null;
  headDirection?: HeadDirection;
  bodyCount?: number;
}

const DEFAULT_CONFIG: ProctoringConfig = {
  faceMissingTime: 5000,
  lookingAwayTime: 7000,
  candidateMissingTime: 5000,
  brightnessThreshold: 35,
  phoneConfidence: 0.65,
  multipleFaceThreshold: 1,
  detectionIntervalMs: 1500,
  snapshotRetentionDays: 90,
  eventRetentionDays: 365,
};

function averageBrightness(video: HTMLVideoElement, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  canvas.width = 32;
  canvas.height = 24;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    total += 0.2126 * data[index] + 0.7152 * data[index + 1] + 0.0722 * data[index + 2];
  }
  return total / (data.length / 4);
}

export function useFaceDetection({ stream, isEnabled, onFlag }: UseFaceDetectionOptions) {
  const [faceStatus, setFaceStatus] = useState<FaceDetectionResult>({
    faceCount: 0,
    isFacePresent: false,
    faceConfidence: null,
    headDirection: "CENTER",
    isBodyPresent: false,
  });
  const [warning, setWarning] = useState<string | null>(null);
  const [violationCount, setViolationCount] = useState(0);
  const onFlagRef = useRef(onFlag);
  onFlagRef.current = onFlag;

  useEffect(() => {
    if (!isEnabled || !stream) {
      setFaceStatus({
        faceCount: 0,
        isFacePresent: false,
        faceConfidence: null,
        headDirection: "CENTER",
        isBodyPresent: false,
      });
      setWarning(null);
      return;
    }

    let active = true;
    let workerReady = false;
    let processingFrame = false;
    let interval: number | null = null;
    let faceMissingSince: number | null = null;
    let lookingAwaySince: number | null = null;
    let bodyMissingSince: number | null = null;
    let lowLightSince: number | null = null;
    let cameraBlockedSince: number | null = null;
    let faceMissingReported = false;
    let lookingAwayReported = false;
    let bodyMissingReported = false;
    let multipleFaceReported = false;
    let additionalPersonReported = false;
    let lowLightReported = false;
    let cameraBlockedReported = false;
    let config = DEFAULT_CONFIG;

    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });

    const worker = new Worker(new URL("../workers/proctoring.worker.ts", import.meta.url), { type: "module" });
    const reportFlag = (eventType: string, metadata: Record<string, unknown> = {}) => {
      setViolationCount((count) => count + 1);
      onFlagRef.current?.(eventType, { ...metadata, timestamp: new Date().toISOString() });
    };

    const inspectBrightness = (now: number) => {
      if (!context || video.readyState < 2) return;
      try {
        const brightness = averageBrightness(video, canvas, context);
        if (brightness <= 4) {
          cameraBlockedSince ??= now;
          if (!cameraBlockedReported && now - cameraBlockedSince >= 4000) {
            cameraBlockedReported = true;
            reportFlag("CAMERA_BLOCKED", { brightness });
          }
        } else {
          cameraBlockedSince = null;
          cameraBlockedReported = false;
        }

        if (brightness < config.brightnessThreshold) {
          lowLightSince ??= now;
          if (!lowLightReported && now - lowLightSince >= 4000) {
            lowLightReported = true;
            reportFlag("LOW_LIGHT", { brightness });
          }
        } else {
          lowLightSince = null;
          lowLightReported = false;
        }
      } catch (error) {
        setWarning(error instanceof Error ? `Camera frame analysis failed: ${error.message}` : "Camera frame analysis failed.");
      }
    };

    worker.onmessage = (message: MessageEvent<WorkerResponse>) => {
      if (!active) return;
      const observation = message.data;
      if (observation.type === "ready") {
        workerReady = true;
        setWarning(null);
        return;
      }
      if (observation.type === "error") {
        processingFrame = false;
        workerReady = false;
        setWarning(`Camera analysis is unavailable: ${observation.message || "model error"}`);
        return;
      }
      processingFrame = false;

      const now = Date.now();
      const faceCount = observation.faceCount || 0;
      const faceConfidence = observation.faceConfidence ?? null;
      const headDirection = observation.headDirection || "CENTER";
      const bodyCount = observation.bodyCount || 0;
      const isFacePresent = faceCount >= 1;
      const isBodyPresent = bodyCount >= 1;
      setFaceStatus({ faceCount, isFacePresent, faceConfidence, headDirection, isBodyPresent });

      if (isFacePresent) {
        faceMissingSince = null;
        faceMissingReported = false;
      } else {
        faceMissingSince ??= now;
        if (!faceMissingReported && now - faceMissingSince >= config.faceMissingTime) {
          faceMissingReported = true;
          reportFlag("FACE_NOT_VISIBLE", { confidence: faceConfidence });
        }
      }

      if (faceCount > config.multipleFaceThreshold && !multipleFaceReported) {
        multipleFaceReported = true;
        reportFlag("MULTIPLE_PERSON_DETECTED", { faceCount, confidence: faceConfidence });
      } else if (faceCount <= config.multipleFaceThreshold) {
        multipleFaceReported = false;
      }
      if (bodyCount > 1 && !additionalPersonReported) {
        additionalPersonReported = true;
        reportFlag("ADDITIONAL_PERSON", { personCount: bodyCount });
      } else if (bodyCount <= 1) {
        additionalPersonReported = false;
      }

      if (headDirection !== "CENTER") {
        lookingAwaySince ??= now;
        if (!lookingAwayReported && now - lookingAwaySince >= config.lookingAwayTime) {
          lookingAwayReported = true;
          reportFlag("LOOKING_AWAY", { direction: headDirection, confidence: faceConfidence });
        }
      } else {
        lookingAwaySince = null;
        lookingAwayReported = false;
      }

      if (isBodyPresent || isFacePresent) {
        bodyMissingSince = null;
        bodyMissingReported = false;
      } else {
        bodyMissingSince ??= now;
        if (!bodyMissingReported && now - bodyMissingSince >= config.candidateMissingTime) {
          bodyMissingReported = true;
          reportFlag("CANDIDATE_LEFT_CAMERA", { faceCount });
        }
      }
    };
    worker.onerror = (error) => {
      processingFrame = false;
      setWarning(`Camera analysis worker failed: ${error.message}`);
    };

    const initialize = async () => {
      try {
        const response = await getProctoringConfig();
        if (active) config = response.data;
      } catch (error) {
        console.error("[proctoring] Using default detection thresholds:", error);
      }
      if (!active) return;
      worker.postMessage({ type: "initialize", minFaceConfidence: 0.5 });
      try {
        await video.play();
      } catch (error) {
        setWarning(error instanceof Error ? `Camera preview failed: ${error.message}` : "Camera preview failed.");
      }
      interval = window.setInterval(async () => {
        if (!active || !workerReady || processingFrame || video.readyState < 2 || !video.videoWidth) return;
        const now = Date.now();
        inspectBrightness(now);
        processingFrame = true;
        try {
          const bitmap = await createImageBitmap(video);
          worker.postMessage({ type: "frame", bitmap, timestamp: now }, [bitmap]);
        } catch (error) {
          processingFrame = false;
          setWarning(error instanceof Error ? `Camera frame could not be analyzed: ${error.message}` : "Camera frame could not be analyzed.");
        }
      }, config.detectionIntervalMs);
    };

    void initialize();

    return () => {
      active = false;
      if (interval !== null) window.clearInterval(interval);
      worker.terminate();
      video.pause();
      video.srcObject = null;
    };
  }, [isEnabled, stream]);

  return { faceStatus, warning, violationCount };
}
