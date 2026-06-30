"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  CircleAlert,
  Coins,
  Gavel,
  Loader2,
  RefreshCcw,
  Scale,
  Search,
  ShieldAlert,
  Truck,
  UserRound,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  type RtoPenaltyRow,
  type RtoPenaltyRule,
  type RtoPenaltyRuleKey,
  type RtoPenaltyStatus,
  useRtoPenalties,
  useUpdateRtoPenaltyRule,
} from "@/hooks/useRtopenalties";

const PAGE_SIZE = 20;

type RuleDraft = {
  status?: "active" | "paused";
  penalty_amount?: number;
  dispatch_delay_minutes?: number;
};

const formatCurrency = (amount: number) => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `\u20b9${Math.abs(safe).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const statusMeta: Record<
  Exclude<RtoPenaltyStatus, "all">,
  { label: string; className: string }
> = {
  auto_applied: {
    label: "Auto-applied",
    className: "bg-emerald-100 text-emerald-700 border border-emerald-200",
  },
  upheld: {
    label: "Upheld",
    className: "bg-teal-100 text-teal-700 border border-teal-200",
  },
  disputed: {
    label: "Disputed",
    className: "bg-amber-100 text-amber-700 border border-amber-200",
  },
  reversed: {
    label: "Reversed",
    className: "bg-slate-200 text-slate-700 border border-slate-300",
  },
};

function PenaltyStatusBadge({ status }: { status: Exclude<RtoPenaltyStatus, "all"> }) {
  const meta = statusMeta[status];
  return <Badge className={meta.className}>{meta.label}</Badge>;
}

function StatCard({
  title,
  value,
  sub,
  icon: Icon,
  tone,
}: {
  title: string;
  value: string | number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}) {
  return (
    <Card className="border-slate-200 bg-white shadow-sm">
      <CardContent className="flex items-start justify-between pt-4">
        <div>
          <p className="text-xs font-medium text-slate-500">{title}</p>
          <p className={cn("mt-1 text-xl font-semibold", tone)}>{value}</p>
          <p className="mt-1 text-xs text-slate-500">{sub}</p>
        </div>
        <div className="rounded-md bg-slate-100 p-2">
          <Icon className={cn("h-4 w-4", tone)} />
        </div>
      </CardContent>
    </Card>
  );
}

function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1) return null;

  const pages = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    if (page <= 3) return [1, 2, 3, 4, 5];
    if (page >= totalPages - 2) {
      return [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [page - 2, page - 1, page, page + 1, page + 2];
  }, [page, totalPages]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        Prev
      </Button>
      {pages.map((item) => (
        <Button
          key={item}
          type="button"
          size="sm"
          variant={item === page ? "default" : "outline"}
          onClick={() => onPageChange(item)}
        >
          {item}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        Next
      </Button>
    </div>
  );
}

const toDraftFromRule = (rule: RtoPenaltyRule): RuleDraft => {
  const delayHours = Number((rule.config as any).dispatch_delay_hours || 0);
  const delayMinutes = Math.max(1, Math.round(delayHours * 60 * 100) / 100);
  return {
    status: rule.status,
    penalty_amount: Number((rule.config as any).penalty_amount || 0),
    dispatch_delay_minutes: delayMinutes,
  };
};

function PenaltySectionTable({
  title,
  description,
  icon: Icon,
  searchInput,
  setSearchInput,
  onApplySearch,
  onResetSearch,
  rows,
  isLoading,
  emptyText,
  page,
  totalPages,
  totalItems,
  onPageChange,
}: {
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  searchInput: string;
  setSearchInput: (value: string) => void;
  onApplySearch: () => void;
  onResetSearch: () => void;
  rows: RtoPenaltyRow[];
  isLoading: boolean;
  emptyText: string;
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <Card className="border-slate-200 bg-white shadow-sm">
      <CardHeader className="gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Icon className="h-4 w-4 text-cyan-700" />
              {title}
            </CardTitle>
            <CardDescription className="text-slate-600">{description}</CardDescription>
          </div>
          <Badge className="border border-slate-200 bg-slate-100 text-slate-700">
            {totalItems} matched
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onApplySearch();
                }
              }}
              className="border-slate-200 bg-white pl-9 text-sm text-slate-900"
              placeholder="Search penalty ID, party, order, email"
            />
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onApplySearch}>
            Apply
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onResetSearch}>
            Clear
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Penalty</TableHead>
                <TableHead>Party</TableHead>
                <TableHead>Order</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Quick Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                    Loading penalties...
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                    {emptyText}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.ledger_id}>
                    <TableCell>
                      <p className="font-semibold">{row.penalty_id}</p>
                      <p className="text-xs text-muted-foreground">{row.ledger_id.slice(0, 10)}...</p>
                    </TableCell>
                    <TableCell>
                      <p className="font-semibold">{row.party_name}</p>
                      <p className="text-xs text-muted-foreground">{row.party_email || "No email"}</p>
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{row.order_name || "Manual/legacy"}</p>
                      <p className="text-xs text-slate-500">
                        {row.order_id || "No order id"} {row.payment_method ? `- ${row.payment_method}` : ""}
                      </p>
                    </TableCell>
                    <TableCell className="max-w-[260px]">
                      <p className="line-clamp-2 text-sm">{row.reason}</p>
                      {row.penalty_type === "rto_penalty" && !row.is_verified_rto_order ? (
                        <p className="mt-1 text-xs text-amber-700">
                          Legacy entry: RTO verification missing
                        </p>
                      ) : null}
                      {row.review_note ? (
                        <p className="mt-1 text-xs text-muted-foreground">Note: {row.review_note}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-semibold text-rose-700">
                      -{formatCurrency(row.amount)}
                    </TableCell>
                    <TableCell className="text-sm text-slate-600">
                      <p>{formatDateTime(row.date)}</p>
                      {row.reversed_at ? (
                        <p className="text-xs text-slate-500">Reversed: {formatDateTime(row.reversed_at)}</p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <PenaltyStatusBadge status={row.status} />
                    </TableCell>
                    <TableCell>
                      {row.order_id ? (
                        <Button type="button" size="sm" variant="outline" asChild>
                          {row.penalty_type === "rto_penalty" && row.is_verified_rto_order ? (
                            <a
                              href={`/admin/orders?order_id=${encodeURIComponent(row.order_id)}&search=${encodeURIComponent(row.order_id)}&highlight_order_id=${encodeURIComponent(row.order_id)}`}
                            >
                              View RTO order
                            </a>
                          ) : (
                            <a
                              href={`/admin/orders?order_id=${encodeURIComponent(row.order_id)}&search=${encodeURIComponent(row.order_id)}&highlight_order_id=${encodeURIComponent(row.order_id)}`}
                            >
                              View order
                            </a>
                          )}
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-500">Order missing</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex justify-end">
          <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} />
        </div>
      </CardContent>
    </Card>
  );
}

export default function PenaltiesPage() {
  const [rangeDays, setRangeDays] = useState(30);
  const [status, setStatus] = useState<RtoPenaltyStatus>("all");
  const [activeSection, setActiveSection] = useState<"reseller" | "supplier">("reseller");
  const [resellerSearchInput, setResellerSearchInput] = useState("");
  const [resellerSearch, setResellerSearch] = useState("");
  const [supplierSearchInput, setSupplierSearchInput] = useState("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [resellerPage, setResellerPage] = useState(1);
  const [supplierPage, setSupplierPage] = useState(1);

  const [editingRuleKey, setEditingRuleKey] = useState<RtoPenaltyRuleKey | null>(null);
  const [ruleDraft, setRuleDraft] = useState<RuleDraft | null>(null);
  const [ruleFeedback, setRuleFeedback] = useState<string | null>(null);
  const [ruleFeedbackError, setRuleFeedbackError] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useRtoPenalties({
    rangeDays,
    status,
    limit: PAGE_SIZE,
    resellerSearch,
    supplierSearch,
    resellerPage,
    supplierPage,
    resellerLimit: PAGE_SIZE,
    supplierLimit: PAGE_SIZE,
  });

  const ruleMutation = useUpdateRtoPenaltyRule();

  useEffect(() => {
    setResellerPage(1);
    setSupplierPage(1);
  }, [rangeDays, status]);
  useEffect(() => {
    setResellerPage(1);
  }, [resellerSearch]);
  useEffect(() => {
    setSupplierPage(1);
  }, [supplierSearch]);

  const resellerRows = data?.reseller_penalties.rows ?? [];
  const supplierRows = data?.supplier_penalties.rows ?? [];
  const rules = data?.rules ?? [];
  const resellerPagination = data?.reseller_penalties.pagination;
  const supplierPagination = data?.supplier_penalties.pagination;
  const resellerTotalPages = resellerPagination?.totalPages ?? 1;
  const supplierTotalPages = supplierPagination?.totalPages ?? 1;
  const currentResellerPage = resellerPagination?.page ?? resellerPage;
  const currentSupplierPage = supplierPagination?.page ?? supplierPage;
  const resellerTotalItems = resellerPagination?.totalItems ?? 0;
  const supplierTotalItems = supplierPagination?.totalItems ?? 0;

  const editingRule = useMemo(() => {
    if (!editingRuleKey) return null;
    return rules.find((rule) => rule.key === editingRuleKey) || null;
  }, [editingRuleKey, rules]);

  const isRuleDialogOpen = Boolean(editingRuleKey);

  const applyResellerSearch = () => {
    setResellerSearch(resellerSearchInput.trim());
  };

  const applySupplierSearch = () => {
    setSupplierSearch(supplierSearchInput.trim());
  };

  const resetResellerSearch = () => {
    setResellerSearchInput("");
    setResellerSearch("");
  };

  const resetSupplierSearch = () => {
    setSupplierSearchInput("");
    setSupplierSearch("");
  };

  const clearFilters = () => {
    setRangeDays(30);
    setStatus("all");
    setResellerSearchInput("");
    setResellerSearch("");
    setSupplierSearchInput("");
    setSupplierSearch("");
    setResellerPage(1);
    setSupplierPage(1);
  };

  const openRuleEditor = (rule: RtoPenaltyRule) => {
    setRuleFeedback(null);
    setRuleFeedbackError(null);
    setEditingRuleKey(rule.key);
    setRuleDraft(toDraftFromRule(rule));
  };

  const closeRuleEditor = () => {
    setEditingRuleKey(null);
    setRuleDraft(null);
  };

  const onRuleNumberChange = (
    field: "penalty_amount" | "dispatch_delay_minutes",
    value: string,
  ) => {
    const numeric = Number(value);
    setRuleDraft((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        [field]: Number.isFinite(numeric) ? numeric : 0,
      };
    });
  };

  const saveRule = async () => {
    if (!editingRuleKey || !ruleDraft) return;

    setRuleFeedback(null);
    setRuleFeedbackError(null);

    try {
      await ruleMutation.mutateAsync({
        ruleKey: "late_dispatch_penalty",
        status: ruleDraft.status || editingRule?.status || "active",
        penalty_amount: Number(ruleDraft.penalty_amount ?? 0),
        dispatch_delay_hours: Math.max(
          0.01,
          Math.round((Number(ruleDraft.dispatch_delay_minutes ?? 1) / 60) * 10000) / 10000,
        ),
      });

      setRuleFeedback("Rule updated successfully.");
      closeRuleEditor();
    } catch (mutationError) {
      const message =
        mutationError instanceof Error
          ? mutationError.message
          : "Failed to update rule.";
      setRuleFeedbackError(message);
    }
  };

  const toggleRuleStatus = async (rule: RtoPenaltyRule) => {
    setRuleFeedback(null);
    setRuleFeedbackError(null);
    const nextStatus = rule.status === "active" ? "paused" : "active";

    try {
      await ruleMutation.mutateAsync({
        ruleKey: "late_dispatch_penalty",
        status: nextStatus,
      });
      setRuleFeedback(
        nextStatus === "active"
          ? "Late dispatch penalty is now active."
          : "Late dispatch penalty is now inactive.",
      );
      setRuleDraft((previous) =>
        previous
          ? {
              ...previous,
              status: nextStatus,
            }
          : previous,
      );
    } catch (mutationError) {
      const message =
        mutationError instanceof Error
          ? mutationError.message
          : "Failed to update penalty status.";
      setRuleFeedbackError(message);
    }
  };

  return (
    <div className="space-y-5 rounded-xl bg-slate-50 p-4 text-slate-900 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Penalty Management</h1>
          <p className="text-sm text-slate-600">
            Real-time RTO deductions and supplier late-dispatch penalties.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
      </div>

      {isError ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="space-y-3 py-6">
            <p className="text-sm font-semibold text-red-700">Failed to load penalties data.</p>
            <p className="text-sm text-slate-600">
              {error instanceof Error ? error.message : "Unknown error"}
            </p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Penalties (7D)"
          value={data?.summary.penalties_7d ?? 0}
          sub="Last 7 days"
          icon={CircleAlert}
          tone="text-amber-600"
        />
        <StatCard
          title="Auto/Upheld"
          value={data?.summary.auto_applied ?? 0}
          sub="Still chargeable"
          icon={ShieldAlert}
          tone="text-emerald-600"
        />
        <StatCard
          title="Disputed"
          value={data?.summary.disputed ?? 0}
          sub="Needs review"
          icon={Scale}
          tone="text-sky-600"
        />
        <StatCard
          title="Reversed"
          value={data?.summary.reversed ?? 0}
          sub="Credited back"
          icon={Gavel}
          tone="text-slate-700"
        />
        <StatCard
          title="Blacklisted Users"
          value={data?.summary.blacklisted_users ?? 0}
          sub="Currently blocked"
          icon={Ban}
          tone="text-rose-600"
        />
      </div>

      {ruleFeedback ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {ruleFeedback}
        </div>
      ) : null}
      {ruleFeedbackError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {ruleFeedbackError}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {rules.map((rule) => (
          <div
            key={rule.key}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-semibold text-slate-900">
                {rule.title}
              </h3>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                  rule.status === "active"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-300 bg-slate-100 text-slate-600",
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    rule.status === "active" ? "bg-emerald-500" : "bg-slate-500",
                  )}
                />
                {rule.status === "active" ? "Active" : "Inactive"}
              </span>
            </div>
            <p className="mt-2 text-sm text-slate-600">{rule.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={rule.status === "active" ? "outline" : "default"}
                onClick={() => void toggleRuleStatus(rule)}
                disabled={ruleMutation.isPending}
              >
                {rule.status === "active" ? "Set inactive" : "Set active"}
              </Button>
              <button
                type="button"
                onClick={() => openRuleEditor(rule)}
                className="text-sm font-semibold text-cyan-700 transition-colors hover:text-cyan-800"
              >
                Edit rule {"->"}
              </button>
            </div>
          </div>
        ))}
      </div>

      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={String(rangeDays)} onValueChange={(value) => setRangeDays(Number(value))}>
              <SelectTrigger className="w-[150px] border-slate-200 bg-white text-slate-900">
                <SelectValue placeholder="Date range" />
              </SelectTrigger>
              <SelectContent className="border-slate-200 bg-white text-slate-900">
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="60">Last 60 days</SelectItem>
                <SelectItem value="90">Last 90 days</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(value) => setStatus(value as RtoPenaltyStatus)}>
              <SelectTrigger className="w-[170px] border-slate-200 bg-white text-slate-900">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent className="border-slate-200 bg-white text-slate-900">
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="auto_applied">Auto-applied</SelectItem>
                <SelectItem value="upheld">Upheld</SelectItem>
                <SelectItem value="disputed">Disputed</SelectItem>
                <SelectItem value="reversed">Reversed</SelectItem>
              </SelectContent>
            </Select>
            <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>
              Reset
            </Button>
          </div>
          <CardDescription className="text-slate-600">
            Total penalty value:
            <span className="ml-2 font-medium text-slate-900">
              {formatCurrency(data?.summary.total_penalty_amount ?? 0)}
            </span>
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <span className="px-2 text-sm font-medium text-slate-600">Penalty View</span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setActiveSection("reseller")}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              activeSection === "reseller"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            Reseller ({resellerTotalItems})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("supplier")}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              activeSection === "supplier"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            Supplier ({supplierTotalItems})
          </button>
        </div>
      </div>

      {activeSection === "reseller" ? (
        <PenaltySectionTable
          title="Reseller RTO Penalties"
          description="Only verified RTO deductions from real ledger entries are listed here."
          icon={UserRound}
          searchInput={resellerSearchInput}
          setSearchInput={setResellerSearchInput}
          onApplySearch={applyResellerSearch}
          onResetSearch={resetResellerSearch}
          rows={resellerRows}
          isLoading={isLoading}
          emptyText="No reseller RTO penalties found."
          page={currentResellerPage}
          totalPages={resellerTotalPages}
          totalItems={resellerTotalItems}
          onPageChange={setResellerPage}
        />
      ) : (
        <PenaltySectionTable
          title="Supplier Late Dispatch Penalties"
          description="Supplier penalties auto-applied when dispatch delay crosses configured hours."
          icon={Truck}
          searchInput={supplierSearchInput}
          setSearchInput={setSupplierSearchInput}
          onApplySearch={applySupplierSearch}
          onResetSearch={resetSupplierSearch}
          rows={supplierRows}
          isLoading={isLoading}
          emptyText="No supplier late-dispatch penalties found."
          page={currentSupplierPage}
          totalPages={supplierTotalPages}
          totalItems={supplierTotalItems}
          onPageChange={setSupplierPage}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
        <span>Generated: {formatDateTime(data?.generated_at)}</span>
        <span className="inline-flex items-center gap-1">
          <Coins className="h-4 w-4" />
          Net penalties: {formatCurrency(data?.summary.total_penalty_amount ?? 0)}
        </span>
      </div>

      <Dialog open={isRuleDialogOpen} onOpenChange={(open) => (!open ? closeRuleEditor() : null)}>
        <DialogContent className="border-slate-200 bg-white text-slate-900 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingRule?.title || "Edit rule"}</DialogTitle>
            <DialogDescription className="text-slate-600">
              Rule settings update will be saved to platform configuration immediately.
            </DialogDescription>
          </DialogHeader>

          {!editingRule || !ruleDraft ? (
            <div className="py-6 text-sm text-slate-600">Loading rule details...</div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Penalty amount (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={ruleDraft.penalty_amount ?? 0}
                  className="border-slate-200 bg-white text-slate-900"
                  onChange={(event) => onRuleNumberChange("penalty_amount", event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Dispatch delay (minutes)</Label>
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  value={ruleDraft.dispatch_delay_minutes ?? 1}
                  className="border-slate-200 bg-white text-slate-900"
                  onChange={(event) =>
                    onRuleNumberChange("dispatch_delay_minutes", event.target.value)
                  }
                />
                <p className="text-xs text-slate-500">
                  Example: 10 means penalty applies after 10 minutes (0.1667 hours).
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeRuleEditor} disabled={ruleMutation.isPending}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void saveRule()} disabled={ruleMutation.isPending || !ruleDraft}>
              {ruleMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}