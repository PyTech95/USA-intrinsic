// The staff console (/staff). Loaded only for staff accounts.
import type { ReactNode } from "react";
import { Route, Routes } from "react-router-dom";
import { useSession } from "@/lib/session";
import { NotFound, Shell } from "../shell";
import { ApprovalsOverviewPage, AuditPage, ReportsPage, StaffSettingsPage } from "./admin";
import { OrgPage, OrgsPage } from "./orgs";
import { PublishPage } from "./publish";
import { InboxPage, QueuePage, StaffRequestPage } from "./queue";
import { StaffUsersPage } from "./users";

function Only({ cap, children }: { cap: string; children: ReactNode }) {
  const { can } = useSession();
  return can(cap) ? <>{children}</> : <NotFound />;
}

export default function Staff() {
  return (
    <Routes>
      <Route element={<Shell staff />}>
        <Route index element={<QueuePage />} />
        <Route path="requests/:id" element={<StaffRequestPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="security" element={<QueuePage security />} />
        <Route path="orgs" element={<OrgsPage />} />
        <Route path="orgs/:id" element={<OrgPage />} />
        <Route path="users" element={<StaffUsersPage />} />
        <Route path="publish" element={<PublishPage />} />
        <Route path="publish/:kind" element={<PublishPage />} />
        <Route path="approvals" element={<ApprovalsOverviewPage />} />
        <Route path="reports" element={<Only cap="staff.reports"><ReportsPage /></Only>} />
        <Route path="audit" element={<Only cap="staff.audit"><AuditPage /></Only>} />
        <Route path="settings" element={<StaffSettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
