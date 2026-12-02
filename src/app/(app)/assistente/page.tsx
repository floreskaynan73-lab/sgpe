import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { InlineConfirm } from "@/components/ui/inline-confirm";
import { PageHeader, Panel } from "@/components/ui/page";
import { askAssistant, deleteConversation } from "@/features/assistente/actions";
import { ChatForm } from "@/features/assistente/components/chat-form";
import { requireAppContext } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { logDbError } from "@/lib/errors";
import { firstParam, type SearchParams } from "@/lib/search";

export const metadata: Metadata = { title: "SGPE Inteligente" };
// A resposta da IA pode levar mais que o limite padrão de uma função.
export const maxDuration = 60;

export default async function AssistantPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const ctx = await requireAppContext();
  const requested = firstParam(params.c);

  const list = await ctx.supabase
    .from("ai_conversations")
    .select("id, title")
    .eq("company_id", ctx.company.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (list.error) logDbError("listConversations", list.error);
  const conversations = (list.data ?? []) as { id: string; title: string }[];
  const current = requested && /^[0-9a-f-]{36}$/i.test(requested) ? requested : "";

  const history = current
    ? await ctx.supabase.from("ai_messages").select("id, role, content").eq("company_id", ctx.company.id).eq("conversation_id", current).order("id").limit(100)
    : null;
  const messages = (history?.data ?? []) as { id: number; role: "user" | "assistant"; content: string }[];
  const conversationId = messages.length ? current : "";
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return (
    <>
      <PageHeader
        title="SGPE Inteligente"
        description="Respostas baseadas nas vendas, no estoque e nos preços cadastrados. Confira os números antes de decisões importantes."
        actions={
          <ButtonLink href="/assistente" variant="secondary">
            <Plus aria-hidden className="h-4 w-4" /> Nova conversa
          </ButtonLink>
        }
      />
      {!configured ? (
        <Alert variant="warning" title="Assistente não configurado" className="mb-5">
          Defina a variável de ambiente GEMINI_API_KEY no servidor e publique novamente.
        </Alert>
      ) : null}
      {list.error ? (
        <Alert variant="error" className="mb-5">
          Não foi possível carregar o histórico. Verifique se a atualização do banco de dados foi aplicada.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <aside className="order-2 lg:order-1">
          <h2 className="mb-2 border-b border-line pb-2 text-sm font-semibold text-navy">Histórico</h2>
          {conversations.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma conversa ainda.</p>
          ) : (
            <ul className="space-y-0.5">
              {conversations.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/assistente?c=${c.id}`}
                    aria-current={c.id === conversationId ? "page" : undefined}
                    className={cn("block truncate rounded-md px-2 py-2 text-sm hover:bg-surface", c.id === conversationId && "bg-surface font-medium text-navy")}
                    title={c.title}
                  >
                    {c.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <Panel className="order-1 min-w-0 space-y-4 lg:order-2">
          {messages.length === 0 ? (
            <p className="text-sm text-muted">Escolha uma pergunta ou escreva a sua.</p>
          ) : (
            <ol className="space-y-4" aria-label="Conversa">
              {messages.map((m) => (
                <li key={m.id} className={cn("flex", m.role === "user" && "justify-end")}>
                  <div
                    className={cn(
                      "max-w-[90%] whitespace-pre-wrap break-words rounded-md px-3.5 py-2.5 text-sm leading-relaxed",
                      m.role === "user" ? "bg-navy text-white" : "border border-line bg-surface text-ink",
                    )}
                  >
                    <span className="sr-only">{m.role === "user" ? "Você: " : "Assistente: "}</span>
                    {m.content}
                  </div>
                </li>
              ))}
            </ol>
          )}
          <ChatForm key={conversationId || "nova"} action={askAssistant} conversationId={conversationId} />
          {conversationId ? (
            <InlineConfirm
              key={`del-${conversationId}`}
              triggerLabel="Excluir conversa"
              title="Excluir esta conversa?"
              confirmLabel="Confirmar exclusão"
              pendingLabel="Excluindo…"
              action={deleteConversation}
              hidden={{ id: conversationId }}
            />
          ) : null}
        </Panel>
      </div>
    </>
  );
}
