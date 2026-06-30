"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Users, Shield, Activity, Plus, CheckCircle2, Pencil, Trash2 } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { useUser, useCheckPermission } from "@/hooks/useAuth";
import Link from "next/link";


interface Role {
  role_id: string;
  name: string;
  description: string | null;
  pages: string[];
}

interface Page {
  slug: string;
  label: string;
}

interface Member {
  user_id: string;
  name: string;
  email: string;
  status: string;
  last_active_at: string | null;
  role: Role | null;
}

const FALLBACK_ADMIN_PAGES = [
  { slug: "dashboard", label: "Dashboard" },
  { slug: "orders", label: "Order Management" },
  { slug: "bulk-orders", label: "Bulk Orders" },
  { slug: "products", label: "Product Management" },
  { slug: "suppliers", label: "Supplier Management" },
  { slug: "dropshippers", label: "Dropshipper Management" },
  { slug: "logistics", label: "Logistics & Courier" },
  { slug: "rto", label: "RTO & Disputes" },
  { slug: "payouts", label: "Payouts & Wallet" },
  { slug: "analytics", label: "Analytics & Reports" },
  { slug: "team", label: "Team & Roles" },
  { slug: "audit-log", label: "Audit Log" },
  { slug: "compliance", label: "Compliance & Settings" },
  { slug: "pricing", label: "Pricing & Commission" },
  { slug: "change-password", label: "Change Password" },
];

export default function TeamManagementPage() {
  const { hasPermission } = useCheckPermission();
  const canWrite = hasPermission('team', 'write');

  const [members, setMembers] = useState<Member[]>([]);

  const [roles, setRoles] = useState<Role[]>([]);
  const [pages, setPages] = useState<Page[]>(FALLBACK_ADMIN_PAGES);
  const [loading, setLoading] = useState(true);

  // Modals
  const [isCreateMemberOpen, setIsCreateMemberOpen] = useState(false);
  const [isCreateRoleOpen, setIsCreateRoleOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);

  // New member form
  const [newMember, setNewMember] = useState({ name: "", email: "", role_id: "", password: "" });

  // New role form
  const [roleForm, setRoleForm] = useState({ name: "", description: "", pages: [] as string[] });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [membersRes, rolesRes, permissionsRes] = await Promise.all([
        apiClient.get("admin/access/members"),
        apiClient.get("admin/access/roles"),
        apiClient.get("admin/access/permissions", { force: true })
      ]);
      setMembers(membersRes.data || []);
      setRoles(rolesRes.data || []);

      const pagesData = permissionsRes.data?.pages || permissionsRes.data;
      if (Array.isArray(pagesData) && pagesData.length > 0) {
        setPages(pagesData);
      }
    } catch (error) {
      console.error("Error fetching team data:", error);
      toast.error("Failed to fetch team data");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiClient.post("admin/access/members", {
        name: newMember.name,
        email: newMember.email,
        role_id: newMember.role_id,
        temporary_password: newMember.password
      });
      toast.success("Team member created successfully");
      setIsCreateMemberOpen(false);
      setNewMember({ name: "", email: "", role_id: "", password: "" });
      fetchData();
    } catch (error: any) {
      toast.error(error?.message || "Failed to create member");
    }
  };

  const handleDeleteMember = async (userId: string, name: string) => {
    if (!confirm(`Are you sure you want to delete member "${name}"? This action cannot be undone.`)) return;
    try {
      await apiClient.delete(`admin/access/members/${userId}`);
      toast.success("Member deleted successfully");
      fetchData();
    } catch (error: any) {
      toast.error(error?.message || "Failed to delete member");
    }
  };

  // Toggle a page's access: cycles through: none → read → write (includes read) → none
  const handleTogglePage = (slug: string) => {
    setRoleForm(prev => {
      const current = prev.pages;
      const hasRead = current.includes(`${slug}:read`);
      const hasWrite = current.includes(`${slug}:write`);
      const hasLegacy = current.includes(slug);

      // Remove all existing entries for this slug
      const filtered = current.filter(p => p !== slug && p !== `${slug}:read` && p !== `${slug}:write`);

      // Cycle: none → read → write → none
      if (!hasRead && !hasWrite && !hasLegacy) {
        return { ...prev, pages: [...filtered, `${slug}:read`] };
      } else if (hasRead && !hasWrite) {
        return { ...prev, pages: [...filtered, `${slug}:write`] };
      } else {
        // had write or legacy → remove
        return { ...prev, pages: filtered };
      }
    });
  };

  // Set a specific action for a page
  const handleSetPageAction = (slug: string, action: 'read' | 'write' | 'none') => {
    setRoleForm(prev => {
      const filtered = prev.pages.filter(p => p !== slug && p !== `${slug}:read` && p !== `${slug}:write`);
      if (action === 'none') return { ...prev, pages: filtered };
      return { ...prev, pages: [...filtered, `${slug}:${action}`] };
    });
  };


  const handleSelectAllPages = () => {
    // Select all as write (full access)
    setRoleForm(prev => ({ ...prev, pages: pages.map(p => `${p.slug}:write`) }));
  };


  const handleDeselectAllPages = () => {
    setRoleForm(prev => ({ ...prev, pages: [] }));
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (!roleForm.name.trim()) return toast.error("Role name is required");
      if (roleForm.pages.length === 0) return toast.error("Select at least one page");

      if (editingRole) {
        await apiClient.patch(`admin/access/roles/${editingRole.role_id}`, {
          name: roleForm.name,
          description: roleForm.description,
          pages: roleForm.pages
        });
        toast.success("Role updated successfully");
      } else {
        await apiClient.post("admin/access/roles", {
          name: roleForm.name,
          description: roleForm.description,
          pages: roleForm.pages
        });
        toast.success("Role created successfully");
      }

      setIsCreateRoleOpen(false);
      setEditingRole(null);
      setRoleForm({ name: "", description: "", pages: [] });
      fetchData();
    } catch (error: any) {
      toast.error(error?.message || "Failed to save role");
    }
  };

  const handleEditRole = (role: Role) => {
    setEditingRole(role);
    setRoleForm({
      name: role.name,
      description: role.description || "",
      pages: role.pages
    });
    setIsCreateRoleOpen(true);
  };

  const handleDeleteRole = async (role: Role) => {
    if (!confirm(`Delete role "${role.name}"? Members will be reassigned to Super Admin.`)) return;
    try {
      await apiClient.delete(`admin/access/roles/${role.role_id}`);
      toast.success("Role deleted");
      fetchData();
    } catch (error: any) {
      toast.error(error?.message || "Failed to delete role");
    }
  };

  const openCreateRole = () => {
    setEditingRole(null);
    setRoleForm({ name: "", description: "", pages: [] });
    setIsCreateRoleOpen(true);
  };

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading team data...</div>;

  const activeMembers = members.filter(m => m.status === "ACTIVE").length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Role-Based Team Management</h1>
          <p className="text-muted-foreground">Internal users, access control, and activity logs</p>
        </div>
        <div className="flex items-center gap-4">
          <Button variant="outline" asChild>
            <Link href="/admin/audit-log">
              <Activity className="w-4 h-4 mr-2" />
              Audit Logs
            </Link>
          </Button>
          <Button variant="outline" onClick={openCreateRole}>
            <Shield className="w-4 h-4 mr-2" />
            Create Role
          </Button>
          {canWrite && (
            <Dialog open={isCreateMemberOpen} onOpenChange={setIsCreateMemberOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Member
                </Button>
              </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Create New Team Member</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreateMember} className="space-y-4">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input
                    value={newMember.name}
                    onChange={e => setNewMember({ ...newMember, name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={newMember.email}
                    onChange={e => setNewMember({ ...newMember, email: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    value={newMember.password}
                    onChange={e => setNewMember({ ...newMember, password: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Assign Role</Label>
                  <Select
                    value={newMember.role_id || undefined}
                    onValueChange={val => setNewMember({ ...newMember, role_id: val })}
                    required
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.filter(r => r.name !== "Super Admin").map(role => (
                        <SelectItem key={role.role_id} value={role.role_id}>
                          {role.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" className="w-full">Create & Assign Role</Button>
              </form>
            </DialogContent>
          </Dialog>
          )}
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-medium uppercase tracking-wider">Team Members</p>
              <h2 className="text-3xl font-bold text-foreground mt-2">{members.length}</h2>
            </div>
            <div className="p-3 rounded-full bg-primary/10">
              <Users className="w-6 h-6 text-primary" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-medium uppercase tracking-wider">Active</p>
              <h2 className="text-3xl font-bold text-foreground mt-2">{activeMembers}</h2>
            </div>
            <div className="p-3 rounded-full bg-emerald-500/10">
              <CheckCircle2 className="w-6 h-6 text-emerald-500" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-medium uppercase tracking-wider">Roles</p>
              <h2 className="text-3xl font-bold text-foreground mt-2">{roles.length}</h2>
            </div>
            <div className="p-3 rounded-full bg-blue-500/10">
              <Shield className="w-6 h-6 text-blue-500" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground font-medium uppercase tracking-wider">Actions (30D)</p>
              <h2 className="text-3xl font-bold text-foreground mt-2">-</h2>
            </div>
            <div className="p-3 rounded-full bg-secondary">
              <Activity className="w-6 h-6 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Roles Summary */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Roles</CardTitle>
            <Button variant="outline" size="sm" onClick={openCreateRole}>
              <Plus className="w-4 h-4 mr-2" />
              Create Role
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {roles.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No roles configured yet
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role Name</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Pages</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {roles.map(role => (
                  <TableRow key={role.role_id}>
                    <TableCell className="font-medium">{role.name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {role.description || "-"}
                    </TableCell>
                  <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(() => {
                          // Collect unique slugs
                          const slugs = [...new Set(role.pages.map((p: string) => p.split(':')[0]))];
                          return (<>
                            {slugs.slice(0, 3).map(slug => {
                              const page = pages.find(p => p.slug === slug);
                              const hasWrite = role.pages.includes(`${slug}:write`) || role.pages.includes(slug);
                              return (
                                <Badge key={slug} variant="secondary" className="text-xs">
                                  {page?.label || slug} ({hasWrite ? 'W' : 'R'})
                                </Badge>
                              );
                            })}
                            {slugs.length > 3 && (
                              <Badge variant="outline" className="text-xs">+{slugs.length - 3}</Badge>
                            )}
                          </>);
                        })()}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleEditRole(role)}
                          disabled={role.name === "Super Admin"}
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteRole(role)}
                          disabled={role.name === "Super Admin"}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Members Table */}
      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Last Active</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map(member => (
                <TableRow key={member.user_id}>
                  <TableCell>
                    <div className="font-medium">{member.name}</div>
                    <div className="text-xs text-muted-foreground">{member.email}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {member.role?.name || "Unassigned"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">
                    {member.last_active_at ? new Date(member.last_active_at).toLocaleDateString() : "Never"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={member.status === "ACTIVE" ? "default" : "destructive"}>
                      {member.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {canWrite && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteMember(member.user_id, member.name)}
                        disabled={member.role?.name === "Super Admin"}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Create/Edit Role Dialog */}
      <Dialog open={isCreateRoleOpen} onOpenChange={setIsCreateRoleOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRole ? "Edit Role" : "Create New Role"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateRole} className="space-y-4">
            <div className="space-y-2">
              <Label>Role Name *</Label>
              <Input
                value={roleForm.name}
                onChange={e => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder="e.g., Order Manager"
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Input
                value={roleForm.description}
                onChange={e => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder="Brief description"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Page Access *</Label>
                <div className="flex gap-2 text-xs">
                  <button type="button" onClick={handleSelectAllPages} className="text-primary hover:underline">
                    Select All
                  </button>
                  <button type="button" onClick={handleDeselectAllPages} className="text-muted-foreground hover:underline">
                    Deselect All
                  </button>
                </div>
              </div>
              <div className="space-y-2 mt-2">
                {pages.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No pages available</p>
                ) : (
                  pages.map(page => {
                    const hasRead = roleForm.pages.includes(`${page.slug}:read`);
                    const hasWrite = roleForm.pages.includes(`${page.slug}:write`);
                    const hasLegacy = roleForm.pages.includes(page.slug);
                    const isSelected = hasRead || hasWrite || hasLegacy;
                    return (
                      <div key={page.slug} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/30">
                        <label className="flex items-center gap-3 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              if (isSelected) {
                                handleSetPageAction(page.slug, 'none');
                              } else {
                                handleSetPageAction(page.slug, 'read');
                              }
                            }}
                            className="w-4 h-4 rounded border-gray-300"
                          />
                          <span className="text-sm font-medium">{page.label}</span>
                        </label>
                        {isSelected && (
                          <div className="flex gap-1 ml-3">
                            <button
                              type="button"
                              onClick={() => handleSetPageAction(page.slug, 'read')}
                              className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                                (hasRead && !hasWrite && !hasLegacy)
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'border-muted-foreground text-muted-foreground hover:border-primary hover:text-primary'
                              }`}
                            >
                              Read
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetPageAction(page.slug, 'write')}
                              className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                                (hasWrite || hasLegacy)
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'border-muted-foreground text-muted-foreground hover:border-primary hover:text-primary'
                              }`}
                            >
                              Write
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <Button type="submit" className="w-full">
              {editingRole ? "Update Role" : "Create Role"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

    </div>
  );
}