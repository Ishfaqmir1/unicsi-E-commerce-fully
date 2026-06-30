"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Calculator,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCcw,
  RotateCcw,
  Save,
  Shield,
  TrendingUp,
  Truck,
  WalletCards,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useGlobalCommissionOverview,
  useUpdateGlobalCommissionRates,
} from "@/hooks/usePricingCommission";

const formatCurrency = (value: number) => {
  const safe = Number.isFinite(value) ? value : 0;
  return `\u20b9${safe.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

const formatPct = (value: number) => `${(Number.isFinite(value) ? value : 0).toFixed(1)}%`;

const formatSignedCurrency = (value: number) => {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe >= 0 ? "+" : "-";
  return `${sign}${formatCurrency(Math.abs(safe))}`;
};

const formatDate = (iso: string | null) => {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-IN");
};

const changeTypeMeta: Record<string, { label: string; className: string }> = {
  BAS: { label: "BAS", className: "border-cyan-200 bg-cyan-50 text-cyan-700" },
  OVE: { label: "OVE", className: "border-blue-200 bg-blue-50 text-blue-700" },
  CAT: { label: "CAT", className: "border-violet-200 bg-violet-50 text-violet-700" },
  MAR: { label: "MAR", className: "border-amber-200 bg-amber-50 text-amber-700" },
  LOG: { label: "LOG", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
};

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <div className="flex h-20 items-center rounded-md border border-dashed border-slate-300 px-3 text-xs text-slate-500">
        No trend data available yet.
      </div>
    );
  }
  const width = 280;
  const height = 80;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-20 w-full">
      <polyline
        fill="none"
        stroke="#10b981"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export default function GlobalCommissionPage() {
  const { data, isLoading, isFetching, isError, error, refetch } = useGlobalCommissionOverview();
  const updateRates = useUpdateGlobalCommissionRates();

  const [pgDraft, setPgDraft] = useState("");
  const [logisticsDraft, setLogisticsDraft] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setPgDraft(String(data.rates.payment_gateway_pct));
    setLogisticsDraft(String(data.rates.logistics_pct));
  }, [data]);

  const fixedBaseCommission = Number(data?.rates.base_commission_pct ?? 0);
  const draftTotal = useMemo(() => {
    return fixedBaseCommission + Number(pgDraft || 0) + Number(logisticsDraft || 0);
  }, [fixedBaseCommission, pgDraft, logisticsDraft]);

  const monthlyDelta = useMemo(() => {
    return (data?.impact.mtd_gmv ?? 0) * (draftTotal - (data?.impact.live_rate_pct ?? 0)) / 100;
  }, [data?.impact.live_rate_pct, data?.impact.mtd_gmv, draftTotal]);

  const monthlyDeltaPct = useMemo(() => {
    const liveRevenue = data?.impact.live_estimated_revenue ?? 0;
    if (!liveRevenue) return 0;
    return (monthlyDelta / liveRevenue) * 100;
  }, [data?.impact.live_estimated_revenue, monthlyDelta]);

  const blendedTrendSeries = useMemo(
    () =>
      (data?.blended_take.series ?? [])
        .map((item) => Number(item.rate_pct))
        .filter((value) => Number.isFinite(value)),
    [data?.blended_take.series],
  );

  const resetDraft = () => {
    if (!data) return;
    setPgDraft(String(data.rates.payment_gateway_pct));
    setLogisticsDraft(String(data.rates.logistics_pct));
  };

  const saveDraft = async () => {
    setFeedback(null);
    setFeedbackError(null);
    const pgValue = Number(pgDraft);
    const logisticsValue = Number(logisticsDraft);
    const fields = [
      { label: "Payment Gateway", value: pgValue },
      { label: "Logistics", value: logisticsValue },
    ];
    for (const field of fields) {
      if (!Number.isFinite(field.value) || field.value < 0 || field.value > 100) {
        setFeedbackError(`${field.label} must be between 0 and 100.`);
        return;
      }
    }

    try {
      await updateRates.mutateAsync({
        payment_gateway_pct: pgValue,
        logistics_pct: logisticsValue,
        note: "Updated from Global Commission page",
      });
      await refetch();
      setFeedback("Global commission rates updated.");
    } catch (mutationError) {
      setFeedbackError(
        mutationError instanceof Error ? mutationError.message : "Failed to update rates.",
      );
    }
  };

  if (isError) {
    return (
      <Card className="border-red-200 bg-red-50">
        <CardContent className="space-y-3 py-6">
          <p className="text-sm font-semibold text-red-700">Unable to load global commission data.</p>
          <p className="text-sm text-slate-700">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4 rounded-xl bg-slate-100/80 p-4 text-slate-900 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Global Commission</h1>
          <p className="text-sm text-slate-600">Default commission rates applied to all new suppliers.</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
      </div>

      {feedback ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {feedback}
        </div>
      ) : null}
      {feedbackError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {feedbackError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-6">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Payment Gateway</p>
              <p className="mt-2 text-4xl font-bold text-slate-900">
                {formatPct(data?.summary.payment_gateway_pct ?? 0)}
              </p>
            </div>
            <span className="rounded-xl bg-blue-50 p-3 text-blue-700">
              <WalletCards className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-6">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Logistics</p>
              <p className="mt-2 text-4xl font-bold text-slate-900">
                {formatPct(data?.summary.logistics_pct ?? 0)}
              </p>
            </div>
            <span className="rounded-xl bg-amber-50 p-3 text-amber-700">
              <Truck className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="flex items-start justify-between pt-6">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Total Default Rate</p>
              <p className="mt-2 text-4xl font-bold text-slate-900">
                {formatPct(data?.summary.total_default_rate_pct ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Sum of defaults</p>
            </div>
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <Calculator className="h-5 w-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col items-stretch gap-4 xl:flex-row">
        <Card className="flex min-h-[470px] flex-1 flex-col border-slate-200 bg-white shadow-sm xl:basis-[66%]">
          <CardHeader className="border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl text-slate-900">Edit global rates</CardTitle>
                <CardDescription className="text-slate-600">
                  Changes apply to all new supplier onboardings - existing suppliers keep their rates unless overridden.
                </CardDescription>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Synced
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col space-y-4 pt-6">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-2">
              <div className="space-y-2">
                <Label>Payment Gateway (%)</Label>
                <Input value={pgDraft} onChange={(event) => setPgDraft(event.target.value)} type="number" min={0} max={100} className="border-slate-200 bg-white text-slate-900" />
                <p className="text-xs text-slate-500">Pass-through PG charge</p>
              </div>
              <div className="space-y-2">
                <Label>Logistics (%)</Label>
                <Input value={logisticsDraft} onChange={(event) => setLogisticsDraft(event.target.value)} type="number" min={0} max={100} className="border-slate-200 bg-white text-slate-900" />
                <p className="text-xs text-slate-500">Courier margin retained</p>
              </div>
            </div>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4">
              <div>
                <p className="text-sm text-slate-600">New total default rate</p>
                <p className="text-3xl font-semibold text-emerald-700">{formatPct(draftTotal)}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={resetDraft} disabled={updateRates.isPending}>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reset
                </Button>
                <Button type="button" onClick={() => void saveDraft()} disabled={updateRates.isPending || isLoading}>
                  {updateRates.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save changes
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="flex min-h-[470px] flex-1 flex-col border-slate-200 bg-white shadow-sm xl:basis-[34%]">
          <CardHeader className="border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl text-slate-900">Revenue impact</CardTitle>
                <CardDescription className="text-slate-600">MTD GMV x draft rate</CardDescription>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                <Shield className="h-3.5 w-3.5" />
                Simulator
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col space-y-3 pt-6">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">MTD GMV (reference)</p>
              <p className="mt-1 text-3xl font-semibold text-slate-900">{formatCurrency(data?.impact.mtd_gmv ?? 0)}</p>
              <p className="text-xs text-slate-600">Last full month basis</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">At live rate</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{formatCurrency(data?.impact.live_estimated_revenue ?? 0)}</p>
                <p className="text-xs text-slate-600">{formatPct(data?.impact.live_rate_pct ?? 0)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-500">At draft rate</p>
                <p className="mt-1 text-2xl font-semibold text-slate-900">{formatCurrency(data?.impact.draft_estimated_revenue ?? 0)}</p>
                <p className="text-xs text-slate-600">{formatPct(draftTotal)}</p>
              </div>
            </div>
            <div className="mt-auto rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs uppercase tracking-wide text-emerald-800">Net monthly delta</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-700">
                {formatSignedCurrency(monthlyDelta)}
              </p>
              <p className="text-xs font-medium text-emerald-700">
                ({monthlyDeltaPct >= 0 ? "+" : ""}{monthlyDeltaPct.toFixed(1)}%)
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1fr,2fr]">
        <Card className="flex min-h-[340px] flex-col border-slate-200 bg-white shadow-sm">
          <CardHeader className="border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl text-slate-900">Blended platform take - 12 weeks</CardTitle>
                <CardDescription className="text-slate-600">
                  Effective rate after category and supplier overrides.
                </CardDescription>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <TrendingUp className="h-3.5 w-3.5" />
                {(data?.blended_take.delta_pp ?? 0) >= 0 ? "+" : "-"}
                {Math.abs(Number(data?.blended_take.delta_pp ?? 0)).toFixed(1)}pp
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between space-y-3 pt-6">
            <div>
              <p className="text-5xl font-semibold text-slate-900">
                {formatPct(data?.blended_take.current_pct ?? 0)}
              </p>
              <p className="text-sm text-slate-600">
                vs {formatPct(data?.blended_take.prior_pct ?? 0)} twelve weeks ago
              </p>
            </div>
            <Sparkline values={blendedTrendSeries} />
          </CardContent>
        </Card>

        <Card className="flex min-h-[340px] flex-col border-slate-200 bg-white shadow-sm">
          <CardHeader className="border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl text-slate-900">Recent rate changes</CardTitle>
                <CardDescription className="text-slate-600">
                  Audit feed for Pricing and Commission module
                </CardDescription>
              </div>
              <Clock3 className="h-5 w-5 text-slate-400" />
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="space-y-3">
              {(data?.recent_changes ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">No recent changes from backend yet.</p>
              ) : (
                (data?.recent_changes ?? []).map((item, index) => {
                  const type = changeTypeMeta[item.type] ?? {
                    label: item.type || "LOG",
                    className: "border-slate-200 bg-slate-50 text-slate-700",
                  };
                  return (
                    <div
                      key={`${item.scope}-${item.label}-${index}`}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${type.className}`}>
                            {type.label}
                          </span>
                          <p className="truncate text-sm font-semibold text-slate-900">{item.label}</p>
                        </div>
                        <p className="mt-1 text-sm text-slate-700">
                          {item.before} {" -> "} {item.after}
                        </p>
                        <p className="text-xs text-slate-600">{item.note}</p>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        <p>{formatDate(item.changed_at)}</p>
                        <p>{item.changed_by}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}