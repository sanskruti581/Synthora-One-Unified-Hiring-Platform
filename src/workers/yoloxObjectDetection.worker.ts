import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import wasmModuleUrl from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import { summarizeYoloxOutput } from "../utils/yoloxPostprocessing.js";

type WorkerRequest =
  | { type: "initialize"; phoneConfidence: number; personConfidence: number }
  | { type: "frame"; pixels: ArrayBuffer };

type WorkerResponse =
  | { type: "ready" }
  | { type: "error"; message: string }
  | {
      type: "result";
      personCount: number;
      personConfidence: number | null;
      phoneDetected: boolean;
      phoneConfidence: number | null;
    };

const INPUT_SIZE = 416;
const COCO_FEATURE_COUNT = 85;
let session: ort.InferenceSession | null = null;
let phoneConfidenceThreshold = 0.65;
let personConfidenceThreshold = 0.5;
let processing = false;

function createInputTensor(buffer: ArrayBuffer) {
  const pixels = new Uint8ClampedArray(buffer);
  const planeSize = INPUT_SIZE * INPUT_SIZE;
  if (pixels.length !== planeSize * 4) {
    throw new Error("YOLOX frame must contain RGBA pixels at the configured input size");
  }
  const tensorData = new Float32Array(planeSize * 3);

  for (let pixel = 0; pixel < planeSize; pixel += 1) {
    const source = pixel * 4;
    tensorData[pixel] = pixels[source + 2];
    tensorData[planeSize + pixel] = pixels[source + 1];
    tensorData[planeSize * 2 + pixel] = pixels[source];
  }

  return new ort.Tensor("float32", tensorData, [1, 3, INPUT_SIZE, INPUT_SIZE]);
}

async function initialize() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: wasmModuleUrl };
  const modelUrl = new URL(`${import.meta.env.BASE_URL}models/yolox_nano.onnx`, self.location.origin).href;
  session = await ort.InferenceSession.create(modelUrl, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  if (session.outputNames.length !== 1) {
    throw new Error("YOLOX-Nano model must expose exactly one output tensor");
  }
  postMessage({ type: "ready" } satisfies WorkerResponse);
}

async function processFrame(pixels: ArrayBuffer) {
  if (processing) {
    return;
  }
  processing = true;
  try {
    if (!session) throw new Error("YOLOX detector is not initialized");
    const inputName = session.inputNames[0];
    const input = createInputTensor(pixels);
    const outputs = await session.run({ [inputName]: input });
    const output = outputs[session.outputNames[0]];
    if (!output || output.dims[output.dims.length - 1] !== COCO_FEATURE_COUNT || !(output.data instanceof Float32Array)) {
      throw new Error("YOLOX model output does not match the expected COCO detection format");
    }
    const result = summarizeYoloxOutput(output.data, {
      phoneConfidence: phoneConfidenceThreshold,
      personConfidence: personConfidenceThreshold,
    });
    postMessage({ type: "result", ...result } satisfies WorkerResponse);
  } catch (error) {
    postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "YOLOX frame analysis failed",
    } satisfies WorkerResponse);
  } finally {
    processing = false;
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  if (event.data.type === "initialize") {
    phoneConfidenceThreshold = event.data.phoneConfidence;
    personConfidenceThreshold = event.data.personConfidence;
    void initialize().catch((error: unknown) => {
      postMessage({
        type: "error",
        message: error instanceof Error ? error.message : "YOLOX model failed to initialize",
      } satisfies WorkerResponse);
    });
    return;
  }
  void processFrame(event.data.pixels);
};
