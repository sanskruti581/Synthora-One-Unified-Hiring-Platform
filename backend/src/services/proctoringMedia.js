import mongoose from "mongoose";
import ProctoringEvent from "../models/ProctoringEvent.js";

const BUCKET_NAME = "proctoring_snapshots";
const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

function getBucket() {
  const db = mongoose.connection.db;
  if (!db) throw new Error("MongoDB is not connected");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

export function saveProctoringSnapshot(file, eventId) {
  return new Promise((resolve, reject) => {
    const bucket = getBucket();
    const uploadStream = bucket.openUploadStream(`${eventId}-${Date.now()}`, {
      contentType: file.mimetype,
      metadata: { eventId: String(eventId) },
    });
    uploadStream.on("error", reject);
    uploadStream.on("finish", () => resolve(uploadStream.id));
    uploadStream.end(file.buffer);
  });
}

export async function deleteProctoringSnapshot(snapshotId) {
  await getBucket().delete(new mongoose.Types.ObjectId(snapshotId));
}

export async function getProctoringSnapshotStream(snapshotId) {
  const id = new mongoose.Types.ObjectId(snapshotId);
  const files = await getBucket().find({ _id: id }).toArray();
  if (!files.length) throw new Error("Snapshot file expired or does not exist");
  return {
    contentType: ["image/jpeg", "image/png"].includes(files[0].contentType) ? files[0].contentType : "application/octet-stream",
    stream: getBucket().openDownloadStream(id),
  };
}

export async function cleanupExpiredProctoringSnapshots(now = new Date()) {
  const expiredEvents = await ProctoringEvent.find({
    snapshotId: { $ne: null },
    snapshotExpiresAt: { $lte: now },
  }).select("_id snapshotId");

  for (const event of expiredEvents) {
    try {
      await deleteProctoringSnapshot(event.snapshotId);
      await ProctoringEvent.updateOne(
        { _id: event._id, snapshotId: event.snapshotId },
        { $unset: { snapshotId: 1, snapshotExpiresAt: 1 } },
      );
    } catch (error) {
      if ([16, 26].includes(error.code) || error.codeName === "NamespaceNotFound") {
        await ProctoringEvent.updateOne(
          { _id: event._id, snapshotId: event.snapshotId },
          { $unset: { snapshotId: 1, snapshotExpiresAt: 1 } },
        );
      } else {
        console.error(`[proctoring] Could not delete expired snapshot ${event.snapshotId}:`, error.message);
      }
    }
  }
}

export function startProctoringRetentionCleanup() {
  const run = () => cleanupExpiredProctoringSnapshots().catch((error) => {
    console.error("[proctoring] Snapshot retention cleanup failed:", error.message);
  });
  void run();
  const timer = setInterval(run, CLEANUP_INTERVAL_MS);
  timer.unref?.();
  return timer;
}
