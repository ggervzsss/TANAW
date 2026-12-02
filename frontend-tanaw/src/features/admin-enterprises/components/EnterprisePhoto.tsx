import { useCallback, useState } from "react";
import { cn, initialsOf } from "@/shared/ui-kit";
import { useEnterpriseDisplayImage } from "../hooks/useEnterpriseDisplayImage";
import type { EnterpriseRow } from "../model/enterpriseDirectory";

/* As tall as the title block beside it (title, line, address and tags), at a fixed width. A logo
   or photo fills it by cropping, never stretching, kept a little above centre so faces and
   wordmarks stay in frame. */
const frameClass = "min-h-28 w-44 shrink-0 self-stretch rounded-tanaw-lg bg-(--tanaw-surface-inset) max-sm:hidden";

/**
 * The enterprise's logo, as uploaded in the desktop app's profile, in the page header. Its initials
 * stand in when there is no logo, while it loads, and when it cannot be loaded or decoded.
 */
export function EnterprisePhoto({ row }: { row: Pick<EnterpriseRow, "name" | "accountId" | "hasDisplayImage" | "displayImageVersion"> }) {
  const image = useEnterpriseDisplayImage(row);
  // The logo that failed to decode: the initials stay until a different upload arrives. A logo that
  // loads takes the initials' place with a short cross-fade (.tanaw-icon-swap) rather than a pop.
  const [brokenBlob, setBrokenBlob] = useState<Blob | null>(null);
  const blob = image.blob && image.blob !== brokenBlob ? image.blob : undefined;

  if (blob) return <BlobImage blob={blob} alt={`${row.name} logo`} onError={() => setBrokenBlob(blob)} className={cn(frameClass, "tanaw-icon-swap h-auto object-cover object-[50%_35%]")} />;

  const label = !row.hasDisplayImage ? `${row.name}: no photo on record` : image.isLoading ? `${row.name}: loading logo` : `${row.name}: logo could not be shown`;
  return (
    <span role="img" aria-label={label} aria-busy={image.isLoading || undefined} className={cn(frameClass, "grid place-items-center text-center text-(--tanaw-accent-ink)")}>
      <span>
        <span className="block font-display text-[1.625rem] font-bold">{initialsOf(row.name)}</span>
        <span className="mt-0.5 block text-(length:--tanaw-fs-caption,0.8125rem) text-(--tanaw-text-muted)">Enterprise photo</span>
      </span>
    </span>
  );
}

/** An image of a fetched blob. Its object URL lives exactly as long as the element shows that blob. */
function BlobImage({ blob, alt, className, onError }: { blob: Blob; alt: string; className: string; onError: () => void }) {
  const attach = useCallback(
    (element: HTMLImageElement | null) => {
      if (!element) return undefined;
      const url = URL.createObjectURL(blob);
      element.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  return <img ref={attach} alt={alt} decoding="async" onError={onError} className={className} />;
}
