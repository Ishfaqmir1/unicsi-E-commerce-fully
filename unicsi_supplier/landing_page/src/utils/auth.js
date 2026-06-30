import api from "../api";

// Environment-based session isolation
// Clears auth if user switches between localhost and production
export const checkEnvironmentMismatch = () => {
  const currentHost = window.location.hostname;
  const storedHost = localStorage.getItem("auth_env");

  if (storedHost && storedHost !== currentHost) {
    // Environment changed — clear stale session
    localStorage.removeItem("token");
    localStorage.removeItem("userRole");
    localStorage.removeItem("auth_env");
    return true; // mismatch detected
  }
  return false;
};

export const isAuthenticated = () => {
    return !!localStorage.getItem('token');
};

export const getToken = () => {
    return localStorage.getItem('token');
};


export const login = (token, userRole) => {
    localStorage.setItem('token', token);
    localStorage.setItem('userRole', userRole);
    localStorage.setItem('auth_env', window.location.hostname);
};

export const getUserRole = () => {
  return localStorage.getItem("userRole");
};

export const logout = () => {
  api.post("/auth/logout").catch(() => {});
  localStorage.removeItem("token");
  localStorage.removeItem("userRole");
  localStorage.removeItem("auth_env");
  window.location.href = "/login";
};
