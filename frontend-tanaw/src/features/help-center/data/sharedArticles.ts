import type { HelpArticle } from "../model/helpArticles";

/*
 * Articles every web portal role reads: what TANAW is, signing in, the account and its settings,
 * using the portal on a phone, and the live connection. Report articles that Admin and Staff
 * share are at the end.
 */

export const sharedArticles: HelpArticle[] = [
  // ---------- Getting started ----------
  {
    id: "tanaw-roles",
    title: "What TANAW is, and who does what",
    summary: "How TANAW counts visitors, the four kinds of account, and which role looks after each part of the work.",
    roles: ["admin", "staff", "it"],
    category: "Getting started",
    kind: "explainer",
    keywords: ["what is tanaw", "about", "roles", "admin", "it", "staff", "enterprise", "who does what", "desktop app", "web portal", "permissions", "access"],
    recommended: true,
    sections: [
      {
        heading: "What TANAW does",
        paragraphs: [
          "TANAW counts visitors at San Pedro's registered tourism enterprises. Each enterprise runs the TANAW desktop app on a computer at the place; its cameras count people coming in and going out, and the app sends those counts to TANAW.",
          "Each month the enterprise also sends a monthly report from the desktop app. The LGU uses the web portal to watch the counts, look after the accounts and turn the monthly reports into the city's reports for the Department of Tourism (DOT).",
        ],
      },
      {
        heading: "The four kinds of account",
        terms: [
          {
            term: "Administrator",
            definition:
              "The Admin portal: the Dashboard map and figures, Registered Enterprises, the monthly report status, Requests and Recent Activity. Admin oversees and follows up, and adds notes for IT on requests.",
          },
          {
            term: "IT Personnel",
            definition: "The IT portal: handles Requests, registers enterprises and sends their invitations, invites and manages LGU Personnel, and looks after System.",
          },
          { term: "LGU Staff", definition: "The Staff portal: reviews and accepts enterprise reports, reminds enterprises that are late, and makes the consolidated reports for DOT." },
          {
            term: "Enterprise",
            definition: "A registered place. It uses the desktop app, not the web portal, to count visitors, send its monthly report and send requests to IT.",
          },
        ],
      },
      {
        heading: "Who changes what",
        bullets: [
          "Enterprise details, opening hours, closed days and enterprise accounts: IT, and the enterprise itself from the desktop app.",
          "Admin, Staff and IT accounts: IT, in LGU Personnel.",
          "A request's status: IT only. Admin can add notes; the sender can reply.",
          "Accepting a monthly report and making the consolidated reports: Staff.",
          "System settings, such as the sign-in lockout and the camera wait: IT.",
          "Your own profile, password, two-step verification and appearance: you, in General Settings.",
        ],
        callouts: [{ tone: "note", text: "Each portal shows only what its role can see and do. This Help Center shows only the guides for your role." }],
      },
    ],
    relatedArticleIds: ["sign-in-basics", "portal-on-phone", "account-status"],
  },
  {
    id: "sign-in-basics",
    title: "Sign in and sign out",
    summary: "Sign in with your work email, use Remember me safely, pass two-step verification and sign out.",
    roles: ["admin", "staff", "it"],
    category: "Getting started",
    kind: "guide",
    keywords: ["sign in", "log in", "login", "sign out", "log out", "logout", "remember me", "email", "password", "show password", "two-step", "verification code"],
    sections: [
      {
        heading: "Sign in",
        steps: [
          { text: "Open the TANAW portal. Enter the work email your invitation was sent to in Email, and your password in Password.", result: "The eye button in the Password field shows or hides what you typed." },
          {
            text: "Tick Remember me only on a computer that is yours alone.",
            result: "Remember me keeps you signed in on this device for longer. Leave it off on a shared computer.",
          },
          { text: "Select Sign in.", result: "Your portal opens: the Dashboard for Admin, Requests for IT, Reports for Staff." },
          {
            text: "If two-step verification is on, enter the 6-digit code from your authenticator app in Verification code and select Verify.",
            result: "You are signed in. Use a recovery code instead is there if your phone is not with you.",
          },
        ],
        callouts: [{ tone: "warning", text: "Each wrong password counts towards the sign-in lockout. After a few in a row, the Sign in button counts down before you can try again." }],
      },
      {
        heading: "Sign out",
        steps: [
          { text: "Open the account menu at the right of the top bar (your name), or the menu button on a phone.", result: "General Settings, Help Center and Sign Out are listed." },
          { text: "Select Sign Out.", result: "TANAW confirms Logout complete and returns you to the sign-in page." },
        ],
        callouts: [{ tone: "note", text: "If you have unsaved changes in General Settings, TANAW asks Sign out and discard changes? first. Choose Keep editing to go back to them." }],
      },
    ],
    relatedArticleIds: ["account-session-help", "account-two-step", "account-sessions"],
  },
  {
    id: "portal-on-phone",
    title: "Use the portal on a phone or tablet",
    summary: "Where the menu, the filters, the theme switch and the main actions go on a small screen.",
    roles: ["admin", "staff", "it"],
    category: "Getting started",
    kind: "guide",
    keywords: ["phone", "mobile", "tablet", "small screen", "menu", "navigation", "filters button", "theme", "touch"],
    sections: [
      {
        heading: "The menu",
        paragraphs: ["On a phone, or whenever the top bar is too narrow for every page, the pages move behind the menu button at the right of the top bar."],
        steps: [
          {
            text: "Select the menu button.",
            result: "The menu lists your portal's pages, with the same counts as the top bar, and your account: Edit profile, General Settings, Help Center, a Theme switch and Sign Out.",
          },
          { text: "Choose a page, or close the menu with the menu button or by tapping outside it.", result: "The menu closes by itself when the page changes." },
        ],
        callouts: [{ tone: "tip", text: "The Theme switch in the menu offers Light, Dark and System. It is the same choice as Appearance in General Settings." }],
      },
      {
        heading: "Lists and filters",
        bullets: [
          "Tables become stacked rows: each row shows its main line, with the other columns as labelled lines under it.",
          "Filters fold behind a Filters button. It shows how many filters are set; choose them, then close the panel.",
        ],
      },
      {
        heading: "Your role's pages on a phone",
        bullets: [
          "Admin: the Dashboard map's legend folds behind the Map key button.",
          "IT: a request opens as its own screen, with Requests at the top to go back, and the reply box stays at the bottom of the screen.",
          "Staff: once Generate consolidated report can be used, it stays at the bottom of the screen while you scroll.",
        ],
      },
    ],
    relatedArticleIds: ["display-preferences", "tanaw-roles"],
  },

  // ---------- Account management ----------
  {
    id: "accept-invitation",
    title: "Accept your invitation and set your password",
    summary: "Open the invitation email IT sent, create your password, and sign in to the portal for the first time.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["invitation", "activate", "activation", "new account", "set password", "first sign in", "welcome", "link expired", "account activation"],
    recommended: true,
    sections: [
      {
        heading: "Set your password",
        steps: [
          { text: "Open the invitation email from TANAW and select its link.", result: "Account Activation opens: Welcome, with your name, and when the link expires." },
          {
            text: "Enter a New Password, then the same password in Confirm Password.",
            result: "Password requirements tick each rule as you type: between 15 and 128 characters, and not a common or easily guessed password.",
          },
          { text: "Select Activate Account.", result: "Account activated appears: your password is ready." },
          { text: "Select Continue to sign in, and sign in with your work email and the new password.", result: "Your portal opens." },
        ],
        callouts: [
          { tone: "tip", text: "Spaces are allowed, and special characters are optional. A phrase of a few unrelated words is long enough and easy to remember. Password managers work here." },
        ],
      },
      {
        heading: "If the link does not work",
        paragraphs: [
          "Activation link unavailable means the link is invalid, has expired or was already used. Invitation links work once, and for a limited time: 24 hours by default. The page shows when yours expires.",
          "Ask IT to send the invitation again. In LGU Personnel, IT selects Send invitation again, or Send a new link once the old one has expired. Only the newest link works.",
        ],
        callouts: [{ tone: "note", text: "Check your spam folder first: the email may have been filtered. IT can see in the Email log whether the invitation was delivered." }],
      },
      {
        heading: "Then secure your account",
        paragraphs: ["Once you are in, turn on two-step verification in General Settings, Password & Security, so a password alone cannot open your account."],
      },
    ],
    relatedArticleIds: ["account-two-step", "sign-in-basics", "account-status"],
  },
  {
    id: "account-profile",
    title: "Update your profile",
    summary: "Change your photo, name and phone number, and see the account details only IT can change.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["profile", "profile information", "photo", "avatar", "name", "phone", "email", "department", "office", "edit profile"],
    sections: [
      {
        heading: "Change your photo, name or phone",
        steps: [
          { text: "Select your photo or initials in the top bar (Edit profile), or open the account menu and choose General Settings.", result: "Profile Information opens." },
          { text: "To add a photo, select Upload profile photo and choose a PNG, JPG or WebP image of 2 MB or less.", result: "The new photo shows, ready to save. Remove photo takes it away again." },
          { text: "Under Name and contact, change First Name, Middle Initial, Last Name or Phone.", result: "A bar appears at the foot of the page: Unsaved changes, with Discard and Save changes." },
          { text: "Select Save changes.", result: "TANAW confirms Profile updated, and the top bar shows your new name." },
        ],
        callouts: [{ tone: "tip", text: "Phone is optional. Use a Philippine mobile number, such as +63 917 123 4567." }],
      },
      {
        heading: "What you cannot change here",
        paragraphs: [
          "Your sign-in email, Department, and Governance & Account Details (System Role, Office / Unit, Account Status and Last Sign-In) are read-only. Ask IT if one of them needs to change.",
          "A new sign-in email has to be verified from its own inbox before it takes effect.",
        ],
        callouts: [{ tone: "note", text: "If you leave with unsaved edits, TANAW asks Discard unsaved settings? Choose Keep editing to go back to them." }],
      },
    ],
    relatedArticleIds: ["account-status", "account-password", "display-preferences"],
    page: { label: "Open General Settings", path: "settings/profile" },
  },
  {
    id: "account-status",
    title: "Your account details and status",
    summary: "What your role, account status and last sign-in show, and how a sign-in email change works.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "explainer",
    keywords: ["account status", "active", "verified", "not verified", "inactive", "deactivated", "system role", "office", "last sign-in", "governance", "email change", "verify email"],
    sections: [
      {
        heading: "Where to see them",
        paragraphs: ["Open General Settings, Profile Information. Governance & Account Details lists your System Role, Office / Unit, Account Status and Last Sign-In. They are read-only: IT keeps them."],
      },
      {
        heading: "Account Status",
        terms: [
          { term: "Active · Verified", definition: "Your account is on and you have set your password from the invitation. Everything works." },
          { term: "Active · Not verified", definition: "The account is on, but its invitation is not marked as completed. Ask IT to check it." },
          { term: "Inactive", definition: "IT turned the account off (deactivated it). It is signed out everywhere and cannot sign in until IT activates it again. Its past activity stays in the record." },
        ],
      },
      {
        heading: "System Role",
        terms: [
          { term: "Municipal Admin (Executive Oversight)", definition: "The Admin portal." },
          { term: "IT Personnel (System Administration)", definition: "The IT portal." },
          { term: "LGU Staff (Report Review)", definition: "The Staff portal." },
        ],
        callouts: [{ tone: "note", text: "When IT changes your role, you are signed out and the next sign-in opens your new portal." }],
      },
      {
        heading: "Changing your sign-in email",
        steps: [
          { text: "Ask IT to change it. IT enters the new address in LGU Personnel.", result: "TANAW sends a verification link to the new address and a notice to the old one." },
          { text: "Open the link from the new inbox.", result: "Email ownership verified. Your current email keeps working until IT approves the change." },
          {
            text: "Another IT account approves it.",
            result: "Both addresses get an email, and you sign in with the new one from then on.",
          },
        ],
        callouts: [{ tone: "warning", text: "The verification link works once and for a limited time. If it expires, ask IT to start the change again." }],
      },
    ],
    relatedArticleIds: ["account-profile", "accept-invitation", "tanaw-roles"],
    page: { label: "Open Profile Information", path: "settings/profile" },
  },
  {
    id: "account-password",
    title: "Change your password",
    summary: "Set a new password from Password & Security while you are signed in.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["password", "change password", "update password", "security", "current password", "15 characters"],
    sections: [
      {
        heading: "Set a new password",
        steps: [
          { text: "Open the account menu, choose General Settings, then Password & Security.", result: "Verify your identity and New password appear, with Two-Step Verification & Sessions." },
          { text: "Enter your Current Password.", result: "TANAW checks it when you save." },
          {
            text: "Enter a New Password, then the same password in Confirm New Password.",
            result: "The checklist ticks each requirement as you type (between 15 and 128 characters, not a common password), and shows Passwords match.",
          },
          { text: "Select Update password.", result: "TANAW confirms Password updated. Use the new password the next time you sign in." },
        ],
        callouts: [
          { tone: "tip", text: "A long phrase of a few unrelated words is easier to remember and harder to guess than a short, complex password." },
          { tone: "note", text: "If TANAW says Unable to update password, the current password was not right. Check Caps Lock and try again." },
        ],
      },
      {
        heading: "Forgot your current password?",
        paragraphs: ["Sign out, then use Forgot password? on the sign-in page. TANAW emails you a code to set a new one."],
      },
    ],
    relatedArticleIds: ["account-two-step", "account-sessions"],
    page: { label: "Open Password & Security", path: "settings/security" },
  },
  {
    id: "account-two-step",
    title: "Turn on two-step verification",
    summary: "Add an authenticator app, save your recovery codes, and turn two-step verification off if you need to.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["two-step verification", "2fa", "authenticator", "google authenticator", "microsoft authenticator", "setup key", "qr code", "scan", "recovery codes", "turn off 2fa", "security"],
    recommended: true,
    sections: [
      {
        heading: "Before you start",
        paragraphs: [
          "Two-step verification asks for a code from your phone after your password, so a stolen password alone cannot open your account.",
          "You need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator, and a safe place to keep 8 recovery codes.",
        ],
      },
      {
        heading: "Set it up",
        steps: [
          {
            text: "Open General Settings, then Password & Security. Under Two-Step Verification (2FA), select Set up 2FA.",
            result: "Set up two-step verification opens at Step 1 of 3 with a QR code.",
          },
          {
            text: "In your authenticator app, choose to add an account and scan the QR code. If you cannot scan it, enter the setup key under Can't scan the code? instead; Copy key puts it on your clipboard. On a phone, Open in authenticator app adds TANAW in one step.",
            result: "The app starts showing a 6-digit code for TANAW. If you entered the key, name the account TANAW and keep it time-based.",
          },
          {
            text: "Select Next. Enter the code your app shows now in 6-digit code, then select Turn on 2FA.",
            result: "Two-step verification is on. Step 3 of 3 shows your recovery codes. If the code changes while you type, use the new one.",
          },
          { text: "Select Copy codes or Download .txt, and keep the codes somewhere safe and private, apart from your phone.", result: "The file is called tanaw-recovery-codes.txt." },
          { text: "Tick I saved these codes, then select Done.", result: "Password & Security shows Authenticator app as Enabled." },
        ],
        callouts: [{ tone: "warning", text: "The recovery codes are shown only once. Each one signs you in once if you lose your phone. Save them before you select Done." }],
      },
      {
        heading: "Sign in with two-step verification",
        steps: [
          { text: "Sign in with your email and password.", result: "The Two-step verification page asks for the 6-digit code from your authenticator app." },
          { text: "Enter the newest code from the app in Verification code and select Verify.", result: "You are signed in." },
        ],
        callouts: [{ tone: "tip", text: "No phone with you? Select Use a recovery code instead and enter one of your saved codes." }],
      },
      {
        heading: "Turn it off, or get new recovery codes",
        steps: [
          { text: "In Password & Security, select Turn off 2FA.", result: "Turn off 2FA? asks for your Current Password." },
          { text: "Enter it and select Turn off 2FA.", result: "Two-step verification is off. Signing in asks for your password only, and your old recovery codes stop working." },
          { text: "To get new recovery codes, select Set up 2FA and go through the steps again.", result: "You get a new set of 8 codes." },
        ],
      },
    ],
    relatedArticleIds: ["account-session-help", "account-sessions"],
    page: { label: "Open Password & Security", path: "settings/security" },
  },
  {
    id: "account-sessions",
    title: "See and sign out your devices",
    summary: "See every device signed in to your account, and sign out one of them or all the others.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["sessions", "active sessions", "devices", "signed-in devices", "sign out", "sign out other devices", "sign out a device", "this device", "shared computer", "lost phone", "security"],
    sections: [
      {
        heading: "See where you are signed in",
        steps: [
          { text: "Open General Settings, then Password & Security.", result: "Active Sessions lists every device signed in to your account, this device first and marked This device." },
          {
            text: "Read each row.",
            result: "It names the browser and system, such as Firefox on Windows or Safari on iPhone, when it signed in, and when it was last active. The list updates on its own.",
          },
        ],
      },
      {
        heading: "Sign out one device",
        paragraphs: ["Do this for a device you no longer use, or one you do not recognize."],
        steps: [{ text: "Select Sign out on that device's row.", result: "The device leaves the list. On its next action it returns to the sign-in page and says it was signed out." }],
      },
      {
        heading: "Sign out every other device",
        paragraphs: ["Do this if you signed in on a shared or lost computer, or think someone else knows your password."],
        steps: [
          { text: "Select Sign out other devices.", result: "Sign out other devices? explains that every other browser and device will need your password again." },
          { text: "Select Sign out other devices to confirm.", result: "TANAW confirms Signed out of every other device. This device stays signed in." },
        ],
        callouts: [{ tone: "tip", text: "If you think someone knows your password, change it as well, and turn on two-step verification." }],
      },
      {
        heading: "Sign out of this device",
        paragraphs: ["Open the account menu and choose Sign Out. If you have unsaved settings, TANAW asks Sign out and discard changes? first."],
      },
    ],
    relatedArticleIds: ["account-password", "account-two-step", "maintenance-and-sign-out"],
    page: { label: "Open Password & Security", path: "settings/security" },
  },
  {
    id: "maintenance-and-sign-out",
    title: "Maintenance notices and automatic sign-out",
    summary: "What the gold maintenance notice means, and why TANAW may sign you out after a while without activity.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "explainer",
    keywords: ["maintenance", "maintenance notice", "scheduled maintenance", "downtime", "signed out", "automatic sign-out", "idle", "inactivity", "are you still there", "timeout", "session expired"],
    sections: [
      {
        heading: "The maintenance notice",
        paragraphs: [
          "When IT plans work on TANAW, a gold notice appears under the top bar and on the sign-in page. It says Scheduled maintenance before the work starts and Maintenance under way once it has, when it happens in Philippine time, and IT's message.",
          "Right after you sign in, the same notice also opens once in a small window with its status, start and end times. Close it with its X or Got it; the notice under the top bar stays.",
          "Save your work before the time it gives. The notice goes away by itself when the work ends. Select its X to hide it for now; it comes back if IT changes the notice.",
        ],
      },
      {
        heading: "Signed out after a while without activity",
        paragraphs: [
          "IT can have the portal sign people out after a set time without activity, so an unattended computer does not stay signed in. Activity in any open TANAW tab counts for all of them.",
        ],
        steps: [
          { text: "A minute before the time is up, Are you still there? opens with a countdown.", result: "Select Stay signed in, or press Escape, to keep working. Sign out now signs you out at once." },
          { text: "If nobody answers, TANAW signs you out.", result: "The sign-in page opens with a message such as You were signed out after 30 minutes without activity. Sign in again to carry on." },
        ],
        callouts: [{ tone: "note", text: "Settings you had not saved are lost when you are signed out, so save before you step away." }],
      },
    ],
    relatedArticleIds: ["account-sessions", "sign-in-basics"],
  },
  {
    id: "display-preferences",
    title: "Change the theme and text size",
    summary: "Switch between light and dark, and make TANAW's text larger or smaller without changing browser zoom.",
    roles: ["admin", "staff", "it"],
    category: "Account management",
    kind: "guide",
    keywords: ["appearance", "theme", "dark mode", "light mode", "system default", "large text", "text size", "font", "zoom", "accessibility", "display"],
    sections: [
      {
        heading: "Choose a theme",
        steps: [
          { text: "Open the account menu at the right of the top bar and choose General Settings.", result: "General Settings opens on Profile Information." },
          { text: "Choose Appearance.", result: "The Theme and Display Preferences groups appear." },
          { text: "Under Theme, choose Light Mode, Dark Mode or System Default.", result: "The whole portal changes at once. System Default follows your device's own light or dark setting." },
        ],
        callouts: [{ tone: "tip", text: "On a phone, the menu behind the menu button has a Theme switch too: Light, Dark or System." }],
      },
      {
        heading: "Change the text size",
        steps: [
          {
            text: "In Appearance, under Text size, choose Small, Default, Large or Extra Large.",
            result: "The Live preview shows the size, and the whole portal follows. The page says Saved once the choice is kept.",
          },
          { text: "To go back to the usual size, select Reset to default.", result: "Text size returns to Default. Your theme does not change." },
        ],
        callouts: [{ tone: "note", text: "Theme and text size save to your account on their own, so there is no Save button. They change nothing for anyone else." }],
      },
    ],
    relatedArticleIds: ["account-profile", "portal-on-phone"],
    page: { label: "Open General Settings", path: "settings/appearance" },
  },

  // ---------- Troubleshooting ----------
  {
    id: "account-session-help",
    title: "Can't sign in, locked out, or lost your authenticator",
    summary: "What to do when TANAW rejects your password, locks the account for a while, signs you out, or asks for a code you cannot get.",
    roles: ["admin", "staff", "it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["login", "sign in", "password", "forgot password", "locked", "lockout", "session", "expired", "recovery code", "authenticator", "lost phone", "contact support"],
    commonIssue: true,
    sections: [
      {
        heading: "Invalid email or password",
        paragraphs: ["TANAW shows Invalid email or password when the email and password do not match an active account. It does not say which one is wrong."],
        steps: [
          "Check that you typed your work email, the one your TANAW invitation was sent to.",
          "Check Caps Lock, then type the password again. The eye button in the Password field shows what you typed.",
          "If you still cannot sign in, reset the password (below) instead of trying again and again.",
        ],
        callouts: [{ tone: "warning", text: "Each wrong password counts towards the sign-in lockout. After a few in a row, the account is locked for a while." }],
      },
      {
        heading: "The account is locked",
        paragraphs: [
          "After too many wrong passwords in a row, TANAW shows Account temporarily locked and the Sign in button counts down, for example Try again in 4:59. IT chooses how many tries are allowed and how long the lock lasts.",
          "Wait until the countdown ends, then sign in again with the right password.",
        ],
      },
      {
        heading: "Reset a forgotten password",
        steps: [
          { text: "On the sign-in page, select Forgot password?", result: "The Forgot password window opens." },
          { text: "Enter your Registered email and select Continue.", result: "TANAW emails a 6-digit verification code to that address. The code works once and expires after a few minutes." },
          { text: "Enter the Verification code and select Verify code.", result: "You are asked for a new password." },
          { text: "Enter the New password twice and select Reset password.", result: "Password Updated appears. Select Return to login and sign in with the new password." },
        ],
        callouts: [
          { tone: "note", text: "If the code does not arrive, check your spam folder before asking for another. Asking too often shows Too many recovery requests; wait a while, then try again." },
        ],
      },
      {
        heading: "You were signed out",
        paragraphs: [
          "When a session ends, TANAW returns you to the sign-in page without a message. Sign in again and open the page you were using.",
          "If the two-step code page waits too long, TANAW shows This sign-in has expired. Sign in again. Start again from your email and password.",
        ],
      },
      {
        heading: "You lost the phone with your authenticator app",
        steps: [
          { text: "Sign in with your email and password as usual.", result: "The Two-step verification page asks for a 6-digit code." },
          { text: "Select Use a recovery code instead.", result: "The field changes to Recovery code." },
          { text: "Enter one of the recovery codes you saved when you turned on two-step verification, then select Verify.", result: "You are signed in. That code cannot be used again." },
          {
            text: "Open General Settings, then Password & Security. Select Turn off 2FA, then Set up 2FA with your new phone.",
            result: "Your new phone gives the codes, and you get a fresh set of recovery codes.",
          },
        ],
        callouts: [{ tone: "warning", text: "If you have no recovery codes left, nobody can sign in for you. Use Contact support on the sign-in page and say you lost your authenticator." }],
      },
      {
        heading: "Ask for help from the sign-in page",
        steps: [
          { text: "On the sign-in page, select Contact support.", result: "The Contact support window opens." },
          {
            text: "Enter Your name, Your email and Describe the sign-in issue, then select Record support request.",
            result: "Support request sent to TANAW support appears. IT and Admin receive it and reply to the email you gave.",
          },
        ],
        callouts: [{ tone: "tip", text: "Never send your password in a support request. IT never needs it." }],
      },
    ],
    relatedArticleIds: ["account-two-step", "account-password", "sign-in-basics"],
  },
  {
    id: "live-updates-paused",
    title: "Live updates paused or reconnecting",
    summary: "What the notice in the corner means, and what to do when live figures and alerts stop changing.",
    roles: ["admin", "staff", "it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["live updates", "paused", "reconnecting", "offline", "connection", "realtime", "not updating", "frozen"],
    sections: [
      {
        heading: "What the notice means",
        paragraphs: ["TANAW keeps a live connection open so figures, alerts and lists update without reloading. When that connection drops, a notice appears in the bottom corner of the screen."],
        terms: [
          { term: "Live updates paused. Reconnecting...", definition: "The connection dropped. TANAW is trying again by itself." },
          { term: "Live updates paused while offline", definition: "Your device has no internet connection. TANAW reconnects when it is back." },
          { term: "Restoring live updates...", definition: "The connection is back, and TANAW is catching up on what changed." },
        ],
      },
      {
        heading: "What to do",
        steps: [
          { text: "Wait a moment. Most drops last a few seconds.", result: "The notice goes away by itself, and the page catches up." },
          { text: "If it stays, check that your device is online: open another website, or check Wi-Fi.", result: "Once you are online, TANAW reconnects on its own." },
          { text: "If the notice still stays, reload the page.", result: "The page loads the latest figures. If TANAW asks you to sign in, your session ended; sign in again." },
        ],
        callouts: [{ tone: "note", text: "While updates are paused, what is on screen stays as it was. Figures and alerts may be a little behind until the notice goes away." }],
      },
    ],
    relatedArticleIds: ["page-not-loading", "account-session-help"],
  },
  {
    id: "page-not-loading",
    title: "A page did not load or shows an error",
    summary: "What to do when a page says it could not be loaded, a list stays empty, or a change was not saved.",
    roles: ["admin", "staff", "it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["could not be loaded", "error", "not loading", "blank", "empty", "try again", "not saved", "failed", "refresh", "reload"],
    commonIssue: true,
    sections: [
      {
        heading: "A page or list could not be loaded",
        paragraphs: ["Pages say so in plain words when TANAW could not be reached, such as Requests could not be loaded or Reports could not be loaded. What you saw before stays on screen where it can."],
        steps: [
          { text: "Select Try again where the page offers it.", result: "TANAW asks for the page again. Most problems clear on the first try." },
          { text: "If it fails again, check that your device is online, then reload the page.", result: "The page loads from the start, with your search and filters kept in the address." },
          { text: "If TANAW sends you to the sign-in page, sign in again.", result: "Your session had ended. Open the page you were using." },
        ],
      },
      {
        heading: "A change was not saved",
        paragraphs: [
          "When a change fails, a message says so, such as Changes not saved or Reply not sent, usually with the reason. Nothing was changed: what you typed is still there, so you can try again.",
          "If the message gives a reason, such as an email address that is already used, correct it first.",
        ],
        callouts: [{ tone: "tip", text: "If the same page keeps failing for everyone in the office, tell IT: the TANAW server or the office network may be down." }],
      },
    ],
    relatedArticleIds: ["live-updates-paused", "account-session-help"],
  },

  // ---------- Report management (Admin and Staff) ----------
  {
    id: "report-cycle",
    title: "How the monthly report cycle works",
    summary: "From the end of a month to the city's annual report: when reports open, when they are due, and what follows.",
    roles: ["admin", "staff"],
    category: "Report management",
    kind: "explainer",
    keywords: ["report cycle", "monthly report", "due date", "deadline", "10th", "due day", "timeline", "submission", "consolidation", "var 2m", "var 3m", "one report per month", "dot"],
    recommended: true,
    sections: [
      {
        heading: "One report per enterprise per month",
        paragraphs: [
          "Every registered enterprise sends one monthly report for each month, from the TANAW desktop app. It covers the visitors the place counted that month. A report that has been sent cannot be replaced.",
        ],
      },
      {
        heading: "The cycle, month by month",
        steps: [
          { text: "The month ends.", result: "From the 1st of the following month (Philippine time), the enterprise can send that month's report." },
          {
            text: "The enterprise sends its report before the due date: the 10th of the following month, unless IT changed the due day in System settings.",
            result: "Until it is sent, the report is Pending. Once sent, it is Submitted, and waits for Staff as Reviewing.",
          },
          { text: "The due date passes without a report.", result: "The report becomes Missing. Staff can still remind the enterprise, and a late report can still be sent." },
          { text: "Staff open each sent report and accept it.", result: "The report becomes Accepted: ready for the city's monthly report." },
          {
            text: "Staff generate the consolidated report for the month (the DOT form VAR 2M).",
            result: "If any enterprise has not sent its report yet, it is a Draft that Staff update as more reports are accepted. Once every report is in and accepted, it becomes final.",
          },
          { text: "Each finalized month counts in the year's annual report (VAR 3M).", result: "A month that is still a Draft is not counted until it is final." },
        ],
      },
      {
        heading: "Who does each part",
        terms: [
          { term: "Enterprise", definition: "Sends the monthly report from the desktop app." },
          { term: "Staff", definition: "Accepts each report, reminds late enterprises, and makes and downloads the VAR 2M and VAR 3M." },
          { term: "Admin", definition: "Follows who sent their report, and where each one is in Staff review, in Enterprise Reports." },
        ],
        callouts: [{ tone: "note", text: "An enterprise registered after a month has no report for that month." }],
      },
    ],
    relatedArticleIds: [],
  },
];
