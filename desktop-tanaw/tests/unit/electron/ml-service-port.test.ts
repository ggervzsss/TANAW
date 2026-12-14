import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

import { chooseMlServicePort, findFreeLoopbackPort, isLoopbackPortAvailable, isPortBindFailure, preferredMlServicePort } from "../../../electron/ml-service-port";

const servers: Server[] = [];

function listenOnFreePort() {
  return new Promise<number>((resolve) => {
    const server = createServer();
    servers.push(server);
    server.listen({ host: "127.0.0.1", port: 0 }, () => resolve((server.address() as { port: number }).port));
  });
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

describe("the ML service's usual port", () => {
  it("is 8766 when installed and 8765 in development", () => {
    expect(preferredMlServicePort(undefined, true)).toBe(8766);
    expect(preferredMlServicePort(undefined, false)).toBe(8765);
  });

  it("follows TANAW_ML_SERVICE_PORT and ignores a value that is not a port", () => {
    expect(preferredMlServicePort("9123", true)).toBe(9123);
    expect(preferredMlServicePort("", true)).toBe(8766);
    expect(preferredMlServicePort("70000", false)).toBe(8765);
    expect(preferredMlServicePort("abc", true)).toBe(8766);
  });
});

describe("loopback port checks", () => {
  it("reports a port another program listens on as unavailable, and free again once it closes", async () => {
    const port = await listenOnFreePort();
    expect(await isLoopbackPortAvailable(port)).toBe(false);

    await new Promise((resolve) => servers.pop()?.close(resolve));
    expect(await isLoopbackPortAvailable(port)).toBe(true);
  });

  it("gets a free port from the system that can then be bound", async () => {
    const port = await findFreeLoopbackPort();
    expect(port).toBeGreaterThan(0);
    expect(await isLoopbackPortAvailable(port)).toBe(true);
  });
});

describe("choosing the port for a launch", () => {
  const findFree = vi.fn(async () => 50_123);

  it("uses the usual port when it can be bound", async () => {
    expect(await chooseMlServicePort({ attempt: 0, preferred: 8766, preferredUsable: true, isAvailable: async () => true, findFree })).toEqual({ port: 8766, fallback: false });
  });

  it("asks the system for a free port when the usual one is blocked or used by another program", async () => {
    expect(await chooseMlServicePort({ attempt: 0, preferred: 8766, preferredUsable: true, isAvailable: async () => false, findFree })).toEqual({ port: 50_123, fallback: true });
    expect(await chooseMlServicePort({ attempt: 0, preferred: 8766, preferredUsable: false, isAvailable: async () => true, findFree })).toEqual({ port: 50_123, fallback: true });
  });

  it("asks for another free port on each retry", async () => {
    expect(await chooseMlServicePort({ attempt: 1, preferred: 8766, preferredUsable: true, isAvailable: async () => true, findFree })).toEqual({ port: 50_123, fallback: true });
  });
});

describe("bind failure detection", () => {
  it("recognises uvicorn's bind error for a reserved or used port", () => {
    expect(isPortBindFailure("ERROR:    [Errno 13] error while attempting to bind on address ('127.0.0.1', 8766): [winerror 10013] an attempt was made to access a socket in a way forbidden by its access permissions")).toBe(true);
    expect(isPortBindFailure("ERROR:    [Errno 10048] error while attempting to bind on address ('127.0.0.1', 8766): only one usage of each socket address is normally permitted")).toBe(true);
    expect(isPortBindFailure("INFO:     Application startup complete.")).toBe(false);
  });
});
