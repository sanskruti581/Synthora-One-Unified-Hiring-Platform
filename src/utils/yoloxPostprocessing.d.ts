export const YOLOX_CLASS_COUNT: number;
export const YOLOX_FEATURE_COUNT: number;
export const COCO_PERSON_CLASS_ID: number;
export const COCO_CELL_PHONE_CLASS_ID: number;

export function summarizeYoloxOutput(
  output: Float32Array,
  thresholds?: { phoneConfidence?: number; personConfidence?: number },
): {
  personCount: number;
  personConfidence: number | null;
  phoneDetected: boolean;
  phoneConfidence: number | null;
};
