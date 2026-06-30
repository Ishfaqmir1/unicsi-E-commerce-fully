"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import RefreshIcon from "@mui/icons-material/Refresh";
import api from "../api";

const GRADIENT = "linear-gradient(135deg, #0097b2 0%, #7ed957 100%)";
const GRADIENT_HOVER = "linear-gradient(135deg, #007a91 0%, #65c040 100%)";

const ISSUE_TYPES = [
  "Order Issue",
  "Payment Issue",
  "Shipping Issue",
  "Product Issue",
  "Account Issue",
  "Return / Refund",
  "Other",
];

const PRIORITIES = ["LOW", "MEDIUM", "HIGH"];

const STATUS_COLORS = {
  OPEN: { bg: "#fff4f4", text: "#c62828", border: "#f8c6c6" },
  IN_PROGRESS: { bg: "#fff8e6", text: "#a96b00", border: "#f5e1a4" },
  RESOLVED: { bg: "#eff9ef", text: "#1b7d3c", border: "#c2ebcf" },
  CLOSED: { bg: "#f1f3f5", text: "#495057", border: "#d9dfe6" },
};

const fieldSx = {
  "& .MuiOutlinedInput-root": {
    borderRadius: "10px",
    background: "#fff",
    "&:hover fieldset": { borderColor: "#0097b2" },
    "&.Mui-focused fieldset": {
      borderColor: "#0097b2",
      boxShadow: "0 0 0 3px rgba(0,151,178,0.1)",
    },
    "&.Mui-disabled": {
      background: "#f4fbfc",
      "& fieldset": { borderColor: "#e0f4f7" },
    },
  },
  "& .MuiInputLabel-root.Mui-focused": { color: "#0097b2" },
  "& .MuiInputBase-input": { color: "#000" },
  "& .MuiInputBase-input.Mui-disabled": {
    color: "#555",
    WebkitTextFillColor: "#555",
  },
};

const formatDateTime = (value) => {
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

const extractErrorMessage = (error, fallback) =>
  String(
    error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      fallback,
  );

const toPlainText = (value) =>
  String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

function FieldLabel({ children, required }) {
  return (
    <Box
      sx={{
        fontSize: "0.78rem",
        fontWeight: 600,
        color: "#0097b2",
        mb: 0.7,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
      }}
    >
      {children}
      {required && <span style={{ color: "#e53935", marginLeft: 3 }}>*</span>}
    </Box>
  );
}

function GradientButton({
  children,
  onClick,
  secondary = false,
  disabled = false,
  type = "button",
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: "10px 28px",
        borderRadius: "10px",
        fontSize: "0.875rem",
        fontWeight: 600,
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.2s ease",
        opacity: disabled ? 0.5 : 1,
        ...(secondary
          ? {
              background: hovered ? GRADIENT : "transparent",
              color: hovered ? "#fff" : "#0097b2",
              border: "1.5px solid #0097b2",
              boxShadow: "none",
            }
          : {
              background: disabled
                ? "#ccc"
                : hovered
                  ? GRADIENT_HOVER
                  : GRADIENT,
              color: "#fff",
              border: "none",
              boxShadow: disabled
                ? "none"
                : hovered
                  ? "0 4px 14px rgba(0,151,178,0.3)"
                  : "0 2px 8px rgba(0,151,178,0.18)",
            }),
      }}
    >
      {children}
    </button>
  );
}

export default function SubmitTicket() {
  const [showCC, setShowCC] = useState(false);
  const [ccEmail, setCcEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [issueType, setIssueType] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [description, setDescription] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [requesterEmail, setRequesterEmail] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [tickets, setTickets] = useState([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [selectedTicketLoading, setSelectedTicketLoading] = useState(false);

  const fileRef = useRef(null);

  const canSubmit = useMemo(() => {
    return (
      subject.trim().length >= 5 &&
      ISSUE_TYPES.includes(issueType) &&
      toPlainText(description).length >= 10 &&
      (!showCC || ccEmail.trim() === "" || /\S+@\S+\.\S+/.test(ccEmail.trim()))
    );
  }, [ccEmail, description, issueType, showCC, subject]);

  const resetForm = () => {
    setSubject("");
    setIssueType("");
    setPriority("MEDIUM");
    setDescription("");
    setCcEmail("");
    setShowCC(false);
    setAttachments([]);
    if (fileRef.current) {
      fileRef.current.value = "";
    }
  };

  const loadProfile = async () => {
    try {
      const response = await api.get("/suppliers/profile/personalDetails");
      const email = String(response?.data?.data?.email || "").trim();
      setRequesterEmail(email || "Unavailable");
    } catch {
      setRequesterEmail("Unavailable");
    }
  };

  const loadTickets = async (selectFirstIfNeeded = false) => {
    try {
      setTicketsLoading(true);
      setTicketsError("");
      const response = await api.get("/suppliers/support/tickets", {
        params: { page: 1, limit: 20 },
      });
      const rows = Array.isArray(response?.data?.data?.tickets)
        ? response.data.data.tickets
        : [];
      setTickets(rows);

      if (rows.length === 0) {
        setSelectedTicketId("");
        setSelectedTicket(null);
        return;
      }

      if (
        selectFirstIfNeeded ||
        !selectedTicketId ||
        !rows.some((row) => row.ticket_id === selectedTicketId)
      ) {
        setSelectedTicketId(rows[0].ticket_id);
      }
    } catch (error) {
      setTicketsError(
        extractErrorMessage(error, "Failed to load your support tickets."),
      );
    } finally {
      setTicketsLoading(false);
    }
  };

  const loadSelectedTicket = async (ticketId) => {
    if (!ticketId) {
      setSelectedTicket(null);
      return;
    }

    try {
      setSelectedTicketLoading(true);
      const response = await api.get(`/suppliers/support/tickets/${ticketId}`);
      setSelectedTicket(response?.data?.data || null);
    } catch (error) {
      setSelectedTicket(null);
      setTicketsError(
        extractErrorMessage(error, "Failed to load selected ticket detail."),
      );
    } finally {
      setSelectedTicketLoading(false);
    }
  };

  useEffect(() => {
    void loadProfile();
    void loadTickets(true);
  }, []);

  useEffect(() => {
    void loadSelectedTicket(selectedTicketId);
  }, [selectedTicketId]);

  const handleAttach = (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setAttachments((prev) => [...prev, ...files].slice(0, 5));
    event.target.value = "";
  };

  const removeAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async () => {
    if (submitting) {
      return;
    }

    if (!canSubmit) {
      setSubmitError(
        "Please fill Subject (min 5), Issue Type, and Description (min 10) before submitting.",
      );
      return;
    }

    try {
      setSubmitting(true);
      setSubmitSuccess("");
      setSubmitError("");

      const payload = new FormData();
      payload.append("subject", subject.trim());
      payload.append("issueType", issueType);
      payload.append("priority", priority);
      payload.append("description", description.trim());
      if (showCC && ccEmail.trim()) {
        payload.append("ccEmail", ccEmail.trim());
      }
      attachments.forEach((file) => {
        payload.append("attachments", file);
      });

      const response = await api.post("/suppliers/support/tickets", payload);

      const createdTicketId = response?.data?.data?.ticket_id || "";
      setSubmitSuccess(
        String(
          response?.data?.message ||
            "Ticket submitted successfully. Our support team will contact you soon.",
        ),
      );
      resetForm();
      await loadTickets(true);
      if (createdTicketId) {
        setSelectedTicketId(createdTicketId);
      }
    } catch (error) {
      setSubmitError(
        extractErrorMessage(error, "Unable to submit ticket right now."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedStatusStyle =
    STATUS_COLORS[String(selectedTicket?.status || "").toUpperCase()] ||
    STATUS_COLORS.OPEN;

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: "#f4fbfc",
        py: 4,
        px: { xs: 2, md: 4 },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 4 }}>
        <Box>
          <Typography
            sx={{
              fontSize: "1.4rem",
              fontWeight: 800,
              color: "#000",
              letterSpacing: "-0.02em",
              lineHeight: 1.2,
            }}
          >
            Submit a Ticket
          </Typography>
          <Typography sx={{ fontSize: "0.8rem", color: "#666", mt: 0.2 }}>
            Raise a support request and track updates in real time
          </Typography>
        </Box>
      </Box>

      {submitSuccess ? (
        <Box
          sx={{
            mb: 3,
            background: "rgba(126,217,87,0.12)",
            border: "1.5px solid rgba(126,217,87,0.4)",
            borderRadius: "12px",
            px: 2.5,
            py: 1.5,
            color: "#2e7d1e",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {submitSuccess}
        </Box>
      ) : null}

      {submitError ? (
        <Box
          sx={{
            mb: 3,
            background: "rgba(229,57,53,0.09)",
            border: "1.5px solid rgba(229,57,53,0.35)",
            borderRadius: "12px",
            px: 2.5,
            py: 1.5,
            color: "#b71c1c",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {submitError}
        </Box>
      ) : null}

      <Paper
        elevation={0}
        sx={{
          borderRadius: "16px",
          border: "1.5px solid #e0f4f7",
          overflow: "hidden",
          boxShadow: "0 2px 16px rgba(0,151,178,0.08)",
          maxWidth: 860,
        }}
      >
        <Box
          sx={{
            px: 3,
            py: 2.5,
            background:
              "linear-gradient(135deg, rgba(0,151,178,0.06) 0%, rgba(126,217,87,0.06) 100%)",
            borderBottom: "1.5px solid #e0f4f7",
          }}
        >
          <Box sx={{ fontSize: "1rem", fontWeight: 700, color: "#000" }}>
            New Support Request
          </Box>
          <Box sx={{ fontSize: "0.8rem", color: "#666", mt: 0.2 }}>
            Share complete details for faster resolution
          </Box>
        </Box>

        <Box sx={{ p: 3 }}>
          <Stack spacing={2.5}>
            <Box>
              <FieldLabel required>Requester</FieldLabel>
              <TextField
                fullWidth
                size="small"
                value={requesterEmail}
                disabled
                sx={fieldSx}
              />
            </Box>

            <Box>
              <button
                type="button"
                onClick={() => setShowCC((value) => !value)}
                style={{
                  padding: "6px 14px",
                  borderRadius: "8px",
                  border: "1.5px solid #0097b2",
                  background: "transparent",
                  color: "#0097b2",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {showCC ? "Hide CC" : "Add CC"}
              </button>

              {showCC ? (
                <Box sx={{ mt: 1.5 }}>
                  <TextField
                    fullWidth
                    size="small"
                    value={ccEmail}
                    onChange={(event) => setCcEmail(event.target.value)}
                    placeholder="example@domain.com"
                    sx={fieldSx}
                  />
                </Box>
              ) : null}
            </Box>

            <Box>
              <FieldLabel required>Subject</FieldLabel>
              <TextField
                fullWidth
                size="small"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Brief summary of your issue"
                sx={fieldSx}
              />
            </Box>

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 2,
              }}
            >
              <Box>
                <FieldLabel required>Issue Type</FieldLabel>
                <FormControl fullWidth size="small">
                  <Select
                    value={issueType}
                    onChange={(event) => setIssueType(event.target.value)}
                    displayEmpty
                    renderValue={(value) =>
                      value || <span style={{ color: "#aaa" }}>Choose</span>
                    }
                    sx={{
                      borderRadius: "10px",
                      background: "#fff",
                      "& fieldset": { borderColor: "#d0eef3" },
                      "&:hover fieldset": { borderColor: "#0097b2" },
                    }}
                  >
                    {ISSUE_TYPES.map((type) => (
                      <MenuItem key={type} value={type}>
                        {type}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
              <Box>
                <FieldLabel required>Priority</FieldLabel>
                <FormControl fullWidth size="small">
                  <Select
                    value={priority}
                    onChange={(event) => setPriority(event.target.value)}
                    sx={{
                      borderRadius: "10px",
                      background: "#fff",
                      "& fieldset": { borderColor: "#d0eef3" },
                      "&:hover fieldset": { borderColor: "#0097b2" },
                    }}
                  >
                    {PRIORITIES.map((item) => (
                      <MenuItem key={item} value={item}>
                        {item}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
            </Box>

            <Box>
              <FieldLabel required>Description</FieldLabel>
              <TextField
                fullWidth
                multiline
                minRows={6}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe the issue with all relevant details."
                sx={fieldSx}
              />
              <Box sx={{ fontSize: "0.72rem", color: "#888", mt: 0.8 }}>
                Minimum 10 characters
              </Box>
            </Box>

            <Box>
              <input
                ref={fileRef}
                type="file"
                hidden
                multiple
                onChange={handleAttach}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "7px 14px",
                  borderRadius: "8px",
                  border: "1.5px dashed #b8e8f0",
                  background: "#f8fdfe",
                  color: "#0097b2",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <AttachFileIcon sx={{ fontSize: 15 }} />
                Attach Files (Max 5)
              </button>

              {attachments.length ? (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1.5 }}>
                  {attachments.map((file, index) => (
                    <Chip
                      key={`${file.name}-${index}`}
                      label={file.name}
                      onDelete={() => removeAttachment(index)}
                      sx={{ maxWidth: 320 }}
                    />
                  ))}
                </Box>
              ) : null}
            </Box>

              <Divider sx={{ borderColor: "#e8f6f9" }} />

            <Stack direction="row" spacing={1.5}>
              <GradientButton
                secondary
                onClick={() => {
                  setSubmitError("");
                  setSubmitSuccess("");
                  resetForm();
                }}
                disabled={submitting}
              >
                Cancel
              </GradientButton>
              <GradientButton
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? "Submitting..." : "Submit Ticket"}
              </GradientButton>
            </Stack>
          </Stack>
        </Box>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          mt: 3,
          borderRadius: "16px",
          border: "1.5px solid #e0f4f7",
          boxShadow: "0 2px 16px rgba(0,151,178,0.08)",
          maxWidth: 860,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            px: 3,
            py: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background:
              "linear-gradient(135deg, rgba(0,151,178,0.04) 0%, rgba(126,217,87,0.04) 100%)",
          }}
        >
          <Typography sx={{ fontWeight: 700, fontSize: "1rem" }}>
            Your Support Tickets
          </Typography>
          <button
            type="button"
            onClick={() => void loadTickets(false)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              border: "1px solid #c5e9ef",
              background: "#fff",
              borderRadius: "8px",
              padding: "6px 12px",
              cursor: "pointer",
              color: "#0b7f94",
              fontWeight: 600,
              fontSize: "0.8rem",
            }}
          >
            <RefreshIcon sx={{ fontSize: 15 }} />
            Refresh
          </button>
        </Box>

        <Box sx={{ p: 3 }}>
          {ticketsError ? (
            <Box
              sx={{
                mb: 2,
                borderRadius: "10px",
                border: "1px solid rgba(229,57,53,0.35)",
                background: "rgba(229,57,53,0.08)",
                color: "#b71c1c",
                p: 1.4,
                fontSize: "0.84rem",
                fontWeight: 600,
              }}
            >
              {ticketsError}
            </Box>
          ) : null}

          {ticketsLoading ? (
            <Box
              sx={{
                py: 5,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 1.2,
                color: "#0b7f94",
              }}
            >
              <CircularProgress size={20} />
              <span>Loading tickets...</span>
            </Box>
          ) : tickets.length === 0 ? (
            <Box
              sx={{
                border: "1px dashed #c7eaf0",
                borderRadius: "12px",
                p: 2.5,
                textAlign: "center",
                color: "#6a7c83",
                fontSize: "0.9rem",
              }}
            >
              No tickets yet. Raise your first support request above.
            </Box>
          ) : (
            <Stack spacing={1.2}>
              {tickets.map((ticket) => {
                const active = ticket.ticket_id === selectedTicketId;
                const statusStyle =
                  STATUS_COLORS[String(ticket.status || "").toUpperCase()] ||
                  STATUS_COLORS.OPEN;
                return (
                  <Box
                    key={ticket.ticket_id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedTicketId(ticket.ticket_id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        setSelectedTicketId(ticket.ticket_id);
                      }
                    }}
                    sx={{
                      border: active
                        ? "1.5px solid #0097b2"
                        : "1px solid rgba(0,151,178,0.18)",
                      borderRadius: "12px",
                      p: 1.7,
                      background: active ? "rgba(0,151,178,0.04)" : "#fff",
                      cursor: "pointer",
                    }}
                  >
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: { xs: "1fr", md: "1fr auto" },
                        gap: 1,
                      }}
                    >
                      <Box>
                        <Typography sx={{ fontWeight: 700, fontSize: "0.9rem" }}>
                          {ticket.ticket_number}
                        </Typography>
                        <Typography sx={{ color: "#4d5b61", fontSize: "0.82rem" }}>
                          {ticket.subject}
                        </Typography>
                        <Typography sx={{ color: "#74868d", fontSize: "0.78rem", mt: 0.4 }}>
                          {ticket.issue_type}
                        </Typography>
                      </Box>
                      <Box
                        sx={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 0.8,
                          justifyContent: { xs: "flex-start", md: "flex-end" },
                          alignItems: "center",
                        }}
                      >
                        <Chip
                          label={ticket.status}
                          size="small"
                          sx={{
                            bgcolor: statusStyle.bg,
                            color: statusStyle.text,
                            border: `1px solid ${statusStyle.border}`,
                          }}
                        />
                        <Chip
                          label={ticket.priority}
                          size="small"
                          sx={{
                            bgcolor: "#edf8fb",
                            color: "#0b7f94",
                            border: "1px solid #c6e9ef",
                          }}
                        />
                        <Typography sx={{ fontSize: "0.74rem", color: "#7a8d94" }}>
                          {formatDateTime(ticket.created_at)}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Box>
      </Paper>

      {selectedTicketId ? (
        <Paper
          elevation={0}
          sx={{
            mt: 3,
            borderRadius: "16px",
            border: "1.5px solid #e0f4f7",
            boxShadow: "0 2px 16px rgba(0,151,178,0.08)",
            maxWidth: 860,
          }}
        >
          <Box sx={{ p: 3 }}>
            <Typography sx={{ fontWeight: 700, fontSize: "1rem", mb: 0.8 }}>
              Ticket Detail
            </Typography>

            {selectedTicketLoading ? (
              <Box sx={{ py: 3, display: "flex", alignItems: "center", gap: 1.2 }}>
                <CircularProgress size={20} />
                <span>Loading ticket detail...</span>
              </Box>
            ) : selectedTicket ? (
              <Stack spacing={1.6}>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>
                  <Typography sx={{ fontWeight: 700 }}>
                    {selectedTicket.ticket_number}
                  </Typography>
                  <Chip
                    label={selectedTicket.status}
                    size="small"
                    sx={{
                      bgcolor: selectedStatusStyle.bg,
                      color: selectedStatusStyle.text,
                      border: `1px solid ${selectedStatusStyle.border}`,
                    }}
                  />
                  <Chip
                    label={selectedTicket.priority}
                    size="small"
                    sx={{
                      bgcolor: "#edf8fb",
                      color: "#0b7f94",
                      border: "1px solid #c6e9ef",
                    }}
                  />
                </Box>

                <Typography sx={{ color: "#4d5b61", fontSize: "0.86rem" }}>
                  <strong>Subject:</strong> {selectedTicket.subject}
                </Typography>
                <Typography sx={{ color: "#4d5b61", fontSize: "0.86rem" }}>
                  <strong>Issue Type:</strong> {selectedTicket.issue_type}
                </Typography>
                <Typography sx={{ color: "#4d5b61", fontSize: "0.86rem" }}>
                  <strong>Created:</strong> {formatDateTime(selectedTicket.created_at)}
                </Typography>
                <Typography sx={{ color: "#4d5b61", fontSize: "0.86rem" }}>
                  <strong>Last Updated:</strong> {formatDateTime(selectedTicket.updated_at)}
                </Typography>

                <Divider sx={{ borderColor: "#e8f6f9" }} />

                <Box>
                  <Typography sx={{ fontWeight: 700, fontSize: "0.86rem", mb: 0.7 }}>
                    Description
                  </Typography>
                  <Box
                    sx={{
                      background: "#f9fcfd",
                      border: "1px solid #e0f4f7",
                      borderRadius: "10px",
                      p: 1.6,
                      fontSize: "0.84rem",
                      color: "#34434a",
                      lineHeight: 1.6,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {toPlainText(selectedTicket.description)}
                  </Box>
                </Box>

                <Box>
                  <Typography sx={{ fontWeight: 700, fontSize: "0.86rem", mb: 0.7 }}>
                    Attachments
                  </Typography>
                  {Array.isArray(selectedTicket.attachments) &&
                  selectedTicket.attachments.length > 0 ? (
                    <Stack spacing={0.8}>
                      {selectedTicket.attachments.map((item, index) => (
                        <a
                          key={`${item?.url || "file"}-${index}`}
                          href={item?.url || "#"}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            fontSize: "0.82rem",
                            color: "#0b7f94",
                            textDecoration: "none",
                            border: "1px solid #d8edf2",
                            padding: "8px 10px",
                            borderRadius: "8px",
                            background: "#f9fcfd",
                          }}
                        >
                          {item?.fileName || `Attachment ${index + 1}`}
                        </a>
                      ))}
                    </Stack>
                  ) : (
                    <Typography sx={{ fontSize: "0.82rem", color: "#7a8d94" }}>
                      No attachments uploaded.
                    </Typography>
                  )}
                </Box>
              </Stack>
            ) : (
              <Typography sx={{ color: "#7a8d94", fontSize: "0.85rem" }}>
                Select a ticket to view details.
              </Typography>
            )}
          </Box>
        </Paper>
      ) : null}
    </Box>
  );
}
