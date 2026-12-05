from fastapi import Request, Response, WebSocket
from starlette.datastructures import MutableHeaders
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

LOCAL_HOSTNAMES = {"localhost", "127.0.0.1", "0.0.0.0", "::1", "testserver"}
NO_STORE_PATH_PREFIXES = ("/auth", "/accounts", "/activity-logs", "/dev", "/operational")
HSTS_VALUE = "max-age=31536000; includeSubDomains; preload"
NO_STORE_VALUE = "no-cache, no-store, must-revalidate, private"


# Responses under these paths carry session tokens or secrets (sign-in, two-step setup), so they
# are never compressed: compressing a secret beside text an attacker can influence leaks it
# through the compressed size (BREACH). They are small anyway.
UNCOMPRESSED_PATH_PREFIXES = ("/auth",)
COMPRESSION_MINIMUM_BYTES = 1024
# Level 6 compresses JSON nearly as well as 9 at a fraction of the CPU time.
COMPRESSION_LEVEL = 6


def apply_security_headers(request: Request, response: Response) -> None:
    apply_security_header_values(request, response.headers)


def apply_security_header_values(request: Request, headers: MutableHeaders) -> None:
    remove_disclosure_header_values(headers)
    headers.setdefault("X-Content-Type-Options", "nosniff")
    headers.setdefault("X-Frame-Options", "DENY")
    headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")

    if should_prevent_cache(request) and not is_versioned_private_asset(headers):
        headers["Cache-Control"] = NO_STORE_VALUE
        headers["Pragma"] = "no-cache"
        headers["Expires"] = "0"

    if is_https_non_local_request(request):
        headers.setdefault("Strict-Transport-Security", HSTS_VALUE)


class SecurityHeadersMiddleware:
    """Add the security headers to every HTTP response.

    A plain ASGI middleware: it edits the response's start message as it passes, without the
    extra task and body streaming a ``BaseHTTPMiddleware`` adds to each request.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                apply_security_header_values(request, MutableHeaders(scope=message))
            await send(message)

        await self.app(scope, receive, send_with_headers)


class ResponseCompressionMiddleware:
    """Gzip responses of at least 1 KB for clients that accept it, except token-bearing paths."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.gzip = GZipMiddleware(
            app, minimum_size=COMPRESSION_MINIMUM_BYTES, compresslevel=COMPRESSION_LEVEL
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not is_uncompressed_path(scope.get("path", "")):
            await self.gzip(scope, receive, send)
            return
        await self.app(scope, receive, send)


def is_uncompressed_path(path: str) -> bool:
    return any(
        path == prefix or path.startswith(f"{prefix}/") for prefix in UNCOMPRESSED_PATH_PREFIXES
    )


def websocket_security_headers(websocket: WebSocket) -> list[tuple[bytes, bytes]]:
    headers: list[tuple[bytes, bytes]] = [
        (b"x-content-type-options", b"nosniff"),
        (b"x-frame-options", b"DENY"),
        (b"referrer-policy", b"strict-origin-when-cross-origin"),
        (b"cache-control", NO_STORE_VALUE.encode()),
        (b"pragma", b"no-cache"),
        (b"expires", b"0"),
    ]
    if is_secure_non_local_websocket(websocket):
        headers.append((b"strict-transport-security", HSTS_VALUE.encode()))
    return headers


def is_versioned_private_asset(headers: MutableHeaders) -> bool:
    """A response that named its own exact content version and allowed only the browser's private
    cache to keep it (an enterprise logo at its versioned address). Only such a response keeps
    its Cache-Control; every other authenticated response is no-store."""
    cache_control = headers.get("cache-control", "").lower()
    return "private" in cache_control and "immutable" in cache_control and "etag" in headers


def remove_disclosure_headers(response: Response) -> None:
    remove_disclosure_header_values(response.headers)


def remove_disclosure_header_values(headers: MutableHeaders) -> None:
    for header in ("X-Powered-By", "X-AspNet-Version", "X-AspNetMvc-Version", "Server"):
        if header in headers:
            del headers[header]


def should_prevent_cache(request: Request) -> bool:
    if request.headers.get("authorization"):
        return True

    path = request.url.path
    return any(path.startswith(prefix) for prefix in NO_STORE_PATH_PREFIXES)


def is_https_non_local_request(request: Request) -> bool:
    forwarded_proto = request.headers.get("x-forwarded-proto")
    scheme = forwarded_proto.split(",", 1)[0].strip() if forwarded_proto else request.url.scheme
    if scheme != "https":
        return False

    hostname = request.url.hostname or request.headers.get("host", "").split(":", 1)[0]
    return hostname.lower() not in LOCAL_HOSTNAMES


def is_secure_non_local_websocket(websocket: WebSocket) -> bool:
    forwarded_proto = websocket.headers.get("x-forwarded-proto")
    scheme = forwarded_proto.split(",", 1)[0].strip() if forwarded_proto else websocket.url.scheme
    if scheme not in {"https", "wss"}:
        return False

    hostname = websocket.url.hostname or websocket.headers.get("host", "").split(":", 1)[0]
    return hostname.lower() not in LOCAL_HOSTNAMES
