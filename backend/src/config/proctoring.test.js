import test from "node:test";
import assert from "node:assert/strict";
import { getProctoringConfig } from "./proctoring.js";

test("proctoring configuration exposes valid phone and person confidence thresholds", () => {
  const originalPhoneConfidence = process.env.PROCTORING_PHONE_CONFIDENCE;
  const originalPersonConfidence = process.env.PROCTORING_PERSON_CONFIDENCE;

  try {
    process.env.PROCTORING_PHONE_CONFIDENCE = "0.82";
    process.env.PROCTORING_PERSON_CONFIDENCE = "2";
    const config = getProctoringConfig();

    assert.equal(config.phoneConfidence, 0.82);
    assert.equal(config.personConfidence, 1);
  } finally {
    if (originalPhoneConfidence === undefined) delete process.env.PROCTORING_PHONE_CONFIDENCE;
    else process.env.PROCTORING_PHONE_CONFIDENCE = originalPhoneConfidence;
    if (originalPersonConfidence === undefined) delete process.env.PROCTORING_PERSON_CONFIDENCE;
    else process.env.PROCTORING_PERSON_CONFIDENCE = originalPersonConfidence;
  }
});
