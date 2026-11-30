import type { HelpFaq } from "../model/help-articles";

/* Frequently asked questions. Each answer is short; articleId points to the article with the full steps. */

export const helpFaqs: HelpFaq[] = [
  // ---------- Getting Started ----------
  {
    id: "faq-close-window",
    question: "Does TANAW keep counting when I close the window?",
    answer: [
      "Yes. Closing the window hides TANAW to the system tray, and every running camera keeps counting. To stop counting, use Stop Camera in Camera Setup, or Stop Monitoring or Quit TANAW in the tray.",
    ],
    category: "Getting Started",
    keywords: ["close", "tray", "background", "minimize", "quit"],
    articleId: "counting-on-this-computer",
  },
  {
    id: "faq-video-private",
    question: "Does TANAW send our camera video anywhere?",
    answer: ["No. The video stays on this computer, where the counting happens. TANAW sends counts, camera status and your reports to the server, not video."],
    category: "Getting Started",
    keywords: ["privacy", "video", "recording", "upload", "footage"],
    articleId: "welcome-to-tanaw",
  },
  {
    id: "faq-internet",
    question: "Does TANAW need the internet to count?",
    answer: [
      "No. Cameras count and the Dashboard works without the internet. TANAW needs the connection to send reports, requests and replies, and to receive notifications; it sends what is waiting once the connection is back.",
    ],
    category: "Getting Started",
    keywords: ["offline", "internet", "connection", "wifi"],
    articleId: "offline-sync",
  },
  // ---------- Account & Sign-in ----------
  {
    id: "faq-two-step",
    question: "Do enterprise accounts use two-step verification?",
    answer: ["No. Enterprise accounts sign in with a username or email and a password. Use a long password that you do not use anywhere else."],
    category: "Account & Sign-in",
    keywords: ["2fa", "two-step", "authenticator", "code", "mfa"],
    articleId: "sign-in",
  },
  {
    id: "faq-signed-out-elsewhere",
    question: "Why was I signed out on another computer?",
    answer: ["Sign Out signs the account out on every computer, and changing or resetting the password signs out the others too. Sign in again on that computer."],
    category: "Account & Sign-in",
    keywords: ["signed out", "logged out", "session", "other computer", "device"],
    articleId: "sign-in",
  },
  {
    id: "faq-change-pending",
    question: "Why hasn't my new contact number or enterprise name changed yet?",
    answer: ["Those changes need IT's approval. Profile Information shows a note that the change is waiting for IT, and a notification tells you when IT approves or declines it."],
    category: "Account & Sign-in",
    keywords: ["pending", "approval", "contact number", "enterprise name", "waiting for it"],
    articleId: "account-change-requests",
  },
  {
    id: "faq-email-link",
    question: "The email verification link expired. What now?",
    answer: ["Select Cancel request in the business email note on Profile Information, then send the new address again. TANAW emails a fresh link."],
    category: "Account & Sign-in",
    keywords: ["verification link", "expired", "business email", "email change"],
    articleId: "account-change-requests",
  },
  // ---------- Dashboard & Insights ----------
  {
    id: "faq-entries-vs-visitors",
    question: "Why are Total Entries and the visitors in TANAW Insights different?",
    answer: ["Total Entries counts every time someone comes in, so a person who comes in twice counts twice. Visitors are distinct people, each counted once a day. Both come from the same cameras."],
    category: "Dashboard & Insights",
    keywords: ["entries", "visitors", "different", "unique", "mismatch"],
    articleId: "dashboard-overview",
  },
  {
    id: "faq-live-occupancy-dates",
    question: "Why doesn't Live Occupancy change when I pick other dates?",
    answer: ["Live Occupancy always shows how many people are inside right now. For the most people inside on other dates, read Peak Occupancy."],
    category: "Dashboard & Insights",
    keywords: ["live occupancy", "dates", "range", "peak"],
    articleId: "dashboard-dates",
  },
  {
    id: "faq-usual-range",
    question: "When does the usual range appear on the chart?",
    answer: ["After about two weeks of counting. TANAW compares each period with the same weekday in earlier weeks, so it needs that history first."],
    category: "Dashboard & Insights",
    keywords: ["usual range", "band", "comparison", "history", "chart"],
    articleId: "visitor-traffic-chart",
  },
  {
    id: "faq-insights-dates",
    question: "Can TANAW Insights answer about a particular date?",
    answer: [
      "Not yet. It answers about today, yesterday, the past 7 days and the past 30 days. For other dates, choose them on the Dashboard; with no period in your question, TANAW Insights follows the Dashboard's dates.",
    ],
    category: "Dashboard & Insights",
    keywords: ["insights", "date", "specific day", "custom range", "assistant"],
    articleId: "tanaw-insights",
  },
  // ---------- Camera Setup ----------
  {
    id: "faq-camera-limit",
    question: "How many cameras can I add?",
    answer: ["Up to 6, and up to 6 can count at the same time. When you reach the limit, Add Camera turns off and says so."],
    category: "Camera Setup",
    keywords: ["limit", "maximum", "how many cameras", "number of cameras"],
    articleId: "add-camera",
  },
  {
    id: "faq-camera-brands",
    question: "Which camera brands work with TANAW?",
    answer: [
      "TP-Link Tapo, Tenda and Dahua are listed by name, and TANAW finds their video stream from the IP address. Any other camera with an RTSP stream works as Custom RTSP, with its full stream address.",
    ],
    category: "Camera Setup",
    keywords: ["brand", "tapo", "tp-link", "tenda", "dahua", "rtsp", "compatible", "supported"],
    articleId: "add-camera",
  },
  {
    id: "faq-entry-exit-direction",
    question: "Which way round do the ENTRY and EXIT lines go?",
    answer: ["EXIT on the outside of the doorway, ENTRY on the inside. Someone who crosses EXIT and then ENTRY counts as an entry; ENTRY and then EXIT counts as an exit."],
    category: "Camera Setup",
    keywords: ["entry line", "exit line", "direction", "swapped", "tripwire"],
    articleId: "counting-area",
  },
  {
    id: "faq-camera-passwords",
    question: "Where are camera passwords kept?",
    answer: [
      "In this computer's secure credential store, apart from the camera settings. They are not part of the server backup, so after restoring on a new computer, enter each camera's username and password again.",
    ],
    category: "Camera Setup",
    keywords: ["camera password", "credentials", "security", "stored", "backup"],
    articleId: "add-camera",
  },
  // ---------- Reports ----------
  {
    id: "faq-due-date",
    question: "When is the monthly report due?",
    answer: ["On the 10th of the following month, Philippine time, unless the City has set a different due day. After the due date the month shows as Missing, and you can still submit it."],
    category: "Reports",
    keywords: ["due", "deadline", "due date", "late", "missing", "10th"],
    articleId: "report-statuses",
  },
  {
    id: "faq-edit-sent-report",
    question: "Can I edit or resend a report after submitting it?",
    answer: ["No. Each month takes one report, and a report TANAW accepted is final. The only exception is a report TANAW did not accept: open its month and choose Fix and send again."],
    category: "Reports",
    keywords: ["edit report", "resend", "change report", "replace", "mistake"],
    articleId: "monthly-report-overview",
  },
  {
    id: "faq-visitor-details-required",
    question: "Do I have to fill in Visitor Details?",
    answer: ["No. Every visitor counts as This City unless you enter visitors from Other City, Other Provinces or Foreign. Fill them in only when you know them."],
    category: "Reports",
    keywords: ["visitor details", "origins", "required", "optional", "this city"],
    articleId: "visitor-details",
  },
  {
    id: "faq-submit-early",
    question: "Why can't I submit this month's report yet?",
    answer: ["A month can be submitted only after it ends. From the 1st of the following month, Submit Report is ready; until then it says when submission opens."],
    category: "Reports",
    keywords: ["submit", "early", "current month", "submission opens"],
    articleId: "report-wont-submit",
  },
  {
    id: "faq-pdf-copy",
    question: "Where do I get a PDF copy of a report?",
    answer: ["Open Reports, choose Reports History and select the report. In Review Report Form, select Download PDF, or Print."],
    category: "Reports",
    keywords: ["pdf", "download", "print", "copy", "file"],
    articleId: "reports-history",
  },
  // ---------- Requests & IT Support ----------
  {
    id: "faq-close-request",
    question: "Can I close a request myself?",
    answer: ["No. Only IT resolves a request. If a resolved problem comes back, open the request and select Reopen request."],
    category: "Requests & IT Support",
    keywords: ["close", "resolve", "cancel request", "reopen"],
    articleId: "follow-request",
  },
  {
    id: "faq-it-replied",
    question: "How will I know IT replied?",
    answer: ["A notification under the bell says IT replied to your request, and selecting it opens the conversation. IT's replies also arrive by email."],
    category: "Requests & IT Support",
    keywords: ["reply", "answer", "notification", "email", "response"],
    articleId: "follow-request",
  },
  // ---------- Notifications ----------
  {
    id: "faq-mark-unread",
    question: "Can I mark a notification as unread?",
    answer: ["No. Opening a notification, or Mark all read, marks it read for good. Read ones stay on the Notifications page."],
    category: "Notifications",
    keywords: ["unread", "mark unread", "read"],
    articleId: "notifications-bell",
  },
  // ---------- Settings & Display ----------
  {
    id: "faq-text-size-follows",
    question: "Why did my text size follow me to another computer, but not my theme?",
    answer: ["Text size is saved to your account, so it follows you. The theme is saved on each computer, so set it on each one."],
    category: "Settings & Display",
    keywords: ["text size", "theme", "another computer", "sync", "dark mode"],
    articleId: "appearance",
  },
];
