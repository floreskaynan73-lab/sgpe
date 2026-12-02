import { describe, expect, it, vi } from "vitest";
import { askGemini, AssistantError } from "@/features/assistente/gemini";
import { runTool } from "@/features/assistente/tools";
import { categorySchema } from "@/features/categorias/schemas";
import type { AppContext } from "@/lib/auth/session";

const reply = (parts: unknown[], status = 200) => new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts } }] }), { status });
const base = { apiKey: "chave", system: "s", history: [], question: "q", tools: [] };

describe("serviço de IA (provedor simulado)", () => {
  it("executa a consulta pedida e devolve o texto, preservando a assinatura do modelo", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(reply([{ functionCall: { id: "1", name: "resumo_vendas", args: { de: "a" } }, thoughtSignature: "sig" }]))
      .mockResolvedValueOnce(reply([{ text: "Resposta" }]));
    const runner = vi.fn().mockResolvedValue({ revenue: 10 });
    await expect(askGemini({ ...base, fetchImpl, runTool: runner })).resolves.toBe("Resposta");
    expect(runner).toHaveBeenCalledWith("resumo_vendas", { de: "a" });
    const [url, init] = fetchImpl.mock.calls[1];
    expect(url).not.toContain("chave");
    expect(init.body).toContain('"thoughtSignature":"sig"');
    expect(init.body).toContain('"revenue":10');
  });

  it("traduz limite do provedor e interrompe ciclos de consultas", async () => {
    await expect(askGemini({ ...base, fetchImpl: vi.fn().mockResolvedValue(reply([], 429)), runTool: vi.fn() })).rejects.toThrow(/limite/);
    const loop = vi.fn().mockImplementation(async () => reply([{ functionCall: { name: "x" } }]));
    await expect(askGemini({ ...base, fetchImpl: loop, runTool: vi.fn() })).rejects.toThrow(AssistantError);
    expect(loop).toHaveBeenCalledTimes(5);
  });
});

describe("consultas do assistente", () => {
  const rpc = vi.fn().mockResolvedValue({ data: { revenue: 0 }, error: null });
  const ctx = { supabase: { rpc }, company: { id: "empresa-da-sessao", timezone: "America/Cuiaba", min_margin_percent: 10 } } as unknown as AppContext;

  it("usa sempre a empresa da sessão", async () => {
    await runTool(ctx, "resumo_vendas", { de: "2026-01-01", ate: "2026-01-31", p_company_id: "outra" });
    expect(rpc).toHaveBeenCalledWith("report_period_metrics", { p_company_id: "empresa-da-sessao", p_from: "2026-01-01", p_to: "2026-01-31" });
  });

  it("recusa consulta desconhecida e parâmetros inválidos", async () => {
    await expect(runTool(ctx, "executar_sql", {})).rejects.toThrow(/desconhecida/);
    await expect(runTool(ctx, "resumo_vendas", { de: "x", ate: "y" })).rejects.toThrow(/Período/);
    await expect(runTool(ctx, "simular_preco", { custo: -1, margem_desejada: 10 })).rejects.toThrow();
  });
});

describe("nome de categoria", () => {
  it("reduz espaços repetidos", () => {
    expect(categorySchema.parse({ name: "  Bebidas   Geladas " }).name).toBe("Bebidas Geladas");
  });
});
