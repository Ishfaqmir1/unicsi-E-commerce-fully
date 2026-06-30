import { beginGlobalLoad, endGlobalLoad } from "@/lib/global-loader";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1/";

export const DROPSHIPPER_KYC_BLOCKED_EVENT = "dropshipper:kyc-blocked";
const LOGIN_PATH = "/auth/login";
const ACCOUNT_BLOCKED_CODE = "ACCOUNT_BLOCKED";
const UNAUTHORIZED_REDIRECT_COOLDOWN_MS = 2500;
const LAST_UNAUTHORIZED_REDIRECT_KEY =
  "__unicsi_last_unauthorized_redirect_at";
let unauthorizedRedirectInFlight = false;

type GetCacheEntry = {
  data: any;
  expiresAt: number;
};

type GetOptions = {
  force?: boolean;
  cache?: boolean;
  cacheTtlMs?: number;
  silent?: boolean;
};

const getCacheTtlEnv = Number.parseInt(
  String(process.env.NEXT_PUBLIC_API_GET_CACHE_TTL_MS || ""),
  10,
);

const DEFAULT_GET_CACHE_TTL_MS =
  Number.isFinite(getCacheTtlEnv) && getCacheTtlEnv > 0
    ? Math.max(1_000, getCacheTtlEnv)
    : 60_000;

const getResponseCache = new Map<string, GetCacheEntry>();
const getInFlightCache = new Map<string, Promise<any>>();

const buildGetCacheKey = (endpoint: string) => endpoint.trim();

const resolveCacheTtl = (cacheTtlMs?: number) => {
  if (Number.isFinite(cacheTtlMs) && Number(cacheTtlMs) > 0) {
    return Math.max(1_000, Number(cacheTtlMs));
  }
  return DEFAULT_GET_CACHE_TTL_MS;
};

const readFreshGetCache = (cacheKey: string) => {
  const hit = getResponseCache.get(cacheKey);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    getResponseCache.delete(cacheKey);
    return null;
  }
  return hit.data;
};

const setGetCache = (cacheKey: string, data: any, ttlMs: number) => {
  getResponseCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + ttlMs,
  });

  // Keep memory bounded.
  if (getResponseCache.size > 250) {
    const oldestKey = getResponseCache.keys().next().value;
    if (oldestKey) {
      getResponseCache.delete(oldestKey);
    }
  }
};

export const clearApiGetCache = () => {
  getResponseCache.clear();
  getInFlightCache.clear();
};

const isFormDataPayload = (value: unknown): value is FormData =>
  typeof FormData !== "undefined" && value instanceof FormData;

const extractErrorMessage = (data: any, fallback: string) => {
  if (data && typeof data.message === "string" && data.message.trim()) {
    return data.message;
  }
  if (data && typeof data.error === "string" && data.error.trim()) {
    return data.error;
  }
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const first = data.errors[0];
    if (typeof first === "string" && first.trim()) return first;
    if (first && typeof first.message === "string" && first.message.trim()) {
      return first.message;
    }
  }
  return fallback;
};

export class ApiError extends Error {
  status: number;

  code: string | null;

  data: any;

  constructor(message: string, status: number, data: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = typeof data?.code === "string" ? data.code : null;
    this.data = data;
  }
}

const dispatchKycBlockedEvent = (data: any) => {
  if (typeof window === "undefined") return;
  if (data?.code !== "DROPSHIPPER_KYC_NOT_APPROVED") return;

  window.dispatchEvent(
    new CustomEvent(DROPSHIPPER_KYC_BLOCKED_EVENT, {
      detail: data,
    }),
  );
};

// Handle auth-invalid responses -> redirect to login
const handleUnauthorized = (response: Response, data: any) => {
  if (typeof window === "undefined") return;
  const isBlocked = data?.code === ACCOUNT_BLOCKED_CODE;
  if (response.status !== 401 && !isBlocked) return;

  if (window.location.pathname.startsWith(LOGIN_PATH)) return;
  if (unauthorizedRedirectInFlight) return;

  let lastRedirectAt = 0;
  try {
    const raw = sessionStorage.getItem(LAST_UNAUTHORIZED_REDIRECT_KEY);
    const parsed = Number(raw || 0);
    if (Number.isFinite(parsed) && parsed > 0) {
      lastRedirectAt = parsed;
    }
  } catch {
    // no-op: storage access can fail in restricted contexts
  }

  if (Date.now() - lastRedirectAt < UNAUTHORIZED_REDIRECT_COOLDOWN_MS) return;
  unauthorizedRedirectInFlight = true;

  try {
    sessionStorage.setItem(
      LAST_UNAUTHORIZED_REDIRECT_KEY,
      String(Date.now()),
    );
  } catch {
    // no-op: storage access can fail in restricted contexts
  }

  // Clear any stored auth environment info
  localStorage.removeItem("auth_env");

  window.location.replace(LOGIN_PATH);
};

// Check environment mismatch (localhost vs production)
export const checkEnvironmentMismatch = () => {
  if (typeof window === "undefined") return false;

  const currentHost = window.location.hostname;
  const storedHost = localStorage.getItem("auth_env");

  if (storedHost && storedHost !== currentHost) {
    localStorage.removeItem("auth_env");
    return true;
  }
  return false;
};

// Call on successful login to store environment
export const setAuthEnvironment = () => {
  if (typeof window === "undefined") return;
  localStorage.setItem("auth_env", window.location.hostname);
};

const parseResponseJson = async (response: Response) =>
  response.json().catch(() => ({}));

const isAdminRoute = () => {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/admin");
};

const throwApiError = (response: Response, data: any): never => {
  handleUnauthorized(response, data);
  dispatchKycBlockedEvent(data);
  const message = extractErrorMessage(data, response.statusText);
  throw new ApiError(message, response.status, data);
};

const requestJson = async (
  endpoint: string,
  init: RequestInit = {},
  options: { silent?: boolean } = {},
) => {
  const shouldShowLoader = options.silent !== true && !isAdminRoute();
  if (shouldShowLoader) {
    beginGlobalLoad("api");
  }

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      credentials: "include",
      ...init,
    });

    const data = await parseResponseJson(response);
    if (!response.ok) {
      throwApiError(response, data);
    }

    return data;
  } finally {
    if (shouldShowLoader) {
      endGlobalLoad("api");
    }
  }
};

const requestMutationJson = async (
  endpoint: string,
  init: RequestInit = {},
  options: { silent?: boolean } = {},
) => {
  const data = await requestJson(endpoint, init, options);
  clearApiGetCache();
  return data;
};

export const apiClient = {
  get: async (endpoint: string, options: GetOptions = {}) => {
    const useCache = options.cache !== false;
    const force = options.force === true;
    const cacheTtlMs = resolveCacheTtl(options.cacheTtlMs);
    const cacheKey = buildGetCacheKey(endpoint);

    if (useCache && !force) {
      const cached = readFreshGetCache(cacheKey);
      if (cached !== null) {
        return cached;
      }

      const inFlight = getInFlightCache.get(cacheKey);
      if (inFlight) {
        return inFlight;
      }
    }

    const requestPromise = requestJson(endpoint, {
      headers: { "Content-Type": "application/json" },
    }, { silent: options.silent === true })
      .then((data) => {
        if (useCache) {
          setGetCache(cacheKey, data, cacheTtlMs);
        }
        return data;
      })
      .finally(() => {
        getInFlightCache.delete(cacheKey);
      });

    if (useCache) {
      getInFlightCache.set(cacheKey, requestPromise);
    }

    return requestPromise;
  },

  post: async (endpoint: string, payload: any) => {
    const isFormData = isFormDataPayload(payload);
    return requestMutationJson(endpoint, {
      method: "POST",
      ...(isFormData
        ? {}
        : {
            headers: {
              "Content-Type": "application/json",
            },
          }),
      body: isFormData ? payload : JSON.stringify(payload),
    });
  },

  postForm: async (endpoint: string, formData: FormData) => {
    return requestMutationJson(endpoint, {
      method: "POST",
      body: formData,
    });
  },

  put: async (endpoint: string, payload: any) => {
    const isFormData = isFormDataPayload(payload);
    return requestMutationJson(endpoint, {
      method: "PUT",
      ...(isFormData
        ? {}
        : {
            headers: {
              "Content-Type": "application/json",
            },
          }),
      body: isFormData ? payload : JSON.stringify(payload),
    });
  },

  delete: async (endpoint: string) => {
    return requestMutationJson(endpoint, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
      },
    });
  },

  patch: async (
    endpoint: string,
    data: any,
    options: { silent?: boolean } = {},
  ) => {
    return requestMutationJson(endpoint, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    }, options);
  },

  patchForm: async (endpoint: string, formData: FormData) => {
    return requestMutationJson(endpoint, {
      method: "PATCH",
      body: formData,
    });
  },
};