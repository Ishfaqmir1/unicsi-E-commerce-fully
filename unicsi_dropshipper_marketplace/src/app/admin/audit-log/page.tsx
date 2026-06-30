"use client";

import { useState, useEffect, useCallback } from "react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  ShoppingCart, Package, Users, Wallet, Settings,
  Shield, HelpCircle, BarChart3, RefreshCw, ChevronLeft, ChevronRight,
} from "lucide-react";

interface ActivityLog {
  id: string;
  action_type: string;
  target_id: string | null;
  target_type: string;
  createdAt: string;
  result: "SUCCESS" | "FAILED";
  reason: string | null;
  metadata: {
    summary?: string;
    method?: string;
    path?: string;
    statusCode?: number;
    body?: Record<string, unknown>;
  };
  actor: {
    name: string;
    email: string;
    accessRole?: { name: string };
  };
}

interface Pagination {
  total: number;
  page: number;
  pages: number;
}

// ─── Legacy action_type transformer ────────────────────────────────────────
// Old format: "PATCH_ORDERS_UUID_REASSIGN" → "Reassigned order courier"
const LEGACY_PATTERNS: Array<{
  test: (s: string) => boolean;
  label: string;
  category: string;
}> = [
  { test: s => s.includes("REASSIGN"),           label: "Reassigned order courier",       category: "Order" },
  { test: s => s.includes("ORDERS") && s.includes("STATUS"), label: "Updated order status", category: "Order" },
  { test: s => s.includes("VERIFY_PAYMENT"),     label: "Verified bulk order payment",    category: "Payment" },
  { test: s => s.includes("REJECT_PAYMENT"),     label: "Rejected bulk order payment",    category: "Payment" },
  { test: s => s.includes("BULK_ORDERS") && s.includes("STATUS"), label: "Updated bulk order status", category: "Bulk Order" },
  { test: s => s.includes("APPROVE"),            label: "Approved product",               category: "Product" },
  { test: s => s.includes("REJECT") && s.includes("PRODUCT"), label: "Rejected product",  category: "Product" },
  { test: s => s.includes("PRODUCTS") && s.includes("STATUS"), label: "Changed product status", category: "Product" },
  { test: s => s.includes("PRODUCTS") && s.includes("DELETE"), label: "Deleted product",  category: "Product" },
  { test: s => s.includes("SUPPLIER_VERIFY"),    label: "Verified supplier KYC",          category: "Supplier" },
  { test: s => s.includes("SUPPLIER") && s.includes("REJECT"), label: "Rejected supplier KYC", category: "Supplier" },
  { test: s => s.includes("SUPPLIER") && s.includes("BLOCK"), label: "Blocked supplier",  category: "Supplier" },
  { test: s => s.includes("SUPPLIER") && s.includes("DELETE"), label: "Deleted supplier", category: "Supplier" },
  { test: s => s.includes("DROPSHIPPER") && s.includes("VERIFY"), label: "Verified dropshipper KYC", category: "Dropshipper" },
  { test: s => s.includes("DROPSHIPPER") && s.includes("REJECT"), label: "Rejected dropshipper KYC", category: "Dropshipper" },
  { test: s => s.includes("RESELLER") && s.includes("STATUS"), label: "Updated dropshipper status", category: "Dropshipper" },
  { test: s => s.includes("PAYOUTS") && s.includes("SETTLEMENT"), label: "Processed settlement", category: "Payout" },
  { test: s => s.includes("COD"),                label: "Marked COD as remitted",         category: "Payout" },
  { test: s => s.includes("ACCESS_ROLES") && s.includes("POST"), label: "Created admin role", category: "Team" },
  { test: s => s.includes("ACCESS_ROLES") && s.includes("PATCH"), label: "Updated admin role", category: "Team" },
  { test: s => s.includes("ACCESS_ROLES") && s.includes("DELETE"), label: "Deleted admin role", category: "Team" },
  { test: s => s.includes("ACCESS_MEMBERS") && s.includes("POST"), label: "Added team member", category: "Team" },
  { test: s => s.includes("ACCESS_MEMBERS") && s.includes("DELETE"), label: "Removed team member", category: "Team" },
  { test: s => s.includes("SUPPORT") && s.includes("TICKETS"), label: "Updated support ticket", category: "Support" },
  { test: s => s.includes("CATEGORIES") && s.includes("POST"), label: "Created product category", category: "Product" },
  { test: s => s.includes("CATEGORIES") && s.includes("PUT"), label: "Updated product category", category: "Product" },
  { test: s => s.includes("CATEGORIES") && s.includes("DELETE"), label: "Deleted product category", category: "Product" },
  { test: s => s.includes("PAYMENT_CONFIG"),     label: "Updated payment config",         category: "Settings" },
  { test: s => s.includes("BULK_ORDER") && s.includes("CONFIG"), label: "Updated bulk order config", category: "Settings" },
  { test: s => s.includes("PLATFORM_COLLECTION"), label: "Updated collection account",    category: "Settings" },
];

/**
 * Detects if a string is the old raw format (contains underscores + HTTP verbs)
 * and converts it to a human-readable label.
 */
function resolveActionLabel(raw: string): { label: string; category: string } {
  const isLegacy = /^(POST|PATCH|PUT|DELETE|GET)_/.test(raw);
  if (!isLegacy) {
    // Already human-readable (new format)
    return { label: raw, category: "" };
  }

  const upper = raw.toUpperCase();
  for (const p of LEGACY_PATTERNS) {
    if (p.test(upper)) return { label: p.label, category: p.category };
  }

  // Final fallback: make it readable by stripping method + UUIDs
  const withoutMethod = raw.replace(/^(POST|PATCH|PUT|DELETE|GET)_/i, "");
  const withoutUuids  = withoutMethod.replace(/[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/gi, "").replace(/_+/g, " ").trim();
  const readable = withoutUuids.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return { label: readable, category: "" };
}

// ─── Category → style + icon ────────────────────────────────────────────────
const CATEGORY_CONFIG: Record<string, {
  color: string; bg: string; icon: React.ComponentType<{ className?: string }>;
}> = {
  Order:        { color: "text-blue-400",    bg: "bg-blue-500/15 border-blue-500/30",    icon: ShoppingCart },
  "Bulk Order": { color: "text-indigo-400",  bg: "bg-indigo-500/15 border-indigo-500/30", icon: ShoppingCart },
  Payment:      { color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/30", icon: Wallet },
  Product:      { color: "text-amber-400",   bg: "bg-amber-500/15 border-amber-500/30",  icon: Package },
  Supplier:     { color: "text-orange-400",  bg: "bg-orange-500/15 border-orange-500/30", icon: Users },
  Dropshipper:  { color: "text-violet-400",  bg: "bg-violet-500/15 border-violet-500/30", icon: Users },
  Payout:       { color: "text-green-400",   bg: "bg-green-500/15 border-green-500/30",  icon: Wallet },
  Team:         { color: "text-sky-400",     bg: "bg-sky-500/15 border-sky-500/30",      icon: Shield },
  Support:      { color: "text-pink-400",    bg: "bg-pink-500/15 border-pink-500/30",    icon: HelpCircle },
  Settings:     { color: "text-slate-400",   bg: "bg-slate-500/15 border-slate-500/30",  icon: Settings },
};
const DEFAULT_CAT = { color: "text-muted-foreground", bg: "bg-muted/40 border-border", icon: BarChart3 };
const ALL_CATEGORIES = Object.keys(CATEGORY_CONFIG);

// ─── Helpers ────────────────────────────────────────────────────────────────
function timeAgo(date: string) {
  const diff = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
function getInitials(name: string) {
  return name?.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2) || "?";
}

// ─── Page ────────────────────────────────────────────────────────────────────
export default function AuditLogPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState<Pagination>({ total: 0, page: 1, pages: 1 });
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [page, setPage] = useState(1);

  const fetchLogs = useCallback(async (p: number) => {
    try {
      setLoading(true);
      const res = await apiClient.get(`admin/access/activity-logs?page=${p}&limit=20`);
      setLogs(res.data || []);
      if (res.pagination) setPagination(res.pagination);
    } catch {
      toast.error("Failed to fetch activity logs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchLogs(page); }, [page, fetchLogs]);

  // Resolve each log's display values (handles both old + new format)
  const resolvedLogs = logs.map(log => {
    const { label, category: legacyCat } = resolveActionLabel(log.action_type);
    const displayCategory = log.target_type && CATEGORY_CONFIG[log.target_type]
      ? log.target_type
      : (legacyCat || log.target_type || "General");
    return { ...log, displayLabel: label, displayCategory };
  });

  const filtered = categoryFilter === "All"
    ? resolvedLogs
    : resolvedLogs.filter(l => l.displayCategory === categoryFilter);

  const todayCount  = logs.filter(l => new Date(l.createdAt).toDateString() === new Date().toDateString()).length;
  const failedCount = logs.filter(l => l.result === "FAILED").length;
  const teamCount   = logs.filter(l => l.target_type === "Team" || l.action_type.includes("ACCESS")).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Activity Timeline</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Complete trail of every admin action on the platform</p>
        </div>
        <button
          onClick={() => fetchLogs(page)}
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground border rounded-lg px-3 py-1.5 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Events",   value: pagination.total, icon: BarChart3,  color: "text-blue-400",    bg: "bg-blue-500/10" },
          { label: "Today",           value: todayCount,       icon: RefreshCw,  color: "text-emerald-400", bg: "bg-emerald-500/10" },
          { label: "Failed Actions",  value: failedCount,      icon: Shield,     color: "text-red-400",     bg: "bg-red-500/10" },
          { label: "Team Changes",    value: teamCount,        icon: Users,      color: "text-violet-400",  bg: "bg-violet-500/10" },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="flex items-center justify-between border rounded-xl p-4 bg-card">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">{label}</p>
              <p className="text-3xl font-bold mt-1">{value}</p>
            </div>
            <div className={`${bg} p-3 rounded-lg`}>
              <Icon className={`w-5 h-5 ${color}`} />
            </div>
          </div>
        ))}
      </div>

      {/* Timeline */}
      <div className="border rounded-xl bg-card overflow-hidden">
        {/* Filter pills */}
        <div className="flex items-center gap-2 p-4 border-b bg-muted/20 flex-wrap">
          {["All", ...ALL_CATEGORIES].map(cat => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                categoryFilter === cat
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground shrink-0">
            {filtered.length} of {pagination.total} events
          </span>
        </div>

        {/* Log entries */}
        <div className="divide-y">
          {loading ? (
            <div className="py-16 text-center text-muted-foreground text-sm">Loading activity…</div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground text-sm">No activity recorded yet.</div>
          ) : (
            filtered.map((log) => {
              const cfg = CATEGORY_CONFIG[log.displayCategory] || DEFAULT_CAT;
              const Icon = cfg.icon;
              const summary = log.metadata?.summary;

              return (
                <div key={log.id} className="flex items-start gap-4 px-5 py-4 hover:bg-muted/10 transition-colors">
                  {/* Icon bubble */}
                  <div className={`shrink-0 w-9 h-9 rounded-full border flex items-center justify-center mt-0.5 ${cfg.bg}`}>
                    <Icon className={`w-4 h-4 ${cfg.color}`} />
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    {/* Title row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${cfg.bg} ${cfg.color}`}>
                        {log.displayCategory}
                      </span>
                      <span className="text-sm font-semibold text-foreground">{log.displayLabel}</span>
                      {log.result === "FAILED" && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-red-500/15 border-red-500/30 text-red-400 uppercase tracking-wider">
                          Failed
                        </span>
                      )}
                    </div>

                    {/* Summary (new format) or reason */}
                    {summary && (
                      <p className="text-sm text-muted-foreground mt-0.5">{summary}</p>
                    )}
                    {log.reason && (
                      <p className="text-xs text-muted-foreground mt-0.5 italic">
                        Note: {log.reason}
                      </p>
                    )}

                    {/* Actor: Avatar + Name + Role + Time */}
                    <div className="flex items-center gap-2 mt-2">
                      <div className="w-5 h-5 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-[9px] font-bold text-primary shrink-0">
                        {getInitials(log.actor?.name || "")}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">{log.actor?.name || "Unknown user"}</span>
                        {log.actor?.accessRole?.name && (
                          <> · <span className="text-primary/80">{log.actor.accessRole.name}</span></>
                        )}
                        {" · "}
                        <span title={new Date(log.createdAt).toLocaleString()}>{timeAgo(log.createdAt)}</span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {pagination.pages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t bg-muted/10">
            <span className="text-xs text-muted-foreground">Page {pagination.page} of {pagination.pages}</span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage(p => p - 1)}
                className="flex items-center gap-1 px-3 py-1.5 text-xs border rounded-lg disabled:opacity-40 hover:bg-muted transition-colors"
              >
                <ChevronLeft className="w-3 h-3" /> Previous
              </button>
              <button
                disabled={page >= pagination.pages}
                onClick={() => setPage(p => p + 1)}
                className="flex items-center gap-1 px-3 py-1.5 text-xs border rounded-lg disabled:opacity-40 hover:bg-muted transition-colors"
              >
                Next <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
