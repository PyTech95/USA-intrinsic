// What people see: the four states of a list, a request card, an approval, the welcome screen and Home.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { ApprovalCard, RequestCard, Timeline } from "@/components/blocks";
import { Load, Row, Tap, Toggle, TopBar } from "@/components/ui";
import { setSampleOrg } from "@/sample";
import { ApiError, type Approval, type Ticket } from "@/api";
import Welcome from "../app/(auth)/index";
import HomeTab from "../app/(app)/(tabs)/index";

/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@/microsoft", () => ({ microsoftSignIn: jest.fn() }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(), maybeCompleteAuthSession: jest.fn() }));
const mockSession = {
  status: "ready", offline: false, biometric: "off", biometricLabel: "", completeSignIn: jest.fn(), setBiometric: jest.fn(), unlock: jest.fn(), reloadMe: jest.fn(), signOut: jest.fn(),
  can: (cap: string) => ["ticket.create", "ticket.own", "content.view", "security.report"].includes(cap), feature: (name: string) => ["book_visit", "call_me_back"].includes(name),
  me: { user: { id: "u1", name: "Maria Lopez", email: "maria@example.test", role: "employee", role_label: "Employee", location_ids: ["l1"] }, org: { id: "o1", name: "Acme Dental", time_zone: "America/New_York", locations: [{ id: "l1", name: "Boston" }], features: {} },
    support: { phone: "212-555-0100", phone_label: "Call us" }, caps: [], notification_prefs: {}, unread_notifications: 2, approvals_waiting: 0, company_name: "Intrinsic Technology Group" },
};
jest.mock("@/session", () => ({ useSession: () => mockSession }));
const mockAnswers: Record<string, unknown> = {};
jest.mock("@/api", () => {
  const actual = jest.requireActual("@/api");
  return { ...actual, get: jest.fn(async (path: string) => { if (path in mockAnswers) return mockAnswers[path]; throw new actual.ApiError(404, "not_found", "Not found."); }), open: jest.fn(async () => ({ demo_mode: false, demo_accounts: [], microsoft: { enabled: false, client_id: null, authority: "" } })), post: jest.fn() };
});

const ticket = (extra: Partial<Ticket> = {}): Ticket => ({ id: "t1", number: 24817, org_id: "o1", subject: "Cannot open shared drive", description: "Cannot open shared drive.", category: "access", category_label: "Access", status: "in_progress", status_label: "In progress",
  urgent: true, unread: 2, requester: { id: "u1", name: "Maria Lopez" }, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...extra }) as Ticket;
// One fresh store of answers per test; nothing is kept or re-tried after the test ends.
let client: QueryClient;
beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); });
afterEach(() => { client.clear(); });
const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));

describe("the four states of every list", () => {
  const base = { refetch: jest.fn(), error: null };
  const list = (q: object) => <Load q={{ ...base, data: undefined, isPending: false, ...q } as never} empty={<Text>Nothing here yet</Text>}>{(items: string[]) => <Text>{items.join(", ")}</Text>}</Load>;
  it("shows a skeleton while loading", async () => {
    await render(list({ isPending: true }));
    expect(screen.queryByText("Try again")).toBeNull();
    expect(screen.queryByText("Nothing here yet")).toBeNull();
  });
  it("shows one friendly sentence when there is nothing", async () => {
    await render(list({ data: [] }));
    expect(screen.getByText("Nothing here yet")).toBeOnTheScreen();
  });
  it("says what happened and offers Try again", async () => {
    const refetch = jest.fn();
    await render(list({ error: new ApiError(500, "error", "Something went wrong on our side. Please try again."), refetch }));
    expect(screen.getByText("Something went wrong on our side. Please try again.")).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });
  it("does not offer Try again when the answer is 'no access' or 'not found'", async () => {
    const view = await render(list({ error: new ApiError(403, "forbidden", "You do not have access to this.") }));
    expect(screen.getByText("Not available for your account")).toBeOnTheScreen();
    expect(screen.getByText("You do not have access to this.")).toBeOnTheScreen();
    expect(screen.queryByText("Try again")).toBeNull();
    await view.rerender(list({ error: new ApiError(404, "not_found", "That request was not found.") }));
    expect(screen.getByText("We could not find that")).toBeOnTheScreen();
    expect(screen.queryByText("Try again")).toBeNull();
  });
  it("shows saved information with the offline line", async () => {
    await render(list({ data: ["Saved request"], showingSaved: true }));
    expect(screen.getByText("You are offline. Showing saved information.")).toBeOnTheScreen();
    expect(screen.getByText("Saved request")).toBeOnTheScreen();
  });
});

describe("requests and approvals", () => {
  it("shows number, status, urgency and new messages on a request card", async () => {
    const open = jest.fn();
    await render(<RequestCard ticket={ticket()} onPress={open} />);
    expect(screen.getByText("Cannot open shared drive")).toBeOnTheScreen();
    expect(screen.getByText("Urgent")).toBeOnTheScreen();
    expect(screen.getByText("In progress")).toBeOnTheScreen();
    expect(screen.getByText(/#24817 · Access/)).toBeOnTheScreen();
    // The card has no name of its own: a screen reader reads what it shows, and the red count gets its words.
    const card = screen.getByTestId("request-24817");
    expect(card.props.accessibilityLabel).toBeUndefined();
    expect(card.props.accessibilityHint).toBe("Opens the request");
    expect(screen.getByLabelText("2 new messages")).toBeOnTheScreen();
    await userEvent.setup().press(card);
    expect(open).toHaveBeenCalled();
  });
  it("lets a manager approve or decline, and hides the buttons from everyone else", async () => {
    const approval = { id: "a1", type: "software", type_label: "Software request", title: "PDF editor", summary: "1 license", status: "waiting", can_decide: true, requested_by: { id: "u2", name: "M. Chen" }, created_at: new Date().toISOString() } as Approval;
    const yes = jest.fn(), no = jest.fn();
    const view = await render(<ApprovalCard approval={approval} onApprove={yes} onDecline={no} />);
    const user = userEvent.setup();
    await user.press(screen.getByText("Approve"));
    await user.press(screen.getByText("Decline"));
    expect(yes).toHaveBeenCalledTimes(1);
    expect(no).toHaveBeenCalledTimes(1);
    await view.rerender(<ApprovalCard approval={{ ...approval, can_decide: false }} onApprove={yes} onDecline={no} />);
    expect(screen.queryByText("Approve")).toBeNull();
  });
  it("reads the timeline in client words", async () => {
    await render(<Timeline steps={[{ key: "received", label: "Received", state: "done", at: new Date().toISOString() }, { key: "assigned", label: "Assigned", state: "current", detail: "Michael R., Service Desk" }, { key: "resolved", label: "Resolved", state: "todo" }]} />);
    expect(screen.getByLabelText(/^Received\. Done/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Assigned\. Current step\..*Michael R\./)).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Resolved\. Not yet/)).toBeOnTheScreen();
  });
});

describe("welcome", () => {
  it("shows the texts of the brief and hides Microsoft sign-in until it is switched on", async () => {
    await render(<Welcome />, { wrapper: wrap });
    await settled();
    for (const text of ["Client app", "Support, security and reports for your business", "Next time, just look at your phone", "Protected by multi-factor sign-in", "Not a client yet?"]) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Sign in with an email code" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Intrinsic Technology Group")).toBeOnTheScreen();
    expect(screen.queryByText("Sign in with Microsoft 365")).toBeNull();
  });
});

describe("home", () => {
  it("greets by first name with organization and office, and offers help in one tap", async () => {
    mockAnswers["/me/home"] = { open_count: 1, open_requests: [ticket()], approvals_waiting: [], unread_advisories: 0, notice: { id: "n1", kind: "maintenance", title: "Planned maintenance", body: "Saturday 9 PM to 11 PM." }, advisory: null };
    await render(<HomeTab />, { wrapper: wrap });
    expect(screen.getByText(/, Maria$/)).toBeOnTheScreen();
    expect(screen.getByText("Acme Dental · Boston")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Get help now" })).toBeOnTheScreen();
    for (const label of ["Chat", "Call", "Report phishing", "Book a visit"]) expect(screen.getByRole("button", { name: label })).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText("You have 1 open request.")).toBeOnTheScreen());
    expect(screen.getByText("Planned maintenance")).toBeOnTheScreen();
    expect(screen.getByText("Cannot open shared drive")).toBeOnTheScreen();
  });
  it("hides what is not connected: no call button without a phone number, no visit button when switched off", async () => {
    const before = { phone: mockSession.me.support.phone, feature: mockSession.feature };
    mockSession.me.support.phone = "";
    mockSession.feature = () => false;
    await render(<HomeTab />, { wrapper: wrap });
    await settled();
    expect(screen.queryByRole("button", { name: "Call" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Book a visit" })).toBeNull();
    mockSession.me.support.phone = before.phone; mockSession.feature = before.feature;
  });
});

describe("what a screen reader is told", () => {
  it("a switch says its label and its explanation, and whether it is on", async () => {
    const change = jest.fn();
    const { rerender } = await render(<Toggle value={false} onChange={change} label="My work has stopped" hint="We treat the request as urgent." />);
    const off = screen.getByRole("switch", { name: "My work has stopped. We treat the request as urgent." });
    expect(off).not.toBeChecked();
    await userEvent.setup().press(off);
    expect(change).toHaveBeenCalledWith(true);
    await rerender(<Toggle value onChange={change} label="My work has stopped" hint="We treat the request as urgent." />);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getAllByRole("switch")).toHaveLength(1);                 // the picture of the switch is not a second control
  });
  it("a choice says whether it is chosen, and a row says everything it shows", async () => {
    await render(<><Tap role="radio" selected onPress={() => {}}><Text>Email</Text></Tap><Tap role="radio" selected={false} onPress={() => {}}><Text>Printer</Text></Tap>
      <Row title="Website" subtitle="intrinsicamerica.com" more="Opens in the browser" onPress={() => {}} /></>);
    expect(screen.getByRole("radio", { name: "Email" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Printer" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Website. intrinsicamerica.com. Opens in the browser" })).toBeOnTheScreen();
  });
});

describe("sample data is always labelled", () => {
  afterEach(async () => { await act(async () => { setSampleOrg(false); }); });
  it("shows the label on Home and on every inner screen of the sample organization, and never for a real one", async () => {
    await render(<><HomeTab /><TopBar title="Request #24817" /></>, { wrapper: wrap });
    await settled();
    expect(screen.queryByText("Sample data")).toBeNull();              // a real organization
    await act(async () => { setSampleOrg(true); });
    expect(screen.getAllByText("Sample data")).toHaveLength(2);        // the Home header and the inner screen's bar
    expect(screen.getByTestId("sample-strip").props.children).toBe("Sample data"); // on a line of its own, so a long title keeps its room
    await act(async () => { setSampleOrg(false); });                   // after signing out, or signing in to a real organization
    expect(screen.queryByText("Sample data")).toBeNull();
  });
});
