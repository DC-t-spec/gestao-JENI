import {reveal} from './workspace.js';
import {events} from './eventos.js?v=2';
import {supabase} from './core/supabase-client.js';

const sources = ['Comissões','Cachês','Bilheteira','Patrocínios','Prestação de serviços'];
const modes = ['Representação própria','Intermediação artística','Evento próprio','Evento para terceiros'];
const format = cents => (cents/100).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' MT';
const options = values => values.map(x=>`<option>${x}</option>`).join('');

export async function culturePanel(content, go) {
  const rows=[];
  for(let start=0;;start+=500){
    const {data,error}=await supabase.from('institutional_transactions')
      .select('*')
      .eq('department','artistas').eq('approval_status','approved')
      .order('transaction_date',{ascending:false}).order('id').range(start,start+499);
    if(error) throw error;
    rows.push(...data);
    if(data.length<500) break;
  }
  if(location.hash!=='#cultura') return;
  const sum = records => records.reduce((a,r)=>a+Math.round(Number(r.amount)*100),0);
  const income=rows.filter(r=>r.direction==='income');
  const received=sum(income), expenses=sum(rows.filter(r=>r.direction==='expense'));
  const bars=[...sources,'Outras receitas'].map((name,i)=>{
    const value=sum(income.filter(r=>{
      const source=r.category?.split(' · ')[0];
      return i===sources.length?!sources.includes(source):source===name;
    }));
    return `<div class="source"><span>${name}</span><b>${format(value)}</b>
      <progress value="${value}" max="${received||1}"></progress></div>`;
  }).join('');
  content.innerHTML=`<div class="grid gap-14">
    <div class="hero"><div>Recebimentos da Cultura<strong>${format(received)}</strong>
    Movimentos aprovados · Todo o período</div><button class="btn" data-to="finance-transaction-form">+ Registar movimento</button></div>
    <div class="card" id="event-panel"></div>
    <div class="duo"><div class="card"><h3>Receitas por fonte</h3>${bars}</div>
    <div class="grid gap-14"><div class="card"><h3>Resultado de caixa</h3>
    <p>Despesas · ${format(expenses)}</p><strong>${format(received-expenses)}</strong>
    <p>Regista apenas a parte da JENI. Os contratos e cachets da agência são acompanhados em separado.</p></div>
    <div class="card"><h3>Agenciamento e eventos</h3>
    <button class="btn btn-primary" data-to="artistas">Artistas e contratos</button>
    <button class="btn btn-secondary" data-to="finance-obligation-form">Valor a receber</button>
    <p>Para liquidar uma conta a receber, usa o pagamento no Financeiro. Evita lançar a mesma receita duas vezes.</p></div></div></div>
    <div class="card"><h3>Últimos movimentos</h3><div id="cultural-list"></div></div></div>`;
  const list=content.querySelector('#cultural-list');
  if(!rows.length) list.textContent='Ainda não há movimentos aprovados.';
  for(const row of rows.slice(0,10)){
    const line=document.createElement('p');
    line.textContent=[row.transaction_date,row.category,(row.direction==='income'?'+ ':'− ')+format(Math.round(row.amount*100))].join(' · ');
    list.append(line);
  }
  content.querySelectorAll('[data-to]').forEach(b=>b.onclick=async()=>{
    if(b.dataset.to==='artistas') return go('artistas');
    await go('financeiro');
    const form=document.getElementById(b.dataset.to);
    if(!form) return;
    form.elements.department.value='artistas';
    if(form.elements.obligation_type) form.elements.obligation_type.value='receivable';
    if(form.elements.category){
      const field=form.elements.category;
      const box=document.createElement('div');
      box.innerHTML=`<label>Modalidade<select>${options(modes)}</select></label>
        <label>Fonte da receita<select>${options(sources)}</select></label>`;
      (field.closest('label')||field).before(box);
      const [mode,source]=box.querySelectorAll('select');
      function update(){
        const isIncome=form.elements.direction.value==='income';
        source.parentElement.hidden=!isIncome;
        field.readOnly=isIncome;
        field.value=isIncome?source.value+' · '+mode.value:'';
      }
      box.onchange=()=>{if(form.elements.direction.value==='income') update()};
      form.elements.direction.onchange=update;
      update();
      if(!form.elements.account_id.options[1]){
        form.insertAdjacentHTML('afterbegin','<p>Cria primeiro uma conta no quadro Caixa e contas bancárias.</p>');
      }
    }
    reveal(form);
  });
  const panel=content.querySelector('#event-panel');
  try {
    await events(panel,rows,()=>culturePanel(content,go),go);
  } catch(error) {
    panel.textContent='Agenda cultural indisponível. '+error.message;
  }
}
