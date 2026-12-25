import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Button, ErrorState, Logo, Spinner } from "./components/ui";
import { ApprovalsPage } from "./features/approvals";
import { HomePage } from "./features/home";
import { ArticlePage, DevicesPage, DocumentsPage, EventPage, KnowledgeBasePage, NewsPage, NoticePage } from "./features/library";
import { OverviewPage } from "./features/overview";
import { AccountDeletionPage } from "./features/public";
import { SettingsPage, UsersPage } from "./features/people";
import { NewRequestPage, RequestPage, RequestsPage } from "./features/requests";
import { AdvisoryPage, ReportEmailPage, SecurityPage } from "./features/security";
import { NotFound, Shell } from "./features/shell";
import { MicrosoftCallback, SignInPage } from "./features/signin";
import { useSession } from "./lib/session";

const Staff = lazy(() => import("./features/staff"));

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-ice" role="status" aria-label="Loading">
      <div className="text-center"><Logo mark className="mx-auto h-14 animate-(--animate-float)" /><Spinner className="mx-auto mt-6" /></div>
    </div>
  );
}

/** Only for signed-in people of the right kind. Hiding is a courtesy; the API checks every call. */
function Guard({ kind, cap, feature, children }: { kind: "client" | "staff"; cap?: string; feature?: string; children: ReactNode }) {
  const session = useSession();
  const location = useLocation();
  if (session.loading) return <Splash />;
  if (session.error) return <div className="grid min-h-dvh place-items-center bg-ice p-6"><div className="card max-w-md"><ErrorState error={session.error} onRetry={() => void session.reload()} /></div></div>;
  if (!session.me) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  if (session.me.user.kind !== kind) return <Navigate to={session.isStaff ? "/staff" : "/"} replace />;
  if ((cap && !session.can(cap)) || (feature && !session.feature(feature))) return <NotFound />;
  return <>{children}</>;
}
const only = (cap: string, node: ReactNode, feature?: string) => <Guard kind="client" cap={cap} feature={feature}>{node}</Guard>;

export function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInPage />} />
      <Route path="/auth/microsoft" element={<MicrosoftCallback />} />
      <Route path="/account-deletion" element={<AccountDeletionPage />} />
      <Route element={<Guard kind="client"><Shell /></Guard>}>
        <Route index element={<HomePage />} />
        <Route path="requests" element={<RequestsPage />} />
        <Route path="requests/new" element={<NewRequestPage />} />
        <Route path="requests/:id" element={<RequestPage />} />
        <Route path="requests/:id/chat" element={<RequestPage />} />
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="security/report" element={<ReportEmailPage />} />
        <Route path="security/advisories/:id" element={<AdvisoryPage />} />
        <Route path="security/verify/:id" element={<SecurityPage />} />
        <Route path="documents" element={only("documents.reports", <DocumentsPage />)} />
        <Route path="devices" element={only("assets.view", <DevicesPage />, "assets")} />
        <Route path="overview" element={only("dashboard.view", <OverviewPage />)} />
        <Route path="kb" element={<KnowledgeBasePage />} />
        <Route path="kb/:id" element={<ArticlePage />} />
        <Route path="news" element={<NewsPage />} />
        <Route path="news/notices/:id" element={<NoticePage />} />
        <Route path="news/events/:id" element={<EventPage />} />
        <Route path="users" element={only("users.manage", <UsersPage />)} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="settings/devices" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="/staff/*" element={<Guard kind="staff"><Suspense fallback={<Splash />}><Staff /></Suspense></Guard>} />
    </Routes>
  );
}

export function ReloadButton() { return <Button onClick={() => window.location.reload()}>Reload</Button>; }
