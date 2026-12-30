-- Consolidar cada origem uma vez. As quotas anteriores já integram a abertura da única conta activa.
set local lock_timeout='5s';
lock table public.partner_dues,public.finance_accounts,public.financial_accounts in share row exclusive mode;
do $$ begin
 if (select count(*) from public.finance_accounts where is_active and currency='MZN')<>1
 or exists(select from public.financial_accounts) then raise exception 'Rever saldos antes de migrar'; end if;
end $$;

-- O catálogo operacional só contém os nomes e tipos, sem divulgar saldos institucionais.
create function public.sync_jeni_account() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.financial_accounts(id,name,type,is_active,opening_balance)
 values(new.id,new.account_name,case when new.account_type in ('bank','cash','card','mpesa','emola') then new.account_type
 when new.account_name ilike '%pesa%' then 'mpesa' when new.account_name ilike '%mola%' then 'emola' else 'other' end,
 new.is_active and new.currency='MZN',0)
 on conflict(id) do update set name=excluded.name,type=excluded.type,is_active=excluded.is_active;
 return new;
end $$;
revoke all on function public.sync_jeni_account() from public,anon,authenticated;
create trigger sync_jeni_account after insert or update of account_name,account_type,is_active,currency on public.finance_accounts
for each row execute function public.sync_jeni_account();
update public.finance_accounts set account_name=account_name;
alter table public.financial_accounts add foreign key(id) references public.finance_accounts on delete cascade;
revoke insert,update,delete on public.financial_accounts from anon,authenticated;

alter table public.partner_dues add column account_id uuid references public.finance_accounts,add column in_opening boolean not null default false;
update public.partner_dues set account_id=(select id from public.finance_accounts where is_active and currency='MZN'),in_opening=true;
alter table public.partner_dues alter column account_id set not null;
alter table public.company_projects add column account_id uuid not null references public.finance_accounts;
alter table public.marketing_expenses add column account_id uuid not null references public.finance_accounts;
alter table public.project_expenses add column account_id uuid not null references public.finance_accounts;
alter table public.finance_advances add column account_id uuid references public.finance_accounts,add check(status not in ('paid','settled') or account_id is not null);
alter table public.finance_obligations add column initial_account_id uuid references public.finance_accounts;
alter table public.institutional_transactions alter column account_id set not null;
alter table public.finance_payments alter column account_id set not null;
alter table public.retail_movements add column account_id uuid references public.finance_accounts;
alter table public.retail_payments add column account_id uuid not null references public.finance_accounts;

create function public.check_jeni_account() returns trigger language plpgsql set search_path='' as $$
declare a uuid;
begin
 if tg_table_name='partner_dues' then
   if tg_op='INSERT' and (new.in_opening or new.amount<=0) then raise exception 'Quota inválida'; end if;
   if tg_op='UPDATE' and (old.in_opening or new.in_opening) then raise exception 'Quota incluída na abertura'; end if;
 end if;
 foreach a in array array(select (to_jsonb(new)->>k)::uuid from unnest(tg_argv) k) loop
   if a is not null and not exists(select from public.financial_accounts where id=a and is_active) then raise exception 'Seleccione uma conta activa em MT'; end if;
 end loop;
 return new;
end $$;
do $$ declare t text;begin
 foreach t in array array['partner_dues','company_projects','marketing_expenses','project_expenses','finance_advances','institutional_transactions','finance_payments','financial_transactions'] loop
 execute format('create trigger check_account before insert or update on public.%I for each row execute function public.check_jeni_account(''account_id'')',t);
 end loop;
end $$;
create trigger check_account before insert on public.finance_transfers for each row execute function public.check_jeni_account('from_account_id','to_account_id');
create trigger check_account before insert on public.finance_obligations for each row execute function public.check_jeni_account('initial_account_id');

-- A compra e o recebimento de comércio conservam a conta no mesmo pedido.
create function public.retail_cash_account() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='retail_movements' then
   if new.kind<>'entry' or coalesce(new.total_cost,0)=0 then return new; end if;
 end if;
 new.account_id:=nullif(current_setting('jeni.cash_account',true),'')::uuid;
 if not exists(select from public.financial_accounts where id=new.account_id and is_active) then raise exception 'Escolha a conta do movimento'; end if;
 return new;
end $$;
create trigger cash_account before insert on public.retail_movements for each row execute function public.retail_cash_account();
create trigger cash_account before insert on public.retail_payments for each row execute function public.retail_cash_account();
create function public.jeni_retail(p_account uuid,p_kind text,p_data jsonb) returns void language plpgsql set search_path=public,pg_temp as $$
begin
 perform set_config('jeni.cash_account',coalesce(p_account::text,''),true);
 if p_kind='sale' then
 perform public.register_retail_sale((p_data->>'p_product')::uuid,(p_data->>'p_quantity')::int,p_data->>'p_payment_method',p_data->>'p_customer',(p_data->>'p_paid')::numeric,(p_data->>'p_date')::date,p_data->>'p_notes');
 elsif p_kind='entry' then
 perform public.register_retail_purchase((p_data->>'p_product')::uuid,(p_data->>'p_date')::date,(p_data->>'p_quantity')::int,(p_data->>'p_entry_cost')::numeric,p_data->>'p_funding_source',p_data->>'p_notes');
 elsif p_kind='payment' then
 perform public.register_retail_payment((p_data->>'p_sale')::uuid,(p_data->>'p_date')::date,(p_data->>'p_amount')::numeric);
 else raise exception 'Operação inválida'; end if;
end $$;
revoke all on function public.jeni_retail from public,anon;
grant execute on function public.jeni_retail to authenticated;

-- Um único movimento por venda, compra ou prestação. O registo inicial de frangos
-- também integra sale_payments para que o cálculo de prestações mantenha a entrada.
alter table public.sales add column account_id uuid references public.financial_accounts;
alter table public.purchases add column account_id uuid not null references public.financial_accounts;
alter table public.egg_sales add column account_id uuid references public.financial_accounts,add column paid_on date;
alter table public.sale_payments add column account_id uuid not null references public.financial_accounts;
create unique index cash_reference_once on public.financial_transactions(reference_type,reference_id)
 where reference_type in ('sale','sale_payment','purchase','egg_sale');
create function public.poultry_cash_entry() returns trigger language plpgsql set search_path='' as $$
declare v numeric; d date; kind text; label text;
begin
 if tg_table_name='sales' then
  if new.amount_paid>0 then
   insert into public.sale_payments(sale_id,payment_date,amount_paid,payment_method,created_by,account_id)
   values(new.id,new.sale_date,new.amount_paid,new.payment_method,new.created_by,new.account_id);
  end if;
  return new;
 elsif tg_table_name='sale_payments' then
  v:=new.amount_paid;d:=new.payment_date;kind:='sale_payment';label:='Pagamento de frangos';
  perform 1 from public.sales where id=new.sale_id for update;
  if (select sum(amount_paid) from public.sale_payments where sale_id=new.sale_id)>(select total_amount from public.sales where id=new.sale_id) then raise exception 'Pagamento superior à venda'; end if;
 elsif tg_table_name='egg_sales' then
  if new.payment_method is null or (tg_op='UPDATE' and old.payment_method is not null) then return new;end if;
  v:=new.total_amount;d:=coalesce(new.paid_on,new.sale_date);kind:='egg_sale';label:='Venda de ovos';
 else v:=new.total_amount;d:=new.purchase_date;kind:='purchase';label:='Compra'; end if;
 if new.account_id is null then raise exception 'Seleccione a conta';end if;
 insert into public.financial_transactions(account_id,transaction_date,direction,transaction_type,amount,reference_type,reference_id,description,created_by)
 values(new.account_id,d,case when kind='purchase' then 'out' else 'in' end,case when kind='purchase' then 'purchase_payment' else 'sale_payment' end,v,kind,new.id,label,auth.uid());
 return new;
end $$;
create trigger poultry_cash after insert on public.sales for each row execute function public.poultry_cash_entry();
create trigger poultry_cash after insert on public.sale_payments for each row execute function public.poultry_cash_entry();
create trigger poultry_cash after insert on public.purchases for each row execute function public.poultry_cash_entry();
create trigger poultry_cash after insert or update of payment_method on public.egg_sales for each row execute function public.poultry_cash_entry();

-- A liquidação e o movimento bancário são atómicos.
create function public.pay_jeni_obligation(p_id uuid,p_receipt uuid,p_date date,p_amount numeric,p_account uuid,p_method text,p_document text,p_notes text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare o public.finance_obligations%rowtype;
begin
 if public.is_admin() is not true then raise exception 'Acesso restrito'; end if;
 select * into strict o from public.finance_obligations where id=p_id for update;
 if o.status in ('paid','cancelled') or p_amount<=0 or round(p_amount,2)<>p_amount or o.paid_amount+p_amount>o.total_amount then raise exception 'Confirme o valor por pagar';end if;
 insert into public.finance_payments(id,obligation_id,payment_date,amount,account_id,payment_method,document_url,created_by,notes)
 values(p_receipt,o.id,p_date,p_amount,p_account,p_method,p_document,auth.uid(),p_notes);
 update public.finance_obligations set paid_amount=paid_amount+p_amount,status=case when paid_amount+p_amount=total_amount then 'paid' else 'partial' end,updated_at=now() where id=o.id;
 insert into public.institutional_transactions(id,transaction_date,direction,category,department,description,amount,account_id,payment_method,approval_status,approved_by,approved_at,created_by,cultural_event_id,project_id,document_url)
 values(p_receipt,p_date,case when o.obligation_type='payable' then 'expense' else 'income' end,coalesce(o.cultural_category,'Liquidação'),coalesce(o.department,'financeiro'),o.description,p_amount,p_account,p_method,'approved',auth.uid(),now(),auth.uid(),o.cultural_event_id,o.project_id,p_document);
end $$;
revoke all on function public.pay_jeni_obligation from public,anon;
grant execute on function public.pay_jeni_obligation to authenticated;
create function public.initial_debt_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if new.paid_amount>0 then
  insert into public.institutional_transactions(transaction_date,direction,category,department,description,amount,account_id,approval_status,created_by)
  values(new.issue_date,case when new.obligation_type='payable' then 'expense' else 'income' end,'Pagamento inicial',coalesce(new.department,'financeiro'),new.description,new.paid_amount,new.initial_account_id,'approved',auth.uid());
 end if;
 return new;
end $$;
create trigger initial_payment after insert on public.finance_obligations for each row execute function public.initial_debt_receipt();

create view public.jeni_account_entries with(security_invoker=true) as
 select account_id,payment_date as day,amount as net,'Quota' as source from public.partner_dues where not in_opening
 union all select account_id,received_date,income_amount,'Projecto' from public.company_projects
 union all select account_id,expense_date,-amount,'Despesa de projecto' from public.project_expenses
 union all select account_id,expense_date,-amount,'Marketing' from public.marketing_expenses
 union all select account_id,request_date,-amount,'Adiantamento' from public.finance_advances where status in ('paid','settled')
 union all select account_id,payment_date,amount,'Comércio' from public.retail_payments
 union all select account_id,movement_date,-total_cost,'Compra de comércio' from public.retail_movements where kind='entry'
 union all select account_id,transaction_date,case when direction='in' then amount else -amount end,'Avicultura' from public.financial_transactions;
revoke all on public.jeni_account_entries from anon,public;
grant select on public.jeni_account_entries to authenticated;
create or replace view public.finance_account_balances with(security_invoker=true) as
 select a.id,a.account_name,a.account_type,a.institution_name,a.account_reference,a.opening_balance,a.currency,a.is_active,a.created_by,a.created_at,a.updated_at,
 (a.opening_balance
 +coalesce((select sum(case when t.direction='income' then t.amount else -t.amount end) from public.institutional_transactions t where t.account_id=a.id and coalesce(t.approval_status,'approved')='approved'),0)
 +coalesce((select sum(tr.amount) from public.finance_transfers tr where tr.to_account_id=a.id),0)
 -coalesce((select sum(tr.amount+tr.fee_amount) from public.finance_transfers tr where tr.from_account_id=a.id),0)
 +coalesce((select sum(e.net) from public.jeni_account_entries e where e.account_id=a.id),0))::numeric(14,2) current_balance
 from public.finance_accounts a;
notify pgrst,'reload schema';
