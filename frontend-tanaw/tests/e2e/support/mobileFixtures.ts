import process from "node:process";
import type { Page, Route } from "@playwright/test";
import type { MapEnterprise, VisitorInsights } from "../../../src/shared/types";
import { adminUser } from "./adminMap";
import { json, portalUser, type PortalRole, type PortalUser } from "./session";

// One believable San Pedro for the phone and tablet captures (mobile-screens.spec.ts): eight monitored
// enterprises, their November reports, requests, activity, people and notifications, all seen at the
// same moment so a later run draws the same screens.

type Json = Record<string, unknown>;

/** 7:30 PM on Friday, Dec 11, 2026 in San Pedro, Laguna. Every capture fixes the page clock here. */
export const NOW = new Date("2026-12-11T19:30:00+08:00");

/** Where the portal sends its API calls: the address the build under test was given. */
export const API_ORIGIN = new URL(process.env.TANAW_E2E_API_URL ?? "http://127.0.0.1:8011").origin;

const DAY_MS = 86_400_000;
const MANILA_MS = 8 * 3_600_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The Manila calendar day `daysAgo` days before NOW, as YYYY-MM-DD. */
export function manilaDay(daysAgo = 0) {
  return new Date(NOW.getTime() + MANILA_MS - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

/** An instant `daysAgo` days before NOW at a Manila wall-clock time (HH:MM). */
export function manilaAt(daysAgo: number, time: string) {
  return `${manilaDay(daysAgo)}T${time}:00+08:00`;
}

const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const daysBetween = (start: string, end: string) => Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS) + 1;
/** The Manila day `offset` days after an ISO day. */
const shiftDay = (iso: string, offset: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);

// ---------- People ----------

export const itUser = portalUser("it", { id: "it-ana", email: "ana.reyes@lgu.example.test", displayName: "Ana Reyes", title: "IT Personnel", firstName: "Ana", lastName: "Reyes" });
export const staffUser = portalUser("staff", { id: "staff-maria", email: "maria.santos@lgu.example.test", displayName: "Maria Santos", title: "LGU Staff", firstName: "Maria", lastName: "Santos" });

/** The signed-in account for each role; the Admin is the dashboard helper's, who signs in through the form. */
export const usersByRole: Record<PortalRole, PortalUser> = { admin: adminUser, it: itUser, staff: staffUser };

// ---------- Enterprises ----------

const attractions = {
  mall: { code: "501", typeCode: "5", type: "Shopping", category: "Malls, Department Stores", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD414" },
  market: { code: "502", typeCode: "5", type: "Shopping", category: "Open Air Market, Traditional Market Area", portfolioCategory: "Cultural Tourism", ntdpCode: "TD214" },
  church: { code: "202", typeCode: "2", type: "History and Culture", category: "Church, Mosque, temples or other religious sites", portfolioCategory: "Cultural Tourism", ntdpCode: "TD203" },
  sports: { code: "405", typeCode: "4", type: "Sports and Recreational Facilities", category: "Sports Complex", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD412" },
  park: { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" },
  museum: { code: "205", typeCode: "2", type: "History and Culture", category: "Museum", portfolioCategory: "Cultural Tourism", ntdpCode: "TD213" },
  resort: { code: "413", typeCode: "4", type: "Sports and Recreational Facilities", category: "Resort Complex", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD411" },
  lake: { code: "103", typeCode: "1", type: "Nature", category: "Lakes and Pond", portfolioCategory: "Nature Tourism", ntdpCode: "TD106" },
};

type CameraState = "running" | "error" | "starting" | "stopped";
type Hours = { open: string; close: string; days?: number };

type Place = {
  id: string;
  name: string;
  barangay: string;
  address: string;
  attraction: (typeof attractions)[keyof typeof attractions];
  lat: number;
  lng: number;
  live: number | null;
  uniqueToday: number;
  monitoringStatus: MapEnterprise["monitoringStatus"];
  pinState: NonNullable<MapEnterprise["pinState"]>;
  cameras: Array<{ name: string; status: CameraState; brand: string }>;
  manager: string;
  phone: string;
  hours: Hours;
  lastSyncMinutes: number;
  appVersion: string;
  computerName: string;
};

const places: Place[] = [
  {
    id: "ENT-PACITA",
    name: "Pacita Complex Mall",
    barangay: "Pacita I",
    address: "Pacita Avenue, Pacita Complex I, San Pedro, Laguna 4023",
    attraction: attractions.mall,
    lat: 14.3436,
    lng: 121.0566,
    live: 642,
    uniqueToday: 4000,
    monitoringStatus: "Fully Monitoring",
    pinState: "busy",
    cameras: [
      { name: "Main Entrance", status: "running", brand: "Hikvision" },
      { name: "North Atrium", status: "running", brand: "Hikvision" },
      { name: "Parking Entrance", status: "running", brand: "Dahua" },
      { name: "Cinema Lobby", status: "running", brand: "Dahua" },
    ],
    manager: "Liza Manalo",
    phone: "+639171230101",
    hours: { open: "10:00", close: "21:00" },
    lastSyncMinutes: 1,
    appVersion: "0.1.3",
    computerName: "Mall admin office PC",
  },
  {
    id: "ENT-MARKET",
    name: "San Pedro Public Market",
    barangay: "Poblacion",
    address: "A. Mabini Street, Poblacion, San Pedro, Laguna 4023",
    attraction: attractions.market,
    lat: 14.3632,
    lng: 121.0584,
    live: 388,
    uniqueToday: 2700,
    monitoringStatus: "Fully Monitoring",
    pinState: "normal",
    cameras: [
      { name: "Gate 1", status: "running", brand: "Hikvision" },
      { name: "Gate 2", status: "running", brand: "Hikvision" },
      { name: "Wet Section", status: "running", brand: "Uniview" },
    ],
    manager: "Edwin Ramos",
    phone: "+639171230102",
    hours: { open: "04:00", close: "21:00" },
    lastSyncMinutes: 1,
    appVersion: "0.1.3",
    computerName: "Market office laptop",
  },
  {
    id: "ENT-PARISH",
    name: "San Pedro Apostol Parish",
    barangay: "Poblacion",
    address: "J.P. Rizal Street, Poblacion, San Pedro, Laguna 4023",
    attraction: attractions.church,
    lat: 14.3646,
    lng: 121.0596,
    live: 96,
    uniqueToday: 688,
    monitoringStatus: "Fully Monitoring",
    pinState: "normal",
    cameras: [
      { name: "Church Doors", status: "running", brand: "Dahua" },
      { name: "Patio", status: "running", brand: "Dahua" },
    ],
    manager: "Fr. Ramon Dizon",
    phone: "+639171230103",
    hours: { open: "05:00", close: "21:00" },
    lastSyncMinutes: 2,
    appVersion: "0.1.3",
    computerName: "Parish office PC",
  },
  {
    id: "ENT-SPORTS",
    name: "Riverside Sports Center",
    barangay: "Riverside",
    address: "Riverside Drive, Riverside, San Pedro, Laguna 4023",
    attraction: attractions.sports,
    lat: 14.3322,
    lng: 121.0279,
    live: 54,
    uniqueToday: 310,
    monitoringStatus: "Partially Monitoring",
    pinState: "camera",
    cameras: [
      { name: "Main Gate", status: "running", brand: "Hikvision" },
      { name: "Court Entrance", status: "error", brand: "Hikvision" },
    ],
    manager: "Nora Dizon",
    phone: "+639171230104",
    hours: { open: "06:00", close: "22:00" },
    lastSyncMinutes: 1,
    appVersion: "0.1.2",
    computerName: "Front desk computer",
  },
  {
    id: "ENT-GARDENS",
    name: "Sampaguita Gardens",
    barangay: "Sampaguita",
    address: "Sampaguita Street, Sampaguita Village, San Pedro, Laguna 4023",
    attraction: attractions.park,
    lat: 14.3455,
    lng: 121.0314,
    live: 41,
    uniqueToday: 289,
    monitoringStatus: "Fully Monitoring",
    pinState: "normal",
    cameras: [{ name: "Garden Gate", status: "running", brand: "TP-Link" }],
    manager: "Rosa Lim",
    phone: "+639171230105",
    hours: { open: "06:00", close: "21:00" },
    lastSyncMinutes: 1,
    appVersion: "0.1.3",
    computerName: "Garden office PC",
  },
  {
    id: "ENT-MUSEUM",
    name: "Cuyab Heritage Museum",
    barangay: "Cuyab",
    address: "Heritage Road, Cuyab, San Pedro, Laguna 4023",
    attraction: attractions.museum,
    lat: 14.3745,
    lng: 121.0612,
    live: 0,
    uniqueToday: 142,
    monitoringStatus: "Fully Monitoring",
    pinState: "closed",
    cameras: [{ name: "Lobby", status: "running", brand: "Dahua" }],
    manager: "Ben Tan",
    phone: "+639171230106",
    hours: { open: "09:00", close: "17:00" },
    lastSyncMinutes: 3,
    appVersion: "0.1.3",
    computerName: "Museum curator PC",
  },
  {
    id: "ENT-RESORT",
    name: "Laguna Lakeside Resort",
    barangay: "Landayan",
    address: "Lakeshore Road, Landayan, San Pedro, Laguna 4023",
    attraction: attractions.resort,
    lat: 14.355,
    lng: 121.0672,
    live: null,
    uniqueToday: 205,
    monitoringStatus: "Offline",
    pinState: "offline",
    cameras: [
      { name: "Reception", status: "stopped", brand: "Hikvision" },
      { name: "Pool Area", status: "stopped", brand: "Hikvision" },
    ],
    manager: "Carmela Reyes",
    phone: "+639171230107",
    hours: { open: "07:00", close: "22:00" },
    lastSyncMinutes: 184,
    appVersion: "0.1.1",
    computerName: "Resort reception PC",
  },
  {
    id: "ENT-LAKE",
    name: "Tagumpay Lakeside Park",
    barangay: "Bagong Silang",
    address: "Tagumpay Street, Bagong Silang, San Pedro, Laguna 4023",
    attraction: attractions.lake,
    lat: 14.336,
    lng: 121.025,
    live: 23,
    uniqueToday: 167,
    monitoringStatus: "Fully Monitoring",
    pinState: "normal",
    cameras: [
      { name: "Boardwalk", status: "running", brand: "Uniview" },
      { name: "Pier", status: "running", brand: "Uniview" },
    ],
    manager: "Jose Ramos",
    phone: "+639171230108",
    hours: { open: "05:00", close: "20:00" },
    lastSyncMinutes: 1,
    appVersion: "0.1.3",
    computerName: "Park ranger station",
  },
];

const placeById = new Map(places.map((place) => [place.id, place]));

function monitoring(place: Place): MapEnterprise["cameraMonitoring"] {
  const count = (status: CameraState) => place.cameras.filter((camera) => camera.status === status).length;
  const offline = place.monitoringStatus === "Offline";
  return {
    status: offline ? "stopped" : count("error") > 0 ? "partial" : "running",
    configuredCameraCount: place.cameras.length,
    activeCameraCount: count("running") + count("starting"),
    healthyCameraCount: count("running"),
    startingCameraCount: count("starting"),
    stoppedCameraCount: count("stopped"),
    errorCameraCount: count("error"),
    cameras: place.cameras.map((camera, index) => ({
      cameraId: index + 1,
      cameraName: camera.name,
      status: camera.status,
      running: camera.status === "running",
      error: camera.status === "error" ? "Stream lost" : null,
    })),
  };
}

const liveAlerts = [
  {
    id: "ALT-000231",
    type: "Busier Than Usual",
    severity: "Warning",
    status: "Active",
    enterpriseId: "ENT-PACITA",
    enterpriseName: "Pacita Complex Mall",
    camera: null,
    summary: "Pacita Complex Mall has 642 visitors inside, more than its usual 480 around this time.",
    detail: null,
    startedAt: minutesAgo(38),
    endedAt: null,
  },
  {
    id: "ALT-000230",
    type: "Camera Not Counting",
    severity: "Critical",
    status: "Active",
    enterpriseId: "ENT-SPORTS",
    enterpriseName: "Riverside Sports Center",
    camera: "Court Entrance",
    summary: "The Court Entrance camera at Riverside Sports Center is not counting.",
    detail: null,
    startedAt: minutesAgo(78),
    endedAt: null,
  },
];

/** The dashboard map: every monitored enterprise, coloured by what is happening now. */
export const mapEnterprises: MapEnterprise[] = places.map((place) => ({
  id: place.id,
  name: place.name,
  barangay: place.barangay,
  category: place.attraction.category,
  fullAddress: place.address,
  lat: place.lat,
  lng: place.lng,
  totalLiveOccupancy: place.live,
  estimatedUniqueCount: place.uniqueToday,
  monitoringStatus: place.monitoringStatus,
  cameraMonitoring: monitoring(place),
  contact: place.phone,
  trend: place.pinState === "busy" ? "Up" : "Stable",
  lastSync: minutesAgo(place.lastSyncMinutes),
  gatewayStatus: place.monitoringStatus === "Offline" ? "Offline" : "Connected",
  pinState: place.pinState,
  openNow: place.pinState !== "closed",
  offlineSince: place.monitoringStatus === "Offline" ? minutesAgo(place.lastSyncMinutes) : null,
  closedReason: place.pinState === "closed" ? "Outside opening hours" : null,
  alerts: liveAlerts
    .filter((alert) => alert.enterpriseId === place.id)
    .map((alert) => ({ type: alert.type, camera: alert.camera, summary: alert.summary, startedAt: alert.startedAt })) as MapEnterprise["alerts"],
}));

function openingHours(hours: Hours) {
  return {
    days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => ({ day, mode: "hours", periods: [{ open: hours.open, close: hours.close }] })),
  };
}

function enterpriseAccount(place: Pick<Place, "id" | "name" | "barangay" | "address" | "attraction" | "lat" | "lng" | "manager" | "phone" | "hours">, overrides: Json = {}): Json {
  const slug = place.id.replace("ENT-", "").toLowerCase();
  return {
    id: `account-${place.id}`,
    email: `${slug}@enterprise.example.test`,
    phone: place.phone,
    firstName: null,
    lastName: null,
    enterpriseName: place.name,
    category: place.attraction.category,
    attraction: place.attraction,
    attractionDescription: null,
    managerName: place.manager,
    barangay: place.barangay,
    address: place.address,
    latitude: place.lat,
    longitude: place.lng,
    locationUpdatedAt: "2026-03-02T01:00:00Z",
    enterpriseId: place.id,
    gatewayStatus: null,
    openingHours: openingHours(place.hours),
    displayName: place.name,
    role: "enterprise",
    title: "Enterprise Account",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    hasDisplayImage: false,
    displayImageVersion: null,
    profileChangeRequests: [],
    createdAt: "2025-02-10T01:00:00Z",
    lastLoginAt: minutesAgo(95),
    invitation: null,
    deactivatedAt: null,
    deactivatedByName: null,
    ...overrides,
  };
}

/** Two more enterprises IT invited that have not signed in yet: one waiting, one whose invitation ran out. */
const pendingPlaces = [
  {
    place: {
      id: "ENT-FOODPARK",
      name: "Bayan-bayanan Food Park",
      barangay: "Bayan-bayanan",
      address: "National Highway, Bayan-bayanan, San Pedro, Laguna 4023",
      attraction: attractions.park,
      lat: 14.3421,
      lng: 121.0227,
      manager: "Arnel Cruz",
      phone: "+639171230109",
      hours: { open: "16:00", close: "23:00" },
    },
    overrides: { isActivated: false, lastLoginAt: null, invitation: { sentAt: manilaAt(1, "09:12"), expiresAt: manilaAt(-1, "09:12"), expired: false }, createdAt: manilaAt(1, "09:12") },
    health: { accountState: "invited" },
  },
  {
    place: {
      id: "ENT-PLAZA",
      name: "Landayan Town Plaza",
      barangay: "Landayan",
      address: "Plaza Street, Landayan, San Pedro, Laguna 4023",
      attraction: attractions.park,
      lat: 14.356,
      lng: 121.069,
      manager: "Teresa Gomez",
      phone: "+639171230110",
      hours: { open: "06:00", close: "22:00" },
    },
    overrides: { isActivated: false, lastLoginAt: null, invitation: { sentAt: manilaAt(9, "10:30"), expiresAt: manilaAt(7, "10:30"), expired: true }, createdAt: manilaAt(9, "10:30") },
    health: { accountState: "expired" },
  },
];

export const enterpriseAccounts: Json[] = [...places.map((place) => enterpriseAccount(place)), ...pendingPlaces.map(({ place, overrides }) => enterpriseAccount(place, overrides))];

const appStatus = (place: Place) => (place.monitoringStatus === "Offline" ? "offline" : place.lastSyncMinutes > 2 ? "delayed" : "online");

const enterpriseHealth: Json[] = [
  ...places.map((place) => ({
    accountId: `account-${place.id}`,
    enterpriseId: place.id,
    name: place.name,
    barangay: place.barangay,
    category: place.attraction.category,
    accountState: "active",
    openNow: place.pinState !== "closed",
    closedReason: place.pinState === "closed" ? "Outside opening hours" : null,
    app: { status: appStatus(place), lastDataAt: minutesAgo(place.lastSyncMinutes), version: place.appVersion, latestVersion: "0.1.3", computerName: place.computerName },
    cameras: {
      total: place.cameras.length,
      counting: place.cameras.filter((camera) => camera.status === "running").length,
      list: place.cameras.map((camera, index) => ({
        id: `${place.id}-cam-${index + 1}`,
        name: camera.name,
        brand: camera.brand,
        status: camera.status === "running" ? "counting" : camera.status === "error" ? "not_counting" : camera.status,
        since: camera.status === "error" ? minutesAgo(78) : null,
        note: camera.status === "error" ? `${camera.name} keeps losing its picture` : null,
      })),
    },
  })),
  ...pendingPlaces.map(({ place, health }) => ({
    accountId: `account-${place.id}`,
    enterpriseId: place.id,
    name: place.name,
    barangay: place.barangay,
    category: place.attraction.category,
    openNow: null,
    closedReason: null,
    app: { status: "not_set_up", lastDataAt: null, version: null, latestVersion: "0.1.3", computerName: null },
    cameras: { total: 0, counting: 0, list: [] },
    ...health,
  })),
];

const closures: Record<string, Json[]> = {
  "account-ENT-PACITA": [{ id: "closure-pacita", startDate: "2026-12-25", endDate: "2026-12-25", reason: "Christmas Day", createdBy: "Pacita Complex Mall" }],
  "account-ENT-MUSEUM": [{ id: "closure-museum", startDate: "2026-12-14", endDate: "2026-12-16", reason: "Gallery repainting", createdBy: "Cuyab Heritage Museum" }],
};

// ---------- Visitor counts ----------

/** Most visitors inside at once in each hour of today across San Pedro, up to 7 PM; the peak is 1,712 at 6 PM. */
const cityHourlyPeaks = [120, 84, 61, 48, 52, 96, 240, 410, 620, 830, 980, 1120, 1260, 1190, 1240, 1350, 1480, 1610, 1712, 1655];

/** A share of the city figures for one place, so its chart has the same shape at its own size. */
const shareOf = (enterpriseId: string | null) => (enterpriseId ? (placeById.get(enterpriseId)?.uniqueToday ?? 100) / 8500 : 1);

function hourlySeries(day: string, share: number) {
  const hours = day === manilaDay(0) ? cityHourlyPeaks : [...cityHourlyPeaks, 1490, 1120, 640, 310];
  return hours.map((peak, hour) => {
    const value = Math.max(1, Math.round(peak * share));
    return {
      startAt: `${day}T${String(hour).padStart(2, "0")}:00:00+08:00`,
      label: hour === 0 ? "12 AM" : hour < 12 ? `${hour} AM` : hour === 12 ? "12 PM" : `${hour - 12} PM`,
      averageVisitors: Math.round(value * 0.78),
      peakVisitors: value,
      estimatedUniqueCount: Math.round(value * 2.4),
    };
  });
}

function dailySeries(start: string, end: string, share: number) {
  return Array.from({ length: daysBetween(start, end) }, (_, index) => {
    const day = shiftDay(start, index);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    const weekend = weekday === 0 || weekday === 6 ? 1.28 : 1;
    const peak = Math.round((1380 + ((index * 137) % 290)) * weekend * share);
    return {
      startAt: `${day}T00:00:00+08:00`,
      label: "",
      averageVisitors: Math.round(peak * 0.62),
      peakVisitors: Math.max(1, peak),
      estimatedUniqueCount: Math.round(8500 * weekend * share * (0.92 + ((index * 53) % 17) / 100)),
    };
  });
}

/** The days a visitor-insights request asks for: a preset range or start and end. */
function requestedDays(params: URLSearchParams): [string, string] {
  const range = params.get("range");
  if (range === "7d") return [manilaDay(6), manilaDay(0)];
  if (range === "30d") return [manilaDay(29), manilaDay(0)];
  if (range === "today" || !params.get("start")) return [manilaDay(0), manilaDay(0)];
  return [params.get("start") ?? manilaDay(0), params.get("end") ?? params.get("start") ?? manilaDay(0)];
}

/** Peak Occupancy and Enterprise Details: hourly for one day, daily for longer ranges. */
export function visitorInsightsFor(params: URLSearchParams): VisitorInsights {
  const enterpriseId = params.get("enterpriseId");
  const place = enterpriseId ? placeById.get(enterpriseId) : undefined;
  const [start, end] = requestedDays(params);
  const share = shareOf(enterpriseId);
  const busiest = {
    enterpriseId: "ENT-PACITA",
    enterpriseName: "Pacita Complex Mall",
    barangay: "Pacita I",
    currentVisitors: 642,
    typicalVisitors: 480,
    differencePercent: 34,
    activityLevel: "Busier Than Usual" as const,
  };
  return {
    range: (params.get("range") as VisitorInsights["range"]) ?? null,
    start: params.get("start"),
    end: params.get("end"),
    scopeType: place ? "enterprise" : "city",
    scopeId: place?.id ?? null,
    scopeName: place?.name ?? "San Pedro",
    currentVisitors: place ? place.live : 1586,
    typicalVisitors: place ? null : 1340,
    differencePercent: place ? null : 18,
    comparisonMessage: place ? "" : "About 18% more visitors than a usual Friday at this time.",
    busiestEnterprise: place ? null : busiest,
    busiestPeriodLabel: place ? null : "6 PM",
    series: start === end ? hourlySeries(start, share) : dailySeries(start, end, share),
    unusuallyBusy: place ? [] : [busiest],
    lastUpdatedAt: minutesAgo(1),
  };
}

/** Most Visited: today's five busiest enterprises by camera counts, scaled up for longer ranges. */
export function visitorRankingFor(params: URLSearchParams) {
  const start = params.get("start") ?? manilaDay(0);
  const end = params.get("end") ?? start;
  const days = Math.max(1, Math.min(daysBetween(start, end), 31));
  const ranked = ["ENT-PACITA", "ENT-MARKET", "ENT-PARISH", "ENT-SPORTS", "ENT-GARDENS"].map((id) => placeById.get(id)!);
  return {
    start,
    end,
    reportMonths: [],
    cameraDays: days,
    includesToday: end >= manilaDay(0),
    uncoveredDays: 0,
    enterprises: ranked.map((place) => ({
      enterpriseId: place.id,
      enterpriseName: place.name,
      barangay: place.barangay,
      category: place.attraction.category,
      visitors: days === 1 ? place.uniqueToday : Math.round(place.uniqueToday * days * 0.94),
    })),
  };
}

// ---------- Reports ----------

const reportEnterprises = places.map((place) => ({ id: place.id, name: place.name, category: place.attraction.category, barangay: place.barangay, complianceOwner: place.manager }));

type Submission = { id: string; status: string; day: number; time: string; code: string; unique: number; by: { name: string; position: string | null } | null; notes?: string };

/** November 2026 (due December 10): six sent, the museum and the resort still missing. */
const novemberSubmissions: Submission[] = [
  { id: "ENT-PACITA", status: "Ready to Consolidate", day: 3, time: "09:14", code: "RPT-2026-11-001", unique: 112480, by: { name: "Liza Manalo", position: "Mall operations supervisor" } },
  { id: "ENT-LAKE", status: "Ready to Consolidate", day: 2, time: "15:40", code: "RPT-2026-11-002", unique: 4830, by: { name: "Jose Ramos", position: "Park caretaker" } },
  { id: "ENT-PARISH", status: "Ready to Consolidate", day: 5, time: "10:05", code: "RPT-2026-11-004", unique: 18920, by: null },
  {
    id: "ENT-MARKET",
    status: "Pending Review",
    day: 9,
    time: "16:22",
    code: "RPT-2026-11-005",
    unique: 76310,
    by: { name: "Lorna Dizon", position: "Market administrator" },
    notes: "Two days closed for the drainage works.",
  },
  { id: "ENT-SPORTS", status: "Pending Review", day: 10, time: "11:48", code: "RPT-2026-11-006", unique: 8940, by: { name: "Nora Dizon", position: "Facility coordinator" } },
  { id: "ENT-GARDENS", status: "Pending Review", day: 11, time: "16:40", code: "RPT-2026-11-008", unique: 7615, by: { name: "Rosa Lim", position: null } },
];

function intakeReport(placeId: string, monthIndex: number, year: number, submission: Omit<Submission, "id">): Json {
  const place = placeById.get(placeId)!;
  const submittedAt = `${year}-${String(monthIndex + 2).padStart(2, "0")}-${String(submission.day).padStart(2, "0")}T${submission.time}:00+08:00`;
  return {
    id: `${placeId}-${year}-${monthIndex + 1}`,
    enterpriseId: placeId,
    enterprise: place.name,
    category: place.attraction.category,
    attraction: place.attraction,
    barangay: place.barangay,
    month: MONTHS[monthIndex],
    period: `${MONTHS[monthIndex]} ${year}`,
    submitted: submittedAt,
    submittedAt,
    status: submission.status,
    code: submission.code,
    notes: submission.notes ?? null,
    metrics: { entry: Math.round(submission.unique * 1.21), exit: Math.round(submission.unique * 1.19), unique: submission.unique, peak: String(Math.round(submission.unique / 160)) },
    submittedBy: submission.by,
    submittedByAccount: submission.by ? { accountId: `account-${placeId}`, email: `${placeId.replace("ENT-", "").toLowerCase()}@enterprise.example.test` } : null,
    receivedAt: submittedAt,
    declaration: submission.by ? { version: "2026-12", acknowledgedAt: submittedAt } : null,
    hasSignature: Boolean(submission.by),
  };
}

/** October 2026: every enterprise but the resort sent it, and it was consolidated. */
const octoberReports = places
  .filter((place) => place.id !== "ENT-RESORT")
  .map((place, index) =>
    intakeReport(place.id, 9, 2026, {
      status: "Consolidated",
      day: 3 + index,
      time: "10:00",
      code: `RPT-2026-10-${String(index + 1).padStart(3, "0")}`,
      unique: Math.round(place.uniqueToday * 27.5),
      by: { name: place.manager, position: null },
    }),
  );

export const intakeReports: Json[] = [...novemberSubmissions.map(({ id, ...submission }) => intakeReport(id, 10, 2026, submission)), ...octoberReports];

function intakeMonths() {
  const counts = new Map<string, number>();
  for (const report of intakeReports) counts.set(String(report.period), (counts.get(String(report.period)) ?? 0) + 1);
  return [...counts]
    .map(([period, reportCount]) => {
      const [name, year] = period.split(" ");
      return { period, month: `${year}-${String(MONTHS.indexOf(name) + 1).padStart(2, "0")}`, reportCount };
    })
    .sort((left, right) => right.month.localeCompare(left.month));
}

/** A finalized monthly report (VAR 2M), generated on the 9th of the month after. */
function finalReport(monthIndex: number, year: number, visitors: number, enterprises: number) {
  const code = `${MONTHS[monthIndex].slice(0, 3).toUpperCase()}-${year}`;
  const generated = new Date(Date.UTC(year, monthIndex + 1, 9)).toISOString().slice(0, 10);
  return {
    id: `CON-${code}-0001`,
    title: "Citywide Tourism Aggregation",
    period: `${MONTHS[monthIndex]} ${year}`,
    generatedOn: generated,
    preparedBy: "Maria Santos",
    preparedRole: "Staff Processing Division",
    status: "Finalized",
    enterpriseCount: enterprises,
    enterpriseTotal: 8,
    generatedAt: `${generated}T08:00:00+08:00`,
    updatedAt: `${generated}T08:00:00+08:00`,
    totalEntry: Math.round(visitors * 1.2),
    totalExit: Math.round(visitors * 1.18),
    totalUnique: visitors,
    sources: places.slice(0, enterprises).map((place, index) => ({
      id: `${code}-s${index + 1}`,
      enterpriseProfileId: place.id,
      attractionCode: place.attraction.code,
      enterprise: place.name,
      code: `RPT-${code}-${String(index + 1).padStart(3, "0")}`,
      unique: Math.round(visitors / enterprises),
      entry: null,
      exit: null,
    })),
  };
}

/** March to October 2026, newest first: eight months, so the list runs to a second page. */
export const finalReports = [
  finalReport(9, 2026, 241380, 7),
  finalReport(8, 2026, 228915, 8),
  finalReport(7, 2026, 236702, 8),
  finalReport(6, 2026, 219448, 7),
  finalReport(5, 2026, 252031, 8),
  finalReport(4, 2026, 247860, 8),
  finalReport(3, 2026, 268114, 8),
  finalReport(2, 2026, 201377, 6),
];

// ---------- Activity ----------

const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const log = (entry: Json & { id: string; timestamp: string; action: string; summary: string }): Json => ({
  group: "Login & Security",
  severity: "Info",
  actor: "LGU Admin",
  actorRole: "Admin",
  target: "",
  itDetail: null,
  sourceId: null,
  metadata: null,
  technical: null,
  ...entry,
});

/** December so far, newest first: eleven records, so the activity lists run to three pages. */
export const activityLogs: Json[] = [
  log({
    id: "log-11",
    timestamp: manilaAt(0, "19:05"),
    action: "Login",
    target: adminUser.email,
    summary: "LGU Admin signed in to TANAW.",
    technical: { ipAddress: "10.12.4.33", userAgent: CHROME_ANDROID, sessionId: "ses_41ad8f2c" },
  }),
  log({
    id: "log-10",
    timestamp: manilaAt(0, "18:12"),
    group: "Monitoring",
    severity: "Warning",
    actor: "TANAW",
    actorRole: "System",
    action: "Camera Stopped Counting",
    target: "Riverside Sports Center",
    summary: "The Court Entrance camera at Riverside Sports Center is not counting.",
    itDetail: "Camera: Court Entrance · Error: STREAM_TIMEOUT after 3 retries",
  }),
  log({
    id: "log-09",
    timestamp: manilaAt(0, "16:40"),
    group: "Reports",
    severity: "Success",
    actor: "Sampaguita Gardens",
    actorRole: "Enterprise Account",
    action: "Submit Enterprise Report",
    target: "Sampaguita Gardens",
    summary: "Sampaguita Gardens submitted RPT-2026-11-008 for November 2026.",
    sourceId: "ENT-GARDENS-2026-11",
    metadata: { enterpriseId: "ENT-GARDENS", period: "November 2026", uniqueCount: 7615 },
  }),
  log({
    id: "log-08",
    timestamp: manilaAt(0, "10:20"),
    group: "Requests",
    actor: "Riverside Sports Center",
    actorRole: "Enterprise Account",
    action: "Send Request",
    target: "REQ-000158",
    summary: "Riverside Sports Center sent a request: Court Entrance camera keeps disconnecting.",
    sourceId: "req-158",
    metadata: { requestCode: "REQ-000158", requestGroup: "Desktop app or camera problem" },
  }),
  log({
    id: "log-07",
    timestamp: manilaAt(1, "15:45"),
    group: "Reports",
    severity: "Success",
    actor: "Maria Santos",
    actorRole: "LGU Staff",
    action: "Report Ready to Consolidate",
    target: "San Pedro Apostol Parish",
    summary: "Maria Santos marked RPT-2026-11-004 from San Pedro Apostol Parish as Ready to Consolidate.",
    sourceId: "ENT-PARISH-2026-11",
    metadata: { enterpriseId: "ENT-PARISH", period: "November 2026", remarks: "Totals checked against the gate counts" },
  }),
  log({
    id: "log-06",
    timestamp: manilaAt(1, "09:12"),
    group: "Accounts",
    severity: "Success",
    actor: "Carlo Mendoza",
    actorRole: "IT Personnel",
    action: "Create Enterprise Account",
    target: "Bayan-bayanan Food Park",
    summary: "Carlo Mendoza registered enterprise account Bayan-bayanan Food Park and sent the activation email.",
    metadata: { enterpriseId: "ENT-FOODPARK", barangay: "Bayan-bayanan" },
    technical: { ipAddress: "10.12.4.18", userAgent: null, sessionId: null },
  }),
  log({
    id: "log-05",
    timestamp: manilaAt(3, "11:02"),
    group: "Reports",
    actor: "Maria Santos",
    actorRole: "LGU Staff",
    action: "Notify Enterprise",
    target: "Cuyab Heritage Museum",
    summary: "Maria Santos notified Cuyab Heritage Museum: Please send your November report.",
  }),
  log({
    id: "log-04",
    timestamp: manilaAt(4, "17:30"),
    group: "Requests",
    severity: "Success",
    actor: "Carlo Mendoza",
    actorRole: "IT Personnel",
    action: "Request Resolved",
    target: "REQ-000152",
    summary: "Request resolved: Monthly report will not upload.",
    sourceId: "req-152",
    metadata: { requestCode: "REQ-000152" },
  }),
  log({
    id: "log-03",
    timestamp: manilaAt(6, "08:15"),
    group: "Settings & Maintenance",
    actor: "Ana Reyes",
    actorRole: "IT Personnel",
    action: "Update System Settings",
    target: "TANAW",
    summary: "Ana Reyes updated the system settings.",
  }),
  log({
    id: "log-02",
    timestamp: manilaAt(8, "13:50"),
    actor: "Joy Mercado",
    actorRole: "LGU Staff",
    action: "Password Changed",
    target: "joy.mercado@lgu.example.test",
    summary: "Joy Mercado changed her password.",
  }),
  log({
    id: "log-01",
    timestamp: manilaAt(9, "10:30"),
    group: "Enterprises",
    actor: "Ana Reyes",
    actorRole: "IT Personnel",
    action: "Resend Account Activation",
    target: "Landayan Town Plaza",
    summary: "Ana Reyes resent the activation email to Landayan Town Plaza.",
    metadata: { enterpriseId: "ENT-PLAZA" },
  }),
];

// ---------- Requests ----------

const CARLO = { accountId: "it-carlo", name: "Carlo Mendoza" };
const ANA = { accountId: itUser.id, name: itUser.displayName };

function request(entry: Json & { id: string; code: string; title: string; createdAt: string }): Json {
  return {
    group: "Desktop app or camera problem",
    description: "",
    status: "In Progress",
    enterpriseId: null,
    enterpriseName: null,
    requesterName: "Front desk",
    requesterEmail: null,
    affectedArea: null,
    camera: null,
    attachments: [],
    accountChange: null,
    closedAt: null,
    handledBy: null,
    handledAt: null,
    seenByIt: false,
    unread: false,
    updated: false,
    updatedAt: entry.createdAt,
    ...entry,
  };
}

/** Seven open requests and one resolved: the open list runs to a second page of five. */
export const requests: Json[] = [
  request({
    id: "req-158",
    code: "REQ-000158",
    title: "Court Entrance camera keeps disconnecting",
    description: "The Court Entrance camera drops off every few minutes since this morning, so the evening games are not counted.",
    enterpriseId: "ENT-SPORTS",
    enterpriseName: "Riverside Sports Center",
    requesterName: "Nora Dizon",
    affectedArea: "Court Entrance",
    camera: "Court Entrance",
    createdAt: manilaAt(0, "10:20"),
    updatedAt: manilaAt(0, "11:05"),
    handledBy: CARLO,
    handledAt: manilaAt(0, "11:05"),
    seenByIt: true,
    unread: true,
  }),
  request({
    id: "req-157",
    code: "REQ-000157",
    group: "Account change",
    title: "Change of contact number",
    description: "Sampaguita Gardens asked to change its contact number to 09181234567.",
    enterpriseId: "ENT-GARDENS",
    enterpriseName: "Sampaguita Gardens",
    requesterName: "Rosa Lim",
    accountChange: { field: "contactNumber", label: "Contact number", currentValue: "09171230105", requestedValue: "09181234567", verification: null, canApprove: true },
    createdAt: manilaAt(0, "08:05"),
    seenByIt: true,
    updated: true,
  }),
  request({
    id: "req-156",
    code: "REQ-000156",
    group: "Report problem",
    title: "Visitor count looks too low on Saturdays",
    description: "Our Saturday totals in the November report are about half of what the guards counted.",
    enterpriseId: "ENT-MARKET",
    enterpriseName: "San Pedro Public Market",
    requesterName: "Lorna Dizon",
    createdAt: manilaAt(1, "16:30"),
    unread: true,
  }),
  request({
    id: "req-155",
    code: "REQ-000155",
    group: "Sign-in help",
    title: "Sign-in code never arrives",
    description: "I asked for a sign-in code three times but no email came.",
    requesterName: "Joy Villanueva",
    requesterEmail: "joy.villanueva@example.test",
    createdAt: manilaAt(1, "09:40"),
  }),
  request({
    id: "req-154",
    code: "REQ-000154",
    title: "Reception camera shows a black picture",
    description: "The Reception camera turned black after the brownout on Tuesday.",
    enterpriseId: "ENT-RESORT",
    enterpriseName: "Laguna Lakeside Resort",
    requesterName: "Carmela Reyes",
    camera: "Reception",
    createdAt: manilaAt(2, "14:10"),
    updatedAt: manilaAt(1, "10:00"),
    handledBy: ANA,
    handledAt: manilaAt(1, "10:00"),
    seenByIt: true,
  }),
  request({
    id: "req-153",
    code: "REQ-000153",
    group: "Account change",
    title: "Change of enterprise name",
    description: "Tagumpay Lakeside Park asked to change its enterprise name.",
    enterpriseId: "ENT-LAKE",
    enterpriseName: "Tagumpay Lakeside Park",
    requesterName: "Jose Ramos",
    accountChange: {
      field: "enterpriseName",
      label: "Enterprise name",
      currentValue: "Tagumpay Lakeside Park",
      requestedValue: "Tagumpay Lakeside Park and Boardwalk",
      verification: null,
      canApprove: true,
    },
    createdAt: manilaAt(3, "13:25"),
  }),
  request({
    id: "req-152",
    code: "REQ-000152",
    group: "Report problem",
    title: "Monthly report will not upload",
    description: "The desktop app says the November report failed to send.",
    status: "Resolved",
    enterpriseId: "ENT-MUSEUM",
    enterpriseName: "Cuyab Heritage Museum",
    requesterName: "Ben Tan",
    createdAt: manilaAt(4, "09:00"),
    updatedAt: manilaAt(4, "17:30"),
    closedAt: manilaAt(4, "17:30"),
    handledBy: CARLO,
    handledAt: manilaAt(4, "10:15"),
    seenByIt: true,
  }),
  request({
    id: "req-151",
    code: "REQ-000151",
    group: "Other",
    title: "Add a second entrance camera",
    description: "We opened the east wing and would like a camera at its entrance too.",
    enterpriseId: "ENT-PACITA",
    enterpriseName: "Pacita Complex Mall",
    requesterName: "Liza Manalo",
    createdAt: manilaAt(7, "11:45"),
    seenByIt: true,
  }),
];

const requestMessages: Record<string, Json[]> = {
  "req-158": [
    {
      id: "m-158-1",
      requestId: "req-158",
      authorId: CARLO.accountId,
      authorName: CARLO.name,
      authorRole: "it",
      kind: "status",
      message: "Carlo Mendoza started on it.",
      createdAt: manilaAt(0, "11:05"),
    },
    {
      id: "m-158-2",
      requestId: "req-158",
      authorId: CARLO.accountId,
      authorName: CARLO.name,
      authorRole: "it",
      kind: "message",
      message: "Checking the camera feed now. Please keep the desktop app open.",
      createdAt: manilaAt(0, "11:07"),
    },
  ],
};

/** The Manage an enterprise Connection tab: today's hours for each camera. */
function healthToday(enterpriseId: string) {
  const place = placeById.get(enterpriseId);
  const [open, close] = [Number(place?.hours.open.slice(0, 2) ?? 6), Number(place?.hours.close.slice(0, 2) ?? 18)];
  const hours = Array.from({ length: close - open }, (_, index) => open + index);
  return {
    date: manilaDay(0),
    openFrom: place?.hours.open ?? "06:00",
    openTo: place?.hours.close ?? "18:00",
    hours,
    cameras: (place?.cameras ?? []).map((camera, index) => ({
      id: `${enterpriseId}-cam-${index + 1}`,
      name: camera.name,
      brand: camera.brand,
      dropCount: camera.status === "error" ? 7 : 0,
      note: camera.status === "error" ? "Dropped out 7 times since 10 AM." : "No problems today.",
      slots: hours.map((hour) => ({ hour, state: hour > 19 ? "future" : camera.status === "error" && hour >= 18 ? "down" : camera.status === "error" && hour >= 10 ? "gaps" : "counting" })),
    })),
  };
}

// ---------- LGU personnel, email and settings ----------

function lguAccount(id: string, overrides: Json): Json {
  return {
    id,
    email: `${id}@lgu.example.test`,
    phone: null,
    firstName: null,
    lastName: null,
    enterpriseName: null,
    category: null,
    managerName: null,
    barangay: null,
    address: null,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId: null,
    gatewayStatus: null,
    role: "staff",
    title: "LGU Staff",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    hasDisplayImage: false,
    displayImageVersion: null,
    profileChangeRequests: [],
    createdAt: "2026-02-02T01:00:00Z",
    lastLoginAt: null,
    invitation: null,
    deactivatedAt: null,
    deactivatedByName: null,
    ...overrides,
  };
}

const person = (id: string, firstName: string, lastName: string, overrides: Json = {}) =>
  lguAccount(id, { firstName, lastName, displayName: `${firstName} ${lastName}`, email: `${firstName}.${lastName}`.toLowerCase().replace(/\s+/g, "") + "@lgu.example.test", ...overrides });

/** Seven people: the IT team, the Admin and the Staff, with one invitation expired and one account turned off. */
export const lguAccounts: Json[] = [
  person(itUser.id, "Ana", "Reyes", { role: "it", title: "IT Personnel", isProtectedDefault: true, lastLoginAt: manilaAt(0, "08:02") }),
  person("it-carlo", "Carlo", "Mendoza", {
    role: "it",
    title: "IT Personnel",
    lastLoginAt: manilaAt(0, "10:58"),
    profileChangeRequests: [
      {
        type: "businessEmail",
        label: "Business email",
        requestedValue: "carlo.mendoza@sanpedro.example.test",
        requestedAt: manilaAt(1, "14:00"),
        requestId: "change-carlo",
        status: "verified",
        isVerified: true,
        canApprove: true,
        expiresAt: null,
        requestedByName: "Carlo Mendoza",
        requestedByAccountId: "it-carlo",
      },
    ],
  }),
  person("admin-lea", "Lea", "Villanueva", { role: "admin", title: "Admin", lastLoginAt: manilaAt(0, "19:05") }),
  person(staffUser.id, "Maria", "Santos", { lastLoginAt: manilaAt(0, "15:31") }),
  person("staff-jose", "Jose", "Cruz", { lastLoginAt: manilaAt(2, "09:47") }),
  person("staff-grace", "Grace", "Bautista", { isActivated: false, invitation: { sentAt: manilaAt(5, "10:00"), expiresAt: manilaAt(4, "10:00"), expired: true } }),
  person("staff-paolo", "Paolo", "Santos", { status: "inactive", lastLoginAt: "2026-10-30T02:00:00Z", deactivatedAt: "2026-10-31T03:00:00Z", deactivatedByName: "Carlo Mendoza" }),
];

const email = (entry: Json & { id: string; recipient: string; purpose: string; status: string; createdAt: string }): Json => ({
  provider: "brevo",
  attemptCount: 1,
  maxAttempts: 5,
  manualRetryCount: 0,
  nextAttemptAt: null,
  providerMessageId: null,
  errorCode: null,
  failureReason: null,
  outcomeUncertain: false,
  canRetry: false,
  acceptedAt: entry.status === "accepted" ? entry.createdAt : null,
  accountId: null,
  recipientName: null,
  recipientRole: null,
  ...entry,
});

/** Seven emails from the last week: one bounced, one still queued. */
export const emailDeliveries: Json[] = [
  email({
    id: "mail-7",
    recipient: "sports@enterprise.example.test",
    purpose: "request_reply",
    status: "accepted",
    createdAt: manilaAt(0, "11:07"),
    recipientName: "Riverside Sports Center",
    recipientRole: "Enterprise Account",
  }),
  email({
    id: "mail-6",
    recipient: "foodpark@enterprise.example.test",
    purpose: "account_activation",
    status: "accepted",
    createdAt: manilaAt(1, "09:12"),
    recipientName: "Bayan-bayanan Food Park",
    recipientRole: "Enterprise Account",
  }),
  email({
    id: "mail-5",
    recipient: "plaza@enterprise.example.test",
    purpose: "account_activation",
    status: "terminal_failed",
    failureReason: "The mailbox is full",
    canRetry: true,
    createdAt: manilaAt(2, "10:30"),
    recipientName: "Landayan Town Plaza",
    recipientRole: "Enterprise Account",
  }),
  email({
    id: "mail-4",
    recipient: "grace.bautista@lgu.example.test",
    purpose: "account_activation",
    status: "queued",
    createdAt: manilaAt(5, "10:00"),
    recipientName: "Grace Bautista",
    recipientRole: "LGU Staff",
  }),
  email({ id: "mail-3", recipient: "joy.mercado@lgu.example.test", purpose: "password_reset", status: "accepted", createdAt: manilaAt(5, "13:48") }),
  email({
    id: "mail-2",
    recipient: "museum@enterprise.example.test",
    purpose: "request_reply",
    status: "accepted",
    createdAt: manilaAt(4, "17:31"),
    recipientName: "Cuyab Heritage Museum",
    recipientRole: "Enterprise Account",
  }),
  email({ id: "mail-1", recipient: "jose.cruz@lgu.example.test", purpose: "password_reset", status: "accepted", createdAt: manilaAt(6, "08:20") }),
];

const systemSettings = {
  values: {
    "security.loginAttemptLimit": 5,
    "security.loginLockMinutes": 15,
    "monitoring.cameraWaitMinutes": 15,
    "logs.retentionDays": 180,
    "display.dateFormat": "MMM d, yyyy",
    "display.timeFormat": "12-hour",
  },
  updatedBy: "Ana Reyes",
  updatedAt: manilaAt(6, "08:15"),
};

const telemetrySummary = {
  enterpriseCount: 8,
  enterpriseTotal: 10,
  generatedAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  onlineGateways: 6,
  delayedGateways: 1,
  offlineGateways: 1,
  totalCurrentOccupancy: 1244,
  totalEntries: 10688,
  totalExits: 9444,
  totalUniqueCount: 8501,
  activeReports: 6,
  pendingReports: 3,
  lastSyncAt: minutesAgo(1),
};

const sessions = {
  sessions: [
    { id: "ses-current", clientKind: "browser", current: true, deviceType: "mobile", browserName: "Chrome", osName: "Android", signedInAt: manilaAt(0, "08:02"), lastActiveAt: NOW.toISOString() },
    { id: "ses-office", clientKind: "browser", current: false, deviceType: "desktop", browserName: "Edge", osName: "Windows", signedInAt: manilaAt(1, "08:10"), lastActiveAt: manilaAt(1, "17:22") },
    { id: "ses-tablet", clientKind: "browser", current: false, deviceType: "tablet", browserName: "Safari", osName: "iPadOS", signedInAt: manilaAt(6, "19:40"), lastActiveAt: manilaAt(5, "21:05") },
  ],
};

// ---------- Notifications ----------

function notification(entry: Json & { id: string; title: string; message: string; createdAt: string }, role: PortalRole): Json {
  return {
    recipientAccountId: usersByRole[role].id,
    recipientRole: role,
    recipientEnterpriseId: null,
    type: entry.title,
    severity: "Info",
    sourceType: "enterprise.report",
    sourceId: null,
    targetId: null,
    targetPeriod: "November 2026",
    createdBy: null,
    readAt: null,
    ...entry,
  };
}

const reportSubmitted = (place: string, code: string, reportId: string, createdAt: string, read = false) =>
  notification(
    {
      id: `n-${reportId}`,
      title: "Enterprise Report Submitted",
      message: `${place} submitted ${code} for November 2026.`,
      sourceId: reportId,
      targetId: reportId,
      createdBy: place,
      createdAt,
      readAt: read ? createdAt : null,
    },
    "staff",
  );

export const notificationsByRole: Record<PortalRole, Json[]> = {
  admin: [],
  staff: [
    reportSubmitted("Sampaguita Gardens", "RPT-2026-11-008", "ENT-GARDENS-2026-11", manilaAt(0, "16:40")),
    notification(
      {
        id: "n-overdue",
        title: "Reports Overdue",
        type: "Reports Overdue",
        severity: "Warning",
        sourceType: "report.deadline",
        message: "2 enterprises have not sent their November 2026 report. It was due December 10.",
        createdAt: manilaAt(0, "08:00"),
      },
      "staff",
    ),
    reportSubmitted("Riverside Sports Center", "RPT-2026-11-006", "ENT-SPORTS-2026-11", manilaAt(1, "11:48")),
    reportSubmitted("San Pedro Public Market", "RPT-2026-11-005", "ENT-MARKET-2026-11", manilaAt(2, "16:22"), true),
    reportSubmitted("San Pedro Apostol Parish", "RPT-2026-11-004", "ENT-PARISH-2026-11", manilaAt(6, "10:05"), true),
    reportSubmitted("Pacita Complex Mall", "RPT-2026-11-001", "ENT-PACITA-2026-11", manilaAt(8, "09:14"), true),
    reportSubmitted("Tagumpay Lakeside Park", "RPT-2026-11-002", "ENT-LAKE-2026-11", manilaAt(9, "15:40"), true),
  ],
  it: [
    notification(
      {
        id: "n-it-158",
        title: "New Request",
        type: "Request Created",
        sourceType: "request",
        sourceId: "req-158",
        targetId: "req-158",
        targetPeriod: null,
        message: "Riverside Sports Center sent REQ-000158: Court Entrance camera keeps disconnecting.",
        createdBy: "Riverside Sports Center",
        createdAt: manilaAt(0, "10:20"),
      },
      "it",
    ),
    notification(
      {
        id: "n-it-156",
        title: "New Request",
        type: "Request Created",
        sourceType: "request",
        sourceId: "req-156",
        targetId: "req-156",
        targetPeriod: null,
        message: "San Pedro Public Market sent REQ-000156: Visitor count looks too low on Saturdays.",
        createdBy: "San Pedro Public Market",
        createdAt: manilaAt(1, "16:30"),
      },
      "it",
    ),
  ],
};

// ---------- The API ----------

const SESSION_PATHS = ["/auth/login", "/auth/session", "/auth/me", "/auth/preferences"];

/** GET answers by path; anything else the portal asks for gets an empty list. */
function answerGet(role: PortalRole, path: string, params: URLSearchParams): unknown {
  const limit = Number(params.get("limit") ?? 0);
  const limited = <T>(items: T[]) => (limit > 0 ? items.slice(0, limit) : items);
  const tail = (prefix: string) => decodeURIComponent(path.slice(path.indexOf(prefix) + prefix.length));
  let match: RegExpExecArray | null;

  if (path.endsWith("/auth/system-settings")) return systemSettings;
  if (path.endsWith("/auth/system-notice")) return { message: null, startsAt: null, endsAt: null };
  if (path.endsWith("/auth/sessions")) return sessions;
  if (path.endsWith("/operational/telemetry/summary")) return telemetrySummary;
  if (path.endsWith("/operational/map-enterprises")) return mapEnterprises;
  if (path.endsWith("/operational/visitor-insights/ranking")) return visitorRankingFor(params);
  if (path.endsWith("/operational/visitor-insights")) return visitorInsightsFor(params);
  if (path.endsWith("/operational/alerts")) return liveAlerts;
  if (path.endsWith("/operational/notifications")) return notificationsByRole[role];
  if (path.endsWith("/operational/requests")) return limited(requests);
  if ((match = /\/operational\/requests\/([^/]+)$/.exec(path))) {
    const id = decodeURIComponent(match[1]);
    const found = requests.find((item) => item.id === id);
    return found ? { ...found, messages: requestMessages[id] ?? [] } : null;
  }
  if (path.endsWith("/operational/enterprise-health")) return enterpriseHealth;
  if ((match = /\/operational\/enterprise-health\/([^/]+)\/today$/.exec(path))) return healthToday(decodeURIComponent(match[1]));
  if ((match = /\/operational\/enterprise-health\/([^/]+)$/.exec(path))) {
    const reference = decodeURIComponent(match[1]);
    return enterpriseHealth.find((item) => item.enterpriseId === reference || item.accountId === reference) ?? null;
  }
  if (path.endsWith("/operational/reports/enterprises")) return reportEnterprises;
  if (path.endsWith("/operational/reports/intake/months")) return intakeMonths();
  if (path.endsWith("/operational/reports/intake")) {
    const period = params.get("period");
    return period ? intakeReports.filter((report) => report.period === period) : intakeReports;
  }
  if (path.endsWith("/operational/reports/final")) return finalReports;
  if (path.endsWith("/activity-logs/cleanup")) return { lastRunAt: manilaAt(1, "02:00"), deletedCount: 312, retentionDays: 180 };
  if (path.endsWith("/activity-logs")) return limited(activityLogs);
  if (path.endsWith("/accounts/enterprises")) return enterpriseAccounts;
  if ((match = /\/accounts\/enterprises\/([^/]+)\/closures$/.exec(path))) return closures[decodeURIComponent(match[1])] ?? [];
  if (path.includes("/accounts/enterprises/")) {
    const reference = tail("/accounts/enterprises/");
    return enterpriseAccounts.find((item) => item.id === reference || item.enterpriseId === reference) ?? null;
  }
  if (path.endsWith("/accounts/lgu")) return lguAccounts;
  if (path.endsWith("/mail/deliveries")) return emailDeliveries;
  return [];
}

function answer(route: Route, role: PortalRole) {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname.replace(/\/+$/, "");
  // The session endpoints belong to mockPortalSession, registered separately.
  if (SESSION_PATHS.some((endpoint) => path.endsWith(endpoint))) return route.fallback();
  if (request.method() !== "GET") return route.fulfill(json(path.endsWith("/requests/read") ? { readCount: 0 } : {}));
  const body = answerGet(role, path, url.searchParams);
  return route.fulfill(body === null ? json({ detail: "Not found." }, 404) : json(body));
}

/**
 * Answers every API call the portal makes for `role` from the fixtures above. The four session
 * endpoints fall through to mockPortalSession, so register that too (before or after this).
 * The live-updates socket is answered as well: left unanswered, it shows "Reconnecting" over the page.
 */
export async function routeMobileApi(page: Page, role: PortalRole) {
  await page.route(
    (url) => url.origin === API_ORIGIN,
    (route) => answer(route, role),
  );
  await page.routeWebSocket(/\/realtime\/ws$/, (socket) => {
    socket.onMessage((message) => {
      if (typeof message === "string" && message.includes('"auth"')) socket.send(JSON.stringify({ type: "realtime.ready", heartbeat_seconds: 30 }));
    });
  });
}
