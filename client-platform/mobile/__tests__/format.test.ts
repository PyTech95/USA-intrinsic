import { ago, fileSize, firstName, initials, minutes, money, plural, setTimeZone, smart } from "@/format";
import { appPath } from "@/push";
import { COMPANY, t } from "@/strings";

describe("formatting", () => {
  beforeAll(() => setTimeZone("America/New_York"));
  it("writes sizes, durations and money the plain way", () => {
    expect(fileSize(900)).toBe("900 B");
    expect(fileSize(26_000)).toMatch(/KB$/);
    expect(fileSize(3_500_000)).toMatch(/MB$/);
    expect(minutes(9)).toBe("9 min");
    expect(minutes(null)).toBe("–");
    expect(money(1200)).toBe("$1,200");
    expect(plural(1, "request")).toBe("1 request");
    expect(plural(3, "request")).toBe("3 requests");
  });
  it("shortens names", () => {
    expect(firstName("Sarah Patel")).toBe("Sarah");
    expect(initials("Michael R.")).toBe("MR");
    expect(initials("")).toBe("?");
  });
  it("says how long ago and which day", () => {
    const now = Date.now();
    expect(ago(new Date(now - 30_000).toISOString())).toBe("just now");
    expect(ago(new Date(now - 5 * 60_000).toISOString())).toBe("5 min ago");
    expect(smart(new Date(now - 26 * 3600_000).toISOString())).toMatch(/Yesterday|[A-Z][a-z]{2} \d/);
    expect(smart(null)).toBe("");
  });
});

describe("where a notification leads", () => {
  it("opens the matching screen of the app", () => {
    expect(appPath("/requests/abc-123")).toBe("/requests/abc-123");
    expect(appPath("/requests/abc-123/chat")).toBe("/requests/abc-123/chat");
    expect(appPath("/approvals")).toBe("/approvals");
    expect(appPath("/news/notices/n1")).toBe("/news/notices/n1");
    expect(appPath("/security/advisories/a1")).toBe("/security/advisories/a1");
    expect(appPath("/settings/devices")).toBe("/settings/devices");
  });
  it("never opens staff pages or outside addresses", () => {
    expect(appPath("/staff/requests/abc")).toBeNull();
    expect(appPath("https://example.com/phish")).toBeNull();
    expect(appPath(undefined)).toBeNull();
    expect(appPath("/something/unknown")).toBe("/");
    expect(appPath("/security/verify/v1")).toBe("/");       // the identity question opens by itself
  });
});

describe("texts from the build brief", () => {
  it("uses the exact labels", () => {
    expect([t.getHelpNow, t.workStopped, t.sendRequest, t.itWorksNow, t.stillNotWorking, t.howDidWeDo, t.reportSuspiciousEmail, t.goodCatch, t.approve, t.decline, t.saveMySeat, t.thatSolvedIt, t.talkToAPerson]).toEqual([
      "Get help now", "My work has stopped", "Send request", "It works now", "Still not working", "How did we do?", "Report a suspicious email", "Good catch", "Approve", "Decline", "Save my seat", "That solved it", "Talk to a person"]);
    expect(t.welcome).toMatchObject({ title: "Client app", tagline: "Support, security and reports for your business", microsoft: "Sign in with Microsoft 365", email: "Sign in with an email code",
      nextTime: "Next time, just look at your phone", protectedBy: "Protected by multi-factor sign-in" });
    expect(Object.values(t.tabs)).toEqual(["Home", "Requests", "Security", "News", "More"]);
    expect(t.offline).toBe("You are offline. Showing saved information.");
    expect(t.willSend).toBe("Will send when you are back online");
    expect(t.noPatientData).toBe("Please do not include patient or customer personal information.");
  });
  it("always writes the full company name", () => {
    expect(COMPANY).toBe("Intrinsic Technology Group");
  });
});
