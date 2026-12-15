import { cn } from "@/lib/utils/cn";

/**
 * PENDING, NEVER ZERO (Pau, 14 Dec 2026: "show those … as pending. Never make
 * up a number"). A figure the files do not carry yet renders as this pill, with
 * the reason on hover and for screen readers. Zero is only ever a real zero.
 * In the Week window (`m`) it reads "No data" (Pau, 14 Dec 2026); `label`
 * names a specific gap instead ("No plan in Woven").
 */
export function Pending({ reason, className, m = false, label }: { reason?: string | null; className?: string; m?: boolean; label?: string | null }) {
  return (
    <span
      title={reason ?? "Not in the imported files yet."}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border border-dashed border-border-strong bg-surface-muted px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase",
        className,
      )}
    >
      {label ?? (m ? "No data" : "Pending")}
      <span className="sr-only">: {reason ?? "not in the imported files yet."}</span>
    </span>
  );
}

/** A formatted figure, or Pending ("No data" in the Week window, `m`). */
export function OrPending({ value, reason, m = false, label }: { value: string | null | undefined; reason?: string | null; m?: boolean; label?: string | null }) {
  return value === null || value === undefined || value === "" ? <Pending reason={reason} m={m} label={label} /> : <>{value}</>;
}
