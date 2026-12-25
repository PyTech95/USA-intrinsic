// Every fixed piece of text of the portal lives here, so a second language can be added later.
// Labels marked "brief" are the exact wording asked for in the build brief.
export const COMPANY = "Intrinsic Technology Group";

export const t = {
  // brief
  getHelpNow: "Get help now",
  workStopped: "My work has stopped",
  sendRequest: "Send request",
  itWorksNow: "It works now",
  stillNotWorking: "Still not working",
  howDidWeDo: "How did we do?",
  reportSuspiciousEmail: "Report a suspicious email",
  goodCatch: "Good catch",
  approve: "Approve",
  decline: "Decline",
  saveMySeat: "Save my seat",
  thatSolvedIt: "That solved it",
  talkToAPerson: "Talk to a person",
  noPatientData: "Please do not include patient or customer personal information.",
  sampleData: "Sample data",

  nav: {
    home: "Home", requests: "Requests", approvals: "Approvals", security: "Security", documents: "Documents",
    devices: "Devices and licenses", overview: "Overview", kb: "Knowledge base", news: "News", users: "Users",
    settings: "Settings", newServices: "New services",
  },
  staffNav: {
    queue: "Queue", inbox: "Chat inbox", security: "Security reports", orgs: "Organizations", users: "Users",
    publish: "Publish", approvals: "Approvals", reports: "Reports", audit: "Audit log", settings: "Settings",
  },
  newRequest: "New request",
  signOut: "Sign out",
  allOffices: "All offices",
  loading: "Loading",
  tryAgain: "Try again",
  offline: "You are offline. We will try again when the connection is back.",
  saved: "Saved.",
  cancel: "Cancel",
  save: "Save",
  close: "Close",
  back: "Back",
  download: "Download",
  search: "Search",
  categories: {
    email: "Email", computer: "Computer", network: "Network", access: "Access", printer: "Printer", other: "Other",
  } as Record<string, string>,
  categoryHints: {
    email: "Outlook, mailbox, calendar", computer: "Laptop, desktop, programs", network: "Internet, Wi-Fi, VPN",
    access: "Passwords, folders, permissions", printer: "Printing and scanning", other: "Anything else",
  } as Record<string, string>,
};
