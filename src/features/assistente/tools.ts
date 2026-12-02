/**
 * Consultas que o SGPE Inteligente pode fazer. O modelo escolhe apenas o NOME da
 * consulta e parâmetros validados aqui: não há SQL livre, a empresa vem sempre da
 * sessão e o RLS vale para o usuário autenticado. Dados de clientes não são enviados.
 */
import type { AppContext } from "@/lib/auth/session";
import { addDays, isIsoDate, todayInTimezone } from "@/lib/domain/dates";
import { analyzePrice, calculatePricing } from "@/lib/domain/pricing";
import { sanitizeSearch } from "@/lib/search";
import type { ProductProfitRow, ProductRow } from "@/types/db";

const MAX_PRODUCTS = 30;

type Params = Record<string, { type: string; description: string; enum?: string[] }>;
const declare = (name: string, description: string, properties: Params = {}, required: string[] = []) => ({
  name,
  description,
  parameters: { type: "object", properties, required },
});

const PERIOD: Params = {
  de: { type: "string", description: "Data inicial AAAA-MM-DD" },
  ate: { type: "string", description: "Data final AAAA-MM-DD" },
};

export const TOOL_DECLARATIONS = [
  declare("resumo_vendas", "Faturamento, número de vendas, lucro estimado, ticket médio e cancelamentos de um período. Para comparar, chame uma vez por período.", PERIOD, ["de", "ate"]),
  declare("vendas_por_dia", "Vendas de cada dia com movimento no período. Use para achar o melhor dia.", PERIOD, ["de", "ate"]),
  declare(
    "desempenho_produtos",
    "Produtos vendidos no período, com quantidade, faturamento, lucro e margem.",
    { ...PERIOD, ordenar_por: { type: "string", description: "Critério", enum: ["quantity", "revenue", "profit", "margin"] } },
    ["de", "ate"],
  ),
  declare("situacao_estoque", "Totais do estoque e lista de produtos ativos por situação.", {
    filtro: { type: "string", description: "baixo = no mínimo ou abaixo (com saldo); sem_estoque = zerados; todos", enum: ["baixo", "sem_estoque", "todos"] },
  }),
  declare("produtos_parados", "Produtos ativos com saldo que não tiveram nenhuma venda nos últimos N dias.", {
    dias: { type: "integer", description: "Janela em dias (1 a 365, padrão 30)" },
  }),
  declare("precos_e_margens", "Custo, preço e margem cadastrados dos produtos ativos, das menores margens para as maiores.", {
    busca: { type: "string", description: "Parte do nome do produto (opcional)" },
  }),
  declare(
    "simular_preco",
    "Calcula preço sugerido e efeito de desconto a partir de um custo informado pelo usuário ou obtido em precos_e_margens.",
    {
      custo: { type: "number", description: "Custo por unidade (R$)" },
      margem_desejada: { type: "number", description: "Margem sobre o preço, em %" },
      despesas_por_unidade: { type: "number", description: "R$ por unidade (opcional)" },
      taxas_percentuais: { type: "number", description: "Impostos e taxas sobre a venda, em % (opcional)" },
      preco_atual: { type: "number", description: "Preço atual (opcional)" },
      desconto_percentual: { type: "number", description: "Desconto a simular, em % (opcional)" },
    },
    ["custo", "margem_desejada"],
  ),
];

function period(args: Record<string, unknown>) {
  const { de, ate } = args as { de?: string; ate?: string };
  if (!isIsoDate(de) || !isIsoDate(ate) || de > ate) throw new ToolError("Período inválido. Use datas AAAA-MM-DD.");
  return { p_from: de, p_to: ate };
}

export class ToolError extends Error {}

const num = (v: unknown, fallback?: number): number => {
  if (v === undefined || v === null) {
    if (fallback !== undefined) return fallback;
    throw new ToolError("Faltou um valor numérico.");
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 99_999_999) throw new ToolError("Valor numérico inválido.");
  return n;
};

function unwrap<T>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new ToolError("A consulta ao banco falhou. Diga ao usuário que não foi possível ler esses dados.");
  return res.data as T;
}

const compactProduct = (p: ProductRow) => ({
  nome: p.name,
  categoria: p.category_name,
  unidade: p.unit,
  saldo: Number(p.stock_quantity),
  minimo: Number(p.min_stock),
});

export async function runTool(ctx: AppContext, name: string, args: Record<string, unknown>): Promise<unknown> {
  const company = { p_company_id: ctx.company.id };
  const rpc = (fn: string, extra: Record<string, unknown> = {}) => ctx.supabase.rpc(fn, { ...company, ...extra });
  const activeProducts = () =>
    ctx.supabase.from("products_overview").select("*", { count: "exact" }).eq("company_id", ctx.company.id).eq("is_active", true);

  switch (name) {
    case "resumo_vendas":
      return unwrap(await rpc("report_period_metrics", period(args)));

    case "vendas_por_dia": {
      const days = unwrap<{ day: string; count: number }[]>(await rpc("report_sales_daily", period(args)));
      return { dias_com_venda: days.filter((d) => d.count > 0).slice(-120) };
    }

    case "desempenho_produtos": {
      const order = ["quantity", "revenue", "profit", "margin"].includes(args.ordenar_por as string) ? args.ordenar_por : "quantity";
      return { produtos: unwrap(await rpc("report_product_profitability", { ...period(args), p_limit: 15, p_order: order })) };
    }

    case "situacao_estoque": {
      let query = activeProducts();
      if (args.filtro === "baixo") query = query.eq("stock_status", "low");
      else if (args.filtro === "sem_estoque") query = query.eq("stock_status", "out");
      const res = await query.order("stock_quantity", { ascending: true }).limit(MAX_PRODUCTS);
      const rows = unwrap<ProductRow[]>(res);
      return { resumo: unwrap(await rpc("report_stock_summary")), total_no_filtro: res.count ?? rows.length, produtos: rows.map(compactProduct) };
    }

    case "produtos_parados": {
      const days = Math.min(365, Math.max(1, Math.round(num(args.dias, 30))));
      const today = todayInTimezone(ctx.company.timezone);
      const sold = unwrap<ProductProfitRow[]>(
        await rpc("report_product_profitability", { p_from: addDays(today, -(days - 1)), p_to: today, p_limit: 200, p_order: "quantity" }),
      );
      const soldIds = new Set(sold.map((p) => p.product_id));
      const rows = unwrap<ProductRow[]>(await activeProducts().gt("stock_quantity", 0).order("name").limit(1000));
      const idle = rows.filter((p) => !soldIds.has(p.id));
      return {
        janela_dias: days,
        total: idle.length,
        produtos: idle.slice(0, MAX_PRODUCTS).map((p) => ({ ...compactProduct(p), cadastrado_em: p.created_at.slice(0, 10) })),
        // Os relatórios retornam no máximo 200 produtos vendidos.
        aviso: sold.length >= 200 || rows.length >= 1000 ? "Lista parcial: há muitos produtos para analisar de uma vez." : undefined,
      };
    }

    case "precos_e_margens": {
      let query = activeProducts();
      const term = sanitizeSearch(typeof args.busca === "string" ? args.busca : "");
      if (term) query = query.ilike("name", `%${term}%`);
      const rows = unwrap<ProductRow[]>(await query.limit(1000));
      const priced = rows.map((p) => {
        const cost = Number(p.cost_price);
        const price = Number(p.sale_price);
        return {
          nome: p.name,
          custo: cost > 0 ? cost : "não cadastrado",
          preco: price,
          preco_promocional: Number(p.effective_price) < price ? Number(p.effective_price) : undefined,
          margem_percentual: cost > 0 ? analyzePrice(cost, price).marginPercent : null,
        };
      });
      priced.sort((a, b) => (a.margem_percentual ?? Infinity) - (b.margem_percentual ?? Infinity));
      return { margem_minima_da_empresa: ctx.company.min_margin_percent, total: priced.length, produtos: priced.slice(0, MAX_PRODUCTS) };
    }

    case "simular_preco": {
      const discount = num(args.desconto_percentual, 0);
      try {
        return calculatePricing({
          cost: num(args.custo),
          desiredMarginPercent: num(args.margem_desejada),
          extraCost: num(args.despesas_por_unidade, 0),
          variablePercent: num(args.taxas_percentuais, 0),
          currentPrice: args.preco_atual == null ? null : num(args.preco_atual),
          discount: discount > 0 ? { type: "percent", value: Math.min(discount, 100) } : null,
          minMarginPercent: ctx.company.min_margin_percent,
        });
      } catch (error) {
        if (error instanceof RangeError) throw new ToolError(error.message);
        throw error;
      }
    }

    default:
      throw new ToolError("Consulta desconhecida.");
  }
}
