import {
  ArrowLeftRight,
  Calculator,
  ChartColumn,
  LayoutDashboard,
  Package,
  Percent,
  Settings,
  ShoppingCart,
  Sparkles,
  Tags,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Visão geral", icon: LayoutDashboard },
  { href: "/vendas", label: "Vendas", icon: ShoppingCart, group: "Operação" },
  { href: "/produtos", label: "Produtos", icon: Package, group: "Operação" },
  { href: "/categorias", label: "Categorias", icon: Tags, group: "Operação" },
  { href: "/movimentacoes", label: "Estoque", icon: ArrowLeftRight, group: "Operação" },
  { href: "/clientes", label: "Clientes", icon: Users, group: "Relacionamento" },
  { href: "/fornecedores", label: "Fornecedores", icon: Truck, group: "Relacionamento" },
  { href: "/precificacao", label: "Precificação", icon: Calculator, group: "Inteligência" },
  { href: "/promocoes", label: "Promoções", icon: Percent, group: "Inteligência" },
  { href: "/relatorios", label: "Relatórios", icon: ChartColumn, group: "Inteligência" },
  { href: "/assistente", label: "SGPE Inteligente", icon: Sparkles, group: "Inteligência" },
  { href: "/configuracoes", label: "Configurações", icon: Settings, group: "Conta" },
];

export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
