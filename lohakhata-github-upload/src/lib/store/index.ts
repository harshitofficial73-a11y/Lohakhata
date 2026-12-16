import { MemoryStore } from "./memory";
import { SupabaseStore } from "./supabase";
import type { Store } from "./types";

/**
 * Picks the store from environment:
 * - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and LOHAKHATA_COMPANY_ID set: SupabaseStore
 * - otherwise: MemoryStore (data resets when the server restarts)
 */
export function getStore(): Store {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const companyId = process.env.LOHAKHATA_COMPANY_ID;
  if (url && key && companyId) return new SupabaseStore(companyId, url, key);
  return new MemoryStore();
}
