# Store listing

Everything needed to put the phone app into the App Store and Google Play: what the stores
ask for, the draft texts, the screenshots to take, the privacy answers and the notes for the
reviewers.

**Status on 25 December 2026:** nothing has been submitted. All texts below are drafts for
the approval of Intrinsic Technology Group. Nothing goes to a store without their written yes.

**Where the rules come from.** Each requirement below was read on the store's own page on
25 December 2026 (the copies read were retrieved between 18 and 25 December 2026). The links
are in section 11. The stores change these pages; read them again on the day of submission.

## 1. Decide first

| # | Decision | Notes |
|---|---|---|
| 1 | **Whose developer accounts.** | The production app belongs under Intrinsic Technology Group's own Apple and Google accounts (decision 7 in `DECISIONS.md`). The demo build goes out through PyTech Digital's accounts to testers only. |
| 2 | **The app's identifier.** Default `com.intrinsicamerica.clientapp`. | Apple does not let you change the bundle ID after a build is uploaded. Confirm it before the first production build. |
| 3 | **Apple: public or unlisted.** | An unlisted app is on the App Store but is found only through its direct link; it does not appear in search, categories or charts. It suits an app that only invited clients can use. It is asked for in the Review Notes and with Apple's request form, after the app is submitted for review. Anyone who has the link can install it, which is fine here because nobody can sign in without an invitation. |
| 4 | **Google Play: public.** | We found no setting like Apple's unlisted distribution in Google Play's help pages. Plan for a normal public listing; people without an account can install the app but cannot sign in. |
| 5 | **The name under the icon.** | The store name "Intrinsic Technology Group" fits (26 of 30 characters). On the home screen the phone cuts long names; a shorter form is not allowed by the brief (decision 1). |
| 6 | **Privacy Policy.** | Both stores need a public privacy policy that covers this app. The website's policy must get a section about the app before submission (decision 11). |

## 2. What the stores require, and where the app stands

| Requirement | Store | Status |
|---|---|---|
| A demo account and a working server for the reviewers, because the app needs sign-in | Apple, guideline 2.1(a). Google asks for the same under "App access", with a field for one-time codes and multi-factor sign-in. | Ready: the review account (section 7). Needs the production or review server online. |
| More than a repackaged website | Apple, guideline 4.2 | Met: native screens, camera, voice notes, push notifications, Face ID, requests written offline. |
| Sign-in services | Apple, guideline 4.8, asks for an extra sign-in option only when a third-party or social login is the main one. Apps with their own sign-in, or that need an existing enterprise account, are excepted. | Met: own sign-in by email code. Microsoft 365 sign-in, when switched on, is a work account. |
| Account deletion inside the app, when the app supports account creation | Apple, guideline 5.1.1(v) | Accounts are created by invitation, not in the app. Deletion is offered anyway: More, Profile, "Ask to delete my account". |
| An in-app way and a web link to ask for account deletion, and the "Data deletion" questions | Google Play, for apps where users can create an account | Ready: the same in-app path, and the public page `https://<portal host>/account-deletion`. |
| A privacy policy link in the store listing and inside the app | Apple 5.1.1(i), Google Play | In the app: More, Privacy (opens the website's policy). The policy text for the app is still to be written (decision 6 above). |
| Privacy answers | Apple "App Privacy", Google "Data safety" (every app on a closed, open or production track) | Draft answers in section 6. |
| Target API level | Google Play: new apps and updates must target Android 16 (API level 36) | Met: the app targets API level 36. |
| Testing before production | Google Play: personal developer accounts created after 13 November 2023 need a closed test with at least 12 testers for 14 days | Depends on the account type (decision 1). Check in the Play Console of the account that will publish. |
| Ads declaration, content rating, target audience | Google Play | No ads. Fill in the questionnaires (section 9). |
| Age rating | Apple | Fill in the questionnaire (section 9). |

## 3. Texts

| Field | Limit | Draft |
|---|---|---|
| App name (both stores) | 30 | `Intrinsic Technology Group` (26) |
| Subtitle (Apple) | 30 | `Support, security and reports` (29) |
| Short description (Google) | 80 | `Ask your IT team for help, follow your request and get security alerts.` (71) |
| Promotional text (Apple) | 170 | `Ask for help with a photo, see who is working on it, and get security alerts for your business.` (95) |
| Keywords (Apple) | 100 | `IT support,help desk,service desk,managed IT,security,phishing,requests,approvals,reports` (89) |
| Category | | Business. Second category on Apple: Productivity. |
| Support URL | | `https://intrinsicamerica.com/contact` |
| Marketing URL | | The app page on the website, once it is approved and live (Phase 7) |
| Privacy Policy URL | | `https://intrinsicamerica.com/privacy-policy`, after the section about the app is added |
| Copyright | | `2026 Intrinsic Technology Group` (the year of the first release) |

**Full description** (limit 4,000 on Google Play; this draft has 1,547 characters):

```
The Intrinsic Technology Group client app is for the businesses and people that Intrinsic Technology Group supports. You need an account from your organization to sign in.

ASK FOR HELP
• Press "Get help now", say what is wrong, add a photo, a short video or a voice note, and send.
• Switch on "My work has stopped" when you cannot work.
• No connection? Write the request anyway. The app sends it when you are back online.

SEE WHAT IS HAPPENING
• Follow each request step by step: Received, Assigned, In progress, Resolved.
• See who is working on it, and chat with them.
• Confirm when it works, and rate the help you got.

SECURITY
• Report a suspicious email in a few taps.
• Read security advisories written for your organization.
• Sign in with a one-time code and multi-factor sign-in. Open the app with Face ID or your fingerprint.

NEWS AND GUIDES
• Planned maintenance, events and webinars.
• Short step-by-step guides for common questions.

FOR MANAGERS AND EXECUTIVES
• Approve or decline requests.
• Ask for accounts and devices for a new employee, or tell us when someone leaves.
• See the month in numbers and download the monthly service report.
• Find your reports, policies and agreements.
• Invite people and set their role.

PRIVACY
The app has no advertising and no tracking. It uses the camera, the microphone and your photos only when you add them to a request, and sends notifications only if you allow them.

This app is for existing clients of Intrinsic Technology Group. To become a client, visit intrinsicamerica.com.
```

Rules kept in these texts: the company's name in full, no statistics, no awards, no
guarantees, no words like "best" or "#1", no hours of service (decision 6 in `DECISIONS.md`
is open), and nothing about features that are switched off at launch.

## 4. Screenshots

Take them from the real app on a phone or simulator, signed in to the sample organization.
Every screen then carries the "Sample data" label, which must stay visible: it is true.

First switch the next-release features of the sample organization off (staff console,
Organizations, Sample Client LLC: security status score, backup and update status, devices,
roadmap, lessons, instant answers, invoices). The store pictures must show only what a client
gets at launch. Switch them on again afterwards for demos.

**Sizes.**

| Store | What | Size |
|---|---|---|
| Apple | iPhone, large display (required unless the older large size is supplied) | 1320 x 2868, 1290 x 2796 or 1260 x 2736 pixels, portrait |
| Apple | iPhone, medium display (at least one is required) | 1206 x 2622 or 1179 x 2556 pixels, portrait |
| Apple | iPad | Not needed: the app is built for iPhone only (`supportsTablet: false`). If an iPad layout is added later, 2064 x 2752 or 2048 x 2732. |
| Apple | Count and format | Up to 10 per size. JPEG or PNG, no transparency. |
| Google | Phone | 2 to 8 screenshots. PNG or JPEG, up to 8 MB each, each side between 320 and 3,840 pixels, the long side at most 2.3 times the short side. Google asks for 9:16 portrait: take these on an Android phone or emulator at 1080 x 1920. |

**The set, in this order** (the first two matter most, they show in search results):

| # | Screen | Line above the picture |
|---|---|---|
| 1 | Home, with "Get help now" and an open request | Help is one tap away |
| 2 | Request tracking: Received, Assigned, In progress, with the technician's name | See who is working on it |
| 3 | New request with a photo attached | Show us the problem |
| 4 | Chat with the service desk | Talk to a person |
| 5 | Security: advisory and "Report a suspicious email" | Report a suspicious email |
| 6 | Approvals (manager) | Approve from your phone |
| 7 | Overview (manager) with the month's numbers | Your month in numbers |
| 8 | News: maintenance notice and an event | Know what is planned |

Google Play's rules for these pictures: show the real app; a line of text may take up no more
than 20% of the picture; no "best", "#1", "new" or download counts; no "Download now"; a clean
status bar; no device frames, store badges or other companies' marks. Each picture needs an alt
text of at most 140 characters that does not start with "image of". The same pictures are fine
for Apple.

Draft pictures of all screens from the browser preview of the app are in the visual tour that
comes with this delivery. They are for approving the look, not for the stores.

## 5. Graphics

| What | Requirement | File |
|---|---|---|
| App icon (Apple) | 1024 x 1024, no transparency; built into the app | `mobile/assets/icon.png` |
| App icon (Google Play listing) | 512 x 512, 32-bit PNG, up to 1024 KB | Export from `mobile/assets/icon.png` |
| Feature graphic (Google) | 1024 x 500, JPEG or 24-bit PNG without transparency | To be designed: the white logo on the royal blue of the website, no other text |

The icon is the website's own mark. It was not redrawn.

## 6. Privacy answers (drafts, to be confirmed by Intrinsic Technology Group)

What the app sends to the server, and why:

| Data | Examples | Why | Optional for the person? |
|---|---|---|---|
| Contact details | Name, work email, phone number | Account, and so that the service desk can answer | Phone number: yes |
| What the person sends | Requests, chat messages, ratings, suspicious-email reports | The service itself | No |
| Photos, videos, voice notes, PDFs | Attachments the person adds | To show the problem | Yes |
| Identifiers | Account id, a random id for this installation, the push token | Sign-in sessions, "Devices signed in", notifications | Push token: yes |

Not collected: location (location details are removed from pictures), contacts, calendar,
health or financial data, browsing history, advertising id, analytics, crash reports. The
server writes a log line per call (address of the call, time, account id) and an audit log of
sign-ins and important actions, for security and troubleshooting.

**Apple, App Privacy.**

| Question | Draft answer |
|---|---|
| Data used to track you | None |
| Contact Info: name, email address, phone number | Collected, linked to the person, for App Functionality |
| User Content: photos or videos, audio data, customer support, other user content | Collected, linked, for App Functionality |
| Identifiers: user ID, device ID | Collected, linked, for App Functionality |
| Usage Data, Diagnostics, Location, Contacts, Financial Info, Health, Browsing and Search History, Purchases, Sensitive Info | Not collected |

Open point for the client's privacy reviewer: whether the server's call log counts as
"Product Interaction" under Usage Data. If in doubt, declare it for App Functionality.

**Google Play, Data safety.**

| Question | Draft answer |
|---|---|
| Does the app collect or share user data? | Collects: yes. Shares: no (email and push delivery are service providers working on our behalf). |
| Is all data encrypted in transit? | Yes |
| Can users ask for their data to be deleted? | Yes: in the app, and at `https://<portal host>/account-deletion` |
| Personal info: name, email address, user IDs, phone number | Collected. Purpose: app functionality, account management. Phone number optional. |
| Messages: other in-app messages | Collected. App functionality. |
| Photos and videos; Audio files: voice recordings; Files and docs | Collected, optional. App functionality. |
| App activity: other user-generated content (requests, ratings) | Collected. App functionality. |
| Device or other IDs | Collected. App functionality (sign-in sessions, notifications). |
| Location, financial info, health, contacts, calendar, web browsing, app info and performance | Not collected |

Searches in the knowledge base are answered and not stored.

## 7. Notes for the reviewers

Set up the review account as `RUNBOOK.md`, section 8, describes: a real mailbox as
`REVIEW_ACCOUNT_EMAIL`, a six-digit `REVIEW_ACCOUNT_CODE`, and the sample organization on the
server the store build talks to. The account is a manager of the sample organization. It skips
the authenticator step, and the server gives this shortcut to no other account. Empty both
settings when the review is over. On that server, switch the next-release features of the
sample organization off, so that the reviewers see what clients get at launch.

Text for Apple's "App Review Information" notes and for Google's "App access" instructions:

```
This app is for existing business clients of Intrinsic Technology Group, a provider of managed
IT services. Accounts are created by invitation only, by the client's own manager or by our
service desk. There is no registration, no purchase and no advertising in the app.

To sign in:
1. Tap "Sign in with an email code".
2. Enter the email address:  <review account email>
3. Tap "Send me a code", then enter this code:  <six-digit review code>
The code is fixed for this account, so you do not need to read an email. This account does not
ask for the second sign-in step.

The account belongs to a sample organization. Everything you see is sample data and is labelled
"Sample data".

Account deletion: More > Profile > Ask to delete my account.
Camera, microphone and photos are used only when the user adds a photo, a video or a voice note
to a support request. Face ID is used only for the optional app lock.
```

For Apple, if the unlisted option is chosen, add: `This app is intended for unlisted distribution.`
Then send Apple's unlisted request form.

## 8. Permissions the app asks for, and the reason it gives

| Permission | When it is asked | Text shown |
|---|---|---|
| Camera | The first time the person takes a photo or video for a request | "Take a photo or a short video of the problem to add to your request." |
| Photos | The first time they choose one | "Choose a photo or a video of the problem to add to your request." |
| Microphone | The first voice note or video | "Record a voice note or a video with sound for your request." |
| Face ID | When they switch on the app lock | "Use Face ID to open the app quickly and keep your requests private." |
| Notifications | On the second screen after the first sign-in, with "Not now" | The system's own question |

The Android app declares camera, microphone, biometrics and notifications, and blocks
location, contacts and drawing over other apps.

## 9. Other declarations

| Question | Answer |
|---|---|
| Ads | No |
| In-app purchases | No |
| Content rating (Google) and age rating (Apple) | Fill in the questionnaires truthfully: no violence, no gambling, no user content shared between users (the chat is between a client and the service desk only). The stores then give the rating. |
| Target audience (Google) | Adults; the app is for people at work |
| Encryption (Apple) | The app declares `ITSAppUsesNonExemptEncryption: false`: it uses only the encryption of the operating system for its HTTPS connections. Confirm the answer when App Store Connect asks at upload. |
| Government, financial or health app (Google) | No |
| News app (Google) | No. The "News" tab shows notices from the service provider to its clients. |

## 10. Release steps

**Apple**

1. `APP_VARIANT=production`, the confirmed identifier, production addresses in `mobile/.env`. Build and upload.
2. TestFlight: install on real iPhones and run the five journeys (`RUNBOOK.md`, section 2).
3. App Store Connect: texts (section 3), screenshots (4), privacy answers (6), review notes (7), age rating (9).
4. Submit for review. If unlisted: the note in the review notes, then Apple's request form.
5. After approval: put the store link into the portal (`VITE_APP_STORE_URL`), the welcome guide and the website's app page. Empty the review settings on the server.

**Google Play**

1. Build the production app bundle and upload it to the internal testing track.
2. If the account must run a closed test (section 2): 12 testers for 14 days, then apply for production access.
3. Play Console, App content: privacy policy, app access (section 7), ads, content rating, target audience, Data safety (6), data deletion link.
4. Main store listing: texts (3), icon and feature graphic (5), screenshots (4).
5. Send for review, then roll out. After approval: `VITE_PLAY_STORE_URL`, the welcome guide, the website's app page.

The store buttons on the portal's welcome page and on the website appear only when these two
addresses are set, so nothing points to a store before the app is really there.

## 11. Sources (read on 25 December 2026)

Apple
- App Review Guidelines: <https://developer.apple.com/app-store/review/guidelines/>
- Screenshot specifications: <https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/>
- App information (name, subtitle, privacy policy URL, bundle ID): <https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/>
- App privacy details: <https://developer.apple.com/app-store/app-privacy-details/>
- Unlisted app distribution: <https://developer.apple.com/support/unlisted-app-distribution/>

Google Play
- Target API level requirements: <https://support.google.com/googleplay/android-developer/answer/11926878>
- Account deletion requirements: <https://support.google.com/googleplay/android-developer/answer/13327111>
- Preview assets (icon, feature graphic, screenshots): <https://support.google.com/googleplay/android-developer/answer/9866151>
- Store listing (name and description lengths): <https://support.google.com/googleplay/android-developer/answer/9859152>
- Data safety form: <https://support.google.com/googleplay/android-developer/answer/10787469>
- Prepare your app for review (app access, ads, rating, audience, privacy policy): <https://support.google.com/googleplay/android-developer/answer/9859455>
- Testing requirements for new personal developer accounts: <https://support.google.com/googleplay/android-developer/answer/14151465>

Not confirmed from a source on that day: the length limits of Apple's promotional text (170)
and keyword field (100), the size of Apple's app icon, and Apple's wording on encryption.
Check them in App Store Connect when filling in the form.
