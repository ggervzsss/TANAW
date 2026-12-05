import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARTO_TILE_IMAGE_SOURCES } from "../../../map-tiles.config";
import { LOCAL_API_BASE_URL, TANAW_DESKTOP_ORIGIN, buildContentSecurityPolicy, resolveApiBaseUrl, resolveCartoBasemapApiKey, validateCoordinatedDeployment } from "../../../deployment.config";

type VercelHeaderRule = {
  source: string;
  headers: Array<{ key: string; value: string }>;
};

describe("deployment origin configuration", () => {
  it("derives current Vercel/Render CSP and WebSocket origins", () => {
    const config = validateCoordinatedDeployment({
      apiBaseUrl: "https://tanaw.onrender.com",
      frontendPublicUrl: "https://tanaw-sanpedro.vercel.app",
      corsOrigins: "https://tanaw-sanpedro.vercel.app",
    });
    const policy = buildContentSecurityPolicy(config.apiBaseUrl, {
      upgradeInsecureRequests: true,
    });

    expect(config.frontendOrigin).toBe("https://tanaw-sanpedro.vercel.app");
    expect(config.connectSources).toEqual(["'self'", "https://tanaw.onrender.com", "wss://tanaw.onrender.com"]);
    expect(policy).toContain("connect-src 'self' https://tanaw.onrender.com wss://tanaw.onrender.com");
    expect(policy).toContain("upgrade-insecure-requests");
  });

  it("switches cleanly to a future custom TANAW frontend and API domain", () => {
    const config = validateCoordinatedDeployment({
      apiBaseUrl: "https://api.tanaw-sanpedro.ph/v1/",
      frontendPublicUrl: "https://tanaw-sanpedro.ph/",
      corsOrigins: "https://tanaw-sanpedro.ph,https://operations.tanaw-sanpedro.ph",
    });
    const policy = buildContentSecurityPolicy(config.apiBaseUrl, {
      upgradeInsecureRequests: true,
    });

    expect(config.apiBaseUrl).toBe("https://api.tanaw-sanpedro.ph/v1");
    expect(config.frontendPublicUrl).toBe("https://tanaw-sanpedro.ph");
    expect(policy).toContain("connect-src 'self' https://api.tanaw-sanpedro.ph wss://api.tanaw-sanpedro.ph");
    expect(policy).not.toContain("onrender.com");
    expect(policy).not.toContain("vercel.app");
  });

  it("allows only TANAW's registered desktop origin alongside public web origins", () => {
    const config = validateCoordinatedDeployment({
      apiBaseUrl: "https://api.tanaw-sanpedro.ph",
      frontendPublicUrl: "https://tanaw-sanpedro.ph",
      corsOrigins: `https://tanaw-sanpedro.ph,${TANAW_DESKTOP_ORIGIN}`,
    });

    expect(config.corsOrigins).toEqual(["https://tanaw-sanpedro.ph", TANAW_DESKTOP_ORIGIN]);
    expect(() =>
      validateCoordinatedDeployment({
        apiBaseUrl: "https://api.tanaw-sanpedro.ph",
        frontendPublicUrl: "https://tanaw-sanpedro.ph",
        corsOrigins: "https://tanaw-sanpedro.ph,unknown-app://desktop",
      }),
    ).toThrow("HTTP or HTTPS");
  });

  it("uses a local API only outside a public deployment", () => {
    expect(resolveApiBaseUrl(undefined, { publicDeployment: false })).toBe(LOCAL_API_BASE_URL);
    expect(() => resolveApiBaseUrl(undefined, { publicDeployment: true })).toThrow("VITE_API_BASE_URL is required");
    expect(() => resolveApiBaseUrl("http://localhost:8000", { publicDeployment: true })).toThrow("public HTTPS URL");
  });

  it("requires a CARTO basemap key only for public deployments", () => {
    expect(resolveCartoBasemapApiKey(undefined, { publicDeployment: false })).toBe("");
    expect(resolveCartoBasemapApiKey(" carto-test-key ", { publicDeployment: true })).toBe("carto-test-key");
    expect(() => resolveCartoBasemapApiKey("", { publicDeployment: true })).toThrow("VITE_CARTO_BASEMAP_API_KEY is required");
  });

  it("uses a nonce for Vite development styles without weakening production styles", () => {
    const developmentPolicy = buildContentSecurityPolicy(LOCAL_API_BASE_URL, {
      inlineElementNonce: "development-test-nonce",
    });
    const productionPolicy = buildContentSecurityPolicy("https://tanaw.onrender.com", {
      upgradeInsecureRequests: true,
    });

    expect(developmentPolicy).toContain("style-src-elem 'self' 'nonce-development-test-nonce'");
    expect(developmentPolicy).toContain("script-src 'self' 'nonce-development-test-nonce'");
    expect(developmentPolicy).not.toContain("style-src-elem 'self' 'unsafe-inline'");
    expect(productionPolicy).toContain("style-src-elem 'self'");
    expect(productionPolicy).not.toContain("nonce-");
    expect(productionPolicy).not.toContain("style-src-elem 'self' 'unsafe-inline'");
  });

  it("lets Print frame the report PDF it generates, and nothing from another site", () => {
    const policy = buildContentSecurityPolicy("https://tanaw.onrender.com", { upgradeInsecureRequests: true });

    expect(policy).toContain("frame-src 'self' blob:;");
    expect(policy).toContain("object-src 'none'");
  });

  it("allows every CARTO tile subdomain used by Leaflet", () => {
    const policy = buildContentSecurityPolicy(LOCAL_API_BASE_URL);

    for (const source of CARTO_TILE_IMAGE_SOURCES) {
      expect(policy).toContain(source);
    }
  });

  it("rejects a frontend origin missing from backend CORS", () => {
    expect(() =>
      validateCoordinatedDeployment({
        apiBaseUrl: "https://api.tanaw-sanpedro.ph",
        frontendPublicUrl: "https://tanaw-sanpedro.ph",
        corsOrigins: "https://another.example",
      }),
    ).toThrow("CORS_ORIGINS must include");
  });

  it("prevents activation and email-verification pages from leaking or caching secrets", () => {
    const config = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as {
      headers: VercelHeaderRule[];
    };

    for (const route of ["/activate-account", "/verify-email-change"]) {
      const rule = config.headers.find((candidate) => candidate.source === route);
      expect(rule, `missing Vercel headers for ${route}`).toBeDefined();
      expect(rule?.headers).toContainEqual({
        key: "Cache-Control",
        value: "no-cache, no-store, must-revalidate, private",
      });
      expect(rule?.headers).toContainEqual({ key: "Referrer-Policy", value: "no-referrer" });
    }
  });

  it("forbids framing and cross-site reads of every portal file", () => {
    const config = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as {
      headers: VercelHeaderRule[];
    };
    const everyFile = config.headers.find((rule) => rule.source === "/(.*)")?.headers ?? [];

    // A <meta> CSP cannot carry frame-ancestors, so it is sent as a header beside X-Frame-Options.
    expect(everyFile).toContainEqual({ key: "Content-Security-Policy", value: "frame-ancestors 'none'" });
    expect(everyFile).toContainEqual({ key: "X-Frame-Options", value: "DENY" });
    // Vercel's default is "*"; the portal's own origin replaces it, which same-origin loads never need.
    const allowOrigin = everyFile.find((header) => header.key === "Access-Control-Allow-Origin")?.value;
    expect(allowOrigin).toBeDefined();
    expect(allowOrigin).not.toBe("*");
  });

  it("caches fingerprinted build files for a year and keeps the app shell uncached", () => {
    const config = JSON.parse(readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8")) as {
      headers: VercelHeaderRule[];
    };
    const cacheFor = (source: string) => config.headers.find((rule) => rule.source === source)?.headers.find((header) => header.key === "Cache-Control")?.value;

    // Vite names every file under /assets after its content, so a new build never reuses a name.
    expect(cacheFor("/assets/(.*)")).toBe("public, max-age=31536000, immutable");
    // Photos and fonts keep their names across builds, so they are only cached for a day.
    expect(cacheFor("/images/(.*)")).toBe("public, max-age=86400, stale-while-revalidate=604800");
    expect(cacheFor("/fonts/(.*)")).toBe("public, max-age=86400, stale-while-revalidate=604800");
    // The public barangay boundaries (versioned by name) are cached the same way.
    expect(cacheFor("/data/(.*)")).toBe("public, max-age=86400, stale-while-revalidate=604800");
    expect(cacheFor("/index.html")).toBe("no-cache, no-store, must-revalidate, private");
    expect(cacheFor("/")).toBe("no-cache, no-store, must-revalidate, private");
  });
});
