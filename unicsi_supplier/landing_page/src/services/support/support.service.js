import api from "../../api";

export const createSupportTicket = async (formData) => {
  return await api.post("suppliers/support/tickets", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
};

export const fetchSupportTickets = async (params = {}) => {
  return await api.get("suppliers/support/tickets", { params });
};

export const fetchSupportTicketById = async (ticketId) => {
  return await api.get(`suppliers/support/tickets/${ticketId}`);
};
