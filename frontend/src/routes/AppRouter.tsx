import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "../layouts/AdminLayout";
import { PublicLayout } from "../layouts/PublicLayout";
import { StudentLayout } from "../layouts/StudentLayout";
import { TeacherLayout } from "../layouts/TeacherLayout";
import { ProtectedRoute } from "./ProtectedRoute";
import { HomePage } from "../pages/HomePage";
import { LoginPage } from "../pages/auth/LoginPage";
import { AdminDashboard } from "../pages/admin/AdminDashboard";
import { AdminManagementPage } from "../pages/admin/AdminManagementPage";
import { AssignmentManagementPage } from "../pages/admin/AssignmentManagementPage";
import { SchoolProfilePage } from "../pages/admin/SchoolProfilePage";
import { StudentSubjectPage } from "../pages/admin/StudentSubjectPage";
import { AcademicOverviewPage } from "../pages/admin/AcademicOverviewPage";
import { AdminAttendancePage } from "../pages/admin/AdminAttendancePage";
import { TeacherDashboard } from "../pages/teacher/TeacherDashboard";
import { TeacherAcademicPage } from "../pages/teacher/TeacherAcademicPage";
import { TeacherAttendancePage } from "../pages/teacher/TeacherAttendancePage";
import { StudentDashboard } from "../pages/student/StudentDashboard";
import { StudentAttendancePage } from "../pages/student/StudentAttendancePage";
import { StudentAcademicPage } from "../pages/student/StudentAcademicPage";
import { ForbiddenPage, NotFoundPage } from "../pages/errors/ErrorPages";
import { AnnouncementsPage } from "../pages/AnnouncementsPage";
import { NotificationsPage } from "../pages/NotificationsPage";
import { AdminUsersPage } from "../pages/admin/AdminUsersPage";
import { EnrollmentManagementPage } from "../pages/admin/EnrollmentManagementPage";
import { TeacherLearningGapsPage } from "../pages/teacher/TeacherLearningGapsPage";
import { StudentLearningGapsPage } from "../pages/student/StudentLearningGapsPage";
import { TeacherKnowledgeGraphPage } from "../pages/teacher/TeacherKnowledgeGraphPage";
import { TeacherRiskAnalysisPage } from "../pages/teacher/TeacherRiskAnalysisPage";
import { TeacherInterventionsPage } from "../pages/teacher/TeacherInterventionsPage";
import { StudentInterventionsPage } from "../pages/student/StudentInterventionsPage";
import { TeacherInterventionProgressPage } from "../pages/teacher/TeacherInterventionProgressPage";
import { StudentProgressPage } from "../pages/student/StudentProgressPage";
import { TeacherAICopilotPage } from "../pages/teacher/TeacherAICopilotPage";
import { StudentAIAssistantPage } from "../pages/student/StudentAIAssistantPage";
import { TeacherMaterialsPage } from "../pages/teacher/TeacherMaterialsPage";
import { StudentMaterialsPage } from "../pages/student/StudentMaterialsPage";
import { StudentLearningPathPage } from "../pages/student/StudentLearningPathPage";
import { TeacherLearningControlCenterPage } from "../pages/teacher/TeacherLearningControlCenterPage";
import { AdminSchoolIntelligencePage } from "../pages/admin/AdminSchoolIntelligencePage";
import { AdminAIInsightsPage } from "../pages/admin/AdminAIInsightsPage";
import { AdminExecutiveReportPage } from "../pages/admin/AdminExecutiveReportPage";
import { AdminActionCenterPage } from "../pages/admin/AdminActionCenterPage";
import { TeacherActionCenterPage } from "../pages/teacher/TeacherActionCenterPage";
import { StudentActionCenterPage } from "../pages/student/StudentActionCenterPage";

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/403" element={<ForbiddenPage />} />
          <Route path="/404" element={<NotFoundPage />} />
        </Route>
        <Route
          path="/admin"
          element={
            <ProtectedRoute requiredRole="ADMIN">
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="action-center" element={<AdminActionCenterPage />} />
          <Route path="school-intelligence" element={<AdminSchoolIntelligencePage />} />
          <Route path="ai-insights" element={<AdminAIInsightsPage />} />
          <Route path="reports/executive" element={<AdminExecutiveReportPage />} />
          <Route path="academic" element={<AcademicOverviewPage />} />
          <Route path="attendance" element={<AdminAttendancePage />} />
          <Route
            path="announcements"
            element={<AnnouncementsPage role="ADMIN" />}
          />
          <Route
            path="notifications"
            element={<NotificationsPage role="ADMIN" />}
          />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="enrollments" element={<EnrollmentManagementPage />} />
          <Route
            path="teachers"
            element={<AdminManagementPage resource="teachers" />}
          />
          <Route
            path="students"
            element={<AdminManagementPage resource="students" />}
          />
          <Route
            path="classes"
            element={<AdminManagementPage resource="classes" />}
          />
          <Route
            path="sections"
            element={<AdminManagementPage resource="sections" />}
          />
          <Route
            path="subjects"
            element={<AdminManagementPage resource="subjects" />}
          />
          <Route path="assignments" element={<AssignmentManagementPage />} />
          <Route path="student-subjects" element={<StudentSubjectPage />} />
          <Route path="school-profile" element={<SchoolProfilePage />} />
        </Route>
        <Route
          path="/teacher"
          element={
            <ProtectedRoute requiredRole="TEACHER">
              <TeacherLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<TeacherDashboard />} />
          <Route path="action-center" element={<TeacherActionCenterPage />} />
          <Route
            path="learning-control-center"
            element={<TeacherLearningControlCenterPage />}
          />
          <Route path="academic" element={<TeacherAcademicPage />} />
          <Route path="learning-gaps" element={<TeacherLearningGapsPage />} />
          <Route
            path="knowledge-graph"
            element={<TeacherKnowledgeGraphPage />}
          />
          <Route path="risk-analysis" element={<TeacherRiskAnalysisPage />} />
          <Route path="ai" element={<TeacherAICopilotPage />} />
          <Route path="materials" element={<TeacherMaterialsPage />} />
          <Route path="interventions" element={<TeacherInterventionsPage />} />
          <Route
            path="intervention-progress"
            element={<TeacherInterventionProgressPage />}
          />
          <Route path="attendance" element={<TeacherAttendancePage />} />
          <Route
            path="announcements"
            element={<AnnouncementsPage role="TEACHER" />}
          />
          <Route
            path="notifications"
            element={<NotificationsPage role="TEACHER" />}
          />
        </Route>
        <Route
          path="/student"
          element={
            <ProtectedRoute requiredRole="STUDENT">
              <StudentLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StudentDashboard />} />
          <Route path="action-center" element={<StudentActionCenterPage />} />
          <Route path="academic" element={<StudentAcademicPage />} />
          <Route path="learning-gaps" element={<StudentLearningGapsPage />} />
          <Route path="interventions" element={<StudentInterventionsPage />} />
          <Route path="progress" element={<StudentProgressPage />} />
          <Route path="ai" element={<StudentAIAssistantPage />} />
          <Route path="materials" element={<StudentMaterialsPage />} />
          <Route path="learning-path" element={<StudentLearningPathPage />} />
          <Route path="attendance" element={<StudentAttendancePage />} />
          <Route
            path="announcements"
            element={<AnnouncementsPage role="STUDENT" />}
          />
          <Route
            path="notifications"
            element={<NotificationsPage role="STUDENT" />}
          />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
