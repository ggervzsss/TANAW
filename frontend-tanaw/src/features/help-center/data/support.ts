import { routes } from "@/app/routers/routes";
import type { UserRole } from "@/shared/types/role.types";

/** The one line under a category's name when it is chosen. */
export const helpCategoryDescriptions: Record<string, string> = {
  "Getting Started": "What the portal is for, the pages it has, and where to begin.",
  "Dashboard & Map": "The city map, the visitor figures on the Dashboard, and Recent Activity.",
  Requests: "Pick up, answer and settle the requests people send to IT.",
  Enterprises: "Find a place, read its figures and cameras, and check its opening hours.",
  "LGU Personnel": "Invite and look after Admin, Staff and IT accounts.",
  Reports: "Monthly enterprise reports: who sent them, where they are in review, and their history.",
  "Alerts & Requests": "Live alerts, the camera pop-up, and the requests people sent to IT.",
  System: "System settings, the activity log and the email log.",
  "Account & Settings": "Your profile, password, two-step verification, devices and appearance.",
  Troubleshooting: "What to check, and what to do, when something does not look right.",
  "Features Explained": "What the figures, statuses and roles in TANAW mean.",
};

export type HelpSupportLink = { label: string; to: string };
export type HelpSupport = { title: string; paragraphs: string[]; links: HelpSupportLink[] };

/** Where each role takes a problem the Help Center cannot settle. Only paths that exist in TANAW. */
export const helpSupport: Record<Exclude<UserRole, "enterprise">, HelpSupport> = {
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
