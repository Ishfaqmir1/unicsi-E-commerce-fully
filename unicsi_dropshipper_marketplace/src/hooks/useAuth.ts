"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api-client";

interface LoginCredentials {
  email: string;
  password: string;
}

interface LoginResponse {
  success: boolean;
  message: string;
  data: {
    id: string;
    name: string;
    email: string;
    role: string;
    adminRoleId?: string | null;
    pages?: string[];
    accessRole?: { is_system?: boolean; name?: string } | null;
  };
}

/**
 * The ordered list of admin page slugs — must match the backend ADMIN_PAGES order.
 * Used by the post-login smart redirect (Bug 3).
 */
export const ADMIN_PAGES_ORDERED = [
  "dashboard",
  "orders",
  "bulk-orders",
  "products",
  "suppliers",
  "dropshippers",
  "logistics",
  "rto",
  "payouts",
  "analytics",
  "team",
  "audit-log",
  "compliance",
  "pricing",
  "change-password",
] as const;

/** Maps page slug → the first sensible frontend path for that section. */
const PAGE_SLUG_TO_PATH: Record<string, string> = {
  dashboard: "/admin/dashboard",
  orders: "/admin/orders",
  "bulk-orders": "/admin/orders/bulk-review",
  products: "/admin/products/pending",
  suppliers: "/admin/suppliers",
  dropshippers: "/admin/dropshippers",
  logistics: "/admin/logistics/partners",
  rto: "/admin/rto/tickets",
  payouts: "/admin/payouts/suppliers",
  analytics: "/admin/analytics/sales",
  team: "/admin/team",
  "audit-log": "/admin/audit-log",
  compliance: "/admin/compliance/kyc",
  pricing: "/admin/pricing/global",
  "change-password": "/admin/change-password",
};

/**
 * Given the login response data for an ADMIN user, compute the best redirect path:
 *  - Super Admin (no adminRoleId or is_system role) → always /admin/dashboard
 *  - Role-based user → first page in ADMIN_PAGES_ORDERED they have read OR write access to
 *  - No pages at all → /admin/no-access
 */
export function getAdminRedirectPath(data: LoginResponse["data"]): string {
  // Super Admin bypasses all checks
  const isSuperAdmin =
    !data.adminRoleId ||
    data.accessRole?.is_system ||
    data.accessRole?.name === "Super Admin";

  if (isSuperAdmin) return "/admin/dashboard";

  const pages: string[] = data.pages ?? [];

  // Build a set of accessible slugs (read or write)
  const accessibleSlugs = new Set<string>();
  pages.forEach((p) => {
    accessibleSlugs.add(p.split(":")[0]);
  });

  // Walk ADMIN_PAGES_ORDERED and return the first accessible path
  for (const slug of ADMIN_PAGES_ORDERED) {
    if (accessibleSlugs.has(slug)) {
      return PAGE_SLUG_TO_PATH[slug] ?? "/admin/dashboard";
    }
  }

  // No pages assigned at all
  return "/admin/no-access";
}

// Login mutation
export const useLogin = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (credentials: LoginCredentials) =>
      apiClient.post("/auth/login", { ...credentials, loginAs: "RESELLER" }),
    onSuccess: (data: LoginResponse) => {
      // Redirect based on role
      const roleRoutes: Record<string, string> = {
        ADMIN: "/admin/dashboard",
        RESELLER: "/marketplace",
        KEY_ACCOUNT_MANAGER: "/kam/dashboard",
      };

      const redirectPath = roleRoutes[data.data.role] || "/";

      // Invalidate and refetch user data
      queryClient.invalidateQueries({ queryKey: ["user"] });

      router.push(redirectPath);
    },
    onError: (error: Error) => {
      console.error("Login failed:", error.message);
    },
  });
};

// Logout mutation
export const useLogout = () => {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiClient.post("auth/logout", {}),
    onSuccess: () => {
      console.log("Logout successful");
      // Clear all cached data
      router.push("/auth/login");
    },
    onError: () => {
      queryClient.clear(); // Clear all cached data even on error
      router.push("/auth/login");
    },
  });
};

// Get current user
export const useUser = () => {
  return useQuery({
    queryKey: ["user"],
    queryFn: () => apiClient.get("auth/me"),
    retry: false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};

// Check granular page permissions
export const useCheckPermission = () => {
  const { data: userData } = useUser();
  const user = userData?.data;

  // Super Admin: no role restriction
  const isSuperAdmin = !user?.adminRoleId ||
    user?.accessRole?.is_system ||
    user?.accessRole?.name === 'Super Admin';

  const hasPermission = (pageSlug: string, action: 'read' | 'write' = 'read'): boolean => {
    if (!user) return false;
    if (isSuperAdmin) return true;

    const pages: string[] = user.pages || [];
    return pages.some((p: string) => {
      const [slug, pAction] = p.split(':');
      if (slug !== pageSlug) return false;
      if (!pAction) return true; // legacy full access
      if (action === 'write') return pAction === 'write';
      return pAction === 'read' || pAction === 'write';
    });
  };

  return { hasPermission, isSuperAdmin };
};

/**
 * Convenience hook: returns { canRead, canWrite } for a specific page slug.
 * Super Admin always gets true for both.
 * Use this on every protected admin page to gate action buttons.
 *
 * Usage:
 *   const { canWrite } = usePermission('suppliers');
 *   <Button disabled={!canWrite}>Delete</Button>
 */
export const usePermission = (pageSlug: string): { canRead: boolean; canWrite: boolean } => {
  const { hasPermission, isSuperAdmin } = useCheckPermission();

  if (isSuperAdmin) return { canRead: true, canWrite: true };

  return {
    canRead: hasPermission(pageSlug, 'read'),
    canWrite: hasPermission(pageSlug, 'write'),
  };
};
