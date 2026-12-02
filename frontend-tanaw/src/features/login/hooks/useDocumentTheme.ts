import { useSyncExternalStore } from "react";
import type { ResolvedTheme } from "@/shared/utils/theme";

function readTheme(): ResolvedTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** The theme on screen, from the `dark` class on <html>, which every theme change sets. */
export function useDocumentTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, readTheme, () => "light");
}
