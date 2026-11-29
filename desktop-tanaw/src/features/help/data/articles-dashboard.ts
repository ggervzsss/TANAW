import type { HelpArticle } from "../model/help-articles";

/* Dashboard & Insights, and Notifications. */

export const dashboardArticles: HelpArticle[] = [
  {
    id: "dashboard-overview",
    title: "Read the Dashboard",
    summary: "What the four figures, Monitored Locations and Recent Reports show, and how fresh each one is.",
    category: "Dashboard & Insights",
    kind: "explainer",
    keywords: ["dashboard", "figures", "total entries", "live occupancy", "peak occupancy", "cameras counting", "monitored locations", "recent reports", "visitors", "occupancy"],
    recommended: true,
    page: { label: "Open Dashboard", destination: "dashboard" },
    sections: [
      {
        heading: "The four figures",
        paragraphs: ["The row at the top of the Dashboard shows what the cameras recorded. Each figure says what it counts and when."],
        terms: [
          {
            term: "Cameras",
            definition:
              "How many of your cameras are counting right now, of how many you have. A small bar for each camera shows which are on, and the figure turns to an alert colour when any camera is not counting.",
          },
          {
            term: "Total Entries",
            definition:
              "People counted coming in through Entry / Exit cameras in the chosen dates. Its caption follows the dates, for example recorded today, recorded yesterday or recorded from Nov 10 to Nov 16.",
          },
          { term: "Live Occupancy", definition: "People inside right now. It is always live, whatever dates you choose." },
          { term: "Peak Occupancy", definition: "The most people inside at one time during the chosen dates." },
        ],
        callouts: [{ tone: "note", text: "A dash (—) means there is nothing to show yet, for example when no camera is counting." }],
      },
      {
        heading: "Monitored Locations",
        paragraphs: ["Lists your cameras and what each one is doing. Add a camera in Camera Setup to see it here."],
        terms: [
          { term: "Checking", definition: "TANAW has no live reading from the camera yet." },
          { term: "Monitoring", definition: "The camera is counting. Its line says its mode and since when, for example Entry and exit, counting since 7:02 AM." },
          {
            term: "Not counting",
            definition: "The camera stopped counting. It shows as a live alert until the camera counts again. Select Report this to the IT to send IT a request that is already filled in.",
          },
        ],
      },
      {
        heading: "Recent Reports",
        paragraphs: [
          "Shows your latest tourism report: its date, whether it reached the City (Sent to shows LGU, or Waiting to send) and its status. Select the row to open its form, or View all to open Reports.",
        ],
      },
      {
        heading: "How fresh the figures are",
        bullets: [
          "The figures refresh every few seconds while the Dashboard is open.",
          "Days follow Philippine time, so Today starts at midnight in Manila.",
          "Every figure comes from the counting service on this computer, so the Dashboard works without the internet.",
        ],
      },
    ],
    relatedArticleIds: ["visitor-traffic-chart", "dashboard-dates", "camera-not-counting", "report-statuses"],
  },
  {
    id: "visitor-traffic-chart",
    title: "Read the Visitor Traffic chart",
    summary: "Bars for entries, a line for how many were inside, and a soft band for what is usual. Point at a period to read its numbers.",
    category: "Dashboard & Insights",
    kind: "explainer",
    keywords: ["chart", "graph", "visitor traffic", "busiest", "usual range", "hover", "peak", "trend", "compare", "entries"],
    page: { label: "Open Dashboard", destination: "dashboard" },
    sections: [
      {
        heading: "What the chart shows",
        terms: [
          { term: "Entries (bars)", definition: "People who came in during each period. A deeper green means more entries." },
          { term: "Live occupancy or Peak occupancy (line)", definition: "The most people inside during each period. It is called Live occupancy for today and Peak occupancy for other dates." },
          { term: "Usual range (band)", definition: "How many entries are usual for that period. It appears after two weeks of counting." },
          { term: "Busiest", definition: "Marks the period with the most entries." },
          { term: "Live", definition: "Shows beside the heading while you are looking at today." },
        ],
      },
      {
        heading: "Periods",
        paragraphs: ["For one day, each bar is a two-hour period, from the first period counted to the last. For several days, each bar is one day."],
      },
      {
        heading: "Read a period",
        steps: [
          { text: "Point at a bar.", result: "The period, its entries and its occupancy appear beside it, with Busiest on the busiest one." },
          {
            text: "To use the keyboard, press Tab until the chart is selected, then use the Left and Right arrow keys, Home and End.",
            result: "The first arrow press goes to the busiest period. Press Escape to stop.",
          },
        ],
      },
      {
        heading: "The line under the heading",
        paragraphs: [
          "It sums up the dates you chose, for example 12,345 entries today, 15% more than a usual Monday. For one day, TANAW compares with the same weekday over the past four weeks; for several days, with the same number of days just before.",
        ],
        callouts: [{ tone: "note", text: "The comparison is left out until there is enough history, so a new camera shows counts without it for its first two weeks." }],
      },
      {
        heading: "When the chart is empty",
        terms: [
          { term: "No observations available for this period.", definition: "The cameras counted nobody in those dates, or were not counting." },
          { term: "History unavailable. Check the local camera service.", definition: "The counting service on this computer did not answer. See The local camera service will not start." },
        ],
      },
    ],
    relatedArticleIds: ["dashboard-overview", "dashboard-dates", "counts-look-wrong"],
  },
  {
    id: "dashboard-dates",
    title: "Choose the dates the Dashboard shows",
    summary: "Pick a quick range or any days up to 31 days long, then return to today with Back to present.",
    category: "Dashboard & Insights",
    kind: "guide",
    keywords: ["date range", "dates", "calendar", "yesterday", "last 7 days", "last 30 days", "this month", "back to present", "period", "filter"],
    page: { label: "Open Dashboard", destination: "dashboard" },
    sections: [
      {
        heading: "Choose dates",
        steps: [
          {
            text: "On the Dashboard, select the date button under the title. It names the dates on screen, such as Today, November 16, 2026.",
            result: "A calendar opens with quick ranges beside it.",
          },
          {
            text: "Choose Today, Yesterday, Last 7 days, Last 30 days or This month. Or select a start day and then an end day in the calendar.",
            result: "The line under the calendar names your choice and how many days it covers.",
          },
          { text: "Select Apply.", result: "Total Entries, Peak Occupancy and the Visitor Traffic chart follow the new dates." },
        ],
        callouts: [{ tone: "note", text: "Nothing changes until you select Apply. Cancel, Escape or a click outside closes the calendar and keeps the dates you had." }],
      },
      {
        heading: "Limits",
        bullets: [
          "A range can be up to 31 days long.",
          "You can go back up to one year (366 days).",
          "Days after today cannot be chosen.",
          "Live Occupancy always shows now, whatever dates you choose.",
        ],
      },
      {
        heading: "Go back to today",
        paragraphs: ["Select Back to present beside the title. It shows whenever the Dashboard is on anything other than today."],
        callouts: [{ tone: "tip", text: "Quick ranges move with the calendar: at midnight, Today becomes the new day. Days you picked by hand stay as they are." }],
      },
    ],
    relatedArticleIds: ["dashboard-overview", "visitor-traffic-chart"],
  },
  {
    id: "tanaw-insights",
    title: "Ask TANAW Insights about your visitors",
    summary: "TANAW Insights answers plain questions about your counts, in English or Tagalog, using only the counts on this computer.",
    category: "Dashboard & Insights",
    kind: "guide",
    keywords: ["insights", "assistant", "robot", "ask", "question", "chat", "tagalog", "english", "summary", "busiest time", "compare"],
    sections: [
      {
        heading: "Ask a question",
        steps: [
          { text: "Select the robot button in the top bar. It is there on every page.", result: "The TANAW Insights panel opens on the right, with suggested questions under Try asking." },
          {
            text: "Select a suggestion, or type a question in Ask about your visitors… and press Enter.",
            result: "Checking your counts… shows, then the answer, with the period it covers, such as Today · as of 3:42 PM.",
          },
          { text: "Select the X in the panel, or the robot button again, to close it.", result: "Your conversation stays until you sign out or restart TANAW." },
        ],
      },
      {
        heading: "What you can ask",
        paragraphs: [
          "Ask in your own words, like the suggestions below. It also answers about how many people are inside now, entries and exits, male and female estimates, and how complete the counts are.",
        ],
        bullets: [
          "How many visitors today?",
          "What was our busiest time today?",
          "Which day had the most visitors this week?",
          "Compare today with yesterday",
          "Give me a summary of this week",
          "Explain my latest report",
        ],
      },
      {
        heading: "Periods it understands",
        paragraphs: [
          "Today, yesterday, the past 7 days (this week or last week) and the past 30 days (this month or last month). With no period in the question, it uses the dates chosen on the Dashboard, or today on other pages. Compare always uses the same length of time just before.",
        ],
      },
      {
        heading: "Language and size",
        paragraphs: [
          "Choose Auto, English or Tagalog beside Reply in at the top of the panel. Auto answers in the language of the question. Drag the panel's left edge to make it wider or narrower, and double-click the edge to reset it. TANAW remembers both on this computer.",
        ],
      },
      {
        heading: "What it cannot do",
        bullets: ["Answer about a particular date or a custom range.", "Break the figures down by camera.", "Forecast, or answer general questions.", "Change settings or submit reports for you."],
        callouts: [
          { tone: "note", text: "TANAW Insights is not an internet chatbot. It reads the counts on this computer and your latest saved report, so it works offline too." },
          { tone: "tip", text: "Visitors in its answers are estimated distinct people. They can differ from Total Entries on the Dashboard, which counts every entry." },
        ],
      },
    ],
    relatedArticleIds: ["dashboard-overview", "live-metrics", "counts-look-wrong"],
  },
];

export const notificationArticles: HelpArticle[] = [
  {
    id: "notifications-bell",
    title: "Use notifications",
    summary: "The bell in the top bar collects report, request, account and camera updates. Select one to open what it is about.",
    category: "Notifications",
    kind: "guide",
    keywords: ["notifications", "bell", "unread", "mark all read", "alerts", "badge", "critical alert", "toast", "message", "maintenance", "downtime"],
    page: { label: "Open Notifications", destination: "notifications" },
    sections: [
      {
        heading: "Read your notifications",
        steps: [
          { text: "Select the bell in the top bar. A red badge on it counts the unread ones.", result: "The latest notifications open under the bell, unread ones in bold with a dot." },
          { text: "Select a notification.", result: "It is marked read and TANAW opens the report, request, camera or setting it is about." },
          { text: "Select View all notifications to see every one on the Notifications page.", result: "The page says All caught up, or how many are unread." },
        ],
      },
      {
        heading: "Mark them read",
        paragraphs: ["Select Mark all read under the bell or on the Notifications page. Opening a notification also marks it read. A notification cannot be marked unread again."],
      },
      {
        heading: "Messages in the corners",
        terms: [
          {
            term: "Critical alert",
            definition: "An urgent notification shows in the bottom-right corner. Review issue marks it read and opens what it is about; the X hides it for now without marking it read.",
          },
          {
            term: "System notices",
            definition: "Notices such as No connection to TANAW or Live updates paused stay in the bottom-right corner while a problem lasts, and go away by themselves when it clears.",
          },
          { term: "Short messages", definition: "Confirmations such as Report sent. show under the top bar for a few seconds. Point at one to keep it open, or select its X." },
          {
            term: "Scheduled maintenance",
            definition:
              "When the City plans work on TANAW, a gold band under the top bar (and on the sign-in page) says Scheduled maintenance or Maintenance under way, when it happens in Philippine time, and the City's message. It goes away by itself when the work ends; the X hides it until the City changes the notice.",
          },
        ],
      },
    ],
    relatedArticleIds: ["notification-kinds", "offline-sync"],
  },
  {
    id: "notification-kinds",
    title: "What each notification means",
    summary: "The notifications an enterprise receives, who sends them, and the page each one opens.",
    category: "Notifications",
    kind: "explainer",
    keywords: ["notification types", "reminder", "monthly report reminder", "it notice", "request update", "approved", "declined", "where does it go", "open request"],
    sections: [
      {
        heading: "From IT and the City",
        terms: [
          { term: "IT replied to your request", definition: "IT answered a request you sent. Opens the request in Requests, so you can read and reply." },
          { term: "Your request is in progress, or resolved", definition: "IT changed a request's progress. Opens the request." },
          { term: "IT reopened your request", definition: "IT opened a resolved request again. Opens the request." },
          { term: "Change request approved, or declined", definition: "IT acted on a change to your business email, contact number or enterprise name. Opens Profile Information." },
          { term: "Monthly report reminder", definition: "The City Tourism Office reminds you to send a month's report, or that it was due. Opens Create Reports on that month." },
          { term: "IT Notice", definition: "A message from IT. It opens the page it is about: Requests, Profile Information, Password & Security, Camera Setup or Create Reports." },
        ],
      },
      {
        heading: "From this computer",
        terms: [{ term: "Report was submitted", definition: "TANAW received one of your reports. Opens it in Reports History, with its form." }],
      },
      {
        heading: "Where a notification opens",
        paragraphs: [
          "The link at the end of each notification names where it goes, such as View report, Open camera, Open request, Open profile or Open Password & Security. A notification that is not about a particular page stays on the Notifications page.",
        ],
      },
    ],
    relatedArticleIds: ["notifications-bell", "follow-request", "account-change-requests"],
  },
];
