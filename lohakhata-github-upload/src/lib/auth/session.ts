import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export type Role = "admin" | "operator";

export interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  /** "local" = Supabase not configured, no sign-in. "supabase" = real sign-in. */
  mode: "local" | "supabase";
}

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.LOHAKHATA_COMPANY_ID);
}

/** Local mode has no sign-in. It is only used while Supabase is not connected, and the UI says so. */
const LOCAL_USER: CurrentUser = { id: "local", email: "local-admin", role: "admin", mode: "local" };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (!supabaseConfigured()) return LOCAL_USER;

  const cookieStore = await cookies();
  const url = process.env.SUPABASE_URL!;
  const anon = process.env.SUPABASE_ANON_KEY ?? "";
  const server = createServerClient(url, anon, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: () => {
        // Cookie writes happen in the proxy, which refreshes sessions on each request.
      },
    },
  });
  const { data } = await server.auth.getUser();
  if (!data.user) return null;

  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: membership } = await admin
    .from("company_members")
    .select("role")
    .eq("company_id", process.env.LOHAKHATA_COMPANY_ID!)
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!membership) return null; // signed in, but not a member of this company

  return {
    id: data.user.id,
    email: data.user.email ?? data.user.id,
    role: membership.role as Role,
    mode: "supabase",
  };
}

/** Throws unless the current user is an admin. Use at the top of every admin-only server action. */
export async function requireAdmin(user: CurrentUser | null): Promise<CurrentUser> {
  if (!user) throw new Error("Sign in required");
  if (user.role !== "admin") throw new Error("Only an admin can do this");
  return user;
}
