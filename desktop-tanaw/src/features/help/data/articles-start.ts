import type { HelpArticle } from "../model/help-articles";

/* Getting Started, and Account & Sign-in. */

export const gettingStartedArticles: HelpArticle[] = [
  {
    id: "welcome-to-tanaw",
    title: "What TANAW does for your establishment",
    summary: "TANAW counts the visitors at your establishment with your own cameras, and turns the counts into the monthly visitor report the City of San Pedro asks for.",
    category: "Getting Started",
    kind: "explainer",
    keywords: ["about", "overview", "introduction", "what is tanaw", "enterprise portal", "desktop app", "city tourism office", "lgu"],
    recommended: true,
    sections: [
      {
        heading: "TANAW in one minute",
        paragraphs: [
          "TANAW is the City of San Pedro's tourism monitoring system. Your establishment uses the Enterprise Portal, this desktop app, on a computer on site. It connects to your cameras on the local network, counts the people who come and go, and keeps the counts on this computer.",
          "Once a month you send the City Tourism Office a report built from those counts: the Department of Tourism's Tourism Attraction Visitor Record (VAR 1). TANAW fills in the visitors it counted, and you add where visitors came from when you know it.",
        ],
      },
      {
        heading: "Who does what",
        terms: [
          {
            term: "This computer",
            definition: "Runs the local camera service that watches each camera and counts people. Counting carries on while the window is closed and without an internet connection.",
          },
          { term: "TANAW", definition: "The City's server. It receives your check-ins, your monthly reports and a backup of what is not sent yet." },
          { term: "City Tourism Office", definition: "LGU Staff review the reports you submit and include them in the City's consolidated report." },
          { term: "IT", definition: "Looks after accounts and the system, approves account changes and answers the requests you send." },
        ],
      },
      {
        heading: "What you do in the Enterprise Portal",
        bullets: [
          "Watch today's visitors, how many are inside now and how busy each part of the day was, on the Dashboard.",
          "Add your cameras and set how and where each one counts, in Camera Setup.",
          "Prepare, submit, print and download the monthly report, in Reports.",
          "Keep your profile and opening hours current, and ask IT for help, in General Settings.",
        ],
        callouts: [{ tone: "note", text: "The video from your cameras stays on this computer. TANAW sends counts, camera status and reports to the server, not video." }],
      },
    ],
    relatedArticleIds: ["find-your-way", "first-day-checklist", "monthly-report-overview"],
  },
  {
    id: "find-your-way",
    title: "Find your way around the Enterprise Portal",
    summary: "The top bar, the three main pages, and where Notifications, TANAW Insights, General Settings and this Help Center live.",
    category: "Getting Started",
    kind: "guide",
    keywords: ["navigation", "menu", "top bar", "account menu", "general settings", "where is", "layout", "sign out", "help center"],
    recommended: true,
    sections: [
      {
        heading: "The top bar",
        paragraphs: ["The green bar at the top stays on every page. It holds the TANAW name with Enterprise Portal, the three main pages, and your tools on the right."],
        terms: [
          { term: "Dashboard", definition: "Today's figures, the Visitor Traffic chart, your cameras and your latest report." },
          { term: "Camera Setup", definition: "Your cameras: add them, start and stop them, watch their video and live counts, and change their settings." },
          { term: "Reports", definition: "Create Reports for this month's DOT visitor report, and Reports History for every month." },
          { term: "TANAW Insights (robot button)", definition: "Opens a panel where you ask about your visitor numbers in English or Tagalog." },
          { term: "Notifications (bell)", definition: "Report, request, account and camera updates. A red badge counts the unread ones." },
          { term: "Your picture", definition: "Opens Profile Information in General Settings. Its tooltip says Edit profile." },
          { term: "Arrow beside your picture", definition: "Opens the account menu with your name and email, and General Settings, Help Center and Sign Out." },
        ],
      },
      {
        heading: "In a narrow window",
        paragraphs: ["When the window is narrow, Dashboard, Camera Setup and Reports move into a menu button at the left of the top bar. Select it to show them, and again to hide them."],
      },
      {
        heading: "General Settings",
        paragraphs: ["Open the account menu and choose General Settings. The list on the left has five sections."],
        terms: [
          { term: "Profile Information", definition: "Your establishment's name, contacts, logo, building capacity, opening hours and closures." },
          { term: "Password & Security", definition: "Change the password you sign in with." },
          { term: "Appearance", definition: "Theme and text size." },
          { term: "Requests", definition: "Ask IT for help with the desktop app, a camera or a report, and follow their replies." },
          { term: "Developer Settings", definition: "How hard this computer works on each camera, extra detail on camera previews, and sample Dashboard data." },
        ],
        callouts: [{ tone: "tip", text: "Select Back at the top of General Settings to return to the page you came from." }],
      },
      {
        heading: "This Help Center",
        paragraphs: [
          "Open the account menu and choose Help Center. Search with the words you see on the screen, or pick a topic. Articles about a page have a button beside their title that opens that page.",
        ],
      },
    ],
    relatedArticleIds: ["welcome-to-tanaw", "first-day-checklist", "tanaw-insights", "notifications-bell"],
  },
  {
    id: "first-day-checklist",
    title: "Set up TANAW for the first time",
    summary: "A checklist for a new establishment: sign in, check your profile and hours, add and place your cameras, start counting, and know when the first report is due.",
    category: "Getting Started",
    kind: "guide",
    keywords: ["first time", "setup", "set up", "getting started", "checklist", "new account", "onboarding", "install", "start"],
    recommended: true,
    sections: [
      {
        heading: "Before you begin",
        bullets: [
          "Your TANAW username or email and password. A new account is activated from the Activate your TANAW account email IT sends you.",
          "Each camera's IP address, and the camera's own username and password (not a phone app login).",
          "This computer and the cameras on the same local network.",
        ],
      },
      {
        heading: "Set up, step by step",
        steps: [
          { text: "Sign in to the Enterprise Portal.", result: "The Dashboard opens. While the counting service starts, Starting the local camera service shows at the top." },
          {
            text: "Open the account menu, choose General Settings and check Profile Information: your enterprise name, contact number, building capacity and opening hours.",
            result: "Details that IT must approve show a waiting note until IT acts.",
          },
          {
            text: "Open Camera Setup and select Add Camera. Enter the camera's name, brand, location and mode, then its connection details, and select Test & Add Camera.",
            result: "The camera appears under My Cameras as Online.",
          },
          { text: "Select the camera, then Start Camera.", result: "Its status goes from Starting to Running and the video appears." },
          {
            text: "Select Settings, open Counting Area and choose Edit Counting Area. Place the Entry and Exit lines or the area, select Use this Area, then Save Changes.",
            result: "TANAW counts with the new lines or area.",
          },
          { text: "Go back to the Dashboard and watch Cameras, Total Entries and Live Occupancy for a few minutes.", result: "The figures change as people come and go." },
        ],
      },
      {
        heading: "Your first report",
        paragraphs: [
          "Your first monthly report covers the first month TANAW counted. You can submit it from the 1st of the following month, and it is due by the 10th, Philippine time, unless the City has set a different due day.",
        ],
        callouts: [{ tone: "tip", text: "Set your opening hours and any planned closures early. TANAW shows your place as offline only while it is open." }],
      },
    ],
    relatedArticleIds: ["add-camera", "counting-area", "opening-hours", "monthly-report-overview"],
  },
  {
    id: "counting-on-this-computer",
    title: "How counting runs on this computer",
    summary: "TANAW keeps counting when you close the window, starts your cameras again after a restart, and works offline. What keeps it running, and what stops it.",
    category: "Getting Started",
    kind: "explainer",
    keywords: ["tray", "system tray", "close window", "background", "quit", "restart", "sleep", "keep running", "ml service", "stop monitoring"],
    sections: [
      {
        heading: "Closing the window does not stop counting",
        paragraphs: [
          "Closing the TANAW window hides it to the system tray, next to the clock. The local camera service and every running camera carry on counting.",
          "Right-click the TANAW icon in the tray for these choices.",
        ],
        terms: [
          { term: "Open TANAW", definition: "Shows the window again." },
          { term: "ML Service: Running", definition: "Shows whether the local counting service is Running, Stopped or has an Error. It is for reading only." },
          { term: "Stop Monitoring", definition: "Stops every camera. TANAW does not start them again on its own." },
          { term: "Restart ML Service", definition: "Restarts the local counting service, for example after an error." },
          { term: "Quit TANAW", definition: "Closes TANAW completely. Counting stops until TANAW is opened again." },
        ],
      },
      {
        heading: "After a restart",
        paragraphs: [
          "TANAW remembers which cameras were counting. When TANAW opens again, after quitting it or restarting the computer, and when the counting service recovers from a crash, it starts those cameras again by itself.",
          "Only Stop Camera in Camera Setup, or Stop Monitoring in the tray, makes TANAW leave a camera stopped.",
        ],
      },
      {
        heading: "Sleep and power",
        paragraphs: ["While any camera is counting, TANAW keeps the computer from going to sleep. The screen can still turn off."],
        callouts: [{ tone: "warning", text: "Shutting the computer down stops counting. Visitors who come while it is off are not counted, so keep the computer on during opening hours." }],
      },
      {
        heading: "Without an internet connection",
        paragraphs: ["Counting does not need the internet. Counts are kept on this computer and sent to TANAW when the connection is back."],
      },
    ],
    relatedArticleIds: ["offline-sync", "camera-service", "start-stop-camera"],
  },
];

export const accountArticles: HelpArticle[] = [
  {
    id: "sign-in",
    title: "Sign in and sign out",
    summary: "Sign in with your username or registered email, stay signed in with Remember me, and sign out from the account menu.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["login", "log in", "sign in", "sign out", "log out", "remember me", "session", "two-step", "2fa", "account status", "activate", "inactive"],
    sections: [
      {
        heading: "Sign in",
        steps: [
          { text: "Open TANAW. On the sign-in screen, enter your Username or email and your Password.", result: "The eye button in the Password field shows or hides what you typed." },
          { text: "Tick Remember me if this is your establishment's own computer.", result: "TANAW signs you in by itself the next time it opens." },
          { text: "Select Sign in.", result: "Login successful appears and the Dashboard opens." },
        ],
        callouts: [{ tone: "note", text: "Enterprise accounts sign in with a password only. There is no two-step verification code to enter." }],
      },
      {
        heading: "If sign-in fails",
        terms: [
          { term: "Login failed. Please check your credentials.", definition: "The username, email or password is wrong, or the account is not active. TANAW does not say which." },
          {
            term: "Account temporarily locked",
            definition: "Too many wrong passwords in a row. The Sign in button counts down, for example Try again in 4:59. Wait, then sign in with the right password.",
          },
          { term: "Unable to reach the TANAW server", definition: "This computer cannot reach TANAW. Check the internet connection and try again." },
        ],
      },
      {
        heading: "Sign out",
        steps: [
          { text: "Select the arrow beside your picture in the top bar.", result: "The account menu opens with your name, email and Enterprise Account." },
          { text: "Choose Sign Out.", result: "Signed out of TANAW. appears and the sign-in screen opens. With unsaved settings, TANAW first asks Sign out and discard changes?" },
        ],
        callouts: [{ tone: "note", text: "Sign Out signs the account out on every computer it is signed in on, not only this one." }],
      },
      {
        heading: "Account status",
        paragraphs: [
          "An enterprise account is either active or inactive. A new account becomes active once you open the Activate your TANAW account email, choose your password and activate it.",
          "An inactive account, or one that is not activated yet, cannot sign in and shows the same Login failed message. Ask IT with Contact support on the sign-in screen.",
        ],
      },
    ],
    relatedArticleIds: ["forgot-password", "cant-sign-in", "change-password"],
  },
  {
    id: "forgot-password",
    title: "Reset a forgotten password",
    summary: "Use Forgot password? on the sign-in screen to get a 6-digit code by email and choose a new password.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["forgot password", "reset password", "recovery", "verification code", "code", "email code", "lost password"],
    sections: [
      {
        heading: "Reset your password",
        steps: [
          { text: "On the sign-in screen, select Forgot password?", result: "The Forgot password window opens at Account Recovery." },
          { text: "Enter your Registered email and select Continue.", result: "If an account matches, TANAW emails it a 6-digit verification code. The code expires in 10 minutes and works once." },
          { text: "Enter the Verification code and select Verify code.", result: "Set New Password opens." },
          { text: "Enter your New password and Confirm password, then select Reset password.", result: "Password updated. appears." },
          { text: "Select Return to login and sign in with the new password." },
        ],
      },
      {
        heading: "Password rules",
        bullets: ["Between 15 and 128 characters.", "Not a common or easily guessed password.", "Spaces, any language and password managers are fine. No mix of special characters is needed."],
      },
      {
        heading: "If the code does not arrive",
        paragraphs: [
          "Check the spam folder of your registered email. TANAW shows the same message whether or not an account matches, so also check that you used the email registered with TANAW.",
          "There is no resend button. Close the window and start again to get a code; within 60 seconds, TANAW reuses the code it already sent.",
        ],
        callouts: [
          { tone: "warning", text: "After 5 wrong tries the code stops working. Start again from Forgot password?." },
          { tone: "note", text: "Resetting your password signs your account out everywhere. Sign in again on each computer." },
        ],
      },
    ],
    relatedArticleIds: ["sign-in", "cant-sign-in", "change-password"],
  },
  {
    id: "change-password",
    title: "Change your password",
    summary: "Change the password you sign in with, from Password & Security in General Settings.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["change password", "new password", "update password", "security", "password rules"],
    page: { label: "Open Password & Security", destination: "security" },
    sections: [
      {
        heading: "Change it",
        steps: [
          { text: "Open the account menu, choose General Settings, then Password & Security." },
          { text: "Under Verify your identity, enter your Current Password." },
          {
            text: "Under New password, enter a New Password and type it again in Confirm New Password.",
            result: "The requirements list checks each rule as you type, and Passwords match shows when both are the same.",
          },
          { text: "Select Update password in the bar at the bottom.", result: "Password updated. appears." },
        ],
        callouts: [
          { tone: "note", text: "Changing your password signs your account out on other computers. This computer stays signed in." },
          { tone: "tip", text: "Select Discard in the bottom bar to clear the fields without changing anything." },
        ],
      },
      {
        heading: "If it does not change",
        terms: [
          { term: "Unable to update password. Check your current password and try again.", definition: "The current password was wrong, or TANAW could not be reached." },
          { term: "New passwords do not match.", definition: "The two new passwords are different. Type them again." },
          { term: "This password is commonly used or easy to guess.", definition: "Choose a different, longer password. A short sentence is easy to remember and hard to guess." },
        ],
      },
    ],
    relatedArticleIds: ["forgot-password", "sign-in"],
  },
  {
    id: "profile-information",
    title: "Update your profile",
    summary: "Keep your establishment's name, contacts, building capacity and logo current. Some details change at once; others wait for IT.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["profile", "account details", "lead admin", "building capacity", "logo", "contact number", "enterprise name", "registration", "address", "edit profile"],
    page: { label: "Open Profile Information", destination: "profile" },
    sections: [
      {
        heading: "Open your profile",
        paragraphs: ["Select your picture in the top bar, or open the account menu and choose General Settings. Profile Information opens first."],
      },
      {
        heading: "What changes at once, and what IT approves",
        terms: [
          { term: "Lead Admin Name", definition: "Changes as soon as you select Update name." },
          { term: "Building Capacity", definition: "Changes as soon as you select Update capacity. Use a whole number from 1 to 100,000." },
          { term: "Contact Number", definition: "Sends IT a request. It changes once IT approves it." },
          { term: "Enterprise Name", definition: "Sends IT a request. Reports you already sent keep the name they were sent with." },
          { term: "Business email", definition: "You verify the new address first, then IT approves it. Use Edit email beside your email." },
          { term: "Enterprise registration", definition: "Enterprise ID, Registered Address, LGU Affiliation and the attraction classification are locked. Ask IT to change them." },
        ],
      },
      {
        heading: "Edit a detail",
        steps: [
          { text: "Under Contact and operations, select Edit beside the detail.", result: "A window shows the Current value and a field for the new one." },
          { text: "Enter the new value and select Update name, Update capacity or Send request.", result: "The detail changes, or a note says the change is waiting for IT." },
        ],
      },
      {
        heading: "Add your logo",
        steps: [
          { text: "Select Upload establishment logo and choose a PNG, JPG or WebP image of 2 MB or less.", result: "A line says the file is ready to save." },
          { text: "Select Save changes in the bar at the bottom.", result: "Profile logo saved. appears." },
        ],
        callouts: [{ tone: "tip", text: "If you leave a section with unsaved changes, TANAW asks Discard unsaved settings? Choose Keep editing to go back and save." }],
      },
    ],
    relatedArticleIds: ["account-change-requests", "opening-hours", "send-request"],
  },
  {
    id: "account-change-requests",
    title: "Change your business email, contact number or enterprise name",
    summary: "These details need IT's approval. Send the change from Profile Information, verify a new email address, and follow it until IT approves or declines.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["account change", "change request", "email change", "business email", "contact number", "enterprise name", "approval", "verify email", "verification link", "pending"],
    page: { label: "Open Profile Information", destination: "profile" },
    sections: [
      {
        heading: "Contact number or enterprise name",
        steps: [
          { text: "In Profile Information, select Edit beside Contact Number or Enterprise Name.", result: "Change Contact Number or Change Enterprise Name opens." },
          { text: "Enter the new value and select Send request.", result: "A note says the change is waiting for IT, with the current and the new value." },
          { text: "Wait for IT.", result: "A notification says the change request was approved or declined. An approved change shows on your profile." },
        ],
        callouts: [{ tone: "note", text: "Asking again for the same detail updates the request you already sent, instead of sending a second one." }],
      },
      {
        heading: "Business email",
        steps: [
          { text: "Select Edit email beside your email at the top of Profile Information.", result: "Change Business Email opens." },
          { text: "Enter the New business email and select Send request.", result: "TANAW emails a single-use verification link to the new address, and a warning to your current one." },
          { text: "Open the link in the email sent to the new address.", result: "The note on your profile says Ownership is verified and TANAW IT can now review it." },
          { text: "Wait for IT to approve the change.", result: "A notification says it was approved or declined." },
        ],
        callouts: [{ tone: "warning", text: "The verification link expires, usually after 24 hours. If it expired, select Cancel request and send the new address again." }],
      },
      {
        heading: "Follow or cancel a change",
        paragraphs: [
          "Account changes also appear in General Settings, Requests, as Account change requests. Approved means IT applied the change; Resolved means IT declined it.",
          "To withdraw a business email change, select Cancel request in its note on Profile Information.",
        ],
      },
    ],
    relatedArticleIds: ["profile-information", "follow-request", "notification-kinds"],
  },
  {
    id: "opening-hours",
    title: "Set opening hours and temporary closures",
    summary: "Tell TANAW when you are open, including breaks, all-day hours and planned closures, so it never shows your place as offline while you are closed.",
    category: "Account & Sign-in",
    kind: "guide",
    keywords: ["opening hours", "hours", "schedule", "closed", "closure", "holiday", "break", "24 hours", "vacation", "renovation"],
    page: { label: "Open Profile Information", destination: "profile" },
    sections: [
      {
        heading: "Why it matters",
        paragraphs: ["TANAW shows your place as offline only while it is open. Correct hours and closures stop it from showing you as offline when you are simply closed."],
      },
      {
        heading: "Set your weekly hours",
        steps: [
          {
            text: "Open General Settings, Profile Information, and scroll to Opening hours.",
            result: "Each day from Monday to Sunday has its own row. New accounts start at 08:00 to 17:00 every day.",
          },
          { text: "For each day, choose Open, Open 24 hours or Closed.", result: "Open shows a pair of times, Open 24 hours shows Open all day, and Closed shows Closed all day." },
          { text: "For a midday break, select Add a break and enter the second opening time.", result: "A day can have up to four opening times." },
          { text: "Select Save changes in the bar at the bottom.", result: "Opening hours saved. appears." },
        ],
        callouts: [{ tone: "note", text: "If a time is missing or two times overlap, the day says what to fix, and Fix the opening hours before saving. No changes were saved. appears." }],
      },
      {
        heading: "Add a temporary closure",
        steps: [
          { text: "Under Temporary closures, enter the From and To dates." },
          { text: "Add a Reason (optional), such as Closed for renovation." },
          { text: "Select Add closure.", result: "Temporary closure saved. appears. Closures save at once, without Save changes." },
          { text: "To take one away, select Remove this closure beside it." },
        ],
      },
    ],
    relatedArticleIds: ["profile-information", "first-day-checklist"],
  },
];
