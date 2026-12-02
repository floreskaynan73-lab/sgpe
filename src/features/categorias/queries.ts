import { logDbError } from "@/lib/errors";
import { sanitizeSearch } from "@/lib/search";
import type { AppContext } from "@/lib/auth/session";
import type { CategoryRow } from "@/types/db";

export async function listCategories(ctx: AppContext, search?: string): Promise<CategoryRow[]> {
  let query = ctx.supabase
    .from("categories_overview")
    .select("id, company_id, name, description, product_count, created_at, updated_at")
    .eq("company_id", ctx.company.id)
    .order("name", { ascending: true })
    .limit(500);

  const term = sanitizeSearch(search);
  if (term) query = query.ilike("name", `%${term}%`);

  const { data, error } = await query;
  // Falha de leitura não pode parecer "nenhuma categoria": a tela de erro oferece tentar de novo.
  if (error) {
    logDbError("listCategories", error);
    throw new Error("Não foi possível carregar as categorias.");
  }
  return (data ?? []) as CategoryRow[];
}

export async function getCategory(ctx: AppContext, id: string): Promise<CategoryRow | null> {
  const { data } = await ctx.supabase
    .from("categories_overview")
    .select("id, company_id, name, description, product_count, created_at, updated_at")
    .eq("company_id", ctx.company.id)
    .eq("id", id)
    .maybeSingle();
  return (data as CategoryRow | null) ?? null;
}

/** Categorias para campos de seleção. */
export async function listCategoryOptions(ctx: AppContext): Promise<{ id: string; name: string }[]> {
  const { data, error } = await ctx.supabase
    .from("categories")
    .select("id, name")
    .eq("company_id", ctx.company.id)
    .order("name", { ascending: true })
    .limit(500);
  if (error) {
    logDbError("listCategoryOptions", error);
    throw new Error("Não foi possível carregar as categorias.");
  }
  return (data ?? []) as { id: string; name: string }[];
}
