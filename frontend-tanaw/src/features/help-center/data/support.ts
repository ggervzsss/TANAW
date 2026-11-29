import { routes } from "@/app/routers/routes";
import type { UserRole } from "@/shared/types/role.types";

type PortalRole = Exclude<UserRole, "enterprise">;

/** The one line under a topic's name when it is chosen, for any role. */
export const helpCategoryDescriptions: Record<string, string> = {
  "Getting started": "What TANAW is for, the pages your portal has, and who does what.",
  "Account management": "Your invitation, profile, password, two-step verification, devices and appearance.",
  "Dashboard and analytics": "The city map, visitor figures, peak occupancy and Recent Activity.",
  Enterprises: "The registered places TANAW monitors: their details, accounts and opening hours.",
  "Camera monitoring": "How cameras and desktop apps report to TANAW, and what their states mean.",
  "Report management": "Monthly enterprise reports: when they are due, how they are reviewed, and the DOT forms.",
  "Requests and IT support": "Where help requests come from, how IT settles them, and how to get help yourself.",
  "LGU personnel": "Invite and look after the Admin, Staff and IT accounts of the LGU.",
  System: "The Activity record and the Email log in System.",
  Notifications: "What each alert or notification means, and where selecting it takes you.",
  Troubleshooting: "What to check, step by step, when something does not look right.",
};

/** Where a role's own work differs from the line above, its own line. */
const roleCategoryDescriptions: Partial<Record<PortalRole, Record<string, string>>> = {
  admin: {
    Enterprises: "Find a place, read its figures and cameras, and check its opening hours.",
    "Camera monitoring": "Read camera and desktop app states, and get IT's help when a camera stops counting.",
    "Report management": "Who sent their monthly report, where it is in Staff review, and each enterprise's history.",
    "Requests and IT support": "See what people asked IT for, follow each request, and add a note telling IT what you need.",
    Notifications: "The Alerts button, the camera pop-up and the alerts on the map.",
  },
  it: {
    Enterprises: "Register enterprises, send invitations, and keep their details, accounts and hours right.",
    "Camera monitoring": "Check a desktop app and its cameras, today's camera strip, and what to do when counting stops.",
    "Requests and IT support": "Pick up, answer, approve and settle the requests that reach IT.",
    Notifications: "The bell, the notification list, and where each notification takes you.",
  },
  staff: {
    "Report management": "Review and accept enterprise reports, remind late senders, and make the DOT consolidated reports.",
    "Requests and IT support": "Who to ask when something in TANAW or your account needs IT.",
    Notifications: "The bell, report notifications, and where they take you.",
  },
};

/** The line under a topic's name for this role. */
export function categoryDescription(category: string, role?: UserRole) {
  const own = role && role !== "enterprise" ? roleCategoryDescriptions[role]?.[category] : undefined;
  return own ?? helpCategoryDescriptions[category];
}

export type HelpSupportLink = { label: string; to: string };
export type HelpSupport = { title: string; paragraphs: string[]; links: HelpSupportLink[] };

/** Where each role takes a problem the Help Center cannot settle. Only paths that exist in TANAW. */
export const helpSupport: Record<PortalRole, HelpSupport> = {
  admin: {
    title: "Still stuck?",
    paragraphs: [
      "IT looks after accounts, cameras, the desktop app and the system settings. Requests lists what people have asked IT for. Open a request and use Add a note for IT to tell IT what you need done about it.",
      "If you cannot sign in, select Contact support on the sign-in page and describe the problem. IT and Admin receive it and reply to the email you give.",
    ],
    links: [{ label: "Open Requests", to: routes.admin.requests }],
  },
  it: {
    title: "Still stuck?",
    paragraphs: [
      "Requests from enterprises and from the sign-in page arrive in Requests. Activity and the Email log in System show who did what, and which emails did not arrive.",
      "Some changes need a second IT account, such as approving a change to your own sign-in email. Ask another IT account holder for those.",
    ],
    links: [
      { label: "Open Requests", to: routes.it.requests },
      { label: "Open System", to: routes.it.system },
    ],
  },
  staff: {
    title: "Still stuck?",
    paragraphs: [
      "IT looks after accounts and the TANAW system. For a problem with your account or with TANAW itself, ask the IT personnel in your office.",
      "If you cannot sign in, select Contact support on the sign-in page and describe the problem. IT and Admin receive it and reply to the email you give.",
    ],
    links: [],
  },
};

export type HelpPortalPage = { label: string; to: string; description: string; settings?: boolean };
export type HelpPortalGuide = {
  /** What this role does in TANAW, in a sentence or two. */
  summary: string;
  pages: HelpPortalPage[];
  /** Searches to try, in the reader's words. */
  searches: string[];
};

/** Each role's own portal: what it is for, its pages, and the searches people in that role make most. */
export const helpPortalGuide: Record<PortalRole, HelpPortalGuide> = {
  admin: {
    summary: "You oversee visitor activity, places, monthly reports and requests across San Pedro. IT and Staff make the changes; the Admin pages show you the result.",
    pages: [
      { label: "Dashboard", to: routes.admin.dashboard, description: "The city map and visitor figures" },
      { label: "Enterprise", to: routes.admin.enterprises, description: "Registered Enterprises and their cameras" },
      { label: "Reports", to: routes.admin.reports, description: "Who sent their monthly report" },
      { label: "Requests", to: routes.admin.requests, description: "What people asked IT for" },
      { label: "Recent Activity", to: routes.admin.activity, description: "Everything that happened, newest first" },
      { label: "General Settings", to: routes.admin.generalSettings, description: "Profile, password and appearance", settings: true },
    ],
    searches: ["camera not counting", "missing report", "offline", "add a note", "recovery code"],
  },
  it: {
    summary: "You handle requests, register enterprises, look after LGU accounts, and keep an eye on sign-ins and emails in System.",
    pages: [
      { label: "Requests", to: routes.it.requests, description: "Requests waiting for IT" },
      { label: "Enterprises", to: routes.it.enterprises, description: "Register and manage enterprises" },
      { label: "LGU Personnel", to: routes.it.personnel, description: "Admin, Staff and IT accounts" },
      { label: "System", to: routes.it.system, description: "Activity, Email log and Settings" },
      { label: "Notifications", to: routes.it.notifications, description: "Everything the bell has shown you" },
      { label: "General Settings", to: routes.it.generalSettings, description: "Profile, password and appearance", settings: true },
    ],
    searches: ["start on it", "invitation expired", "account change", "email log", "deactivate"],
  },
  staff: {
    summary: "You review the monthly reports enterprises send, accept them, and make the city's consolidated reports for DOT.",
    pages: [
      { label: "Reports", to: routes.staff.reports, description: "This month's submissions and reviews" },
      { label: "Consolidated Reports", to: routes.staff.consolidatedReports, description: "VAR 2M and VAR 3M for DOT" },
      { label: "Notifications", to: routes.staff.notifications, description: "Reports enterprises have sent" },
      { label: "General Settings", to: routes.staff.generalSettings, description: "Profile, password and appearance", settings: true },
    ],
    searches: ["accept report", "remind", "draft", "VAR 3M", "download PDF"],
  },
};
