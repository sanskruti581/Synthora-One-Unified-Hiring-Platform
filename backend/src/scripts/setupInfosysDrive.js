import crypto from "crypto";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import Company from "../models/Company.js";
import HiringDrive from "../models/HiringDrive.js";
import Student from "../models/Student.js";
import Invitation from "../models/Invitation.js";
import AptitudeQuestion from "../models/AptitudeQuestion.js";
import CodingQuestion from "../models/CodingQuestion.js";
import SimulationRecord from "../models/SimulationRecord.js";
import { createInvitationToken } from "../utils/tokens.js";

dotenv.config();
dotenv.config({ path: new URL("../../.env", import.meta.url) });

const companyEmail = "infosys.hr@synthora.local";
const username = "infosys.hr";
const students = [
  ["Diya Wakhare", "diyawakhare27@gmail.com"],
  ["Siddhi Thorat Ravande", "siddhithorat.ravande@gmail.com"],
  ["Mahima Vahadne", "mahimavahadne16@gmail.com"],
  ["Vrunda Shinde", "vrundashinde1275@gmail.com"],
  ["Vaishnavi Tipali", "tipalivaishnavi@gmail.com"],
  ["Sayali Deshmukh", "sayalideshmukh2807@gmail.com"],
  ["Pranjali Gaikwad", "pranjaligaikwad09@gmail.com"],
  ["Kalyani Walunj", "kalyaniwalunj7@gmail.com"],
  ["Aarti Jamdhade", "Aartijamdhade0708@gmail.com"],
  ["V. B. Patil", "patilvb3223@gmail.com"],
  ["Simran Muntode", "simranmuntode2005@gmail.com"],
  ["Sakshi", "sakshi.student01@example.com"],
  ["Sanskruti", "sanskruti.student02@example.com"],
  ["Sanvi", "sanvi.student03@example.com"],
  ["Sanika", "sanika.student04@example.com"],
  ["Vedanti", "vedanti.student05@example.com"],
  ["Sakshi Abak", "sakshiabak.student06@example.com"],
  ["Namrata Deshmukh", "namratadeshmukh07@example.com"],
  ["Shruti", "shruti.student08@example.com"],
  ["Pooja", "pooja.student09@example.com"],
  ["Rutuja", "rutuja.student10@example.com"],
  ["Tejaswini", "tejaswini.student11@example.com"],
  ["Pratiksha", "pratiksha.student12@example.com"],
  ["Mansi", "mansi.student13@example.com"],
  ["Isha", "isha.student14@example.com"],
];

const aptitude = [
  ["What is 15% of 200?", ["20", "25", "30", "35"], "30", "Quantitative Aptitude"],
  ["A car travels 150 km in 3 hours. What is its average speed?", ["40 km/h", "45 km/h", "50 km/h", "60 km/h"], "50 km/h", "Quantitative Aptitude"],
  ["If 5 pens cost ₹60, what do 8 pens cost at the same rate?", ["₹84", "₹90", "₹96", "₹100"], "₹96", "Quantitative Aptitude"],
  ["What is the simple interest on ₹1,000 at 5% per year for 2 years?", ["₹50", "₹100", "₹150", "₹200"], "₹100", "Quantitative Aptitude"],
  ["The ratio of two numbers is 2:3 and their sum is 40. What is the smaller number?", ["12", "16", "20", "24"], "16", "Quantitative Aptitude"],
  ["What is the next number: 3, 6, 12, 24, __?", ["36", "42", "48", "54"], "48", "Quantitative Aptitude"],
  ["A product priced at ₹800 is discounted by 10%. What is the sale price?", ["₹700", "₹720", "₹740", "₹760"], "₹720", "Quantitative Aptitude"],
  ["If x + 7 = 19, what is x?", ["10", "11", "12", "13"], "12", "Quantitative Aptitude"],
  ["What is the average of 8, 12, and 16?", ["10", "12", "14", "16"], "12", "Quantitative Aptitude"],
  ["A worker completes a job in 6 days. What fraction is completed in 1 day at a constant rate?", ["1/3", "1/5", "1/6", "1/8"], "1/6", "Quantitative Aptitude"],
  ["Which number is the odd one out?", ["9", "16", "25", " thirty-six"], " thirty-six", "Logical Reasoning"],
  ["If all roses are flowers and some flowers fade quickly, which must be true?", ["All roses fade quickly", "Some roses fade quickly", "All roses are flowers", "No flowers are roses"], "All roses are flowers", "Logical Reasoning"],
  ["Find the next letter: A, C, E, G, __", ["H", "I", "J", "K"], "I", "Logical Reasoning"],
  ["Ravi is taller than Mina. Mina is taller than Lee. Who is shortest?", ["Ravi", "Mina", "Lee", "Cannot tell"], "Lee", "Logical Reasoning"],
  ["If MONDAY is coded as NPOEBZ by shifting each letter forward one, how is CAT coded?", ["DBU", "DBT", "CBU", "EBU"], "DBU", "Logical Reasoning"],
  ["A is B's sister. B is C's father. How is A related to C?", ["Mother", "Aunt", "Sister", "Grandmother"], "Aunt", "Logical Reasoning"],
  ["Which direction is opposite to north-east?", ["North-west", "South-east", "South-west", "East"], ["South-west"], "Logical Reasoning"],
  ["Choose the pair with the same relationship: Bird : Nest", ["Bee : Hive", "Fish : Sky", "Cow : Den", "Dog : Feather"], "Bee : Hive", "Logical Reasoning"],
  ["If today is Tuesday, what day will it be 10 days from now?", ["Thursday", "Friday", "Saturday", "Sunday"], "Friday", "Logical Reasoning"],
  ["Arrange from smallest to largest: 0.5, 1/4, 0.75, 2/3. What is second?", ["0.5", "1/4", "0.75", "2/3"], "0.5", "Logical Reasoning"],
  ["Choose the grammatically correct sentence.", ["She have finished the work.", "She has finished the work.", "She finish the work.", "She finishing the work."], "She has finished the work.", "Verbal Ability"],
  ["Choose the closest meaning of 'brief'.", ["Concise", "Distant", "Loud", "Unclear"], "Concise", "Verbal Ability"],
  ["Choose the opposite of 'expand'.", ["Increase", "Enlarge", "Contract", "Extend"], "Contract", "Verbal Ability"],
  ["Fill in the blank: They arrived ___ the station on time.", ["at", "in", "on", "by"], "at", "Verbal Ability"],
  ["Which word is spelled correctly?", ["Accomodate", "Acommodate", "Accommodate", "Acomoddate"], "Accommodate", "Verbal Ability"],
  ["Choose the correct plural of 'analysis'.", ["Analysises", "Analyses", "Analysis", "Analysi"], "Analyses", "Verbal Ability"],
  ["Choose the best connector: I studied hard, ___ I passed the exam.", ["because", "so", "although", "unless"], "so", "Verbal Ability"],
  ["What does 'reliable' mean?", ["Can be trusted", "Very expensive", "Recently made", "Difficult to use"], "Can be trusted", "Verbal Ability"],
  ["Choose the correct sentence.", ["Neither answer are correct.", "Neither answer is correct.", "Neither answers is correct.", "Neither answer be correct."], "Neither answer is correct.", "Verbal Ability"],
  ["Complete the analogy: Author : Book :: Composer : __", ["Canvas", "Symphony", "Sculpture", "Recipe"], "Symphony", "Verbal Ability"],
];

const coding = [
  { title: "Python: Count Vowels", marks: 13, statement: "Write a Python function that returns the number of vowels in a string. Treat a, e, i, o, u case-insensitively.", sample: "hello", expected: "2" },
  { title: "Python: Two Sum", marks: 13, statement: "Given an integer array and a target, return the indices of two distinct values that sum to the target. Assume exactly one solution.", sample: "[2,7,11,15], target=9", expected: "[0,1]" },
  { title: "Python: Balanced Brackets", marks: 12, statement: "Given a string containing (), [], and {}, determine whether every bracket is correctly matched and nested.", sample: "{[()]}", expected: "true" },
  { title: "SQL: Department Headcount", marks: 12, statement: "Write a SQL query that returns each department id and its employee count, including only departments with at least two employees.", sample: "employees(department_id, employee_id)", expected: "GROUP BY department_id with HAVING COUNT(*) >= 2" },
];

function simulatedScores(index) {
  if (index < 3) return { aptitude: 11 + index, coding: 34 + index, oral: 7 + (index % 3), passed: false };
  if (index < 6) return { aptitude: 20 + (index % 3), coding: 18 + (index - 3) * 3, oral: 7 + (index % 3), passed: false };
  if (index < 8) return { aptitude: 22 + index, coding: 35 + index, oral: 3 + (index - 6), passed: false };
  return { aptitude: 21 + (index % 9), coding: 30 + (index % 21), oral: 6 + (index % 5), passed: true };
}

function simulatedSource(question, passed) {
  if (!passed) return "# SIMULATED INCOMPLETE ANSWER — not submitted by this student\npass";
  if (/vowel/i.test(question.title)) return "text = input().lower()\nprint(sum(ch in 'aeiou' for ch in text))";
  if (/two sum/i.test(question.title)) return "nums = list(map(int, input().split()))\ntarget = int(input())\nseen = {}\nfor i, value in enumerate(nums):\n    if target - value in seen:\n        print(seen[target - value], i)\n        break\n    seen[value] = i";
  if (/bracket/i.test(question.title)) return "s = input().strip()\npairs = {')': '(', ']': '[', '}': '{'}\nstack = []\nfor char in s:\n    if char in '([{': stack.append(char)\n    elif not stack or stack.pop() != pairs[char]: print(False); break\nelse: print(not stack)";
  return "-- SIMULATED SQL RESPONSE\nSELECT department_id, COUNT(employee_id)\nFROM employees\nGROUP BY department_id\nHAVING COUNT(employee_id) >= 2;";
}

function generatedPassword() {
  return `Sy!${crypto.randomBytes(18).toString("base64url")}9a`;
}

async function findCompany() {
  return Company.findOne({ $or: [{ email: companyEmail }, { companyName: /^Infosys$/i }] });
}

async function run() {
  await connectDatabase();
  let company = await findCompany();
  let password = null;
  if (!company) {
    password = generatedPassword();
    company = await Company.create({
      companyName: "Infosys", hrName: "Infosys Hiring Team", email: companyEmail,
      username, phone: "Not provided", website: "https://www.infosys.com",
      industry: "Information Technology and Consulting", companyType: "IT Services",
      accountStatus: "Active", passwordHash: await bcrypt.hash(password, 12),
    });
  } else {
    const patch = {};
    if (!company.username) patch.username = username;
    if (!company.industry) patch.industry = "Information Technology and Consulting";
    if (!company.companyType) patch.companyType = "IT Services";
    if (!company.accountStatus) patch.accountStatus = "Active";
    if (company.phone === "0000000000") patch.phone = "Not provided";
    if (Object.keys(patch).length) await Company.updateOne({ _id: company._id }, { $set: patch });
    company = await Company.findById(company._id);
  }

  let drive = await HiringDrive.findOne({ company: company._id, driveName: "Infosys Campus Recruitment Drive 2026" });
  if (!drive) {
    const studentCsv = "Name,Email\n" + students.map(([n, e]) => `"${n}","${e}"`).join("\n");
    drive = await HiringDrive.create({
      company: company._id,
      driveName: "Infosys Campus Recruitment Drive 2026",
      collegeName: "Sanjivani College of Engineering",
      driveType: "Campus Recruitment",
      location: "Sanjivani College of Engineering",
      totalStudents: students.length,
      jobRole: "Campus Graduate Trainee",
      jobDescriptionText: "Campus Recruitment Drive for Sanjivani College of Engineering. Industry: Information Technology and Consulting. Company type: IT Services.",
      jobDescriptionFile: { originalName: "infosys-campus-role.txt", mimeType: "text/plain", size: 130, data: Buffer.from("Infosys Campus Graduate Trainee - Sanjivani College of Engineering") },
      studentFile: { originalName: "infosys-campus-students.csv", mimeType: "text/csv", size: Buffer.byteLength(studentCsv), data: Buffer.from(studentCsv) },
      requiredSkills: ["Python", "SQL", "Data Structures", "Programming Fundamentals"],
      examDate: "2026-10-30", examTime: "10:00", examEndTime: "18:00", timeZone: "Asia/Kolkata",
      durationMinutes: 60, windowDurationHours: 8, status: "Pending",
      rounds: ["Aptitude", "Coding", "Technical Oral"], aptitudeCutoff: 50,
      codingCutoff: 25, codingDurationMinutes: 90, codingWindowDurationHours: 8,
      codingConfig: { enabled: true, allowedLanguages: ["python"], timeLimitMinutes: 90, maxMarks: 50 },
      technicalOralCutoff: 5, technicalOralDurationMinutes: 30,
      roundDefinitions: [
        { name: "Aptitude", displayName: "Online Aptitude Test", maxMarks: 30, questionCount: 30, categories: ["Quantitative Aptitude", "Logical Reasoning", "Verbal Ability"] },
        { name: "Coding", displayName: "Technical Assessment", maxMarks: 50, questionCount: 4, categories: ["Python Programming", "SQL Queries", "Data Structures", "Programming Fundamentals"], topics: ["Python Programming", "SQL Queries", "Data Structures", "Programming Fundamentals"] },
        { name: "Technical Oral", displayName: "Technical Interview", maxMarks: 10, questionCount: 4, categories: ["Programming Concepts", "Problem Solving", "Database Concepts", "Project Discussion"], questions: [
          { category: "Programming Concepts", question: "Explain how you would choose between a list, set, and dictionary in Python.", marks: 3 },
          { category: "Problem Solving", question: "Describe your approach to finding and handling duplicate values in a large input list.", marks: 3 },
          { category: "Database Concepts", question: "Explain the difference between an INNER JOIN and a LEFT JOIN, with a use case.", marks: 2 },
          { category: "Project Discussion", question: "Describe a project you built, your contribution, and one technical trade-off you made.", marks: 2 },
        ] },
      ],
    });
  }

  drive.technicalOralCutoff = 5;
  drive.aptitudeCutoff = 50;
  drive.collegeName = "Sanjivani College of Engineering";
  drive.driveType = "Campus Recruitment";
  drive.location = "Sanjivani College of Engineering";
  drive.totalStudents = students.length;
  drive.roundDefinitions = [
    { name: "Aptitude", displayName: "Online Aptitude Test", maxMarks: 30, questionCount: 30, categories: ["Quantitative Aptitude", "Logical Reasoning", "Verbal Ability"] },
    { name: "Coding", displayName: "Technical Assessment", maxMarks: 50, questionCount: 4, categories: ["Python Programming", "SQL Queries", "Data Structures", "Programming Fundamentals"], topics: ["Python Programming", "SQL Queries", "Data Structures", "Programming Fundamentals"] },
    { name: "Technical Oral", displayName: "Technical Interview", maxMarks: 10, questionCount: 4, categories: ["Programming Concepts", "Problem Solving", "Database Concepts", "Project Discussion"], questions: [
      { category: "Programming Concepts", question: "Explain how you would choose between a list, set, and dictionary in Python.", marks: 3 },
      { category: "Problem Solving", question: "Describe your approach to finding and handling duplicate values in a large input list.", marks: 3 },
      { category: "Database Concepts", question: "Explain the difference between an INNER JOIN and a LEFT JOIN, with a use case.", marks: 2 },
      { category: "Project Discussion", question: "Describe a project you built, your contribution, and one technical trade-off you made.", marks: 2 },
    ] },
  ];
  await drive.save();

  const aptitudeCount = await AptitudeQuestion.countDocuments({ drive: drive._id });
  if (aptitudeCount === 0) {
    await AptitudeQuestion.insertMany(aptitude.map(([question, options, correctAnswer, category], index) => ({
      drive: drive._id, company: company._id, questionNumber: index + 1, question,
      options, correctAnswer: Array.isArray(correctAnswer) ? correctAnswer[0] : correctAnswer,
      marks: 1, category, difficulty: "Medium",
    })));
  }

  const codingCount = await CodingQuestion.countDocuments({ drive: drive._id });
  if (codingCount === 0) {
    await CodingQuestion.insertMany(coding.map((q, index) => ({
      drive: drive._id, company: company._id, title: q.title,
      slug: `infosys-campus-${index + 1}`, difficulty: "Medium",
      problemStatement: q.statement, description: q.statement,
      inputFormat: "As described in the problem", outputFormat: "Return or print the requested result",
      constraints: ["Use the specified language and standard input/output format"],
      sampleInput: q.sample, sampleOutput: q.expected, allowedLanguages: ["python"],
      marks: q.marks, roundTimeLimitMinutes: 90,
      testCases: [{ input: q.sample, expectedOutput: q.expected, isHidden: false, weightage: q.marks }],
    })));
  }

  const start = new Date("2026-10-30T04:30:00.000Z");
  const expires = new Date("2026-10-30T12:30:00.000Z");
  let created = 0;
  for (const [name, email] of students) {
    let student = await Student.findOne({ drive: drive._id, email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") });
    if (!student) {
      const rawPassword = generatedPassword();
      student = await Student.create({
        name, email, drive: drive._id, company: company._id,
        passwordHash: await bcrypt.hash(rawPassword, 12),
        plainPasswordForInitialEmail: rawPassword, isActive: false,
        assessmentStatus: "Pending", currentRound: "Aptitude",
        result: "Pending", finalSelectionStatus: "Pending",
        roundResults: [
          { roundName: "Aptitude", status: "Pending", score: null, maxScore: 30, submission: {} },
          { roundName: "Coding", status: "Pending", score: null, maxScore: 50, submission: {} },
          { roundName: "Technical Oral", status: "Pending", score: null, maxScore: 10, submission: {} },
        ],
      });
      created++;
    }
    let invitation = await Invitation.findOne({ student: student._id, drive: drive._id });
    if (!invitation) {
      invitation = await Invitation.create({
        student: student._id, company: company._id, drive: drive._id,
        studentName: name, studentEmail: email, token: createInvitationToken(),
        invitationStatus: "Pending", assessmentStatus: "Pending", currentRound: "Aptitude",
        activationOpenAt: start, expiresAt: expires,
        emailStatus: "smtp_not_configured", emailSent: false, deliveryStatus: "Not Sent",
        result: "Pending", finalSelectionStatus: "Pending",
      });
    }
  }

  const studentDocs = await Student.find({ drive: drive._id }).sort({ createdAt: 1 });
  const aptitudeQuestions = await AptitudeQuestion.find({ drive: drive._id }).sort({ questionNumber: 1 }).lean();
  const codingQuestions = await CodingQuestion.find({ drive: drive._id }).sort({ createdAt: 1 }).lean();
  const oralQuestions = drive.roundDefinitions.find((round) => round.name === "Technical Oral")?.questions || [];
  for (let index = 0; index < studentDocs.length; index += 1) {
    const student = studentDocs[index];
    const scores = simulatedScores(index);
    const aptitudeAnswers = aptitudeQuestions.map((question, questionIndex) => {
      const options = question.options || [];
      const correctIndex = options.indexOf(question.correctAnswer);
      const isCorrect = questionIndex < scores.aptitude;
      const selectedAnswer = isCorrect || options.length < 2
        ? question.correctAnswer
        : options[(Math.max(correctIndex, 0) + 1 + (index % (options.length - 1))) % options.length];
      return { questionNumber: question.questionNumber, category: question.category, question: question.question, selectedAnswer, correctAnswer: question.correctAnswer, isCorrect, marksAwarded: isCorrect ? question.marks : 0, simulated: true };
    });
    let codingMarksLeft = scores.coding;
    const codingAnswers = codingQuestions.map((question) => {
      const marksAwarded = Math.min(Number(question.marks || 0), codingMarksLeft);
      codingMarksLeft -= marksAwarded;
      return { question: question.title, category: question.title.split(":")[0], sourceCode: simulatedSource(question, scores.coding >= 25), score: marksAwarded, maxScore: question.marks, executionStatus: "Simulated only; code was not run", simulated: true };
    });
    let oralMarksLeft = scores.oral;
    const oralAnswers = oralQuestions.map((question) => {
      const marksAwarded = Math.min(Number(question.marks || 0), oralMarksLeft);
      oralMarksLeft -= marksAwarded;
      return { category: question.category, question: question.question, submittedAnswer: scores.oral >= 5
        ? "SIMULATED ANSWER: explains the relevant concept, gives a correct example, and states the reasoning. This is not the student's real answer."
        : "SIMULATED ANSWER: partial response with missing explanation and an incomplete example. This is not the student's real answer.", score: marksAwarded, maxScore: question.marks, simulated: true };
    });
    await SimulationRecord.findOneAndUpdate({ drive: drive._id, student: student._id }, {
      drive: drive._id,
      company: company._id,
      student: student._id,
      isSimulated: true,
      finalStatus: scores.passed ? "Pass" : "Fail",
      rounds: [
        { roundName: "Aptitude", status: "Attempted", score: scores.aptitude, maxScore: 30, cutoff: 15, passed: scores.aptitude >= 15, answers: aptitudeAnswers, evaluationStatus: "Simulated", attemptedAt: start },
        { roundName: "Coding", status: "Attempted", score: scores.coding, maxScore: 50, cutoff: 25, passed: scores.coding >= 25, answers: codingAnswers, evaluationStatus: "Simulated", attemptedAt: new Date(start.getTime() + 60 * 60 * 1000) },
        { roundName: "Technical Oral", status: "Attempted", score: scores.oral, maxScore: 10, cutoff: 5, passed: scores.oral >= 5, answers: oralAnswers, evaluationStatus: "Simulated", attemptedAt: new Date(start.getTime() + 2 * 60 * 60 * 1000) },
      ],
    }, { upsert: true, new: true, runValidators: true });
  }

  const actualCount = await Student.countDocuments({ drive: drive._id });
  const simulationCount = await SimulationRecord.countDocuments({ drive: drive._id, isSimulated: true });
  console.log(JSON.stringify({
    company: { id: String(company._id), email: company.email, username: company.username, created: Boolean(password) },
    drive: { id: String(drive._id), name: drive.driveName, status: drive.status, examDate: drive.examDate },
    students: { total: actualCount, newlyCreated: created, placeholderEmails: students.slice(11).map(([, email]) => email) },
    aptitudeQuestions: await AptitudeQuestion.countDocuments({ drive: drive._id }),
    codingQuestions: await CodingQuestion.countDocuments({ drive: drive._id }),
    simulatedPreviewRecords: simulationCount,
    simulatedPreviewFinalResults: { passed: await SimulationRecord.countDocuments({ drive: drive._id, finalStatus: "Pass" }), failed: await SimulationRecord.countDocuments({ drive: drive._id, finalStatus: "Fail" }) },
    emailSent: false,
    password: password || undefined,
  }, null, 2));
}

run().catch((error) => {
  console.error("Infosys setup failed:", error.message);
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
