import { useMemo } from "react";
import { encode } from "uqr";
import { QR_QUIET_ZONE, qrModulesPath } from "../model";

/**
 * The setup link as a QR code, made here in the browser: the link and its key are never sent
 * anywhere to be drawn. Dark modules on a white tile with the standard quiet zone, in both themes,
 * because phone cameras read dark-on-light codes most reliably.
 */
export function AuthenticatorQrCode({ uri, className }: { uri: string; className?: string }) {
  const { path, extent } = useMemo(() => {
    const code = encode(uri, { ecc: "M", border: 0 });
    return { path: qrModulesPath(code.data), extent: code.size + QR_QUIET_ZONE * 2 };
  }, [uri]);

  return (
    <svg
      role="img"
      aria-label="QR code for adding TANAW to an authenticator app"
      viewBox={`0 0 ${extent} ${extent}`}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={extent} height={extent} fill="#ffffff" />
      <path d={path} fill="#10241b" />
    </svg>
  );
}
