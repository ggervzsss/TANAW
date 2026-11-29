import type { HelpArticle } from "../model/helpArticles";

/* Articles every web portal role reads: signing in, General Settings and the live connection. */

export const sharedArticles: HelpArticle[] = [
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
    relatedArticleIds: ["account-two-step", "account-password"],
  },
  {
    id: "display-preferences",
    title: "Change the theme and text size",
    summary: "Switch between light and dark, and make TANAW's text larger or smaller without changing browser zoom.",
    roles: ["admin", "staff", "it"],
    category: "Account & Settings",
    kind: "guide",
    keywords: ["appearance", "theme", "dark mode", "light mode", "system default", "large text", "text size", "font", "zoom", "accessibility", "display"],
    recommended: true,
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
    relatedArticleIds: ["account-profile"],
    page: { label: "Open General Settings", path: "settings/appearance" },
  },
  {
    id: "account-profile",
    title: "Update your profile",
    summary: "Change your photo, name and phone number, and see the account details only IT can change.",
    roles: ["admin", "staff", "it"],
    category: "Account & Settings",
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
    relatedArticleIds: ["account-password", "display-preferences"],
    page: { label: "Open General Settings", path: "settings/profile" },
  },
  {
    id: "account-password",
    title: "Change your password",
    summary: "Set a new password from Password & Security while you are signed in.",
    roles: ["admin", "staff", "it"],
    category: "Account & Settings",
    kind: "guide",
    keywords: ["password", "change password", "update password", "security", "current password"],
    sections: [
      {
        heading: "Set a new password",
        steps: [
          { text: "Open the account menu, choose General Settings, then Password & Security.", result: "Verify your identity and New password appear, with Two-Step Verification & Sessions." },
          { text: "Enter your Current Password.", result: "TANAW checks it when you save." },
          { text: "Enter a New Password, then the same password in Confirm New Password.", result: "The checklist ticks each requirement as you type, and shows Passwords match." },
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
    category: "Account & Settings",
    kind: "guide",
    keywords: ["two-step verification", "2fa", "authenticator", "google authenticator", "microsoft authenticator", "setup key", "recovery codes", "turn off 2fa", "security"],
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
            result: "Set up two-step verification opens at Step 1 of 3 and shows a setup key.",
          },
          {
            text: "In your authenticator app, choose to add an account and pick the option to enter a setup key. Copy key puts the key on your clipboard. On a device that has the app, you can select open the setup link instead.",
            result: "Name the account TANAW and keep it time-based. The app starts showing a 6-digit code for TANAW.",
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
    title: "Sign out other devices",
    summary: "See where you are signed in, and sign out every other browser and device at once.",
    roles: ["admin", "staff", "it"],
    category: "Account & Settings",
    kind: "guide",
    keywords: ["sessions", "devices", "sign out", "sign out other devices", "active session", "shared computer", "security"],
    sections: [
      {
        heading: "Sign out everywhere else",
        paragraphs: ["Do this if you signed in on a shared or lost computer, or think someone else knows your password."],
        steps: [
          { text: "Open General Settings, then Password & Security.", result: "Active Session shows this device, such as Chrome on Windows, marked This device, and when you signed in." },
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
    relatedArticleIds: ["account-password", "account-two-step"],
    page: { label: "Open Password & Security", path: "settings/security" },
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
    relatedArticleIds: ["account-session-help"],
  },
];
