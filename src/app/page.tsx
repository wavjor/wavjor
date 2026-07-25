import { redirect } from "next/navigation";
import { isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";

export default async function RootPage() {
  if (isDevPreviewEnabled) {
    redirect("/dashboard");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  redirect(user ? "/dashboard" : "/login");
}
