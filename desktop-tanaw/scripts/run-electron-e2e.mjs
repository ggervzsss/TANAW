import { spawn } from "node:child_process";
import { LOCAL_DESKTOP_API_BASE_URL } from "../deployment.config.ts";

/**
 * Builds the app and runs the Electron Playwright suite against it. Arguments after `--` go to
 * Playwright, such as one spec file.
 *
 * The build always talks to the local API the Electron specs mock. `npm run build` runs Vite in
 * production mode, which reads `.env.production.local`; without this, a machine whose file names
 * the hosted API builds a test app that signs in there, and every spec stalls at sign-in.
 */
const environment = {
  ...process.env,
  VITE_API_BASE_URL: LOCAL_DESKTOP_API_BASE_URL,
  TANAW_DESKTOP_DISTRIBUTION: "false",
};
delete environment.TANAW_RENDERER_ONLY;

try {
  await run("npm", ["run", "build"]);
  await run("npx", ["playwright", "test", "--config=playwright.electron.config.ts", ...process.argv.slice(2)]);
} catch (error) {
  console.error(error instanceof Error ? error.message : "The Electron end-to-end run failed.");
  process.exitCode = 1;
}

function run(command, args) {
  const child = spawn(process.platform === "win32" ? `${command}.cmd` : command, args, {
    env: environment,
    shell: process.platform === "win32",
    stdio: "inherit",
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`${command} ${args.join(" ")} stopped with signal ${signal}.`));
      else if (code !== 0) reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}.`));
      else resolve();
    });
  });
}
