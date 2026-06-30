"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import {
  type AdminSupportTicketPriority,
  type AdminSupportTicketStatus,
  useAdminSupportTickets,
  useUpdateAdminSupportTicket,
} from "@/hooks/useAdminSupportTickets";

const PAGE_SIZE = 5;

const statusBadgeClass: Record<AdminSupportTicketStatus, string> = {
  OPEN: "bg-red-100 text-red-700 border border-red-200",
  IN_PROGRESS: "bg-amber-100 text-amber-700 border border-amber-200",
  RESOLVED: "bg-emerald-100 text-emerald-700 border border-emerald-200",
  CLOSED: "bg-zinc-200 text-zinc-700 border border-zinc-300",
};

const priorityBadgeClass: Record<AdminSupportTicketPriority, string> = {
  HIGH: "bg-rose-100 text-rose-700 border border-rose-200",
  MEDIUM: "bg-orange-100 text-orange-700 border border-orange-200",
  LOW: "bg-sky-100 text-sky-700 border border-sky-200",
};

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const statusLabel = (status: AdminSupportTicketStatus) =>
  status.replace(/_/g, " ");

export default function SupportTicketsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | AdminSupportTicketStatus>(
    "ALL",
  );
  const [priorityFilter, setPriorityFilter] = useState<
    "ALL" | AdminSupportTicketPriority
  >("ALL");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useAdminSupportTickets({
    page,
    limit: PAGE_SIZE,
    search,
    status: statusFilter,
    priority: priorityFilter,
  });
  const updateTicketMutation = useUpdateAdminSupportTicket();
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  const rows = data?.rows ?? [];
  const pagination = data?.pagination;
  const totalPages = pagination?.totalPages ?? 1;
  const stats = data?.stats;

  const selectedTicket = useMemo(
    () => rows.find((row) => row.ticket_id === selectedTicketId) ?? null,
    [rows, selectedTicketId],
  );

  const [reviewStatus, setReviewStatus] = useState<AdminSupportTicketStatus>("OPEN");
  const [reviewPriority, setReviewPriority] =
    useState<AdminSupportTicketPriority>("MEDIUM");
  const [reviewNotes, setReviewNotes] = useState("");

  const selectedTicketAttachments = useMemo(
    () =>
      Array.isArray(selectedTicket?.attachments)
        ? selectedTicket.attachments.filter(
            (attachment) => attachment && typeof attachment.url === "string" && attachment.url.trim(),
          )
        : [],
    [selectedTicket],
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
  }, [statusFilter, priorityFilter]);

  useEffect(() => {
    if (!selectedTicketId && rows.length > 0) {
      setSelectedTicketId(rows[0].ticket_id);
      return;
    }

    if (selectedTicketId && !rows.some((row) => row.ticket_id === selectedTicketId)) {
      setSelectedTicketId(rows[0]?.ticket_id || null);
    }
  }, [rows, selectedTicketId]);

  useEffect(() => {
    if (!selectedTicket) return;
    setReviewStatus(selectedTicket.status);
    setReviewPriority(selectedTicket.priority);
    setReviewNotes(selectedTicket.admin_notes || "");
    setSaveSuccessMessage(null);
    updateTicketMutation.reset();
  }, [selectedTicket]);

  const hasUnsavedChanges = useMemo(() => {
    if (!selectedTicket) return false;
    const originalNotes = String(selectedTicket.admin_notes || "").trim();
    const currentNotes = String(reviewNotes || "").trim();
    return (
      reviewStatus !== selectedTicket.status ||
      reviewPriority !== selectedTicket.priority ||
      currentNotes !== originalNotes
    );
  }, [reviewNotes, reviewPriority, reviewStatus, selectedTicket]);

  const handleSaveReview = async () => {
    if (!selectedTicket) return;

    try {
      setSaveSuccessMessage(null);
      await updateTicketMutation.mutateAsync({
        ticketId: selectedTicket.ticket_id,
        status: reviewStatus,
        priority: reviewPriority,
        adminNotes: reviewNotes,
      });
      setSaveSuccessMessage("Ticket updated successfully.");
    } catch {
      setSaveSuccessMessage(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Supplier Support Tickets</h1>
        <p className="text-muted-foreground">
          Supplier-raised tickets are reviewed here by the admin team.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-2xl font-semibold">{stats?.total ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Open</p>
            <p className="text-2xl font-semibold text-red-600">{stats?.OPEN ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">In Progress</p>
            <p className="text-2xl font-semibold text-amber-600">
              {stats?.IN_PROGRESS ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Resolved</p>
            <p className="text-2xl font-semibold text-emerald-600">
              {stats?.RESOLVED ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Closed</p>
            <p className="text-2xl font-semibold text-zinc-700">{stats?.CLOSED ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ticket Queue</CardTitle>
          <CardDescription>Showing {PAGE_SIZE} records per page</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by ticket no, subject, supplier name, email"
              className="md:col-span-2"
            />
            <Select
              value={statusFilter}
              onValueChange={(value) =>
                setStatusFilter(value as "ALL" | AdminSupportTicketStatus)
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Filter status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Status</SelectItem>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                <SelectItem value="RESOLVED">Resolved</SelectItem>
                <SelectItem value="CLOSED">Closed</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={priorityFilter}
              onValueChange={(value) =>
                setPriorityFilter(value as "ALL" | AdminSupportTicketPriority)
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Filter priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Priority</SelectItem>
                <SelectItem value="HIGH">High</SelectItem>
                <SelectItem value="MEDIUM">Medium</SelectItem>
                <SelectItem value="LOW">Low</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Issue</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      Loading support tickets...
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      No support tickets found.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((ticket) => (
                    <TableRow
                      key={ticket.ticket_id}
                      className={
                        selectedTicketId === ticket.ticket_id ? "bg-muted/40" : undefined
                      }
                    >
                      <TableCell>
                        <p className="font-medium">{ticket.ticket_number}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {ticket.subject}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium">{ticket.supplierName || "Unknown"}</p>
                        <p className="text-xs text-muted-foreground">
                          {ticket.supplierEmail || ticket.requester_email}
                        </p>
                      </TableCell>
                      <TableCell>{ticket.issue_type}</TableCell>
                      <TableCell>
                        <Badge className={statusBadgeClass[ticket.status]}>
                          {statusLabel(ticket.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge className={priorityBadgeClass[ticket.priority]}>
                          {ticket.priority}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDateTime(ticket.created_at)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant={
                            selectedTicketId === ticket.ticket_id
                              ? "default"
                              : "outline"
                          }
                          size="sm"
                          onClick={() => setSelectedTicketId(ticket.ticket_id)}
                        >
                          Review
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Page {pagination?.page ?? 1} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedTicket ? (
        <Card>
          <CardHeader>
            <CardTitle>Review Ticket: {selectedTicket.ticket_number}</CardTitle>
            <CardDescription>
              {selectedTicket.subject} | {selectedTicket.issue_type}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Requester</p>
                <p className="text-sm font-medium">
                  {selectedTicket.supplierName || "Unknown Supplier"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {selectedTicket.requester_email}
                </p>
                <p className="text-sm text-muted-foreground">
                  CC: {selectedTicket.cc_email || "None"}
                </p>
                <p className="text-sm text-muted-foreground">
                  {selectedTicket.supplierPhone || "-"}
                </p>
              </div>
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Description</p>
                <p className="whitespace-pre-wrap rounded-md border bg-muted/20 p-3 text-sm">
                  {selectedTicket.description}
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-md border bg-muted/10 p-3">
                <p className="text-xs text-muted-foreground">Created</p>
                <p className="text-sm font-medium">
                  {formatDateTime(selectedTicket.created_at)}
                </p>
              </div>
              <div className="rounded-md border bg-muted/10 p-3">
                <p className="text-xs text-muted-foreground">Resolved</p>
                <p className="text-sm font-medium">
                  {formatDateTime(selectedTicket.resolved_at)}
                </p>
              </div>
              <div className="rounded-md border bg-muted/10 p-3">
                <p className="text-xs text-muted-foreground">Closed</p>
                <p className="text-sm font-medium">
                  {formatDateTime(selectedTicket.closed_at)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Attachments</p>
              {selectedTicketAttachments.length === 0 ? (
                <p className="rounded-md border bg-muted/10 p-3 text-sm text-muted-foreground">
                  No attachment uploaded by supplier.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedTicketAttachments.map((attachment, index) => (
                    <a
                      key={`${attachment.url}-${index}`}
                      href={attachment.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-muted/20"
                    >
                      <span className="truncate">
                        {attachment.fileName || `Attachment ${index + 1}`}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {(Number(attachment.sizeBytes) || 0) > 0
                          ? `${Math.max(1, Math.round((Number(attachment.sizeBytes) || 0) / 1024))} KB`
                          : "Open"}
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <Select
                value={reviewStatus}
                onValueChange={(value) =>
                  setReviewStatus(value as AdminSupportTicketStatus)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Update status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OPEN">Open</SelectItem>
                  <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
                  <SelectItem value="RESOLVED">Resolved</SelectItem>
                  <SelectItem value="CLOSED">Closed</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={reviewPriority}
                onValueChange={(value) =>
                  setReviewPriority(value as AdminSupportTicketPriority)
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Update priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="LOW">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Admin Notes</p>
              <Textarea
                value={reviewNotes}
                onChange={(event) => setReviewNotes(event.target.value)}
                placeholder="Add internal notes for this ticket..."
                rows={4}
              />
            </div>

            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Last updated: {formatDateTime(selectedTicket.updated_at)}
              </p>
              <Button
                type="button"
                onClick={() => void handleSaveReview()}
                disabled={updateTicketMutation.isPending || !hasUnsavedChanges}
              >
                {updateTicketMutation.isPending
                  ? "Saving..."
                  : hasUnsavedChanges
                    ? "Save Ticket Update"
                    : "No Changes"}
              </Button>
            </div>

            {updateTicketMutation.isError ? (
              <p className="text-sm text-red-600">
                {updateTicketMutation.error instanceof Error
                  ? updateTicketMutation.error.message
                  : "Failed to update ticket."}
              </p>
            ) : null}
            {saveSuccessMessage ? (
              <p className="text-sm text-emerald-600">
                {saveSuccessMessage}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {isError ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6 text-sm text-red-700">
            {error instanceof Error ? error.message : "Failed to load support tickets."}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
