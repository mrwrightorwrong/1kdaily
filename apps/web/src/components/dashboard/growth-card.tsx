"use client";

import { useState } from "react";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import type { GrowthPoint } from "@/server/dashboard/activity";

const RANGES = ["Weekly", "Monthly", "Plan duration"] as const;
type Range = (typeof RANGES)[number];

function money(kobo: bigint): string {
  return `₦${(Number(kobo) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
}

export function GrowthCard({ points }: { readonly points: ReadonlyArray<GrowthPoint> }) {
  const [range, setRange] = useState<Range>("Monthly");

  const days = range === "Weekly" ? 7 : range === "Monthly" ? 30 : 3650;
  const since = Date.now() - days * 86_400_000;
  const relevant = points.filter((point) => Date.parse(point.day) >= since);

  let running = 0n;
  const series = relevant.map((point) => {
    running += BigInt(point.kobo);
    return { day: point.day, value: running };
  });
  const total = series.length > 0 ? series[series.length - 1]!.value : 0n;

  const coordinates = series.map((point, index) => ({
    x: series.length === 1 ? 320 : (index / (series.length - 1)) * 640,
    y: 164 - (Number(point.value) / Number(total > 0n ? total : 1n)) * 140,
    ...point,
  }));
  const line = coordinates.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const area = coordinates.length > 0 ? `0,164 ${line} 640,164` : "";

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Savings growth</CardTitle>
          <p className="mt-1 text-[0.75rem] text-muted">Derived from confirmed contributions.</p>
        </div>
        <Badge variant={series.length > 0 ? "success" : "neutral"}>
          {series.length > 0 ? "From ledger" : "No data"}
        </Badge>
      </CardHeader>

      <CardContent>
        <div className="flex w-fit gap-1 rounded-full bg-canvas p-1" role="group" aria-label="Chart range">
          {RANGES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setRange(option)}
              aria-pressed={range === option}
              className={cn(
                "rounded-full px-3 py-1 text-[0.6875rem] font-medium transition-colors",
                range === option ? "bg-surface text-ink-900 shadow-card" : "text-muted hover:text-ink-900",
              )}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="relative mt-3 h-36 overflow-hidden rounded-xl border border-line bg-canvas/60 sm:mt-4 sm:h-44">
          <svg viewBox="0 0 640 176" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
            {[28, 66, 104, 142].map((y) => (
              <line key={y} x1="0" x2="640" y1={y} y2={y} stroke="#e4e9f2" strokeDasharray="4 7" strokeWidth="1" />
            ))}
            <line x1="0" x2="640" y1="164" y2="164" stroke="#cbd5e1" strokeWidth="1" />
            {coordinates.length > 1 ? (
              <>
                <polygon points={area} fill="rgba(16,185,129,0.12)" />
                <polyline points={line} fill="none" stroke="#16A34A" strokeWidth="2.5" strokeLinejoin="round" />
                {coordinates.map((point) => (
                  <circle key={point.day} cx={point.x} cy={point.y} r="3.5" fill="#16A34A">
                    <title>{`${point.day}: ${money(point.value)}`}</title>
                  </circle>
                ))}
              </>
            ) : null}
          </svg>

          {coordinates.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center px-6">
              <p className="max-w-[38ch] text-center text-[0.75rem] leading-relaxed text-muted">
                No confirmed contributions in this period. This chart only plots verified ledger
                balances — never estimates.
              </p>
            </div>
          ) : null}

          <span className="absolute bottom-2 left-3 text-[0.5625rem] font-medium text-subtle">₦0</span>
          <span className="absolute right-3 top-2 text-[0.5625rem] font-medium text-brand-700">
            {coordinates.length > 0 ? money(total) : ""}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
