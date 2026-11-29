// backend/src/controllers/drive.controller.js
import HiringDrive from "../models/HiringDrive.js";
import Student from "../models/Student.js";
import Invitation from "../models/Invitation.js";
import parseStudentFile from "../utils/parseStudentFile.js";
import { sendStudentInvitationEmail } from "../utils/mailer.js";

/**
 * Invite all students listed in the drive's uploaded Excel/CSV file.
 * Creates Student docs (if not existing), Invitation docs and sends the email.
 * Returns the created Invitation array.
 */
export async function inviteStudentsForDrive(driveId, scheduleInfo) {
  const drive = await HiringDrive.findById(driveId);
  if (!drive) throw new Error("Drive not found");

  // The uploaded student file buffer is stored in drive.studentFile?.data (Mongo BinData)
  const fileBuffer = drive.studentFile?.data;
  if (!fileBuffer) throw new Error("No student file attached to drive");

  const rows = await parseStudentFile(fileBuffer, drive.studentFile?.originalName || "students.xlsx");
  // rows expected as [{ name, email }]
  const invitations = [];

  for (const { name, email } of rows) {
    // Upsert student record
    let student = await Student.findOne({ email });
    if (!student) {
      student = await Student.create({ name: name || email, email });
    }

    // Create invitation (if not already existent for this drive & student)
    const existing = await Invitation.findOne({ drive: driveId, student: student._id });
    if (existing) continue; // avoid duplicate invites

    const inv = await Invitation.create({
      drive: driveId,
      student: student._id,
      status: "invited",
      emailSent: false,
    });

    // Send email using the common mailer helper
    await sendStudentInvitationEmail(email, name || email, driveId, scheduleInfo);

    inv.emailSent = true;
    await inv.save();
    invitations.push(inv);
  }

  return invitations;
}

