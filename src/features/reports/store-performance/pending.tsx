import { cn } from "@/lib/utils/cn";

/**
 * PENDING, NEVER ZERO (Pau, 14 Dec 2026: "show those … as pending. Never make
 * up a number"). A figure the files do not carry yet renders as this pill, with
 * the reason on hover and for screen readers. Zero is only ever a real zero.
 */
export function Pending({ reason, className }: { reason?: string | null; className?: string }) {
  return (
    <span
      title={reason ?? "Not in the imported files yet."}
      className={cn(
        "inline-flex items-center rounded-full border border-dashed border-border-strong bg-surface-muted px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase",
        className,
      )}
    >
      Pending
      <span className="sr-only">: {reason ?? "not in the imported files yet."}</span>
    </span>
  );
}

/** A formatted figure, or Pending. */
export function OrPending({ value, reason }: { value: string | null | undefined; reason?: string | null }) {
  return value === null || value === undefined || value === "" ? <Pending reason={reason} /> : <>{value}</>;
}
