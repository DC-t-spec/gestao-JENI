const {PGlite}=require('@electric-sql/pglite'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql as $$select null::uuid$$;
 create function is_admin() returns boolean language sql as $$select true$$;
 create table auth.users(id uuid primary key);
 create table artist_contracts(id uuid primary key);
 create table company_projects(id uuid primary key);
 create table agenda_events(id uuid primary key,department text,event_type text);`);
 for(const [file,stop] of [['20260727_management_phase2','create table if not exists public.funding_opportunities'],['20260727_finance_module','create table if not exists public.finance_budgets'],['cultura_eventos','--end']])
  await db.exec(fs.readFileSync('supabase/'+file+'.sql','utf8').split(stop)[0]);
 await db.exec(`insert into agenda_events values(gen_random_uuid(),'artistas','event');
 insert into finance_accounts(account_name,account_type) values('Caixa','cash');
 insert into finance_obligations(obligation_type,entity_name,description,total_amount,issue_date,due_date,cultural_event_id)
 select 'receivable','Test','Show',500,current_date,current_date,id from agenda_events;`);
 const pay=(n,i)=>db.exec(`select pay_cultural_obligation(id,'00000000-0000-0000-0000-00000000000${i}',current_date,${n},(select id from finance_accounts),'cash',null) from finance_obligations`);
 await pay(200,1);await assert.rejects(pay(200,1));await assert.rejects(pay(301,2));
 await pay(300,2);
 assert.deepEqual((await db.query('select status,paid_amount::int paid,(select sum(amount)::int from institutional_transactions) total from finance_obligations')).rows,[{status:'paid',paid:500,total:500}]);
 await db.close();
})().catch(e=>{console.error(e.message);process.exitCode=1});
