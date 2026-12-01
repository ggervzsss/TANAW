import type { HelpArticle } from "../model/helpArticles";

/*
 * Staff portal articles: reviewing and accepting enterprise reports on Reports, reminding late
 * enterprises, and making, downloading and printing the DOT consolidated reports (VAR 2M and VAR 3M)
 * on Consolidated Reports. Every label is written as the Staff screens show it. The report cycle
 * Staff share with Admin, and the articles every role reads, are in sharedArticles.ts.
 */

export const staffArticles: HelpArticle[] = [
  // ---------- Getting started ----------
  {
    id: "staff-portal-tour",
    title: "Get to know the Staff portal",
    summary: "What Staff do in TANAW, the two pages of the Staff portal, and the bell that tells you when a report arrives.",
    roles: ["staff"],
    category: "Getting started",
    kind: "explainer",
    keywords: ["tour", "staff portal", "pages", "navigation", "top bar", "menu", "what can staff do", "reports", "consolidated reports", "bell"],
    recommended: true,
    sections: [
      {
        heading: "What Staff do",
        paragraphs: [
          "Every registered enterprise sends one monthly report from the TANAW desktop app. Staff review each one, accept it, remind enterprises that are late, and combine the accepted reports into the city's reports for the Department of Tourism (DOT): the monthly VAR 2M and the annual VAR 3M.",
        ],
      },
      {
        heading: "The pages",
        terms: [
          { term: "Reports", definition: "Opens when you sign in: every enterprise's report for a reporting month, its submission and review status, Remind, and Generate consolidated report." },
          { term: "Consolidated Reports", definition: "The monthly reports (VAR 2M) and annual reports (VAR 3M) you made, to open, download as PDF or print." },
          { term: "Notifications", definition: "Every report enterprises have sent you. Open it from the bell with View all notifications." },
        ],
      },
      {
        heading: "The top bar",
        bullets: [
          "Reports and Consolidated Reports take you to the two pages. On a phone, they are behind the menu button.",
          "The bell shows how many notifications you have not read. Each one is a report an enterprise sent.",
          "Your name opens the account menu: General Settings, Help Center and Sign Out. Select your photo or initials to edit your profile.",
        ],
      },
      {
        heading: "What Staff can and cannot change",
        paragraphs: [
          "You can accept reports, remind enterprises, and generate, download and print the consolidated reports. You cannot change what an enterprise sent, register enterprises or change accounts: enterprises send their own reports, and IT looks after accounts.",
        ],
      },
    ],
    relatedArticleIds: ["staff-monthly-routine", "tanaw-roles", "report-cycle"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-monthly-routine",
    title: "Your monthly routine, step by step",
    summary: "What to do in Reports each month, from the first report that arrives to the finished VAR 2M for DOT.",
    roles: ["staff"],
    category: "Getting started",
    kind: "guide",
    keywords: ["monthly routine", "checklist", "each month", "workflow", "process", "steps", "first day", "start", "deadline"],
    recommended: true,
    sections: [
      {
        heading: "From the 1st of the month",
        steps: [
          { text: "Enterprises start sending last month's report. Each one sends you a notification: Enterprise Report Submitted.", result: "Selecting it opens Reports on the current reporting month." },
          { text: "Open each report that shows Reviewing and check it.", result: "The enterprise's figures on the VAR 2M form, and any submission notes." },
          { text: "Select Accept report when it is right.", result: "The report shows Accepted, ready for the city's monthly report." },
        ],
      },
      {
        heading: "Around the due date",
        steps: [
          { text: "Set Submission to Pending or Missing.", result: "The enterprises that have not sent their report yet, with the due date or how many days overdue." },
          { text: "Select Remind on each one.", result: "A reminder appears in the enterprise's desktop app." },
        ],
        callouts: [{ tone: "note", text: "Reports are due on the 10th of the following month, unless IT changed the due day in System settings. The line under the page title says the exact date." }],
      },
      {
        heading: "When the reports are in",
        steps: [
          { text: "Select Generate consolidated report and confirm.", result: "The monthly report (VAR 2M) opens in Consolidated Reports." },
          { text: "Select Download PDF or Print.", result: "The VAR 2M is ready for DOT." },
        ],
        callouts: [
          { tone: "tip", text: "If some enterprises are late, you can generate a Draft now and update it as their reports arrive. It becomes final once every report is in and accepted." },
        ],
      },
    ],
    relatedArticleIds: ["staff-submit-reports", "staff-remind", "staff-final-reports"],
    page: { label: "Open Reports", path: "reports" },
  },

  // ---------- Report management ----------
  {
    id: "staff-submit-reports",
    title: "Review submissions for a reporting period",
    summary: "Choose the reporting month, open each report an enterprise sent, check it and accept it for consolidation.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["reports", "reporting month", "review", "accept", "accept report", "intake", "reviewing", "submission notes", "check report"],
    recommended: true,
    commonIssue: true,
    sections: [
      {
        heading: "Choose the reporting month",
        steps: [
          {
            text: "Open Reports.",
            result: "It opens on the current reporting month: last month. The line under the title says when its reports are due, such as Reports for October 2026, due November 10.",
          },
          { text: "To see another month, select the month button and choose one. The arrows change the year.", result: "The list changes to that month, with one row for each enterprise." },
        ],
      },
      {
        heading: "Review submissions",
        steps: [
          { text: "Set Staff review to Reviewing.", result: "Only the reports that were sent and wait for you stay." },
          {
            text: "Select an enterprise's row.",
            result: "Enterprise report opens: its status, report ID and the day it was sent from the TANAW desktop app, the enterprise's figures on the VAR 2M form, and the Submission notes.",
          },
          { text: "Check the figures: the grand total of visitors, and the residence and sex split where the enterprise recorded it.", result: "A note under the form says when sex and residence were not recorded." },
        ],
      },
      {
        heading: "Accept the report",
        steps: [
          { text: "Select Accept report.", result: "TANAW confirms the enterprise's report was accepted. It shows Accepted, ready for the city's monthly report." },
          { text: "Close the report with the close button or Escape.", result: "You are back on the list, where you left it." },
        ],
        callouts: [
          { tone: "warning", text: "Accepting cannot be undone, and it does not ask you to confirm. Check the report first." },
          { tone: "note", text: "A report that was sent cannot be replaced or changed: an enterprise sends one report for each month." },
        ],
      },
    ],
    relatedArticleIds: ["staff-read-report", "staff-final-reports", "staff-report-statuses"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-read-report",
    title: "Read an enterprise's report",
    summary: "What each part of the report window and its VAR 2M form shows, and what the notes under the form mean.",
    roles: ["staff"],
    category: "Report management",
    kind: "explainer",
    keywords: ["read report", "var 2m form", "grand total", "place of residence", "this municipality", "this province", "other province", "foreign country residence", "male", "female", "submission notes", "attraction code"],
    sections: [
      {
        heading: "The top of the window",
        paragraphs: [
          "Enterprise report shows the enterprise and the month, then its Staff review status, its report ID and the day it was sent from the TANAW desktop app.",
        ],
      },
      {
        heading: "The form",
        paragraphs: ["The enterprise's figures are one row of the DOT Tourism Attraction Visitor Record (VAR 2M), as they will appear in the city's monthly report."],
        terms: [
          { term: "Visitor Attraction", definition: "The enterprise's Name and its Attraction Code." },
          { term: "Grand Total Number of Visitors", definition: "Every visitor the place counted that month. It must always be recorded." },
          { term: "This Municipality, This Province, Other Province", definition: "Visitors living in the Philippines, by where they live, each split into Male, Female and Total." },
          { term: "Foreign Country Residence", definition: "Visitors living abroad, split into Male, Female and Total." },
        ],
        callouts: [{ tone: "tip", text: "On a narrow screen the form is split into small tables, one for each column group. On a wide one, scroll it sideways to see every column." }],
      },
      {
        heading: "Notes under the form",
        terms: [
          { term: "Sex and residence were not recorded", definition: "The enterprise counted the total only. Sex and residence are optional on the DOT form; the total still counts." },
          { term: "This Province includes This Municipality", definition: "The enterprise did not split out the municipality, so its visitors from San Pedro are counted in This Province." },
          { term: "Submission notes", definition: "What the enterprise wrote when it sent the report, or No notes were sent with this report." },
        ],
      },
    ],
    relatedArticleIds: ["staff-submit-reports", "staff-var-forms"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-filter-reports",
    title: "Find reports with search and filters",
    summary: "Search by enterprise, barangay or report ID, and narrow the month's list by submission, review and barangay.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["search", "filter", "filters", "submission", "staff review", "barangay", "report id", "clear filters", "find report", "missing", "pending"],
    sections: [
      {
        heading: "Search and filter",
        steps: [
          { text: "Type in Search: an enterprise, barangay or report ID.", result: "The list narrows as you type. The line above it says how many match, such as Showing 4 of 12 enterprises." },
          { text: "Choose a Submission: Missing, Pending or Submitted.", result: "Only the enterprises with that submission status stay." },
          { text: "Choose a Staff review: Waiting, Reviewing, Accepted or Consolidated, and a Barangay if you need to.", result: "Only the enterprises that match every filter stay." },
          { text: "Select Clear filters to see every enterprise again.", result: "The month's full list returns." },
        ],
        callouts: [{ tone: "tip", text: "On a phone, the filters are behind the Filters button, which says how many are set." }],
      },
      {
        heading: "How the list is ordered",
        paragraphs: ["Missing reports come first, then Pending, then Submitted. Within those, Waiting comes before Reviewing, Accepted and Consolidated, then the enterprises from A to Z."],
      },
    ],
    relatedArticleIds: ["staff-submit-reports", "staff-report-statuses", "staff-remind"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-remind",
    title: "Remind an enterprise to send its report",
    summary: "Send a reminder to the desktop app of an enterprise whose report is pending or missing.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["remind", "reminder", "reminded", "late report", "missing", "pending", "follow up", "overdue", "nudge"],
    commonIssue: true,
    sections: [
      {
        heading: "Send a reminder",
        steps: [
          { text: "In Reports, set Submission to Missing or Pending.", result: "The enterprises that have not sent this month's report, with the due date or how many days overdue." },
          { text: "Select Remind on the enterprise's row.", result: "TANAW confirms the reminder was sent to that enterprise for the month. The button changes to Reminded." },
        ],
        callouts: [
          {
            tone: "note",
            text: "The reminder appears in the enterprise's TANAW desktop app as Monthly report reminder: before the due date it asks them to send the report by the due date; after it, it says the report was due.",
          },
        ],
      },
      {
        heading: "Good to know",
        bullets: [
          "Reminders are not emailed. The enterprise sees it the next time the desktop app is open.",
          "Reminded shows until you leave or reload the page. You can remind the same enterprise again later.",
          "If the reminder could not be sent, TANAW says so; the enterprise's account may have been deactivated. Ask IT.",
        ],
      },
    ],
    relatedArticleIds: ["staff-filter-reports", "staff-enterprise-not-listed", "report-cycle"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-final-reports",
    title: "Generate and download DOT reports",
    summary: "Combine the month's accepted reports into the city's VAR 2M, then download or print it, and the annual VAR 3M, for DOT.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["monthly report", "annual report", "consolidation", "consolidate", "generate", "generate consolidated report", "VAR 2M", "VAR 3M", "dot", "finalize", "download pdf", "print"],
    recommended: true,
    sections: [
      {
        heading: "Generate the monthly report",
        steps: [
          {
            text: "In Reports, choose the reporting month and accept every report that was sent.",
            result: "Generate consolidated report can be used once at least one accepted report is not in a consolidated report yet.",
          },
          {
            text: "Select Generate consolidated report.",
            result: "If every enterprise has sent its report and all are accepted, Generate consolidated report? asks you to combine them into the monthly report (VAR 2M).",
          },
          { text: "Select Generate report.", result: "TANAW confirms the consolidated report was generated, and opens it in Consolidated Reports." },
        ],
        callouts: [
          {
            tone: "note",
            text: "If some enterprises have not sent a report, or some sent reports are still Reviewing, Incomplete Report Submissions asks first. Proceed makes a Draft, which you update as more reports are accepted.",
          },
        ],
      },
      {
        heading: "How a month becomes final",
        paragraphs: [
          "There is no separate finalize button. When you generate or update the report once every expected enterprise has sent its report and every one is accepted, TANAW makes it final. A final month counts in the annual VAR 3M, and takes no more reports.",
        ],
      },
      {
        heading: "Download or print",
        steps: [
          { text: "Open Consolidated Reports. On Monthly (VAR 2M), choose the Year.", result: "Each month's report, with how many enterprises it includes, its visitors and its status." },
          { text: "Select a month.", result: "Monthly report (VAR 2M) opens." },
          { text: "Select Download PDF or Print.", result: "The PDF is named after the report ID. A draft is marked DRAFT - NOT FINAL on every page." },
          { text: "For the year, choose Annual (VAR 3M), select the year, then Download PDF or Print.", result: "The PDF is named VAR3M with the year." },
        ],
      },
    ],
    relatedArticleIds: ["staff-draft", "staff-consolidated-reports", "staff-annual-report"],
    page: { label: "Open Consolidated Reports", path: "consolidated-reports" },
  },
  {
    id: "staff-draft",
    title: "Make a draft before every report is in",
    summary: "Generate a Draft monthly report while some enterprises are late, update it as their reports are accepted, and see it become final.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["draft", "draft consolidated report", "update draft", "update draft consolidated report", "incomplete", "incomplete report submissions", "proceed", "late", "not final", "partial"],
    sections: [
      {
        heading: "Make the draft",
        steps: [
          { text: "Accept the reports that were sent, then select Generate consolidated report.", result: "Incomplete Report Submissions says how many enterprises have not sent a report, and how many sent reports are still waiting for review." },
          { text: "Select Proceed.", result: "TANAW confirms a draft of the month's consolidated report was saved, and opens it." },
        ],
        callouts: [{ tone: "note", text: "Reports still Reviewing are left out of the draft. Accept them first if they should be in it." }],
      },
      {
        heading: "Update the draft",
        steps: [
          { text: "As late reports arrive, accept them in Reports.", result: "The line under the title says A draft consolidated report exists for the month, and when it was last updated." },
          { text: "Select Update draft consolidated report and confirm.", result: "TANAW confirms the draft was updated, with the newly accepted reports in it." },
          {
            text: "Once every enterprise's report is in and accepted, select Finalize consolidated report and confirm.",
            result: "The report is final: Consolidated in Consolidated Reports, and counted in the annual VAR 3M.",
          },
        ],
      },
      {
        heading: "How a draft looks",
        bullets: [
          "Consolidated Reports shows it as Draft, with how many enterprises it includes, such as 9 of 12.",
          "Its window says Draft — not final, how many enterprises it includes, and when it was last updated.",
          "Its PDF carries DRAFT - NOT FINAL on every page, so it is never mistaken for the final report.",
        ],
        callouts: [{ tone: "warning", text: "The annual VAR 3M leaves out months that are still drafts. Finish each month before you download the year for DOT." }],
      },
    ],
    relatedArticleIds: ["staff-final-reports", "staff-generate-disabled", "staff-report-statuses"],
    page: { label: "Open Reports", path: "reports" },
  },
  {
    id: "staff-consolidated-reports",
    title: "Open, download or print a monthly report",
    summary: "Find a month's VAR 2M in Consolidated Reports, read what it includes, and download it as PDF or print it.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["consolidated reports", "monthly", "var 2m", "open report", "download pdf", "print", "year", "report id", "enterprises", "visitors", "generated"],
    sections: [
      {
        heading: "Find the month",
        steps: [
          { text: "Open Consolidated Reports.", result: "Monthly (VAR 2M) lists the newest year's monthly reports, latest month first." },
          { text: "Choose another Year if you need to.", result: "The list changes to that year." },
        ],
        terms: [
          { term: "Enterprises", definition: "How many enterprises' reports it includes, out of those expected when it was last generated, such as 12 of 12." },
          { term: "Visitors", definition: "The month's total visitors." },
          { term: "Generated", definition: "The day it was first generated." },
          { term: "Status", definition: "Consolidated (final), Draft or Archived." },
        ],
      },
      {
        heading: "Open, download or print it",
        steps: [
          { text: "Select the month.", result: "Monthly report (VAR 2M) opens with the full form: every enterprise's row and the Total of this Month." },
          { text: "Select Download PDF.", result: "The PDF downloads, named after the report ID, with page numbers." },
          { text: "Or select Print.", result: "Your browser's print window opens with the form." },
        ],
        callouts: [{ tone: "tip", text: "From Reports, the View report link under the title opens the month's report here directly." }],
      },
    ],
    relatedArticleIds: ["staff-annual-report", "staff-final-reports", "staff-print-pdf"],
    page: { label: "Open Consolidated Reports", path: "consolidated-reports" },
  },
  {
    id: "staff-annual-report",
    title: "Download the annual report (VAR 3M)",
    summary: "Open a year's VAR 3M, see which months it counts, and download or print it for DOT.",
    roles: ["staff"],
    category: "Report management",
    kind: "guide",
    keywords: ["annual report", "var 3m", "year", "yearly", "months included", "waiting", "domestic", "foreign", "download", "print"],
    sections: [
      {
        heading: "Open the year",
        steps: [
          { text: "In Consolidated Reports, choose Annual (VAR 3M).", result: "One row for each year with at least one final month." },
          {
            text: "Read Months included and Status.",
            result: "Months included says how many of the 12 months are final, and how many drafts are not counted. Status shows Waiting until all 12 months are consolidated.",
          },
          { text: "Select the year.", result: "Annual report (VAR 3M) opens: each month's Domestic, Foreign and Total for every attraction, with the year's totals." },
          { text: "Select Download PDF or Print.", result: "The PDF is named VAR3M with the year." },
        ],
      },
      {
        heading: "What it counts",
        bullets: [
          "Only final monthly reports. A month that is still a draft is left out until it is final, and a note on the form says so.",
          "Domestic and Foreign are blank where an enterprise did not record residence; the total still counts those visitors.",
        ],
        callouts: [{ tone: "tip", text: "Before sending the year to DOT, check that Months included reads 12 of 12 and Status reads Consolidated." }],
      },
    ],
    relatedArticleIds: ["staff-consolidated-reports", "staff-var-forms", "staff-draft"],
    page: { label: "Open Consolidated Reports", path: "consolidated-reports?tab=annual" },
  },
  {
    id: "staff-report-statuses",
    title: "Report statuses explained",
    summary: "What Pending, Missing and Submitted, Waiting, Reviewing, Accepted and Consolidated, and the consolidated report statuses mean.",
    roles: ["staff"],
    category: "Report management",
    kind: "explainer",
    keywords: ["glossary", "status", "report status", "submitted", "pending", "missing", "waiting", "reviewing", "consolidated", "draft", "archived", "due date", "overdue"],
    sections: [
      {
        heading: "Submission: has the enterprise sent it?",
        terms: [
          { term: "Pending", definition: "Not sent yet, and not due yet. The Sent column shows the due date." },
          { term: "Missing", definition: "Not sent by the due date. The Sent column shows how many days overdue." },
          { term: "Submitted", definition: "Sent. A sent report cannot be replaced." },
        ],
        callouts: [{ tone: "note", text: "Reports are due on the 10th of the following month, unless IT changed the due day in System settings." }],
      },
      {
        heading: "Staff review: where is it with you?",
        terms: [
          { term: "Waiting", definition: "There is no report to review yet." },
          { term: "Reviewing", definition: "Sent, and waiting for you to accept it." },
          { term: "Accepted", definition: "You accepted it. It is not in the month's consolidated report yet: Generate, Update draft or Finalize adds it." },
          { term: "Consolidated", definition: "It is in the month's consolidated report, a draft or the final one." },
        ],
      },
      {
        heading: "Consolidated reports",
        terms: [
          { term: "Consolidated", definition: "A final monthly report: every expected enterprise's report is in it. It counts in the annual VAR 3M." },
          { term: "Draft", definition: "Made before every report was in. It is updated from Reports and is not counted in the VAR 3M until it is final." },
          { term: "Archived", definition: "Set aside, and not counted in the VAR 3M." },
          { term: "Waiting (annual)", definition: "The year's VAR 3M while fewer than 12 months are final." },
        ],
      },
    ],
    relatedArticleIds: ["staff-submit-reports", "staff-draft", "report-cycle"],
  },
  {
    id: "staff-var-forms",
    title: "VAR 1, VAR 2M and VAR 3M explained",
    summary: "The three DOT visitor record forms, which of them TANAW fills in, and where you find each one.",
    roles: ["staff"],
    category: "Report management",
    kind: "explainer",
    keywords: ["var 1", "var 2m", "var 3m", "var 2", "dot forms", "tourism attraction visitor record", "forms", "difference", "monthly", "annual", "daily"],
    sections: [
      {
        heading: "The forms",
        terms: [
          {
            term: "VAR 1",
            definition: "The enterprise's own daily record of visitors. The enterprise keeps it in the TANAW desktop app; the web portal does not show it.",
          },
          {
            term: "VAR 2M",
            definition:
              "The LGU's monthly report: one row per attraction, with visitors by place of residence and sex, and the Total of this Month. Each enterprise's report is one row of it; the consolidated report is the whole form.",
          },
          { term: "VAR 3M", definition: "The LGU's annual report: January to December, with Domestic, Foreign and Total for each attraction, from the year's final VAR 2M reports." },
        ],
      },
      {
        heading: "Where to find each",
        bullets: [
          "An enterprise's row of the VAR 2M: open its report in Reports.",
          "The month's full VAR 2M: Consolidated Reports, Monthly (VAR 2M).",
          "The year's VAR 3M: Consolidated Reports, Annual (VAR 3M).",
        ],
        callouts: [{ tone: "note", text: "The forms follow DOT's layout on screen, in print and in the PDF." }],
      },
    ],
    relatedArticleIds: ["staff-read-report", "staff-annual-report", "staff-consolidated-reports"],
  },

  // ---------- Notifications ----------
  {
    id: "staff-notifications",
    title: "Report notifications and the bell",
    summary: "What the bell tells you, where a notification takes you, and how to mark them read.",
    roles: ["staff"],
    category: "Notifications",
    kind: "guide",
    keywords: ["notifications", "bell", "enterprise report submitted", "unread", "mark all read", "view all notifications", "new report"],
    recommended: true,
    sections: [
      {
        heading: "What you are told",
        paragraphs: [
          "Staff get one kind of notification: Enterprise Report Submitted, each time an enterprise sends its monthly report. It names the enterprise, the report ID and the month.",
        ],
      },
      {
        heading: "Read them",
        steps: [
          { text: "Select the bell in the top bar. A red count on it is how many you have not read.", result: "Your newest notifications, with unread ones in bold, or All caught up." },
          { text: "Select a notification.", result: "It is marked read and Reports opens on the current reporting month." },
          { text: "Select View all notifications for the full list.", result: "The Notifications page lists every one, newest first." },
        ],
        callouts: [{ tone: "tip", text: "Select Mark all read to clear every unread mark at once." }],
      },
    ],
    relatedArticleIds: ["staff-submit-reports", "staff-monthly-routine"],
    page: { label: "Open Notifications", path: "notifications" },
  },

  // ---------- Requests and IT support ----------
  {
    id: "staff-get-help",
    title: "Get help from IT",
    summary: "Who to ask when something in TANAW, your account or an enterprise's account needs fixing.",
    roles: ["staff"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["help", "support", "it", "contact it", "request", "problem", "contact support", "cannot sign in", "account problem", "enterprise problem"],
    sections: [
      {
        heading: "Ask the right person",
        terms: [
          { term: "Your account", definition: "IT looks after Staff accounts: your role, your sign-in email and your access. Ask the IT personnel in your office." },
          { term: "An enterprise's account or desktop app", definition: "IT registers enterprises and helps them with the desktop app. Enterprises send their own requests to IT from the desktop app." },
          { term: "A report an enterprise sent", definition: "A sent report cannot be changed. If it looks wrong, ask the enterprise; it can tell IT about a report problem from the desktop app." },
          { term: "TANAW itself", definition: "If a page keeps failing to load for you and others, tell IT." },
        ],
      },
      {
        heading: "If you cannot sign in",
        steps: [
          { text: "On the sign-in page, select Contact support.", result: "The Contact support window opens." },
          {
            text: "Enter Your name, Your email and Describe the sign-in issue, then select Record support request.",
            result: "IT and Admin receive it and reply to the email you gave.",
          },
        ],
        callouts: [{ tone: "tip", text: "Never send your password in a request or a message. IT never needs it." }],
      },
    ],
    relatedArticleIds: ["account-session-help", "page-not-loading"],
  },

  // ---------- Troubleshooting ----------
  {
    id: "staff-generate-disabled",
    title: "Generate consolidated report cannot be used",
    summary: "Why the Generate consolidated report button is greyed out, and what to do for each reason.",
    roles: ["staff"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["generate disabled", "greyed out", "grayed out", "cannot generate", "button disabled", "accept at least one report", "already final", "no reports have been sent", "update draft"],
    commonIssue: true,
    sections: [
      {
        heading: "Read the line under the title",
        paragraphs: ["When the button cannot be used, a line under the page title says why. Find it below."],
        terms: [
          { term: "No reports have been sent for the month yet", definition: "Wait for enterprises to send their reports, or remind them." },
          { term: "Accept at least one report to generate the consolidated report", definition: "Reports were sent but none accepted. Open each Reviewing report and select Accept report." },
          { term: "Accept another enterprise's report to update the draft", definition: "A draft exists and every accepted report is already in it. Accept a newly sent report first." },
          { term: "The consolidated report is final", definition: "The month is done. Open it in Consolidated Reports with View report." },
        ],
      },
      {
        heading: "Still greyed out?",
        steps: [
          { text: "Check the reporting month at the top of Reports.", result: "You may be looking at another month than the one you meant." },
          { text: "Reload the page.", result: "If Reports could not be loaded, the button stays off until the list loads." },
        ],
      },
    ],
    relatedArticleIds: ["staff-final-reports", "staff-draft", "staff-submit-reports"],
  },
  {
    id: "staff-enterprise-not-listed",
    title: "An enterprise is not in the Reports list",
    summary: "Which enterprises Reports lists for a month, and why one you expect may be missing.",
    roles: ["staff"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["enterprise missing", "not listed", "not in list", "missing enterprise", "deactivated", "new enterprise", "invitation", "unassigned"],
    sections: [
      {
        heading: "Who is listed",
        paragraphs: [
          "Reports lists every enterprise whose account is active and set up: the owner accepted the invitation from IT. An enterprise that was deactivated still shows for the months it sent a report.",
        ],
      },
      {
        heading: "Why one may be missing",
        bullets: [
          "Its owner has not accepted the invitation yet, so the enterprise cannot send reports.",
          "IT deactivated it, and it sent no report for this month.",
          "A search or filter is hiding it. Select Clear filters.",
          "You are looking at another reporting month.",
        ],
        callouts: [{ tone: "tip", text: "An enterprise with no barangay set shows Unassigned under its name. Ask IT to complete its details." }],
      },
    ],
    relatedArticleIds: ["staff-filter-reports", "staff-get-help"],
  },
  {
    id: "staff-print-pdf",
    title: "A report will not print, or a PDF downloaded instead",
    summary: "What happens when your browser cannot print a report, and how to print the PDF instead.",
    roles: ["staff"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["print", "printing", "pdf", "download", "could not print", "pdf downloaded instead", "printer", "blank page"],
    sections: [
      {
        heading: "The PDF downloaded instead",
        paragraphs: [
          "If your browser cannot print the report, TANAW downloads the PDF instead and says so: This browser could not print the report, so the PDF was downloaded instead.",
        ],
        steps: [
          { text: "Open the PDF from your downloads.", result: "It holds the same form, with page numbers." },
          { text: "Print it from your PDF viewer.", result: "Choose your printer there as usual." },
        ],
      },
      {
        heading: "Before sending a report to DOT",
        bullets: [
          "Check that it is not marked DRAFT - NOT FINAL.",
          "Check the month or year in the window's title, and the report ID in the file name.",
        ],
      },
    ],
    relatedArticleIds: ["staff-consolidated-reports", "staff-annual-report"],
  },
];
