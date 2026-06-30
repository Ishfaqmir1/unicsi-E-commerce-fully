"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Search, 
  Inbox, 
  CheckCircle2, 
  Clock, 
  Mail, 
  Phone, 
  User, 
  FileText,
  Filter
} from "lucide-react";
import {
  NEWSLETTER_SUBSCRIPTION_MESSAGE,
  type ContactQueryStatus,
  useContactQueries,
  useUpdateContactQuery,
} from "@/hooks/useContactQueries";

const PAGE_SIZE = 10;

const statusBadgeClass: Record<ContactQueryStatus, string> = {
  NEW: "border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-50",
  CONTACTED: "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50",
  CLOSED: "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50",
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const statusLabel = (status: ContactQueryStatus) =>
  status.replace(/_/g, " ");

export default function ContactQueriesPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ContactQueryStatus>("ALL");
  const [queryType, setQueryType] = useState<"all" | "contact" | "subscription">("all");
  const [selectedQueryId, setSelectedQueryId] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ContactQueryStatus>("NEW");
  const [reviewNotes, setReviewNotes] = useState("");
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useContactQueries({
    page,
    limit: PAGE_SIZE,
    search,
    status: statusFilter,
    type: queryType,
  });
  const updateQuery = useUpdateContactQuery();

  const rows = data?.rows ?? [];
  const stats = data?.stats;
  const pagination = data?.pagination;
  const totalPages = pagination?.totalPages ?? 1;

  const selectedQuery = useMemo(
    () => rows.find((row) => row.query_id === selectedQueryId) ?? null,
    [rows, selectedQueryId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, queryType]);

  useEffect(() => {
    if (!selectedQueryId && rows.length > 0) {
      setSelectedQueryId(rows[0].query_id);
    }
  }, [rows, selectedQueryId]);

  useEffect(() => {
    if (!selectedQuery) return;
    setReviewStatus(selectedQuery.status);
    setReviewNotes(selectedQuery.admin_notes || "");
    setSaveSuccessMessage(null);
    updateQuery.reset();
  }, [selectedQuery]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedQuery) return false;
    return (
      reviewStatus !== selectedQuery.status ||
      reviewNotes.trim() !== String(selectedQuery.admin_notes || "").trim()
    );
  }, [reviewNotes, reviewStatus, selectedQuery]);

  const handleSaveReview = async () => {
    if (!selectedQuery) return;
    setSaveSuccessMessage(null);
    try {
      await updateQuery.mutateAsync({
        queryId: selectedQuery.query_id,
        status: reviewStatus,
        adminNotes: reviewNotes,
      });
      setSaveSuccessMessage("Query updated successfully.");
    } catch {
      setSaveSuccessMessage(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-4 md:p-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Contact Queries</h1>
          <p className="text-muted-foreground">
            Manage your website submissions and newsletter subscriptions in one place.
          </p>
        </div>
        <Tabs 
          value={queryType} 
          onValueChange={(v) => setQueryType(v as any)} 
          className="w-full md:w-auto"
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="contact">Queries</TabsTrigger>
            <TabsTrigger value="subscription">Subscribers</TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      {/* Stats Section */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total" value={stats?.total} icon={<Inbox className="h-4 w-4" />} />
        <StatCard title="New" value={stats?.NEW} color="text-sky-600" icon={<Clock className="h-4 w-4" />} />
        <StatCard title="Contacted" value={stats?.CONTACTED} color="text-amber-600" icon={<Phone className="h-4 w-4" />} />
        <StatCard title="Closed" value={stats?.CLOSED} color="text-emerald-600" icon={<CheckCircle2 className="h-4 w-4" />} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Inbox Card */}
        <Card className="lg:col-span-2 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-xl">
                  {queryType === "subscription" ? "Subscribed Users" : "Query Inbox"}
                </CardTitle>
                <CardDescription>
                  Reviewing page {pagination?.page} of {totalPages}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, email, or message..."
                  className="pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
                <SelectTrigger className="w-full md:w-[180px]">
                  <Filter className="mr-2 h-4 w-4" />
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Status</SelectItem>
                  <SelectItem value="NEW">New</SelectItem>
                  <SelectItem value="CONTACTED">Contacted</SelectItem>
                  <SelectItem value="CLOSED">Closed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="overflow-hidden rounded-lg border bg-card">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="w-[200px]">Contact Info</TableHead>
                    <TableHead>Message Preview</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <LoadingRows />
                  ) : rows.length === 0 ? (
                    <EmptyRow queryType={queryType} />
                  ) : (
                    rows.map((query) => (
                      <TableRow
                        key={query.query_id}
                        className={`cursor-pointer transition-colors hover:bg-muted/30 ${
                          selectedQueryId === query.query_id ? "bg-muted/60" : ""
                        }`}
                        onClick={() => setSelectedQueryId(query.query_id)}
                      >
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-semibold text-foreground">
                              {[query.first_name, query.last_name].filter(Boolean).join(" ")}
                            </span>
                            <span className="text-xs text-muted-foreground">{query.email}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="max-w-[200px] truncate text-sm text-muted-foreground">
                            {query.message === NEWSLETTER_SUBSCRIPTION_MESSAGE
                              ? "Newsletter Signup"
                              : query.message}
                          </p>
                          <p className="text-[10px] text-muted-foreground/70">
                            {formatDateTime(query.created_at)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={statusBadgeClass[query.status]}>
                            {statusLabel(query.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant={selectedQueryId === query.query_id ? "default" : "ghost"} 
                            size="sm"
                          >
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-muted-foreground">
                Showing {rows.length} of {stats?.total ?? 0} results
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Details / Review Panel */}
        <div className="space-y-6">
          {selectedQuery ? (
            <Card className="sticky top-6 shadow-md border-primary/10">
              <CardHeader className="bg-muted/30 pb-4">
                <CardTitle className="text-lg">Query Details</CardTitle>
                <CardDescription>Review and update status</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 pt-6">
                <div className="grid gap-4">
                  <DetailItem icon={<User />} label="Name" value={`${selectedQuery.first_name} ${selectedQuery.last_name || ""}`} />
                  <DetailItem icon={<Mail />} label="Email" value={selectedQuery.email} />
                  {selectedQuery.mobile && (
                    <DetailItem icon={<Phone />} label="Mobile" value={selectedQuery.mobile} />
                  )}
                </div>

                <div className="space-y-2 rounded-lg bg-muted/40 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <FileText className="h-4 w-4" />
                    {selectedQuery.message === NEWSLETTER_SUBSCRIPTION_MESSAGE ? "Subscription" : "Original Message"}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {selectedQuery.message === NEWSLETTER_SUBSCRIPTION_MESSAGE
                      ? "User subscribed via the website footer newsletter form."
                      : selectedQuery.message}
                  </p>
                </div>

                <div className="space-y-4 pt-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Update Status</label>
                    <Select value={reviewStatus} onValueChange={(v) => setReviewStatus(v as any)}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NEW">New</SelectItem>
                        <SelectItem value="CONTACTED">Contacted</SelectItem>
                        <SelectItem value="CLOSED">Closed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium">Internal Admin Notes</label>
                    <Textarea
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Type private notes here..."
                      className="min-h-[120px] resize-none"
                    />
                  </div>
                </div>

                {saveSuccessMessage && (
                  <p className="animate-in fade-in text-center text-sm font-medium text-emerald-600">
                    {saveSuccessMessage}
                  </p>
                )}

                <Button
                  className="w-full"
                  disabled={!hasUnsavedChanges || updateQuery.isPending}
                  onClick={handleSaveReview}
                >
                  {updateQuery.isPending ? "Saving..." : "Update Query"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card className="flex h-[300px] items-center justify-center border-dashed text-center">
              <div className="p-6">
                <Inbox className="mx-auto h-10 w-10 text-muted-foreground/40" />
                <p className="mt-2 text-sm text-muted-foreground">Select a query to view details</p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

// Helper Components
function StatCard({ title, value, color = "text-foreground", icon }: any) {
  return (
    <Card className="overflow-hidden shadow-sm transition-all hover:shadow-md">
      <CardContent className="p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className={`mt-1 text-3xl font-bold ${color}`}>{value ?? 0}</p>
          </div>
          <div className="rounded-full bg-muted p-2 text-muted-foreground">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function DetailItem({ icon, label, value }: any) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <div className="mt-0.5 text-muted-foreground">
        {icon && (typeof icon === 'object' ? { ...icon, props: { ...icon.props, className: "h-4 w-4" } } : icon)}
      </div>
      <div>
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground/70">{label}</p>
        <p className="font-medium text-foreground">{value}</p>
      </div>
    </div>
  );
}

function LoadingRows() {
  return (
    <TableRow>
      <TableCell colSpan={4} className="py-20 text-center">
        <div className="flex flex-col items-center gap-2">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Fetching records...</p>
        </div>
      </TableCell>
    </TableRow>
  );
}

function EmptyRow({ queryType }: { queryType: string }) {
  return (
    <TableRow>
      <TableCell colSpan={4} className="py-20 text-center text-muted-foreground">
        <Inbox className="mx-auto mb-2 h-10 w-10 opacity-20" />
        No {queryType === "subscription" ? "subscriptions" : "queries"} found.
      </TableCell>
    </TableRow>
  );
}