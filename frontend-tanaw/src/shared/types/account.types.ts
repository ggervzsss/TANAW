import type { ApiSchemas } from "@/contracts/api";

export type ProfileChangeRequestType = "businessEmail" | "contactNumber" | "enterpriseName";

export type AccountProfileChangeRequest = {
  type: ProfileChangeRequestType;
  label: string;
  requestedValue: string;
  requestedAt: string | null;
  requestId: string | null;
  status: "pending_verification" | "verified" | "pending_review" | "expired";
  isVerified: boolean;
  canApprove: boolean;
  expiresAt: string | null;
  /** Who asked for the change, when TANAW knows. */
  requestedByName?: string | null;
  requestedByAccountId?: string | null;
};

export type AccountSummary = {
  id: string;
  email: string;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  enterpriseName: string | null;
  category: string | null;
  attraction?: ApiSchemas["AttractionClassification"] | null;
  attractionDescription?: string | null;
  managerName: string | null;
  barangay: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  locationUpdatedAt: string | null;
  enterpriseId: string | null;
  gatewayStatus: string | null;
  buildingCapacity: number;
  /** Per-day opening hours, entered by IT at account creation. */
  openingHours?: ApiSchemas["OpeningHours"] | null;
  displayName: string;
  role: string;
  title: string;
  status: "active" | "inactive";
  isActivated: boolean;
  isProtectedDefault: boolean;
  /** Whether a profile logo is on record; the image is fetched separately (GET /accounts/enterprises/{id}/display-image). */
  hasDisplayImage?: boolean;
  /** Changes with every new logo upload; null when there is none. */
  displayImageVersion?: string | null;
  profileChangeRequests: AccountProfileChangeRequest[];
  createdAt: string;
  lastLoginAt: string | null;
  /** The newest sign-in invitation while the account is not activated; null once it is. */
  invitation?: { sentAt: string; expiresAt: string; expired: boolean } | null;
  deactivatedAt?: string | null;
  deactivatedByName?: string | null;
};
