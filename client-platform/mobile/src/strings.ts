// Every fixed piece of text of the app lives here, so a second language can be added later.
// Labels marked "brief" are the exact wording asked for in the build brief.
export const COMPANY = "Intrinsic Technology Group";

export const t = {
  // brief
  getHelpNow: "Get help now", workStopped: "My work has stopped", sendRequest: "Send request", itWorksNow: "It works now",
  stillNotWorking: "Still not working", howDidWeDo: "How did we do?", reportSuspiciousEmail: "Report a suspicious email",
  goodCatch: "Good catch", approve: "Approve", decline: "Decline", saveMySeat: "Save my seat", thatSolvedIt: "That solved it",
  talkToAPerson: "Talk to a person", noPatientData: "Please do not include patient or customer personal information.",
  sampleData: "Sample data",
  welcome: { title: "Client app", tagline: "Support, security and reports for your business", microsoft: "Sign in with Microsoft 365",
    email: "Sign in with an email code", nextTime: "Next time, just look at your phone", protectedBy: "Protected by multi-factor sign-in", notClient: "Not a client yet?" },
  tabs: { home: "Home", requests: "Requests", security: "Security", news: "News", more: "More" },
  offline: "You are offline. Showing saved information.",
  willSend: "Will send when you are back online",
  tryAgain: "Try again", cancel: "Cancel", save: "Save", close: "Close", back: "Back", signOut: "Sign out", loading: "Loading",
  categories: { email: "Email", computer: "Computer", network: "Network", access: "Access", printer: "Printer", other: "Other" } as Record<string, string>,
  categoryHints: { email: "Outlook, mailbox", computer: "Laptop, programs", network: "Internet, Wi-Fi, VPN", access: "Passwords, folders", printer: "Print and scan", other: "Anything else" } as Record<string, string>,
};
