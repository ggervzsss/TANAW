import { createServer } from "node:net";

/** The camera service only ever listens on the loopback address. */
export const ML_SERVICE_HOST = "127.0.0.1";

/**
 * How many ports one start tries before it reports an error. Another program can take a port in
 * the moment between choosing it and the service binding it; each retry asks Windows for a new one.
 */
export const ML_SERVICE_PORT_ATTEMPTS = 4;

/** The port the service tries first: TANAW_ML_SERVICE_PORT, else 8766 when installed or 8765 in development. */
export function preferredMlServicePort(configured: string | undefined, isPackaged: boolean) {
  const port = Number(configured);
  if (configured?.trim() && isValidPort(port)) return port;
  return isPackaged ? 8766 : 8765;
}

/**
 * Whether the service could listen on this loopback port now. Fails for a port another program
 * listens on and for one Windows has reserved (Hyper-V, WSL and Docker reserve blocks of ports,
 * and binding inside them fails with WinError 10013).
 */
export function isLoopbackPortAvailable(port: number) {
  return new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen({ host: ML_SERVICE_HOST, port, exclusive: true }, () => {
      server.close(() => resolve(true));
    });
  });
}

/** Asks the system for any free loopback port. It is free now, but nothing holds it for the service. */
export function findFreeLoopbackPort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen({ host: ML_SERVICE_HOST, port: 0, exclusive: true }, () => {
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      server.close(() => (isValidPort(port) ? resolve(port) : reject(new Error("The system did not assign a free local port."))));
    });
  });
}

type PortChoiceOptions = {
  attempt: number;
  preferred: number;
  /** False when something that is not TANAW's service already answers on the preferred port. */
  preferredUsable: boolean;
  isAvailable: (port: number) => Promise<boolean>;
  findFree: () => Promise<number>;
};

/**
 * The port for one launch attempt. The first attempt uses the preferred port when it can be bound;
 * otherwise, and on every retry after a failed bind, the system picks a free port.
 */
export async function chooseMlServicePort({ attempt, preferred, preferredUsable, isAvailable, findFree }: PortChoiceOptions) {
  if (attempt === 0 && preferredUsable && (await isAvailable(preferred))) return { port: preferred, fallback: false };
  return { port: await findFree(), fallback: true };
}

/** Uvicorn's log line when it cannot listen on the port (in use, or reserved by Windows). */
export function isPortBindFailure(message: string) {
  return /error while attempting to bind on address/i.test(message);
}

function isValidPort(port: number) {
  return Number.isInteger(port) && port > 0 && port < 65_536;
}
