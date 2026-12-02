import { useState } from "react";
import type { ResolvedTheme } from "@/shared/utils/theme";
import { useDocumentTheme } from "../hooks/useDocumentTheme";
import { LOGIN_PHOTOS, NARROW_STAGE_MEDIA } from "../utils/loginAssets";

type LoginBackgroundProps = {
  className?: string;
};

/**
 * The stage photo. Only the active theme's photo is requested; the other is requested the first
 * time the theme changes, then both stay so later switches crossfade at once. Each photo fades in
 * on its own when it loads. Nothing else on the stage waits for it.
 */
export function LoginBackground({ className = "" }: LoginBackgroundProps) {
  const theme = useDocumentTheme();
  const [requested, setRequested] = useState<ResolvedTheme[]>(() => [theme]);
  const [loaded, setLoaded] = useState<ResolvedTheme[]>([]);
  if (!requested.includes(theme)) setRequested([...requested, theme]);

  const markLoaded = (photo: ResolvedTheme) => setLoaded((current) => (current.includes(photo) ? current : [...current, photo]));

  return (
    <div className={`tanaw-login-photo ${className}`} data-ready={loaded.includes(theme)} aria-hidden="true">
      {requested.map((photo) => {
        const { src, narrowSrc } = LOGIN_PHOTOS[photo];
        return (
          <picture key={photo}>
            {narrowSrc && <source media={NARROW_STAGE_MEDIA} srcSet={narrowSrc} type="image/webp" />}
            <img
              src={src}
              alt=""
              className={`tanaw-login-photo__image tanaw-login-photo__image--${photo === "dark" ? "night" : "day"}`}
              data-auth-background-theme={photo}
              data-loaded={loaded.includes(photo)}
              decoding="async"
              fetchPriority={photo === theme ? "high" : "low"}
              loading="eager"
              onLoad={() => markLoaded(photo)}
            />
          </picture>
        );
      })}
    </div>
  );
}
