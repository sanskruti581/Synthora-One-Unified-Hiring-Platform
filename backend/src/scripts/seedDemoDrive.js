import dotenv from "dotenv";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, "../../.env") });

import HiringDrive from "../models/HiringDrive.js";
import Company from "../models/Company.js";
import Student from "../models/Student.js";
import Invitation from "../models/Invitation.js";
import TechnicalOralInterview from "../models/TechnicalOralInterview.js";

async function seedDemonstrationDrive() {
  const targetEmail = process.env.DEMO_COMPANY_EMAIL;
  const demoPlainPassword = process.env.DEMO_STUDENT_PASSWORD;
  if (!targetEmail || !demoPlainPassword) {
    throw new Error("DEMO_COMPANY_EMAIL and DEMO_STUDENT_PASSWORD must be set in backend/.env.");
  }

  console.log("Connecting to MongoDB...");
  await mongoose.connect(process.env.MONGO_URI);
  console.log("Connected successfully.");

  // 1. Locate Company
  const company = await Company.findOne({ email: targetEmail });
  if (!company) {
    throw new Error(`Company account '${targetEmail}' not found!`);
  }
  console.log(`Found company: ${company.companyName} (${company._id})`);

  // 2. Fetch reference drive to borrow jobDescriptionFile and studentFile
  const referenceDrive = await HiringDrive.findOne({
    company: company._id,
    driveName: "testing",
  });
  if (!referenceDrive) {
    console.warn("Reference drive 'testing' not found, will create drive without attached binary files.");
  } else {
    console.log(`Found reference drive: ${referenceDrive.driveName} (${referenceDrive._id})`);
  }

  // 3. Define Demo Drive metadata
  const DEMO_DRIVE_NAME = "Full Stack Developer - Demonstration Drive";

  // Check if a demo drive already exists for this company
  let demoDrive = await HiringDrive.findOne({
    company: company._id,
    driveName: DEMO_DRIVE_NAME,
  });

  if (demoDrive) {
    console.log(`Found existing demo drive (${demoDrive._id}). Cleaning up previous demo students...`);
    await Student.deleteMany({ drive: demoDrive._id });
    await Invitation.deleteMany({ drive: demoDrive._id });
    await TechnicalOralInterview.deleteMany({ driveId: demoDrive._id });
  } else {
    console.log("Creating new demonstration drive...");
    demoDrive = new HiringDrive({
      company: company._id,
      driveName: DEMO_DRIVE_NAME,
      jobRole: "Full Stack",
      examDate: "2026-10-30",
      examTime: "12:00",
      timeZone: "Asia/Kolkata",
      examEndTime: "18:00",
      windowDurationHours: 6,
      durationMinutes: 20,
      rounds: ["Aptitude", "Coding", "Technical Oral"],
      aptitudeCutoff: 20,
      codingCutoff: 0,
      technicalOralCutoff: 60,
      technicalOralDurationMinutes: 20,
      technicalOralWindowHours: 4,
      scoringWeights: {
        aptitude: 40,
        coding: 60,
      },
      status: "Scheduled",
      jobDescriptionFile: referenceDrive?.jobDescriptionFile
        ? {
          originalName: referenceDrive.jobDescriptionFile.originalName,
          mimeType: referenceDrive.jobDescriptionFile.mimeType,
          size: referenceDrive.jobDescriptionFile.size,
          data: referenceDrive.jobDescriptionFile.data,
        }
        : undefined,
      studentFile: referenceDrive?.studentFile
        ? {
          originalName: "Demonstration_Batch_10_Students.xlsx",
          mimeType: referenceDrive.studentFile.mimeType,
          size: referenceDrive.studentFile.size,
          data: referenceDrive.studentFile.data,
        }
        : undefined,
    });
    await demoDrive.save();
  }
  console.log(`Demonstration Drive Ready: ${demoDrive.driveName} (${demoDrive._id})`);

  const demoPasswordHash = await bcrypt.hash(demoPlainPassword, 10);

  // 4. Candidate definitions (10 distinct realistic candidate scenarios)
  const candidateDefs = [
    {
      name: "Aarav Sharma",
      email: "aarav.sharma@demo.synthora.com",
      scenario: "Qualified - Completed all rounds with distinction (92% Aptitude, 10/10 Coding, 92/100 Oral)",
      assessmentStatus: "Completed",
      submissionStatus: "Submitted",
      result: "Qualified",
      currentRound: "Technical Oral",
      startedAt: new Date("2026-10-30T06:35:00.000Z"),
      completedAt: new Date("2026-10-30T07:35:00.000Z"),
      lastLogin: new Date("2026-10-30T06:34:00.000Z"),
      aptitudeScore: 460,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:35:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:52:00.000Z"), // 17 min
      codingScore: 10,
      codingStatus: "Completed",
      codingStartedAt: new Date("2026-10-30T06:55:00.000Z"),
      codingCompletedAt: new Date("2026-10-30T07:22:00.000Z"),
      technicalOralScore: 92,
      technicalOralStatus: "Completed",
      technicalAssessmentStatus: "Completed",
      oralDetails: {
        score: 92,
        feedback: "Outstanding candidate with exemplary depth across full-stack systems, architectural trade-offs, and modern web protocols. Recommended for Senior Full Stack role.",
        technicalAccuracyAvg: 9.2,
        conceptualKnowledgeAvg: 9.4,
        communicationSkillAvg: 9.0,
        completenessAvg: 9.2,
        relevanceAvg: 9.6,
        turns: [
          {
            questionNumber: 1,
            category: "Conceptual",
            question: "Can you explain the difference between client-side rendering (CSR) and server-side rendering (SSR) in React, and when you would choose each?",
            spokenAnswer: "In CSR, the server sends a minimal HTML shell and a JavaScript bundle; the client browser executes React and builds the DOM. In SSR, the server pre-renders the complete HTML page per request and sends it immediately to the browser, which then hydrates it. I choose SSR for public, SEO-critical pages with faster First Contentful Paint, and CSR for rich authenticated application dashboards.",
            score: 9,
            technicalAccuracy: 9,
            conceptualKnowledge: 9,
            communicationSkill: 9,
            completeness: 9,
            relevance: 10,
            feedback: "Clear distinction between FCP, hydration, and appropriate architectural trade-offs.",
            isSatisfactory: true,
          },
          {
            questionNumber: 2,
            category: "Fundamental",
            question: "What is idempotency in RESTful APIs, and how do PUT and POST differ with respect to idempotent operations?",
            spokenAnswer: "An idempotent HTTP method is one where making multiple identical requests has the same effect on the server state as a single request. PUT is idempotent because replacing a resource at a URI with the same payload repeatedly results in the exact same resource state. POST is not idempotent by default because repeated calls create additional resources, though idempotency keys can be implemented at the application level.",
            score: 9,
            technicalAccuracy: 9,
            conceptualKnowledge: 9,
            communicationSkill: 9,
            completeness: 9,
            relevance: 9,
            feedback: "Demonstrated rock-solid comprehension of RFC HTTP specifications and idempotency key patterns.",
            isSatisfactory: true,
          },
          {
            questionNumber: 3,
            category: "Practical",
            question: "How does database indexing work under the hood (specifically B-Trees), and what are the trade-offs of having too many indexes?",
            spokenAnswer: "B-Tree indexes maintain a balanced multi-way search tree where leaf nodes contain indexed column values and direct pointers to table rows. Reads execute in O(log N) time instead of full table scans O(N). The trade-off is write amplification: every INSERT, UPDATE, or DELETE requires rebalancing and updating secondary index trees, alongside consuming additional memory and disk space.",
            score: 10,
            technicalAccuracy: 10,
            conceptualKnowledge: 10,
            communicationSkill: 10,
            completeness: 10,
            relevance: 10,
            feedback: "Exceptional depth regarding write overhead, balanced tree operations, and leaf pointer mechanics.",
            isSatisfactory: true,
          },
          {
            questionNumber: 4,
            category: "Conceptual",
            question: "Can you walk through the Node.js Event Loop phases, and how asynchronous I/O operations are handled by libuv?",
            spokenAnswer: "Node.js runs single-threaded JavaScript backed by libuv's C++ thread pool. The event loop traverses specific phases: Timers (setTimeout/setInterval), Pending callbacks, Idle/Prepare, Poll phase (incoming I/O), Check phase (setImmediate), and Close callbacks. Microtasks like process.nextTick and Promise microtasks drain immediately between phases before moving to the next queue.",
            score: 9,
            technicalAccuracy: 9,
            conceptualKnowledge: 9,
            communicationSkill: 9,
            completeness: 9,
            relevance: 9,
            feedback: "Accurate breakdown of tick ordering, event loop phases, and thread pool delegation.",
            isSatisfactory: true,
          },
          {
            questionNumber: 5,
            category: "Scenario",
            question: "How would you design a scalable real-time notification service handling 100,000 concurrent WebSocket connections?",
            spokenAnswer: "I would decouple connection management from business logic. Multiple WebSocket node instances would sit behind an NGINX or AWS ALB with sticky sessions. A Redis Pub/Sub cluster or Apache Kafka broker acts as the distributed message bus. When a service publishes an event, Redis broadcasts it to all socket nodes, and the node holding the candidate's active connection pushes the frame.",
            score: 9,
            technicalAccuracy: 9,
            conceptualKnowledge: 10,
            communicationSkill: 9,
            completeness: 9,
            relevance: 10,
            feedback: "Practical, scalable architecture taking connection state and backplane message distribution into account.",
            isSatisfactory: true,
          },
        ],
      },
    },
    {
      name: "Pooja Verma",
      email: "pooja.verma@demo.synthora.com",
      scenario: "Rejected - Completed all rounds, but failed Technical Oral cutoff (45/100 < 60 cutoff)",
      assessmentStatus: "Completed",
      submissionStatus: "Submitted",
      result: "Rejected",
      currentRound: "Technical Oral",
      startedAt: new Date("2026-10-30T06:38:00.000Z"),
      completedAt: new Date("2026-10-30T07:32:00.000Z"),
      lastLogin: new Date("2026-10-30T06:37:00.000Z"),
      aptitudeScore: 410,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:38:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:57:00.000Z"), // 19 min
      codingScore: 8,
      codingStatus: "Completed",
      codingStartedAt: new Date("2026-10-30T07:00:00.000Z"),
      codingCompletedAt: new Date("2026-10-30T07:25:00.000Z"),
      technicalOralScore: 45,
      technicalOralStatus: "Completed",
      technicalAssessmentStatus: "Completed",
      oralDetails: {
        score: 45,
        feedback: "Candidate showed basic familiarity with React frontend syntax but struggled noticeably with system design, database internals, and concurrency protocols. Below the 60 cutoff requirement.",
        technicalAccuracyAvg: 4.4,
        conceptualKnowledgeAvg: 4.6,
        communicationSkillAvg: 5.0,
        completenessAvg: 4.2,
        relevanceAvg: 4.8,
        turns: [
          {
            questionNumber: 1,
            category: "Conceptual",
            question: "Can you explain the difference between client-side rendering (CSR) and server-side rendering (SSR) in React, and when you would choose each?",
            spokenAnswer: "In client-side rendering, everything is rendered on the client browser using React. In SSR, the server renders the HTML first. I would use SSR when we want faster loading and CSR when we want normal React apps.",
            score: 5,
            technicalAccuracy: 5,
            conceptualKnowledge: 5,
            communicationSkill: 5,
            completeness: 4,
            relevance: 5,
            feedback: "Surface-level explanation without mentioning hydration, bundle size, or SEO crawlability.",
            isSatisfactory: false,
          },
          {
            questionNumber: 2,
            category: "Fundamental",
            question: "What is idempotency in RESTful APIs, and how do PUT and POST differ with respect to idempotent operations?",
            spokenAnswer: "GET is for reading and POST is for saving. PUT updates data. Idempotency means doing the same thing again. But I am not very sure which one is strictly idempotent.",
            score: 4,
            technicalAccuracy: 4,
            conceptualKnowledge: 4,
            communicationSkill: 5,
            completeness: 4,
            relevance: 4,
            feedback: "Incomplete definition of idempotency and confusion between PUT and POST behavior.",
            isSatisfactory: false,
          },
          {
            questionNumber: 3,
            category: "Practical",
            question: "How does database indexing work under the hood (specifically B-Trees), and what are the trade-offs of having too many indexes?",
            spokenAnswer: "Indexes are like an index in a book. It helps MongoDB or MySQL find the record quickly without scanning everything. Too many indexes take up extra storage on disk.",
            score: 5,
            technicalAccuracy: 5,
            conceptualKnowledge: 5,
            communicationSkill: 5,
            completeness: 4,
            relevance: 5,
            feedback: "Understood the general analogy, but could not describe B-Tree structures or write penalties.",
            isSatisfactory: false,
          },
          {
            questionNumber: 4,
            category: "Conceptual",
            question: "Can you walk through the Node.js Event Loop phases, and how asynchronous I/O operations are handled by libuv?",
            spokenAnswer: "Node.js is single-threaded and has an event loop with async and await. Whenever there is a query, it waits in background and calls back when finished.",
            score: 4,
            technicalAccuracy: 4,
            conceptualKnowledge: 4,
            communicationSkill: 5,
            completeness: 4,
            relevance: 5,
            feedback: "Unable to describe specific event loop phases or the role of the libuv thread pool.",
            isSatisfactory: false,
          },
          {
            questionNumber: 5,
            category: "Scenario",
            question: "How would you design a scalable real-time notification service handling 100,000 concurrent WebSocket connections?",
            spokenAnswer: "I would use Socket.IO on a single server, and if there are too many users, increase the RAM and CPU on the cloud instance.",
            score: 4,
            technicalAccuracy: 4,
            conceptualKnowledge: 4,
            communicationSkill: 5,
            completeness: 4,
            relevance: 4,
            feedback: "Only considered vertical scaling; lacked architectural awareness of load balancing or pub/sub brokers.",
            isSatisfactory: false,
          },
        ],
      },
    },
    {
      name: "Rohan Mehta",
      email: "rohan.mehta@demo.synthora.com",
      scenario: "Pending / In Progress - Cleared Aptitude & Coding, Selected for Technical Oral (Active)",
      assessmentStatus: "Started",
      submissionStatus: "In Progress",
      result: "Pending",
      currentRound: "Technical Oral",
      startedAt: new Date("2026-10-30T06:36:00.000Z"),
      completedAt: null,
      lastLogin: new Date("2026-10-30T06:35:00.000Z"),
      aptitudeScore: 440,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:36:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:54:00.000Z"), // 18 min
      codingScore: 10,
      codingStatus: "Completed",
      codingStartedAt: new Date("2026-10-30T06:56:00.000Z"),
      codingCompletedAt: new Date("2026-10-30T07:24:00.000Z"),
      technicalOralScore: null,
      technicalOralStatus: "In Progress",
      technicalAssessmentStatus: "Active",
    },
    {
      name: "Ananya Iyer",
      email: "ananya.iyer@demo.synthora.com",
      scenario: "Pending / In Progress - Cleared Aptitude & Coding, Ready for Recruiter to 'Select for Technical'",
      assessmentStatus: "Started",
      submissionStatus: "In Progress",
      result: "Pending",
      currentRound: "Coding",
      startedAt: new Date("2026-10-30T06:40:00.000Z"),
      completedAt: null,
      lastLogin: new Date("2026-10-30T06:39:00.000Z"),
      aptitudeScore: 425,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:40:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:56:00.000Z"), // 16 min
      codingScore: 9,
      codingStatus: "Completed",
      codingStartedAt: new Date("2026-10-30T06:58:00.000Z"),
      codingCompletedAt: new Date("2026-10-30T07:22:00.000Z"),
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Vikram Malhotra",
      email: "vikram.malhotra@demo.synthora.com",
      scenario: "Pending / In Progress - Cleared Aptitude (78%), currently attempting Coding Round",
      assessmentStatus: "Started",
      submissionStatus: "In Progress",
      result: "Pending",
      currentRound: "Coding",
      startedAt: new Date("2026-10-30T06:42:00.000Z"),
      completedAt: null,
      lastLogin: new Date("2026-10-30T06:41:00.000Z"),
      aptitudeScore: 390,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:42:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T07:00:00.000Z"), // 18 min
      codingScore: null,
      codingStatus: "In Progress",
      codingStartedAt: new Date("2026-10-30T07:05:00.000Z"),
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Neha Kulkarni",
      email: "neha.kulkarni@demo.synthora.com",
      scenario: "Rejected - Did not meet 20% Aptitude Cutoff (Scored 85/500 = 17%)",
      assessmentStatus: "Completed",
      submissionStatus: "Submitted",
      result: "Rejected",
      currentRound: "Aptitude",
      startedAt: new Date("2026-10-30T06:37:00.000Z"),
      completedAt: new Date("2026-10-30T06:51:00.000Z"),
      lastLogin: new Date("2026-10-30T06:36:00.000Z"),
      aptitudeScore: 85,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:37:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:51:00.000Z"), // 14 min
      codingScore: null,
      codingStatus: "Not Selected",
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Siddharth Nair",
      email: "siddharth.nair@demo.synthora.com",
      scenario: "Rejected - Did not meet 20% Aptitude Cutoff (Scored 60/500 = 12%)",
      assessmentStatus: "Completed",
      submissionStatus: "Submitted",
      result: "Rejected",
      currentRound: "Aptitude",
      startedAt: new Date("2026-10-30T06:41:00.000Z"),
      completedAt: new Date("2026-10-30T06:53:00.000Z"),
      lastLogin: new Date("2026-10-30T06:40:00.000Z"),
      aptitudeScore: 60,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:41:00.000Z"),
      aptitudeCompletedAt: new Date("2026-10-30T06:53:00.000Z"), // 12 min
      codingScore: null,
      codingStatus: "Not Selected",
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Tanvi Joshi",
      email: "tanvi.joshi@demo.synthora.com",
      scenario: "Pending / In Progress - Currently taking the Aptitude test",
      assessmentStatus: "Started",
      submissionStatus: "In Progress",
      result: "Pending",
      currentRound: "Aptitude",
      startedAt: new Date("2026-10-30T06:55:00.000Z"),
      completedAt: null,
      lastLogin: new Date("2026-10-30T06:54:00.000Z"),
      aptitudeScore: null,
      aptitudeMaxScore: 500,
      aptitudeStartedAt: new Date("2026-10-30T06:55:00.000Z"),
      codingScore: null,
      codingStatus: "Not Selected",
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Aditya Patil",
      email: "aditya.patil@demo.synthora.com",
      scenario: "Pending / Logged In - Waiting in examination lobby, hasn't started test yet",
      assessmentStatus: "Logged In",
      submissionStatus: "Not Started",
      result: "Pending",
      currentRound: "Aptitude",
      startedAt: null,
      completedAt: null,
      lastLogin: new Date("2026-10-30T06:45:00.000Z"),
      aptitudeScore: null,
      aptitudeMaxScore: 500,
      codingScore: null,
      codingStatus: "Not Selected",
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
    {
      name: "Ishita Deshmukh",
      email: "ishita.deshmukh@demo.synthora.com",
      scenario: "Pending / Not Started - Invitation sent, candidate has not logged in yet",
      assessmentStatus: "Pending",
      submissionStatus: "Not Started",
      result: "Pending",
      currentRound: "Aptitude",
      startedAt: null,
      completedAt: null,
      lastLogin: null,
      aptitudeScore: null,
      aptitudeMaxScore: 500,
      codingScore: null,
      codingStatus: "Not Selected",
      technicalOralScore: null,
      technicalOralStatus: "Not Started",
      technicalAssessmentStatus: "Not Selected",
    },
  ];

  console.log(`Seeding ${candidateDefs.length} demo candidates...`);

  for (const def of candidateDefs) {
    const roundResults = [];

    // Aptitude round result
    if (def.aptitudeScore !== null && def.aptitudeScore !== undefined) {
      roundResults.push({
        roundName: "Aptitude",
        status: "Completed",
        score: def.aptitudeScore,
        maxScore: def.aptitudeMaxScore,
        startedAt: def.aptitudeStartedAt,
        completedAt: def.aptitudeCompletedAt,
      });
    }

    // Coding round result
    if (def.codingScore !== null && def.codingScore !== undefined) {
      roundResults.push({
        roundName: "Coding",
        status: "Completed",
        score: def.codingScore,
        maxScore: 10,
        startedAt: def.codingStartedAt,
        completedAt: def.codingCompletedAt,
        submission: {
          twoSum: {
            language: "python",
            score: def.codingScore,
            maxMarks: 10,
            results: { passedCount: def.codingScore === 10 ? 4 : 3, totalCount: 4 },
          },
        },
      });
    }

    // Technical Oral round result
    if (def.technicalOralScore !== null && def.technicalOralScore !== undefined) {
      roundResults.push({
        roundName: "Technical Oral",
        status: "Completed",
        score: def.technicalOralScore,
        maxScore: 100,
        completedAt: def.completedAt,
      });
    }

    const student = await Student.create({
      name: def.name,
      email: def.email,
      phone: "+91 98765 43210",
      drive: demoDrive._id,
      company: company._id,
      passwordHash: demoPasswordHash,
      plainPasswordForInitialEmail: demoPlainPassword,
      isActive: def.assessmentStatus !== "Pending",
      activatedAt: def.lastLogin || undefined,
      lastLogin: def.lastLogin || undefined,
      assessmentStatus: def.assessmentStatus,
      startedAt: def.startedAt,
      completedAt: def.completedAt,
      currentRound: def.currentRound,
      score: def.aptitudeScore,
      aptitudeScore: def.aptitudeScore,
      codingScore: def.codingScore,
      codingStatus: def.codingStatus,
      technicalOralScore: def.technicalOralScore,
      technicalOralStatus: def.technicalOralStatus,
      technicalAssessmentStatus: def.technicalAssessmentStatus,
      roundResults,
      result: def.result,
      overallScore: null, // Keeps calculation aligned with aptitude raw score benchmark
    });

    // Create Invitation
    const invitationToken = `demo-token-${student._id}`;
    const invitation = await Invitation.create({
      student: student._id,
      company: company._id,
      drive: demoDrive._id,
      studentName: student.name,
      studentEmail: student.email,
      token: invitationToken,
      invitationStatus: def.assessmentStatus === "Pending" ? "Pending" : "Activated",
      assessmentStatus: def.assessmentStatus,
      currentRound: def.currentRound,
      activationOpenAt: new Date("2026-10-30T06:00:00.000Z"),
      expiresAt: new Date("2026-10-30T18:00:00.000Z"),
      emailStatus: "sent",
      emailSent: true,
      deliveryStatus: "Delivered",
      sentTime: new Date("2026-10-30T06:00:00.000Z"),
      sentAt: new Date("2026-10-30T06:00:00.000Z"),
      lastLogin: def.lastLogin,
      startedAt: def.startedAt,
      completedAt: def.completedAt,
      score: def.aptitudeScore,
      aptitudeScore: def.aptitudeScore,
      codingScore: def.codingScore,
      codingStatus: def.codingStatus,
      technicalOralScore: def.technicalOralScore,
      technicalOralStatus: def.technicalOralStatus,
      technicalAssessmentStatus: def.technicalAssessmentStatus,
      result: def.result,
    });

    // If oral interview details present, create TechnicalOralInterview document
    if (def.oralDetails) {
      const oralInterview = await TechnicalOralInterview.create({
        studentId: student._id,
        driveId: demoDrive._id,
        companyId: company._id,
        jobRole: demoDrive.jobRole,
        status: "Completed",
        startedAt: def.codingCompletedAt || def.startedAt,
        completedAt: def.completedAt,
        currentQuestionIndex: def.oralDetails.turns.length,
        maxQuestions: 5,
        overallScore: def.oralDetails.score,
        overallFeedback: def.oralDetails.feedback,
        technicalAccuracyAvg: def.oralDetails.technicalAccuracyAvg,
        conceptualKnowledgeAvg: def.oralDetails.conceptualKnowledgeAvg,
        communicationSkillAvg: def.oralDetails.communicationSkillAvg,
        completenessAvg: def.oralDetails.completenessAvg,
        relevanceAvg: def.oralDetails.relevanceAvg,
        questions: def.oralDetails.turns,
      });

      student.technicalOralInterview = oralInterview._id;
      await student.save();
    }

    console.log(`  + Created: ${def.name.padEnd(18)} | Status: ${def.assessmentStatus.padEnd(10)} | Apt: ${(def.aptitudeScore !== null ? def.aptitudeScore + "/500" : "-").padEnd(8)} | Coding: ${(def.codingScore !== null ? def.codingScore + "/10" : "-").padEnd(6)} | Oral: ${(def.technicalOralScore !== null ? def.technicalOralScore + "/100" : "-").padEnd(7)} | Result: ${def.result}`);
  }

  console.log("\nAll 10 demo candidates created successfully!");
  console.log(`Demo Drive ID: ${demoDrive._id}`);

  await mongoose.disconnect();
}

seedDemonstrationDrive().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});

