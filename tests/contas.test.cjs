const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create function is_admin() returns boolean language sql as $$select true$$;
 create table auth.users(id uuid primary key);
 create table artist_contracts(id uuid primary key);
 create table company_projects(id uuid primary key,received_date date,income_amount numeric);
 create table agenda_events(id uuid primary key,department text,event_type text);`);
 for(const [file,stop] of [['20260727_management_phase2','create table if not exists public.funding_opportunities'],['20260727_finance_module','alter table public.finance_accounts enable'],['cultura_eventos','--end']])
  await db.exec(fs.readFileSync('supabase/'+file+'.sql','utf8').split(stop)[0]);
 await db.exec(`begin;
 create table financial_accounts(id uuid primary key,name text,type text,is_active boolean,opening_balance numeric);
 create table partner_dues(payment_date date,amount numeric,due_month date,partner_name text,unique(due_month,partner_name));
 create table financial_transactions(account_id uuid,transaction_date date,direction text,amount numeric,reference_type text,reference_id uuid);
 create table project_expenses(expense_date date,amount numeric);
 create table marketing_expenses(expense_date date,amount numeric);
 create table retail_payments(payment_date date,amount numeric);
 create table retail_movements(movement_date date,total_cost numeric,kind text);
 create table sales(id uuid);create table purchases(id uuid);create table sale_payments(id uuid);create table egg_sales(payment_method text);
 insert into finance_accounts(account_name,account_type,opening_balance) values('Teste','bank',500);
 insert into partner_dues values(current_date,50,current_date,'A');
 insert into finance_obligations(obligation_type,entity_name,description,total_amount,issue_date,due_date)
 values('receivable','Teste','Evento',200,current_date,current_date);`);
 await db.exec(fs.readFileSync('supabase/contas_jeni.sql','utf8')+'commit;');
 const balance=async n=>assert.equal((await db.query('select current_balance from finance_account_balances')).rows[0].current_balance*1,n);
 await balance(500);
 const due=(name,account='id')=>db.exec(`insert into partner_dues(payment_date,amount,due_month,partner_name,account_id) select current_date,100,current_date,'${name}',${account} from finance_accounts`);
 await assert.rejects(due('B','null'));await due('B');await assert.rejects(due('B'));await balance(600);
 const pay=()=>db.exec("select pay_jeni_obligation(id,'00000000-0000-0000-0000-000000000001',current_date,50,(select id from finance_accounts),'cash',null) from finance_obligations");
 await pay();await assert.rejects(pay());await balance(650);
 await db.exec('update finance_accounts set is_active=false');await assert.rejects(due('C'));
 await db.close();
})().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
