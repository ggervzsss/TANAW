import { useRef } from "react";
import { Button } from "../../../ui-kit";
import { MAX_ZONE_POINTS } from "../utils/open-space-editor";

type Props = {
  pointCount: number;
  previewReady: boolean;
  selectedPoint: number | null;
  canAdd: boolean;
  canDelete: boolean;
  error: string | null;
  onAdd: () => void;
  onDelete: () => void;
  onClear: () => void;
  onReset: (focusFirstPoint: boolean) => void;
};

export function OpenSpaceZoneControls({ pointCount, previewReady, selectedPoint, canAdd, canDelete, error, onAdd, onDelete, onClear, onReset }: Props) {
  const resetButton = useRef<HTMLButtonElement>(null);
  const status = !previewReady
    ? "Waiting for a live preview to place points."
    : pointCount === 0
      ? "Start with a centered box or click the video to place three points."
      : (error ?? (selectedPoint === null ? "Focus a vertex to edit it." : `Point ${selectedPoint + 1} selected.`));

  return (
    <section aria-label="Monitored area editing tools" className="grid gap-2 rounded-xl border border-(--tanaw-border-soft) bg-(--tanaw-surface-inset) p-3 text-xs text-(--tanaw-text-secondary)">
      <p className="leading-relaxed">
        Drag the area, a vertex, or an edge to adjust it. Click an edge to add a point.
        With a vertex focused, use the arrow keys to move it, Enter to add a point after it, or Delete to remove it.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="font-semibold">{status}</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums">
            {pointCount} / {MAX_ZONE_POINTS} points
          </span>
          <Button variant="secondary" size="sm" disabled={!previewReady || !canAdd} onClick={onAdd}>
            Add point
          </Button>
          <Button variant="secondary" size="sm" disabled={!canDelete} onClick={onDelete}>
            Delete point
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={pointCount === 0}
            onClick={() => {
              onClear();
              resetButton.current?.focus();
            }}
          >
            Clear zone
          </Button>
          <Button ref={resetButton} variant="secondary" size="sm" onClick={(event) => onReset(event.detail === 0 && previewReady)}>
            {pointCount === 0 ? "Start zone" : "Reset box"}
          </Button>
        </div>
      </div>
    </section>
  );
}
