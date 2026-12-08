import type { HelpArticle } from "../model/helpArticles";

/*
 * Admin portal articles. Every label below is written as the Admin screens show it: Dashboard,
 * Enterprise (Registered Enterprises and Enterprise Details), Reports (Enterprise Reports), Recent
 * Activity, Requests, the Alerts button and General Settings. Articles every role reads, and the
 * report cycle Admin shares with Staff, are in sharedArticles.ts.
 */

export const adminArticles: HelpArticle[] = [
  // ---------- Getting started ----------
  {
    id: "admin-portal-tour",
    title: "Get to know the Admin portal",
    summary: "What the Admin portal is for, the pages it has, and what Admin can and cannot change.",
    roles: ["admin"],
    category: "Getting started",
    kind: "explainer",
    keywords: ["overview", "tour", "admin portal", "pages", "navigation", "top bar", "menu", "what can admin do"],
    recommended: true,
    sections: [
      {
        heading: "What the Admin portal is for",
        paragraphs: [
          "TANAW counts visitors at San Pedro's registered tourism enterprises with cameras run by a desktop app at each place. The Admin portal is where you watch that activity across the city: how busy places are, which cameras need attention, who has sent their monthly report, and what people have asked IT for.",
          "Most of the Admin portal is for reading and following up. IT registers enterprises and handles requests, Staff review reports, and each enterprise runs its own desktop app.",
        ],
      },
      {
        heading: "The pages",
        terms: [
          { term: "Dashboard", definition: "Opens when you sign in. The map of San Pedro, Most Visited, Peak Occupancy, Recent Activity and Recent Requests." },
          { term: "Recent Activity", definition: "Everything that happened in TANAW, newest first. Open it from the Dashboard with View all activity." },
          { term: "Requests", definition: "What people asked IT for, and where each request stands. Open it from the Dashboard with View all requests. You can add a note for IT." },
          { term: "Enterprise", definition: "Registered Enterprises: every place TANAW monitors, with its camera status. Select a place to open Enterprise Details." },
          { term: "Reports", definition: "Enterprise Reports: who sent their monthly report, when, and where it is in Staff review." },
        ],
        callouts: [{ tone: "note", text: "Recent Activity and Requests belong to the Dashboard, so Dashboard stays highlighted in the top bar while you are on them." }],
      },
      {
        heading: "The top bar",
        bullets: [
          "Dashboard, Enterprise and Reports take you to the main pages. On a phone, they are behind the menu button.",
          "The TANAW Insights button (speech bubbles) opens a panel where you ask about visitors, alerts, cameras and reports in English or Tagalog.",
          "The Alerts button (a triangle) shows how many live alerts there are. Select it to see each one.",
          "Your name opens the account menu: General Settings, Help Center and Sign Out. Select your photo or initials to edit your profile.",
        ],
      },
      {
        heading: "What Admin can and cannot change",
        paragraphs: [
          "You can change your own profile, password, two-step verification, theme and text size, and add notes for IT on requests. You cannot edit an enterprise, its opening hours or closures, a report or a request's progress. IT and Staff do those, and the Admin pages show you the result.",
        ],
      },
    ],
    relatedArticleIds: ["admin-first-day", "tanaw-roles", "admin-dashboard-guide"],
    page: { label: "Open Dashboard", path: "dashboard" },
  },
  {
    id: "admin-first-day",
    title: "Your first day: a checklist",
    summary: "Secure your account, set up the portal the way you like it, and learn where the important pages are.",
    roles: ["admin"],
    category: "Getting started",
    kind: "guide",
    keywords: ["first day", "checklist", "new admin", "start", "onboarding", "setup", "begin"],
    recommended: true,
    sections: [
      {
        heading: "Secure your account",
        steps: [
          { text: "Open the account menu, choose General Settings, then Password & Security. If someone else set your password, change it now.", result: "TANAW confirms Password updated." },
          { text: "Under Two-Step Verification (2FA), select Set up 2FA and follow the three steps.", result: "Authenticator app shows Enabled, and you have saved 8 recovery codes somewhere safe." },
          { text: "Choose Profile Information. Check your name, add a phone number if you like, and select Save changes.", result: "Your name and photo show in the top bar." },
        ],
      },
      {
        heading: "Make it comfortable",
        steps: [
          { text: "Choose Appearance. Pick a Theme and a Text size.", result: "The portal changes at once and saves your choice." },
          { text: "Select Back to leave General Settings.", result: "You return to the page you came from." },
        ],
      },
      {
        heading: "Learn the main pages",
        steps: [
          { text: "On the Dashboard, read the map legend and point at a pin.", result: "The pin's name, state, cameras and the people inside now appear." },
          { text: "Select the Alerts button in the top bar.", result: "Alerts lists anything that needs attention right now, or Nothing needs attention right now." },
          { text: "Select Enterprise, search for a place you know and open it.", result: "Enterprise Details shows its cameras, visitors, trend and opening hours." },
          { text: "Select Reports.", result: "Enterprise Reports opens on the latest month due, with each enterprise's submission and review status." },
          { text: "Go back to the Dashboard and select View all requests under Recent Requests.", result: "Requests lists what people asked IT for, newest first." },
        ],
        callouts: [{ tone: "tip", text: "Help Center is always in the account menu. Search it for any word you see on a screen." }],
      },
    ],
    relatedArticleIds: ["admin-portal-tour", "account-two-step", "display-preferences"],
  },

  // ---------- Dashboard and analytics ----------
  {
    id: "admin-dashboard-guide",
    title: "Read the Dashboard",
    summary: "Choose dates for Most Visited and Peak Occupancy, pick a place, and follow Recent Activity and Recent Requests.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "guide",
    keywords: ["dashboard", "most visited", "peak occupancy", "date range", "today", "last 7 days", "barangays", "categories", "place picker", "recent activity", "recent requests", "figures"],
    recommended: true,
    sections: [
      {
        heading: "What the Dashboard shows",
        paragraphs: [
          "The Dashboard opens when you sign in: visitor activity and important updates across San Pedro. The map of San Pedro comes first, with Most Visited and Peak Occupancy next to it, then Recent Activity and Recent Requests.",
        ],
      },
      {
        heading: "Choose the dates",
        steps: [
          { text: "Select the date range button beside Most Visited.", result: "The choices are Today, Last 7 days, Month, Year and Custom range." },
          { text: "Choose a range. For Custom range, pick the first and last day, then select Apply.", result: "Most Visited and Peak Occupancy both change to the new dates." },
        ],
        callouts: [{ tone: "note", text: "Camera history covers the last 30 days. Older days count in Most Visited only when the enterprise's monthly report covers them." }],
      },
      {
        heading: "Most Visited",
        steps: [
          {
            text: "Choose Enterprises, Barangays or Categories.",
            result: "The list shows the top places, barangays or categories by visitors, from camera counts, for example Top 5 enterprises by visitors.",
          },
          { text: "If the list says No visitors were counted for this range yet, choose a longer range.", result: "Places with counts in that range appear." },
        ],
      },
      {
        heading: "Peak Occupancy",
        steps: [
          { text: "Read the line above the chart, such as Peak 96 at 6 PM.", result: "That is the most people inside at once in the range, and when." },
          {
            text: "To see one place, select All of San Pedro and search for an enterprise or barangay.",
            result: "The chart changes to that place. Choose All of San Pedro again for every monitored enterprise combined.",
          },
          { text: "Point at the chart.", result: "The line changes to the most people inside at that time." },
        ],
      },
      {
        heading: "Recent Activity and Recent Requests",
        paragraphs: [
          "Recent Activity shows the latest actions and updates across TANAW; Recent Requests shows the latest requests people sent to IT. Select a row to open it, or View all activity and View all requests for the full pages.",
        ],
      },
    ],
    relatedArticleIds: ["admin-map-navigation", "admin-visitor-figures", "admin-recent-activity"],
    page: { label: "Open Dashboard", path: "dashboard" },
  },
  {
    id: "admin-tanaw-insights",
    title: "Ask TANAW Insights about San Pedro",
    summary: "Ask in plain English or Tagalog about visitors, live occupancy, alerts, cameras, monthly reports and requests across San Pedro.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "guide",
    keywords: ["tanaw insights", "insights", "assistant", "chat", "chatbot", "ask", "question", "tagalog", "english", "visitors", "compare", "most visited", "missing reports"],
    sections: [
      {
        heading: "Ask a question",
        steps: [
          { text: "Select the speech bubbles button in the top bar. It is there on every Admin page.", result: "The TANAW Insights panel opens on the right, with questions to try under Try asking." },
          { text: "Select a suggestion, or type a question and press Enter.", result: "Checking TANAW's records… shows, then the answer, with the period and time it is based on." },
          { text: "Select a link under an answer, such as Open Enterprise Reports, to go to that page.", result: "The panel stays open beside the page, so you can keep asking." },
          { text: "Select X in the panel, press Escape, or select the button in the top bar again to close it.", result: "Your conversation stays until you sign out." },
        ],
      },
      {
        heading: "What you can ask",
        bullets: [
          "How many people are inside right now, and which places are busy, closed or offline.",
          "Visitors for today, yesterday, this week, a month such as November, or a year, for San Pedro, one enterprise, a barangay or a category.",
          "The most and least visited places, barangays or categories, and the top 3, 5 or 10.",
          "Comparisons, such as Compare this month with last month, or Compare Pilgrim Church and Sampaguita Gardens.",
          "The busiest time of a day or the busiest day of a range.",
          "Active alerts, cameras that are not counting, and desktop apps that are offline.",
          "Who has not sent a month's report, where reports are in Staff review, and the month's VAR2M.",
          "Open requests and how many IT has not picked up yet.",
        ],
      },
      {
        heading: "Dates and places it assumes",
        paragraphs: [
          "When a question names no dates, TANAW Insights uses the dates on screen: the Dashboard's date range, the reporting month on Enterprise Reports, or the range on an enterprise's page. Elsewhere it uses today. On an enterprise's page, a question that names no place is about that enterprise. Report questions with no month are about last month, the one being reported now.",
        ],
      },
      {
        heading: "Language",
        paragraphs: ["Choose Auto, English or Tagalog beside Reply in. Auto answers in the language of the question, and Taglish counts as Tagalog."],
      },
      {
        heading: "What it cannot do",
        bullets: ["Change settings, review reports or reply to requests for you.", "Forecast, or answer questions that are not about TANAW's records.", "Show anything the Admin pages do not already show."],
        callouts: [
          { tone: "note", text: "TANAW Insights is not an internet chatbot. It reads TANAW's own records on the TANAW server; your questions are not sent anywhere else." },
          { tone: "tip", text: "Visitor totals follow Most Visited: whole past months come from the monthly reports enterprises sent, and other days from camera counts over the last 30 days." },
        ],
      },
    ],
    relatedArticleIds: ["admin-dashboard-guide", "admin-visitor-figures", "admin-map-navigation"],
    page: { label: "Open Dashboard", path: "dashboard" },
  },
  {
    id: "admin-map-navigation",
    title: "Navigate enterprises on the city map",
    summary: "Read pin colours, open a barangay, open a place's details, and use the alerts at the foot of the map.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "guide",
    keywords: ["map", "pin", "marker", "barangay", "enterprise", "legend", "map key", "camera status", "view details", "all barangays", "map labels", "reset map view", "zoom"],
    recommended: true,
    sections: [
      {
        heading: "What the pin colours mean",
        paragraphs: ["Each pin shows one state at a time. Offline comes first, then a camera that is not counting, then busier than usual."],
        terms: [
          { term: "Open and counting (green)", definition: "The place is open and its cameras are counting." },
          { term: "Busier than usual (amber)", definition: "More people are inside than usual for this day and hour." },
          { term: "A camera is not counting (red)", definition: "At least one camera stopped counting, so the place's figures are incomplete." },
          { term: "Desktop app offline (gray)", definition: "TANAW has not heard from the place's desktop app for a while, during its opening hours." },
          { term: "Closed now (faded)", definition: "The place is outside its opening hours or temporarily closed. A closed place is never shown as offline." },
        ],
        callouts: [{ tone: "tip", text: "On a phone, the legend folds behind the Map key button." }],
      },
      {
        heading: "Open a barangay and a place",
        steps: [
          {
            text: "On the Dashboard map, select a pin. Across the city, each barangay shows one pin: its busiest place.",
            result: "The map opens that barangay. The heading changes to the barangay's name and how many enterprises it has, and every pin there shows.",
          },
          { text: "Point at a pin to preview it.", result: "Its name, category, barangay and state show, with Cameras (how many are running) and Inside now." },
          { text: "Select a pin.", result: "A View details link with the place's name appears on the map." },
          { text: "Select View details.", result: "Enterprise Details opens for that place." },
          { text: "Select All barangays to see the whole city again.", result: "The map returns to San Pedro, Laguna." },
        ],
        callouts: [{ tone: "tip", text: "You can also select a barangay's outline to open it. The Map labels button shows or hides place names, and Reset map view, under the zoom buttons, returns to the whole city however far you zoomed or moved." }],
      },
      {
        heading: "Alerts at the foot of the map",
        paragraphs: ["When something needs attention, a line appears at the foot of the map, such as Camera not counting or More visitors than usual, with the place and since when."],
        steps: [
          { text: "Select Show to move the map to that place, or View all when there are several.", result: "The map shows the place, or a list of the alerts opens. Hide closes the list." },
          { text: "Select the dismiss button to hide the line.", result: "It stays hidden until the alerts change." },
        ],
      },
    ],
    relatedArticleIds: ["admin-statuses", "admin-find-enterprise", "admin-alerts"],
    page: { label: "Open Dashboard", path: "dashboard" },
  },
  {
    id: "admin-recent-activity",
    title: "Search and filter Recent Activity",
    summary: "Find who did what and when, narrow it by type and dates, open the details, and read the Busiest Enterprises rows.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "guide",
    keywords: ["recent activity", "activity", "log", "audit", "history", "who did", "filter", "date range", "busiest enterprises", "pinned", "still busy"],
    sections: [
      {
        heading: "Open Recent Activity",
        steps: [
          { text: "On the Dashboard, under Recent Activity, select View all activity.", result: "Recent Activity opens: everything that happened in TANAW this month, newest first." },
          { text: "Type in Search activity, person, or enterprise.", result: "Only matching activity stays in the list." },
          {
            text: "Choose an activity type, such as Reports or Monitoring.",
            result: "The list shows that type only. The line above the list says what you are seeing and how many records there are.",
          },
          { text: "Choose the dates: Today, Last 7 days, Month, Year or Custom range.", result: "The list covers those dates. Select Show all activity to clear the filters." },
        ],
      },
      {
        heading: "Read an activity",
        steps: [
          { text: "Select a row.", result: "Its details open: Performed by, What happened and Details, with the date, time and reference." },
          { text: "Use the link in the details, such as Open the request, Open Enterprise Reports or Open enterprise details.", result: "The page it is about opens." },
          { text: "Select Previous or Next to move through the list without closing the details.", result: "The next activity opens." },
        ],
      },
      {
        heading: "Busiest Enterprises rows",
        paragraphs: [
          "While a place is busier than usual, a row for it is pinned at the top of the first page, marked Busiest enterprises and Still busy, with the time it started. You see these rows under All Activity or Busiest Enterprises, when the dates include today.",
          "Select one to see the place on the Dashboard map. A row goes away by itself when the place is back to usual; nobody pins or unpins it.",
        ],
      },
    ],
    relatedArticleIds: ["admin-roles-activity", "admin-dashboard-guide"],
    page: { label: "Open Recent Activity", path: "activity" },
  },

  // ---------- Enterprises ----------
  {
    id: "admin-find-enterprise",
    title: "Find a place in Registered Enterprises",
    summary: "Search and filter the enterprises TANAW monitors, find the ones that need attention, and open a place's details.",
    roles: ["admin"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["registered enterprises", "enterprise", "search", "filter", "barangay", "attraction type", "attraction category", "camera status", "needs attention", "find a place"],
    recommended: true,
    sections: [
      {
        heading: "Search and filter",
        steps: [
          { text: "Select Enterprise in the top bar.", result: "Registered Enterprises opens. The figures at the top count Registered enterprises, Listed cameras and those that Need attention." },
          { text: "Type in Search: an enterprise, category or barangay.", result: "The list narrows as you type, and says how many enterprises it found." },
          { text: "Narrow it with Barangay, Attraction type, Attraction category or Camera status.", result: "Only places that match every filter stay. Select Clear filters to see them all again." },
          { text: "Select a row.", result: "Enterprise Details opens for that place." },
        ],
        callouts: [{ tone: "tip", text: "On a phone, the filters are behind the Filters button. Choose them, then select Done." }],
      },
      {
        heading: "Find the places that need attention",
        paragraphs: [
          "Under Needs attention, select Show these to list only the enterprises with a camera issue or no connection. The Cameras column says what is wrong, such as 1 camera not reporting or No connection since 2:10 PM.",
        ],
        terms: [
          { term: "Monitoring", definition: "Every camera is counting." },
          { term: "Camera issue", definition: "A camera is not reporting, updates are delayed, or a monitoring fault was reported." },
          { term: "No connection", definition: "TANAW is not hearing from the place's desktop app." },
          { term: "No cameras set up", definition: "The place has no cameras in TANAW yet." },
        ],
      },
    ],
    relatedArticleIds: ["admin-enterprise-details", "admin-statuses"],
    page: { label: "Open Registered Enterprises", path: "enterprises" },
  },
  {
    id: "admin-enterprise-details",
    title: "Read Enterprise Details",
    summary: "A place's connection, cameras, visitors, live occupancy, busiest hour and trend, for today or any dates.",
    roles: ["admin"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["enterprise details", "visitors today", "live occupancy", "busiest hour", "busiest day", "trend", "hourly", "daily", "monthly", "monitored locations", "cameras", "online", "offline"],
    sections: [
      {
        heading: "The top of the page",
        paragraphs: [
          "Under the place's name and address, tags show its connection (Online, Updates delayed or Offline), any camera that is not responding, its category and type, and the month it was registered.",
        ],
      },
      {
        heading: "The figures",
        terms: [
          { term: "Cameras", definition: "How many cameras are online right now, out of all of them, such as 3/4." },
          { term: "Visitors today", definition: "Unique visitors counted today. For other dates it reads Visitors." },
          { term: "Live occupancy", definition: "Visitors inside now. It is shown while the enterprise is online." },
          { term: "Busiest hour", definition: "The hour with the most people inside. For longer ranges it is the Busiest day." },
        ],
        callouts: [{ tone: "note", text: "A dash (—) means TANAW has no count to show, for example No camera updates today, or the place is offline." }],
      },
      {
        heading: "Look at other dates",
        steps: [
          {
            text: "Select the date range button at the top of the page and choose a range.",
            result: "Visitors, the busiest time and the trend cover those dates. The live figures stay on today and are marked Now.",
          },
          {
            text: "In the trend, choose Hourly for one day, or Daily or Monthly for longer ranges.",
            result: "The chart shows the most visitors inside at once in each hour, day or month. Only the busiest point is labelled.",
          },
        ],
      },
      {
        heading: "Monitored Locations",
        paragraphs: [
          "Each camera at the place is listed with its state: Monitoring, Starting, Stopped, Not responding or No connection. Stopped means counting was stopped on the enterprise's desktop app.",
        ],
        steps: [{ text: "When a camera needs IT, select Message IT about this camera.", result: "Requests opens. Find the request for that place and add a note for IT." }],
      },
    ],
    relatedArticleIds: ["admin-opening-hours", "admin-visitor-figures", "admin-camera-not-counting"],
    page: { label: "Open Registered Enterprises", path: "enterprises" },
  },
  {
    id: "admin-opening-hours",
    title: "Opening hours and temporary closures",
    summary: "Where a place's hours and closures come from, how to read them, and how they change the map and offline status.",
    roles: ["admin"],
    category: "Enterprises",
    kind: "explainer",
    keywords: ["opening hours", "hours", "closed", "closure", "temporary closures", "open now", "closed now", "temporarily closed", "holiday", "upcoming", "ended"],
    sections: [
      {
        heading: "Read the opening hours",
        paragraphs: [
          "Open Enterprise Details and scroll to Opening Hours. A badge says where the place stands now, such as Open now, until 5 PM, Closed now, opens 8 AM or Temporarily closed. Each day shows its hours, Open 24 hours or Closed, and any break; today is marked (today).",
          "If no hours are on record, TANAW counts the place as open at all hours.",
        ],
      },
      {
        heading: "Read the temporary closures",
        paragraphs: ["Temporary Closures lists the days a place is closed outside its usual hours, each marked Upcoming, Closed now or Ended, with the reason and who marked it."],
      },
      {
        heading: "How they change what you see",
        bullets: [
          "Outside its opening hours, or during a closure, a place's pin is faded on the map (Closed now).",
          "A place is only shown as offline during its opening hours, and never during a closure.",
          "No visitors are expected while a place is closed, so low or empty figures then are normal.",
        ],
      },
      {
        heading: "Who changes them",
        paragraphs: [
          "Admin can read opening hours and closures but not change them. IT enters the hours when the account is created, and the enterprise can change them in its desktop app. A closure is set by the enterprise in the desktop app, or by IT.",
        ],
        callouts: [
          { tone: "tip", text: "If a place shows offline when it is really closed, its hours are probably wrong. Ask IT to correct them, or the enterprise to update them in the desktop app." },
        ],
      },
    ],
    relatedArticleIds: ["admin-place-offline", "admin-statuses"],
  },

  // ---------- Report management ----------
  {
    id: "admin-enterprise-reports",
    title: "Check who sent their monthly report",
    summary: "Choose a reporting month, see each enterprise's submission and review status, and open a report's details.",
    roles: ["admin"],
    category: "Report management",
    kind: "guide",
    keywords: ["reports", "enterprise reports", "monthly report", "reporting month", "submitted", "pending", "missing", "staff review", "sent on", "reviewed by"],
    recommended: true,
    sections: [
      {
        heading: "See a month's reports",
        steps: [
          { text: "Select Reports in the top bar.", result: "Enterprise Reports opens on the latest month due, with one row for each enterprise registered by then." },
          { text: "To see another month, choose it in Reporting month.", result: "The list changes to that month. Missing reports come first, then Pending, then Submitted." },
          {
            text: "Search by enterprise, staff, or report ID, or filter by Enterprise or Submission status.",
            result: "The line above the list says how many of the enterprises match, such as 4 of 12 enterprises.",
          },
        ],
      },
      {
        heading: "Read a row",
        terms: [
          { term: "Sent on", definition: "When the enterprise sent the report, or Not sent." },
          { term: "Submission", definition: "Submitted, Pending (not sent, and not due yet) or Missing (not sent by the due date), with the due date or how many days overdue." },
          { term: "Staff review", definition: "Waiting (no report yet), Reviewing (sent, waiting for Staff) Accepted (accepted by Staff, not yet in the monthly report) or Consolidated (in the monthly report)." },
          { term: "Reviewed by", definition: "The Staff member who reviewed it, or Not reviewed." },
        ],
      },
      {
        heading: "Open a report's details",
        steps: [
          { text: "Select an enterprise's row.", result: "Its report page opens: the month's status, Cameras monitoring (such as 3/3) and Registered, and the contact person, email and phone once that month's report is sent. Select Enterprise Reports above the name to go back." },
          { text: "Read Report Submission History below.", result: "Every month of the year, with its status. See Read a report's history." },
          { text: "Close the details with the close button or Escape.", result: "You are back on the list, where you left it." },
        ],
        callouts: [{ tone: "note", text: "Admin can read reports but not accept or change them. Staff review the reports, and a sent report cannot be replaced." }],
      },
    ],
    relatedArticleIds: ["admin-report-history", "admin-report-statuses", "admin-report-missing"],
    page: { label: "Open Enterprise Reports", path: "reports" },
  },
  {
    id: "admin-report-history",
    title: "Read a report's history",
    summary: "See an enterprise's reports for a whole year, and the log of what happened to each month's report.",
    roles: ["admin"],
    category: "Report management",
    kind: "guide",
    keywords: ["report history", "report submission history", "report log", "year", "due date", "added to city summary", "review completed", "past reports"],
    sections: [
      {
        heading: "Open the history",
        steps: [
          { text: "In Enterprise Reports, select an enterprise's row.", result: "Its report page opens, with Report Submission History below." },
          { text: "To see another year, go back to Enterprise Reports, choose a month of that year in Reporting month, and open the enterprise again.", result: "The page shows that month, and the figures show how many reports were submitted, pending and missing that year." },
          {
            text: "Five months show at a time, newest first. Use Previous, Next or a page number under the list to see the rest of the year.",
            result: "Each reporting month shows its report ID, when it was sent, its statuses and who reviewed it. Select a column name, such as Sent on, to sort the whole year by it.",
          },
          { text: "Select a month.", result: "Its Report log opens under it." },
        ],
      },
      {
        heading: "Read the report log",
        terms: [
          { term: "Report submitted", definition: "The enterprise sent the report, with its report ID." },
          { term: "Review completed", definition: "Staff accepted it and marked it ready for the city summary." },
          { term: "Added to city summary", definition: "Staff included it in the month's consolidated report. Included in the draft means the consolidated report is not final yet." },
          { term: "Due date passed", definition: "No report was received by the due date." },
        ],
      },
    ],
    relatedArticleIds: ["admin-enterprise-reports", "admin-report-statuses"],
    page: { label: "Open Enterprise Reports", path: "reports" },
  },

  // ---------- Notifications, requests and IT support ----------
  {
    id: "admin-alerts",
    title: "Follow live alerts and the camera pop-up",
    summary: "Use the Alerts button, the camera-not-counting pop-up and the map alerts to see what needs attention now.",
    roles: ["admin"],
    category: "Notifications",
    kind: "guide",
    keywords: ["alerts", "live alerts", "notifications", "notification", "pop-up", "toast", "camera not counting", "busier than usual", "view on map", "show on map", "bell"],
    recommended: true,
    sections: [
      {
        heading: "The Alerts button",
        paragraphs: [
          "The Admin portal has no notification list. Instead, the Alerts button in the top bar (a triangle) shows what needs attention right now. Its count is red when a camera is not counting, and amber when places are only busier than usual.",
        ],
        steps: [
          { text: "Select the Alerts button.", result: "Alerts opens with each live alert: Camera not counting or Busier than usual, since when, the place and what is happening." },
          { text: "Select Show on map beside an alert.", result: "The Dashboard map opens on that place." },
        ],
        callouts: [{ tone: "note", text: "Alerts end by themselves when the problem clears. Nobody needs to mark them as read or handled." }],
      },
      {
        heading: "The camera-not-counting pop-up",
        paragraphs: [
          "When a camera stops counting while you are signed in, a red pop-up appears under the top bar: Camera not counting, the place and camera, and since when. It closes by itself after a few seconds. If many cameras stop at once, one more pop-up says how many more are not counting.",
          "Select View on map to see the place on the Dashboard map.",
        ],
        callouts: [
          {
            tone: "tip",
            text: "The pop-up shows each alert once, and only for new ones. Alerts that were already there when you signed in, and busier-than-usual alerts, are in the Alerts button only.",
          },
        ],
      },
      {
        heading: "Alerts on the Dashboard map",
        paragraphs: ["The Dashboard map also shows live alerts in a line at its foot. Select Show to see the place, or View all for the list."],
      },
    ],
    relatedArticleIds: ["admin-alert-types", "admin-camera-not-counting", "admin-operations-center"],
  },
  {
    id: "admin-operations-center",
    title: "Follow up a request in Requests",
    summary: "See what people asked IT for and where each request stands, and add a note telling IT what you need done.",
    roles: ["admin"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["request", "requests", "add a note for IT", "note", "message IT", "quick instructions", "progress", "seen by IT", "in progress", "resolved", "reference number", "camera issue"],
    recommended: true,
    commonIssue: true,
    sections: [
      {
        heading: "Find a request",
        steps: [
          {
            text: "On the Dashboard, under Recent Requests, select View all requests. From Enterprise Details, Message IT about this camera opens the same page.",
            result: "Requests opens: what people asked IT for, newest first, grouped by day.",
          },
          { text: "Search by place, request or reference number, or choose a type and a progress.", result: "Only matching requests stay. Select Clear filters to see them all again." },
          { text: "Select a request.", result: "Its details open: where it stands, What happened, Details, any Photos, and Latest updates." },
        ],
      },
      {
        heading: "Where a request stands",
        paragraphs: ["Each request shows its progress. Only IT moves a request along."],
        terms: [
          { term: "Sent to IT", definition: "Nobody in IT has opened it yet." },
          { term: "Seen by IT", definition: "IT has opened it, but nobody is handling it yet." },
          { term: "In Progress", definition: "Someone in IT is handling it." },
          { term: "Resolved", definition: "IT has finished it." },
        ],
      },
      {
        heading: "Add a note for IT",
        steps: [
          { text: "In the request's details, go to Add a note for IT.", result: "Quick instructions and Your note appear." },
          {
            text: "Choose a quick instruction, such as Send someone on site, Call the enterprise, Check remotely first or Update me when done, or write your own.",
            result: "The note fills in, ready for you to change.",
          },
          { text: "Select Add note.", result: "TANAW confirms Note sent to IT. IT is told, and the note is added to Latest updates." },
        ],
        callouts: [
          { tone: "note", text: "The enterprise does not see your note. Only IT changes a request's progress; you see each change in Latest updates." },
          { tone: "tip", text: "New marks a request you have not opened, and Updated one that changed since you did. Mark all as read clears them." },
        ],
      },
    ],
    relatedArticleIds: ["admin-request-types", "admin-alerts", "admin-camera-not-counting"],
    page: { label: "Open Requests", path: "requests" },
  },

  // ---------- Troubleshooting ----------
  {
    id: "admin-place-offline",
    title: "A place shows Desktop app offline",
    summary: "Why a pin turns gray, how to tell offline from closed, and what to do when a place stays offline.",
    roles: ["admin"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["offline", "desktop app offline", "no connection", "gray pin", "grey pin", "not updating", "updates delayed", "connection"],
    commonIssue: true,
    sections: [
      {
        heading: "What it means",
        paragraphs: [
          "Each place's desktop app checks in with TANAW. If TANAW has not heard from it for about 10 minutes during the place's opening hours, the pin turns gray (Desktop app offline) and Enterprise Details shows Offline. Before that, it may show Updates delayed.",
          "This usually means the computer at the place is off or asleep, the desktop app is closed, or the place's internet is down. While a place is offline, its live figures show a dash.",
        ],
      },
      {
        heading: "What to check",
        steps: [
          {
            text: "Open the place's Enterprise Details and look at Opening Hours and Temporary Closures.",
            result: "If the place should be closed now, its hours or closures are probably wrong; a closed place is faded, never offline.",
          },
          { text: "Look at Monitored Locations.", result: "Cameras show No connection while the desktop app is offline." },
          { text: "Open Requests and search for the place.", result: "You can see whether the enterprise or IT already knows about it." },
          { text: "If there is a request, add a note for IT, such as Call the enterprise.", result: "IT is told what you need done." },
        ],
        callouts: [{ tone: "note", text: "The place turns back to its usual colour by itself as soon as the desktop app checks in again." }],
      },
    ],
    relatedArticleIds: ["admin-opening-hours", "admin-camera-not-counting", "admin-statuses"],
  },
  {
    id: "admin-camera-not-counting",
    title: "A camera is not counting",
    summary: "What the red pin, the alert and the pop-up mean, how to find the camera, and how to get IT's help.",
    roles: ["admin"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["camera not counting", "camera", "red pin", "not responding", "stopped", "no connection", "camera issue", "camera alert", "pop-up"],
    commonIssue: true,
    sections: [
      {
        heading: "What it means",
        paragraphs: [
          "A camera that stops sending counts for longer than the camera wait IT chose (15 minutes unless IT changed it) raises a Camera not counting alert. The place's pin turns red, the Alerts button counts it, and a pop-up appears if you are signed in.",
          "While a camera is not counting, the place's figures miss the people that camera would have counted.",
        ],
      },
      {
        heading: "Find the camera",
        steps: [
          { text: "Select View on map in the pop-up, or Show on map in Alerts.", result: "The Dashboard map opens on the place." },
          { text: "Select View details on the place.", result: "Enterprise Details opens. A tag names the camera that is not responding." },
          {
            text: "Read the camera's state in Monitored Locations.",
            result: "Stopped means counting was stopped on the desktop app. Not responding or No connection means the camera or the app is not reaching TANAW.",
          },
        ],
      },
      {
        heading: "Get IT's help",
        steps: [
          { text: "Select Message IT about this camera.", result: "Requests opens." },
          { text: "Open the place's request, if there is one, and add a note for IT, such as Check remotely first.", result: "IT is told. You can follow the request in Latest updates." },
        ],
        callouts: [{ tone: "note", text: "The alert ends by itself as soon as the camera counts again. There is nothing to close." }],
      },
    ],
    relatedArticleIds: ["admin-check-cameras", "admin-alerts", "admin-figures-low"],
  },
  {
    id: "admin-figures-low",
    title: "Figures look lower than expected",
    summary: "The usual reasons a place's visitors or occupancy look low, and how to check each one.",
    roles: ["admin"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["low figures", "wrong numbers", "missing visitors", "zero", "dash", "no camera updates today", "visitors", "occupancy", "counts", "incomplete"],
    sections: [
      {
        heading: "Check these first",
        bullets: [
          "A camera stopped counting. The pin is red and Monitored Locations names the camera. People it would have counted are missing until it counts again.",
          "The desktop app is offline. Live occupancy shows a dash and Visitors today may say No camera updates today.",
          "The place is outside its opening hours or temporarily closed. No visitors are expected then.",
          "The dates are short or still going. Today's figures are so far today; choose a longer range to compare.",
          "The dates are more than 30 days ago. Camera history covers the last 30 days; older days count only when a monthly report covers them.",
        ],
      },
      {
        heading: "Compare the right figures",
        paragraphs: [
          "Visitors counts each person once, while Live occupancy and Peak Occupancy count people inside at the same time. A busy day can have many visitors but a modest peak if people come and go.",
        ],
        callouts: [{ tone: "tip", text: "Dashboard and analytics has a page on every visitor figure: Visitor figures explained." }],
      },
    ],
    relatedArticleIds: ["admin-visitor-figures", "admin-camera-not-counting", "admin-place-offline"],
  },
  {
    id: "admin-report-missing",
    title: "A report is missing for a month",
    summary: "Tell a late report from a missing one, see the report log, and know who can follow it up.",
    roles: ["admin"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["missing report", "late report", "not sent", "overdue", "pending", "due date", "no report yet", "monthly report"],
    commonIssue: true,
    sections: [
      {
        heading: "Pending or Missing",
        paragraphs: [
          "Each month's report is due on the 10th of the following month, unless IT changed the due day in System settings. Until then, a report that has not been sent is Pending, with its due date. After the due date it is Missing, with how many days overdue.",
          "An enterprise registered after a month has no row for that month.",
        ],
      },
      {
        heading: "Check it",
        steps: [
          { text: "In Reports, choose the Reporting month and set Submission status to Missing or Pending.", result: "Only the enterprises that have not sent that month's report stay." },
          { text: "Select an enterprise's row and read Report Submission History.", result: "Select the month to see Due date passed, or Not sent yet with the date it is due." },
        ],
      },
      {
        heading: "Who follows it up",
        paragraphs: [
          "Admin cannot send, accept or replace a report. The enterprise sends its report from the desktop app, and Staff review it. Staff can remind an enterprise from their Reports page, and IT can send it a notice from Enterprises; ask either of them to follow it up.",
        ],
      },
    ],
    relatedArticleIds: ["admin-enterprise-reports", "admin-report-statuses", "report-cycle"],
  },
  {
    id: "admin-map-tiles",
    title: "The map shows no streets",
    summary: "What to do when the Dashboard map is blank, or its pins or barangay outlines do not load.",
    roles: ["admin"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["map", "tiles", "blank map", "gray map", "streets", "map not loading", "pins not loading", "barangay boundaries"],
    sections: [
      {
        heading: "Streets do not show",
        paragraphs: [
          "The streets and place names under the pins come from an online map service. If it cannot be reached, the map stays plain, but the pins and barangay outlines from TANAW still work.",
        ],
        steps: [
          { text: "Check that your device is online, then reload the page.", result: "The streets fill in once the map service can be reached." },
          { text: "If the streets never show on the office network but do elsewhere, tell your IT personnel.", result: "The office network may be blocking the map service." },
        ],
      },
      {
        heading: "Pins or outlines do not show",
        paragraphs: [
          "The map says Enterprise pins could not be loaded or Barangay boundaries could not be loaded when TANAW itself could not be reached. Select Try again, or reload the page. If Live updates paused shows as well, see Live updates paused or reconnecting.",
        ],
      },
    ],
    relatedArticleIds: ["live-updates-paused", "admin-map-navigation"],
  },

  // ---------- How it works ----------
  {
    id: "admin-visitor-figures",
    title: "Visitor figures explained",
    summary: "What live occupancy, visitors, peak occupancy, most visited and busier than usual each count.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "explainer",
    keywords: ["glossary", "live occupancy", "inside now", "visitors", "unique visitors", "visitors today", "peak occupancy", "most visited", "busiest hour", "busier than usual", "camera history"],
    recommended: true,
    sections: [
      {
        heading: "How TANAW counts",
        paragraphs: ["Cameras at each place count people coming in and going out. The place's desktop app sends those counts to TANAW, which turns them into the figures below."],
      },
      {
        heading: "The figures",
        terms: [
          { term: "Live occupancy (Inside now)", definition: "How many people are inside the place right now. Shown while the place is online." },
          { term: "Visitors (Visitors today)", definition: "Unique visitors: each person counted once, for today or the dates you chose." },
          { term: "Peak Occupancy", definition: "The most people inside at once over the dates you chose, and when, for the whole city or one place." },
          { term: "Busiest hour, Busiest day", definition: "The hour, or the day, when a place had the most people inside." },
          { term: "Most Visited", definition: "The places, barangays or categories with the most visitors over the dates you chose." },
          {
            term: "Busier than usual",
            definition:
              "More people are inside than usual for this place at this day and hour, judged on its counts over the past five weeks: about half as many again, and at least 10 more. A place needs a few days of counts first.",
          },
          { term: "Camera history", definition: "TANAW keeps camera counts for the last 30 days. Older days count only when a monthly report covers them." },
        ],
      },
    ],
    relatedArticleIds: ["admin-figures-low", "admin-statuses", "admin-dashboard-guide"],
  },
  {
    id: "admin-statuses",
    title: "Place and camera statuses explained",
    summary: "Every status a place, its desktop app, its cameras and its opening hours can show, and what each means.",
    roles: ["admin"],
    category: "Camera monitoring",
    kind: "explainer",
    keywords: [
      "glossary",
      "status",
      "online",
      "offline",
      "updates delayed",
      "monitoring",
      "starting",
      "stopped",
      "not responding",
      "no connection",
      "open now",
      "closed now",
      "temporarily closed",
      "upcoming",
      "ended",
    ],
    sections: [
      {
        heading: "Map pins",
        terms: [
          { term: "Open and counting", definition: "Open, with every camera counting." },
          { term: "Busier than usual", definition: "More people inside than usual for this day and hour." },
          { term: "A camera is not counting", definition: "At least one camera stopped counting." },
          { term: "Desktop app offline", definition: "No word from the desktop app for about 10 minutes, during opening hours." },
          { term: "Closed now", definition: "Outside opening hours or temporarily closed. The pin is faded." },
        ],
      },
      {
        heading: "Connection, on Enterprise Details",
        terms: [
          { term: "Online", definition: "The desktop app is sending updates." },
          { term: "Updates delayed", definition: "Updates are late, but the app has not gone offline yet." },
          { term: "Offline", definition: "TANAW is not hearing from the desktop app." },
          { term: "Camera status unavailable", definition: "TANAW cannot tell the cameras' state right now." },
        ],
      },
      {
        heading: "Cameras, in Monitored Locations",
        terms: [
          { term: "Monitoring", definition: "Counting." },
          { term: "Starting", definition: "Getting ready to count." },
          { term: "Stopped", definition: "Counting was stopped on the enterprise's desktop app." },
          { term: "Not responding", definition: "The camera is not sending counts." },
          { term: "No connection", definition: "The desktop app is not reaching TANAW." },
        ],
      },
      {
        heading: "Opening hours and closures",
        terms: [
          { term: "Open now", definition: "Within today's opening hours, with the closing time." },
          { term: "Closed now", definition: "Outside today's hours, with when it opens next." },
          { term: "Temporarily closed", definition: "A temporary closure covers today." },
          { term: "Upcoming, Ended", definition: "A temporary closure that has not started yet, or is over." },
        ],
      },
    ],
    relatedArticleIds: ["admin-camera-monitoring", "admin-map-navigation", "admin-place-offline"],
  },
  {
    id: "admin-report-statuses",
    title: "Report statuses and consolidated reports",
    summary: "What each report status means, and how monthly reports become the city's VAR 2M and VAR 3M.",
    roles: ["admin"],
    category: "Report management",
    kind: "explainer",
    keywords: ["glossary", "report status", "submitted", "pending", "missing", "waiting", "reviewing", "consolidated", "draft", "var 2m", "var 3m", "due date", "dot"],
    sections: [
      {
        heading: "Submission: has the enterprise sent it?",
        terms: [
          { term: "Submitted", definition: "The enterprise sent its report for the month. A sent report cannot be replaced." },
          { term: "Pending", definition: "Not sent yet, and the due date has not passed: the 10th of the following month, unless IT changed the due day in System settings." },
          { term: "Missing", definition: "Not sent by the due date." },
        ],
      },
      {
        heading: "Staff review: where is it in review?",
        terms: [
          { term: "Waiting", definition: "There is no report to review yet." },
          { term: "Reviewing", definition: "The report was sent and waits for Staff." },
          { term: "Accepted", definition: "Staff accepted it, ready for the city's monthly report." },
          { term: "Consolidated", definition: "It is in the city's monthly report, a draft or the final one." },
        ],
      },
      {
        heading: "Consolidated reports",
        paragraphs: [
          "Staff combine the accepted enterprise reports into the city's monthly report, the DOT form VAR 2M, and each year's finalized months into the annual report, VAR 3M.",
          "A monthly report made before every enterprise's report is in is a Draft. Staff update it as more reports are accepted, and finalize it once the month is complete; only then does it count in the annual VAR 3M. Admin does not open these forms, but a report's log says Included in the draft while its month is still a Draft.",
        ],
      },
    ],
    relatedArticleIds: ["admin-enterprise-reports", "admin-report-history", "report-cycle"],
  },
  {
    id: "admin-roles-activity",
    title: "Activity groups in Recent Activity",
    summary: "The groups Recent Activity sorts everything into, and what each one holds.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "explainer",
    keywords: ["glossary", "activity groups", "activity type", "login & security", "accounts", "monitoring", "settings & maintenance", "busiest enterprises", "audit", "who did what"],
    sections: [
      {
        heading: "Activity groups",
        paragraphs: ["Choose a group in Recent Activity to see only that kind of activity. All Activity shows every group together."],
        terms: [
          { term: "Login & Security", definition: "Signing in and out, password recovery and account security." },
          { term: "Accounts", definition: "Changes to TANAW accounts: invitations, roles, profiles and access." },
          { term: "Enterprises", definition: "Registrations, details, opening hours and closures." },
          { term: "Reports", definition: "Monthly reports sent and accepted, and consolidated reports generated." },
          { term: "Requests", definition: "Requests sent to IT and what happened to them, including notes Admin added." },
          { term: "Monitoring", definition: "Cameras that stopped or started counting, busy places and offline desktop apps." },
          { term: "Busiest Enterprises", definition: "Places busier than usual right now." },
          { term: "Settings & Maintenance", definition: "System settings and upkeep." },
        ],
      },
      {
        heading: "Who appears in Performed by",
        paragraphs: [
          "Each activity names the person who did it and their role, such as an IT account that resolved a request or an enterprise that sent its report. Activity that TANAW does by itself, such as marking a camera as not counting, is shown as done by TANAW.",
        ],
        callouts: [{ tone: "note", text: "Activity is a record: entries are never edited. IT decides how long older activity is kept." }],
      },
    ],
    relatedArticleIds: ["admin-recent-activity", "tanaw-roles"],
  },
  // ---------- Camera monitoring ----------
  {
    id: "admin-camera-monitoring",
    title: "How camera monitoring works",
    summary: "How cameras and desktop apps report to TANAW, what TANAW watches for, where you see it, and who fixes what.",
    roles: ["admin"],
    category: "Camera monitoring",
    kind: "explainer",
    keywords: ["camera", "cameras", "monitoring", "desktop app", "camera wait", "not counting", "offline", "how it works", "who fixes", "it", "counting"],
    recommended: true,
    sections: [
      {
        heading: "How cameras report to TANAW",
        paragraphs: [
          "Each enterprise sets up its cameras in the TANAW desktop app on a computer at the place. The app counts the people each camera sees coming in and going out, sends the counts to TANAW, and checks in regularly so TANAW knows it is running.",
          "TANAW only expects counts while a place is open. Outside its opening hours, or on a closed day, a quiet camera or app is normal and raises nothing.",
        ],
      },
      {
        heading: "What TANAW watches for",
        terms: [
          {
            term: "Camera not counting",
            definition: "A camera sent no counts for longer than the camera wait IT chose: 15 minutes unless IT changed it (5, 15, 30 or 60 minutes). It raises an alert.",
          },
          { term: "Desktop app offline", definition: "TANAW heard nothing from the place's desktop app for about 10 minutes during its opening hours." },
          { term: "Updates delayed", definition: "Updates are late, but the app has not gone offline yet." },
          { term: "Busier than usual", definition: "More people are inside than usual for this place at this day and hour." },
        ],
      },
      {
        heading: "Where you see it",
        bullets: [
          "The Dashboard map: a red pin for a camera that is not counting, gray for an offline desktop app, and a line at the foot of the map for live alerts.",
          "The Alerts button in the top bar, and a pop-up when a camera stops counting while you are signed in.",
          "Registered Enterprises: the Cameras column, the Camera status filter and Needs attention.",
          "Enterprise Details: the tags under the place's name, the Cameras figure, and each camera in Monitored Locations.",
          "Recent Activity, under Monitoring: when each camera stopped and started counting again.",
        ],
      },
      {
        heading: "Who fixes what",
        terms: [
          { term: "Admin", definition: "Sees the problem, opens the place's details, and asks IT to act with Message IT about this camera and a note on the request." },
          { term: "IT", definition: "Checks the place's desktop app and today's camera record, sends the enterprise a notice with a quick fix, and follows up its requests." },
          { term: "Enterprise", definition: "Restarts the desktop app, checks the camera on site, and adds or changes cameras in the desktop app." },
        ],
        callouts: [{ tone: "note", text: "Alerts end by themselves when the camera counts again or the app checks in. Nobody needs to close them." }],
      },
    ],
    relatedArticleIds: ["admin-check-cameras", "admin-statuses", "admin-camera-not-counting"],
  },
  {
    id: "admin-check-cameras",
    title: "Check a place's cameras",
    summary: "Find the places with a camera problem, read each camera's state, and ask IT to look at one.",
    roles: ["admin"],
    category: "Camera monitoring",
    kind: "guide",
    keywords: ["check cameras", "camera status", "needs attention", "monitored locations", "message it about this camera", "camera issue", "no connection", "cameras column"],
    sections: [
      {
        heading: "Find the places with a camera problem",
        steps: [
          { text: "Select Enterprise in the top bar.", result: "Registered Enterprises opens. The figures at the top include how many places Need attention." },
          { text: "Under Needs attention, select Show these, or choose a Camera status.", result: "Only the places with a camera issue or no connection stay in the list." },
          { text: "Read the Cameras column.", result: "It says what is wrong, such as 1 camera not reporting or No connection since 2:10 PM." },
        ],
      },
      {
        heading: "Read one place's cameras",
        steps: [
          { text: "Select the place's row.", result: "Enterprise Details opens. A tag under the name names any camera that is not responding." },
          { text: "Read the Cameras figure.", result: "How many cameras are online right now, out of all of them, such as 3/4." },
          {
            text: "Scroll to Monitored Locations.",
            result: "Each camera is listed with its state: Monitoring, Starting, Stopped, Not responding or No connection.",
          },
        ],
        callouts: [{ tone: "tip", text: "Stopped means someone stopped counting on the enterprise's desktop app. Not responding and No connection mean the camera or the app is not reaching TANAW." }],
      },
      {
        heading: "Ask IT to look at it",
        steps: [
          { text: "Beside the camera in Monitored Locations, select Message IT about this camera.", result: "Requests opens." },
          { text: "Open the place's request, if there is one, and choose a quick instruction such as Check remotely first or Send someone on site.", result: "The note fills in, ready for you to change." },
          { text: "Select Add note.", result: "TANAW confirms Note sent to IT. You can follow what IT does in Latest updates." },
        ],
        callouts: [{ tone: "note", text: "Admin cannot restart, add or change a camera. The enterprise does that in the desktop app, with IT's help." }],
      },
    ],
    relatedArticleIds: ["admin-camera-monitoring", "admin-statuses", "admin-operations-center"],
    page: { label: "Open Registered Enterprises", path: "enterprises" },
  },

  // ---------- More for the Dashboard, requests and alerts ----------
  {
    id: "admin-busy-places",
    title: "Find the busiest places and times",
    summary: "Compare places, barangays and categories by visitors, and see when and where it is busiest.",
    roles: ["admin"],
    category: "Dashboard and analytics",
    kind: "guide",
    keywords: ["busiest", "most visited", "top 5", "compare", "peak", "peak occupancy", "busiest hour", "busiest day", "busier than usual", "crowd", "trend", "barangays", "categories"],
    sections: [
      {
        heading: "The places with the most visitors",
        steps: [
          { text: "On the Dashboard, choose the dates with the date range button beside Most Visited.", result: "Today, Last 7 days, Month, Year or Custom range." },
          { text: "Choose Enterprises, Barangays or Categories.", result: "Most Visited lists the top ones by visitors for those dates, such as Top 5 enterprises by visitors." },
        ],
      },
      {
        heading: "When places are fullest",
        steps: [
          { text: "Read the line above Peak Occupancy, such as Peak 96 at 6 PM.", result: "The most people inside at once over the dates you chose, and when, for every monitored place combined." },
          { text: "Select All of San Pedro and search for one enterprise or barangay.", result: "Peak Occupancy changes to that place." },
          {
            text: "Open the place's Enterprise Details and read Busiest hour.",
            result: "The hour with the most people inside. For a longer date range it shows the Busiest day, and the trend can show each hour, day or month.",
          },
        ],
      },
      {
        heading: "Places busier than usual right now",
        bullets: [
          "Their pins on the Dashboard map turn amber.",
          "The Alerts button lists each one as Busier than usual, with since when.",
          "Recent Activity pins a Busiest Enterprises row for each, marked Still busy, at the top of the first page.",
        ],
        callouts: [
          { tone: "note", text: "Busier than usual compares a place with its own usual crowd for that day and hour, not with other places or with its capacity." },
        ],
      },
    ],
    relatedArticleIds: ["admin-dashboard-guide", "admin-visitor-figures", "admin-enterprise-details"],
    page: { label: "Open Dashboard", path: "dashboard" },
  },
  {
    id: "admin-request-types",
    title: "Request types, progress and markers explained",
    summary: "Where requests come from, the five types, each progress step, and the New and Updated markers.",
    roles: ["admin"],
    category: "Requests and IT support",
    kind: "explainer",
    keywords: ["request types", "camera issue", "report concern", "account and access", "desktop app and maintenance", "others", "progress", "sent to it", "seen by it", "in progress", "resolved", "new", "updated", "where requests come from"],
    sections: [
      {
        heading: "Where requests come from",
        bullets: [
          "Enterprises send requests from the TANAW desktop app: a camera or desktop app problem, a problem with a report, or anything else, sometimes with photos.",
          "People who cannot sign in send one from Contact support on the sign-in page.",
          "TANAW sends one itself when an enterprise edits its business email, contact number or name in the desktop app, because IT has to approve the change.",
        ],
        callouts: [{ tone: "note", text: "Admin does not send requests. You follow them, and add a note telling IT what you need done." }],
      },
      {
        heading: "Types",
        terms: [
          { term: "Camera Issue", definition: "A desktop app or camera problem that names a camera." },
          { term: "Desktop app and Maintenance", definition: "Any other problem with the desktop app or its upkeep." },
          { term: "Report Concern", definition: "A problem with a monthly report." },
          { term: "Account and Access", definition: "Sign-in help from the sign-in page, and account changes that need IT's approval." },
          { term: "Others", definition: "Anything else." },
        ],
      },
      {
        heading: "Progress",
        terms: [
          { term: "Sent to IT", definition: "Nobody in IT has opened it yet." },
          { term: "Seen by IT", definition: "IT has opened it, but nobody is handling it yet." },
          { term: "In Progress", definition: "Someone in IT is handling it. Handled by names them." },
          { term: "Resolved", definition: "IT has finished it, or approved or declined an account change." },
        ],
      },
      {
        heading: "New and Updated",
        terms: [
          { term: "New", definition: "A request you have not opened yet." },
          { term: "Updated", definition: "A request that changed since you last opened it, such as a reply or a change of progress." },
        ],
        paragraphs: ["Opening a request clears its marker. Mark all as read clears them all."],
      },
    ],
    relatedArticleIds: ["admin-operations-center", "admin-camera-monitoring"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "admin-alert-types",
    title: "Alerts explained: what each one means and where it takes you",
    summary: "Every alert the Admin portal shows, where it appears, and what selecting it opens.",
    roles: ["admin"],
    category: "Notifications",
    kind: "explainer",
    keywords: ["alerts", "notifications", "alert types", "camera not counting", "busier than usual", "pop-up", "show on map", "view on map", "badge", "red", "amber", "bell"],
    sections: [
      {
        heading: "The two kinds of alert",
        terms: [
          {
            term: "Camera not counting",
            definition: "A camera at a place stopped sending counts for longer than the camera wait. Its count on the Alerts button is red, and the place's pin is red.",
          },
          { term: "Busier than usual", definition: "More people are inside a place than usual for that day and hour. When only these are live, the count on the Alerts button is amber." },
        ],
      },
      {
        heading: "Where they appear, and what selecting them does",
        terms: [
          { term: "Alerts button", definition: "Lists every live alert, with since when and the place. Show on map opens the Dashboard map on that place." },
          { term: "Camera pop-up", definition: "Shows once for each camera that stops counting while you are signed in. View on map opens the Dashboard map on that place." },
          { term: "Line at the foot of the map", definition: "Live alerts, with the place and since when. Show moves the map to the place; View all lists every alert; the dismiss button hides the line until the alerts change." },
          { term: "Busiest Enterprises rows", definition: "In Recent Activity, one row for each place busier than usual now. Selecting it shows the place on the Dashboard map." },
          { term: "New and Updated in Requests", definition: "Not alerts, but markers on requests you have not opened, or that changed since you did." },
        ],
      },
      {
        heading: "When they end",
        paragraphs: [
          "Alerts end by themselves: a camera alert when the camera counts again, a busy alert when the place is back to usual. There is nothing to mark as read, and nothing to close.",
        ],
        callouts: [{ tone: "tip", text: "Admin has no notification bell. Everything that needs your attention now is in the Alerts button." }],
      },
    ],
    relatedArticleIds: ["admin-alerts", "admin-camera-not-counting", "admin-busy-places"],
  },
];
