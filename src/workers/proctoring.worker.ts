import { FaceDetector, FilesetResolver } from "@mediapipe/tasks-vision";

type WorkerRequest =
  | { type: "initialize"; minFaceConfidence: number }
  | { type: "frame"; bitmap: ImageBitmap; timestamp: number };

type WorkerResponse =
  | { type: "ready" }
  | { type: "error"; message: string }
  | {
      type: "result";
      faceCount: number;
      faceConfidence: number | null;
    };

let faceDetector: FaceDetector | null = null;
let lastTimestamp = 0;

const FACE_DETECTOR_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";

async function initialize(minFaceConfidence: number) {
  const wasmFiles = await FilesetResolver.forVisionTasks(WASM_PATH, true);
  faceDetector = await FaceDetector.createFromOptions(wasmFiles, {
    baseOptions: { modelAssetPath: FACE_DETECTOR_MODEL },
    runningMode: "VIDEO",
    minDetectionConfidence: minFaceConfidence,
  });
  postMessage({ type: "ready" } satisfies WorkerResponse);
}

function processFrame(bitmap: ImageBitmap, timestamp: number) {
  try {
    if (!faceDetector) {
      throw new Error("Camera face detector has not initialized");
    }

    const safeTimestamp = Number.isFinite(timestamp)
      ? Math.max(lastTimestamp + 1, Math.round(timestamp))
      : lastTimestamp + 1;
    if (timestamp <= lastTimestamp) {
      bitmap.close();
      return;
    }
    lastTimestamp = safeTimestamp;

    let detectedFaces: ReturnType<FaceDetector["detectForVideo"]>["detections"] = [];
    detectedFaces = faceDetector.detectForVideo(bitmap, safeTimestamp).detections;

    const result: WorkerResponse = {
      type: "result",
      faceCount: detectedFaces.length,
      faceConfidence: detectedFaces[0]?.categories[0]?.score ?? null,
    };
    postMessage(result);
  } catch (error) {
    postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Proctoring frame analysis failed",
    } satisfies WorkerResponse);
  } finally {
    bitmap.close();
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type === "initialize") {
    void initialize(event.data.minFaceConfidence).catch((error: unknown) => {
      postMessage({
        type: "error",
        message: error instanceof Error ? error.message : "Proctoring models failed to initialize",
      } satisfies WorkerResponse);
    });
    return;
  }
  if (event.data.type === "frame") processFrame(event.data.bitmap, event.data.timestamp);
};
