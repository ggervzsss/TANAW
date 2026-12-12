import { cn } from "../lib/cn";

export type SuccessMarkProps = {
  /** Diameter in pixels; 56 by default (48 in dense places, 64 for a whole-screen finish). */
  size?: number;
  className?: string;
};

/**
 * The mark for the end of a task that went through (a report sent, an account activated, two-step
 * verification turned on): a Civic Green seal whose ring draws closed and whose check is written in
 * after it, settling from just under full size. It plays once, in about half a second, and holds
 * still afterwards; under reduced motion it is simply there. Show it only after the server has
 * confirmed the result. It is decorative: the heading beside it says what happened.
 */
export function SuccessMark({ size = 56, className }: SuccessMarkProps) {
  return (
    <span aria-hidden="true" className={cn("tanaw-success-mark", className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 52 52" width={size} height={size} fill="none">
        <circle className="tanaw-success-mark__ring" cx="26" cy="26" r="23" pathLength={1} />
        <path className="tanaw-success-mark__check" d="M16.5 27.2l6.4 6.3 13-14.2" pathLength={1} />
      </svg>
    </span>
  );
}
