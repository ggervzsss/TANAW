type MlServiceStatus = {
  baseUrl: string;
  desktopBuild: string;
  desktopVersion: string;
  error: string | null;
  packaged: boolean;
  pid: number | null;
  running: boolean;
};

type MlReportLiveEvent = import("./ml-report-live-events").MlReportLiveEvent;

interface Window {
  /** Read-only facts about the running app; absent in the browser preview. */
  tanawAppInfo?: {
    get: () => Promise<unknown>;
  };
  /** Prints the app's window through the main process; absent in the browser preview. */
  tanawPrint?: {
    print: () => Promise<import("./report-print").ReportPrintResult>;
  };
  /** Whether the app window is on screen (not hidden to the tray or minimized); absent in the browser preview. */
  tanawAppWindow?: {
    isShown: () => boolean;
    onShownChange: (listener: (shown: boolean) => void) => () => void;
  };
  tanawStartup?: {
    onRevealed?: (listener: () => void) => () => void;
    ready: () => void;
  };
  tanawAuthSession?: {
    load: () => Promise<unknown | null>;
    save: (session: unknown, persist: boolean) => Promise<boolean>;
    clear: () => Promise<void>;
  };
  tanawMlService?: {
    getStatus: () => Promise<MlServiceStatus>;
    restart: () => Promise<MlServiceStatus>;
    request: (request: { body?: string; method: string; timeoutMs: number; url: string }) => Promise<{ body: string; ok: boolean; status: number; statusText: string }>;
    stopCamera: () => Promise<MlServiceStatus>;
    subscribeToReportEvents: (listener: (event: MlReportLiveEvent) => void) => () => void;
  };
  tanawCameraCredentials?: {
    load: () => Promise<Record<string, { passwordConfigured: boolean; username?: string }>>;
    save: (cameraId: number, credential: { password?: string; username: string }) => Promise<{ passwordConfigured: boolean; username?: string }>;
    remove: (cameraId: number) => Promise<void>;
    request: (cameraId: number, operation: "start" | "test", payload: Record<string, unknown>) => Promise<unknown>;
  };
}
