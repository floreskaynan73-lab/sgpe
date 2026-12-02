"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { SendHorizontal } from "lucide-react";
import { initialActionState, type ActionState } from "@/lib/actions";
import { Textarea } from "@/components/ui/fields";
import { FormMessage, fieldValue } from "@/components/ui/form-message";
import { Spinner } from "@/components/ui/spinner";
import { SubmitButton } from "@/components/ui/submit-button";

const SUGGESTIONS = [
  "Quanto minha empresa vendeu hoje?",
  "Como estão as vendas deste mês em comparação com o anterior?",
  "Quais produtos precisam ser repostos?",
  "Quais produtos estão parados há 30 dias?",
  "Quais produtos têm a margem mais baixa?",
  "Faça um resumo das vendas desta semana.",
];

function Suggestions() {
  const { pending } = useFormStatus();
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {SUGGESTIONS.map((s) => (
        <li key={s}>
          <button
            type="submit"
            name="suggestion"
            value={s}
            disabled={pending}
            className="h-full w-full rounded-md border border-line bg-white px-3 py-2.5 text-left text-sm text-ink transition-colors hover:border-brand hover:bg-surface disabled:opacity-60"
          >
            {s}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Processing() {
  const { pending } = useFormStatus();
  return pending ? (
    <p role="status" className="flex items-center gap-2 text-sm text-muted">
      <Spinner /> Consultando os dados e preparando a resposta…
    </p>
  ) : null;
}

export function ChatForm({
  action,
  conversationId,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  conversationId: string;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="conversation_id" value={conversationId} />
      {conversationId ? null : <Suggestions />}
      <Processing />
      <FormMessage state={state} />
      <div className="flex items-end gap-2">
        <Textarea
          name="question"
          rows={2}
          maxLength={500}
          aria-label="Sua pergunta"
          placeholder="Pergunte sobre vendas, estoque ou preços"
          defaultValue={fieldValue(state, "question")}
        />
        <SubmitButton pendingText="Enviando">
          <SendHorizontal aria-hidden className="h-4 w-4" /> Perguntar
        </SubmitButton>
      </div>
    </form>
  );
}
