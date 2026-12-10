import { useEffect, useState } from "react";

interface UseFaceDetectionOptions {
  stream: MediaStream | null;
  isEnabled: boolean;
}

interface FaceDetectionResult {
  faceCount: number;
  isFacePresent: boolean;
  faceConfidence: number | null;
}

interface WorkerResponse {
  type: "ready" | "error" | "result";
  message?: string;
  faceCount?: number;
  faceConfidence?: number | null;
}

export function useFaceDetection({ stream, isEnabled }: UseFaceDetectionOptions) {
  const [faceStatus, setFaceStatus] = useState<FaceDetectionResult>({
    faceCount: 0,
    isFacePresent: false,
    faceConfidence: null,
  });
  const [warning, setWarning] = useState<string | null>(null);
  const [isDetectionReady, setIsDetectionReady] = useState(false);

  useEffect(() => {
    if (!isEnabled || !stream) {
      setFaceStatus({
        faceCount: 0,
        isFacePresent: false,
        faceConfidence: null,
      });
      setWarning(null);
      setIsDetectionReady(false);
      return;
    }

    let active = true;
    let workerReady = false;
    let processingFrame = false;
    let interval: number | null = null;
    let monotonicMediaPipeTimestamp = 0;
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    const worker = new Worker(new URL("../workers/proctoring.worker.ts", import.meta.url), { type: "module" });

    const handleTrackEnded = () => {
      setWarning("Camera disconnected. Reconnect the camera and retry before continuing.");
      setIsDetectionReady(false);
    };
    stream.getVideoTracks().forEach((track) => track.addEventListener("ended", handleTrackEnded));

    worker.onmessage = (message: MessageEvent<WorkerResponse>) => {
      if (!active) return;
      const observation = message.data;
      if (observation.type === "ready") {
        workerReady = true;
        setIsDetectionReady(true);
        setWarning(null);
        return;
      }
      if (observation.type === "error") {
        processingFrame = false;
        workerReady = false;
        setIsDetectionReady(false);
        setWarning("Camera analysis is temporarily unavailable.");
        return;
      }
      processingFrame = false;
      const faceCount = observation.faceCount || 0;
      setFaceStatus({
        faceCount,
        isFacePresent: faceCount > 0,
        faceConfidence: observation.faceConfidence ?? null,
      });
    };
    worker.onerror = () => {
      processingFrame = false;
      setIsDetectionReady(false);
      setWarning("Camera analysis worker could not start. Reload this assessment or use a supported browser.");
    };

    const initialize = async () => {
      worker.postMessage({ type: "initialize", minFaceConfidence: 0.5 });
      try {
        await video.play();
      } catch (error) {
        setWarning(error instanceof Error ? `Camera preview failed: ${error.message}` : "Camera preview failed.");
      }
      interval = window.setInterval(async () => {
        if (!active || !workerReady || processingFrame || video.readyState < 2 || !video.videoWidth) return;
        processingFrame = true;
        try {
          const bitmap = await createImageBitmap(video);
          if (!active) {
            bitmap.close();
            processingFrame = false;
            return;
          }
          const timestamp = Math.max(monotonicMediaPipeTimestamp + 1, Math.round(performance.now()));
          monotonicMediaPipeTimestamp = timestamp;
          worker.postMessage({ type: "frame", bitmap, timestamp }, [bitmap]);
        } catch (error) {
          processingFrame = false;
          setWarning(error instanceof Error ? `Camera frame could not be analyzed: ${error.message}` : "Camera frame could not be analyzed.");
        }
      }, 1500);
    };

    void initialize();

    return () => {
      active = false;
      if (interval !== null) window.clearInterval(interval);
      worker.terminate();
      stream.getVideoTracks().forEach((track) => track.removeEventListener("ended", handleTrackEnded));
      video.pause();
      video.srcObject = null;
    };
  }, [isEnabled, stream]);

  return { faceStatus, warning, isDetectionReady };
}
