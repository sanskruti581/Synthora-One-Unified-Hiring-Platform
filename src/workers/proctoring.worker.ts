import { FaceDetector, FaceLandmarker, FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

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
      headDirection: "CENTER" | "LEFT" | "RIGHT" | "UP" | "DOWN";
      bodyCount: number;
    };

let faceDetector: FaceDetector | null = null;
let faceLandmarker: FaceLandmarker | null = null;
let poseLandmarker: PoseLandmarker | null = null;

const FACE_DETECTOR_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const FACE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const POSE_LANDMARKER_MODEL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";

function getHeadDirection(landmarks: Array<{ x: number; y: number }>) {
  const nose = landmarks[1];
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const upperLip = landmarks[13];
  if (!nose || !leftEye || !rightEye || !upperLip) return "CENTER" as const;

  const eyeCenterX = (leftEye.x + rightEye.x) / 2;
  const eyeSpan = Math.abs(rightEye.x - leftEye.x);
  const horizontalOffset = (nose.x - eyeCenterX) / Math.max(eyeSpan, 0.01);
  if (horizontalOffset < -0.18) return "LEFT" as const;
  if (horizontalOffset > 0.18) return "RIGHT" as const;

  const eyeCenterY = (leftEye.y + rightEye.y) / 2;
  const faceHeight = Math.abs(upperLip.y - eyeCenterY);
  const verticalOffset = (nose.y - eyeCenterY) / Math.max(faceHeight, 0.01);
  if (verticalOffset < 0.65) return "UP" as const;
  if (verticalOffset > 1.15) return "DOWN" as const;
  return "CENTER" as const;
}

async function initialize(minFaceConfidence: number) {
  const wasmFiles = await FilesetResolver.forVisionTasks(WASM_PATH);
  faceDetector = await FaceDetector.createFromOptions(wasmFiles, {
    baseOptions: { modelAssetPath: FACE_DETECTOR_MODEL },
    runningMode: "VIDEO",
    minDetectionConfidence: minFaceConfidence,
  });
  faceLandmarker = await FaceLandmarker.createFromOptions(wasmFiles, {
    baseOptions: { modelAssetPath: FACE_LANDMARKER_MODEL },
    runningMode: "VIDEO",
    numFaces: 3,
    minFaceDetectionConfidence: minFaceConfidence,
    minFacePresenceConfidence: minFaceConfidence,
  });
  poseLandmarker = await PoseLandmarker.createFromOptions(wasmFiles, {
    baseOptions: { modelAssetPath: POSE_LANDMARKER_MODEL },
    runningMode: "VIDEO",
    numPoses: 3,
  });
  postMessage({ type: "ready" } satisfies WorkerResponse);
}

function processFrame(bitmap: ImageBitmap, timestamp: number) {
  try {
    if (!faceDetector || !faceLandmarker || !poseLandmarker) {
      throw new Error("Proctoring detector has not initialized");
    }

    const detectedFaces = faceDetector.detectForVideo(bitmap, timestamp).detections;
    const landmarks = faceLandmarker.detectForVideo(bitmap, timestamp).faceLandmarks;
    const poses = poseLandmarker.detectForVideo(bitmap, timestamp).landmarks;

    const result: WorkerResponse = {
      type: "result",
      faceCount: Math.max(detectedFaces.length, landmarks.length),
      faceConfidence: detectedFaces[0]?.categories[0]?.score ?? null,
      headDirection: landmarks[0] ? getHeadDirection(landmarks[0]) : "CENTER",
      bodyCount: poses.length,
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
