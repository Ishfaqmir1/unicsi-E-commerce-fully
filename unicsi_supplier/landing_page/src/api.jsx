import axios from "axios";

const api = axios.create({
  // baseURL: "http://localhost:5000/api",
  baseURL: import.meta.env.VITE_API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  config.headers = config.headers || {};

  const token = localStorage.getItem("token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  } else {
    delete config.headers.Authorization;
  }

  if (typeof FormData !== "undefined" && config.data instanceof FormData) {
    config.headers["Content-Type"] = undefined;
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response?.config?.__globalLoaderTracked) {
      endGlobalLoad("api");
      response.config.__globalLoaderTracked = false;
    }
    return response;
  },
  (error) => {
    if (error?.config?.__globalLoaderTracked) {
      endGlobalLoad("api");
      error.config.__globalLoaderTracked = false;
    }

    // On 401 Unauthorized, clear auth and redirect to login
    if (error?.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("userRole");
      localStorage.removeItem("auth_env");
      // Avoid redirect loop if already on login page
      if (!window.location.pathname.includes("/login")) {
        window.location.href = "/login?session_expired=true";
      }
    }

    return Promise.reject(error);
  },
);

export default api;
