import {getActiveFinancialAccounts,buildFinancialAccountOptions} from './services/financial.service.js';
export async function accountField(label='Conta',required=true){
 const accounts=await getActiveFinancialAccounts();
 const options=buildFinancialAccountOptions(accounts,{placeholder:accounts.length?'Seleccione a conta':'Sem contas activas em MT'});
 return `<div class="field"><label>${label}<select name="account_id" ${required?'required':''}>${options}</select></label>
 ${accounts.length?'':'<small>Crie uma conta em Financeiro → Nova conta.</small>'}</div>`;
}
export function conditionalAccount(form,condition){
 const input=form.elements.account_id;
 const update=()=>{
   input.required=condition();
   input.disabled=!input.required;
   input.closest('.field').hidden=input.disabled;
   if(input.disabled)input.value='';
 };
 form.addEventListener('input',update);
 form.addEventListener('change',update);
 update();
}
