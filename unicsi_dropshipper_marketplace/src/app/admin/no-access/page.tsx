"use client";

import { ShieldOff } from "lucide-react";
import { useLogout } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

export default function NoAccessPage() {
  const logout = useLogout();

  return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-6 text-center px-4">
      <div className="p-4 rounded-full bg-destructive/10">
        <ShieldOff className="w-12 h-12 text-destructive" />
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground">No Page Access</h1>
        <p className="text-muted-foreground max-w-sm">
          Your account has no page access assigned. Please contact your
          administrator to have permissions assigned to your role.
        </p>
      </div>
      <Button
        variant="outline"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
      >
        {logout.isPending ? "Signing out…" : "Sign out"}
      </Button>
    </div>
  );
}
