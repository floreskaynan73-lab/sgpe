import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/brand";

const FEATURES = [
  ["Estoque", "Saldo atualizado e alerta do que precisa repor."],
  ["Vendas", "Cada venda baixa o estoque automaticamente."],
  ["Preços", "Custo, margem e promoções de cada produto."],
  ["Relatórios", "Resultados por período, para imprimir ou exportar."],
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-2">
      <aside className="hidden flex-col justify-between bg-navy p-12 text-slate-200 lg:flex xl:px-20">
        <div className="flex items-center gap-3">
          <BrandMark tone="light" size={44} />
          <span className="text-xl font-semibold tracking-wide text-white">SGPE</span>
        </div>
        <div className="max-w-lg py-10">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-white">
            Controle sua empresa sem complicação.
          </h1>
          <dl className="mt-10 border-t border-white/15">
            {FEATURES.map(([title, text]) => (
              <div key={title} className="grid grid-cols-[7rem_1fr] gap-4 border-b border-white/15 py-4">
                <dt className="font-semibold text-white">{title}</dt>
                <dd className="text-sm leading-6 text-slate-300">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-xs text-slate-400">Sistema de Gerenciamento Web para Pequenas Empresas</p>
      </aside>

      <div className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-10 lg:min-h-0">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark tone="dark" size={36} />
            <span className="text-lg font-semibold tracking-wide text-navy">SGPE</span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
