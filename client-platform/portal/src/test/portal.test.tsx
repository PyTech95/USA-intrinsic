// Portal tests for the three journeys named in the build brief: sign-in, new request, approval.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { SessionProvider } from "../lib/session";

type Call = { method: string; path: string; body: unknown; headers: Record<string, string> };
type Handler = (call: Call) => { status?: number; body?: unknown } | unknown;
let calls: Call[] = [];
let routes: Record<string, Handler> = {};

const ORG = { id: "org-1", name: "Sample Client LLC", time_zone: "America/New_York", is_demo: true, require_second_factor: true,
  locations: [{ id: "loc-1", name: "New York" }], features: { call_me_back: true, book_visit: true, assets: false } };
const me = (role: string, caps: string[]) => ({
  user: { id: "u-1", name: "Sarah Patel", email: "sarah.patel@sampleclient.example", kind: "client", role, role_label: role === "manager" ? "Manager" : "Employee", scope: "org", location_ids: ["loc-1"], status: "active", second_factor: true, org_id: "org-1" },
  org: ORG, support: { phone: null, phone_label: "Call us", hours_label: null }, caps, notification_prefs: {}, unread_notifications: 0, approvals_waiting: 1, company_name: "Intrinsic Technology Group", demo_mode: false,
});
const MANAGER = me("manager", ["ticket.create", "ticket.org", "approval.decide", "dashboard.view", "users.manage", "documents.reports", "onboarding.request", "catalog.request"]);
const EMPLOYEE = me("employee", ["ticket.create", "ticket.own", "content.view", "security.report"]);
const TICKET = { id: "t-1", number: 24901, org_id: "org-1", requester: { id: "u-1", name: "Sarah Patel" }, category: "email", category_label: "Email", subject: "Outlook closes when I open an attachment",
  description: "Outlook closes when I open an attachment. It started today.", urgent: true, status: "received", status_label: "Received", attachments: [], created_at: "2026-12-24T14:02:00Z", updated_at: "2026-12-24T14:02:00Z",
  can_cancel: true, can_confirm: false, can_rate: false, unread: 0, source: "portal", events: [],
  timeline: [{ key: "received", label: "Received", state: "current", at: "2026-12-24T14:02:00Z", detail: "We have your request" }, { key: "assigned", label: "Assigned", state: "todo" }, { key: "in_progress", label: "Working on it", state: "todo" }, { key: "resolved", label: "Resolved", state: "todo" }] };
const APPROVAL = { id: "a-1", type: "new_employee", type_label: "New employee", title: "Jordan Lee, Finance", summary: "Laptop · Microsoft 365 license", payload: { start_date: "2027-01-04" }, requested_by: { id: "u-2", name: "David Kim" },
  status: "waiting", created_at: "2026-12-23T15:00:00Z", can_decide: true, ticket_id: "t-9", ticket_number: 24814 };

function setup(start: string, extra: Record<string, Handler>) {
  routes = {
    "GET /notifications": () => ({ items: [], unread: 0, next_cursor: null }),
    "GET /verifications": () => ({ items: [] }),
    "GET /auth/options": () => ({ demo_mode: false, demo_accounts: [], microsoft: { enabled: false, client_id: null, authority: "" } }),
    ...extra,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[start]}><SessionProvider><App /></SessionProvider></MemoryRouter></QueryClientProvider>);
  return userEvent.setup();
}

beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const call: Call = { method: init?.method ?? "GET", path: url.pathname.replace("/api/v1", ""), body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(call);
    const handler = routes[`${call.method} ${call.path}`];
    const result = (handler ? handler(call) : { status: 404, body: { detail: "We could not find that.", code: "not_found" } }) as { status?: unknown; body?: unknown };
    const isShaped = !!result && typeof result === "object" && "body" in result && typeof result.status === "number";
    const status = isShaped ? (result.status as number) : 200;
    return new Response(JSON.stringify(isShaped ? result.body ?? {} : result), { status, headers: { "Content-Type": "application/json" } });
  }));
});

const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path);

describe("sign-in", () => {
  it("asks for the email, then the 6-digit code, then the authenticator code, and opens Home", async () => {
    let signedIn = false;
    const user = setup("/sign-in", {
      "GET /me": () => (signedIn ? MANAGER : { status: 401, body: { detail: "Please sign in again.", code: "not_signed_in" } }),
      "POST /auth/refresh": () => ({ status: 401, body: { detail: "Please sign in again.", code: "not_signed_in" } }),
      "POST /auth/email-code/request": () => ({ detail: "If that email belongs to an account, we sent a 6-digit code. It is valid for 10 minutes." }),
      "POST /auth/email-code/verify": () => ({ status: "totp_required", challenge_token: "challenge-1" }),
      "POST /auth/totp/verify": () => { signedIn = true; return { status: "signed_in", csrf_token: "csrf-1", user: MANAGER.user }; },
      "GET /me/home": () => ({ open_requests: [], open_count: 0, approvals_waiting: [], notice: null, advisory: null, security: null, unread_advisories: 0, verifications: [] }),
      "GET /dashboard": () => ({ year: 2026, month: 12, month_label: "December 2026", resolved: 46, median_first_reply_minutes: 9, average_rating: 4.8, ratings: 40, open_now: 2, weeks: [], month_weeks: [], by_category: [], is_demo: true }),
      "GET /documents": () => [],
      "GET /tickets": () => ({ items: [], next_cursor: null }),
    });
    const send = await screen.findByRole("button", { name: /send me a code/i });
    expect(send).toBeDisabled();                                         // no email yet
    await user.type(screen.getByLabelText("Work email"), "Sarah.Patel@sampleclient.example");
    await user.click(send);
    expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
    expect(sent("POST", "/auth/email-code/request")[0].body).toEqual({ email: "sarah.patel@sampleclient.example" });

    await user.type(screen.getByLabelText("6-digit code"), "12 34x56");   // only digits are kept
    await user.click(screen.getByRole("button", { name: /^sign in/i }));
    const verify = sent("POST", "/auth/email-code/verify")[0].body as { code: string; device: { platform: string; id: string } };
    expect(verify.code).toBe("123456");
    expect(verify.device.platform).toBe("web");
    expect(verify.device.id).toMatch(/^web-/);

    expect(await screen.findByRole("heading", { name: "One more step" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Code from your authenticator app"), "654321");
    await user.click(screen.getByRole("button", { name: /^sign in/i }));
    expect(sent("POST", "/auth/totp/verify")[0].body).toMatchObject({ challenge_token: "challenge-1", code: "654321" });

    expect(await screen.findByRole("heading", { name: /Good (morning|afternoon|evening), Sarah/ })).toBeInTheDocument();
    expect(window.localStorage.getItem("cp_csrf")).toBe("csrf-1");
    expect(screen.getAllByText("Sample data").length).toBeGreaterThan(0);  // sample data is labelled
  });

  it("shows the API's plain sentence when the code is wrong, and never stores a token", async () => {
    const user = setup("/sign-in", {
      "GET /me": () => ({ status: 401, body: { detail: "Please sign in again.", code: "not_signed_in" } }),
      "POST /auth/refresh": () => ({ status: 401, body: {} }),
      "POST /auth/email-code/request": () => ({ detail: "sent" }),
      "POST /auth/email-code/verify": () => ({ status: 400, body: { detail: "That code is not correct or has expired. Please try again or ask for a new code.", code: "bad_code" } }),
    });
    await user.type(await screen.findByLabelText("Work email"), "sarah.patel@sampleclient.example");
    await user.click(screen.getByRole("button", { name: /send me a code/i }));
    await user.type(await screen.findByLabelText("6-digit code"), "000000");
    await user.click(screen.getByRole("button", { name: /^sign in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code is not correct or has expired.");
    expect(screen.getByLabelText("6-digit code")).toHaveValue("");
    expect(Object.keys(window.localStorage).filter((k) => /token|jwt/i.test(k))).toEqual([]);
  });

  it("sends a signed-out visitor to the sign-in page", async () => {
    setup("/requests", { "GET /me": () => ({ status: 401, body: { detail: "Please sign in again.", code: "not_signed_in" } }), "POST /auth/refresh": () => ({ status: 401, body: {} }) });
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});

describe("new request", () => {
  it("sends the request with the chosen topic and the urgent switch, then opens it", async () => {
    const user = setup("/requests/new", {
      "GET /me": () => EMPLOYEE,
      "GET /tickets/devices": () => ({ items: [] }),
      "POST /tickets": () => ({ status: 201, body: TICKET }),
      "GET /tickets/t-1": () => TICKET,
      "GET /tickets/t-1/messages": () => [],
    });
    expect(await screen.findByRole("heading", { name: "Get help now" })).toBeInTheDocument();
    expect(screen.getByText("Please do not include patient or customer personal information.")).toBeInTheDocument();
    // An employee is not offered the manager-only request types.
    expect(screen.queryByRole("radio", { name: /New employee/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /New service or quote/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /send request/i }));
    expect(await screen.findByText("Please describe the problem in a few words.")).toBeInTheDocument();
    expect(sent("POST", "/tickets")).toHaveLength(0);

    await user.click(screen.getByRole("radio", { name: /^Email/ }));
    await user.type(screen.getByLabelText("What is happening?"), "Outlook closes when I open an attachment. It started today.");
    await user.click(screen.getByRole("switch", { name: "My work has stopped" }));
    await user.click(screen.getByRole("button", { name: /send request/i }));

    await waitFor(() => expect(sent("POST", "/tickets")).toHaveLength(1));
    const call = sent("POST", "/tickets")[0];
    expect(call.body).toMatchObject({ category: "email", urgent: true, description: "Outlook closes when I open an attachment. It started today.", attachment_ids: [], callback_phone: null });
    expect((call.body as { client_ref: string }).client_ref).toMatch(/^web-/);
    expect(call.headers["X-CSRF-Token"]).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Outlook closes when I open an attachment" })).toBeInTheDocument();
    expect(screen.getByText("Request #24901")).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
    expect(screen.getAllByText(/We have your request/).length).toBeGreaterThan(0);
  });
});

describe("approval", () => {
  it("lets a manager approve once and tells the API", async () => {
    let status = "waiting";
    const user = setup("/approvals", {
      "GET /me": () => MANAGER,
      "GET /approvals": () => ({ items: status === "waiting" ? [APPROVAL] : [], next_cursor: null }),
      "POST /approvals/a-1/decide": () => { status = "approved"; return { ...APPROVAL, status: "approved", can_decide: false }; },
    });
    const card = (await screen.findByRole("heading", { name: "Jordan Lee, Finance" })).closest("article")!;
    expect(within(card).getByText("New employee")).toBeInTheDocument();
    expect(within(card).getByText("Jan 4, 2027")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(sent("POST", "/approvals/a-1/decide")).toHaveLength(1));
    expect(sent("POST", "/approvals/a-1/decide")[0].body).toEqual({ approve: true, comment: null });
    expect(await screen.findByText("Nothing is waiting for you")).toBeInTheDocument();
  });

  it("asks for a reason before declining and sends it", async () => {
    const user = setup("/approvals", {
      "GET /me": () => MANAGER,
      "GET /approvals": () => ({ items: [APPROVAL], next_cursor: null }),
      "POST /approvals/a-1/decide": () => ({ ...APPROVAL, status: "declined", can_decide: false }),
    });
    await user.click(await screen.findByRole("button", { name: "Decline" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/The decision is final/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), "Not in this year's budget");
    await user.click(within(dialog).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(sent("POST", "/approvals/a-1/decide")).toHaveLength(1));
    expect(sent("POST", "/approvals/a-1/decide")[0].body).toEqual({ approve: false, comment: "Not in this year's budget" });
  });

  it("does not show approval buttons to someone who cannot decide", async () => {
    setup("/approvals", { "GET /me": () => EMPLOYEE, "GET /approvals": () => ({ items: [{ ...APPROVAL, can_decide: false }], next_cursor: null }) });
    expect(await screen.findByRole("heading", { name: "Jordan Lee, Finance" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Decline" })).not.toBeInTheDocument();
  });
});

describe("staff accounts", () => {
  const person = (id: string, name: string, role: string, role_label: string) => ({ id, name, email: `${id}@example.test`, kind: "staff", role, role_label, scope: "org", location_ids: [], status: "active", second_factor: true, org_id: null, last_login_at: null });
  const TEAM = [person("desk", "Desk Person", "technician", "Service Desk"), person("admin2", "Other Admin", "administrator", "Administrator"), person("boss", "Top Boss", "super_administrator", "Super administrator")];
  const staffMe = (who: ReturnType<typeof person>, caps: string[]) => ({ user: who, org: null, support: { phone: null, phone_label: "Call us", hours_label: null }, caps, notification_prefs: {}, unread_notifications: 0, approvals_waiting: 0, company_name: "Intrinsic Technology Group", demo_mode: false });
  const ADMIN_CAPS = ["staff.tickets", "staff.kb", "staff.publish", "staff.orgs.read", "staff.users.manage", "staff.reports", "staff.admin", "staff.audit"];
  const open = (who: ReturnType<typeof person>, caps: string[], extra: Record<string, Handler> = {}) =>
    setup("/staff/users", { "GET /me": () => staffMe(who, caps), "GET /staff/orgs": () => ({ items: [] }), "GET /staff/users": () => TEAM, ...extra });

  it("gives an administrator no way to change an administrator, or to make one", async () => {
    const user = open(person("admin1", "First Admin", "administrator", "Administrator"), ADMIN_CAPS);
    await user.click(await screen.findByRole("tab", { name: "Staff users" }));
    expect(await screen.findByRole("button", { name: "Actions for Desk Person" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for Other Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for Top Boss" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a staff user" }));
    const roles = within(await screen.findByRole("dialog")).getAllByRole("option").map((o) => o.textContent);
    expect(roles).toEqual(["Service Desk", "Account manager"]);
  });

  it("lets a super administrator change the email a staff user signs in with", async () => {
    const boss = TEAM[2];
    const user = open(boss, [...ADMIN_CAPS, "staff.accounts"], { "PATCH /staff/users/admin2": (call) => ({ ...TEAM[1], ...(call.body as object) }) });
    await user.click(await screen.findByRole("tab", { name: "Staff users" }));
    const trigger = await screen.findByRole("button", { name: "Actions for Other Admin" });
    trigger.focus();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("option").map((o) => o.textContent)).toEqual(["Service Desk", "Account manager", "Administrator", "Super administrator"]);
    const email = within(dialog).getByLabelText("Sign-in email");
    await user.clear(email);
    await user.type(email, "Other.Admin@Example.test");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent("PATCH", "/staff/users/admin2")).toHaveLength(1));
    expect(sent("PATCH", "/staff/users/admin2")[0].body).toEqual({ name: "Other Admin", role: "administrator", email: "other.admin@example.test" });
  });

  it("tells a visitor of a demo that an own work email may have been set up, without listing it", async () => {
    setup("/sign-in", { "GET /me": () => ({ status: 401, body: { detail: "Please sign in.", code: "not_signed_in" } }),
      "GET /auth/options": () => ({ demo_mode: true, own_address_accounts: true, demo_accounts: [{ email: "sarah.patel@sampleclient.example", name: "Sarah Patel", kind: "client", role_label: "Manager" }], microsoft: { enabled: false, client_id: null, authority: "" } }) });
    expect(await screen.findByText(/Was your own work email set up for this demo\?/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").filter((li) => li.textContent?.includes("Sarah Patel"))).toHaveLength(1);
    expect(screen.queryByText(/Staff ·/)).not.toBeInTheDocument();
  });
});
