import test from "node:test";
import assert from "node:assert/strict";
import { summarizeYoloxOutput, YOLOX_FEATURE_COUNT } from "./yoloxPostprocessing.js";

function detection({ x, y, width, height, objectness = 1, person = 0, phone = 0 }) {
  const row = new Float32Array(YOLOX_FEATURE_COUNT);
  row[0] = x;
  row[1] = y;
  row[2] = width;
  row[3] = height;
  row[4] = objectness;
  row[5] = person;
  row[5 + 67] = phone;
  return row;
}

function tensor(...rows) {
  return Float32Array.from(rows.flatMap((row) => [...row]));
}

test("reports a phone only when its combined confidence clears the configured threshold", () => {
  const rows = tensor(
    detection({ x: 120, y: 120, width: 40, height: 60, phone: 0.8, objectness: 0.9 }),
    detection({ x: 250, y: 250, width: 40, height: 60, phone: 0.5, objectness: 0.9 }),
  );

  const result = summarizeYoloxOutput(rows, { phoneConfidence: 0.7 });
  assert.equal(result.phoneDetected, true);
  assert.ok(Math.abs(result.phoneConfidence - 0.72) < 0.0001);
});

test("counts separate people while suppressing overlapping detections of the same person", () => {
  const rows = tensor(
    detection({ x: 100, y: 100, width: 80, height: 160, person: 0.9 }),
    detection({ x: 102, y: 102, width: 80, height: 160, person: 0.8 }),
    detection({ x: 300, y: 100, width: 80, height: 160, person: 0.85 }),
  );

  const result = summarizeYoloxOutput(rows, { personConfidence: 0.5 });
  assert.equal(result.personCount, 2);
  assert.ok(Math.abs(result.personConfidence - 0.9) < 0.0001);
});

test("rejects malformed output tensors instead of silently reporting no detections", () => {
  assert.throws(() => summarizeYoloxOutput(new Float32Array(10)), /Unexpected YOLOX output/);
});
