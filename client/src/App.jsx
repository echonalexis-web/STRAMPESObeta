import { useContext, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Routes, Route, useLocation, useNavigate } from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";
import { AuthContext } from "./context/AuthContext";
import { SocketProvider, useSocket } from "./context/SocketContext";
import PresenceProvider from "./context/PresenceProvider";
import ActiveStatusReporter from "./components/ActiveStatusReporter";
import { FeedbackProvider } from "./components/feedback/FeedbackProvider";
import NewsPublishedToast from "./components/NewsPublishedToast";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { JobVacancyAgeGate } from "./routes/JobVacancyAgeGate";
import AccountInactiveModal from "./components/AccountInactiveModal";
import FloatingMessenger from "./components/FloatingMessenger";
import DobGate from "./components/DobGate";
import EmailPrompt from "./components/EmailPrompt";
import BackupCodesStep from "./components/BackupCodesStep";
import EmailBanner from "./components/EmailBanner";
import ChatWidget from "./chatbot/ui/ChatWidget";
import DashboardTopBar from "./components/DashboardTopBar";
import { claimAccountInactiveHandling } from "./services/api";

import Navbar from "./components/Navbar";
import Home from "./pages/Home";
import About from "./pages/About";
import TeamMember from "./pages/TeamMember";
import NewsFeed from "./pages/NewsFeed";
import NewsFeedDetail from "./pages/NewsFeedDetail";
import Login from "./pages/Login";
import LegalCenter from "./pages/LegalCenter";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import ForgotUsername from "./pages/ForgotUsername";
import ResetPassword from "./pages/ResetPassword";
import ActivateAccount from "./pages/ActivateAccount";
import ChangePassword from "./pages/ChangePassword";
import SuperadminConsole from "./pages/superadmin/SuperadminConsole";
import SuperadminAdminAccounts from "./pages/superadmin/SuperadminAdminAccounts";
import { CatalogsPage, LegacyBannerTemplatesRedirect, MatchingBoundsPage, NsrpFormsPage, ProfileTemplatesPage } from "./pages/superadmin/ConsoleFunctionPages";
import VerifyEmail from "./pages/VerifyEmail";
import ConfirmEmail from "./pages/ConfirmEmail";
import VerifyRecoveryEmail from "./pages/VerifyRecoveryEmail";
import AccountRecovery from "./pages/AccountRecovery";
import StaffAccountRecovery from "./pages/StaffAccountRecovery";
import AccountRecoveryQueue from "./pages/admin/AccountRecoveryQueue";
import AccountSuspended from "./pages/AccountSuspended";
import TermsGate from "./components/TermsGate";
import ScrollManager from "./components/ScrollManager";
import ResultModalHost from "./components/ResultModalHost";
import CookieConsentBanner from "./components/CookieConsentBanner";
import Dashboard from "./pages/Dashboard";
import JobBoard from "./pages/JobBoard";
import PublicJobs from "./pages/PublicJobs";
import JobDetail from "./pages/JobDetail";
import ProfilePage from "./pages/ProfilePage";
import PersonProfile from "./pages/PersonProfile";
import EditProfile from "./pages/EditProfile";
import ResumeStudio from "./pages/ResumeStudio";
import Settings from "./pages/Settings";
import PesoHelpPage from "./pages/PesoHelpPage";
import UserManual from "./pages/UserManual";
import Onboarding from "./pages/Onboarding";
import AdminDashboard from "./pages/admin/AdminDashboard";
import Reports from "./pages/admin/Reports";
import NewsFeedManagement from "./pages/admin/NewsFeedManagement";
import CreateAnnouncement from "./pages/admin/CreateAnnouncement";
import UserManagement from "./pages/admin/UserManagement";
import UserModeration from "./pages/admin/UserModeration";
import FindAccount from "./pages/admin/FindAccount";
import UserProfileView from "./pages/admin/UserProfileView";
import EmployerVerification from "./pages/admin/EmployerVerification";
import IdReview from "./pages/admin/IdReview";
import AuditTrail from "./pages/admin/AuditTrail";
import JobMonitoring from "./pages/admin/JobMonitoring";
import EmployerDashboard from "./pages/EmployerDashboard";
import EmployeeRegister from "./pages/EmployeeRegister";
import PostJob from "./pages/PostJob";
import Messages from "./pages/Messages";
import Notifications from "./pages/Notifications";
import YourApplications from "./pages/YourApplications";
import SpesPostings from "./pages/SpesPostings";
import SpesPostingDetail from "./pages/SpesPostingDetail";
import SpesPostingsAdmin from "./pages/admin/SpesPostingsAdmin";
import SpesPostingForm from "./pages/admin/SpesPostingForm";
import MySpesApplications from "./pages/MySpesApplications";
import SpesApplications from "./pages/admin/SpesApplications";

import "./styles/style.css";

// Routes that render standalone, without the marketing/app navbar. The
// account-suspended wall lands here precisely because the user can't sign in
// normally, so Login/Register chrome would be contradictory — and the fixed
// navbar overlaps the centered card.
// Edit Profile builds its own full-page shell with its own sidebar rail
// (see .editprofile-shell in styles/profile.css) — it was never designed to
// sit alongside the main app navbar, which previously still rendered here
// and pushed a second, redundant sidebar onto the page.
const BARE_ROUTES = new Set(["/account-suspended", "/change-password", "/profile/edit"]);

function SiteChrome() {
  const { pathname } = useLocation();
  if (BARE_ROUTES.has(pathname)) return null;
  return <Navbar />;
}

// Ends an already-open session the moment an admin suspends/bans/disables/
// deletes this account (or the account deactivates itself from another
// device) — not just on this tab's *next* request. The backend pushes
// "account:forced_logout" to this account's socket room (see
// services/sessionService.js); mounted once, globally, regardless of route,
// so it still fires even on routes that don't render the main Navbar (which
// is where the equivalent socket listeners for other features tend to live).
function ForcedLogoutListener() {
  const { socket } = useSocket();
  const { logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!socket) return undefined;
    const handleForcedLogout = (payload = {}) => {
      // Shares one guard with the API interceptor's own handling of the same
      // family of 403s (services/api.js). Whichever of the two — this live
      // push, or an ordinary request happening to reject around the same
      // moment — arrives first wins; the other is a no-op, so a hard
      // `window.location.href` redirect from one can never interrupt (and
      // get visually torn apart by) this modal from the other.
      if (!claimAccountInactiveHandling()) return;
      setNotice(payload);
    };
    socket.on("account:forced_logout", handleForcedLogout);
    return () => socket.off("account:forced_logout", handleForcedLogout);
  }, [socket]);

  if (!notice) return null;

  const handleDismiss = () => {
    const isSuspended = notice.code === "ACCOUNT_SUSPENDED";
    if (isSuspended) {
      localStorage.setItem(
        "suspensionInfo",
        JSON.stringify({
          accountStatus: notice.accountStatus || "suspended",
          suspensionReason: notice.suspensionReason || null,
          suspendedAt: notice.suspendedAt || null,
        })
      );
    } else {
      localStorage.setItem(
        "authNotice",
        notice.message || "Your account is no longer active. Please sign in again."
      );
      if (notice.code) localStorage.setItem("authNoticeCode", notice.code);
      else localStorage.removeItem("authNoticeCode");
    }
    logout();
    setNotice(null);
    navigate(isSuspended ? "/account-suspended" : "/login", { replace: true });
  };

  return (
    <AccountInactiveModal
      reason={notice.code === "SESSION_EXPIRED" ? "session-expired" : undefined}
      onDismiss={handleDismiss}
    />
  );
}

function HomeRoute() {
  const { user, loading } = useContext(AuthContext);
  const normalizedRole = user?.role === "employee" || user?.role === "resident" ? "jobseeker" : user?.role;

  // Wait for the saved session to be read, so a logged-in user never sees the visitor
  // page flash before being sent to their own home.
  if (loading) return null;

  if (normalizedRole === "superadmin") {
    return <Navigate to="/superadmin" replace />;
  }

  if (normalizedRole === "admin") {
    return <Navigate to="/admin" replace />;
  }

  // The same landing pages the login screen sends each role to. (Onboarding and
  // password-change redirects are handled by those routes' own guards.)
  if (normalizedRole === "employer") {
    return <Navigate to="/employer-dashboard" replace />;
  }

  if (normalizedRole === "jobseeker") {
    return <Navigate to="/dashboard" replace />;
  }

  // Only a signed-out visitor sees the Home page.
  return <Home />;
}

function AppRoutes() {
  const { user } = useContext(AuthContext);
  const userId = user?._id || user?.id;

  return (
    <SocketProvider userId={userId}>
      <PresenceProvider>
      <BrowserRouter>
        <ScrollManager />
        <SiteChrome />
        <DashboardTopBar />
        <EmailBanner />
        <BackupCodesStep />
        <TermsGate />
        <ResultModalHost />
        <CookieConsentBanner />
        <ForcedLogoutListener />
        <ActiveStatusReporter />
        <NewsPublishedToast key={userId || "anonymous"} />
        <FloatingMessenger />
        <ChatWidget />
        <DobGate />
        <EmailPrompt />
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/about" element={<About />} />
          <Route path="/about/team/:slug" element={<TeamMember />} />
          <Route path="/news" element={<NewsFeed />} />
          <Route path="/news/:id" element={<NewsFeedDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/terms" element={<LegalCenter />} />
          <Route path="/user-manual" element={<UserManual />} />
          <Route path="/privacy" element={<LegalCenter />} />
          <Route path="/cookies" element={<LegalCenter />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/forgot-username" element={<ForgotUsername />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/activate-account" element={<ActivateAccount />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/confirm-email" element={<ConfirmEmail />} />
          <Route path="/verify-recovery-email" element={<VerifyRecoveryEmail />} />
          <Route path="/account-recovery" element={<AccountRecovery />} />
          <Route path="/staff-account-recovery" element={<StaffAccountRecovery />} />
          <Route path="/admin/account-recovery" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><AccountRecoveryQueue /></ProtectedRoute>} />
          <Route path="/account-suspended" element={<AccountSuspended />} />
          <Route path="/change-password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
          <Route path="/superadmin" element={<ProtectedRoute requiredRole="superadmin"><SuperadminConsole /></ProtectedRoute>} />
          <Route path="/superadmin/admin-accounts" element={<ProtectedRoute requiredRole="superadmin"><SuperadminAdminAccounts /></ProtectedRoute>} />
          <Route path="/superadmin/nsrp-forms" element={<ProtectedRoute requiredRole="superadmin"><NsrpFormsPage /></ProtectedRoute>} />
          <Route path="/superadmin/matching-bounds" element={<ProtectedRoute requiredRole="superadmin"><MatchingBoundsPage /></ProtectedRoute>} />
          <Route path="/superadmin/catalogs" element={<ProtectedRoute requiredRole="superadmin"><CatalogsPage /></ProtectedRoute>} />
          <Route path="/superadmin/banner-avatar-templates" element={<ProtectedRoute requiredRole="superadmin"><ProfileTemplatesPage /></ProtectedRoute>} />
          <Route path="/superadmin/banner-templates" element={<ProtectedRoute requiredRole="superadmin"><LegacyBannerTemplatesRedirect /></ProtectedRoute>} />
          <Route path="/register-employer" element={<EmployeeRegister />} />
          <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
          <Route path="/messages" element={<ProtectedRoute><Messages /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/people/:id" element={<ProtectedRoute><PersonProfile /></ProtectedRoute>} />
          <Route path="/profile/favorites" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/likes" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/followers" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/documents" element={<ProtectedRoute requiredRole="jobseeker"><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/edit" element={<ProtectedRoute><EditProfile /></ProtectedRoute>} />
          <Route path="/profile/resume" element={<ProtectedRoute requiredRole="jobseeker"><ResumeStudio /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/settings/peso-help" element={<ProtectedRoute requiredRole={["jobseeker", "employer"]}><PesoHelpPage /></ProtectedRoute>} />
          <Route path="/settings/user-manual" element={<ProtectedRoute><UserManual embedded /></ProtectedRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute requiredRole="jobseeker"><Dashboard /></ProtectedRoute>} />
          <Route path="/applications" element={<ProtectedRoute requiredRole="jobseeker"><JobVacancyAgeGate><YourApplications /></JobVacancyAgeGate></ProtectedRoute>} />
          <Route path="/spes" element={<Navigate to="/spes/postings" replace />} />
          <Route path="/spes/postings" element={<ProtectedRoute requiredRole="jobseeker"><SpesPostings /></ProtectedRoute>} />
          <Route path="/spes/postings/:id" element={<ProtectedRoute requiredRole="jobseeker"><SpesPostingDetail /></ProtectedRoute>} />
          <Route path="/spes/applications" element={<ProtectedRoute><MySpesApplications /></ProtectedRoute>} />
          <Route path="/jobs" element={<ProtectedRoute requiredRole="jobseeker" visitorFallback={<PublicJobs />}><JobVacancyAgeGate><JobBoard /></JobVacancyAgeGate></ProtectedRoute>} />
          <Route path="/jobs/:id" element={<JobVacancyAgeGate><JobDetail /></JobVacancyAgeGate>} />
          <Route path="/jobs/:id/apply" element={<JobVacancyAgeGate><JobDetail /></JobVacancyAgeGate>} />
          <Route path="/post-job" element={<ProtectedRoute requiredRole="employer"><PostJob /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/reports" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><Reports /></ProtectedRoute>} />
          <Route path="/admin/news" element={<ProtectedRoute requiredRole="admin"><NewsFeedManagement /></ProtectedRoute>} />
          <Route path="/admin/news/create" element={<ProtectedRoute requiredRole="admin"><CreateAnnouncement /></ProtectedRoute>} />
          <Route path="/admin/news/edit/:id" element={<ProtectedRoute requiredRole="admin"><CreateAnnouncement /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute requiredRole="superadmin"><UserManagement /></ProtectedRoute>} />
          <Route path="/admin/find-account" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><FindAccount /></ProtectedRoute>} />
          <Route path="/admin/users/moderation" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><UserModeration /></ProtectedRoute>} />
          <Route path="/admin/verification" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><EmployerVerification /></ProtectedRoute>} />
          <Route path="/admin/id-review" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><IdReview /></ProtectedRoute>} />
          <Route path="/admin/job-monitoring" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><JobMonitoring /></ProtectedRoute>} />
          <Route path="/admin/spes" element={<Navigate to="/admin/spes/monitoring" replace />} />
          <Route path="/admin/spes/postings" element={<ProtectedRoute requiredRole="admin"><SpesPostingsAdmin /></ProtectedRoute>} />
          <Route path="/admin/spes/postings/new" element={<ProtectedRoute requiredRole="admin"><SpesPostingForm /></ProtectedRoute>} />
          <Route path="/admin/spes/postings/:id/edit" element={<ProtectedRoute requiredRole="admin"><SpesPostingForm /></ProtectedRoute>} />
          <Route path="/admin/spes/monitoring" element={<ProtectedRoute requiredRole="admin"><SpesApplications /></ProtectedRoute>} />
          <Route path="/admin/audit-logs" element={<ProtectedRoute requiredRole="superadmin"><AuditTrail /></ProtectedRoute>} />
          <Route path="/admin/users/:userId" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><UserProfileView /></ProtectedRoute>} />
          <Route path="/admin/users/:userId/*" element={<ProtectedRoute requiredRole={["admin", "superadmin"]}><UserProfileView /></ProtectedRoute>} />
          <Route path="/employer" element={<ProtectedRoute requiredRole="employer"><EmployerDashboard /></ProtectedRoute>} />
          <Route path="/employer-dashboard" element={<ProtectedRoute requiredRole="employer"><EmployerDashboard /></ProtectedRoute>} />
          <Route path="/employer/applicants/*" element={<ProtectedRoute requiredRole="employer"><EmployerDashboard /></ProtectedRoute>} />
          <Route path="/employer/applicants/:userId" element={<ProtectedRoute requiredRole="employer"><ProfilePage isEmployerView /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      </PresenceProvider>
    </SocketProvider>
  );
}

function App() {
  return (
    <AuthProvider>
      <FeedbackProvider>
        <AppRoutes />
      </FeedbackProvider>
    </AuthProvider>
  );
}

export default App;
