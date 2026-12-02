import type { ResolvedTheme } from "@/shared/utils/theme";

/**
 * The San Pedro gateway photo behind the sign-in and account screens, compressed to WebP from the
 * originals in public/images. Narrow screens (no welcome copy on the photo) get a lighter day photo.
 */
export const LOGIN_PHOTOS: Record<ResolvedTheme, { src: string; narrowSrc?: string }> = {
  light: { src: "/images/optimized/dsc00386.webp", narrowSrc: "/images/optimized/dsc00386-1086.webp" },
  dark: { src: "/images/optimized/dsc00386-night.webp" },
};

/** Below the lg breakpoint the stage hides the welcome copy, so the lighter photo is enough. */
export const NARROW_STAGE_MEDIA = "(max-width: 63.99rem)";
