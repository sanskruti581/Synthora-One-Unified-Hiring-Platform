export const YOLOX_CLASS_COUNT = 80;
export const YOLOX_FEATURE_COUNT = YOLOX_CLASS_COUNT + 5;
export const COCO_PERSON_CLASS_ID = 0;
export const COCO_CELL_PHONE_CLASS_ID = 67;

function intersectionOverUnion(left, right) {
  const width = Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left));
  const height = Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top));
  const intersection = width * height;
  const leftArea = Math.max(0, left.right - left.left) * Math.max(0, left.bottom - left.top);
  const rightArea = Math.max(0, right.right - right.left) * Math.max(0, right.bottom - right.top);
  return intersection / Math.max(leftArea + rightArea - intersection, Number.EPSILON);
}

function suppressOverlaps(candidates, threshold = 0.45) {
  const selected = [];
  candidates.sort((left, right) => right.confidence - left.confidence);

  for (const candidate of candidates) {
    if (selected.every((existing) => intersectionOverUnion(existing, candidate) <= threshold)) {
      selected.push(candidate);
    }
  }
  return selected;
}

export function summarizeYoloxOutput(
  output,
  { phoneConfidence = 0.65, personConfidence = 0.5 } = {},
) {
  if (!(output instanceof Float32Array) || output.length % YOLOX_FEATURE_COUNT !== 0) {
    throw new Error(`Unexpected YOLOX output; expected rows of ${YOLOX_FEATURE_COUNT} float values`);
  }

  const people = [];
  const phones = [];
  const rowCount = output.length / YOLOX_FEATURE_COUNT;

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const offset = rowIndex * YOLOX_FEATURE_COUNT;
    const objectness = output[offset + 4];
    if (objectness <= 0) continue;

    const centerX = output[offset];
    const centerY = output[offset + 1];
    const width = output[offset + 2];
    const height = output[offset + 3];
    if (![centerX, centerY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue;

    for (const [classId, threshold, candidates] of [
      [COCO_PERSON_CLASS_ID, personConfidence, people],
      [COCO_CELL_PHONE_CLASS_ID, phoneConfidence, phones],
    ]) {
      const confidence = objectness * output[offset + 5 + classId];
      if (!Number.isFinite(confidence) || confidence < threshold) continue;
      candidates.push({
        left: centerX - width / 2,
        top: centerY - height / 2,
        right: centerX + width / 2,
        bottom: centerY + height / 2,
        confidence,
      });
    }
  }

  const detectedPeople = suppressOverlaps(people);
  const detectedPhones = suppressOverlaps(phones);

  return {
    personCount: detectedPeople.length,
    personConfidence: detectedPeople.length
      ? Math.max(...detectedPeople.map((detection) => detection.confidence))
      : null,
    phoneDetected: detectedPhones.length > 0,
    phoneConfidence: detectedPhones.length
      ? Math.max(...detectedPhones.map((detection) => detection.confidence))
      : null,
  };
}
