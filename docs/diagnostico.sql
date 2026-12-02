-- Somente leitura. Rode no SQL Editor do Supabase para saber quais migrações faltam.
-- Cada linha "false" indica que a migração correspondente não foi aplicada.
select 'schema/segurança (0100, 0200)' as migracao, to_regclass('public.categories') is not null as aplicada
union all select 'funções (0300)', to_regprocedure('public.register_sale(uuid,uuid,public.payment_method,jsonb,text,text)') is not null
union all select 'views/relatórios (0400)', to_regclass('public.categories_overview') is not null
union all select 'gatilho de cadastro (0500)', to_regprocedure('public.handle_new_user()') is not null
union all select 'fornecedores (1116)', to_regclass('public.suppliers') is not null
union all select 'indicadores (1124120000)', to_regprocedure('public.report_period_metrics(uuid,date,date)') is not null
union all select 'resultado de promoções (1124120100)', exists (select 1 from pg_proc where proname = 'report_promotion_results')
union all select 'categorias e assistente (1202)', to_regclass('public.ai_conversations') is not null;
