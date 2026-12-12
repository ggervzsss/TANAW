import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "./styles/workspace.css";
import "./features/camera/camera-setup.css";
import "./features/reports/reports.css";
import "./styles/theme-tokens.css";
import "./styles/theme-utilities.css";
import "./styles/theme.css";
// The page skeletons shown while a page's code loads use these pages' own classes, so their
// stylesheets load up front; they stay last, after the theme, as they were when loaded on demand.
import "./features/dashboard/dashboard.css";
import "./features/help/help-center.css";
import "./ui-kit/patterns/GeneralSettings.css";
import { preloadLoginBackgroundImages } from "./features/login/utils/login-background-assets.ts";
import { applyThemePreference, getInitialThemePreference } from "./features/security/utils/theme.ts";
import { syncSkeletonSweep } from "./ui-kit/lib/skeleton.ts";
import { startAdaptiveAmbientMotion } from "./ui-kit/lib/ambient-motion.ts";
import { trackPressOrigins } from "./ui-kit/lib/press-origin.ts";
import { syncAppWindowHiddenMark } from "./hooks/useAppWindowShown.ts";

applyThemePreference(getInitialThemePreference());
void preloadLoginBackgroundImages();
// Every loading skeleton shimmers with the same passing band of light, whenever it appears.
syncSkeletonSweep();
// Looping animations stop drawing while the window sits in the tray or is minimized.
syncAppWindowHiddenMark();
// Ambient loops (live pulses, the sign-in stage, the camera panel's light) draw 30 times a second,
// and rest where the window is drawn without a GPU.
startAdaptiveAmbientMotion();
// Dialogs grow out of the spot that opened them, so the window remembers its last press.
trackPressOrigins();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
