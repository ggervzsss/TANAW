import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  DEFAULT_SORT,
  SORT_COLUMNS,
  buildEnterpriseRows,
  camerasSubline,
  distinctValues,
  filterEnterpriseRows,
  filtersFromParams,
  hasActiveFilters,
  pageFromParams,
  paramsFromFilters,
  resultLine,
  sortEnterpriseRows,
  sortFromParams,
  summarizeEnterprises,
} from "@/features/admin-enterprises/model/enterpriseDirectory";
import { pageOf, pageSummary } from "@/shared/ui-kit/lib/tableView";
import type { AccountSummary, MapEnterprise } from "@/shared/types";

const now = new Date(2026, 10, 24, 15, 30);

function mapEnterprise(id: string, name: string, overrides: Partial<MapEnterprise> = {}, cameras = { configured: 2, healthy: 2 }): MapEnterprise {
  return {
    id,
    name,
    barangay: "Poblacion",
    category: "Parks",
    fullAddress: "Address not provided",
    lat: 14.3,
    lng: 121.0,
    totalLiveOccupancy: 5,
    estimatedUniqueCount: 40,
    monitoringStatus: "Fully Monitoring",
    occupancyStatus: "Normal",
    gatewayStatus: "Connected",
    lastSync: new Date(2026, 10, 24, 15, 29).toISOString(),
    cameraMonitoring: {
      status: cameras.healthy === cameras.configured ? "running" : "partial",
      configuredCameraCount: cameras.configured,
      activeCameraCount: cameras.healthy,
      healthyCameraCount: cameras.healthy,
      startingCameraCount: 0,
      stoppedCameraCount: 0,
      errorCameraCount: cameras.configured - cameras.healthy,
    },
    ...overrides,
  };
}

function account(enterpriseId: string, overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: `account-${enterpriseId}`,
    email: `${enterpriseId}@example.test`,
    phone: null,
    firstName: null,
    lastName: null,
    enterpriseName: `Account ${enterpriseId}`,
    category: "Sports Complex",
    attraction: { code: "405", typeCode: "4", type: "Sports and Recreational Facilities", category: "Sports Complex", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD412" },
    attractionDescription: null,
    managerName: null,
    barangay: "Pacita I",
    address: "Pacita Avenue, San Pedro, Laguna",
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId,
    gatewayStatus: null,
    buildingCapacity: 100,
    displayName: `Account ${enterpriseId}`,
    role: "enterprise",
    title: "Enterprise",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    profileChangeRequests: [],
    createdAt: "2025-01-15T08:00:00+08:00",
    lastLoginAt: null,
    ...overrides,
  };
}

const map = [
  mapEnterprise("ENT-PLAZA", "City Plaza"),
  mapEnterprise("ENT-SPORTS", "Pacita Sports Complex", { barangay: "Pacita I", category: "Sports Complex", gatewayStatus: "Offline", monitoringStatus: "Offline" }),
  mapEnterprise("ENT-MUSEUM", "museo ng San Pedro", { barangay: "San Antonio", category: "Museum" }, { configured: 3, healthy: 2 }),
];
const accounts = [
  account("ENT-SPORTS"),
  account("ENT-NOMAP", { enterpriseName: "Riverside Market", category: "Open Air Market, Traditional Market Area", attraction: { code: "502", typeCode: "5", type: "Shopping", category: "Open Air Market, Traditional Market Area", portfolioCategory: "Cultural Tourism", ntdpCode: "TD214" }, barangay: null }),
  account("ENT-INACTIVE", { status: "inactive" }),
  account("ENT-PENDING", { isActivated: false }),
];

const rows = buildEnterpriseRows(map, accounts, now);
const byId = (id: string) => rows.find((row) => row.id === id)!;

describe("joining monitoring data with accounts", () => {
  it("lists monitored enterprises plus active accounts missing from the map", () => {
    expect(rows.map((row) => row.id)).toEqual(["ENT-PLAZA", "ENT-SPORTS", "ENT-MUSEUM", "ENT-NOMAP"]);
  });

  it("takes the classification and address from the account", () => {
    expect(byId("ENT-SPORTS")).toMatchObject({
      attractionCode: "405",
      attractionCategory: "Sports Complex",
      attractionType: "Sports and Recreational Facilities",
      portfolio: "Leisure and Entertainment Tourism",
      address: "Pacita Avenue, San Pedro, Laguna",
      registeredAt: "2025-01-15T08:00:00+08:00",
    });
  });

  it("falls back to the catalog entry for the monitoring list's category when no account matches", () => {
    expect(byId("ENT-PLAZA")).toMatchObject({ attractionCode: "411", attractionCategory: "Parks", attractionType: "Sports and Recreational Facilities", address: null });
  });

  it("carries the account id and its logo version, so the details page can load the logo", () => {
    const withLogo = buildEnterpriseRows(map, [account("ENT-SPORTS", { hasDisplayImage: true, displayImageVersion: "0123456789abcdef" })], now);

    expect(withLogo.find((row) => row.id === "ENT-SPORTS")).toMatchObject({ accountId: "account-ENT-SPORTS", hasDisplayImage: true, displayImageVersion: "0123456789abcdef" });
    expect(byId("ENT-SPORTS")).toMatchObject({ accountId: "account-ENT-SPORTS", hasDisplayImage: false, displayImageVersion: null });
  });

  it("has no logo without an account, or when the account names no logo version", () => {
    const rowsWithoutVersion = buildEnterpriseRows(map, [account("ENT-SPORTS", { hasDisplayImage: true, displayImageVersion: null })], now);

    expect(byId("ENT-PLAZA")).toMatchObject({ accountId: null, hasDisplayImage: false, displayImageVersion: null });
    expect(rowsWithoutVersion.find((row) => row.id === "ENT-SPORTS")).toMatchObject({ hasDisplayImage: false, displayImageVersion: null });
  });

  it("shows an account-only enterprise with unknown camera status", () => {
    expect(byId("ENT-NOMAP")).toMatchObject({ name: "Riverside Market", barangay: "Unassigned", attractionType: "Shopping" });
    expect(byId("ENT-NOMAP").camera.state).toBe("unknown");
  });
});

describe("figures", () => {
  it("counts cameras and enterprises that need attention", () => {
    const summary = summarizeEnterprises(rows);
    expect(summary).toEqual({ enterprises: 4, cameras: 7, running: 4, notReporting: 3, attention: 2 });
    expect(camerasSubline(summary)).toBe("4 running right now, 3 not reporting");
    expect(camerasSubline(summarizeEnterprises([]))).toBe("No cameras reported yet");
  });
});

describe("filters", () => {
  it("searches name, barangay, category and code, word by word", () => {
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, search: "pacita sports" }).map((row) => row.id)).toEqual(["ENT-SPORTS"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, search: "502" }).map((row) => row.id)).toEqual(["ENT-NOMAP"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, search: "san antonio" }).map((row) => row.id)).toEqual(["ENT-MUSEUM"]);
  });

  it("filters by barangay, attraction type, attraction category and camera status", () => {
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, barangay: "Pacita I" }).map((row) => row.id)).toEqual(["ENT-SPORTS"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, attractionType: "Sports and Recreational Facilities" }).map((row) => row.id)).toEqual(["ENT-PLAZA", "ENT-SPORTS"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, attractionCategory: "Museum" }).map((row) => row.id)).toEqual(["ENT-MUSEUM"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, camera: "offline" }).map((row) => row.id)).toEqual(["ENT-SPORTS"]);
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, camera: "ok" }).map((row) => row.id)).toEqual(["ENT-PLAZA"]);
  });

  it("keeps only enterprises with a camera issue or no connection under Needs attention", () => {
    expect(filterEnterpriseRows(rows, { ...DEFAULT_FILTERS, attention: true }).map((row) => row.id)).toEqual(["ENT-SPORTS", "ENT-MUSEUM"]);
  });

  it("words the result line", () => {
    expect(resultLine(4, 4, DEFAULT_FILTERS)).toBe("4 enterprises found");
    expect(resultLine(2, 4, { ...DEFAULT_FILTERS, attention: true })).toBe("2 of 4 enterprises need attention");
    expect(resultLine(1, 4, { ...DEFAULT_FILTERS, attention: true })).toBe("1 of 4 enterprises needs attention");
    expect(resultLine(1, 4, { ...DEFAULT_FILTERS, barangay: "Pacita I" })).toBe("1 of 4 enterprises found");
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
  });

  it("offers distinct dropdown values with Unassigned last", () => {
    expect(distinctValues(rows, (row) => row.barangay)).toEqual(["Pacita I", "Poblacion", "San Antonio", "Unassigned"]);
  });

  it("round-trips filters through the URL", () => {
    const filters = { ...DEFAULT_FILTERS, search: "plaza", barangay: "Poblacion", attractionType: "Shopping", attractionCategory: "Parks", camera: "issue" as const, attention: true };
    const params = paramsFromFilters(filters, { sort: { key: "barangay", direction: "descending" }, page: 2 });
    expect(params.toString()).toBe("q=plaza&barangay=Poblacion&type=Shopping&category=Parks&camera=issue&attention=1&sort=barangay&dir=desc&page=2");
    expect(filtersFromParams(params)).toEqual(filters);
    expect(sortFromParams(params)).toEqual({ key: "barangay", direction: "descending" });
    expect(pageFromParams(params)).toBe(2);
    expect(filtersFromParams(new URLSearchParams("camera=bogus")).camera).toBe("all");
    expect(paramsFromFilters(DEFAULT_FILTERS).toString()).toBe("");
  });
});

describe("sorting and paging", () => {
  const names = (sorted: ReturnType<typeof sortEnterpriseRows>) => sorted.map((row) => row.name);

  it("opens by name, A to Z, ignoring case", () => {
    expect(names(sortEnterpriseRows(rows))).toEqual(["City Plaza", "museo ng San Pedro", "Pacita Sports Complex", "Riverside Market"]);
    expect(names(sortEnterpriseRows(rows, { key: "name", direction: "descending" }))).toEqual(["Riverside Market", "Pacita Sports Complex", "museo ng San Pedro", "City Plaza"]);
  });

  it("sorts every data column either way, with nothing on record last both ways", () => {
    // Riverside Market has no barangay ("Unassigned") and no camera status, so it stays at the end.
    expect(names(sortEnterpriseRows(rows, { key: "barangay", direction: "ascending" }))).toEqual(["Pacita Sports Complex", "City Plaza", "museo ng San Pedro", "Riverside Market"]);
    expect(names(sortEnterpriseRows(rows, { key: "barangay", direction: "descending" }))).toEqual(["museo ng San Pedro", "City Plaza", "Pacita Sports Complex", "Riverside Market"]);
    expect(sortEnterpriseRows(rows, { key: "code", direction: "ascending" }).map((row) => row.attractionCode)).toEqual(["205", "405", "411", "502"]);
    expect(sortEnterpriseRows(rows, { key: "code", direction: "descending" }).map((row) => row.attractionCode)).toEqual(["502", "411", "405", "205"]);
    expect(sortEnterpriseRows(rows, { key: "category", direction: "ascending" }).map((row) => row.attractionCategory)).toEqual(["Museum", "Open Air Market, Traditional Market Area", "Parks", "Sports Complex"]);
  });

  it("sorts cameras by what needs attention most: no connection, a camera issue, none set up, then monitoring", () => {
    const withUnconfigured = buildEnterpriseRows([...map, mapEnterprise("ENT-PARK", "Linear Park", {}, { configured: 0, healthy: 0 })], accounts, now);
    const states = (sorted: ReturnType<typeof sortEnterpriseRows>) => sorted.map((row) => row.camera.state);
    expect(states(sortEnterpriseRows(withUnconfigured, { key: "cameras", direction: "ascending" }))).toEqual(["offline", "issue", "unconfigured", "ok", "unknown"]);
    expect(states(sortEnterpriseRows(withUnconfigured, { key: "cameras", direction: "descending" }))).toEqual(["ok", "unconfigured", "issue", "offline", "unknown"]);
  });

  it("keeps rows that tie on a column in name order, whichever way the column runs", () => {
    const tied = buildEnterpriseRows([mapEnterprise("ENT-Z", "Zapote Park"), mapEnterprise("ENT-A", "Alon Park"), mapEnterprise("ENT-M", "Magsaysay Park", { barangay: "Landayan" })], [], now);
    expect(names(sortEnterpriseRows(tied, { key: "barangay", direction: "ascending" }))).toEqual(["Magsaysay Park", "Alon Park", "Zapote Park"]);
    expect(names(sortEnterpriseRows(tied, { key: "barangay", direction: "descending" }))).toEqual(["Alon Park", "Zapote Park", "Magsaysay Park"]);
  });

  it("reads the sort from the address, keeping old ?sort=desc links as names Z to A", () => {
    expect(sortFromParams(new URLSearchParams(""))).toEqual(DEFAULT_SORT);
    expect(sortFromParams(new URLSearchParams("sort=cameras"))).toEqual({ key: "cameras", direction: "ascending" });
    expect(sortFromParams(new URLSearchParams("sort=code&dir=desc"))).toEqual({ key: "code", direction: "descending" });
    expect(sortFromParams(new URLSearchParams("sort=desc"))).toEqual({ key: "name", direction: "descending" });
    expect(sortFromParams(new URLSearchParams("sort=bogus&dir=sideways"))).toEqual(DEFAULT_SORT);
  });

  it("writes only a sort that differs from names A to Z", () => {
    expect(paramsFromFilters(DEFAULT_FILTERS, { sort: DEFAULT_SORT, page: 1 }).toString()).toBe("");
    expect(paramsFromFilters(DEFAULT_FILTERS, { sort: { key: "name", direction: "descending" } }).toString()).toBe("sort=name&dir=desc");
    expect(paramsFromFilters(DEFAULT_FILTERS, { sort: { key: "category", direction: "ascending" } }).toString()).toBe("sort=category");
    for (const [key] of SORT_COLUMNS) {
      const sort = { key, direction: "descending" as const };
      expect(sortFromParams(paramsFromFilters(DEFAULT_FILTERS, { sort }))).toEqual(sort);
    }
  });

  it("reads the page from the address, starting at 1", () => {
    expect(pageFromParams(new URLSearchParams(""))).toBe(1);
    expect(pageFromParams(new URLSearchParams("page=3"))).toBe(3);
    expect(pageFromParams(new URLSearchParams("page=0"))).toBe(1);
    expect(pageFromParams(new URLSearchParams("page=many"))).toBe(1);
  });

  it("shows five enterprises a page after sorting the whole list", () => {
    const many = buildEnterpriseRows(
      Array.from({ length: 12 }, (_, index) => mapEnterprise(`ENT-${index + 1}`, `Enterprise ${index + 1}`)),
      [],
      now,
    );
    const second = pageOf(sortEnterpriseRows(many, { key: "name", direction: "descending" }), 2);
    expect(second.rows.map((row) => row.name)).toEqual(["Enterprise 7", "Enterprise 6", "Enterprise 5", "Enterprise 4", "Enterprise 3"]);
    expect(pageSummary(second, ["enterprise", "enterprises"])).toBe("Showing 6–10 of 12 enterprises");
    expect(pageSummary(pageOf(sortEnterpriseRows(rows), 1), ["enterprise", "enterprises"])).toBe("Showing 4 enterprises");
  });
});
