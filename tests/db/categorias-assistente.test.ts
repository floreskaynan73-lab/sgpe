import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, dbError, dbTestsEnabled, type TestDb } from "./helpers";

const enabled = await dbTestsEnabled();

describe.skipIf(!enabled)("categorias e assistente", () => {
  let db: TestDb;
  let a: { userId: string; companyId: string; categoryId: string };
  let b: typeof a;

  beforeAll(async () => {
    db = await createTestDb();
    a = await db.createCompanyWithOwner("Loja A");
    b = await db.createCompanyWithOwner("Loja B");
  });
  afterAll(async () => db?.close());

  const category = (name: string) =>
    db.asUser(a.userId, async (c) => (await c.query("insert into public.categories (company_id, name) values ($1, $2) returning id, name", [a.companyId, name])).rows[0] as { id: string; name: string });
  const product = (categoryId: string, name: string) =>
    db.rpc<{ id: string }>(a.userId, "create_product", [a.companyId, name, categoryId]);
  const remove = (user: string, company: string, id: string, to: string | null = null) =>
    db.rpc(user, "delete_category", [company, id, to]);

  it("normaliza espaços e bloqueia duplicata", async () => {
    expect((await category("  Bebidas    Geladas ")).name).toBe("Bebidas Geladas");
    expect((await dbError(category("bebidas geladas"))).code).toBe("23505");
    expect((await dbError(category("   "))).code).toBe("23514");
  });

  it("exige destino quando há produtos e move antes de excluir", async () => {
    const from = await category("Origem");
    const p = await product(from.id, "Item");
    expect((await dbError(remove(a.userId, a.companyId, from.id))).message).toBe("category_in_use");
    expect((await dbError(remove(a.userId, a.companyId, from.id, from.id))).message).toBe("invalid_move_target");
    expect((await dbError(remove(a.userId, a.companyId, from.id, b.categoryId))).code).toBe("SG006");
    await remove(a.userId, a.companyId, from.id, a.categoryId);
    const { rows } = await db.admin.query("select category_id from public.products where id = $1", [p.id]);
    expect(rows[0].category_id).toBe(a.categoryId);
    expect((await db.admin.query("select 1 from public.categories where id = $1", [from.id])).rowCount).toBe(0);
  });

  it("outra empresa não exclui categoria alheia", async () => {
    expect((await dbError(remove(b.userId, a.companyId, a.categoryId))).code).toBe("42501");
    expect((await dbError(remove(b.userId, b.companyId, a.categoryId))).code).toBe("SG006");
  });

  it("conversas são privadas e mensagens não entram em conversa alheia", async () => {
    const id = await db.asUser(a.userId, async (c) =>
      (await c.query("insert into public.ai_conversations (company_id, title) values ($1, 'oi') returning id", [a.companyId])).rows[0].id as string);
    const seen = await db.asUser(b.userId, async (c) => (await c.query("select * from public.ai_conversations")).rowCount);
    expect(seen).toBe(0);
    for (const company of [a.companyId, b.companyId]) {
      await expect(db.asUser(b.userId, (c) =>
        c.query("insert into public.ai_messages (company_id, conversation_id, role, content) values ($1, $2, 'user', 'x')", [company, id]))).rejects.toThrow();
    }
  });

  it("limita perguntas por minuto e o uso não pode ser apagado", async () => {
    for (let i = 0; i < 6; i++) await db.rpc(a.userId, "consume_ai_quota", [a.companyId]);
    expect((await dbError(db.rpc(a.userId, "consume_ai_quota", [a.companyId]))).message).toBe("ai_rate_limit");
    expect((await dbError(db.asUser(a.userId, (c) => c.query("delete from public.ai_usage")))).code).toBe("42501");
    expect((await dbError(db.rpc(b.userId, "consume_ai_quota", [a.companyId]))).code).toBe("42501");
  });
});
