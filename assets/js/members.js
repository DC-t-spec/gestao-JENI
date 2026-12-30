import {icon,escapeText as esc} from './workspace.js';
const date=(d,month=false)=>d?new Date(d.slice(0,10)+'T12:00:00').toLocaleDateString('pt-PT',{month:'short',year:'numeric',...month?{}:{day:'numeric'}}):'—';
const initials=name=>name.trim().split(/\s+/).filter((_,i,a)=>!i||i===a.length-1).map(x=>x[0]).join('').toUpperCase();
export function members(root,partners,dues,money,actions){
 const months=[...new Set(dues.map(d=>d.due_month))].sort().reverse();
 root.innerHTML=`
  <section class="card people"><div class="section-head"><h3>Sócios <small>${partners.length}</small></h3>
    <button class="soft" id="new-person">${icon('UserRoundPlus')} Novo sócio</button></div>
    ${partners.map((p,i)=>`<div class="person">
       <div class="identity"><span class="initials">${esc(initials(p.full_name))}</span>
       <div><b>${esc(p.full_name)}</b><small>${esc(p.email||p.phone||'Sem contacto')}</small>${p.phone&&p.email?'<small>'+esc(p.phone)+'</small>':''}</div>
       <span class="state ${p.is_active?'green':'gold'}">${p.is_active?'Activo':'Inactivo'}</span></div>
       <div class="person-foot"><div><small>Quota mensal</small><b>${money(p.monthly_due)}</b></div>
       ${p.is_active?`<button class="soft" data-pay="${i}">${icon('Plus')} Quota</button>`:''}
       <details><summary aria-label="Gerir sócio">•••</summary>${actions('partners',p.id,true)}</details></div>
    </div>`).join('')||'<p>Adiciona o primeiro sócio para registar quotas.</p>'}
  </section>
  <section class="card history"><div class="section-head"><h3>Quotas pagas</h3><button class="btn btn-primary" id="new-payment">${icon('Plus')} Registar quota</button></div>
   <div class="criteria"><select aria-label="Filtrar por sócio"><option value="">Todos os sócios</option>${[...new Set(dues.map(d=>d.partner_name))].map(n=>`<option>${esc(n)}</option>`).join('')}</select>
   <select aria-label="Filtrar por mês"><option value="">Todos os meses</option>${months.map(m=>`<option value="${esc(m)}">${date(m,true)}</option>`).join('')}</select></div>
   <div class="receipts"></div><div class="pager"><span></span><button class="soft" aria-label="Anterior">‹</button><button class="soft" aria-label="Seguinte">›</button></div>
  </section>`;
 const [who,when]=root.querySelectorAll('.criteria select');
 const [prev,next]=root.querySelectorAll('.pager button');
 let page=0;
 function render(){
   const filtered=dues.filter(d=>(!who.value||who.value===d.partner_name)&&(!when.value||when.value===d.due_month));
   root.querySelector('.receipts').innerHTML=filtered.slice(page*5,page*5+5).map(d=>`<div class="receipt"><span class="tile green">${icon('Check')}</span><div><b>${esc(d.partner_name)}</b>
   <small>Quota de ${date(d.due_month,true)} · Pago em ${date(d.payment_date)}</small><small>${esc(d.finance_accounts?.account_name)}${d.in_opening?' · Incluída no saldo inicial':''}</small></div><b>${money(d.amount)}</b></div>`).join('')||'<p>Sem pagamentos neste filtro.</p>';
   root.querySelector('.pager span').textContent=filtered.length+' registos · '+money(filtered.reduce((s,d)=>s+Math.round(d.amount*100),0)/100);
   prev.disabled=!page;next.disabled=(page+1)*5>=filtered.length;
 }
 prev.onclick=()=>{page--;render()};next.onclick=()=>{page++;render()};
 who.onchange=when.onchange=()=>{page=0;render()};render();
 const person=document.querySelector('#partner-form'),payment=document.querySelector('#direction-due-form');
 const dialog=document.querySelector('#member-dialog');
 dialog.querySelector('button.close').onclick=()=>dialog.close();
 function choose(){
   const p=partners.find(p=>p.full_name===payment.elements.partner_name.value);
   if(p)payment.elements.amount.value=p.monthly_due;
 }
 payment.elements.partner_name.onchange=choose;
 function open(form,p){
   for(const f of [person,payment])f.parentElement.hidden=f!==form;
   const change=p&&payment.elements.partner_name.value!==p.full_name;
   if(change)payment.elements.partner_name.value=p.full_name;
   if(form===payment&&(change||!payment.dataset.started)){
     payment.dataset.started=1;
     const now=new Date().toLocaleDateString('sv-SE',{timeZone:'Africa/Maputo'});
     payment.elements.payment_date.value=now;
     payment.elements.due_month.value=now.slice(0,7);choose();
   }
   if(form===payment)payment.elements.account_id.value='';
   dialog.showModal();
 }
 root.querySelector('#new-person').onclick=()=>open(person);
 root.querySelector('#new-payment').onclick=()=>open(partners.some(p=>p.is_active)?payment:person);
 root.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>open(payment,partners[b.dataset.pay]));
 root.querySelectorAll('details').forEach(d=>d.ontoggle=()=>{
   if(d.open)root.querySelectorAll('details').forEach(o=>{if(o!==d)o.open=false});
 });
 for(const form of [payment,person]){
   const labels=form===payment?['Sócio','Mês da quota','Data do pagamento','Valor (MT)']:['Nome completo','Email','Telefone','Quota mensal (MT)','Data de adesão','Observações'];
   form.querySelectorAll('input,select,textarea').forEach((el,i)=>{
     if(el.name==='account_id')return;
     const label=document.createElement('label');label.textContent=labels[i];el.before(label);label.append(el);
   });
   form.addEventListener('submit',()=>{form.querySelector('button').disabled=true});
 }
}
