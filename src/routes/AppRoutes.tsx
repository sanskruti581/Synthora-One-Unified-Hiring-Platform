import { Navigate, Route, Routes } from "react-router-dom";
import Home from "../pages/Home";
import Login from "../pages/Auth/Login";
import CompanyRegister from "../pages/Auth/CompanyRegister";
import CompanyDashboard from "../pages/Company/Dashboard/CompanyDashboard";
import CreateDrive from "../pages/Company/CreateDrive/CreateDrive";
import DriveDetails from "../pages/Company/DriveDetails/DriveDetails";
import StudentDashboard from "../pages/Student/Dashboard/StudentDashboard";
import ActivateInvitation from "../pages/Student/ActivateInvitation";
import Assessment from "../pages/Student/Assessment";
import TechnicalOralRound from "../pages/Student/TechnicalOralRound";
import CodingAssessment from "../pages/Student/CodingAssessment";
import HRRound from "../pages/Student/HRRound";
import AssessmentDemo from "../pages/AssessmentDemo";

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/company/register" element={<CompanyRegister />} />
      <Route path="/company/login" element={<Login />} />
      <Route path="/login" element={<Login />} />
      <Route path="/company/dashboard" element={<CompanyDashboard />} />
      <Route path="/company/create-drive" element={<CreateDrive />} />
      <Route path="/company/drives/:driveId" element={<DriveDetails />} />
      <Route path="/invite/:token" element={<ActivateInvitation />} />
      <Route path="/student/activate/:token" element={<ActivateInvitation />} />
      <Route path="/student/dashboard" element={<StudentDashboard />} />
      <Route path="/assessment/:driveId" element={<Assessment />} />
      <Route path="/coding/:driveId" element={<CodingAssessment />} />
      <Route path="/hr" element={<HRRound />} />
      <Route path="/assessment/:driveId/hr" element={<HRRound />} />
      <Route path="/assessment/:driveId/oral" element={<TechnicalOralRound />} />
      <Route path="/technical-oral-demo" element={<Navigate to="/assessment/demo/oral" replace />} />
      <Route path="/assessment-demo" element={<AssessmentDemo />} />
    </Routes>
  );
}
