import { test, expect } from "@playwright/test";

test("self-hosted YOLOX model loads and analyzes an empty camera frame in a worker", async ({ page }) => {
  test.skip(
    !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.PLAYWRIGHT_BASE_URL || ""),
    "Set PLAYWRIGHT_BASE_URL to the local Vite server to run this model smoke test.",
  );
  test.setTimeout(90_000);
  await page.goto("/");

  const result = await page.evaluate(async () => {
    const worker = new Worker(
      new URL("/src/workers/yoloxObjectDetection.worker.ts", window.location.origin),
      { type: "module" },
    );
    try {
      await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("YOLOX worker initialization timed out")), 60_000);
        worker.onmessage = ({ data }) => {
          if (data.type === "ready") {
            window.clearTimeout(timeout);
            resolve();
          } else if (data.type === "error") {
            window.clearTimeout(timeout);
            reject(new Error(data.message));
          }
        };
        worker.onerror = (error) => {
          window.clearTimeout(timeout);
          reject(new Error(error.message));
        };
        worker.postMessage({ type: "initialize", phoneConfidence: 0.65, personConfidence: 0.5 });
      });

      return await new Promise((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("YOLOX inference timed out")), 30_000);
        worker.onmessage = ({ data }) => {
          if (data.type === "result") {
            window.clearTimeout(timeout);
            resolve(data);
          } else if (data.type === "error") {
            window.clearTimeout(timeout);
            reject(new Error(data.message));
          }
        };
        const input = document.createElement("canvas");
        input.width = 416;
        input.height = 416;
        const inputContext = input.getContext("2d");
        inputContext.fillStyle = "rgb(114, 114, 114)";
        inputContext.fillRect(0, 0, input.width, input.height);
        inputContext.fillStyle = "black";
        inputContext.fillRect(0, 0, 416, 312);
        const pixels = inputContext.getImageData(0, 0, input.width, input.height).data;
        worker.postMessage({ type: "frame", pixels: pixels.buffer }, [pixels.buffer]);
      });
    } finally {
      worker.terminate();
    }
  });

  expect(result.type).toBe("result");
  expect(result.personCount).toBe(0);
  expect(result.phoneDetected).toBe(false);
});
