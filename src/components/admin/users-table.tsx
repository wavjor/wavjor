"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { EmptyState } from "@/components/ui/empty-state";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { updateUserPlan, updateUserRole, updateUserStatus } from "@/features/admin/actions";
import type { AdminUserRow } from "@/features/admin/data";
import type { AdminRole, ProfileStatus, SubscriptionPlan } from "@/types/database.types";

const ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "user", label: "User" },
  { value: "support", label: "Support" },
  { value: "billing_admin", label: "Billing Admin" },
  { value: "admin", label: "Admin" },
  { value: "super_admin", label: "Super Admin" },
];

const PLAN_OPTIONS: Array<{ value: SubscriptionPlan; label: string }> = [
  { value: "free", label: "Free" },
  { value: "pro", label: "Pro" },
  { value: "enterprise", label: "Enterprise" },
];

const STATUS_OPTIONS: Array<{ value: ProfileStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
];

function roleToValue(role: AdminRole | null): string {
  return role ?? "user";
}

function valueToRole(value: string): AdminRole | null {
  return value === "user" ? null : (value as AdminRole);
}

/**
 * Role editing (`canEditRoles`) is restricted to super_admin viewers —
 * mirrors `updateUserRole`'s own server-side check, so a plain 'admin'
 * viewer sees a read-only badge instead of a Select that would just error
 * on submit. Every row also blocks self-edits (role AND status) client-side
 * as a UX nicety; the actual enforcement is server-side in
 * `features/admin/actions.ts`.
 */
export function UsersTable({
  users,
  currentUserId,
  canEditRoles,
}: {
  users: AdminUserRow[];
  currentUserId: string;
  canEditRoles: boolean;
}) {
  const [rows, setRows] = useState(users);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "role"; userId: string; email: string; adminRole: AdminRole | null; label: string }
    | { kind: "status"; userId: string; email: string; status: ProfileStatus; label: string }
    | null
  >(null);

  function handleRoleChange(userId: string, value: string) {
    const adminRole = valueToRole(value);
    setPendingId(userId);
    startTransition(async () => {
      const result = await updateUserRole({ userId, adminRole });
      if ("error" in result) {
        toast.error(result.error);
      } else {
        setRows((prev) => prev.map((row) => (row.id === userId ? { ...row, adminRole } : row)));
        toast.success("Role updated.");
      }
      setPendingId(null);
    });
  }

  function handlePlanChange(userId: string, plan: SubscriptionPlan) {
    setPendingId(userId);
    startTransition(async () => {
      const result = await updateUserPlan({ userId, plan });
      if ("error" in result) {
        toast.error(result.error);
      } else {
        setRows((prev) => prev.map((row) => (row.id === userId ? { ...row, plan } : row)));
        toast.success("Plan updated.");
      }
      setPendingId(null);
    });
  }

  function handleStatusChange(userId: string, status: ProfileStatus) {
    setPendingId(userId);
    startTransition(async () => {
      const result = await updateUserStatus({ userId, status });
      if ("error" in result) {
        toast.error(result.error);
      } else {
        setRows((prev) => prev.map((row) => (row.id === userId ? { ...row, status } : row)));
        toast.success("Status updated.");
      }
      setPendingId(null);
    });
  }

  function handleConfirm() {
    if (!confirmAction) return;
    if (confirmAction.kind === "role") {
      handleRoleChange(confirmAction.userId, roleToValue(confirmAction.adminRole));
    } else {
      handleStatusChange(confirmAction.userId, confirmAction.status);
    }
    setConfirmAction(null);
  }

  if (rows.length === 0) {
    return (
      <div className="bg-card/70 overflow-hidden rounded-xl shadow-md backdrop-blur-xl">
        <EmptyState icon={Users} title="No users yet" description="No accounts have signed up." />
      </div>
    );
  }

  return (
    <div className="bg-card/70 overflow-hidden rounded-xl shadow-md backdrop-blur-xl">
      <Table>
        <TableHeader>
          <TableRow className="border-border/30 hover:bg-transparent">
            <TableHead>Email</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Plan</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((user) => {
            const isSelf = user.id === currentUserId;
            const isPending = pendingId === user.id;
            return (
              <TableRow key={user.id} className="border-border/30">
                <TableCell className="max-w-48 truncate font-medium sm:max-w-none">
                  {user.email}
                  {isSelf && (
                    <Badge variant="outline" className="ml-2">
                      You
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {new Date(user.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </TableCell>
                <TableCell>
                  {canEditRoles && !isSelf ? (
                    <Select
                      value={roleToValue(user.adminRole)}
                      onValueChange={(value) =>
                        setConfirmAction({
                          kind: "role",
                          userId: user.id,
                          email: user.email,
                          adminRole: valueToRole(value as string),
                          label:
                            ROLE_OPTIONS.find((option) => option.value === value)?.label ??
                            value ??
                            "",
                        })
                      }
                      disabled={isPending}
                    >
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant={user.adminRole ? "signal" : "outline"}>
                      {ROLE_OPTIONS.find((option) => option.value === roleToValue(user.adminRole))
                        ?.label ?? "User"}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Select
                    value={user.plan}
                    onValueChange={(value) => handlePlanChange(user.id, value as SubscriptionPlan)}
                    disabled={isPending}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLAN_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    value={user.status}
                    onValueChange={(value) => {
                      const status = value as ProfileStatus;
                      // Suspending locks the account out — confirm. Reactivating undoes
                      // exactly that, so it's the "harmless" direction and fires immediately.
                      if (status === "suspended") {
                        setConfirmAction({
                          kind: "status",
                          userId: user.id,
                          email: user.email,
                          status,
                          label: "Suspended",
                        });
                      } else {
                        handleStatusChange(user.id, status);
                      }
                    }}
                    disabled={isPending || isSelf}
                  >
                    <SelectTrigger className="w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <AlertDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => !open && setConfirmAction(null)}
      >
        <AlertDialogContent>
          {confirmAction && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {confirmAction.kind === "role"
                    ? "Change this user's role?"
                    : "Suspend this user?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {confirmAction.kind === "role"
                    ? `${confirmAction.email} will be set to "${confirmAction.label}". This changes what they can access in Wavjor.`
                    : `${confirmAction.email} will lose access to their account immediately. You can reactivate them later.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <Button variant="destructive" onClick={handleConfirm}>
                  {confirmAction.kind === "role" ? "Change role" : "Suspend user"}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
