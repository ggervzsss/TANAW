import type { ReactNode } from "react";
import { Plus, RotateCcw, Spline, Trash2 } from "lucide-react";
import { Tooltip } from "../../../ui-kit";

export type CountingLineKind = "entry" | "exit";

const LINE_NAMES: Record<CountingLineKind, string> = { entry: "Entry", exit: "Exit" };

type CountingLineToolsProps = {
  activeLine: CountingLineKind;
  canDeletePoint: boolean;
  smooth: boolean;
  onAddPoint: () => void;
  onChooseLine: (line: CountingLineKind) => void;
  onDeletePoint: () => void;
  onResetLine: () => void;
  onToggleSmooth: () => void;
};

/**
 * The Entry and Exit line tools, shown in the editor's footer under the video so nothing covers it:
 * which line to edit, its points, its shape, and putting it back. Undo sits after these in the footer.
 */
export function CountingLineTools({ activeLine, canDeletePoint, smooth, onAddPoint, onChooseLine, onDeletePoint, onResetLine, onToggleSmooth }: CountingLineToolsProps) {
  const lineName = LINE_NAMES[activeLine];
  return (
    <>
      <div className="counting-tools__lines" role="group" aria-label="Line to edit">
        {(["entry", "exit"] as const).map((line) => (
          <button key={line} type="button" className={`counting-tools__line counting-tools__line--${line}`} aria-pressed={activeLine === line} onClick={() => onChooseLine(line)}>
            <span className="counting-tools__line-dot" aria-hidden="true" />
            {LINE_NAMES[line]}
          </button>
        ))}
      </div>
      <span className="counting-tools__divider" aria-hidden="true" />
      <div className="counting-tools__group" role="group" aria-label={`${lineName} line points`}>
        <ToolButton label="Add point" tip={`Add a point midway along the longest stretch of the ${lineName} line. You can also double-click the video to add one where you click.`} onClick={onAddPoint}>
          <Plus size={18} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Delete point" tip="Delete the selected point (Delete or Backspace). Select a point on the video first; a line keeps at least two." disabled={!canDeletePoint} onClick={onDeletePoint}>
          <Trash2 size={18} aria-hidden="true" />
        </ToolButton>
      </div>
      <span className="counting-tools__divider" aria-hidden="true" />
      <div className="counting-tools__group" role="group" aria-label={`${lineName} line shape`}>
        <ToolButton label="Smooth curve" tip={smooth ? "Smooth curve is on. Turn it off to join the points with straight segments." : "Smooth curve is off. Turn it on to bend the line through its points."} pressed={smooth} onClick={onToggleSmooth}>
          <Spline size={18} aria-hidden="true" />
        </ToolButton>
        <ToolButton label="Reset line" tip={`Move the ${lineName} line back to its starting position.`} onClick={onResetLine}>
          <RotateCcw size={18} aria-hidden="true" />
        </ToolButton>
      </div>
      <span className="counting-tools__divider" aria-hidden="true" />
    </>
  );
}

function ToolButton({ label, tip, pressed, disabled = false, onClick, children }: { label: string; tip: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip content={tip} focusable={false} align="left" className="flex">
      <button type="button" className="counting-tools__icon" aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        {children}
      </button>
    </Tooltip>
  );
}
