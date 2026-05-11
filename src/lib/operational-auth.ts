import { supabase } from "@/integrations/supabase/client";

export type OperationalRole = "admin" | "vendor" | "cyclist";

export const ADMIN_PHONE = "+212605377941";
export const ADMIN_SESSION_STORAGE_KEY = "bzaf.adminSession";
export const VENDOR_SESSION_STORAGE_KEY = "bzaf.vendorSession";
export const CYCLIST_SESSION_STORAGE_KEY = "bzaf.cyclistSession";

type RoleSession = {
  role: OperationalRole;
  phoneNumber: string;
};

type AccessResult = {
  allowed: boolean;
  redirectTo: string | null;
};

export async function ensureAuthSessionHydrated() {
  try {
    await supabase.auth.getUser();
  } catch {
    // no-op
  }
}

export function subscribeToAuthChanges(onChange: () => void) {
  const { data } = supabase.auth.onAuthStateChange(() => {
    onChange();
  });

  return data.subscription;
}

export function persistRoleSession(role: OperationalRole, payload: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  const entry = JSON.stringify(payload);
  if (role === "admin") window.localStorage.setItem(ADMIN_SESSION_STORAGE_KEY, entry);
  if (role === "vendor") window.localStorage.setItem(VENDOR_SESSION_STORAGE_KEY, entry);
  if (role === "cyclist") window.localStorage.setItem(CYCLIST_SESSION_STORAGE_KEY, entry);
}

export function clearRoleSessions() {
  if (typeof window === "undefined") return;

  window.localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  window.localStorage.removeItem(VENDOR_SESSION_STORAGE_KEY);
  window.localStorage.removeItem(CYCLIST_SESSION_STORAGE_KEY);
  void supabase.auth.signOut();
}

export async function evaluateOperationalAccess(pathname: string): Promise<AccessResult> {
  const isAdminOperationalPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAdminLogin = pathname === "/admin-login";
  const isVendorPath = pathname.startsWith("/vendor");
  const isVendorLogin = pathname === "/vendor/login";
  const isCyclistPath = pathname.startsWith("/cyclist");
  const isCyclistLogin = pathname === "/cyclist/login";

  if (!(isAdminOperationalPath || isAdminLogin || isVendorPath || isCyclistPath)) {
    return { allowed: true, redirectTo: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isAdminOperationalPath) return { allowed: false, redirectTo: "/admin-login" };
    if (isVendorPath && !isVendorLogin) return { allowed: false, redirectTo: "/vendor/login" };
    if (isCyclistPath && !isCyclistLogin) return { allowed: false, redirectTo: "/cyclist/login" };
    return { allowed: true, redirectTo: null };
  }

  const [{ data: adminIdentity }, { data: vendorIdentity }, { data: cyclistIdentity }, { data: roleRows }] =
    await Promise.all([
      supabase.from("admin_identities").select("id").eq("user_id", user.id).eq("is_active", true).limit(1).maybeSingle(),
      supabase.from("vendors").select("id").eq("user_id", user.id).eq("is_active", true).limit(1).maybeSingle(),
      supabase.from("cyclists").select("id").eq("user_id", user.id).eq("is_active", true).limit(1).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);

  const isAdmin = Boolean(adminIdentity?.id) || (roleRows ?? []).some((row: any) => row?.role === "admin");
  const isVendor = Boolean(vendorIdentity?.id);
  const isCyclist = Boolean(cyclistIdentity?.id);

  if (isAdminOperationalPath) {
    return isAdmin ? { allowed: true, redirectTo: null } : { allowed: false, redirectTo: "/staff-portal" };
  }

  if (isVendorPath) {
    if (isVendorLogin && isVendor) return { allowed: false, redirectTo: "/vendor/dashboard" };
    if (isVendorLogin) return { allowed: true, redirectTo: null };
    return isVendor ? { allowed: true, redirectTo: null } : { allowed: false, redirectTo: "/staff-portal" };
  }

  if (isCyclistPath) {
    if (isCyclistLogin && isCyclist) return { allowed: false, redirectTo: "/cyclist/dashboard" };
    if (isCyclistLogin) return { allowed: true, redirectTo: null };
    return isCyclist ? { allowed: true, redirectTo: null } : { allowed: false, redirectTo: "/staff-portal" };
  }

  return { allowed: true, redirectTo: null };
}