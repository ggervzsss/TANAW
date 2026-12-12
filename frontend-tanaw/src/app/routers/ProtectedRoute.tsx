import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import type { UserRole } from "@/shared/types/role.types";
import { useAuthStore } from "../store/authStore";
import { RouteLoadingFallback } from "./RouteLoadingFallback";
import { routes } from "./routes";

type ProtectedRouteProps = {
  allowedRoles: UserRole[];
  children: ReactNode;
};

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);

  if (status === "checking") {
    return <RouteLoadingFallback label="Restoring your TANAW session..." />;
  }

  if (!user || !allowedRoles.includes(user.role)) {
    return <Navigate to={routes.login} replace />;
  }

  return children;
}
