import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The kit stylesheets the components below import, loaded first and in this order, so the cascade
// stays the same however the bundler splits the components into chunks.
import "./shared/ui-kit/components/Skeleton.css";
import "./shared/ui-kit/patterns/TopbarNavigation.css";
import "./shared/ui-kit/patterns/UnsavedChangesBar.css";
import "./index.css";
import App from "./app/App.tsx";
import { configureWebApiClientAuthentication } from "./app/api/configureApiClient.ts";
import { startAdaptiveAmbientMotion } from "./shared/ui-kit/lib/ambient-motion.ts";
import { trackPressOrigins } from "./shared/ui-kit/lib/press-origin.ts";
import { syncSkeletonSweep } from "./shared/ui-kit/lib/skeleton.ts";
import { trackVisualViewport } from "./shared/ui-kit/lib/viewport.ts";
import { applyThemePreference, getStoredThemePreference } from "./shared/utils/theme.ts";

applyThemePreference(getStoredThemePreference());
configureWebApiClientAuthentication();
// Every skeleton block lights up with the same passing band, including ones that appear later.
syncSkeletonSweep();
// The sign-in stage's ambient loops draw 30 times a second, and rest where the page is drawn without a GPU.
startAdaptiveAmbientMotion();
// Dialogs grow out of the spot that opened them, so the page remembers its last press.
trackPressOrigins();
// Phones: sheets and docked bars keep clear of the on-screen keyboard, and the tab bar steps aside for it.
trackVisualViewport();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
