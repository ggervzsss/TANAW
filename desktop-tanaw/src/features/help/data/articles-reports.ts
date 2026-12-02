import type { HelpArticle } from "../model/help-articles";

/*
 * Reports. An enterprise sends one report per month; a report TANAW accepted is final. The due
 * day is the 10th of the following month unless the City set a different one, so articles say so.
 */

export const reportArticles: HelpArticle[] = [
  {
    id: "monthly-report-overview",
    title: "How monthly reports work",
    summary: "Each month you send the City Tourism Office one visitor report, the DOT VAR 1 form, built from TANAW's counts. Here is the whole cycle.",
    category: "Reports",
    kind: "explainer",
    keywords: ["monthly report", "var 1", "var1", "dot", "department of tourism", "report cycle", "one report per month", "deadline", "due", "consolidated"],
    recommended: true,
    sections: [
      {
        heading: "The report",
        paragraphs: [
          "The report is the Department of Tourism's Tourism Attraction Visitor Record (VAR 1). It lists every day of the month with the visitors TANAW counted and where they came from, split into male and female.",
          "TANAW fills in the visitors it counted. You add visitors from other cities, other provinces and abroad when you know them; everyone else counts as This City.",
        ],
      },
      {
        heading: "The monthly cycle",
        steps: [
          { text: "During the month, TANAW counts visitors every day.", result: "Create Reports shows the month as it builds up." },
          { text: "From the 1st of the following month, the report can be submitted.", result: "Before then, Submission opens on … shows under Submit Report." },
          { text: "You review the form and send it by the due date.", result: "The report is Submitted, and LGU Staff review it." },
          { text: "The City Tourism Office includes it in the City's consolidated report.", result: "Its status becomes Consolidated." },
        ],
      },
      {
        heading: "Due date",
        paragraphs: [
          "A report is due on the 10th of the following month, Philippine time, unless the City has set a different due day. After the due date it shows as Missing. A Missing report can still be submitted, so send it as soon as you can.",
        ],
      },
      {
        heading: "One report per month",
        paragraphs: ["Each month takes one report. Once TANAW accepts it, it is final: it cannot be edited, sent again or replaced. Check the figures in Review Report Form before you submit."],
        callouts: [{ tone: "note", text: "The only time you send a month again is when TANAW did not accept the upload. See When TANAW does not accept a report." }],
      },
    ],
    relatedArticleIds: ["create-report", "report-statuses", "visitor-details", "report-not-accepted"],
  },
  {
    id: "create-report",
    title: "Prepare and submit your monthly report",
    summary: "Check the month's counts, add visitor origins if you know them, review the VAR 1 form and send it to the LGU.",
    category: "Reports",
    kind: "guide",
    keywords: ["create report", "submit report", "send report", "review report form", "submit form", "monthly report", "tourism period", "notes", "reference"],
    recommended: true,
    page: { label: "Open Reports", destination: "reports" },
    sections: [
      {
        heading: "Open the month",
        steps: [
          {
            text: "Open Reports. Create Reports opens first, on the current month.",
            result: "Monthly DOT Visitor Report shows your Tourism Site / Attraction, its Tourism Attraction type and the Tourism Period.",
          },
          { text: "To choose another month, open the Tourism Period and use the arrows beside the month's name.", result: "The calendar marks each day's state for that month." },
        ],
      },
      {
        heading: "Check the counts",
        paragraphs: ["Visitor counted by TANAW shows the month's visitors. It is Read only, because it is loaded automatically from your cameras."],
      },
      {
        heading: "Add visitor details",
        paragraphs: [
          "Choose a day in the Tourism Period calendar to open its Visitor Details. Each day with visitors needs its details before you can submit: enter visitors from Other City, Other Provinces or Foreign, or select All from This City. See Enter where visitors came from.",
        ],
      },
      {
        heading: "Add notes (optional)",
        paragraphs: ["Type notes about events, closures or estimates in the box marked Optional. They appear on the report's supporting pages."],
        callouts: [{ tone: "note", text: "Notes are kept only while TANAW stays open, so add them just before you submit." }],
      },
      {
        heading: "Review and submit",
        steps: [
          { text: "Select Review Report Form.", result: "The VAR 1 form opens as it will be sent. Use Zoom In, Zoom Out, Fit to Page or Actual Size (100%) to read it. To change something, select Edit: the month opens in Create Reports." },
          {
            text: "Select Submit Form in the preview, or close it and select Submit Report.",
            result: "A window asks you to confirm sending the month's report to the LGU, with the visitors counted, where they came from and the days included.",
          },
          { text: "Check the figures and select Send report.", result: "Report sent. Reference REP-… appears, and the month shows when it was sent and its reference." },
        ],
        callouts: [
          { tone: "warning", text: "After you send a report you cannot edit it, and once TANAW accepts it, it cannot be replaced." },
          { tone: "note", text: "Without a connection, Report saved on this computer appears instead. TANAW sends it by itself when the connection is back." },
        ],
      },
      {
        heading: "After you send it",
        terms: [
          { term: "Waiting for Staff review", definition: "TANAW received it. City Tourism Office staff will review it." },
          { term: "Accepted by Staff", definition: "Staff accepted it for the City's consolidated report." },
          { term: "Included in the consolidated report", definition: "The City included it, and its status is Consolidated." },
          { term: "Waiting to send", definition: "Saved on this computer. It uploads when the connection is back." },
          { term: "Not accepted by TANAW", definition: "TANAW refused the upload. See When TANAW does not accept a report." },
        ],
      },
    ],
    relatedArticleIds: ["visitor-details", "report-wont-submit", "reports-history", "report-statuses"],
  },
  {
    id: "visitor-details",
    title: "Enter where visitors came from",
    summary: "Each day with visitors needs its visitor details: enter visitors from other cities, other provinces and abroad, or confirm that all came from This City.",
    category: "Reports",
    kind: "guide",
    keywords: ["visitor details", "origin", "origins", "this city", "other city", "other provinces", "foreign", "male", "female", "demographics", "day picker", "calendar"],
    page: { label: "Open Reports", destination: "reports" },
    sections: [
      {
        heading: "How it works",
        paragraphs: [
          "This City is counted by TANAW and locked. Its male and female figures are TANAW's estimates from the cameras. The visitors you enter for Other City, Other Provinces and Foreign are taken out of This City, so the Grand Total always equals what TANAW counted.",
        ],
      },
      {
        heading: "Enter a day",
        steps: [
          { text: "In Create Reports, open the Tourism Period and choose a day.", result: "Visitor Details shows that day, and says what its total must equal." },
          { text: "Enter the Male and Female visitors for Other City, Other Provinces and Foreign. Leave a box empty for none. If everyone came from This City, select All from This City." },
          { text: "Choose the next day.", result: "Your figures save on this computer as you type." },
        ],
      },
      {
        heading: "Read the calendar",
        paragraphs: ["The calendar's heading says All visitor details entered, or how many days still need them. Days after today cannot be chosen. The legend under the calendar explains each mark."],
        terms: [
          { term: "Check", definition: "Visitor details entered. The day needs nothing more." },
          { term: "Red dot", definition: "Visitor details not entered yet. Enter them, or select All from This City, before you submit." },
          { term: "Grey date", definition: "No visitors counted. TANAW recorded no visitors on this day." },
          { term: "Red ring", definition: "The origins entered for the day add up to more than TANAW counted. Lower them." },
        ],
      },
      {
        heading: "If the origins add up to too much",
        paragraphs: [
          "These origins add up to more than the visitors TANAW counted can appear when the counts change after you typed. Lower the numbers for that day. Under Submit Report, the Show button takes you to the first day to fix. It also takes you to a day still without visitor details.",
        ],
        callouts: [{ tone: "note", text: "Reports sent before daily entry show their monthly origins only." }],
      },
    ],
    relatedArticleIds: ["create-report", "report-wont-submit"],
  },
  {
    id: "report-statuses",
    title: "Report statuses and due dates",
    summary: "Pending, Submitted, Missing and Consolidated: what each means, and when a month is due.",
    category: "Reports",
    kind: "explainer",
    keywords: ["status", "pending", "submitted", "missing", "consolidated", "due date", "deadline", "overdue", "late", "waiting to send", "correction"],
    sections: [
      {
        heading: "Statuses",
        terms: [
          { term: "Pending", definition: "Not received by TANAW yet, and not past its due date. This covers the month in progress, a month waiting to upload and a month TANAW did not accept." },
          { term: "Submitted", definition: "TANAW received the report, and LGU Staff review it." },
          { term: "Missing", definition: "Not received, and the due date has passed. You can still submit it." },
          { term: "Consolidated", definition: "The City Tourism Office included the report in the City's consolidated report." },
        ],
      },
      {
        heading: "Due dates",
        paragraphs: [
          "A month can be submitted from the 1st of the following month, and it is due on the 10th, Philippine time, unless the City has set a different due day. Reports History shows Due and the date under a month still to send, or Was due once the date has passed.",
        ],
      },
      {
        heading: "Other labels you may see",
        terms: [
          { term: "Waiting to send", definition: "Saved on this computer. TANAW sends it when the connection is back." },
          { term: "Not accepted by TANAW", definition: "TANAW refused the upload. Open the month and choose Fix and send again." },
          { term: "Correction", definition: "A month being fixed after TANAW did not accept it." },
          { term: "TANAW-DRAFT, PENDING-…", definition: "The report IDs of months not sent yet: the current month, and a month that has ended." },
        ],
      },
    ],
    relatedArticleIds: ["monthly-report-overview", "reports-history", "report-not-accepted"],
  },
  {
    id: "reports-history",
    title: "Find, print and download past reports",
    summary: "Reports History lists every month with its status. Open one to read its VAR 1 form, print it or save it as a PDF.",
    category: "Reports",
    kind: "guide",
    keywords: ["reports history", "history", "past reports", "print", "download", "pdf", "filter", "search reports", "copy"],
    page: { label: "Open Reports History", destination: "reports-history" },
    sections: [
      {
        heading: "Find a report",
        steps: [
          {
            text: "Open Reports and choose Reports History.",
            result: "Report History lists each report with its Report ID, Reporting Period, Visitor Counted, Status, Date Submitted and Time.",
          },
          { text: "Narrow the list with Reporting Period (This year at first) and Reporting Status. Reporting Period shows a year of months: use the arrows to change the year, then choose a month, All of the year, or All periods." },
          { text: "Select Search reports and type part of a report ID, a month or a status." },
        ],
      },
      {
        heading: "Print or download",
        steps: [
          { text: "Select the report's row.", result: "Review Report Form opens with its VAR 1 form." },
          {
            text: "Select Print, or Download PDF.",
            result: "Print opens the print window for the form alone, A4 landscape. Download PDF saves a file named after the report ID, ending in DOT-Visitor-Attraction.pdf.",
          },
        ],
        callouts: [
          {
            tone: "note",
            text: "Print and Download PDF appear once TANAW holds the report (Submitted or Consolidated). A month not sent yet shows Submit Form instead, which opens it in Create Reports, and Edit, which opens it there to change it.",
          },
        ],
      },
      {
        heading: "What the PDF holds",
        bullets: [
          "The VAR 1 form over two pages: days 1 to 14, then the rest of the month with the monthly totals.",
          "Supporting pages with the report ID, attraction, period, the camera counting notes and your notes.",
          "A page number on every page.",
        ],
      },
    ],
    relatedArticleIds: ["report-statuses", "create-report"],
  },
  {
    id: "report-not-accepted",
    title: "When TANAW does not accept a report",
    summary: "If TANAW refuses a report's upload, the report stays on this computer. Fix it and send it again, or ask IT.",
    category: "Reports",
    kind: "troubleshooting",
    keywords: ["not accepted", "refused", "rejected", "fix and send again", "ask it for help", "report problem", "upload failed", "message from tanaw"],
    commonIssue: true,
    supportView: "tickets",
    sections: [
      {
        heading: "What you see",
        paragraphs: [
          "Create Reports shows TANAW did not accept this report. The report is saved on this computer, but LGU Staff have not received it, and TANAW will not try to send it again on its own. Message from TANAW gives the reason, with the report's reference.",
          "Reports History shows Not accepted by TANAW under the month, with TANAW's reason or No reason given.",
        ],
      },
      {
        heading: "Fix and send again",
        steps: [
          { text: "Read the Message from TANAW, then select Fix and send again.", result: "The month opens as a draft that starts from the refused report's figures." },
          { text: "Correct the visitor details or notes." },
          { text: "Select Review Report Form, then Submit Report, and check the figures.", result: "The window asks Send the corrected report?" },
          { text: "Select Send report.", result: "Corrected report sent. appears. The refused report stays in Reports History." },
        ],
      },
      {
        heading: "Ask IT for help",
        paragraphs: [
          "If you are not sure what to fix, select Ask IT for help. Requests opens with a Report problem request already filled in with the reference, the month and TANAW's message. Add anything you know and select Send Request.",
        ],
      },
      {
        heading: "Not accepted, or just waiting?",
        terms: [
          { term: "Waiting to send", definition: "TANAW could not be reached. Nothing to do: the report is sent by itself when the connection is back." },
          { term: "Not accepted by TANAW", definition: "TANAW answered and refused it. It is not sent again by itself; use Fix and send again." },
        ],
      },
    ],
    relatedArticleIds: ["report-wont-submit", "send-request", "offline-sync"],
  },
];
