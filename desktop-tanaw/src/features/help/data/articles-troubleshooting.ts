import type { HelpArticle } from "../model/help-articles";

/* Troubleshooting: each article names the message on screen, what it means and what to do. */

export const troubleshootingArticles: HelpArticle[] = [
  {
    id: "camera-not-connecting",
    title: "A camera will not connect",
    summary: "What each connection message means when you add or test a camera, and what to check.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["camera not connecting", "connection failed", "cannot reach", "refused", "wrong password", "ip address", "rtsp", "stream", "test failed", "offline camera"],
    commonIssue: true,
    supportView: "tickets",
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Messages and what to do",
        terms: [
          {
            term: "The camera refused this username or password.",
            definition: "The camera's own username or password is wrong. For a Dahua camera, use the camera's login, not the DMSS app's. Check Caps Lock.",
          },
          {
            term: "The camera could not be reached at this IP address.",
            definition: "Nothing answered at that address. Check that the camera is on, on the same network as this computer, and that its IP address has not changed.",
          },
          { term: "The camera could not be reached at this stream address.", definition: "For Custom RTSP: check the address, its port and the network." },
          {
            term: "The camera answered, but no video stream was found at this address.",
            definition: "The address is right, but the stream is not. Check the Camera Brand, or the stream address for Custom RTSP.",
          },
          { term: "A camera with this IP address is already configured for this Enterprise.", definition: "Each camera needs its own address. Change the existing camera instead of adding it again." },
          { term: "Enter credentials in the Username and Password fields, not in the stream address.", definition: "Take the user name and password out of the RTSP address." },
        ],
      },
      {
        heading: "What to check",
        steps: [
          { text: "Check that the camera has power and that its network light is on." },
          { text: "Open the camera's own app or web page and confirm its current IP address. A router can give a camera a new address after a power cut." },
          { text: "Make sure this computer is on the same network as the camera, not a guest Wi-Fi." },
          { text: "Try the username and password in the camera's own app." },
          {
            text: "In Camera Setup, open the camera's Settings, choose Connection, correct the details and select Test Camera Connection.",
            result: "Camera connection verified with these settings. Changes have not been saved. Then select Save Changes.",
          },
        ],
        callouts: [{ tone: "tip", text: "Ask whoever looks after your router to reserve a fixed IP address for each camera, so the address does not change." }],
      },
      {
        heading: "Still not connecting",
        paragraphs: ["Open Maintenance and select Run Diagnostics, then send IT a request with the camera's name and the messages you see."],
      },
    ],
    relatedArticleIds: ["add-camera", "camera-not-counting", "camera-maintenance"],
  },
  {
    id: "camera-not-counting",
    title: "A camera stopped counting",
    summary: "A camera shows Not counting, Error, Failed or Reconnecting. Find out why and get it counting again.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["camera not counting", "stopped counting", "camera offline", "offline", "error", "failed", "reconnecting", "not counting", "did not start", "processing limit"],
    commonIssue: true,
    supportView: "tickets",
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Signs",
        bullets: [
          "Monitored Locations on the Dashboard shows Not counting for the camera, with the time it stopped.",
          "The Cameras figure shows fewer counting than you have.",
          "In Camera Setup, the camera's status is Error, Failed, Reconnecting or Stopped.",
        ],
      },
      {
        heading: "Steps to resolve",
        steps: [
          { text: "Check that the camera has power and network." },
          { text: "If the status is Reconnecting or Degraded, wait a minute.", result: "TANAW restores the video by itself, and Restoring connection shows on the preview." },
          { text: "If it is Stopped, select Start Camera.", result: "It goes to Starting, then Running." },
          { text: "Open the camera's Settings, choose Maintenance and select Reconnect Camera.", result: "Reconnect requested. The camera status will update when video returns." },
          { text: "If it still fails, select Test Camera Connection under Connection, and look up its message in A camera will not connect." },
        ],
      },
      {
        heading: "Other causes",
        terms: [
          { term: "Camera did not start in time", definition: "The camera sent no video within 90 seconds. Check its connection and start it again." },
          { term: "The configured processing limit of 6 active cameras has been reached.", definition: "Up to 6 cameras can count at once. Stop one first." },
          { term: "Camera service unavailable", definition: "The counting service on this computer stopped. See The local camera service will not start." },
          { term: "The computer was off", definition: "Counting stops while the computer is shut down. Open TANAW again; cameras that were counting start by themselves." },
        ],
      },
      {
        heading: "Tell IT",
        paragraphs: ["Select Report this to the IT beside the camera in Monitored Locations. Requests opens with the camera and the time it stopped already filled in."],
      },
    ],
    relatedArticleIds: ["camera-not-connecting", "camera-service", "start-stop-camera"],
  },
  {
    id: "counts-look-wrong",
    title: "Counts look too high or too low",
    summary: "Check whether the cameras counted the whole time, where their lines or areas are, and how they look at people.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["wrong count", "inaccurate", "accuracy", "too high", "too low", "missing visitors", "double counted", "counts wrong", "entries", "exits swapped"],
    commonIssue: true,
    supportView: "tickets",
    sections: [
      {
        heading: "Check coverage first",
        steps: [
          { text: "On the Dashboard, check Monitored Locations for cameras that were not counting during the period." },
          { text: "Ask TANAW Insights, for example Are the counts accurate today?", result: "It says when cameras observed only part of the period, or when some were offline." },
        ],
      },
      {
        heading: "Entry / Exit cameras",
        bullets: [
          "The EXIT line belongs on the outside of the doorway and the ENTRY line on the inside. If they are swapped, entries are counted as exits.",
          "Both lines should span the whole path, so nobody walks around them.",
          "Keep the lines away from the edge of the picture and apart from each other. The editor warns when they are too short, too close to the edge or overlapping.",
          "Someone who turns back after crossing only one line is not counted.",
        ],
      },
      {
        heading: "Open Space cameras",
        bullets: ["The area should cover only the space you want to count, not a path beside it.", "People hidden behind objects or other people may be missed."],
      },
      {
        heading: "The camera and the computer",
        bullets: [
          "Angle the camera toward people rather than straight down, especially for male and female estimates.",
          "If the Performance line under Live Metrics shows few AI FPS, the computer is struggling. Choose a lighter performance profile, or a heavier one if the computer has a graphics card.",
          "AI fallback mode is active. Visitor counts may be less accurate. in Service diagnostics means TANAW is using a lighter model.",
        ],
      },
      {
        heading: "Entries and visitors are different",
        paragraphs: [
          "Total Entries counts every entry, so a person who comes in twice counts twice. Visitors are distinct people, each counted once a day. Male and female figures are estimates from appearance.",
        ],
        callouts: [{ tone: "note", text: "Counts that are already recorded cannot be edited. If a month's counts look wrong, tell IT before you submit its report." }],
      },
    ],
    relatedArticleIds: ["counting-area", "camera-modes", "live-metrics"],
  },
  {
    id: "report-wont-submit",
    title: "A report will not submit",
    summary: "What each message under Submit Report, or in the send window, means, and how to clear it.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["cannot submit", "submit disabled", "report not sending", "submission opens", "already submitted", "origins", "not responding", "send failed", "try again"],
    commonIssue: true,
    supportView: "tickets",
    page: { label: "Open Reports", destination: "reports" },
    sections: [
      {
        heading: "Messages under Submit Report",
        terms: [
          { term: "Submission opens on … after the … reporting period closes.", definition: "The month is not over yet. Submit it from the 1st of the following month." },
          { term: "A report for … has already been submitted.", definition: "Each month takes one report, and a submitted report cannot be replaced." },
          { term: "Lower the visitor origins for … days", definition: "Origins on those days add up to more than TANAW counted. Select Show to go to the first one and lower them." },
          {
            term: "No observations have been collected for this reporting period.",
            definition: "The cameras counted nothing that month. Check in Camera Setup that they were counting; if they were, send IT a request.",
          },
          { term: "Loading this month's counts…", definition: "Wait a moment for the counts to load." },
        ],
      },
      {
        heading: "Messages in the send window",
        terms: [
          {
            term: "TANAW's counting service on this computer is not responding.",
            definition: "Wait a moment, then select Try again. If it keeps happening, see The local camera service will not start.",
          },
          { term: "This month's counts changed while the report was open.", definition: "Check the figures, then send it again." },
          {
            term: "TANAW on this computer is still connecting to your establishment's account.",
            definition: "Check the internet connection and try again. If it keeps happening, sign out and sign in again.",
          },
        ],
      },
      {
        heading: "Saved, not sent",
        paragraphs: ["Report saved on this computer. TANAW will send it when the connection is back. means the report is done. TANAW uploads it by itself, so keep TANAW running."],
      },
    ],
    relatedArticleIds: ["create-report", "report-not-accepted", "visitor-details"],
  },
  {
    id: "offline-sync",
    title: "TANAW is offline or not syncing",
    summary: "Counting carries on without the internet. What TANAW keeps on this computer, what it sends later, and when to act.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["offline", "no connection", "internet", "sync", "syncing", "waiting to send", "live updates paused", "backup", "connection lost", "network"],
    commonIssue: true,
    supportView: "tickets",
    sections: [
      {
        heading: "What you see",
        terms: [
          { term: "No connection to TANAW", definition: "This computer cannot reach TANAW. Visitor counts are saved on this computer and are sent when the connection is back." },
          { term: "Live updates paused", definition: "Notifications and live changes pause while the computer is offline. TANAW reconnects by itself." },
          { term: "Waiting to send", definition: "A report is saved on this computer and uploads by itself." },
        ],
      },
      {
        heading: "What keeps working offline",
        bullets: [
          "Cameras keep counting, and the Dashboard and Camera Setup keep working.",
          "TANAW Insights answers from the counts on this computer.",
          "Reports can be prepared and submitted. They upload when the connection returns.",
        ],
      },
      {
        heading: "What waits for the connection",
        bullets: [
          "Sending reports, requests and replies to IT.",
          "New notifications.",
          "Profile changes and account change requests.",
          "The server backup of your counts, report drafts and camera settings, which TANAW saves about every hour.",
        ],
      },
      {
        heading: "Steps to resolve",
        steps: [
          { text: "Check this computer's internet connection, for example by opening a website." },
          { text: "Leave TANAW running. It keeps trying by itself, and there is nothing to send again." },
          { text: "Wait for the notice to clear.", result: "When the connection is back, the notice goes away by itself and waiting reports are sent." },
          { text: "If the notice stays while other websites work, send IT a request with the time it started." },
        ],
        callouts: [{ tone: "note", text: "After TANAW has been offline for 10 minutes or more, it tells IT how long once it reconnects, and whether it was running or closed." }],
      },
    ],
    relatedArticleIds: ["report-not-accepted", "counting-on-this-computer", "camera-service"],
  },
  {
    id: "camera-service",
    title: "The local camera service will not start",
    summary: "Dashboard, Camera Setup and Reports wait for TANAW's counting service on this computer. What each message means and how to recover.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["camera service", "ml service", "starting the local camera service", "service unavailable", "local data", "reset local data", "restart service", "not ready"],
    commonIssue: true,
    supportView: "tickets",
    sections: [
      {
        heading: "Messages",
        terms: [
          { term: "Starting the local camera service", definition: "TANAW is starting it. This can take a minute after TANAW opens." },
          { term: "The local camera service is taking longer than expected.", definition: "TANAW keeps checking by itself. Wait a little longer." },
          { term: "Camera service unavailable", definition: "The service could not start. The line under it says why. Select Try again." },
          { term: "Local data needs a reset", definition: "This version of TANAW cannot open the data an earlier version saved on this computer." },
        ],
      },
      {
        heading: "Steps to resolve",
        steps: [
          { text: "Select Try again on the message." },
          { text: "In Camera Setup, select Retry camera service if it shows." },
          { text: "Right-click the TANAW icon in the system tray and choose Restart ML Service." },
          { text: "If it still fails, choose Quit TANAW in the tray, then open TANAW again." },
          { text: "If it still does not start, send IT a request with the message you see." },
        ],
      },
      {
        heading: "Reset local data",
        paragraphs: [
          "Only when Local data needs a reset shows: select Reset local data, then confirm. TANAW moves the unreadable data aside and starts fresh. If a server backup exists, your unsubmitted counts, report drafts and camera settings come back from it, and reports you already submitted are safe on the server.",
        ],
        callouts: [
          { tone: "warning", text: "Anything newer than the last server backup, usually under an hour of counts, does not come back. Camera usernames and passwords on this computer are kept." },
          { tone: "note", text: "After a restore, enter the stream address of each Custom RTSP camera again; only its host and port are backed up." },
        ],
      },
    ],
    relatedArticleIds: ["counting-on-this-computer", "camera-not-counting", "offline-sync"],
  },
  {
    id: "cant-sign-in",
    title: "You cannot sign in",
    summary: "What to do when TANAW rejects your password, locks the account for a while, cannot reach the server, or your account is not active.",
    category: "Troubleshooting",
    kind: "troubleshooting",
    keywords: ["cannot sign in", "can't log in", "login failed", "locked", "lockout", "wrong password", "contact support", "server unreachable", "inactive account"],
    commonIssue: true,
    sections: [
      {
        heading: "Login failed. Please check your credentials.",
        steps: [
          { text: "Check the username, or the email registered with TANAW." },
          { text: "Check Caps Lock, then type the password again. The eye button shows what you typed." },
          { text: "If you still cannot sign in, reset your password with Forgot password? instead of trying again and again." },
        ],
        callouts: [{ tone: "warning", text: "Each wrong password counts toward the lockout. After a few in a row, the account is locked for a while." }],
      },
      {
        heading: "Account temporarily locked",
        paragraphs: [
          "The Sign in button counts down, for example Try again in 4:59. Wait until it ends, then sign in with the right password. IT sets how many tries are allowed and how long the lock lasts.",
        ],
      },
      {
        heading: "Unable to reach the TANAW server",
        paragraphs: ["Check this computer's internet connection. If you ticked Remember me before, TANAW can still open with your saved session while the server cannot be reached."],
      },
      {
        heading: "Your account may not be active",
        paragraphs: ["A new account must be activated from the Activate your TANAW account email first. If the link expired, or the account was made inactive, ask IT."],
      },
      {
        heading: "Ask IT from the sign-in screen",
        steps: [
          { text: "Select Contact support on the sign-in screen.", result: "Contact support opens." },
          { text: "Enter your name, your email and a description of the sign-in issue, then select Send request.", result: "Request sent. IT will reply to your email." },
        ],
        callouts: [{ tone: "tip", text: "Never send your password in a request. IT never needs it." }],
      },
    ],
    relatedArticleIds: ["sign-in", "forgot-password"],
  },
];
