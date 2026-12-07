import { useEffect, useRef, useState } from "react";
import { getProctoringConfig, type ProctoringConfig } from "../services/proctoringService";

type HeadDirection = "CENTER" | "LEFT" | "RIGHT" | "UP" | "DOWN";

interface UseFaceDetectionOptions {
  stream: MediaStream | null;
  isEnabled: boolean;
  onFlag?: (eventType: string, metadata?: Record<string, unknown>) => void;
}

interface ObjectDetectionWorkerResponse {
  type: "ready" | "error" | "result";
  message?: string;
  personCount?: number;
  personConfidence?: number | null;
  phoneDetected?: boolean;
  phoneConfidence?: number | null;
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
  personConfidence: 0.5,
  multipleFaceThreshold: 1,
  detectionIntervalMs: 1500,
  snapshotRetentionDays: 90,
  eventRetentionDays: 365,
};
const YOLOX_INPUT_SIZE = 416;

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
  const [faceWarning, setFaceWarning] = useState<string | null>(null);
  const [objectWarning, setObjectWarning] = useState<string | null>(null);
  const [cameraWarning, setCameraWarning] = useState<string | null>(null);
  const [violationCount, setViolationCount] = useState(0);
  const [isDetectionReady, setIsDetectionReady] = useState(false);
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
      setFaceWarning(null);
      setObjectWarning(null);
      setCameraWarning(null);
      setIsDetectionReady(false);
      return;
    }

    setIsDetectionReady(false);
    let active = true;
    let workerReady = false;
    let objectWorkerReady = false;
    let processingFaceFrame = false;
    let processingObjectFrame = false;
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
    let additionalPersonSince: number | null = null;
    let additionalPersonReported = false;
    let phoneDetectedSince: number | null = null;
    let phoneReported = false;
    let lowLightReported = false;
    let cameraBlockedReported = false;
    let config = DEFAULT_CONFIG;

    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const objectCanvas = document.createElement("canvas");
    objectCanvas.width = YOLOX_INPUT_SIZE;
    objectCanvas.height = YOLOX_INPUT_SIZE;
    const objectContext = objectCanvas.getContext("2d", { willReadFrequently: true });

    const worker = new Worker(new URL("../workers/proctoring.worker.ts", import.meta.url), { type: "module" });
    const objectWorker = new Worker(new URL("../workers/yoloxObjectDetection.worker.ts", import.meta.url), { type: "module" });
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
        setCameraWarning(error instanceof Error ? `Camera frame analysis failed: ${error.message}` : "Camera frame analysis failed.");
      }
    };

    const captureObjectFrame = () => {
      if (!objectContext || !video.videoWidth || !video.videoHeight) return null;
      const scale = Math.min(YOLOX_INPUT_SIZE / video.videoWidth, YOLOX_INPUT_SIZE / video.videoHeight);
      const width = Math.max(1, Math.floor(video.videoWidth * scale));
      const height = Math.max(1, Math.floor(video.videoHeight * scale));
      objectContext.fillStyle = "rgb(114, 114, 114)";
      objectContext.fillRect(0, 0, YOLOX_INPUT_SIZE, YOLOX_INPUT_SIZE);
      objectContext.drawImage(video, 0, 0, width, height);
      return objectContext.getImageData(0, 0, YOLOX_INPUT_SIZE, YOLOX_INPUT_SIZE).data;
    };

    worker.onmessage = (message: MessageEvent<WorkerResponse>) => {
      if (!active) return;
      const observation = message.data;
      if (observation.type === "ready") {
        workerReady = true;
        setIsDetectionReady(objectWorkerReady);
        setFaceWarning(null);
        return;
      }
      if (observation.type === "error") {
        processingFaceFrame = false;
        workerReady = false;
        setIsDetectionReady(false);
        setFaceWarning(`Camera analysis is unavailable: ${observation.message || "model error"}`);
        return;
      }
      processingFaceFrame = false;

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
      processingFaceFrame = false;
      setIsDetectionReady(false);
      setFaceWarning(`Camera analysis worker failed: ${error.message}`);
    };

    objectWorker.onmessage = (message: MessageEvent<ObjectDetectionWorkerResponse>) => {
      if (!active) return;
      const observation = message.data;
      if (observation.type === "ready") {
        objectWorkerReady = true;
        setIsDetectionReady(workerReady);
        return;
      }
      if (observation.type === "error") {
        processingObjectFrame = false;
        objectWorkerReady = false;
        setIsDetectionReady(false);
        setObjectWarning(`Phone/person detection is unavailable: ${observation.message || "model error"}`);
        return;
      }
      processingObjectFrame = false;

      const now = Date.now();
      const personCount = observation.personCount || 0;
      if (personCount > 1) {
        additionalPersonSince ??= now;
        if (!additionalPersonReported && now - additionalPersonSince >= config.detectionIntervalMs) {
          additionalPersonReported = true;
          reportFlag("ADDITIONAL_PERSON", {
            personCount,
            confidence: observation.personConfidence ?? undefined,
            detector: "YOLOX-Nano",
          });
        }
      } else {
        additionalPersonSince = null;
        additionalPersonReported = false;
      }

      if (observation.phoneDetected) {
        phoneDetectedSince ??= now;
        if (!phoneReported && now - phoneDetectedSince >= config.detectionIntervalMs) {
          phoneReported = true;
          reportFlag("PHONE_DETECTED", {
            confidence: observation.phoneConfidence ?? undefined,
            detector: "YOLOX-Nano",
          });
        }
      } else {
        phoneDetectedSince = null;
        phoneReported = false;
      }
    };
    objectWorker.onerror = (error) => {
      processingObjectFrame = false;
      objectWorkerReady = false;
      setIsDetectionReady(false);
      setObjectWarning(`Phone/person detection worker failed: ${error.message}`);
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
      objectWorker.postMessage({
        type: "initialize",
        phoneConfidence: config.phoneConfidence,
        personConfidence: config.personConfidence,
      });
      try {
        await video.play();
      } catch (error) {
        setCameraWarning(error instanceof Error ? `Camera preview failed: ${error.message}` : "Camera preview failed.");
      }
      interval = window.setInterval(async () => {
        if (!active || video.readyState < 2 || !video.videoWidth) return;
        const now = Date.now();
        inspectBrightness(now);
        if (workerReady && !processingFaceFrame) {
          processingFaceFrame = true;
          try {
            const bitmap = await createImageBitmap(video);
            if (!active) {
              bitmap.close();
            } else {
              worker.postMessage({ type: "frame", bitmap, timestamp: now }, [bitmap]);
            }
          } catch (error) {
            processingFaceFrame = false;
            setCameraWarning(error instanceof Error ? `Camera frame could not be analyzed: ${error.message}` : "Camera frame could not be analyzed.");
          }
        }
        if (objectWorkerReady && !processingObjectFrame) {
          processingObjectFrame = true;
          try {
            const pixels = captureObjectFrame();
            if (!pixels) {
              processingObjectFrame = false;
              return;
            }
            if (!active) {
              processingObjectFrame = false;
            } else {
              objectWorker.postMessage({ type: "frame", pixels: pixels.buffer }, [pixels.buffer]);
            }
          } catch (error) {
            processingObjectFrame = false;
            setCameraWarning(error instanceof Error ? `Object detection frame could not be analyzed: ${error.message}` : "Object detection frame could not be analyzed.");
          }
        }
      }, config.detectionIntervalMs);
    };

    void initialize();

    return () => {
      active = false;
      if (interval !== null) window.clearInterval(interval);
      worker.terminate();
      objectWorker.terminate();
      video.pause();
      video.srcObject = null;
    };
  }, [isEnabled, stream]);

  const warning = [faceWarning, objectWarning, cameraWarning].filter(Boolean).join(" ") || null;
  return { faceStatus, warning, violationCount, isDetectionReady };
}
