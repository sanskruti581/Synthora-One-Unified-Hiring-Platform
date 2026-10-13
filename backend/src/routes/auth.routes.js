import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Company from "../models/Company.js";
import Student from "../models/Student.js";
import HiringDrive from "../models/HiringDrive.js";
import Invitation from "../models/Invitation.js";

const router = Router();

router.post("/login", async (req, res) => {
  try {
    const { email, username, password } = req.body;
    const loginIdentifier = String(email || username || "").trim().toLowerCase();

    if (!loginIdentifier || !password) {
      return res.status(400).json({ message: "Email or username and password are required" });
    }

    const company = await Company.findOne({
      $or: [{ email: loginIdentifier }, { username: loginIdentifier }],
      accountStatus: { $ne: "Inactive" },
    });

    if (company && (await bcrypt.compare(password, company.passwordHash))) {
      const token = jwt.sign({ id: company._id, userType: "company" }, process.env.JWT_SECRET || "dev-secret", { expiresIn: "7d" });
      return res.json({ userType: "company", token });
    }

    const escapedIdentifier = loginIdentifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const student = await Student.findOne({ email: new RegExp(`^${escapedIdentifier}$`, "i") }).sort({ createdAt: -1 });

    if (student && (await bcrypt.compare(password, student.passwordHash))) {
      const drive = await HiringDrive.findById(student.drive);

      if (!drive) {
        return res.status(403).json({ message: "Student assessment drive is not available" });
      }

      // Login is now always allowed for students with valid credentials.
      // Assessment start is enforced separately by the assessment routes (examStartAt check).

      const loginUpdate = { lastLogin: new Date() };

      if (student.assessmentStatus === "Pending") {
        loginUpdate.assessmentStatus = "Logged In";
      }

      await Student.findByIdAndUpdate(student._id, loginUpdate);
      await Invitation.findOneAndUpdate(
        { student: student._id, drive: student.drive },
        loginUpdate,
      );

      const token = jwt.sign({ id: student._id, userType: "student" }, process.env.JWT_SECRET || "dev-secret", { expiresIn: "1d" });
      return res.json({ userType: "student", token });
    }

    return res.status(401).json({ message: "Invalid email or password" });
  } catch (error) {
    console.error("Login failed:", error);
    return res.status(500).json({ message: "Login failed. Please try again." });
  }
});

export default router;
