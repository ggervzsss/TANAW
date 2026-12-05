import { useEffect, useState } from "react";
import { loadedSanPedroBoundary, loadSanPedroBoundary, type GeoJsonFeatureCollection } from "../utils";

export function useSanPedroBoundary() {
  // Boundaries another map already loaded in this tab show at once.
  const [boundary, setBoundary] = useState<GeoJsonFeatureCollection | null>(loadedSanPedroBoundary);
  const [isLoading, setIsLoading] = useState(() => loadedSanPedroBoundary() === null);
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (loadedSanPedroBoundary()) return undefined;
    loadSanPedroBoundary()
      .then((payload) => {
        if (!isMounted) return;
        setBoundary(payload);
        setIsError(false);
      })
      .catch(() => {
        if (!isMounted) return;
        setBoundary(null);
        setIsError(true);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  return { boundary, isError, isLoading };
}
