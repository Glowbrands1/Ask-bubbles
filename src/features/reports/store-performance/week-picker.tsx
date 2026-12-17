"use client";

import { useRouter } from "next/navigation";

export interface LinkOption {
  readonly key: string;
  readonly label: string;
  readonly href: string;
}

/**
 * A picklist whose options are links the server built, so the choice lives in
 * the URL like every other filter (a pasted link reproduces it, Back undoes it).
 * Used for the report date (Pau, 17 Dec 2026: "can you make this a picklist
 * please") and the Week window's week.
 */
export function LinkPicker({ label, value, options }: { label: string; value: string; options: readonly LinkOption[] }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5">
      <span className="sr-only">{label}</span>
      <select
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

/**
 * The Week window's week (Pau, 14 Dec 2026: "a Week window plus a dropdown of
 * full fiscal weeks, Monday to Sunday … newest first, defaulting to the latest
 * complete week").
 */
export function WeekPicker({ value, options }: { value: string; options: readonly LinkOption[] }) {
  return <LinkPicker label="Fiscal week" value={value} options={options} />;
}
