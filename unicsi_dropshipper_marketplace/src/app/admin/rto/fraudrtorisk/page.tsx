"use client";

import { type ComponentType, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  ListFilter,
  Ban,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  Users,
  XCircle,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
  type FraudRtoRiskRow,
  useFraudRtoRisk,
  useUpdateFraudRtoRiskOverride,
} from "@/hooks/useFraudRtoRisk";

const PAGE_SIZE = 20;

const toDateInput = (date: Date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getDefaultDateWindow = () => {
  const today = new Date();
  const endDate = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - 29);
  return { startDate: toDateInput(startDate), endDate: toDateInput(endDate) };
};

const defaultDateWindow = getDefaultDateWindow();

const formatPercent = (value: number) => `${Number(value || 0).toFixed(2)}%`;

function StatCard({
  label,
  value,
  sub,
  tone,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  sub: string;
  tone: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between pt-6">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={cn("mt-1 text-3xl font-bold", tone)}>{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
        </div>
        <div className="rounded-lg bg-secondary/60 p-2">
          <Icon className={cn("h-5 w-5", tone)} />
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
  const pages = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    if (page <= 3) return [1, 2, 3, 4, 5];
    if (page >= totalPages - 2) {
      return [
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }
    return [page - 2, page - 1, page, page + 1, page + 2];
  }, [page, totalPages]);

  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      {pages.map((pageNo) => (
        <Button
          key={pageNo}
          type="button"
          variant={pageNo === page ? "default" : "outline"}
          size="sm"
          className="h-8 min-w-8 px-2"
          onClick={() => onPageChange(pageNo)}
        >
          {pageNo}
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8"
        disabled={page >= totalPages}
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}

export default function FraudRTORiskPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [overrideMessage, setOverrideMessage] = useState<string | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery]);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useFraudRtoRisk({
    page,
    limit: PAGE_SIZE,
    search: searchQuery,
    sortBy: "risk_score",
    sortOrder: "desc",
    startDate: defaultDateWindow.startDate,
    endDate: defaultDateWindow.endDate,
  });

  const overrideMutation = useUpdateFraudRtoRiskOverride();

  const rows = data?.risk_register?.rows ?? [];
  const pagination = data?.risk_register?.pagination;
  const totalItems = pagination?.totalItems ?? 0;
  const totalPages = pagination?.totalPages ?? 1;
  const currentPage = pagination?.page ?? page;
  const thresholds = data?.thresholds ?? null;

  const updateOverride = async (
    row: FraudRtoRiskRow,
    targetMode: "whitelist" | "blocklist",
  ) => {
    setOverrideMessage(null);
    setOverrideError(null);
    const nextMode = row.override === targetMode ? "none" : targetMode;
    try {
      await overrideMutation.mutateAsync({
        dropshipper_id: row.dropshipperId,
        reseller_id: row.resellerId || undefined,
        mode: nextMode,
      });
      const humanLabel =
        nextMode === "none"
          ? "Override cleared."
          : `${nextMode === "whitelist" ? "Whitelist" : "Blocklist"} applied.`;
      setOverrideMessage(`${row.name}: ${humanLabel}`);
    } catch (mutationError) {
      const message =
        mutationError instanceof Error
          ? mutationError.message
          : "Failed to update override.";
      setOverrideError(message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Fraud & RTO Risk</h1>
        <p className="text-muted-foreground">
          Monitor dropshipper risk and apply manual whitelist/blocklist controls.
        </p>
      </div>

      {isError ? (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="space-y-3 py-6">
            <p className="text-sm font-semibold text-destructive">
              Unable to load Fraud & RTO risk data.
            </p>
            <p className="text-sm text-muted-foreground">
              {error instanceof Error ? error.message : "Unknown error"}
            </p>
            <Button type="button" variant="outline" onClick={() => void refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <StatCard
          label="Total Dropshippers"
          value={data?.summary?.total_dropshippers ?? 0}
          sub="Accounts monitored in current scan"
          tone="text-primary"
          icon={Users}
        />
        <StatCard
          label="Auto-Blocked"
          value={data?.summary?.auto_blocked ?? 0}
          sub="Automatic risk control"
          tone="text-red-600"
          icon={Ban}
        />
        <StatCard
          label="Filtered Rows"
          value={data?.risk_register?.totals?.filtered_rows ?? 0}
          sub="Rows matching current filters"
          tone="text-emerald-600"
          icon={ListFilter}
        />
      </div>
      <div className="space-y-6">
          <Card>
            <CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle>Dropshipper risk register</CardTitle>
                <CardDescription>Live risk register with manual override controls.</CardDescription>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search dropshipper name or ID"
                  className="pl-9"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {overrideMessage ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                  {overrideMessage}
                </div>
              ) : null}
              {overrideError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {overrideError}
                </div>
              ) : null}

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Dropshipper</TableHead>
                      <TableHead>30d Orders</TableHead>
                      <TableHead>RTO</TableHead>
                      <TableHead>Override</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                          Loading risk register...
                        </TableCell>
                      </TableRow>
                    ) : rows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                          {searchQuery
                            ? "No dropshipper found for this search."
                            : "No dropshipper found for current range."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      rows.map((row) => (
                        <TableRow key={row.dropshipperId}>
                          <TableCell>
                            <p className="font-semibold">{row.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {row.store || "Unlinked"} - {row.resellerId || row.dropshipperId}
                            </p>
                          </TableCell>
                          <TableCell>
                            <span className="font-semibold">{row.totalOrders}</span>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "font-semibold",
                              row.rto >= (thresholds?.disableCodRto ?? 35)
                                ? "text-red-700"
                                : "",
                            )}
                          >
                            {formatPercent(row.rto)}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={overrideMutation.isPending}
                                className={cn(
                                  "h-8 border-emerald-400/60 text-emerald-700 hover:bg-emerald-50",
                                  row.override === "whitelist"
                                    ? "bg-blue-50 text-blue-700 border-blue-500"
                                    : "",
                                )}
                                onClick={() => void updateOverride(row, "whitelist")}
                              >
                                {overrideMutation.isPending ? (
                                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                ) : null}
                                {row.override === "whitelist" ? (
                                  <BadgeCheck className="mr-1 h-4 w-4 text-blue-600" />
                                ) : null}
                                Whitelist
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={overrideMutation.isPending}
                                className={cn(
                                  "h-8 border-red-400/60 text-red-700 hover:bg-red-50",
                                  row.override === "blocklist"
                                    ? "bg-red-100 text-red-800 border-red-500"
                                    : "",
                                )}
                                onClick={() => void updateOverride(row, "blocklist")}
                              >
                                {overrideMutation.isPending ? (
                                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                ) : null}
                                {row.override === "blocklist" ? (
                                  <XCircle className="mr-1 h-4 w-4 text-red-600" />
                                ) : null}
                                {row.override === "blocklist" ? "Blocked" : "Blocklist"}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  Showing {rows.length} of {totalItems} filtered dropshippers
                </p>
                <Pagination page={currentPage} totalPages={totalPages} onPageChange={setPage} />
              </div>
            </CardContent>
          </Card>
      </div>
    </div>
  );
}