/**
 * Chromium switches that give every Electron spec the same display, whatever the computer's
 * own scaling. On Linux, Electron takes the desktop's text scaling (for example 120%) as the
 * window's device scale factor, and Chromium then snaps borders to whole device pixels: a 1px
 * border reads back as 0.83px at 120%. Layout specs measure exact sizes, so they run at 100%.
 */
export const FIXED_DISPLAY_SWITCHES = ["--force-device-scale-factor=1"] as const;
