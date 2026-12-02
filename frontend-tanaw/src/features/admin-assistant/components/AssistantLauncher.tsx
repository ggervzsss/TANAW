import { MessagesSquare } from "lucide-react";
import { cn } from "@/shared/ui-kit";
import { ASSISTANT_LAUNCHER_ID, ASSISTANT_PANEL_ID, useAssistantStore } from "../model/assistantStore";

/** The topbar button that opens and closes TANAW Insights. */
export function AssistantLauncher({ className }: { className?: string }) {
  const open = useAssistantStore((state) => state.open);
  const toggle = useAssistantStore((state) => state.toggle);
  return (
    <button
      id={ASSISTANT_LAUNCHER_ID}
      type="button"
      aria-label={open ? "Close TANAW Insights" : "Open TANAW Insights"}
      aria-expanded={open}
      aria-controls={open ? ASSISTANT_PANEL_ID : undefined}
      title="TANAW Insights"
      onClick={toggle}
      className={cn(
        "relative flex h-11 w-11 items-center justify-center rounded-full border shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 hover:shadow-lg motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <MessagesSquare size={18} aria-hidden="true" />
    </button>
  );
}
