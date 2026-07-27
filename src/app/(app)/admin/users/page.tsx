import type { Metadata } from "next";
import { SectionHeader } from "@/components/ui/section-header";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { getUsersWithProfiles } from "@/features/admin/data";
import { UsersTable } from "@/components/admin/users-table";

export const metadata: Metadata = { title: "Admin · Users & Subscriptions · Wavjor" };

export default async function AdminUsersPage() {
  const [admin, users] = await Promise.all([requirePanelAdmin(), getUsersWithProfiles()]);

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        eyebrow="Management"
        title="Users & subscriptions"
        description={`${users.length} registered user${users.length === 1 ? "" : "s"}. Role changes require super admin.`}
      />
      <UsersTable
        users={users}
        currentUserId={admin.userId}
        canEditRoles={admin.adminRole === "super_admin"}
      />
    </div>
  );
}
