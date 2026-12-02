/** Camada de serviço da IA (Google Gemini, API REST generateContent). Só no servidor. */

export const DEFAULT_MODEL = "gemini-3.8-flash";
const MAX_ROUNDS = 5;
const TIMEOUT_MS = 45_000;

interface Part {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: unknown };
}
interface Content {
  role: "user" | "model";
  parts: Part[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export class AssistantError extends Error {}

export interface AskOptions {
  apiKey: string;
  model?: string;
  system: string;
  history: ChatTurn[];
  question: string;
  tools: unknown[];
  runTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  fetchImpl?: typeof fetch;
}

export async function askGemini(o: AskOptions): Promise<string> {
  const doFetch = o.fetchImpl ?? fetch;
  const model = o.model || DEFAULT_MODEL;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const contents: Content[] = [
    ...o.history.map((t): Content => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content.slice(0, 2000) }] })),
    { role: "user", parts: [{ text: o.question }] },
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let res: Response;
    try {
      res = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": o.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: o.system }] },
          contents,
          tools: [{ functionDeclarations: o.tools }],
          generationConfig: { maxOutputTokens: 4096 },
        }),
        signal,
      });
    } catch {
      throw new AssistantError("Não foi possível falar com o serviço de IA. Verifique a conexão e tente novamente.");
    }
    if (!res.ok) {
      console.error(`[sgpe] assistente: provedor respondeu ${res.status} (modelo ${model})`);
      if (res.status === 429) throw new AssistantError("O serviço de IA atingiu o limite de uso no momento. Tente novamente em alguns minutos.");
      throw new AssistantError("O serviço de IA está indisponível ou mal configurado. Avise o responsável pelo sistema.");
    }

    const data = (await res.json()) as { candidates?: { content?: Content }[] };
    const content = data.candidates?.[0]?.content;
    const parts = content?.parts ?? [];
    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));

    if (calls.length === 0) {
      const text = parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
      if (!text) throw new AssistantError("A IA não conseguiu gerar uma resposta. Reformule a pergunta e tente novamente.");
      return text.slice(0, 8000);
    }

    // A resposta do modelo volta intacta (inclui as assinaturas exigidas pelos modelos Gemini 3).
    contents.push({ role: "model", parts });
    const responses: Part[] = [];
    for (const call of calls.slice(0, 6)) {
      let response: unknown;
      try {
        response = { resultado: await o.runTool(call.name, call.args ?? {}) };
      } catch (error) {
        response = { erro: error instanceof Error ? error.message : "Falha na consulta." };
      }
      responses.push({ functionResponse: { id: call.id, name: call.name, response } });
    }
    contents.push({ role: "user", parts: responses });
  }
  throw new AssistantError("A pergunta exigiu consultas demais. Tente dividi-la em partes menores.");
}
