"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileWarning,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DropshipperKycDocument,
  useDropshipperKycVerifications,
} from "@/hooks/useDropshipperKycVerifications";
import { DropshipperKycDocumentModal } from "@/components/dashboard/dropshipper-kyc-document-modal";

const getStatusBadgeVariant = (status: DropshipperKycDocument["status"]) => {
  if (status === "verified") return "default" as const;
  if (status === "rejected") return "destructive" as const;
  if (status === "pending") return "outline" as const;
  return "secondary" as const;
};

const getStatusIcon = (status: DropshipperKycDocument["status"]) => {
  if (status === "verified") return <CheckCircle className="h-4 w-4 text-green-600" />;
  if (status === "rejected") return <XCircle className="h-4 w-4 text-red-600" />;
  if (status === "pending") return <Clock3 className="h-4 w-4 text-amber-600" />;
  return <FileWarning className="h-4 w-4 text-slate-600" />;
};

export default function DropshipperKycVerificationPage() {
  const PAGE_SIZE = 5;
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [selectedDocument, setSelectedDocument] =
    useState<DropshipperKycDocument | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const {
    documents,
    loading,
    error,
    stats,
    verifyDocument,
    rejectDocument,
    pagination,
    total,
  } = useDropshipperKycVerifications({
    page,
    limit: PAGE_SIZE,
    search: searchQuery,
  });

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      const matchesStatus = !statusFilter || doc.status === statusFilter;
      return matchesStatus;
    });
  }, [documents, statusFilter]);

  const totalPages = Math.max(1, pagination?.totalPages || 1);
  const startItem = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(page * PAGE_SIZE, total);
  const visiblePages = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    if (page <= 3) {
      return [1, 2, 3, 4, 5];
    }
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

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    if (!loading && page > totalPages) {
      setPage(totalPages);
    }
  }, [loading, page, totalPages]);

  const handleViewDocument = (doc: DropshipperKycDocument) => {
    setSelectedDocument(doc);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">
          Dropshipper KYC Verification
        </h1>
        <p className="text-muted-foreground">
          Review dropshipper GST and bank documents, then approve or reject.
        </p>
      </div>

      {error ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6">
            <p className="text-sm text-red-800">{error}</p>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6 text-center">
            <p className="text-3xl font-bold text-slate-700">{stats.incomplete}</p>
            <p className="text-sm text-muted-foreground">Incomplete</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center">
            <p className="text-3xl font-bold text-blue-600">{stats.pending}</p>
            <p className="text-sm text-muted-foreground">Pending</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center">
            <p className="text-3xl font-bold text-green-600">{stats.verified}</p>
            <p className="text-sm text-muted-foreground">Verified</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center">
            <p className="text-3xl font-bold text-red-600">{stats.rejected}</p>
            <p className="text-sm text-muted-foreground">Rejected</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>KYC Submissions</CardTitle>
          <CardDescription>All dropshippers and their KYC review status</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              placeholder="Search by name, email or status..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="flex-1"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={statusFilter === null ? "default" : "outline"}
                onClick={() => setStatusFilter(null)}
              >
                All
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "incomplete" ? "default" : "outline"}
                onClick={() => setStatusFilter("incomplete")}
              >
                Incomplete
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "pending" ? "default" : "outline"}
                onClick={() => setStatusFilter("pending")}
              >
                Pending
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "verified" ? "default" : "outline"}
                onClick={() => setStatusFilter("verified")}
              >
                Verified
              </Button>
              <Button
                size="sm"
                variant={statusFilter === "rejected" ? "default" : "outline"}
                onClick={() => setStatusFilter("rejected")}
              >
                Rejected
              </Button>
            </div>
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dropshipper</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Documents</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredDocuments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      No dropshipper records found
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredDocuments.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium">{doc.dropshipperName}</TableCell>
                      <TableCell className="text-sm">{doc.email}</TableCell>
                      <TableCell className="text-sm">{doc.phone}</TableCell>
                      <TableCell>
                        <Badge variant={doc.documentsComplete ? "default" : "secondary"}>
                          {doc.documentsComplete ? "Complete" : "Incomplete"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getStatusIcon(doc.status)}
                          <Badge variant={getStatusBadgeVariant(doc.status)}>
                            {doc.status}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-2"
                          onClick={() => handleViewDocument(doc)}
                          disabled={loading}
                        >
                          <Eye className="h-4 w-4" />
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Showing {startItem}-{endItem} of {total} dropshippers
            </p>
            {totalPages > 1 ? (
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={page <= 1}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {visiblePages.map((pageNum) => (
                  <Button
                    key={pageNum}
                    variant={pageNum === page ? "default" : "outline"}
                    size="sm"
                    className="h-8 min-w-8 px-2"
                    onClick={() => setPage(pageNum)}
                  >
                    {pageNum}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((prev) => Math.min(totalPages, prev + 1))
                  }
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <DropshipperKycDocumentModal
        document={selectedDocument}
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        onVerify={verifyDocument}
        onReject={rejectDocument}
        loading={loading}
      />
    </div>
  );
}

