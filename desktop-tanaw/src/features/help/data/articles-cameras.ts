import type { HelpArticle } from "../model/help-articles";

/* Camera Setup. The labels follow Camera Setup and its Camera Settings window. */

export const cameraArticles: HelpArticle[] = [
  {
    id: "add-camera",
    title: "Add a camera",
    summary: "Name the camera, choose its brand, and enter its connection details. TANAW checks the video first.",
    category: "Camera Setup",
    kind: "guide",
    keywords: ["add camera", "new camera", "connect camera", "camera brand", "tapo", "tp-link", "tenda", "dahua", "rtsp", "ip address", "username", "password", "setup"],
    recommended: true,
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Before you begin",
        bullets: [
          "The camera is on, and on the same network as this computer.",
          "You know its IP address, such as 192.168.1.9. For a brand TANAW does not list, you need its full RTSP stream address.",
          "You know the camera's own username and password. For a Dahua camera, this is not your DMSS app login.",
          "An enterprise can register up to 6 cameras. At the limit, Add Camera turns off and says so.",
        ],
      },
      {
        heading: "Step 1: Camera Information",
        steps: [
          { text: "Open Camera Setup and select Add Camera.", result: "Camera Information opens." },
          { text: "Enter a Camera Name, such as Main Gate." },
          { text: "Choose the Camera Brand: TP-Link Tapo, Tenda, Dahua, or Custom RTSP for any other camera." },
          { text: "Add a Camera Location if you like, such as Main Gate, Lobby or Park." },
          { text: "Select Add Camera.", result: "Camera Connection opens." },
        ],
      },
      {
        heading: "Step 2: Camera Connection",
        steps: [
          {
            text: "For TP-Link Tapo, Tenda or Dahua, enter the Camera IP Address. For Custom RTSP, enter the RTSP stream address, such as rtsp://192.168.1.20:554/live, without the username and password.",
          },
          { text: "Enter the Camera Username and Camera Password." },
          {
            text: "Select Test & Add Camera.",
            result: "Testing Camera… shows while TANAW connects. When the video works, Camera added and connection verified. appears and the camera is listed under My Cameras as Online.",
          },
        ],
        callouts: [
          { tone: "note", text: "The camera is added only once its connection works. TANAW keeps the camera's username and password in this computer's secure credential store." },
          {
            tone: "tip",
            text: "For a listed brand, TANAW finds the video stream by itself. It starts with the lighter stream and switches to the main one if the picture is too small to count well.",
          },
        ],
      },
      {
        heading: "If the test fails",
        paragraphs: ["A message under the field says what to check, for example The camera refused this username or password. See A camera will not connect for every message and what to do."],
      },
      {
        heading: "Next",
        paragraphs: ["Start the camera, then set where it counts. See Start, stop and watch a camera, and Set the counting lines."],
      },
    ],
    relatedArticleIds: ["how-counting-works", "camera-not-connecting", "start-stop-camera", "counting-area"],
  },
  {
    id: "how-counting-works",
    title: "How a camera counts visitors",
    summary: "Each camera counts people crossing its ENTRY and EXIT lines at a doorway or gate.",
    category: "Camera Setup",
    kind: "explainer",
    keywords: ["how counting works", "entry exit", "tripwire", "doorway", "gate", "placement", "angle", "live occupancy"],
    sections: [
      {
        heading: "Entry and exit lines",
        paragraphs: [
          "Every camera has two lines, ENTRY and EXIT, placed across a gate, door or entrance. A person who crosses EXIT and then ENTRY is one entry; ENTRY and then EXIT is one exit. Crossing only one line counts nothing, and both lines must be crossed within about 18 seconds.",
          "Live Occupancy is today's entries minus today's exits, across all cameras. The entries make up Total Entries.",
        ],
        callouts: [{ tone: "tip", text: "Place the EXIT line on the outside of the doorway and the ENTRY line on the inside." }],
      },
      {
        heading: "Placing the camera",
        bullets: [
          "For male and female estimates, angle the camera toward people rather than straight down.",
          "Keep the whole doorway in view, with room around it, so people are not cut off at the edge of the picture.",
        ],
      },
    ],
    relatedArticleIds: ["counting-area", "add-camera", "live-metrics"],
  },
  {
    id: "counting-area",
    title: "Set the counting lines",
    summary: "Place the ENTRY and EXIT lines on the live video so TANAW counts the right people.",
    category: "Camera Setup",
    kind: "guide",
    keywords: ["counting area", "edit counting area", "entry line", "exit line", "tripwire", "lines", "draw", "use this area", "doorway"],
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Before you begin",
        paragraphs: ["The camera must be running, because you draw on its live video. If it is stopped, the editor offers Start camera preview."],
      },
      {
        heading: "Open the editor",
        steps: [
          { text: "In Camera Setup, select the camera, then Settings." },
          { text: "Open the Counting Area tab and select Edit Counting Area.", result: "Edit Counting Area opens on the live video." },
        ],
      },
      {
        heading: "Entry / Exit lines",
        steps: [
          { text: "Drag the ENTRY line (green) and the EXIT line (red) across the path people walk.", result: "A new camera starts with two upright lines near the middle of the picture." },
          { text: "Drag a point to bend a line. Double-click the video to add a point to the selected line; select a point and press Delete to remove it." },
          { text: "Use the tools under the video: choose Entry or Exit for the line you are editing, then Add point, Delete point, Smooth curve (on or off) or Reset line.", result: "Undo sits beside them; Ctrl+Z does the same." },
          { text: "Select Use this Area.", result: "The editor closes." },
          { text: "Select Save Changes.", result: "Counting configuration saved. appears and TANAW counts with the new lines." },
        ],
        callouts: [{ tone: "tip", text: "Put EXIT on the outside and ENTRY on the inside, and make both lines span the whole path, so everyone who passes crosses both." }],
      },
      {
        heading: "Warnings while you draw",
        terms: [
          { term: "Tripwire path is short", definition: "Make the line longer. Longer lines catch crossings more reliably." },
          { term: "Entry and exit tripwire paths overlap", definition: "Move the lines apart so TANAW can tell which way people walk." },
          { term: "Tripwire placed too close to the frame edge", definition: "Move it in from the edge, where people's heads can be cut off." },
        ],
        callouts: [{ tone: "note", text: "Undo (or Ctrl+Z) reverses your last change. If you close the editor or Camera Settings without saving, TANAW asks Discard unsaved changes? first." }],
      },
    ],
    relatedArticleIds: ["how-counting-works", "counts-look-wrong", "camera-settings"],
  },
  {
    id: "start-stop-camera",
    title: "Start, stop and watch a camera",
    summary: "Start counting, watch the video and live counts, and understand each camera status.",
    category: "Camera Setup",
    kind: "guide",
    keywords: ["start camera", "stop camera", "status", "running", "starting", "online", "offline", "untested", "reconnecting", "degraded", "preview", "fullscreen", "video"],
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Start counting",
        steps: [
          { text: "In Camera Setup, select the camera under My Cameras." },
          { text: "Select Start Camera.", result: "The status shows Starting, then Running, and Camera counting started. appears. The video shows in Camera Preview." },
        ],
        callouts: [
          { tone: "note", text: "If a camera has not started after 90 seconds, TANAW stops waiting and shows Camera did not start in time. Check its connection and try again." },
          { tone: "note", text: "Up to 6 cameras can count at the same time." },
        ],
      },
      {
        heading: "Stop counting",
        paragraphs: ["Select Stop Camera. Camera counting stopped. appears, and TANAW does not start the camera again by itself until you select Start Camera."],
      },
      {
        heading: "Watch the video",
        bullets: [
          "Select Fullscreen to fill the screen with the video. Press Escape to leave.",
          "While the camera runs, Refresh Preview reloads the video preview.",
          "Show Detected People and Show Counting Area, under Display in the camera's Settings, choose what is drawn on the video.",
        ],
      },
      {
        heading: "Camera statuses",
        terms: [
          { term: "Online", definition: "Added and verified, or it passed a connection test. Not counting yet." },
          { term: "Untested", definition: "Its connection settings changed while it was stopped. Start or test it." },
          { term: "Starting, Connecting", definition: "TANAW is loading the counting model and waiting for video." },
          { term: "Running", definition: "Counting." },
          { term: "Reconnecting, Degraded", definition: "The video was interrupted or is unreliable. TANAW is restoring it by itself." },
          { term: "Stopped", definition: "Not counting, after Stop Camera or a restart of the counting service." },
          { term: "Offline", definition: "A connection test failed." },
          { term: "Failed, Error", definition: "The camera could not start, or stopped working. See A camera stopped counting." },
        ],
      },
    ],
    relatedArticleIds: ["live-metrics", "camera-not-counting", "counting-on-this-computer"],
  },
  {
    id: "live-metrics",
    title: "Live Metrics and Performance",
    summary: "What each camera's figures mean, and what the Performance line says about this computer.",
    category: "Camera Setup",
    kind: "explainer",
    keywords: ["live metrics", "entry", "exit", "visitors", "live occupancy", "performance", "fps", "ai fps", "unique visitors", "provisional"],
    sections: [
      {
        heading: "Camera figures",
        terms: [
          { term: "Entry", definition: "Visitors counted after crossing this camera's entry line." },
          { term: "Exit", definition: "Visitors counted after crossing this camera's exit line." },
          { term: "Live Occupancy", definition: "People inside, counted across all cameras." },
          { term: "Visitors", definition: "Distinct people this camera saw. People TANAW is not yet sure about are left out until a stronger match." },
        ],
      },
      {
        heading: "Performance",
        paragraphs: [
          "The line under Live Metrics, such as Performance: Balanced (12.5 AI FPS), names the performance profile this computer uses and how many video frames each second the counting model reads. Select Change to pick another profile right there; Developer Settings has the same choice.",
        ],
        callouts: [{ tone: "tip", text: "If the computer struggles, choose a lighter profile. If it has a graphics card, a heavier profile can count more accurately." }],
      },
      {
        heading: "When a value is missing",
        paragraphs: ["A dash with Unavailable means TANAW has no reading yet, usually because the camera is not running."],
      },
    ],
    relatedArticleIds: ["developer-settings", "dashboard-overview", "counts-look-wrong"],
  },
  {
    id: "camera-settings",
    title: "Change a camera's settings",
    summary: "Rename a camera, update its connection, move its counting lines and choose what its preview shows, from Camera Settings.",
    category: "Camera Setup",
    kind: "guide",
    keywords: ["camera settings", "edit camera", "rename camera", "change ip", "change password", "test connection", "display", "enable visitor counting", "save changes"],
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Open Camera Settings",
        steps: [
          { text: "In Camera Setup, select the camera." },
          { text: "Select Settings beside its name.", result: "Camera Settings opens with five tabs: Information, Connection, Counting Area, Display and Maintenance." },
        ],
      },
      {
        heading: "What each tab holds",
        terms: [
          { term: "Information", definition: "Camera Name, Camera Brand and Camera Location." },
          { term: "Connection", definition: "The IP or RTSP address, Camera Username and Camera Password. Leave the password blank to keep the saved one." },
          { term: "Counting Area", definition: "Edit Counting Area, where you move the Entry and Exit lines." },
          { term: "Display", definition: "Show Detected People and Show Counting Area on the preview. They apply to this camera on this computer only, and do not change how it counts." },
          { term: "Maintenance", definition: "Reconnect, diagnostics, restoring defaults and removing the camera." },
        ],
      },
      {
        heading: "Test a new connection before saving",
        steps: [
          { text: "On Connection, change the details." },
          { text: "Select Test Camera Connection.", result: "Camera connection verified with these settings. Changes have not been saved. Testing does not interrupt counting." },
        ],
      },
      {
        heading: "Save",
        steps: [{ text: "Select Save Changes.", result: "Camera configuration saved. appears. The settings apply to this camera only." }],
        callouts: [
          { tone: "note", text: "Changing the connection of a running camera restarts it, so counting pauses for a moment. New counting lines apply without a restart." },
          { tone: "tip", text: "Cancel or Escape closes Camera Settings. If you changed something, TANAW asks Discard unsaved changes? first." },
        ],
      },
    ],
    relatedArticleIds: ["counting-area", "camera-maintenance", "camera-not-connecting"],
  },
  {
    id: "camera-maintenance",
    title: "Reconnect, reset or remove a camera",
    summary: "Use Maintenance in Camera Settings to reconnect a camera, run diagnostics, restore its counting defaults or remove it.",
    category: "Camera Setup",
    kind: "guide",
    keywords: ["maintenance", "reconnect", "diagnostics", "run diagnostics", "reset camera", "restore defaults", "remove camera", "delete camera", "service diagnostics"],
    page: { label: "Open Camera Setup", destination: "cameras" },
    sections: [
      {
        heading: "Reconnect a camera",
        steps: [{ text: "Open the camera's Settings and choose Maintenance." }, { text: "Select Reconnect Camera.", result: "Reconnect requested. The camera status will update when video returns." }],
      },
      {
        heading: "Run diagnostics",
        steps: [
          {
            text: "Select Run Diagnostics.",
            result: "Lines for Camera, Local service, Video connection, AI model, Raw frame age and Camera issue show what the counting service sees.",
          },
        ],
        callouts: [{ tone: "tip", text: "Include what these lines say when you ask IT for help. It helps IT find the problem faster." }],
      },
      {
        heading: "Restore camera defaults",
        steps: [
          {
            text: "Under Reset this camera, select Restore Camera Defaults, then Restore Defaults.",
            result: "The counting area and processing settings are set back to their defaults. The connection stays.",
          },
          { text: "Select Save Changes to apply it.", result: "Until you save, nothing changes on the running camera." },
        ],
      },
      {
        heading: "Remove a camera",
        steps: [
          { text: "Select Remove Camera in Maintenance, or the bin button on the camera's row in My Cameras.", result: "Remove Camera asks you to confirm." },
          { text: "Select Remove Camera.", result: "Camera removed. appears. The camera stops counting and its settings are removed. Other cameras are not affected." },
        ],
        callouts: [{ tone: "warning", text: "Removing a camera cannot be undone. To use it again, add it again and set its counting area again." }],
      },
      {
        heading: "Service diagnostics and controls",
        paragraphs: [
          "Expand Service diagnostics and controls to see the state of the local counting service, the camera, the video stream and the counting model, with the app's version numbers. Service restarts the counting service after a failure.",
        ],
      },
    ],
    relatedArticleIds: ["camera-settings", "camera-not-counting", "camera-service"],
  },
];
