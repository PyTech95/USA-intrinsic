# Demo script: five minutes

A walk through the product with the sample organization "Sample Client LLC". Everything on
screen is sample data and is labelled "Sample data". Say so once at the start.

## Before you start (two minutes, alone)

| # | Do this |
|---|---|
| 1 | The demo server runs with `DEMO_MODE=true`. You know its demo code (`DEMO_FIXED_CODE`, or the code the API printed when it started). The same code works for both sign-in steps of every sample account. |
| 2 | Fresh sample data: `make seed-demo` on a demo server with a database, or restart the API when it keeps the sample data in memory. |
| 3 | **Phone:** the demo app, signed out. Notifications allowed. (Without a phone: the browser preview of the app, `make app-preview`, at `http://127.0.0.1:8090`. It shows everything except push notifications.) |
| 4 | **Laptop, window 1:** the staff console, `/staff`, signed in as `dana.w@staff.sampleclient.example` (account manager). Open **Queue**. |
| 5 | **Laptop, window 2** (a private window): the portal sign-in page, not signed in yet. |
| 6 | A picture of anything on the phone to attach, for example a photo of a printer. |

The two people in this demo: **R. Gomez**, an employee of the client, and **Sarah Patel**,
their manager. Dana W. is the staff member.

## The demo

| Time | Where | Do | Say |
|---|---|---|---|
| 0:00 | Phone | Open the app. Tap **Sign in with an email code**, choose `r.gomez@sampleclient.example`, **Send me a code**, type the demo code twice. | "No password. A code by email, then the authenticator app. After today, Face ID." |
| 0:25 | Phone, Home | Point at **Get help now**, the quick actions, **My requests**. | "This is all an employee needs: ask for help, and see what is happening." |
| 0:40 | Phone | **Get help now**. Choose **Printer**. Type "The printer on floor 2 prints blank pages." Add the photo. **Send request**. | "One sentence and a photo. It also works without a connection: the app sends it later." |
| 1:05 | Laptop 1, Queue | The request appears by itself. Open it. **Assign to me**. Status **In progress**, line for the client "Checking the printer now", **Update**. | "The service desk sees it the same second, with the photo." |
| 1:25 | Phone | The notification arrives ("Update on your request #…"). The tracking screen shows Received, Assigned, In progress and "Dana W. is working on your request". | "This is the part people miss with email: they can see it moving. Nobody has to call and ask." |
| 1:45 | Laptop 1, then phone | In **Chat**, write "Hi, I restarted the print queue. Please print a test page." On the phone, answer "It prints. Thank you!" | "A chat with the person who is working on it. Each side sees when the other has read it." |
| 2:05 | Laptop 1, then phone | Status **Resolved**, **Update**. On the phone: **It works now**, then five stars under **How did we do?**, **Send rating**. | "We do not close a request ourselves. The person says it works. Then one tap to rate." |
| 2:25 | Phone, Security | Open **Security**. Show the advisory "Fake Microsoft 365 sign-in emails". Then **Report a suspicious email**: sender "billing@example.test", **Did you click a link?** yes, **Send report**. | "Phishing is reported in a few taps and lands in a separate security queue. If someone entered a password, it is marked urgent." |
| 2:55 | Phone | More, **Sign out**. Sign in as `sarah.patel@sampleclient.example`. | "Now the manager of the same company." |
| 3:10 | Phone, Home | **Waiting for your approval**: open "Jordan Lee, Finance". Show laptop, Microsoft 365 license, access to the Finance folder. **Approve**. | "A new employee starts on Monday. The manager says yes once; the service desk starts. The decision is recorded and cannot be changed." |
| 3:30 | Phone, More | **Overview**. Show requests resolved, median first reply, average rating, open right now. Tap **Monthly service report (PDF)**. | "Every number is counted from this company's own requests. The same numbers go into a PDF report every month." |
| 3:55 | Laptop 2 | Sign in to the portal as Sarah Patel. Show Home, **Requests** with the printer request, **Overview**. | "The same account in a browser, for people who sit at a computer. There is also a small Windows app." |
| 4:20 | Laptop 1 | **Publish**, **Notices**, new notice: title "Internet maintenance on Sunday", kind Planned maintenance, text "Sunday 7 AM to 8 AM. You do not need to do anything." Audience: **Chosen organizations or offices**, Sample Client LLC. **Publish now**. | "The service desk tells clients about maintenance before it happens." |
| 4:40 | Phone | The notification arrives. Open **News**: the notice is there. | "It reaches the right people on their phone, not an inbox they do not read." |
| 4:50 | | Stop. | "That is the product: help, security and reports in one place, on the phone, in the browser and on the desktop." |

## If someone asks

| Question | Answer |
|---|---|
| "Is this real data?" | No. It is a sample organization. No real client's data is in this system. |
| "Can one client see another client's data?" | No. Every call is answered from the organization of the signed-in account, and there is a test for it on every endpoint. |
| "Does it connect to our service desk tool?" | Not yet. The staff console is the service desk today. A connector is planned once the tool and its interface are known (decision 2). |
| "What about the security score, backups, invoices?" | Those screens exist and are switched off. They appear when the monitoring and billing systems are connected. In the sample organization they show sample values, labelled as such. |
| "Is it in the App Store?" | Not yet. That happens after your approval, under your own developer accounts. |
| "What does it cost to run?" | Do not answer from memory. Refer to the proposal of 23 December 2026. |

## What not to say

- No promise about response times, security results or certifications. The app shows the numbers; it does not guarantee them.
- No hours of service ("24/7") until Intrinsic Technology Group confirms them.
- Do not name other providers or their products.

## After the demo

`make seed-demo` (or restart the in-memory API) brings the sample data back to its start, so
the next demo begins with the same picture: 46 requests resolved this month, a median first
reply of 9 minutes, an average rating of 4.8 and 2 open requests.
