import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./app/App.tsx";
import { configureWebApiClientAuthentication } from "./app/api/configureApiClient.ts";
import { preloadLoginBackgroundImages } from "./features/login/utils/loginAssets.ts";
import { syncSkeletonSweep } from "./shared/ui-kit/lib/skeleton.ts";
import { applyThemePreference, getStoredThemePreference } from "./shared/utils/theme.ts";

applyThemePreference(getStoredThemePreference());
configureWebApiClientAuthentication();
void preloadLoginBackgroundImages();
// Every skeleton block lights up with the same passing band, including ones that appear later.
syncSkeletonSweep();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
