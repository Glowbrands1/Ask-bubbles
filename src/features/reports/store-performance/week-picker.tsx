"use client";

import { useRouter } from "next/navigation";

/**
 * A filter picklist whose options are links the server built, so the choice
 * lives in the URL like every other filter (a pasted link reproduces it, Back
 * undoes it).
 *
 * Used for the Week window's week (Pau, 14 Dec 2026: "a Week window plus a
 * dropdown of full fiscal weeks, Monday to Sunday … newest first, defaulting
 * to the latest complete week") and for the report date (Pau, 15 Dec 2026:
 * "can we do a picklist for this, the one we see is the recent one").
 */
export function LinkPicker({
  label,
  value,
  options,
}: {
  label: string;
  value: string;
  options: readonly { key: string; label: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option.key === event.target.value);
          if (next) router.push(next.href, { scroll: false });
        }}
        className="rounded-full border border-primary bg-primary-soft px-3 py-1.5 text-[12px] font-semibold text-primary-soft-foreground"
      >
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function WeekPicker(props: { value: string; options: readonly { key: string; label: string; href: string }[] }) {
  return <LinkPicker label="Fiscal week" {...props} />;
}
