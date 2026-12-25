# Staff guide

For the people of Intrinsic Technology Group who answer clients: the service desk, account
managers and administrators. It explains the staff console, which is the place where you
work on what clients send from the app, the portal and the desktop app.

Names of screens and buttons are written exactly as you see them.

## 1. Sign in

1. Open the portal address and add `/staff` at the end.
2. Type your work email address and press **Send me a code**. A 6-digit code arrives by email. It works for 10 minutes.
3. Type the code from your authenticator app. The first time, the console shows a QR code: scan it with Microsoft Authenticator, Google Authenticator or a similar app.

There is no password. Staff always need the authenticator step. Never share your account:
every action is recorded under your name.

If you lost your phone, ask an administrator for **Reset multi-factor sign-in**. An
administrator asks the super administrator.

## 2. Who can do what

| | Service desk | Account manager | Administrator | Super administrator |
|---|---|---|---|---|
| Work on requests, chat, internal notes | Yes | Yes | Yes | Yes |
| Write knowledge base articles | Yes | Yes | Yes | Yes |
| See organizations and their users | Yes | Yes | Yes | Yes |
| Add, change and remove client users | No | Yes | Yes | Yes |
| Publish notices, advisories, events, documents, the service catalog | No | Yes | Yes | Yes |
| Reports | No | Yes | Yes | Yes |
| Create organizations, feature switches, settings | No | No | Yes | Yes |
| Accounts of the service desk and the account managers | No | No | Yes | Yes |
| Audit log | No | No | Yes | Yes |
| Accounts of administrators and super administrators | No | No | No | Yes |
| Change the email a person signs in with (staff or client) | No | No | No | Yes |

The super administrator is the person at the top, for example the owner of the company. Keep
at least two, so one can help the other after a lost phone. The last super administrator
cannot be disabled or removed.

When a sign-in email is changed, the person is signed out everywhere and signs in again with
the new address. The authenticator app stays as it is. The old address gets an email that
says so.

## 3. The queue

**Queue** shows all requests, urgent ones first. It updates by itself.

- Quick filters at the top: **Open**, **Urgent**, **Unassigned**, **Mine**, **Waiting for approval**. Each shows its count.
- Search by number or subject, and filter by status, organization, assignee and category.
- A red number next to a subject means the client wrote messages you have not read.
- **New request for a client** creates a request for someone who phoned or emailed. Choose the organization and the person; they see it in their app like any other request.

A request that needs a manager's approval (a purchase, a new employee) is not in the open
queue until the client's manager approves it. You can see these under **Waiting for approval**.
Only the client's own managers and executives can decide. If they decline, the request is
cancelled.

## 4. Working on a request

Open a request. You see who asked (with their office, email and phone), **Work on this
request**, **What the client wrote** with their pictures, video or voice note, the **Chat**,
**Internal notes**, and the two timelines.

| What | How |
|---|---|
| Take it | **Assign to me**, or choose a colleague under **Assigned to**. The client sees your first name and the first letter of your last name: "Michael R. is working on your request". |
| Mark it urgent | The **Urgent** switch. Urgent requests are at the top of the queue. Clients mark a request urgent themselves with "My work has stopped". |
| Say what is happening | **Status**, and under **Line for the client** one plain sentence, for example "Replacing the toner". Press **Update**. The client's tracking screen changes at once and they get a notification. |
| Ask the client something | Write in the chat. Set the status to **Waiting for the client** so that the request shows "Waiting for you" on their side. |
| Keep a note for colleagues | **Internal notes**, **Save note**. Only staff can read these. They are never sent to the client. |
| Finish | Status **Resolved**. The client gets two buttons: "It works now" closes the request and asks "How did we do?" (one to five stars); "Still not working" brings it back to the queue. Without an answer it closes by itself after 5 days. |
| Two requests about the same thing | **Combine duplicate**, then choose the request to keep. The client is told. |
| Check what the client sees | **What the client sees** shows their view of the timeline. **History** shows everything, including staff-only entries. |

The steps a client sees are: Received, Assigned, In progress, Resolved. Keep the line for the
client short and free of technical words.

### Checking a caller's identity

If the organization has **Caller identity check** switched on and someone phones asking for
something sensitive (a password reset, access to a folder), press **Check identity** on any
of that person's requests. Their app asks "Is this really you?".

- They confirm: you see it within seconds. Continue.
- **They answered: this is not me**: stop. Do not make the change. Tell your administrator.
- No answer within 5 minutes: the check expires. **Ask again**, or call back on the number on file.

## 5. Chat inbox

**Chat inbox** lists conversations with client messages you have not read: your own requests
and unassigned ones. Open one to answer. The client sees "Michael R. is typing…" while you
write, and "Seen" under their message when you have read it. You see the same from them.

Files in the chat follow the same rules as in requests: photos, videos up to 60 seconds, voice
notes up to 5 minutes, PDFs.

## 6. Security reports

**Security reports** lists the suspicious emails clients reported with "Report a suspicious
email". A report where the person says they **Entered a password** is marked urgent; one
where they **Clicked a link** is marked too.

1. Open the report and look at the screenshot and the sender.
2. If a password was entered: act first (reset it, sign the account out), then answer.
3. **Use the reply template** puts the standard opening into the chat. Finish it with what you found and what the person should do.
4. Set the status to **Resolved**.

If several people report the same email, consider an advisory (section 8).

## 7. Organizations and users

**Organizations.** Each client is one organization. Its users only ever see their own
organization's data. On an organization's page:

| Setting | Meaning |
|---|---|
| **Offices** | The client's locations. Requests, notices and reports can be per office. |
| **Account manager** | Gets requests for new services and event registrations. |
| **Who approves requests?** | The managers or executives who get approval requests. Empty: all managers and executives of the organization. |
| **Require multi-factor sign-in** | On: every user of this organization uses an authenticator app after the email code. Leave it on. |
| **Allowed email domains** | Only addresses of these domains can be invited. Empty: any address. |
| **Microsoft tenant IDs** | For "Sign in with Microsoft", once that is set up. |
| Feature switches | What this organization sees. The ones marked "Next release" show nothing until their data source is connected. |
| **Devices**, **Licenses**, **Roadmap and budget** | Records you type in for this client. They appear in the client's app only when the matching switch is on, with the label "On file". |
| **Disable this organization** | Everyone of the organization is signed out and cannot sign in. Administrators only. |

**Users.** Lists the client users of every organization and the staff.

- Add a client user with their name, work email, role (Employee, Manager, Executive) and offices. They get an invitation email and sign in with a code; there is no password to send them.
- A manager for "Only some offices" sees only the requests and numbers of those offices.
- The three dots next to a user: **Edit**, **Sign out everywhere**, **Reset multi-factor sign-in** (when they lost their phone), **Disable**, **Remove**.
- **Asked to be deleted** marks a user who asked in the app for their account to be deleted. **Delete the account (their request)** carries it out: their name becomes "Former user" on past requests and they are told by email.

Client managers can add and remove the users of their own organization themselves, in the
portal under **Users**.

## 8. Publish

What you publish appears in the app and the portal of the audience you choose: all clients,
chosen organizations, or chosen offices.

| Tab | Use it for | Clients are told by |
|---|---|---|
| **Notices** | Planned maintenance and other news | Push and the in-app list |
| **Advisories** | Security advisories. Choose how serious it is. | Push and the in-app list. **Urgent** also goes by email to everyone in the audience. |
| **Events** | Webinars and events. Clients press "Save my seat"; the account manager gets the list. | Push and the in-app list |
| **Knowledge base** | Short step-by-step guides. Clients search them before they ask. | Not announced |
| **Service catalog** | Services managers and executives can ask a quote for | Not announced |
| **Lessons** | Short security lessons (next release, behind a switch) | Not announced |
| **Documents** | Reports, agreements and policies for one organization. Choose who may see each one. Every download is recorded. | Push, email and the in-app list, to the people who may see it |

For notices, advisories and events choose **Keep as a draft**, **Publish now** or
**Schedule**. Publishing tells the audience once; later edits do not notify again. To take
something back, open it and choose **Keep as a draft**.

Before you publish, read it once more as a client would: Is it clear what happens, when, and
what they must do? If they must do nothing, say so.

## 9. Reports, audit log, settings

- **Reports**: requests, first reply time and ratings by organization and month. Every number is counted from the requests. **Export CSV** saves the table.
- Each client's managers get a monthly PDF in their Documents during the first days of the month, and can download it any time under Overview.
- **Audit log** (administrators): who did what, and when. Nothing can change or delete an entry.
- **Settings** (administrators): the support phone number and the label of the call button, the hours text, after how many days a resolved request closes, the reply template for suspicious-email reports, an extra line in invitation emails, and the list of weekly security tips.

## 10. Rules

1. **No patient or customer personal information.** The request form tells clients not to include it. If a client sends it anyway, do not copy it into notes or other requests, and tell your administrator.
2. **Never ask for a password or a sign-in code**, in the chat or on the phone. No email from this system asks for one either. If a client reports such a message, treat it as a phishing report.
3. **Internal notes stay internal**, but write them as if the client could read them one day.
4. **Plain words.** "Request", not "ticket". "Multi-factor sign-in", not an abbreviation. Say what happens next and when.
5. **The company's name is always written in full:** Intrinsic Technology Group.
6. **Promise only what you can keep.** No guarantees about security or about times you do not control.
7. **Sample data is for demos.** The organization "Sample Client LLC" is not a client. Never copy a real client's data into it, and never show a real client's screen in a demo.
8. **One account per person.** No shared sign-ins, also not "just for the weekend".

## 11. What the client is told when you do something

| You | The client |
|---|---|
| Assign the request | "Michael R. is working on your request" in the timeline, a notification |
| Change the status or the line for the client | The tracking screen updates, a notification |
| Write in the chat | The message, a notification (the lock screen shows only "New message about your request #24817", never the text) |
| Write an internal note | Nothing |
| Set **Resolved** | A notification and an email, and the buttons "It works now" and "Still not working" |
| Combine two requests | A line in the timeline of the request that was closed |
| Check identity | A full-screen question in their app |
| Publish a notice, advisory or event | A notification to the audience you chose |

People choose their own notifications under More, Notifications. Urgent security advisories
cannot be switched off.
