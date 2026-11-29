import {
  sendCodingAssessmentInvitationEmail,
  sendTechnicalAssessmentInvitationEmail,
  sendHRInterviewInvitationEmail,
} from "./mailer.js";
import Company from "../models/Company.js";
import Invitation from "../models/Invitation.js";

export const TECHNICAL_ACCESS_WINDOW_MS = 4 * 60 * 60 * 1000;
export const HR_ACCESS_WINDOW_MS = 4 * 60 * 60 * 1000;

export async function promoteStudentToCodingAssessment({ student, drive, company, invitation, forceResendEmail = false }) {
  if (!student || !drive) return null;

  let comp = company;
  if (!comp && drive.company) comp = await Company.findById(drive.company);

  let inv = invitation;
  if (!inv) inv = await Invitation.findOne({ student: student._id, drive: drive._id });
  if (!inv?.token) throw new Error("Cannot activate Coding without a valid candidate invitation.");
  if (student.codingStatus === "Completed") {
    return { student, invitation: inv, alreadyPromoted: true };
  }

  const now = new Date();
  const windowHours = Number(drive.codingWindowDurationHours || 6);
  const expiresAt = new Date(now.getTime() + windowHours * 60 * 60 * 1000);
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const assessmentLink = `${clientUrl}/invite/${inv.token}`;

  student.currentRound = "Coding";
  student.codingStatus = "Active";
  student.codingInvitedAt = now;
  student.codingAccessStartsAt = now;
  student.codingAccessExpiresAt = expiresAt;
  inv.currentRound = "Coding";
  inv.codingStatus = "Active";
  inv.codingInvitedAt = now;
  inv.codingAccessStartsAt = now;
  inv.codingAccessExpiresAt = expiresAt;
  inv.expiresAt = expiresAt;

  if (forceResendEmail || !student.codingEmailSent) {
    try {
      const mailResult = await sendCodingAssessmentInvitationEmail({
        to: student.email,
        studentName: student.name,
        companyName: comp?.companyName || "the hiring team",
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        accessStartsAt: now,
        accessExpiresAt: expiresAt,
        assessmentLink,
      });
      student.codingEmailStatus = mailResult.status;
      student.codingEmailSent = mailResult.status === "sent";
      student.codingEmailError = undefined;
      inv.codingEmailStatus = mailResult.status;
      inv.codingEmailSent = mailResult.status === "sent";
      inv.codingEmailError = undefined;
    } catch (error) {
      console.error(`Failed to send coding assessment invitation email to ${student.email}:`, error?.message || error);
      student.codingEmailStatus = "failed";
      student.codingEmailSent = false;
      student.codingEmailError = error?.message || "Failed to send email";
      inv.codingEmailStatus = "failed";
      inv.codingEmailSent = false;
      inv.codingEmailError = error?.message || "Failed to send email";
    }
  }

  await student.save();
  await inv.save();
  return { student, invitation: inv };
}

export function getTechnicalAssessmentState(student, invitation) {
  if (student.technicalAssessmentStatus === "Completed" || student.technicalOralStatus === "Completed") {
    return "Completed";
  }

  const startsAt = invitation?.technicalAssessmentAccessStartsAt || student.technicalAssessmentAccessStartsAt;
  const expiresAt = invitation?.technicalAssessmentAccessExpiresAt || student.technicalAssessmentAccessExpiresAt;

  if (!startsAt || !expiresAt || student.technicalAssessmentStatus === "Not Selected" ||
      !(invitation?.technicalAssessmentEmailSent ?? student.technicalAssessmentEmailSent)) {
    return "Not Selected";
  }

  const now = Date.now();
  const startTime = new Date(startsAt).getTime();
  const expiryTime = new Date(expiresAt).getTime();

  if (Number.isFinite(expiryTime) && now > expiryTime) {
    return "Expired";
  }

  if (Number.isFinite(startTime) && now < startTime) {
    return "Shortlisted";
  }

  if (student.technicalOralStatus === "In Progress") {
    return "In Progress";
  }

  return "Active";
}

export async function promoteStudentToTechnicalAssessment({ student, drive, company, invitation, forceResendEmail = false, codingScore }) {
  if (!student || !drive) return null;

  let comp = company;
  if (!comp && drive.company) {
    comp = await Company.findById(drive.company);
  }

  let inv = invitation;
  if (!inv) {
    inv = await Invitation.findOne({ student: student._id, drive: drive._id });
  }
  if (!inv?.token) {
    throw new Error("Cannot activate Technical Oral without a valid candidate invitation.");
  }

  const isAlreadyPromoted =
    student.technicalAssessmentStatus === "Active" ||
    student.technicalAssessmentStatus === "In Progress" ||
    student.technicalAssessmentStatus === "Completed" ||
    student.technicalOralStatus === "Completed";

  const shouldSendEmail = forceResendEmail || !student.technicalAssessmentEmailSent || !isAlreadyPromoted;

  if (isAlreadyPromoted && !shouldSendEmail) {
    return { student, invitation: inv, alreadyPromoted: true };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + TECHNICAL_ACCESS_WINDOW_MS);
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const assessmentLink = `${clientUrl}/invite/${inv.token}`;

  student.currentRound = "Technical Oral";
  student.technicalAssessmentStatus = "Active";
  student.technicalAssessmentInvitedAt = now;
  student.technicalAssessmentAccessStartsAt = now;
  student.technicalAssessmentAccessExpiresAt = expiresAt;
  student.technicalOralStatus = student.technicalOralStatus === "In Progress" ? "In Progress" : "Not Started";

  if (student.assessmentStatus !== "Completed") {
    student.assessmentStatus = "Completed";
    student.completedAt = student.completedAt || now;
  }

  if (inv) {
    inv.currentRound = "Technical Oral";
    inv.technicalAssessmentStatus = "Active";
    inv.technicalAssessmentInvitedAt = now;
    inv.technicalAssessmentAccessStartsAt = now;
    inv.technicalAssessmentAccessExpiresAt = expiresAt;
    inv.expiresAt = expiresAt;
    inv.technicalOralStatus = inv.technicalOralStatus === "In Progress" ? "In Progress" : "Not Started";
    if (inv.assessmentStatus !== "Completed") {
      inv.assessmentStatus = "Completed";
      inv.completedAt = inv.completedAt || now;
    }
  }

  if (shouldSendEmail) {
    try {
      const aptitudeScore = student.aptitudeScore ?? student.score;
      const mailResult = await sendTechnicalAssessmentInvitationEmail({
        to: student.email,
        studentName: student.name,
        companyName: comp?.companyName || "the hiring team",
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        accessStartsAt: now,
        accessExpiresAt: expiresAt,
        assessmentLink,
        codingScore: codingScore ?? student.codingScore,
      });

      student.technicalAssessmentEmailStatus = mailResult.status;
      student.technicalAssessmentEmailSent = mailResult.status === "sent";
      student.technicalAssessmentEmailError = undefined;

      if (inv) {
        inv.technicalAssessmentEmailStatus = mailResult.status;
        inv.technicalAssessmentEmailSent = mailResult.status === "sent";
        inv.technicalAssessmentEmailError = undefined;
      }
    } catch (error) {
      console.error(`Failed to send technical assessment invitation email to ${student.email}:`, error?.message || error);
      student.technicalAssessmentEmailStatus = "failed";
      student.technicalAssessmentEmailSent = false;
      student.technicalAssessmentEmailError = error?.message || "Failed to send email";

      if (inv) {
        inv.technicalAssessmentEmailStatus = "failed";
        inv.technicalAssessmentEmailSent = false;
        inv.technicalAssessmentEmailError = error?.message || "Failed to send email";
      }
    }
  }

  await student.save();
  if (inv) {
    await inv.save();
  }

  return { student, invitation: inv };
}

export function getHRAssessmentState(student, invitation) {
  if (student.hrStatus === "Completed" || (student.hrScore !== null && student.hrScore !== undefined)) {
    return "Completed";
  }

  const startsAt = invitation?.hrAccessStartsAt || student.hrAccessStartsAt;
  const expiresAt = invitation?.hrAccessExpiresAt || student.hrAccessExpiresAt;

  if (!startsAt || !expiresAt || student.hrStatus === "Not Selected" ||
      !(invitation?.hrEmailSent ?? student.hrEmailSent)) {
    return "Not Selected";
  }

  const now = Date.now();
  const startTime = new Date(startsAt).getTime();
  const expiryTime = new Date(expiresAt).getTime();

  if (Number.isFinite(expiryTime) && now > expiryTime) {
    return "Expired";
  }

  if (Number.isFinite(startTime) && now < startTime) {
    return "Shortlisted";
  }

  if (student.hrStatus === "In Progress") {
    return "In Progress";
  }

  return "Active";
}

export async function promoteStudentToHRAssessment({ student, drive, company, invitation, forceResendEmail = false }) {
  if (!student || !drive) return null;

  let comp = company;
  if (!comp && drive.company) {
    comp = await Company.findById(drive.company);
  }

  let inv = invitation;
  if (!inv) {
    inv = await Invitation.findOne({ student: student._id, drive: drive._id });
  }
  if (!inv?.token) {
    throw new Error("Cannot activate HR without a valid candidate invitation.");
  }

  const isAlreadyPromoted =
    student.hrStatus === "Active" ||
    student.hrStatus === "In Progress" ||
    student.hrStatus === "Completed";

  const shouldSendEmail = forceResendEmail || !student.hrEmailSent || !isAlreadyPromoted;

  if (isAlreadyPromoted && !shouldSendEmail) {
    return { student, invitation: inv, alreadyPromoted: true };
  }

  const now = new Date();
  const windowHours = Number(drive.hrWindowHours || 4);
  const expiresAt = new Date(now.getTime() + windowHours * 60 * 60 * 1000);
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "");
  const assessmentLink = `${clientUrl}/invite/${inv.token}`;

  student.currentRound = "HR";
  student.hrStatus = student.hrStatus === "In Progress" ? "In Progress" : "Active";
  student.hrInvitedAt = student.hrInvitedAt || now;
  student.hrAccessStartsAt = student.hrAccessStartsAt || now;
  student.hrAccessExpiresAt = expiresAt;

  if (inv) {
    inv.currentRound = "HR";
    inv.hrStatus = student.hrStatus;
    inv.hrInvitedAt = student.hrInvitedAt;
    inv.hrAccessStartsAt = student.hrAccessStartsAt;
    inv.hrAccessExpiresAt = expiresAt;
    inv.expiresAt = expiresAt;
  }

  if (shouldSendEmail) {
    try {
      const mailResult = await sendHRInterviewInvitationEmail({
        to: student.email,
        studentName: student.name,
        companyName: comp?.companyName || "the hiring team",
        driveName: drive.driveName,
        jobRole: drive.jobRole,
        accessStartsAt: student.hrAccessStartsAt,
        accessExpiresAt: expiresAt,
        assessmentLink,
      });

      student.hrEmailStatus = mailResult.status;
      student.hrEmailSent = mailResult.status === "sent";
      student.hrEmailError = undefined;

      if (inv) {
        inv.hrEmailStatus = mailResult.status;
        inv.hrEmailSent = mailResult.status === "sent";
        inv.hrEmailError = undefined;
      }
    } catch (error) {
      console.error(`Failed to send HR invitation email to ${student.email}:`, error?.message || error);
      student.hrEmailStatus = "failed";
      student.hrEmailSent = false;
      student.hrEmailError = error?.message || "Failed to send email";

      if (inv) {
        inv.hrEmailStatus = "failed";
        inv.hrEmailSent = false;
        inv.hrEmailError = error?.message || "Failed to send email";
      }
    }
  }

  await student.save();
  if (inv) {
    await inv.save();
  }

  return { student, invitation: inv };
}
