"""Describe a signed-in device from its User-Agent header.

A small hand-written reader covering the browsers and systems TANAW is used on. It only names
the browser family, the operating system and the kind of device; it never tries to fingerprint.
Brave and other Chromium browsers that send Chrome's user agent read as Chrome.
"""

import re
from dataclasses import dataclass
from typing import Literal

ClientKind = Literal["browser", "desktop_app", "unknown"]
DeviceType = Literal["desktop", "mobile", "tablet", "unknown"]

USER_AGENT_MAX_LENGTH = 512

# The enterprise desktop is the only Electron client of TANAW.
_DESKTOP_APP = re.compile(r"\bElectron/|\bTANAW[- ]?Desktop\b", re.IGNORECASE)

# Browsers whose user agent also names another engine are checked first: Edge and Opera say
# Chrome, Chrome says Safari.
_BROWSERS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bEdg(?:e|A|iOS)?/"), "Edge"),
    (re.compile(r"\b(?:OPR|OPiOS|OPT)/|\bOpera\b"), "Opera"),
    (re.compile(r"\bSamsungBrowser/"), "Samsung Internet"),
    (re.compile(r"\bVivaldi/"), "Vivaldi"),
    (re.compile(r"\b(?:Firefox|FxiOS)/"), "Firefox"),
    (re.compile(r"\b(?:Chrome|CriOS|Chromium)/"), "Chrome"),
    (re.compile(r"\bVersion/[\d.]+.*\bSafari/|\b(?:iPhone|iPad)\b.*\bAppleWebKit/"), "Safari"),
)

# iPhone and Android user agents also mention desktop systems, so they are checked first.
_SYSTEMS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\biPhone\b|\biPod\b"), "iOS"),
    (re.compile(r"\biPad\b"), "iPadOS"),
    (re.compile(r"\bAndroid\b"), "Android"),
    (re.compile(r"\bCrOS\b"), "ChromeOS"),
    (re.compile(r"\bWindows\b"), "Windows"),
    (re.compile(r"\bMac OS X\b|\bMacintosh\b"), "macOS"),
    (re.compile(r"\bLinux\b|\bX11\b"), "Linux"),
)

_ANDROID_PHONE = re.compile(r"\bMobile\b")


@dataclass(frozen=True)
class DeviceDescription:
    client_kind: ClientKind
    device_type: DeviceType
    os_name: str | None
    browser_name: str | None


def _first_match(user_agent: str, patterns: tuple[tuple[re.Pattern[str], str], ...]) -> str | None:
    return next((name for pattern, name in patterns if pattern.search(user_agent)), None)


def _device_type(os_name: str | None, user_agent: str) -> DeviceType:
    if os_name == "iOS":
        return "mobile"
    if os_name == "iPadOS":
        return "tablet"
    if os_name == "Android":
        return "mobile" if _ANDROID_PHONE.search(user_agent) else "tablet"
    if os_name in {"Windows", "macOS", "Linux", "ChromeOS"}:
        return "desktop"
    return "unknown"


def clean_user_agent(user_agent: str | None) -> str | None:
    """The header as stored: printable, trimmed and capped, or None when empty."""
    if not user_agent:
        return None
    printable = "".join(character for character in user_agent if character.isprintable()).strip()
    return printable[:USER_AGENT_MAX_LENGTH] or None


def describe_user_agent(user_agent: str | None) -> DeviceDescription:
    value = clean_user_agent(user_agent) or ""
    os_name = _first_match(value, _SYSTEMS)
    if _DESKTOP_APP.search(value):
        return DeviceDescription(
            client_kind="desktop_app",
            device_type="desktop",
            os_name=os_name,
            browser_name=None,
        )
    browser_name = _first_match(value, _BROWSERS)
    return DeviceDescription(
        client_kind="browser" if browser_name is not None else "unknown",
        device_type=_device_type(os_name, value),
        os_name=os_name,
        browser_name=browser_name,
    )


def _platform_label(os_name: str) -> str:
    return {"iOS": "iPhone", "iPadOS": "iPad"}.get(os_name, os_name)


def device_label(client_kind: str, os_name: str | None, browser_name: str | None) -> str:
    """ "Chrome on Windows", "TANAW desktop app on Windows" or "Unknown device"."""
    if client_kind == "desktop_app":
        return f"TANAW desktop app on {os_name}" if os_name else "TANAW desktop app"
    platform = _platform_label(os_name) if os_name else None
    if browser_name and platform:
        return f"{browser_name} on {platform}"
    if browser_name:
        return browser_name
    return f"Browser on {platform}" if platform else "Unknown device"
