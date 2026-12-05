from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

from app.core.http_security import (
    NO_STORE_VALUE,
    ResponseCompressionMiddleware,
    SecurityHeadersMiddleware,
)
from app.main import app

LARGE_BODY = "TANAW report row " * 200
SMALL_BODY = "ok"
GZIP = {"Accept-Encoding": "gzip"}


def _client() -> TestClient:
    application = FastAPI()

    @application.get("/operational/large")
    def operational_large() -> Response:
        return Response(LARGE_BODY, media_type="text/plain")

    @application.get("/operational/small")
    def operational_small() -> Response:
        return Response(SMALL_BODY, media_type="text/plain")

    @application.get("/auth/large")
    def auth_large() -> Response:
        return Response(LARGE_BODY, media_type="text/plain")

    @application.get("/accounts/logo")
    def versioned_logo(v: str | None = None) -> Response:
        cache = "private, max-age=31536000, immutable" if v else "private, no-cache"
        return Response(
            b"logo", media_type="image/png", headers={"Cache-Control": cache, "ETag": '"abc"'}
        )

    application.add_middleware(ResponseCompressionMiddleware)
    application.add_middleware(SecurityHeadersMiddleware)
    return TestClient(application)


def test_large_responses_are_gzipped_with_the_security_headers() -> None:
    response = _client().get("/operational/large", headers=GZIP)

    assert response.headers["content-encoding"] == "gzip"
    assert int(response.headers["content-length"]) < len(LARGE_BODY) // 10
    assert "accept-encoding" in response.headers["vary"].lower()
    assert response.text == LARGE_BODY
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == NO_STORE_VALUE


def test_small_responses_and_clients_without_gzip_get_plain_bodies() -> None:
    client = _client()

    small = client.get("/operational/small", headers=GZIP)
    identity = client.get("/operational/large", headers={"Accept-Encoding": "identity"})

    assert "content-encoding" not in small.headers
    assert "content-encoding" not in identity.headers
    assert identity.text == LARGE_BODY


def test_sign_in_and_session_responses_are_never_compressed() -> None:
    response = _client().get("/auth/large", headers=GZIP)

    assert "content-encoding" not in response.headers
    assert response.text == LARGE_BODY
    assert response.headers["cache-control"] == NO_STORE_VALUE


def test_only_a_versioned_private_logo_keeps_its_own_cache_rule() -> None:
    client = _client()

    versioned = client.get("/accounts/logo", params={"v": "abc"})
    unversioned = client.get("/accounts/logo")

    assert versioned.headers["cache-control"] == "private, max-age=31536000, immutable"
    assert unversioned.headers["cache-control"] == NO_STORE_VALUE


def test_the_application_compresses_large_responses() -> None:
    response = TestClient(app).get("/openapi.json", headers=GZIP)

    assert response.status_code == 200
    assert response.headers["content-encoding"] == "gzip"
    assert response.headers["x-frame-options"] == "DENY"
