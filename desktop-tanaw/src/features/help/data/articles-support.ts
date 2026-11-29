import type { HelpArticle } from "../model/help-articles";

/* Requests & IT Support, and Settings & Display. */

export const requestArticles: HelpArticle[] = [
  {
    id: "send-request",
    title: "Ask IT for help",
    summary: "Send IT a request about the desktop app, a camera or a report from Requests in General Settings, with photos if they help.",
    category: "Requests & IT Support",
    kind: "guide",
    keywords: ["request", "ticket", "support", "contact it", "ask it", "help", "new request", "send request", "photo", "attachment", "problem", "issue"],
    recommended: true,
    supportView: "tickets",
    sections: [
      {
        heading: "Send a request",
        steps: [
          { text: "Open the account menu, choose General Settings, then Requests.", result: "New Request is on one side and Your Requests on the other." },
          { text: "Under What is it about?, choose Desktop app or camera problem, Report problem or Other." },
          { text: "Give it a short Title, such as Gate camera keeps disconnecting." },
          { text: "For a camera problem, add the Affected Area and the Camera if you know them." },
          { text: "In Description, say what happened, when it started and what it affects, in your own words." },
          { text: "Attach Photos if they help, such as a picture of the message on screen: up to 5 PNG, JPG or WebP images, 5 MB each.", result: "Each photo shows with a button to remove it." },
          { text: "Select Send Request.", result: "A message gives the request's code, such as REQ-000123, and the request is listed under Your Requests as In progress." },
        ],
      },
      {
        heading: "Shortcuts that fill in a request",
        bullets: ["Report this to the IT, beside a camera that is Not counting in Monitored Locations on the Dashboard.", "Ask IT for help, on a report TANAW did not accept."],
      },
      {
        heading: "Write a request IT can act on",
        bullets: ["Name the camera, the report month or the screen.", "Copy the message TANAW showed, word for word.", "Say what you already tried."],
        callouts: [
          { tone: "warning", text: "Never put a password in a request. IT never needs it." },
          { tone: "tip", text: "Send each problem once. To add something later, open the request and reply, instead of sending a new one." },
        ],
      },
    ],
    relatedArticleIds: ["follow-request", "cant-sign-in"],
  },
  {
    id: "follow-request",
    title: "Follow, reply to and reopen a request",
    summary: "Read IT's replies, add information, and reopen a request if the problem comes back.",
    category: "Requests & IT Support",
    kind: "guide",
    keywords: ["follow request", "reply", "conversation", "reopen", "resolved", "in progress", "approved", "status", "inspect", "your requests"],
    supportView: "tickets",
    sections: [
      {
        heading: "Follow your requests",
        paragraphs: [
          "Your Requests lists everything you sent IT, with its code, status and tags. Use Sort requests to order them by Recommended, Newest first, Oldest first, Status or Recently updated. A notification tells you when IT replies or changes a request, and IT's replies also arrive by email.",
        ],
      },
      {
        heading: "Statuses",
        terms: [
          { term: "In progress", definition: "Sent and open. IT is working on it, or will." },
          { term: "Resolved", definition: "IT has closed it. For an account change, it means IT declined the change." },
          { term: "Approved", definition: "Account changes only: IT approved the change and applied it." },
        ],
      },
      {
        heading: "Reply to IT",
        steps: [
          { text: "Select Inspect on the request.", result: "Its details open, with the Conversation." },
          { text: "Write in Reply in TANAW and select Send Reply.", result: "A message confirms the reply was added, and it joins the conversation." },
        ],
      },
      {
        heading: "Reopen a resolved request",
        steps: [
          { text: "Open the resolved request.", result: "It says the conversation is closed." },
          { text: "Select Reopen request.", result: "The request is open again, and you can reply." },
        ],
        callouts: [{ tone: "note", text: "Only IT can resolve a request. Account change requests cannot be reopened; send a new change from Profile Information instead." }],
      },
    ],
    relatedArticleIds: ["send-request", "account-change-requests", "notification-kinds"],
  },
];

export const settingsArticles: HelpArticle[] = [
  {
    id: "appearance",
    title: "Change the theme and text size",
    summary: "Choose light or dark, and make text larger or smaller without changing the computer's zoom.",
    category: "Settings & Display",
    kind: "guide",
    keywords: ["theme", "dark mode", "light mode", "system default", "text size", "font size", "large text", "display", "appearance", "accessibility", "readability"],
    page: { label: "Open Appearance", destination: "appearance" },
    sections: [
      {
        heading: "Theme",
        steps: [
          { text: "Open the account menu, choose General Settings, then Appearance." },
          { text: "Under Theme, choose Light Mode, Dark Mode or System Default.", result: "The change applies at once. System Default follows this computer's own setting." },
        ],
        callouts: [{ tone: "note", text: "The theme is saved on this computer. The sign-in screen has its own button to switch between light and dark." }],
      },
      {
        heading: "Text size",
        steps: [
          { text: "Under Display Preferences, choose a Text size: Small, Default, Large or Extra Large.", result: "The Live preview shows the size, and it saves by itself." },
          { text: "To go back to the standard size, select Reset to default.", result: "Your theme does not change." },
        ],
        callouts: [
          { tone: "note", text: "Text size is saved to your account, so it follows you to any computer you sign in on." },
          { tone: "tip", text: "If Failed to save. appears, select Retry." },
        ],
      },
    ],
    relatedArticleIds: ["find-your-way", "developer-settings"],
  },
  {
    id: "developer-settings",
    title: "Tune performance and previews in Developer Settings",
    summary: "Choose how hard this computer works on each camera, show more detail on camera previews, and try the Dashboard with sample data.",
    category: "Settings & Display",
    kind: "guide",
    keywords: ["developer settings", "performance profile", "auto", "balanced", "high accuracy", "compatibility", "low power", "detection details", "sample data", "ctrl+shift+m"],
    page: { label: "Open Developer Settings", destination: "developer" },
    sections: [
      {
        heading: "Performance profile",
        paragraphs: ["How hard this computer works on every camera. Changing it restarts running cameras."],
        terms: [
          { term: "Auto (recommended)", definition: "TANAW picks a profile from this computer's hardware." },
          { term: "Emergency / Low Power", definition: "The lightest load, for very old computers. Counts may miss people, and visitors are matched with a faster, less accurate model." },
          { term: "Compatibility", definition: "A small detector for older laptops and computers without a graphics card. Visitors are still matched and counted." },
          { term: "Balanced", definition: "A larger detector for capable computers, with the same visitor matching." },
          { term: "High Accuracy", definition: "The largest detector, for a strong computer with a graphics card." },
        ],
      },
      {
        heading: "Camera preview",
        paragraphs: [
          "Normally each detected person shows only a plain box. Turn on Detection details or Male/female estimate to show more on the preview. They change what you see, not how TANAW counts.",
        ],
      },
      {
        heading: "Dashboard preview",
        paragraphs: [
          "Sample dashboard data fills the Dashboard with made-up counts, cameras and reports, to check the layout before real counts build up. Nothing is saved, sent to the LGU or added to reports, and a Sample data note shows on the Dashboard while it is on. Ctrl+Shift+M on the Dashboard turns it on or off.",
        ],
        callouts: [
          { tone: "warning", text: "Turn sample data off before you read your figures. While it is on, the Dashboard does not show your real counts." },
          { tone: "note", text: "Developer Settings apply to this computer only." },
        ],
      },
    ],
    relatedArticleIds: ["live-metrics", "counts-look-wrong"],
  },
];
