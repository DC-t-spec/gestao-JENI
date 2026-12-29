const titles={
  'finance-account-form':'Nova conta','finance-transaction-form':'Novo movimento',
  'finance-obligation-form':'Conta a pagar ou receber','finance-payment-form':'Registar pagamento',
  'finance-budget-form':'Novo orçamento','finance-transfer-form':'Transferir',
  'finance-advance-form':'Adiantamento ou reembolso','artist-form':'Novo artista',
  'hr-employee-form':'Novo colaborador','event-form':'Agendar evento','comment-form':'Comentar',
  'task-form':'Nova tarefa','entry-form':'Nova entrada','project-record-form':'Novo projecto',
  'marketing-expense-form':'Nova despesa','content-form':'Novo conteúdo','resource-form':'Novo material'
};
const fields={
  department:'Área',direction:'Movimento',payment_method:'Método de pagamento',account_id:'Conta',
  approval_status:'Aprovação',status:'Estado',recurrence:'Frequência',contract_type:'Tipo de contrato',
  start_date:'Início',end_date:'Fim',due_date:'Vencimento',issue_date:'Emissão',payment_date:'Data do pagamento',
  artist_id:'Artista',activity_type:'Actividade',transaction_date:'Data do movimento',payment_status:'Estado do pagamento',
  project_id:'Projecto',obligation_type:'Tipo de conta',account_type:'Tipo de conta',transfer_date:'Data da transferência',
  from_account_id:'Conta de origem',to_account_id:'Conta de destino',period_start:'Início do período',period_end:'Fim do período',
  priority:'Prioridade',event_type:'Tipo de evento',event_date:'Data',start_time:'Hora de início',end_time:'Hora de fim',
  activity_date:'Data da actividade',obligation_id:'Conta pendente',employee_id:'Colaborador',responsible_id:'Responsável',
  request_date:'Data do pedido',hire_date:'Admissão',birth_date:'Nascimento',gender:'Género',marital_status:'Estado civil'
};
function labelFields(form){
  for(const el of form.querySelectorAll(':scope > input:not([type=hidden]),:scope > select,:scope > textarea')){
    const label=document.createElement('label');
    label.textContent=fields[el.name]||el.placeholder||({date:'Data',time:'Hora',month:'Mês'})[el.type]||el.options?.[0]?.text||el.name;
    if(el.required)label.textContent+=' *';
    el.before(label);label.append(el);
  }
}
export function sheets(root,icon){
  const forms=[...root.querySelectorAll('.card > form.form-grid')].filter(f=>
    !f.closest('dialog,.modal-card,.report-controls')&&!f.id.startsWith('report')&&!f.id.startsWith('retail-'));
  if(!forms.length)return;
  const bar=document.createElement('div');
  bar.className='sheet-tools';
  root.prepend(bar);
  const cards=new Set();
  for(const form of forms){
    const card=form.parentElement,head=form.previousElementSibling;
    const title=titles[form.id]||(head?.tagName==='H3'?head.textContent:'Novo registo');
    const section=form.closest('[data-section]')?.dataset.section;
    const feedback=form.nextElementSibling;
    const button=document.createElement('button');
    button.type='button';button.className=bar.childElementCount?'btn btn-secondary':'btn btn-primary';
    button.innerHTML=icon('Plus');button.append(' '+title);
    const dialog=document.createElement('dialog');
    dialog.className='sheet';dialog.setAttribute('aria-label',title);
    dialog.innerHTML='<header><h2></h2><button class="close" aria-label="Fechar">'+icon('X')+'</button></header><div class="sheet-body"></div>';
    dialog.querySelector('h2').textContent=title;
    const body=dialog.querySelector('.sheet-body');
    const close=dialog.querySelector('button');
    close.onclick=()=>dialog.close();
    if(head?.tagName==='H3'&&form.id!=='finance-account-form')head.remove();
    labelFields(form);
    const optional=[...form.querySelectorAll(':scope > label')].filter(label=>{
      const input=label.querySelector('input,textarea');
      return input&&!input.required&&['spotify_url','youtube_url','instagram_url','biography','notes','document_url','platform_links','distributor'].includes(input.name);
    });
    if(optional.length>1){
      const extra=document.createElement('details');
      extra.className='optional';
      extra.innerHTML='<summary>'+(form.id==='artist-form'?'Plataformas, biografia e notas':'Documentos e notas')+'</summary>';
      extra.append(...optional);
      form.querySelector(':scope > button')?.before(extra);
      if(!extra.isConnected)form.append(extra);
      extra.addEventListener('invalid',()=>extra.open=true,true);
    }
    body.append(form);
    if(feedback?.id.endsWith('feedback'))body.append(feedback);
    bar.append(button);root.append(dialog);
    cards.add(card);
    button.onclick=()=>{
      if(section)root.querySelectorAll('.switches button')[Number(section)]?.click();
      dialog.showModal();
      form.querySelector('input:not([disabled],[type=hidden]),select:not([disabled]),textarea')?.focus({preventScroll:true});
    };
    form.addEventListener('open-sheet',()=>button.click());
    form.addEventListener('input',()=>button.classList.add('draft'));
    dialog.onclose=()=>button.focus({preventScroll:true});
  }
  for(const card of cards){
    if(!card.querySelector(':scope > :not(hr)'))card.classList.add('sheet-empty');
    const group=card.parentElement;
    if(group.matches('.split,.cards-2')&&![...group.children].some(c=>!c.classList.contains('sheet-empty')))group.classList.add('sheet-empty');
  }
}
