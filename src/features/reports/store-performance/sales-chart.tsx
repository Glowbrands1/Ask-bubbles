"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AXIS_PROPS, CHART_COLORS, ChartLegend, ChartTooltip } from "@/features/reports/chart-kit";

/**
 * SALES BY STORE: this year's in-store net sales beside the same days last
 * year, one row per store, largest first. A store whose last-year figure is
 * pending draws no last-year bar (never a zero-length one that reads as $0).
 */
export interface SalesChartRow {
  readonly name: string;
  readonly thisYear: number | null;
  readonly lastYear: number | null;
}

const money = (value: number) =>
  value >= 1000 ? `$${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)}k` : `$${Math.round(value)}`;

export function SalesByStoreChart({ rows, showLastYear }: { rows: readonly SalesChartRow[]; showLastYear: boolean }) {
  const data = [...rows]
    .filter((row) => row.thisYear !== null)
    .sort((a, b) => (b.thisYear ?? 0) - (a.thisYear ?? 0))
    .map((row) => ({ name: row.name, thisYear: row.thisYear, lastYear: row.lastYear ?? undefined }));

  return (
    <div className="flex h-full flex-col">
      <ChartLegend
        className="mb-2"
        items={[
          { label: "This year", color: CHART_COLORS.primary },
          ...(showLastYear ? [{ label: "Same days last year", color: CHART_COLORS.slate }] : []),
        ]}
      />
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid stroke="var(--border)" horizontal={false} />
            <XAxis type="number" {...AXIS_PROPS} tickFormatter={money} />
            <YAxis type="category" dataKey="name" {...AXIS_PROPS} width={150} />
            <Tooltip
              cursor={{ fill: "var(--hover-surface)" }}
              content={
                <ChartTooltip
                  formatter={(value) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}
                />
              }
            />
            <Bar dataKey="thisYear" name="This year" fill={CHART_COLORS.primary} radius={[0, 4, 4, 0]} />
            {showLastYear ? <Bar dataKey="lastYear" name="Same days last year" fill={CHART_COLORS.slate} radius={[0, 4, 4, 0]} /> : null}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
