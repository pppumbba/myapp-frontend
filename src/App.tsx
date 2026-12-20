import { Outlet, Route, Routes } from 'react-router-dom';
import { AdminRoute, BuilderRoute, GuestRoute, HomeRoute, MultiOnlyRoute, ProtectedRoute, SignedInRoute, SignUpRoute } from './auth/routes';
import SetPassword from './pages/SetPassword';
import ForgotPassword from './pages/ForgotPassword';
import { AppShell } from './components/AppShell';
import { ScreenApp } from './render/ScreenApp';
import AdminPage, { AdminBankPage, AdminExchangeRatesPage, AdminIntegrationsPage, AdminInvitesPage, AdminLanguagesPage, AdminRolesPage } from './pages/AdminPage';
import { MetaPermissionsPage, StatusPermissionsPage, UserRolesPage, WorkflowsPage } from './pages/AccessListPages';
import WorkflowWorkspacePage from './pages/WorkflowWorkspacePage';
import UserWorkspacePage from './pages/UserWorkspacePage';
import AppsPage from './pages/AppsPage';
import AssistantPage from './pages/AssistantPage';
import MessagesPage from './pages/MessagesPage';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import NotificationsPage from './pages/NotificationsPage';
import GlJournalPage from './pages/GlJournalPage';
import ProfilePage from './pages/ProfilePage';
import Register from './pages/Register';
import RunPage, { OldRunPath } from './pages/RunPage';
import RoleWorkspacePage from './pages/RoleWorkspacePage';
import SchedulesPage from './pages/SchedulesPage';
import PatchesPage from './pages/PatchesPage';
import PortalPage from './pages/PortalPage';
import NotFoundPage from './pages/NotFoundPage';
import PlatformCustomersPage from './pages/PlatformCustomersPage';
import StartPage from './pages/StartPage';
import SessionValuesPage from './pages/SessionValuesPage';
import PageBuilderPage from './pages/PageBuilderPage';
import DrawingEditorPage from './pages/drawing/DrawingEditorPage';
import QueryBuilderPage from './pages/QueryBuilderPage';
import WidgetsPage from './pages/WidgetsPage';
import ApprovePage from './pages/market/ApprovePage';
import CompanyPage from './pages/market/CompanyPage';
import ContractPage from './pages/market/ContractPage';
import ContractsPage from './pages/market/ContractsPage';
import NewContractPage from './pages/market/NewContractPage';
import PaymentsPage from './pages/market/PaymentsPage';
import JoinPage from './pages/market/JoinPage';
import MarketAccountPage from './pages/market/MarketAccountPage';
import MarketDisputesPage from './pages/market/MarketDisputesPage';
import MarketFeesPage from './pages/market/MarketFeesPage';
import MarketReviewsPage from './pages/market/MarketReviewsPage';
import BidEditor from './pages/market/tenders/BidEditor';
import MyBidsPage from './pages/market/tenders/MyBidsPage';
import MyTendersPage from './pages/market/tenders/MyTendersPage';
import NewTenderPage from './pages/market/tenders/NewTenderPage';
import TenderPage from './pages/market/tenders/TenderPage';
import TendersPage from './pages/market/tenders/TendersPage';
import DeletedMetasPage from './pages/metas/DeletedMetasPage';
import MetasHomePage from './pages/metas/MetasHomePage';
import LandingPage from './pages/LandingPage';
import MetaDetailPage from './pages/metas/MetaDetailPage';
import MetasPage from './pages/metas/MetasPage';
import StudioPage from './pages/studio/StudioPage';
import ProjectPage from './pages/projects/ProjectPage';
import SiteManagerPage from './pages/sites/SiteManagerPage';
import SitesPage from './pages/sites/SitesPage';
import SitesOverviewPage from './pages/sites/SitesOverviewPage';
import SiteReleasesPage from './pages/sites/SiteReleasesPage';
import SiteDomainsPage from './pages/sites/SiteDomainsPage';
import SiteMessagesPage from './pages/sites/SiteMessagesPage';
import SiteVisitsPage from './pages/sites/SiteVisitsPage';
import { PublicSitePage, SitePreviewPage } from './pages/sites/SiteView';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
      <Route path="/register" element={<SignUpRoute><Register /></SignUpRoute>} />
      {/* The link in the email "Add user" sends; works signed in or not (it signs in as them). */}
      <Route path="/set-password" element={<SetPassword />} />
      {/* Forgot password: emails a link to Set password. */}
      <Route path="/forgot-password" element={<GuestRoute><ForgotPassword /></GuestRoute>} />
      {/* Pick, make or join a customer: right after signing up or in, and later from the account menu. */}
      <Route path="/start" element={<SignedInRoute><MultiOnlyRoute><StartPage /></MultiOnlyRoute></SignedInRoute>} />
      {/* Screens inside the main sidebar. The shell stays mounted while they change, so moving
          between them doesn't rebuild the menu or refetch its notifications. */}
      {/* Home, Apps and Profile: no sidebar, their own top bar (logo, app search, notifications, account). */}
      {/* Signed out: the public front page (LandingPage); signed in: the user's home. */}
      <Route path="/" element={<HomeRoute landing={<LandingPage />}><Dashboard /></HomeRoute>} />
      <Route path="/apps" element={<ProtectedRoute><AppsPage /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      {/* The AI command chat lives on the messages page; this keeps old links working. */}
      <Route path="/assistant" element={<ProtectedRoute><AssistantPage /></ProtectedRoute>} />
      {/* The messenger as a page (the chat box opens it in full). */}
      <Route path="/messages" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
      <Route element={<ProtectedRoute><AppShell><Outlet /></AppShell></ProtectedRoute>}>
        <Route path="/platform/customers" element={<PlatformCustomersPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        {/* A journal entry on its own page: the journal list's Add and Edit open it. */}
        <Route path="/gl/:id" element={<GlJournalPage />} />
      </Route>
      {/* Built-in pages (screen metas): each shows inside the meta app whose menu holds it (Meta
          studio, User management, Tender market), or the main shell when none does (a builder on
          Metas). The frame stays mounted while moving between them. */}
      <Route element={<ProtectedRoute><ScreenApp /></ProtectedRoute>}>
        <Route path="/metas" element={<BuilderRoute><MetasPage key="all" /></BuilderRoute>} />
        <Route path="/metas/home" element={<BuilderRoute><MetasHomePage /></BuilderRoute>} />
        <Route path="/metas/starred" element={<BuilderRoute><MetasPage key="starred" collection="starred" /></BuilderRoute>} />
        <Route path="/metas/recent" element={<BuilderRoute><MetasPage key="recent" collection="recent" /></BuilderRoute>} />
        <Route path="/metas/shared" element={<BuilderRoute><MetasPage key="shared" collection="shared" /></BuilderRoute>} />
        <Route path="/metas/deleted" element={<AdminRoute><DeletedMetasPage /></AdminRoute>} />
        <Route path="/metas/:id" element={<BuilderRoute><MetaDetailPage /></BuilderRoute>} />
        <Route path="/sites" element={<AdminRoute><SitesPage /></AdminRoute>} />
        <Route path="/sites/overview" element={<AdminRoute><SitesOverviewPage /></AdminRoute>} />
        <Route path="/sites/releases" element={<AdminRoute><SiteReleasesPage /></AdminRoute>} />
        <Route path="/sites/domains" element={<AdminRoute><SiteDomainsPage /></AdminRoute>} />
        <Route path="/sites/messages" element={<AdminRoute><SiteMessagesPage /></AdminRoute>} />
        <Route path="/sites/visits" element={<AdminRoute><SiteVisitsPage /></AdminRoute>} />
        <Route path="/sites/:id" element={<AdminRoute><SiteManagerPage /></AdminRoute>} />
        <Route path="/widgets" element={<AdminRoute><WidgetsPage /></AdminRoute>} />
        <Route path="/schedules" element={<AdminRoute><SchedulesPage /></AdminRoute>} />
        <Route path="/patches" element={<AdminRoute><PatchesPage /></AdminRoute>} />
        <Route path="/session-values" element={<AdminRoute><SessionValuesPage /></AdminRoute>} />
        {/* User management: People (each person's page under it), User roles, Roles (each role's page under it),
            Meta and Status permissions, Workflows (each one's page under it), Invite codes, Languages. */}
        <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
        <Route path="/admin/users/:id" element={<AdminRoute><UserWorkspacePage /></AdminRoute>} />
        <Route path="/admin/user-roles" element={<AdminRoute><UserRolesPage /></AdminRoute>} />
        <Route path="/admin/meta-permissions" element={<AdminRoute><MetaPermissionsPage /></AdminRoute>} />
        <Route path="/admin/status-permissions" element={<AdminRoute><StatusPermissionsPage /></AdminRoute>} />
        <Route path="/admin/workflows" element={<AdminRoute><WorkflowsPage /></AdminRoute>} />
        <Route path="/admin/workflows/:id" element={<AdminRoute><WorkflowWorkspacePage /></AdminRoute>} />
        <Route path="/admin/roles" element={<AdminRoute><AdminRolesPage /></AdminRoute>} />
        <Route path="/admin/invites" element={<AdminRoute><MultiOnlyRoute><AdminInvitesPage /></MultiOnlyRoute></AdminRoute>} />
        <Route path="/admin/languages" element={<AdminRoute><AdminLanguagesPage /></AdminRoute>} />
        <Route path="/admin/integrations" element={<AdminRoute><AdminIntegrationsPage /></AdminRoute>} />
        <Route path="/admin/bank" element={<AdminRoute><AdminBankPage /></AdminRoute>} />
        <Route path="/admin/exchange-rates" element={<AdminRoute><AdminExchangeRatesPage /></AdminRoute>} />
        <Route path="/admin/roles/:id" element={<AdminRoute><RoleWorkspacePage /></AdminRoute>} />
        <Route path="/admin/market-reviews" element={<AdminRoute><MarketReviewsPage /></AdminRoute>} />
        <Route path="/admin/market-disputes" element={<AdminRoute><MarketDisputesPage /></AdminRoute>} />
        <Route path="/admin/market-fees" element={<AdminRoute><MarketFeesPage /></AdminRoute>} />
        <Route path="/market/account" element={<MarketAccountPage />} />
        <Route path="/market/companies/:id" element={<CompanyPage />} />
        <Route path="/market/approve/:token" element={<ApprovePage />} />
        <Route path="/market/join/:token" element={<JoinPage />} />
        <Route path="/market/contracts" element={<ContractsPage />} />
        <Route path="/market/contracts/new" element={<NewContractPage />} />
        <Route path="/market/contracts/:id" element={<ContractPage />} />
        <Route path="/market/payments" element={<PaymentsPage />} />
        <Route path="/market/tenders" element={<TendersPage />} />
        <Route path="/market/tenders/mine" element={<MyTendersPage />} />
        <Route path="/market/tenders/new" element={<NewTenderPage />} />
        <Route path="/market/tenders/:id" element={<TenderPage />} />
        <Route path="/market/tenders/:id/edit" element={<NewTenderPage />} />
        <Route path="/market/tenders/:id/bid" element={<BidEditor />} />
        <Route path="/market/bids" element={<MyBidsPage />} />
      </Route>
      <Route path="/studio" element={<BuilderRoute feature="studio"><StudioPage /></BuilderRoute>} />
      <Route path="/studio/:id" element={<BuilderRoute feature="studio"><StudioPage /></BuilderRoute>} />
      <Route path="/projects" element={<BuilderRoute feature="studio"><ProjectPage /></BuilderRoute>} />
      <Route path="/projects/:id" element={<BuilderRoute feature="studio"><ProjectPage /></BuilderRoute>} />
      <Route path="/query-builder" element={<AdminRoute><QueryBuilderPage /></AdminRoute>} />
      <Route path="/query-builder/:id" element={<AdminRoute><QueryBuilderPage /></AdminRoute>} />
      <Route path="/page-builder" element={<BuilderRoute><PageBuilderPage /></BuilderRoute>} />
      <Route path="/page-builder/:id" element={<BuilderRoute><PageBuilderPage /></BuilderRoute>} />
      <Route path="/draw/:id" element={<AdminRoute><DrawingEditorPage /></AdminRoute>} />
      <Route path="/site-preview/:id/*" element={<AdminRoute><SitePreviewPage /></AdminRoute>} />
      <Route path="/app/:id" element={<ProtectedRoute><RunPage /></ProtectedRoute>} />
      {/* A screen of an app: /app/{app code}/{menu item's field_path}. */}
      <Route path="/app/:id/:screen" element={<ProtectedRoute><RunPage /></ProtectedRoute>} />
      {/* The old address (still what the backend links to, for the phone app): moves to /app. */}
      <Route path="/run/*" element={<OldRunPath />} />
      {/* Public metas, for anyone: no sign-in needed. */}
      <Route path="/portal/:id" element={<PortalPage />} />
      {/* Websites' published pages, before they have (or besides) their own domain. */}
      <Route path="/site/:code/*" element={<PublicSitePage />} />
      {/* The same, of a named customer: links made after customers came in carry its code. */}
      <Route path="/c/:customer/portal/:id" element={<PortalPage />} />
      <Route path="/c/:customer/site/:code/*" element={<PublicSitePage />} />
      {/* Any other address: a 404 page (home page's top bar when signed in, no sidebar), not a silent trip home. */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
