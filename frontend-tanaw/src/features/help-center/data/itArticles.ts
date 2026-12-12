import type { HelpArticle } from "../model/helpArticles";

/*
 * IT portal articles: Requests (IT's first page), Enterprises and the page of each enterprise,
 * LGU Personnel, System (Activity and the Email log) and the notification bell. Every label is
 * written as the IT screens show it. Articles every role reads are in sharedArticles.ts.
 *
 * The System settings article is kept as it was; the settings it describes are being extended.
 */

export const itArticles: HelpArticle[] = [
  // ---------- Getting started ----------
  {
    id: "it-portal-tour",
    title: "Get to know the IT portal",
    summary: "What IT looks after in TANAW, the four pages of the IT portal, and the counts and menus in the top bar.",
    roles: ["it"],
    category: "Getting started",
    kind: "explainer",
    keywords: ["portal tour", "tour", "it portal", "pages", "navigation", "top bar", "menu", "what can it do", "bell", "amber count"],
    recommended: true,
    sections: [
      {
        heading: "What IT looks after",
        paragraphs: [
          "IT keeps TANAW running for everyone else: it answers the requests enterprises and people on the sign-in page send, registers enterprises and sends their owners' invitations, invites and manages the LGU's Admin, Staff and IT accounts, and keeps an eye on sign-ins and emails.",
        ],
      },
      {
        heading: "The pages",
        terms: [
          { term: "Requests", definition: "Requests opens when you sign in: help and approval requests waiting for IT, with each one's conversation beside the table." },
          { term: "Enterprises", definition: "Every registered enterprise, its account, desktop app and cameras. Select one to open its page: Connection, Details and account, and Opening hours." },
          { term: "LGU Personnel", definition: "The Admin, Staff and IT accounts of the LGU: register people, change their role, and turn access off when they leave." },
          { term: "System", definition: "Activity (who did what, with the technical detail), the Email log (which emails went out) and Settings (the rules every account follows)." },
        ],
      },
      {
        heading: "The top bar",
        bullets: [
          "The amber count beside Requests is how many open requests nobody in IT has picked up yet.",
          "The bell shows your unread notifications. Select it for the newest; View all notifications opens the full list.",
          "Your name opens the account menu: General Settings, Help Center and Sign Out. Select your photo or initials to edit your profile.",
          "On narrower screens, the pages move behind the menu button.",
        ],
      },
      {
        heading: "What needs a second IT account",
        paragraphs: [
          "Some changes cannot be made by one person alone. A new sign-in email has to be approved by an IT account other than the one that asked for it, and TANAW always keeps at least one active IT account. Nobody can change the first IT account's role or turn it off.",
        ],
      },
    ],
    relatedArticleIds: ["it-first-day", "tanaw-roles", "it-requests"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "it-first-day",
    title: "Your first day in IT: a checklist",
    summary: "Secure your account, then learn where requests, enterprises, accounts and the Email log are.",
    roles: ["it"],
    category: "Getting started",
    kind: "guide",
    keywords: ["first day", "checklist", "new it", "start", "onboarding", "setup", "begin"],
    recommended: true,
    sections: [
      {
        heading: "Secure your account",
        steps: [
          { text: "Open the account menu, choose General Settings, then Password & Security. If someone else set your password, change it now.", result: "TANAW confirms Password updated." },
          { text: "Under Two-Step Verification (2FA), select Set up 2FA and follow the three steps.", result: "Authenticator app shows Enabled, and you have saved 8 recovery codes somewhere safe." },
        ],
        callouts: [{ tone: "warning", text: "An IT account can change other people's access. Turn on two-step verification before anything else." }],
      },
      {
        heading: "Learn the pages",
        steps: [
          { text: "On Requests, look for the rows marked Not picked up yet.", result: "The requests nobody in IT has started yet. Start on it takes one." },
          { text: "Select Enterprises and read the three figures at the top.", result: "Registered enterprises, Desktop apps sending data and Cameras counting, each with a note on what needs a look." },
          { text: "Select LGU Personnel.", result: "The Admin, Staff and IT accounts, with each one's role, access and last sign-in." },
          { text: "Select System and choose the Email log tab.", result: "Every email TANAW sent in the last 7 days. The red count on the tab is how many were not delivered." },
          { text: "Select the bell in the top bar.", result: "Your newest notifications. Selecting one takes you to what it is about." },
        ],
        callouts: [{ tone: "tip", text: "Help Center is always in the account menu. Search it for any word you see on a screen." }],
      },
    ],
    relatedArticleIds: ["it-portal-tour", "account-two-step", "it-requests"],
  },

  // ---------- Requests and IT support ----------
  {
    id: "it-requests",
    title: "Pick up a request with Start on it",
    summary: "Find the requests waiting for IT, take one with Start on it, and open its details beside the table.",
    roles: ["it"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["request", "requests", "requests waiting for it", "start on it", "not picked up", "pick up", "take", "open", "filter", "search", "amber count"],
    recommended: true,
    commonIssue: true,
    sections: [
      {
        heading: "Find the requests waiting for IT",
        steps: [
          {
            text: "Requests opens when you sign in. The amber count beside Requests in the top bar is how many open requests nobody in IT has picked up.",
            result: "The table lists open requests first, then the newest. Status starts on Open: every request that is not resolved or approved.",
          },
          { text: "Look for titles in bold marked Not picked up yet.", result: "These are the open requests nobody in IT has started. Open lists them with the requests in progress." },
          { text: "To find one request, type in Search: a place, request or reference number. Narrow it with Type.", result: "Select Clear filters to see the open requests again." },
        ],
        callouts: [{ tone: "tip", text: "On a phone, Type and Status fold behind the Filters button, which shows how many filters are set." }],
      },
      {
        heading: "Take a request",
        steps: [
          { text: "Select Start on it on the request's row, or in its details.", result: "TANAW confirms You are on, with the reference number. The sender can see that IT is working on it." },
          { text: "Read the Status column.", result: "It shows In progress. Who is on it shows under Handled by in the request's details." },
        ],
        callouts: [{ tone: "note", text: "Only IT starts, resolves, approves or moves a request. Admin can add notes to it, and the sender can reply or reopen it." }],
      },
      {
        heading: "Open the details",
        steps: [
          {
            text: "Select the request's row.",
            result: "Its details open beside the table: the status sentence, What happened, Details, any Photos, Conversation and updates, and the reply box.",
          },
          { text: "Select the close button, or press Escape, when you are done.", result: "The table takes its full width again." },
        ],
        callouts: [{ tone: "tip", text: "On narrow screens a request opens as its own screen. Select Requests at the top to go back to the list." }],
      },
    ],
    relatedArticleIds: ["it-request-reply", "it-request-resolve", "it-request-statuses"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "it-request-reply",
    title: "Reply to the sender of a request",
    summary: "Write or pick a quick reply, send it, or send it and resolve the request in one step.",
    roles: ["it"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["reply", "send reply", "quick replies", "message", "answer", "send and mark resolved", "send and resolve", "conversation", "restart the app", "check the cable", "looking into it"],
    sections: [
      {
        heading: "Write a reply",
        steps: [
          { text: "Open the request. Under Reply to and the sender's name, select a quick reply, or type in Your reply.", result: "A quick reply only fills the field; nothing is sent until you choose to send." },
          { text: "Change the text so it fits what you found. Replies can be up to 2000 characters.", result: "Send reply is ready once the field has text." },
          {
            text: "Select Send reply.",
            result: "TANAW confirms Reply sent. The reply shows in Conversation and updates, and the sender gets it.",
          },
        ],
        terms: [
          { term: "Restart the app", definition: "Asks the enterprise to close the TANAW desktop app, wait 10 seconds and open it again." },
          { term: "Check the cable", definition: "Asks them to check that the camera's power and network cables are pushed in all the way." },
          { term: "Looking into it", definition: "Tells them you are looking into it and will update them in the request." },
        ],
      },
      {
        heading: "Send and resolve in one step",
        steps: [
          { text: "When your reply fixes the problem, select Send and mark resolved (Send and resolve on a phone).", result: "TANAW confirms Reply sent and resolved. The request shows Resolved; the sender can still reopen it." },
        ],
      },
      {
        heading: "Who gets your reply",
        bullets: [
          "An enterprise sees your reply in the TANAW desktop app, and TANAW emails it to the enterprise's address as well.",
          "Admin can read every reply in the request.",
          "Sign-in help from someone without an enterprise account has no account to reply to: their email address is under Sent by in Details. Write to them there too.",
        ],
        callouts: [{ tone: "note", text: "A resolved request says This request is resolved. Reopen it to reply. A decided account change says the conversation is closed." }],
      },
    ],
    relatedArticleIds: ["it-requests", "it-request-resolve", "it-request-statuses"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "it-request-resolve",
    title: "Resolve, reopen or move a request",
    summary: "Mark a request resolved when it is done, reopen one that needs another look, or move it to the right type.",
    roles: ["it"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["resolve", "mark resolved", "close", "done", "reopen", "move", "move to another type", "change type", "wrong type", "resolved"],
    sections: [
      {
        heading: "Mark a request resolved",
        steps: [
          { text: "Open the request and select Mark resolved.", result: "TANAW confirms Marked resolved. The sender can reopen it if the problem comes back." },
        ],
        callouts: [{ tone: "tip", text: "Tell the sender what you did first. Send and mark resolved does both at once." }],
      },
      {
        heading: "Reopen a request",
        steps: [
          { text: "Find it with Status set to Resolved, open it and select Reopen.", result: "TANAW confirms Reopened: the request is back in progress, with you, and you can reply again." },
        ],
        paragraphs: ["The enterprise can reopen a request from the desktop app too. You then get a notification that it needs another look."],
      },
      {
        heading: "Move a request to another type",
        steps: [
          { text: "Open the request and select Move to another type.", result: "The types are listed, with the current one ticked." },
          { text: "Choose the right type, such as Report problem.", result: "TANAW confirms Moved to that type, and the request now shows under it." },
        ],
        callouts: [{ tone: "note", text: "Account changes cannot be moved, resolved or reopened: they are approved or declined. Approved requests cannot be reopened either." }],
      },
    ],
    relatedArticleIds: ["it-requests", "it-account-change", "it-request-statuses"],
    page: { label: "Open Requests", path: "requests" },
  },
  {
    id: "it-account-change",
    title: "Approve or decline an account change",
    summary: "Check an enterprise's new business email, contact number or name, then approve it or decline it with a reason.",
    roles: ["it"],
    category: "Requests and IT support",
    kind: "guide",
    keywords: ["account change", "approve change", "decline", "business email", "contact number", "enterprise name", "verify the email", "ask for proof", "number not reachable", "approved"],
    commonIssue: true,
    sections: [
      {
        heading: "Where account changes come from",
        paragraphs: [
          "When an enterprise edits its business email, contact number or name in the desktop app, TANAW sends IT an Account change request. The change does not take effect until IT approves it.",
        ],
      },
      {
        heading: "Check the change",
        steps: [
          { text: "In Requests, set Type to Account change and open the request.", result: "Its details show what the value is Now and what was Asked for." },
          {
            text: "If you need more, choose a quick reply: Ask for proof, Verify the email (for an email) or Number not reachable (for a number), and send it.",
            result: "The enterprise is asked for a photo of the document, to open the verification link, or to check the number.",
          },
        ],
        callouts: [{ tone: "note", text: "A new business email must be verified from its own inbox first. Until then Approve change cannot be used, and a line under it says why." }],
      },
      {
        heading: "Approve it",
        steps: [{ text: "Select Approve change.", result: "TANAW confirms Change approved, with the new value. The change is in use at once and the request shows Approved." }],
      },
      {
        heading: "Decline it",
        steps: [
          { text: "Write the reason in Your reply first.", result: "It is sent to the enterprise with your decision." },
          { text: "Select Decline.", result: "TANAW confirms Change declined. The old value stays, and the enterprise is told." },
        ],
        callouts: [
          { tone: "warning", text: "Approving or declining cannot be undone, and neither asks you to confirm. Once decided, the request closes: it cannot be reopened or replied to." },
          { tone: "tip", text: "If the verification link expired, decline the change and ask the enterprise to send it again." },
        ],
      },
    ],
    relatedArticleIds: ["it-request-statuses", "it-enterprise-details", "it-email-change"],
    page: { label: "Open Requests", path: "requests?type=account-change" },
  },
  {
    id: "it-request-statuses",
    title: "Request types and statuses explained",
    summary: "The five request types, where each comes from, its statuses, and what its details show.",
    roles: ["it"],
    category: "Requests and IT support",
    kind: "explainer",
    keywords: ["request types", "sign-in help", "desktop app or camera problem", "report problem", "account change", "other", "status", "not picked up yet", "in progress", "resolved", "approved", "note from admin", "details"],
    sections: [
      {
        heading: "Types, and where they come from",
        terms: [
          { term: "Sign-in help", definition: "Sent from Contact support on the sign-in page by someone who cannot sign in." },
          { term: "Desktop app or camera problem", definition: "Sent from the desktop app. It may name the area and camera, and carry photos." },
          { term: "Report problem", definition: "Sent from the desktop app about a monthly report." },
          { term: "Account change", definition: "Sent by TANAW when an enterprise edits its business email, contact number or name in the desktop app." },
          { term: "Other", definition: "Anything else an enterprise sends." },
        ],
      },
      {
        heading: "Statuses",
        terms: [
          { term: "Not picked up yet", definition: "Open, and nobody in IT has started it. The sender is waiting." },
          { term: "In progress", definition: "Someone in IT is on it: You, or their name." },
          { term: "Resolved", definition: "Done. The sender or IT can reopen it. A declined account change is also shown as Resolved, and stays closed." },
          { term: "Approved", definition: "An account change IT approved. It is in use and cannot be reopened." },
        ],
        callouts: [{ tone: "tip", text: "The Status filter's Open covers Not picked up and In progress together. All statuses shows every request." }],
      },
      {
        heading: "In a request's details",
        terms: [
          { term: "Place", definition: "The enterprise, with a link to its page, or Not linked to an enterprise." },
          { term: "Sent by", definition: "The sender's name, with their email when TANAW has it." },
          { term: "Handled by", definition: "Who in IT is on it, or Not picked up yet." },
          { term: "Desktop app", definition: "The enterprise's desktop app right now, such as Online, Delayed or Offline, with when its last data came." },
          { term: "Area and camera", definition: "Where the problem is, when the enterprise said." },
          { term: "Photos", definition: "Pictures the enterprise attached. Select one to see it larger." },
        ],
      },
      {
        heading: "Conversation and updates",
        paragraphs: [
          "The conversation runs newest first and ends with Request sent, which says where the request came from. It holds the sender's messages, Reply from IT, every change of status, and Note from an Admin, highlighted: Admin uses these notes to tell IT what they need done. The enterprise does not see Admin's notes.",
        ],
      },
    ],
    relatedArticleIds: ["it-requests", "it-request-reply", "it-account-change"],
    page: { label: "Open Requests", path: "requests" },
  },

  // ---------- Enterprises ----------
  {
    id: "it-enterprise-list",
    title: "Find the enterprises that need attention",
    summary: "Read the figures on Enterprises, filter by Account Status, and check each place's app and cameras.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["enterprises", "needs attention", "invitation pending", "account status", "filter", "desktop apps sending data", "cameras counting", "registered enterprises", "search"],
    recommended: true,
    sections: [
      {
        heading: "Read the figures",
        terms: [
          { term: "Registered enterprises", definition: "How many there are, with how many are active, waiting for the owner to sign in, or deactivated." },
          { term: "Desktop apps sending data", definition: "How many active enterprises' apps are sending data, such as 11 of 12, with how many are delayed, offline or not set up yet." },
          { term: "Cameras counting", definition: "Cameras counting at places that are open now, such as 30 of 32, with how many are not counting and where." },
        ],
        callouts: [{ tone: "tip", text: "When a place needs attention, select Show places that need attention under the cameras figure." }],
      },
      {
        heading: "Filter and search",
        steps: [
          { text: "Choose an Account Status: All, Needs Attention or Invitation Pending.", result: "Needs Attention and Invitation Pending show how many enterprises each holds." },
          { text: "Type in Search: an enterprise, barangay or owner email.", result: "Only the enterprises that match every word stay." },
          { text: "Select an enterprise's row.", result: "Its page opens on the Connection tab." },
        ],
        terms: [
          { term: "Needs Attention", definition: "Active, open now, and its desktop app is delayed or offline, or a camera is not counting." },
          { term: "Invitation Pending", definition: "The owner has not accepted the invitation yet, or the link expired." },
        ],
      },
      {
        heading: "Read a row",
        terms: [
          { term: "Account", definition: "Active, Invitation sent, Invitation expired or Deactivated, with the owner email or when it happened." },
          { term: "Desktop app", definition: "Online, Delayed, Offline, Closed, Not set up yet or Signed out, with when the last data came." },
          { term: "Cameras", definition: "How many are counting, such as 3 of 4 counting, and what is wrong with the others." },
        ],
      },
    ],
    relatedArticleIds: ["it-connection", "it-monitoring-statuses", "it-enterprise-invitation"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-enterprises",
    title: "Register an enterprise",
    summary: "Enter its details, pin its entrance, set its hours, and send the owner the sign-in invitation.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["register enterprise", "new enterprise", "add enterprise", "invitation", "owner email", "attraction type", "dot category", "barangay", "map pin", "opening hours"],
    recommended: true,
    sections: [
      {
        heading: "Fill in the details",
        steps: [
          { text: "On Enterprises, select Register enterprise.", result: "Register enterprise opens. Every field is required unless it says (optional)." },
          {
            text: "Enter the Enterprise name and choose the Attraction type, the DOT attraction category. For Other, say What kind of attraction is it?",
            result: "You can search the categories by name, type or code.",
          },
          { text: "Enter the Block, lot and street, and choose the Barangay.", result: "Choosing a search result on the map fills in the street for you." },
          {
            text: "Under Owner or manager, enter the First name and Last name (M.I. is optional). Add a Contact number if you have one: 10 digits after +63, starting with 9.",
            result: "The owner's name shows on the enterprise's account.",
          },
          { text: "Enter the Owner email.", result: "The sign-in invitation goes to the Owner email." },
        ],
      },
      {
        heading: "Pin it on the map",
        steps: [
          {
            text: "Under Address and map pin, search for a place or address, or click the map inside San Pedro to pin the entrance. Drag the pin to correct it.",
            result: "Pin set in, with the barangay and the coordinates. The pin decides where the place shows on the Admin map.",
          },
        ],
        callouts: [{ tone: "warning", text: "The pin and the Barangay must agree. If they do not, TANAW asks you to choose the pin's barangay or move the pin." }],
      },
      {
        heading: "Set the hours and send the invitation",
        steps: [
          {
            text: "Under Opening hours, keep Daily, 8:00 AM – 5:00 PM, or select Change hours now to set each day.",
            result: "You can also change the hours and add closed days after registering.",
          },
          { text: "Select Register and send invitation.", result: "TANAW confirms Enterprise registered: the invitation went to the owner email." },
        ],
        callouts: [
          {
            tone: "note",
            text: "The owner sets a password from the email and signs in to the TANAW desktop app; the cameras are added there. Until then the enterprise shows Invitation sent and Not set up yet.",
          },
        ],
      },
    ],
    relatedArticleIds: ["it-enterprise-invitation", "it-enterprise-hours", "it-enterprise-list"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-enterprise-invitation",
    title: "Send an owner's invitation again",
    summary: "Send a new sign-in link when an owner has not accepted the invitation, or the link expired.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["invitation", "send again", "send a new link", "expired", "invitation expired", "invitation sent", "not accepted", "owner", "resend", "activation"],
    commonIssue: true,
    sections: [
      {
        heading: "From the list",
        steps: [
          { text: "On Enterprises, choose Invitation Pending.", result: "Only the enterprises whose owner has not signed in yet stay, with Invitation sent or Invitation expired." },
          { text: "Select Send again, or Send a new link if it expired.", result: "TANAW confirms Invitation sent: a new sign-in link went to the owner email. The old link stops working." },
        ],
      },
      {
        heading: "From the enterprise's page",
        steps: [
          { text: "Open the enterprise and choose Details and account.", result: "Sign-in account shows the Owner email, Access and Last signed in." },
          { text: "Select Send invitation again, or Send a new invitation link.", result: "The same new link goes out." },
        ],
      },
      {
        heading: "Wrong owner email?",
        paragraphs: [
          "While the owner has not signed in, you can correct the Owner email on Details and account and select Save details. A new invitation goes to the new address.",
          "Once the owner has signed in, the email can only change through an account change request from the desktop app, which you approve in Requests.",
        ],
        callouts: [{ tone: "tip", text: "If the owner says nothing arrived, check the Email log in System for a Sign-in invitation that was Not delivered." }],
      },
    ],
    relatedArticleIds: ["it-email-not-delivered", "it-enterprise-details", "it-enterprises"],
    page: { label: "Open Enterprises", path: "enterprises?show=pending" },
  },
  {
    id: "it-enterprise-details",
    title: "Edit an enterprise's details and account",
    summary: "Change an enterprise's details, send its owner a password reset email, and deactivate or activate its account.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["edit enterprise", "save details", "details and account", "password reset", "reset password", "deactivate enterprise", "activate enterprise", "sign-in account", "owner email", "address"],
    sections: [
      {
        heading: "Change the details",
        steps: [
          { text: "Open the enterprise and choose Details and account (Details on a phone).", result: "The same fields as when it was registered, with its map pin." },
          { text: "Change what you need and select Save details.", result: "Save these changes? lists each change, such as the old and new name." },
          { text: "Select Save details to confirm.", result: "TANAW confirms Details saved. Changes show on the Admin map and on reports from now on." },
        ],
        callouts: [{ tone: "note", text: "The opening hours are on their own tab, Opening hours." }],
      },
      {
        heading: "Help the owner sign in",
        steps: [
          {
            text: "Under Sign-in account, select Send a password reset email.",
            result: "TANAW confirms Password reset email sent. The owner chooses Forgot password on the sign-in page and enters the code from the email.",
          },
        ],
        callouts: [{ tone: "note", text: "One reset email can be sent a minute. The button counts down before you can send another." }],
      },
      {
        heading: "Deactivate or activate the enterprise",
        steps: [
          { text: "Select Deactivate enterprise.", result: "Deactivate this enterprise? explains that the desktop app is signed out and its cameras stop counting." },
          { text: "Select Deactivate enterprise to confirm.", result: "TANAW confirms Enterprise deactivated. Past reports stay." },
          {
            text: "To let it back in, select Activate enterprise.",
            result: "TANAW confirms Enterprise activated: the desktop app can sign in again, or, if the owner never signed in, a new invitation goes out.",
          },
        ],
        callouts: [
          { tone: "warning", text: "While deactivated, the place sends no counts and no live figures. Deactivate only a place that has closed or left TANAW, not one with a camera problem." },
        ],
      },
    ],
    relatedArticleIds: ["it-enterprise-hours", "it-account-change", "it-enterprise-invitation"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-enterprise-hours",
    title: "Set opening hours and closed days",
    summary: "Set each day's hours and mark closed days, so a closed place is never flagged as offline.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["opening hours", "hours", "weekly hours", "save hours", "open 24 hours", "closed", "break", "add a break", "closed days", "holiday", "closure", "add closed day", "remove"],
    sections: [
      {
        heading: "Why the hours matter",
        paragraphs: [
          "TANAW only expects counts while a place is open. Outside its hours, and on its closed days, a quiet camera or desktop app is not flagged, and reports show those days as closed rather than as zero visitors.",
        ],
      },
      {
        heading: "Set the weekly hours",
        steps: [
          { text: "Open the enterprise and choose Opening hours.", result: "Weekly hours shows Monday to Sunday. With none saved, the usual 8:00 AM to 5:00 PM is shown." },
          { text: "For each day, choose Open, Open 24 hours or Closed. For Open, select each time, turn the hour and minute wheels, then select Apply.", result: "A day can have a midday break: select Add a break for a second opening time." },
          { text: "Select Save hours.", result: "TANAW confirms Hours saved. TANAW uses them at once to tell a closed place from an offline one." },
        ],
        callouts: [{ tone: "note", text: "If the attraction type, barangay or address is missing, TANAW asks you to add them on the Details tab first." }],
      },
      {
        heading: "Add a closed day",
        steps: [
          { text: "Under Closed days, select Date, choose the day on the calendar and select Apply. For several days in a row, choose the Last day the same way.", result: "Last day and Reason are optional; with no Last day, the closure is one day." },
          { text: "Add a Reason, such as Pond cleaning, and select Add closed day.", result: "TANAW confirms Closed day added, and the day is listed." },
          { text: "To undo one, select Remove beside it.", result: "TANAW confirms Closed day removed: it is a normal day again." },
        ],
        callouts: [{ tone: "tip", text: "Enterprises can change their own hours and closures in the desktop app too. Check here when a place shows offline at a time it should be closed." }],
      },
    ],
    relatedArticleIds: ["it-enterprise-details", "it-desktop-offline", "it-monitoring-statuses"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-enterprise-notice",
    title: "Send a notice to an enterprise",
    summary: "Send a short message to an enterprise's desktop app, such as a quick fix they can do on site.",
    roles: ["it"],
    category: "Enterprises",
    kind: "guide",
    keywords: ["notice", "send a notice", "message enterprise", "notify", "desktop app notification", "quick fix", "tell enterprise"],
    sections: [
      {
        heading: "Send it",
        steps: [
          { text: "Open the enterprise. On the Connection tab, go to Send a notice.", result: "A Title and a Message field." },
          { text: "Enter a short Title, such as Check the Gate A camera cable, and the Message.", result: "Both are needed." },
          { text: "Select Send to and the enterprise's name.", result: "TANAW confirms Notice sent: it shows in the enterprise's desktop app now." },
        ],
      },
      {
        heading: "When you cannot send one",
        bullets: [
          "A deactivated enterprise: activate it first.",
          "An enterprise whose owner has not signed in yet: notices reach the desktop app once the owner signs in.",
        ],
        callouts: [{ tone: "note", text: "A notice is not a request. For a conversation the enterprise can reply to, answer one of their requests instead." }],
      },
    ],
    relatedArticleIds: ["it-connection", "it-camera-not-counting", "it-request-reply"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },

  // ---------- Camera monitoring ----------
  {
    id: "it-connection",
    title: "Check a desktop app and its cameras",
    summary: "The Connection tab: the desktop app, today's camera record by hour, and the place's requests.",
    roles: ["it"],
    category: "Camera monitoring",
    kind: "guide",
    keywords: ["connection", "desktop app status", "last data received", "app version", "signed in on computer", "cameras today", "camera strip", "dropped out", "requests from this place", "update available"],
    recommended: true,
    sections: [
      {
        heading: "The desktop app",
        steps: [{ text: "Open the enterprise from Enterprises.", result: "Its page opens on Connection. A line at the top sums up its state, such as All 4 cameras counting." }],
        terms: [
          { term: "Desktop app status", definition: "Online, Delayed, Offline, Closed, Not set up yet or Signed out." },
          { term: "Last data received", definition: "When TANAW last heard from the app, or Never." },
          { term: "App version", definition: "The version the place runs, marked latest or update available." },
          { term: "Signed in on computer", definition: "The computer the desktop app is signed in on." },
        ],
      },
      {
        heading: "Cameras today",
        paragraphs: ["Each camera has a strip of today's hours, one block per hour, with its brand and its state now, such as Counting or Not counting since a time."],
        terms: [
          { term: "Counting", definition: "The camera counted through that hour." },
          { term: "Dropped out at times", definition: "It stopped for part of the hour." },
          { term: "Not counting", definition: "It sent nothing that hour while the place was open." },
          { term: "Closed", definition: "The place was closed, so nothing was expected." },
          { term: "Not yet", definition: "The hour has not come yet." },
        ],
        callouts: [{ tone: "note", text: "The status refreshes every 30 seconds, and the strip every minute." }],
      },
      {
        heading: "Requests from this place",
        paragraphs: ["The newest five requests the enterprise sent, with their type, reference number and status. Select one to open it in Requests."],
      },
    ],
    relatedArticleIds: ["it-monitoring-statuses", "it-camera-not-counting", "it-enterprise-notice"],
    page: { label: "Open Enterprises", path: "enterprises" },
  },
  {
    id: "it-monitoring-statuses",
    title: "Desktop app and camera states explained",
    summary: "Every state the Desktop app and Cameras columns can show, what Needs Attention counts, and when TANAW tells IT.",
    roles: ["it"],
    category: "Camera monitoring",
    kind: "explainer",
    keywords: ["online", "delayed", "offline", "closed", "not set up yet", "signed out", "counting", "not counting", "stopped with the desktop app", "no cameras yet", "camera wait", "offline all day", "needs attention"],
    sections: [
      {
        heading: "Desktop app",
        terms: [
          { term: "Online", definition: "Sending data, with when the last data came." },
          { term: "Delayed", definition: "Data is late, but the app has not gone offline yet." },
          { term: "Offline", definition: "No data for a while during opening hours." },
          { term: "Closed", definition: "The place is outside its hours or on a closed day, so nothing is expected." },
          { term: "Not set up yet", definition: "The owner has not signed in, or no data has come yet." },
          { term: "Signed out", definition: "The enterprise is deactivated." },
        ],
      },
      {
        heading: "Cameras",
        terms: [
          { term: "3 of 4 counting", definition: "How many cameras are counting now, with what is wrong with the others." },
          { term: "No cameras yet", definition: "None added. Cameras are added in the desktop app." },
          { term: "Not expected while closed", definition: "The place is closed, so the cameras are not checked." },
          { term: "Stopped with the desktop app", definition: "The cameras stopped along with the desktop app." },
        ],
      },
      {
        heading: "When TANAW tells IT",
        bullets: [
          "A camera that stops for longer than the camera wait in System settings raises a Camera not counting alert for Admin, and shows under Needs Attention.",
          "A desktop app that sends nothing during a whole day of opening hours sends IT a notification after closing: the place was offline all day.",
          "Monitoring activity, such as Camera Stopped Counting and Camera Counting Again, is recorded in System, Activity, under System.",
        ],
      },
    ],
    relatedArticleIds: ["it-connection", "it-desktop-offline", "it-camera-not-counting"],
  },

  // ---------- LGU personnel ----------
  {
    id: "it-personnel",
    title: "Register LGU personnel",
    summary: "Invite a new Admin, Staff or IT account, and send the invitation again if it expires.",
    roles: ["it"],
    category: "LGU personnel",
    kind: "guide",
    keywords: ["lgu personnel", "register personnel", "invite", "new account", "add user", "role", "admin", "staff", "it", "invitation", "send invitation again", "send a new link"],
    recommended: true,
    sections: [
      {
        heading: "Register someone",
        steps: [
          { text: "On LGU Personnel, select Register personnel.", result: "Register personnel opens. TANAW emails them a link to set a password." },
          {
            text: "Enter the First name, Last name and Work email. Middle initial and Phone (10 digits after +63, starting with 9) are optional.",
            result: "The invitation link goes to the work email.",
          },
          { text: "Choose a Role: Admin, Staff or IT. Each one says what that role does.", result: "Staff is chosen to begin with." },
          { text: "Select Send invitation.", result: "TANAW confirms Invitation sent. The person shows as Invitation sent, with when it was sent and when it expires." },
        ],
        callouts: [{ tone: "warning", text: "Choose the role with care: an IT account can change other people's access and the system settings." }],
      },
      {
        heading: "If the invitation expires",
        steps: [
          {
            text: "On the person's row, select Send invitation again, or Send a new link once it says Invitation expired.",
            result: "TANAW confirms Invitation sent again. Only the newest link works.",
          },
        ],
        callouts: [{ tone: "note", text: "Invitation links last 24 hours by default. Once the person has set a password, use Forgot password? on the sign-in page instead." }],
      },
    ],
    relatedArticleIds: ["it-personnel-manage", "it-personnel-access", "it-email-not-delivered"],
    page: { label: "Open LGU Personnel", path: "personnel" },
  },
  {
    id: "it-personnel-manage",
    title: "Change, deactivate or activate an LGU account",
    summary: "Edit a person's name, email, phone or role, turn their access off when they leave, and turn it back on.",
    roles: ["it"],
    category: "LGU personnel",
    kind: "guide",
    keywords: ["edit", "change role", "role", "deactivate", "activate", "leave", "left", "access", "show deactivated accounts", "save changes", "confirm and save"],
    sections: [
      {
        heading: "Edit an account",
        steps: [
          { text: "Search by name or email, or choose a Role. Select the person's row.", result: "Edit, with their name, opens." },
          { text: "Change what you need and select Save changes.", result: "Save these changes? lists each change, from the old value to the new one." },
          { text: "Select Confirm and save, or Back to editing.", result: "TANAW confirms Changes saved." },
        ],
        callouts: [
          { tone: "note", text: "Changing someone's role signs them out. Their next sign-in opens their new portal." },
          { tone: "note", text: "A new work email for someone who has set a password needs verifying and a second IT account's approval. See Approve a new sign-in email." },
        ],
      },
      {
        heading: "Turn access off when someone leaves",
        steps: [
          { text: "Select Deactivate on the person's row.", result: "Deactivate, with their name, explains that they are signed out now and cannot sign in until IT activates them again." },
          { text: "Select Deactivate to confirm.", result: "They show as Deactivated: Turned off, with the date and who did it. Their past activity stays in the record." },
        ],
        callouts: [{ tone: "tip", text: "Deactivated accounts are hidden from the list. Tick Show deactivated accounts to see them." }],
      },
      {
        heading: "Turn access back on",
        steps: [
          { text: "Tick Show deactivated accounts and select Activate on the person's row.", result: "They can sign in again with the same role, or get a new invitation if they never set a password." },
        ],
      },
    ],
    relatedArticleIds: ["it-personnel-access", "it-email-change", "it-personnel"],
    page: { label: "Open LGU Personnel", path: "personnel" },
  },
  {
    id: "it-email-change",
    title: "Approve a new sign-in email",
    summary: "How a new sign-in email for an LGU account is verified, and why a second IT account approves it.",
    roles: ["it"],
    category: "LGU personnel",
    kind: "guide",
    keywords: ["email change", "sign-in email", "new email", "approve", "decline", "verify", "verification link", "second it account", "another it account", "work email"],
    commonIssue: true,
    sections: [
      {
        heading: "Start the change",
        steps: [
          {
            text: "Edit the person in LGU Personnel, enter the new Work email, and save.",
            result:
              "TANAW sends a verification link to the new address and a notice to the old one. Approvals, with an amber count, appears beside Register personnel, and their row is marked Email change pending.",
          },
          { text: "The person opens the link from the new inbox.", result: "In Approvals, the change is marked Verified instead of Waiting for verification." },
        ],
        callouts: [{ tone: "note", text: "Their old email keeps working until the change is approved. If they never set a password, the new email takes effect at once with a fresh invitation instead." }],
      },
      {
        heading: "Approve or decline it",
        steps: [
          {
            text: "Select Approvals, or Email change pending on the person's row. Read the change: who asked and when, from which address to which.",
            result: "Approve shows once the new address is verified and you are allowed to approve it.",
          },
          { text: "Select Approve.", result: "TANAW confirms Email change approved. They sign in with the new email from now on, and both addresses get an email." },
          { text: "Or select Decline.", result: "TANAW confirms Email change declined. The current email stays, and they are told." },
        ],
        callouts: [
          {
            tone: "warning",
            text: "The IT account that asked for the change, and the account's owner, cannot approve it. When the change says Another IT account has to approve it, ask a colleague in IT.",
          },
        ],
      },
    ],
    relatedArticleIds: ["it-personnel-manage", "it-personnel-access"],
    page: { label: "Open LGU Personnel", path: "personnel" },
  },
  {
    id: "it-personnel-access",
    title: "Access states and protected accounts",
    summary: "What the Access column shows, and why some accounts cannot be edited or turned off.",
    roles: ["it"],
    category: "LGU personnel",
    kind: "explainer",
    keywords: ["access", "active", "can sign in", "invitation sent", "invitation expired", "deactivated", "protected", "first it account", "last active it account", "last active admin account", "you", "never"],
    sections: [
      {
        heading: "Access",
        terms: [
          { term: "Active", definition: "Can sign in." },
          { term: "Invitation sent", definition: "Waiting for them to set a password, with when it was sent and when it expires, or Invitation expired." },
          { term: "Deactivated", definition: "Turned off, with the date and who did it. They cannot sign in." },
        ],
        paragraphs: ["Last signed in shows the date and time of their last sign-in, or Never."],
      },
      {
        heading: "Accounts that are protected",
        terms: [
          { term: "First IT account", definition: "The account TANAW started with. Nobody can change its role, edit it here or turn it off. Its row says Protected." },
          { term: "You", definition: "You cannot deactivate yourself or remove your own IT access." },
          { term: "Last active IT account", definition: "TANAW always keeps at least one active IT account, so the last one cannot be turned off or given another role." },
          { term: "Last active Admin account", definition: "The last active Admin account cannot be turned off." },
        ],
        callouts: [{ tone: "note", text: "Someone who never accepted their invitation cannot be deactivated; let the invitation expire, or correct their details." }],
      },
    ],
    relatedArticleIds: ["it-personnel-manage", "it-personnel"],
    page: { label: "Open LGU Personnel", path: "personnel" },
  },

  // ---------- System ----------
  {
    id: "it-system-activity",
    title: "Trace an event in Activity",
    summary: "Find who did what and when in System, with the technical detail IT needs: IP address, browser and session.",
    roles: ["it"],
    category: "System",
    kind: "guide",
    keywords: ["activity", "audit", "log", "who did", "technical detail", "ip address", "browser", "session", "sign-in and security", "account locked", "trace"],
    sections: [
      {
        heading: "Find the event",
        steps: [
          { text: "Open System. The Activity tab opens first.", result: "Every event, newest first: When, Activity, By and Type. Entries never change." },
          {
            text: "Choose a type: All, Sign-in and security, Requests, Accounts, Enterprises or System.",
            result: "Only that type stays. System holds monitoring, settings, maintenance and reports.",
          },
          {
            text: "Use Previous, Next or a page number under the list to see older entries.",
            result: "Five entries show on each page. Select a column name, such as When or Type, to sort the whole list by it.",
          },
        ],
      },
      {
        heading: "Read the technical detail",
        steps: [
          { text: "Select a row.", result: "Its technical detail opens under it." },
          { text: "Read IP address, Browser and Session.", result: "The browser shows as a short name, such as Chrome on Windows or the TANAW desktop app, with the full detail under it." },
          { text: "Use the link in the detail, such as Open the request or Open enterprise details.", result: "The page it is about opens." },
        ],
        callouts: [{ tone: "tip", text: "Where from reads TANAW itself, not a browser, for what TANAW did by itself, such as marking a camera as not counting." }],
      },
      {
        heading: "Common events to look for",
        terms: [
          { term: "Account Locked", definition: "Too many wrong passwords in a row." },
          { term: "Password Reset, Password Recovery Requested", definition: "Someone used Forgot password? on the sign-in page." },
          { term: "Invitation Resent, Invitation Accepted", definition: "An invitation was sent again, or someone set their password." },
          { term: "Account Status Changed", definition: "An account was deactivated or activated." },
          { term: "Email Delivery Retried", definition: "Someone used Try again in the Email log." },
        ],
      },
    ],
    relatedArticleIds: ["it-email-log", "it-account-troubleshooting", "it-system-settings"],
    page: { label: "Open System", path: "system?tab=activity" },
  },
  {
    id: "it-email-log",
    title: "Check the Email log and send an email again",
    summary: "See every email TANAW sent in the last 7 days, find the ones that were not delivered, and try again.",
    roles: ["it"],
    category: "System",
    kind: "guide",
    keywords: ["email log", "email", "not delivered", "delivered", "sending", "problems only", "try again", "invitation email", "password reset code", "request reply", "delivery"],
    sections: [
      {
        heading: "Find an email",
        steps: [
          { text: "Open System and choose Email log.", result: "Every email TANAW sent in the last 7 days. The red count on the tab is how many were not delivered." },
          { text: "Choose Problems only.", result: "Only the emails that were not delivered, or can be tried again." },
          { text: "Read the row: when it was Sent, To whom, which Email, and the Result.", result: "Under the result, the reason it was not delivered, or Trying again shortly." },
        ],
        terms: [
          { term: "Delivered", definition: "The mail service accepted it." },
          { term: "Sending", definition: "Waiting to send, sending now, or trying again shortly." },
          { term: "Not delivered", definition: "It failed, was cancelled or expired. The line under it says why." },
        ],
      },
      {
        heading: "Send it again",
        steps: [
          { text: "Select Try again on the email.", result: "TANAW confirms Trying again, and the row shows Sending again." },
        ],
        callouts: [
          {
            tone: "note",
            text: "Try again only shows for a while after the email first failed, and while what it carries is still valid. Otherwise send a new one from where it started: Send invitation again, Send a password reset email, or Forgot password? on the sign-in page.",
          },
        ],
      },
      {
        heading: "The kinds of email",
        terms: [
          { term: "Sign-in invitation", definition: "The link to set a password, for a new account." },
          { term: "Password reset code", definition: "The code from Forgot password?, or from Send a password reset email." },
          { term: "Email change, Email change code, Email change notice, Email change approved", definition: "The steps of changing a sign-in email." },
          { term: "Request reply", definition: "IT's reply to an enterprise's request." },
        ],
      },
    ],
    relatedArticleIds: ["it-email-not-delivered", "it-system-activity"],
    page: { label: "Open the Email log", path: "system?tab=email" },
  },
  {
    id: "it-system-settings",
    title: "Change system settings",
    summary: "Set the rules every account follows, from sign-in lockout and alerts to the report due day and maintenance notice.",
    roles: ["it"],
    category: "System",
    kind: "guide",
    keywords: [
      "system settings",
      "settings",
      "lockout",
      "automatic sign-out",
      "idle",
      "inactivity",
      "camera",
      "busier than usual",
      "camera alert pop-ups",
      "report due day",
      "due date",
      "retention",
      "date format",
      "time format",
      "time zone",
      "maintenance",
      "maintenance notice",
      "downtime",
    ],
    commonIssue: true,
    sections: [
      {
        heading: "Change settings",
        steps: [
          { text: "Open System and choose the Settings tab.", result: "Every setting is on one page, in sections: Security, Monitoring and alerts, Reports, Activity and data, Date and time, and Maintenance. The list on the left jumps to a section and marks the one in view." },
          { text: "Change what you need. Each setting says what it does and, under Applies to, who it affects.", result: "A gold dot marks each section with unsaved changes, and the bar at the foot of the window says Unsaved changes in and names them." },
          { text: "Select Save settings to save every change at once, or Discard to undo them. A sign-in lockout change asks you to confirm first.", result: "Settings saved. Every account uses the new settings now, and the change is recorded in Activity with who made it." },

        ],
        callouts: [{ tone: "note", text: "Appearance and text size are personal: each person chooses them in their own Settings. System settings apply to everyone." }],
      },
      {
        heading: "What each setting does",
        terms: [
          { term: "Sign-in lockout", definition: "How many wrong passwords lock an account, and for how many minutes. Applies to every account, including enterprises." },
          { term: "Automatic sign-out", definition: "Signs Admin, IT and Staff out of the portal after 15 minutes to 2 hours without activity. A minute before, they are asked Are you still there? and can choose Stay signed in. Off by default. The desktop app stays signed in so cameras keep counting." },
          { term: "Camera not counting", definition: "How many minutes a camera may send no data, during opening hours, before it is flagged on the Admin dashboard and in Enterprises." },
          { term: "Busier than usual", definition: "How far above the usual count for that weekday and hour a place must be before it is marked busier than usual: 25%, 50% or 100%." },
          { term: "Camera alert pop-ups", definition: "Who gets a pop-up when a camera stops counting: Admin only, or Admin and IT. For IT, the pop-up opens that enterprise in Enterprises." },
          { term: "Report due day", definition: "The day of the following month each report is due, in Philippine time: the 5th, 10th, 15th or 20th. The example under it shows last month's due date. After it, a report not yet sent shows as Missing in the desktop app, Staff report review and Admin Enterprise Reports." },
          { term: "Keep activity for", definition: "How long Activity is kept: 90 days, 180 days or 1 year. Reports and visitor counts are never removed." },
          { term: "Date and time formats", definition: "How dates and times read across the portal and on exported reports. The desktop app follows the time format." },
          { term: "Time zone", definition: "Always Philippine Standard Time (UTC+08:00). It cannot be changed." },
        ],
      },
      {
        heading: "Tell everyone about planned maintenance",
        steps: [
          "In the Maintenance section, write the message people will see, up to 240 characters.",
          { text: "Optionally select Starts and Ends, choose the day on the calendar and the time on the hour and minute wheels, then select Apply. Times are Philippine time.", result: "A preview shows the notice as everyone will see it." },
          { text: "Turn on Show the maintenance notice, then select Save settings.", result: "A gold notice appears under the top bar for every account, on the sign-in pages and in the desktop app. It reads Scheduled maintenance before the start and Maintenance under way after it. Each person also sees it once in a small window when they next sign in, or open the desktop app." },
        ],
        callouts: [
          { tone: "tip", text: "The notice hides itself when its end time passes. Turn it off sooner by switching it off and saving. People can hide it for themselves; it comes back if you change it." },
          { tone: "warning", text: "The notice cannot be turned on without a message, and the end must be after the start." },
        ],
      },
      {
        heading: "Remove older activity",
        paragraphs: [
          "In Activity and data, under Keep activity for, select Remove older activity now to permanently delete activity older than the period you keep. TANAW asks you to confirm, and the line above the button says when the last cleanup ran and how many entries it removed.",
        ],
      },
    ],
    relatedArticleIds: ["it-system-activity"],
    page: { label: "Open System", path: "system?tab=settings" },
  },

  // ---------- Notifications ----------
  {
    id: "it-notifications",
    title: "Use the notification bell",
    summary: "Read your newest notifications from the bell, open what each one is about, and mark them read.",
    roles: ["it"],
    category: "Notifications",
    kind: "guide",
    keywords: ["notifications", "bell", "unread", "mark all read", "view all notifications", "badge", "read"],
    recommended: true,
    sections: [
      {
        heading: "Read them",
        steps: [
          { text: "Select the bell in the top bar. A red count on it is how many are unread.", result: "Notifications opens with your newest, unread ones in bold with a dot, or All caught up." },
          { text: "Select a notification.", result: "It is marked read and you go to what it is about, such as the request or the Email log." },
          { text: "Select View all notifications for the full list.", result: "The Notifications page lists up to the last 100." },
        ],
        callouts: [{ tone: "tip", text: "While you have unread notifications, the browser tab's title starts with how many, such as (3) TANAW Portal." }],
      },
      {
        heading: "Mark them read",
        paragraphs: [
          "Select Mark all read to clear every unread mark. TANAW also marks some as read by itself: a request's notifications once it is resolved, and an email problem once the email is delivered.",
          "A newer event on the same request or email brings its notification back as unread, so nothing new is missed.",
        ],
      },
      {
        heading: "The tags",
        terms: [
          { term: "Urgent", definition: "Needs action now, such as an email that TANAW cannot confirm." },
          { term: "Important", definition: "Needs a look soon, such as an email that was not delivered." },
          { term: "Completed", definition: "Something finished." },
        ],
      },
    ],
    relatedArticleIds: ["it-notification-types", "it-requests"],
    page: { label: "Open Notifications", path: "notifications" },
  },
  {
    id: "it-notification-types",
    title: "IT notifications explained: what each means and where it takes you",
    summary: "Every notification IT receives, what triggers it, and the page selecting it opens.",
    roles: ["it"],
    category: "Notifications",
    kind: "explainer",
    keywords: ["notification types", "sent request", "replied", "added a note", "reopened", "needs help signing in", "email needs attention", "offline all day", "requested a change", "email change request"],
    sections: [
      {
        heading: "Requests",
        terms: [
          { term: "A place sent a request", definition: "A new request from an enterprise. Opens the request in Requests." },
          { term: "A place replied", definition: "The enterprise wrote back on a request. Opens the request." },
          { term: "An Admin added a note", definition: "Admin told IT what they need done on a request. Opens the request." },
          { term: "A place reopened a request", definition: "The problem came back. Opens the request, now in progress again." },
          { term: "Someone needs help signing in", definition: "Contact support from the sign-in page, with their email and message. Opens the request." },
        ],
      },
      {
        heading: "Accounts and enterprises",
        terms: [
          { term: "A business email, contact number or name change", definition: "An enterprise asked to change its details. Shown as Account Change; opens Requests, where you approve or decline it." },
          { term: "Email change request approved or declined", definition: "The result of a change to your own sign-in email." },
          { term: "A place was offline all day", definition: "TANAW heard nothing from its desktop app during its opening hours today. Opens Enterprises." },
        ],
      },
      {
        heading: "Email",
        terms: [
          {
            term: "Email to someone needs attention",
            definition: "An email could not be delivered, or TANAW cannot confirm it was. Shown as Email Problem; opens the Email log.",
          },
        ],
        callouts: [{ tone: "note", text: "Notifications are for IT and Staff. Admin sees live alerts in the Alerts button instead. When System settings send camera alert pop-ups to Admin and IT, a camera that stops counting also pops up for you, with View enterprise." }],
      },
    ],
    relatedArticleIds: ["it-notifications", "it-email-log", "it-desktop-offline"],
  },

  // ---------- Troubleshooting ----------
  {
    id: "it-account-troubleshooting",
    title: "Someone cannot sign in",
    summary: "Check the person's account, invitation, lockout and emails, and use the fix TANAW offers for each.",
    roles: ["it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["cannot sign in", "account", "invitation", "activation", "locked", "lockout", "inactive", "deactivated", "email", "password reset", "sign-in help"],
    commonIssue: true,
    sections: [
      {
        heading: "Find the account",
        steps: [
          { text: "Open LGU Personnel for an Admin, Staff or IT account, or Enterprises for an enterprise.", result: "Search by name or email." },
          {
            text: "Read its access.",
            result: "Active means it can sign in. Invitation sent or Invitation expired means they never set a password. Deactivated means access was turned off.",
          },
        ],
      },
      {
        heading: "Fix it",
        terms: [
          { term: "Invitation sent or expired", definition: "Send invitation again, or Send a new link. Only the newest link works." },
          { term: "Deactivated", definition: "Activate, if they should have access." },
          { term: "Active, but the password is forgotten", definition: "They use Forgot password? on the sign-in page. For an enterprise, you can also Send a password reset email." },
          { term: "Locked out", definition: "Account Locked in System, Activity. They wait for the countdown on the Sign in button, then use the right password." },
          { term: "Lost authenticator", definition: "They sign in with a recovery code. Without one, they cannot pass two-step verification." },
        ],
      },
      {
        heading: "Check the emails",
        steps: [{ text: "In System, Email log, choose Problems only and look for their address.", result: "A Sign-in invitation or Password reset code that was Not delivered says why." }],
        callouts: [{ tone: "warning", text: "Never ask for or share a password, and never sign in as someone else. Use the actions TANAW offers." }],
      },
    ],
    relatedArticleIds: ["account-session-help", "it-email-not-delivered", "it-personnel-access"],
  },
  {
    id: "it-email-not-delivered",
    title: "An invitation or code email did not arrive",
    summary: "Find the email in the Email log, read why it was not delivered, and send it again the right way.",
    roles: ["it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["email not received", "did not arrive", "not delivered", "invitation not received", "code not received", "spam", "email problem", "try again", "bounced"],
    commonIssue: true,
    sections: [
      {
        heading: "Check the Email log",
        steps: [
          { text: "In System, choose Email log, then Problems only.", result: "The emails that were not delivered in the last 7 days." },
          { text: "Find the person's address under To.", result: "The line under Not delivered says why, such as The mail service could not deliver it." },
          { text: "If the email shows Delivered, ask them to check their spam folder.", result: "Most missing emails are filtered as spam." },
        ],
      },
      {
        heading: "Send it again",
        bullets: [
          "Select Try again on the email, if it is offered.",
          "Otherwise send a fresh one: Send invitation again in LGU Personnel or Enterprises, Send a password reset email for an enterprise, or ask the person to use Forgot password? again.",
          "If the address was mistyped, correct it first. A person who has not set a password gets a new invitation at the corrected address.",
        ],
        callouts: [{ tone: "note", text: "Each email problem also sends IT a notification, which clears by itself when the email is delivered." }],
      },
    ],
    relatedArticleIds: ["it-email-log", "it-enterprise-invitation", "it-personnel"],
  },
  {
    id: "it-desktop-offline",
    title: "An enterprise's desktop app is offline or delayed",
    summary: "Tell offline from closed, check the Connection tab, and help the enterprise get its desktop app sending again.",
    roles: ["it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["offline", "delayed", "desktop app offline", "no data", "not sending", "last data", "offline all day", "connection"],
    commonIssue: true,
    sections: [
      {
        heading: "Check that it should be open",
        steps: [
          { text: "Open the enterprise and choose Opening hours.", result: "If the place should be closed now, its hours or closed days are wrong. Correct them and select Save hours." },
        ],
        callouts: [{ tone: "note", text: "A place outside its hours shows Closed, never Offline." }],
      },
      {
        heading: "Check the desktop app",
        steps: [
          { text: "Choose Connection and read Last data received and Signed in on computer.", result: "When the app last sent data, and on which computer." },
          { text: "Read Cameras today.", result: "The hour the strip turned to Not counting is when the app or the cameras stopped." },
          { text: "Read Requests from this place.", result: "The enterprise may already have told IT." },
        ],
      },
      {
        heading: "Help them fix it",
        steps: [
          {
            text: "Under Send a notice, tell them what to check, such as that the computer is on and awake, the TANAW desktop app is open, and the internet is working.",
            result: "TANAW confirms Notice sent. It shows in the desktop app once it is back online.",
          },
          { text: "If they need help on site, call the contact person on Details and account.", result: "The place turns back to Online by itself once the app sends data again." },
        ],
        callouts: [{ tone: "tip", text: "If App version says update available, ask them to update the desktop app." }],
      },
    ],
    relatedArticleIds: ["it-connection", "it-enterprise-hours", "it-camera-not-counting"],
  },
  {
    id: "it-camera-not-counting",
    title: "A camera is not counting",
    summary: "Find the camera, see since when it stopped, and help the enterprise get it counting again.",
    roles: ["it"],
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["camera not counting", "camera", "not counting", "stopped", "dropped out", "camera alert", "needs attention", "cable"],
    sections: [
      {
        heading: "Find the camera",
        steps: [
          { text: "On Enterprises, choose Needs Attention.", result: "The places with an offline app or a camera that is not counting. The Cameras column names the camera." },
          { text: "Open the place and read Cameras today.", result: "The camera's state, such as Not counting since 10:40 AM, and the hours it dropped out." },
        ],
        callouts: [{ tone: "note", text: "Stopped since a time means counting was stopped on the desktop app, not that the camera failed." }],
      },
      {
        heading: "Help them fix it",
        steps: [
          { text: "If the enterprise sent a request, reply there. Check the cable and Restart the app are quick replies.", result: "The enterprise sees your reply in the desktop app." },
          { text: "Otherwise, send a notice from Connection, such as Check the Gate A camera cable.", result: "It shows in the desktop app." },
          { text: "Watch the strip.", result: "The camera shows Counting again once it sends counts. Admin's alert ends by itself." },
        ],
        callouts: [{ tone: "tip", text: "Admin may add a note on the place's request asking IT to check remotely or send someone on site. Read Conversation and updates before you act." }],
      },
    ],
    relatedArticleIds: ["it-connection", "it-request-reply", "it-enterprise-notice"],
  },
];
