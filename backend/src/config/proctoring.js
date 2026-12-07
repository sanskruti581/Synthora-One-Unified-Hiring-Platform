function numericSetting(name, fallback, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

export function getProctoringConfig() {
  return {
    faceMissingTime: numericSetting("PROCTORING_FACE_MISSING_MS", 5000, 1000),
    lookingAwayTime: numericSetting("PROCTORING_LOOKING_AWAY_MS", 7000, 2000),
    candidateMissingTime: numericSetting("PROCTORING_CANDIDATE_MISSING_MS", 5000, 1000),
    brightnessThreshold: numericSetting("PROCTORING_BRIGHTNESS_THRESHOLD", 35, 1, 255),
    phoneConfidence: numericSetting("PROCTORING_PHONE_CONFIDENCE", 0.65, 0.1, 1),
    personConfidence: numericSetting("PROCTORING_PERSON_CONFIDENCE", 0.5, 0.1, 1),
    multipleFaceThreshold: numericSetting("PROCTORING_MULTIPLE_FACE_THRESHOLD", 1, 1, 4),
    detectionIntervalMs: numericSetting("PROCTORING_DETECTION_INTERVAL_MS", 1500, 500, 10000),
    snapshotRetentionDays: numericSetting("PROCTORING_SNAPSHOT_RETENTION_DAYS", 90, 1, 365),
    eventRetentionDays: numericSetting("PROCTORING_EVENT_RETENTION_DAYS", 365, 365, 365),
  };
}
