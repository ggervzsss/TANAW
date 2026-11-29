import type { HelpArticle } from "../model/helpArticles";

/* IT portal articles: Requests, Enterprises, LGU Personnel and System. */

export const itArticles: HelpArticle[] = [
  {
    id: "it-requests",
    title: "Handle a request in Requests",
    summary: "Pick up a request with Start on it, reply to the sender, approve or decline an account change, and resolve, reopen or move a request.",
    roles: ["it"],
    category: "Requests",
    kind: "guide",
    keywords: ["request", "requests waiting for IT", "start on it", "not picked up", "account change", "reply", "resolve", "reopen", "move"],
    recommended: true,
    commonIssue: true,
    sections: [
      {
        heading: "Find the request",
        steps: [
          "Requests opens when you sign in. The amber count beside it in the top bar is the number of open requests nobody has picked up.",
          "Search, or filter by Type and Status. Status shows Open requests first; choose Not picked up to see the ones waiting for IT. Select Clear filters to see every request again.",
          "Select a row to open the request's details, the conversation and its updates beside the table. Select Close, or press Escape, to give the table its full width again.",
        ],
      },
      {
        heading: "Take and answer it",
        steps: [
          "Select Start on it on the request's row, or in its details. It is then yours, and the sender sees who is handling it. Replying, resolving or moving a request nobody has picked up also makes it yours.",
          "Write a reply or choose a quick reply, then select Send reply, or Send and mark resolved when the problem is fixed.",
          "Select Mark resolved, Reopen or Move to another type when the request needs it.",
        ],
      },
      {
        heading: "Decide an account change",
        paragraphs: [
          "An account change shows what the value is now and what was asked for. Select Approve change to apply it, or Decline to keep the old value; write the reason in the reply first. A new email address must be verified before you can approve it.",
        ],
      },
    ],
    relatedArticleIds: ["it-enterprises", "it-personnel"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "it-enterprises",
    title: "Register and manage an enterprise",
    summary: "Register an enterprise, send its owner's invitation again, and check its desktop app, cameras, details and opening hours.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    recommended: true,
    keywords: ["enterprise", "register", "invitation", "desktop app", "cameras", "manage", "opening hours", "password reset", "deactivate"],
    sections: [
      {
        heading: "Register an enterprise",
        steps: [
          "Open Enterprises and select Register enterprise.",
          "Enter the name, attraction type, address and map pin, barangay, owner, contact number, capacity, email and opening hours.",
          "Select Register and send invitation. The owner gets an email to set a password and install the desktop app.",
        ],
      },
      {
        heading: "Find an enterprise",
        paragraphs: ["Use the Show chips (All, Needs attention, Invitation pending, Sending data) or search. Select Send again or Send a new link when an owner has not accepted the invitation."],
      },
      {
        heading: "Manage an enterprise",
        steps: [
          "Select Manage beside the enterprise.",
          "Connection shows the desktop app, today's camera strip and the requests from this place. Use Send a notice to message the enterprise.",
          "Details and account edits the details (Save details), sends a password reset email, and deactivates or activates the enterprise after you confirm.",
          "Opening hours saves the weekly hours (Save hours) and adds or removes closed days.",
        ],
      },
    ],
    relatedArticleIds: ["it-requests", "it-account-troubleshooting"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-personnel",
    title: "Invite and manage LGU Personnel",
    summary: "Invite Admin, Staff and IT accounts, approve a new sign-in email, change a role, and turn access off when someone leaves.",
    roles: ["it"],
    category: "LGU Personnel",
    kind: "guide",
    recommended: true,
    keywords: ["lgu personnel", "invite", "account", "role", "email change", "deactivate", "activate"],
    sections: [
      {
        heading: "Register someone",
        steps: [
          "Open LGU Personnel and select Register personnel.",
          "Enter the name and work email, add a phone number if you have one, and choose a role.",
          "Select Send invitation. The person gets a link to set a password.",
        ],
      },
      {
        heading: "Look after an account",
        steps: [
          "Search, filter by role, or select Show deactivated accounts.",
          "Use Edit, Send invitation again, Deactivate or Activate on the person's row. Deactivating asks you to confirm.",
          "When someone asks for a new sign-in email, select Approve or Decline in the callout. Another IT account has to approve a change you asked for or one on your own account.",
        ],
      },
    ],
    relatedArticleIds: ["it-account-troubleshooting"],
    page: { label: "Open LGU Personnel", path: "personnel" },
  },
  {
    id: "it-system-settings",
    title: "Change system settings",
    summary: "Set the sign-in lockout, the camera wait, how long activity is kept, and the date and time format in System, then save them together.",
    roles: ["it"],
    category: "System",
    kind: "guide",
    keywords: ["system settings", "settings", "lockout", "camera", "retention", "date format", "time format"],
    commonIssue: true,
    sections: [
      {
        heading: "Change settings",
        steps: [
          "Open System and choose the Settings tab.",
          "Change Sign-in lockout, Camera not counting, Keep activity for, or Date and time. The date format and time format apply to every account and to exported reports.",
          "Select Save settings to save every change at once, or Discard to undo them. A sign-in lockout change asks you to confirm because it affects every account.",
        ],
      },
      {
        heading: "Remove older activity",
        paragraphs: [
          "Under Keep activity for, select Remove older activity now to permanently delete activity older than the period you keep. TANAW asks you to confirm, and the line above the button says when the last cleanup ran and how many entries it removed.",
        ],
      },
    ],
    relatedArticleIds: ["it-system-activity"],
    page: { label: "Open System", path: "system?tab=settings" },
  },
  {
    id: "it-system-activity",
    title: "Trace an event in Activity and the Email log",
    summary: "Find who did what and when in System, with the technical detail IT needs, and send an email that did not arrive again.",
    roles: ["it"],
    category: "System",
    kind: "guide",
    keywords: ["activity", "email log", "technical detail", "ip address", "browser", "session", "try again", "delivery"],
    sections: [
      {
        heading: "Activity",
        steps: [
          "Open System. The Activity tab lists every event, newest first.",
          "Choose a type: All, Sign-in and security, Requests, Accounts, Enterprises or System.",
          "Expand a row to see its technical detail, such as the IP address, browser and session.",
        ],
      },
      {
        heading: "Email log",
        steps: [
          "Choose the Email log tab. The count beside it is the number of emails that did not arrive.",
          "Switch between All emails and Problems only to see the last 7 days.",
          "Select Try again on an email that failed.",
        ],
      },
    ],
    relatedArticleIds: ["it-system-settings", "it-account-troubleshooting"],
    page: { label: "Open System", path: "system?tab=activity" },
  },
  {
    id: "it-account-troubleshooting",
    title: "Troubleshoot an account access issue",
    summary: "Check account state, invitations and lockouts without bypassing TANAW authorization.",
    roles: ["it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["account", "invitation", "activation", "locked", "inactive", "email", "password reset"],
    sections: [
      {
        heading: "What to check",
        steps: [
          "Open LGU Personnel for an Admin, Staff or IT account, or Enterprises for an enterprise account.",
          "Confirm the account's access and email, and whether its invitation is still waiting or has expired.",
          "In System, check Activity under Sign-in and security for a lockout, and the Email log for an invitation or reset email that did not arrive.",
        ],
      },
      {
        heading: "Steps to resolve",
        paragraphs: [
          "Use the actions TANAW offers for that state: Send invitation again, Send a new link, or Send a password reset email for an enterprise. Do not share passwords or bypass role access.",
        ],
      },
    ],
    relatedArticleIds: ["account-session-help", "it-personnel", "it-system-activity"],
  },
];
