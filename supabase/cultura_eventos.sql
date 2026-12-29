-- Aplicar uma vez antes de activar o módulo de eventos.
begin;
alter table public.agenda_events
  add column cultural_plan jsonb check(cultural_plan is null or
    (department='artistas' and event_type='event' and jsonb_typeof(cultural_plan)='object')),
  add column cultural_contract_id uuid references public.artist_contracts(id);
alter table public.institutional_transactions
  add column cultural_event_id uuid references public.agenda_events(id) on delete restrict,
  add column tickets integer check(tickets>0),
  add constraint event_department check(cultural_event_id is null or department='artistas');
create index cultural_transactions_event on public.institutional_transactions(cultural_event_id);
alter table public.finance_obligations
  add column cultural_event_id uuid references public.agenda_events(id) on delete restrict,
  add column cultural_category text;
create index cultural_obligations_event on public.finance_obligations(cultural_event_id);
create function public.pay_cultural_obligation(p_id uuid,p_receipt uuid,p_date date,p_amount numeric,p_account uuid,p_method text,p_document text)
returns void language plpgsql security invoker set search_path='' as $$
declare o public.finance_obligations%rowtype;
begin
 if public.is_admin() is not true then raise exception 'Acesso restrito'; end if;
 select * into strict o from public.finance_obligations where id=p_id and cultural_event_id is not null for update;
 if o.status in ('paid','cancelled') or p_amount<=0 or round(p_amount,2)<>p_amount or o.paid_amount+p_amount>o.total_amount then
   raise exception 'Confere o saldo pendente e actualiza a página';
 end if;
 insert into public.finance_payments(id,obligation_id,payment_date,amount,account_id,payment_method,document_url,created_by)
 values(p_receipt,o.id,p_date,p_amount,p_account,p_method,p_document,auth.uid());
 update public.finance_obligations set paid_amount=paid_amount+p_amount,
 status=case when paid_amount+p_amount=total_amount then 'paid' else 'partial' end,updated_at=now() where id=o.id;
 insert into public.institutional_transactions(id,transaction_date,direction,category,department,description,amount,account_id,payment_method,approval_status,approved_by,approved_at,created_by,cultural_event_id)
 values(p_receipt,p_date,case when o.obligation_type='payable' then 'expense' else 'income' end,coalesce(o.cultural_category,'Recebimento'),'artistas',o.description,p_amount,p_account,p_method,'approved',auth.uid(),now(),auth.uid(),o.cultural_event_id);
end $$;
revoke execute on function public.pay_cultural_obligation from public,anon;
grant execute on function public.pay_cultural_obligation to authenticated;
notify pgrst,'reload schema';
commit;
