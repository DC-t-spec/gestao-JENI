import {reveal} from './workspace.js';
import {supabase} from './core/supabase-client.js';

const mt = n => (n/100).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
const cents = x => Math.round(Number(x)*100);
const safe = x => String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const modes=['Evento próprio','Evento para terceiros','Representação própria','Intermediação artística'];
const categories=['Bilheteira','Patrocínios','Comissões','Prestação de serviços','Cachês','Despesa'];
const field=(label,key,type='number',attrs='')=>`<label>${label}<input name="${key}" type="${type}" required ${type==='number'?'min="0" step=".01" max="99999999" value="0"':''} ${attrs}></label>`;
const pick=(label,key,values)=>`<label>${label}<select name="${key}" required>${values.map(([id,title])=>`<option value="${safe(id)}">${safe(title)}</option>`).join('')}</select></label>`;
const pairs=values=>values.map(v=>[v,v]);
function budget(plan){
  const commission=Math.round(plan.gross*plan.rate/10000);
  const income=commission+plan.price*plan.count+plan.sponsor+plan.services;
  return {commission,income,profit:income-plan.cost};
}
async function all(table,fields,configure=q=>q){
  const rows=[];
  for(let start=0;;start+=500){
    const {data,error}=await configure(supabase.from(table).select(fields)).order('id').range(start,start+499);
    if(error)throw error;
    rows.push(...data);
    if(data.length<500)return rows;
  }
}
export async function events(root,transactions,refresh,go){
  const [agenda,artists,contracts,debts,accounts]=await Promise.all([
    all('agenda_events','id,title,event_date,start_time,location,status,artist_id,cultural_plan,cultural_contract_id',q=>q.eq('department','artistas').order('event_date')),
    all('artists','id,artistic_name'),
    all('artist_contracts','id,artist_id,contract_type,start_date,end_date',q=>q.eq('status','active')),
    all('finance_obligations','id,cultural_event_id,entity_name,total_amount,paid_amount,due_date,obligation_type,status',q=>q.eq('department','artistas')),
    all('finance_accounts','id,account_name',q=>q.eq('is_active',true).eq('currency','MZN'))
  ]);
  const shows=agenda.filter(e=>e.cultural_plan);
  const artistName=id=>artists.find(a=>a.id===id)?.artistic_name||'';
  root.innerHTML=`<div class="event-head"><h3>Agenda cultural</h3><button class="btn btn-primary" id="create-show">+ Novo evento</button></div>
  <div id="shows"></div><dialog class="event-dialog"></dialog>`;
  const dialog=root.querySelector('dialog');
  function open(title,html,save){
    dialog.innerHTML=`<form class="form-grid"><h2>${title}</h2>${html}<div role="alert"></div>
      <div class="event-head"><button type="button" class="btn btn-secondary">Cancelar</button><button class="btn btn-primary">Guardar</button></div></form>`;
    const form=dialog.querySelector('form');
    form.querySelector('[type=button]').onclick=()=>dialog.close();
    const id=crypto.randomUUID();
    form.onsubmit=async e=>{
      e.preventDefault();
      const buttons=form.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try{
        const {data:{session}}=await supabase.auth.getSession();
        if(!session)throw Error('Inicia sessão novamente.');
        const result=await save(Object.fromEntries(new FormData(form)),id,session.user.id);
        if(result.error)throw result.error;
        dialog.close();
        if(root.isConnected)await refresh();
      }catch(err){
        form.querySelector('[role=alert]').textContent=err.message;
        buttons.forEach(b=>b.disabled=false);
      }
    };
    dialog.showModal();
    return form;
  }
  root.querySelector('#create-show').onclick=()=>{
    const planOf=d=>({mode:d.mode,count:Number(d.count),price:cents(d.price),sponsor:cents(d.sponsor),
      services:cents(d.services),gross:cents(d.gross),rate:cents(d.rate),cost:cents(d.cost)});
    const form=open('Novo evento',`
      ${field('Evento','title','text','maxlength="100" pattern="[^<>]+"')}
      <div class="duo">${field('Data','date','date')}${field('Hora local','time','time')}</div>
      ${field('Local','place','text','maxlength="120" pattern="[^<>]+"')}
      ${pick('Modalidade','mode',pairs(modes))}
      <label>Artista<select name="artist"><option value="">Sem artista</option>${artists.map(a=>`<option value="${safe(a.id)}">${safe(a.artistic_name)}</option>`).join('')}</select></label>
      <label>Contrato<select name="contract"></select></label>
      <h3>Orçamento em MT</h3><div class="duo">
      ${field('Bilhetes previstos','count')}${field('Preço unitário','price')}
      ${field('Patrocínios','sponsor')}${field('Serviços e receitas próprias','services')}
      ${field('Cachê bruto do artista','gross')}${field('Comissão JENI (%)','rate')}
      ${field('Custos previstos da JENI','cost')}</div>
      <output></output>`,(d,id,user)=>{
        if(!d.title.trim()||!d.place.trim())throw Error('Preenche o nome e o local.');
        return supabase.from('agenda_events').insert({id,title:d.title.trim(),event_type:'event',event_date:d.date,start_time:d.time,
          location:d.place.trim(),department:'artistas',artist_id:d.artist||null,cultural_contract_id:d.contract||null,
          cultural_plan:planOf(d),created_by:user});
      });
    const f=form.elements;
    f.count.step=1;f.count.max=100000;f.rate.max=100;
    const filter=()=>{
      f.contract.innerHTML='<option value="">Sem contrato associado</option>';
      for(const c of contracts.filter(c=>c.artist_id===f.artist.value&&c.start_date<=f.date.value&&(!c.end_date||c.end_date>=f.date.value)))
        f.contract.add(new Option(c.contract_type+' · '+c.start_date,c.id));
    };
    f.artist.onchange=f.date.onchange=filter;filter();
    form.oninput=()=>{
      const p=planOf(Object.fromEntries(new FormData(form))),b=budget(p);
      form.querySelector('output').textContent='Comissão '+mt(b.commission)+' · Artista '+mt(p.gross-b.commission)+' · Resultado previsto '+mt(b.profit);
    };
    form.oninput();
  };
  const list=root.querySelector('#shows');
  if(!shows.length)list.textContent='Cria um evento para acompanhar o orçamento, as vendas e os pagamentos.';
  for(const e of shows){
    const p=e.cultural_plan,b=budget(p);
    const rows=transactions.filter(t=>t.cultural_event_id===e.id);
    const sum=direction=>rows.filter(t=>t.direction===direction).reduce((s,t)=>s+cents(t.amount),0);
    const income=sum('income'),cost=sum('expense');
    const pending=debts.filter(d=>d.cultural_event_id===e.id&&!['cancelled','paid'].includes(d.status));
    const card=document.createElement('details');
    card.className='show';
    card.innerHTML=`<summary><b>${safe(e.title)}</b> · ${safe(e.event_date)} · ${safe(e.start_time?.slice(0,5))} · ${({scheduled:'Agendado',completed:'Realizado',cancelled:'Cancelado'})[e.status]}</summary>
      <p>${[p.mode,e.location,artistName(e.artist_id),contracts.find(c=>c.id===e.cultural_contract_id)?.contract_type].filter(Boolean).map(safe).join(' · ')}</p>
      <div class="duo"><div><b>Orçamento</b><p>Receita JENI · ${mt(b.income)}<br>Comissão · ${mt(b.commission)} (${p.rate/100}%)<br>Parte do artista · ${mt(p.gross-b.commission)}<br>Patrocínios · ${mt(p.sponsor)}<br>Custos · ${mt(p.cost)}</p>Resultado previsto · ${mt(b.profit)}</div>
      <div><b>Caixa</b><p>Bilhetes vendidos · ${rows.reduce((s,t)=>s+(t.tickets||0),0)} / ${p.count} previstos<br>Recebido · ${mt(income)}<br>Pago · ${mt(cost)}<br>Falta para a meta · ${mt(Math.max(0,b.income-income))}</p>Resultado de caixa · ${mt(income-cost)}</div></div>
      <p>${rows.map(r=>safe(r.transaction_date+' · '+r.category+' · '+mt(cents(r.amount)))).join('<br>')}</p>
      <h4>Contas pendentes</h4>
      ${pending.map(d=>'<p>'+safe(d.entity_name)+' · '+(d.obligation_type==='payable'?'A pagar':'A receber')+' '+mt(cents(d.total_amount)-cents(d.paid_amount||0))+' · '+safe(d.due_date)+'</p>').join('')||'<p>Sem valores pendentes.</p>'}
      <button class="btn btn-primary">${accounts.length?'Registar pagamento':'Criar conta no Financeiro'}</button>
      <button class="btn btn-secondary debt">Nova conta pendente</button>
      <button class="btn btn-secondary settle">Liquidar no Financeiro</button>`;
    list.append(card);
    card.querySelector('.settle').onclick=async()=>{
      await go('financeiro');
      reveal(document.querySelector('#finance-payment-form'));
    };
    card.querySelector('.debt').onclick=()=>{
      const form=open('Conta pendente',field('Cliente ou fornecedor','entity','text','pattern="[^<>]+"')+
        pick('Origem','category',pairs(categories))+field('Emissão','issue','date')+
        field('Vencimento','due','date')+field('Valor em MT','amount'),(d,id,user)=>{
        if(d.due<d.issue)throw Error('Verifica a data de vencimento.');
        return supabase.from('finance_obligations').insert({id,entity_name:d.entity,description:e.title,
          obligation_type:d.category==='Despesa'?'payable':'receivable',department:'artistas',
          cultural_event_id:e.id,cultural_category:d.category+' · '+p.mode,issue_date:d.issue,
          due_date:d.due,total_amount:Number(d.amount),created_by:user});
      });
      form.elements.amount.min=.01;
    };
    card.querySelector('button').onclick=()=>{
      if(!accounts.length)return go('financeiro');
      const form=open('Pagamento do evento',`<p>Regista só o valor da JENI. Este lançamento entra directamente no Financeiro. Se já existe uma conta a receber, liquida-a no Financeiro.</p>
        ${pick('Tipo','category',pairs(categories))}${field('Data','date','date')}
        ${pick('Conta','account',[['','Seleccione a conta'],...accounts.map(a=>[a.id,a.account_name])])}
        ${pick('Método','method',[['cash','Dinheiro'],['mpesa','M-Pesa'],['emola','e-Mola'],['bank_transfer','Transferência'],['card','Cartão']])}
        ${field('Bilhetes vendidos','tickets')}${field('Valor total em MT','amount')}`,(d,id,user)=>{
          const expense=d.category==='Despesa';
          return supabase.from('institutional_transactions').insert({id,cultural_event_id:e.id,transaction_date:d.date,
            department:'artistas',direction:expense?'expense':'income',category:d.category+' · '+p.mode,
            amount:Number(d.amount),tickets:d.category==='Bilheteira'?Number(d.tickets):null,description:e.title,
            account_id:d.account,payment_method:d.method,approval_status:'approved',approved_by:user,
            approved_at:new Date().toISOString(),created_by:user});
        });
      const f=form.elements;
      f.amount.min=.01;f.tickets.min=1;f.tickets.step=1;f.tickets.value=1;
      f.tickets.oninput=()=>f.amount.value=(f.tickets.value*p.price/100).toFixed(2);
      f.category.onchange=()=>{
        f.tickets.disabled=f.tickets.parentElement.hidden=f.category.value!=='Bilheteira';
        if(f.tickets.disabled)f.amount.value='';
        else f.tickets.oninput();
      };
      f.category.onchange();
    };
  }
}
