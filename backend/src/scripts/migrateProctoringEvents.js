import dotenv from "dotenv";
import mongoose from "mongoose";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { connectDatabase } from "../config/db.js";
import ProctoringEvent from "../models/ProctoringEvent.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, "../../.env") });

async function migrateProctoringEvents() {
  await connectDatabase();
  const migrationQuery = {
    $or: [
      { expiresAt: { $exists: false } },
      { status: { $exists: false } },
      { reviewedBy: { $exists: false } },
      { reviewNotes: { $exists: false } },
      { snapshotId: { $exists: false } },
      { snapshotExpiresAt: { $exists: false } },
      { confidence: { $exists: false } },
    ],
  };
  const cursor = ProctoringEvent.collection.find(migrationQuery, {
    projection: { _id: 1, createdAt: 1, expiresAt: 1, status: 1, reviewedBy: 1, reviewNotes: 1, snapshotId: 1, snapshotExpiresAt: 1, confidence: 1 },
  });

  let migrated = 0;
  for await (const event of cursor) {
    const expiresAt = event.expiresAt || new Date((event.createdAt || new Date()).getTime() + 365 * 86400000);
    await ProctoringEvent.collection.updateOne(
      { _id: event._id },
      {
        $set: {
          expiresAt,
          status: event.status || "pending",
          reviewedBy: event.reviewedBy || null,
          reviewNotes: event.reviewNotes || "",
          snapshotId: event.snapshotId || null,
          snapshotExpiresAt: event.snapshotExpiresAt || null,
          confidence: event.confidence ?? null,
        },
      },
    );
    migrated += 1;
  }

  await ProctoringEvent.createIndexes();
  console.log(`Proctoring migration complete; updated ${migrated} event record(s).`);
}

migrateProctoringEvents()
  .catch((error) => {
    console.error("Proctoring migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
