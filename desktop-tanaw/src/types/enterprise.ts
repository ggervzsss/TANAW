export type SystemLogPeriod = string;
import type { EstablishmentSummary } from "../features/camera/services/establishment.types";
import type { ApiSchemas } from "../contracts/api";

export type Metrics = {
  entries: number | null;
  exits: number | null;
  peak: number | null;
  unique: number;
  counting?: EstablishmentSummary;
};

export type DemoBreakdown = {
  /** Optional city subset of thisProv totals; absent on province-only reports. */
  thisCityMale?: string;
  thisCityFemale?: string;
  /** City subset of thisProvUnspecified. */
  thisCityUnspecified?: string;
  thisProvMale: string;
  thisProvFemale: string;
  /** This Province visitors whose sex was not recorded (TANAW does not detect sex yet). */
  thisProvUnspecified?: string;
  otherProvMale: string;
  otherProvFemale: string;
  foreignMale: string;
  foreignFemale: string;
};

/** Visitors from origins TANAW cannot detect, entered for one day. */
export type OriginSexCounts = { male: number; female: number };
export type DayOrigins = { otherCity: OriginSexCounts; otherProvince: OriginSexCounts; foreign: OriginSexCounts };
/** Keyed by business date (YYYY-MM-DD). A day present here has been confirmed by the user. */
export type DailyOrigins = Record<string, DayOrigins>;

/** The person a report names as responsible for it, as typed when it was sent. */
export type ReportSubmitter = {
  /** The full name, first name first, exactly as the report records it. */
  name: string;
  /** The first and last name as typed; absent for a report sent with one full name. */
  firstName?: string | null;
  lastName?: string | null;
  position?: string | null;
};

/** The TANAW account that sent a report, as TANAW recorded it. */
export type ReportSubmitterAccount = {
  accountId: string;
  email: string;
};

/** An LGU decision on a sent report: who made it and when, as TANAW recorded it. */
export type ReportStaffAction = {
  /** The LGU account's name when it acted. */
  name: string;
  /** LGU Staff or Admin. */
  role: string;
  /** When, as an ISO instant. */
  at: string;
};

/**
 * A signature drawn in the send dialog: the strokes in a box of `width` x `height` units, each a
 * list of [x, y] points.
 */
export type ReportDrawnSignature = {
  kind: "drawn";
  width: number;
  height: number;
  strokes: Array<Array<[number, number]>>;
};

/** A signature uploaded as an image, kept as a transparent PNG of its ink alone, base64 encoded. */
export type ReportImageSignature = {
  kind: "image";
  width: number;
  height: number;
  mediaType: "image/png";
  data: string;
};

/**
 * The submitter's signature, drawn or uploaded. Either acknowledges the declaration; neither is a
 * cryptographic digital signature.
 */
export type ReportSignature = ReportDrawnSignature | ReportImageSignature;

/** What the person sending a report vouched with: the declaration version they ticked and their signature. */
export type ReportVerification = {
  declarationVersion: string;
  signature: ReportSignature;
};

export type AuditEntry = {
  time: string;
  action: string;
  actor: string;
};

export type ReportRecord = {
  id: string;
  attractionType?: string;
  date: string;
  status: string;
  entries: number | null;
  exits?: number | null;
  peak?: number | null;
  counting?: EstablishmentSummary;
  unique: number;
  period?: SystemLogPeriod;
  deadline?: string;
  dueDate?: string;
  submissionDeadline?: string;
  submittedAt?: string;
  syncStatus?: string;
  demo?: DemoBreakdown;
  /** Visitor origins entered for each day; absent on reports made before daily entry. */
  origins?: DailyOrigins;
  notes?: string;
  auditTrail?: AuditEntry[];
  remarks?: string | null;
  /** TANAW's code for the report, shown to people, once known. Else `id`. */
  reference?: string;
  /** Staff's review state in TANAW, once known. */
  reviewStatus?: ReportReviewStatus;
  /** TANAW's reason for refusing the upload, kept on this computer. */
  rejectionReason?: string | null;
  /** When this refused report was reopened to be fixed; the month then waits for the fixed report. */
  reopenedAt?: string | null;
  /** Who the report names as responsible; null for a sent report that predates the field. */
  submittedBy?: ReportSubmitter | null;
  /** The account that sent the report, once TANAW has it. */
  submittedByAccount?: ReportSubmitterAccount | null;
  /** The LGU account that accepted the report, and when; null until accepted. */
  reviewedBy?: ReportStaffAction | null;
  /** The LGU account that consolidated the report, and when; null until consolidated, or when TANAW did not record it. */
  consolidatedBy?: ReportStaffAction | null;
};

/** Staff's review state of a sent report, as TANAW names it. */
export type ReportReviewStatus = ApiSchemas["IntakeReportSummary"]["status"];

export type ProcessingProfile = "auto" | "compatibility" | "balanced" | "high_accuracy" | "emergency";
export type ReIdMode = "auto" | "off" | "fast" | "quality";
export type UniqueCountingMode = "entry_only" | "estimated_reid";
export type CameraStatus = "untested" | "online" | "offline" | "starting" | "connecting" | "running" | "degraded" | "reconnecting" | "stopped" | "failed" | "error";
export type TripwirePoint = { x: number; y: number };
export type TripwireCurveMode = "linear" | "smooth";
export type TripwireLine = {
  start: TripwirePoint;
  end: TripwirePoint;
  points?: TripwirePoint[];
  curve?: TripwireCurveMode;
  sampledPoints?: TripwirePoint[];
};

export type CameraBrand = "tapo" | "tenda" | "dahua" | "custom";

export type Camera = {
  id: number;
  name: string;
  status: CameraStatus;
  zone: string;
  rtsp: string;
  cameraHost?: string;
  cameraBrand?: CameraBrand;
  processingProfile: ProcessingProfile;
  confidence: number;
  trackingConfidence?: number;
  reidMode?: ReIdMode;
  uniqueCountingMode?: UniqueCountingMode;
  username?: string;
  password?: string;
  config: {
    tripwire: number;
    tripwires: {
      entry: TripwireLine;
      exit: TripwireLine;
    };
    roi: {
      top: number;
      left: number;
      width: number;
      height: number;
    };
    reverse: boolean;
  };
};

export type ThemePreference = "light" | "dark" | "system";
export type EnterpriseView = "dashboard" | "cameras" | "reports" | "profile" | "security" | "notifications" | "tickets" | "settings" | "help";

/**
 * Where a notification opens: a page and, when the notification is about one thing, that thing
 * (a reporting month, a report, a camera, a request). See `notificationTarget`.
 */
export type NotificationTarget =
  | { view: "reports"; params: { tab: "create"; period?: string } | { tab: "history"; reportId?: string; period?: string } }
  | { view: "cameras"; params: { cameraId?: number } }
  | { view: "tickets"; params: { requestId?: string } }
  | { view: "dashboard" | "profile" | "security" | "notifications"; params: Record<string, never> };

export type EnterpriseNotification = {
  id: number;
  backendId?: string;
  type: string;
  message: string;
  time: string;
  sortTime?: number;
  read: boolean;
  target: NotificationTarget;
};
