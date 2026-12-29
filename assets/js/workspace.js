import {sheets} from './fichas.js';
export const icon=name=>`<svg class="ji" aria-hidden="true"><use href="./assets/ui/icons.svg#${name}"/></svg>`;
export const escapeText=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const $=s=>document.querySelector(s);
const admin=!!$('#management-app');
const nav=$('aside nav');
const side=$('aside');
const nodes=[...nav.children];
const symbols=admin?'LayoutDashboard Mic Wallet Folder Megaphone Music Bird Calendar Users ChartColumn':'Layers LayoutDashboard ShoppingBasket Boxes ShoppingBag Activity Egg Store IceCreamBowl HandCoins ChartColumn Settings';
const groups=admin?{0:'Principal',3:'Departamentos',7:'Organização'}:{0:'Principal',2:'Avicultura',7:'Comércio',9:'Gestão'};
const logo=`<span class="mark">${icon('Layers')}</span><span>JENI<small>${admin?'Gestão empresarial':'Operações'}</small></span>`;
$('.brand,.management-brand').innerHTML=logo;
if(!admin)$('.auth-box h1').innerHTML=logo.replace('Operações','Gestão empresarial');
nodes.forEach((node,i)=>{
  node.insertAdjacentHTML('afterbegin',icon(symbols.split(' ')[i]));
  if(groups[i])node.insertAdjacentHTML('beforebegin','<small class="group">'+groups[i]+'</small>');
  node.addEventListener('click',()=>{closeMenu();window.scrollTo(0,0)});
});
const main=$('main');
main.insertAdjacentHTML('afterbegin',`<div class="command"><button aria-label="Menu" id="toggle-menu">${icon('PanelLeft')}</button>
<button id="find">${icon('Search')} Procurar área <kbd>Ctrl K</kbd></button>
<span></span><button id="exit">${icon('LogOut')} Sair</button></div>`);
$('#exit').onclick=()=>$('#management-logout,#logout-btn').click();
document.body.insertAdjacentHTML('beforeend','<button hidden class="veil" aria-label="Fechar menu"></button><dialog id="finder"><input type="search" aria-label="Pesquisar" placeholder="Procurar área…"><div></div></dialog>');
const mobile=matchMedia('(max-width:920px)');
function closeMenu(){document.body.classList.remove('menu-open');$('.veil').hidden=true}
$('#toggle-menu').onclick=()=>{
 if(mobile.matches){document.body.classList.add('menu-open');$('.veil').hidden=false;nodes.find(n=>!n.hidden)?.focus()}
 else document.body.classList.toggle('compact');
};
$('.veil').onclick=closeMenu;
mobile.onchange=closeMenu;
const search=$('#finder'),field=search.querySelector('input');
const clean=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
field.oninput=()=>{
 const list=search.querySelector('div');
 list.replaceChildren();
 for(const node of nodes.filter(n=>!n.hidden&&clean(n.textContent).includes(clean(field.value)))){
   const b=document.createElement('button'); b.innerHTML=node.innerHTML;
   b.onclick=()=>{search.close();node.click()};list.append(b);
 }
 if(!list.children.length)list.textContent='Nenhuma área encontrada.';
};
field.onkeydown=e=>{if(e.key==='Enter')search.querySelector('button')?.click()};
$('#find').onclick=()=>{field.value='';field.oninput();search.showModal()};
search.onclick=e=>{if(e.target===search)search.close()};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')closeMenu();
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!main.closest('[hidden]')&&!$('dialog[open]')){
   e.preventDefault();$('#find').click();
 }
});
const metrics=[[/morte|perda|despesa|a pagar|compra/i,'TrendingDown','rose'],[/receita|venda|ganho|resultado/i,'TrendingUp','green'],[/quota|sócio|artista|colaborador/i,'Users','purple'],[/receber|pendente|prazo/i,'Clock','gold'],[/ovo/i,'Egg','gold'],[/ave|frango|poedeira/i,'Bird','blue'],[/conta|banco/i,'Building2','blue']];
function enhance(){
 sheets($('#page-content,#management-content'),icon);
 document.querySelectorAll('.stat h4:not([data-icon]),.quick-card:not([data-icon])').forEach(h=>{
   const [,symbol,color]=metrics.find(([re])=>re.test(h.textContent))||[null,'Wallet','green'];
   h.dataset.icon=color;
   h.insertAdjacentHTML('afterbegin','<span class="tile '+color+'">'+icon(symbol)+'</span>');
   if(h.dataset.quick){h.tabIndex=0;h.setAttribute('role','button');h.onkeydown=e=>{if(e.key==='Enter')h.click()}}
 });
 document.querySelectorAll('.table-wrap table:not([data-ready])').forEach(t=>{
   t.dataset.ready='1';
   const labels=[...t.querySelectorAll('thead th')].map(th=>th.textContent);
   if(!labels.length||t.querySelector('tfoot')||t.closest('.report-document'))return;
   t.querySelectorAll('tbody tr').forEach(row=>{
     if(row.cells.length===labels.length)[...row.cells].forEach((cell,i)=>cell.dataset.label=labels[i]);
   });
   if(t.rows.length>7){
     const filter=document.createElement('input');
     filter.type='search';filter.placeholder='Filtrar registos…';filter.className='filter';
     filter.oninput=()=>{for(const r of t.querySelectorAll('tbody tr'))r.hidden=!clean(r.textContent).includes(clean(filter.value))};
     t.closest('.table-wrap').before(filter);
   }
 });
}
new MutationObserver(enhance).observe($('#page-content,#management-content'),{childList:true,subtree:true});
enhance();

// Keep forms mounted while switching views so unfinished entries survive.
export function sections(container,labels){
 const panels=[...container.querySelectorAll(':scope > [data-section]')];
 const bar=document.createElement('div');
 bar.className='switches';
 const buttons=labels.map((label,i)=>{
   const button=document.createElement('button');
   button.textContent=label;
   button.onclick=()=>{
     for(const panel of panels)panel.hidden=Number(panel.dataset.section)!==i;
     buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
   };
   bar.append(button);
   return button;
 });
 panels[0].before(bar);
 buttons[0].click();
 container.addEventListener('show-section',e=>{
   const panel=e.target.closest('[data-section]');
   if(panel)buttons[panel.dataset.section].click();
 });
}
export function reveal(form){
 if(!form)return;
 if(form.closest('dialog.sheet')){form.dispatchEvent(new Event('open-sheet'));return;}
 form.dispatchEvent(new Event('show-section',{bubbles:true}));
 form.closest('.card').scrollIntoView({block:'start'});
}
