import { requirePanelAdmin } from "@/lib/admin/guard";
import { AdminShell } from "@/components/admin/admin-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePanelAdmin();
  return <AdminShell adminRole={admin.adminRole}>{children}</AdminShell>;
}
