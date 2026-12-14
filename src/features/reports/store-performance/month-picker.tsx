"use client";

import { useRouter } from "next/navigation";

/**
 * The Month window's month (Pau, 14 Dec 2026: "show a month dropdown … Jan 2026
 * … Dec 2026, defaulting to the current month"). Each month is a link the
 * server built, so the month lives in the URL like every other filter.
 */
export function MonthPicker({ value, options }: { value: string; options: readonly { key: string; label: string; href: string }[] }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-1.5">
      <span className="sr-only">Month</span>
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
