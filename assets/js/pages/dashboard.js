import {sections} from '../workspace.js';
import { supabase } from '../core/supabase-client.js';
import { formatMoney, formatNumber, getCurrentUserId } from '../core/utils.js';
import { setPageHeader } from '../ui/ui.js';
import { dom } from '../ui/dom.js';
import { navTo } from '../router.js';
import {
  createManualDeposit,
  createAccountTransfer,
  getFinancialAccountBalances,
  getActiveFinancialAccounts,
  getReceivablesSummary,
  reconcileEggSaleTransactions,
  validateFinancialAccountBalances,
} from '../services/financial.service.js';

function normalizeAccountBalancesByType(accounts) {
  return (accounts || []).reduce((map, account) => {
    const accountType = String(account?.type || '').trim().toLowerCase();
    if (!accountType) return map;

    map[accountType] = Number(account?.current_balance || 0);
    return map;
  }, {});
}

function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const pad = (value) => String(value).padStart(2, '0');

  return {
    start: `${year}-${pad(month)}-01`,
    end: `${nextYear}-${pad(nextMonth)}-01`,
  };
}

function sumAmounts(rows, field = 'total_amount') {
  return (rows || []).reduce((sum, row) => sum + Number(row?.[field] || 0), 0);
}

async function getManualPoultryDebts() {
  try {
    const { data, error } = await supabase
      .from('finance_obligations')
      .select('obligation_type, total_amount, paid_amount, status')
      .eq('department', 'JENI FRANGOS');

    if (error) throw error;
    return data || [];
  } catch (debtError) {
    console.warn('Não foi possível carregar as dívidas manuais:', debtError.message);
    return [];
  }
}

function openFinancialModal({ title, fields, submitLabel, onSubmit }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-card" style="width:min(560px,100%);">
      <div class="modal-card__header">
        <h3>${title}</h3>
        <button type="button" class="btn btn-secondary" data-close-modal>Fechar</button>
      </div>
      <form class="form-grid" id="financial-action-form">
        <div class="modal-card__body">
          ${fields}
          <div id="financial-modal-feedback" class="field full"></div>
          <div class="field full" style="display:flex;gap:10px;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>
            <button type="submit" class="btn btn-primary">${submitLabel}</button>
          </div>
        </div>
      </form>
    </div>
  `;

  const previousBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  document.body.appendChild(overlay);

  const close = () => {
    document.body.style.overflow = previousBodyOverflow;
    overlay.remove();
  };
  overlay.querySelectorAll('[data-close-modal]').forEach((button) => {
    button.addEventListener('click', close);
  });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  const form = overlay.querySelector('#financial-action-form');
  const feedback = overlay.querySelector('#financial-modal-feedback');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    feedback.innerHTML = '';

    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    try {
      const formData = new FormData(form);
      await onSubmit(formData);
      close();
    } catch (error) {
      feedback.innerHTML = `<div class="alert alert-error">${error.message || 'Erro ao guardar operação financeira.'}</div>`;
    } finally {
      submitButton.disabled = false;
    }
  });
}

export async function renderDashboard() {
  setPageHeader('Operações', 'Resumo financeiro e operacional');

  const { start: monthStart, end: nextMonthStart } = getCurrentMonthRange();

  const { data, error } = await supabase
    .from('dashboard_summary')
    .select('*')
    .single();

  const [
    { data: stockData },
    { data: eggSummary },
    { data: chickenAllSales },
    { data: eggAllSales },
    { data: chickenSalePayments, error: chickenSalePaymentsError },
    { data: chickenMonthSales },
    { data: eggMonthSales },
    { data: pendingEggSales },
    manualDebts,
    receivables,
    activeAccounts,
  ] = await Promise.all([
    supabase
      .from('batch_stock_summary')
      .select('*')
      .order('start_date', { ascending: false }),
    supabase
      .from('egg_business_summary')
      .select('*')
      .single(),
    supabase
      .from('sales')
      .select('id, total_amount, amount_paid, amount_due, payment_status'),
    supabase
      .from('egg_sales')
      .select('id, total_amount, payment_method'),
    supabase
      .from('sale_payments')
      .select('id, sale_id, amount_paid'),
    supabase
      .from('sales')
      .select('total_amount')
      .gte('sale_date', monthStart)
      .lt('sale_date', nextMonthStart),
    supabase
      .from('egg_sales')
      .select('total_amount, payment_method')
      .gte('sale_date', monthStart)
      .lt('sale_date', nextMonthStart),
    supabase
      .from('egg_sales')
      .select('id, total_amount')
      .is('payment_method', null),
    getManualPoultryDebts(),
    getReceivablesSummary().catch(() => null),
    getActiveFinancialAccounts().catch(() => []),
  ]);

  if (error) {
    dom.pageContent.innerHTML = `
      <div class="card">
        <h3>Erro ao carregar dashboard</h3>
        <p class="muted">${error.message}</p>
      </div>
    `;
    return;
  }

  try {
    const { skippedSales } = await reconcileEggSaleTransactions(activeAccounts);
    if (skippedSales.length) {
      console.warn('Vendas de ovos sem conta financeira activa:', skippedSales);
    }
  } catch (reconciliationError) {
    console.error('Erro ao regularizar movimentos financeiros das vendas de ovos:', reconciliationError);
  }

  const [rawFinancialBalances, { data: allTransactions, error: transactionsError }] = await Promise.all([
    getFinancialAccountBalances().catch(() => []),
    supabase
      .from('financial_transactions')
      .select('id, account_id, direction, amount, reference_type, reference_id, transaction_date'),
  ]);

  const validatedFinances = transactionsError
    ? { accounts: rawFinancialBalances, transactions: [], ignoredTransactions: [] }
    : validateFinancialAccountBalances(rawFinancialBalances, allTransactions, {
      chickenSales: chickenAllSales,
      eggSales: eggAllSales,
      salePayments: chickenSalePaymentsError ? null : chickenSalePayments,
    });
  const financialBalances = validatedFinances.accounts;
  const monthTransactions = validatedFinances.transactions.filter((transaction) =>
    transaction.transaction_date >= monthStart && transaction.transaction_date < nextMonthStart);

  const accountOptions = (activeAccounts || []).map((account) => `<option value="${account.id}">${account.name}</option>`).join('');

  const balanceByType = normalizeAccountBalancesByType(financialBalances);
  const totalAvailableBalance = (financialBalances || []).reduce(
    (sum, account) => sum + Number(account?.current_balance || 0),
    0
  );

  const chickenMonthRevenue = sumAmounts(chickenMonthSales);
  const eggMonthRevenue = sumAmounts(eggMonthSales);
  const chickenAccumulatedRevenue = sumAmounts(chickenAllSales);
  const totalMonthRevenue = chickenMonthRevenue + eggMonthRevenue;
  const pendingEggAmount = sumAmounts(pendingEggSales);
  const pendingChickenAmount = Number(receivables?.total_due || 0);
  const activeManualDebts = (manualDebts || []).filter((debt) => !['paid', 'cancelled'].includes(debt.status));
  const manualReceivables = activeManualDebts
    .filter((debt) => debt.obligation_type === 'receivable')
    .reduce((total, debt) => total + Math.max(Number(debt.total_amount || 0) - Number(debt.paid_amount || 0), 0), 0);
  const manualPayables = activeManualDebts
    .filter((debt) => debt.obligation_type === 'payable')
    .reduce((total, debt) => total + Math.max(Number(debt.total_amount || 0) - Number(debt.paid_amount || 0), 0), 0);
  const totalReceivables = pendingChickenAmount + pendingEggAmount + manualReceivables;
  const totalPendingSales = Number(data.total_pending_sales || 0) + (pendingEggSales || []).length;
  const monthPurchases = Number(data.month_purchases || 0);
  const realMonthCashBalance = transactionsError
    ? Number(data.real_month_cash_balance || 0) + sumAmounts((eggMonthSales || []).filter((sale) => sale.payment_method))
    : (monthTransactions || []).reduce((balance, transaction) => {
      const amount = Number(transaction?.amount || 0);
      return balance + (transaction?.direction === 'out' ? -amount : amount);
    }, 0);
  const monthBalance = totalMonthRevenue - monthPurchases;

  dom.pageContent.innerHTML = `
    <div class="grid gap-14">
      <div class="quick-grid">
        <div class="quick-card" data-quick="compras">
          <strong>Registar compra</strong>
          <span>Lançar despesas, fornecedor e valores.</span>
        </div>
        <div class="quick-card" data-quick="entradas">
          <strong>Registar entrada de pintos</strong>
          <span>Controlar a entrada de aves por lote.</span>
        </div>
        <div class="quick-card" data-quick="vendas">
          <strong>Registar venda</strong>
          <span>Guardar cliente, quantidade, IVA e pagamento.</span>
        </div>
        <div class="quick-card" data-quick="mortalidade">
          <strong>Registar morte</strong>
          <span>Atualizar o sistema sempre que houver perda.</span>
        </div>
        <div class="quick-card" data-quick="ovos">
          <strong>Ovos e poedeiras</strong>
          <span>Registar produção, poedeiras e vendas de ovos.</span>
        </div>
      </div>

      <div data-section="0" class="card">
        <div class="section-title">
          <div>
            <h3>Caixa e contas</h3>
            <div class="muted">Saldos por conta financeira</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary" id="btn-manual-deposit">Depositar valor</button>
            <button class="btn btn-primary" id="btn-transfer">Transferir entre contas</button>
          </div>
        </div>

        <div class="dashboard-grid">
          <div class="card stat"><h4>Caixa físico</h4><strong>${formatMoney(balanceByType.cash ?? 0)}</strong></div>
          <div class="card stat"><h4>M-Pesa JENI</h4><strong>${formatMoney(balanceByType.mpesa ?? 0)}</strong></div>
          <div class="card stat"><h4>e-Mola JENI</h4><strong>${formatMoney(balanceByType.emola ?? 0)}</strong></div>
          <div class="card stat"><h4>Conta bancária</h4><strong>${formatMoney(balanceByType.bank ?? 0)}</strong></div>
          <div class="card stat"><h4>Cartão / POS</h4><strong>${formatMoney(balanceByType.card ?? 0)}</strong></div>
          <div class="card stat"><h4>Total disponível</h4><strong>${formatMoney(totalAvailableBalance)}</strong></div>
        </div>
      </div>

      <div data-section="1" class="card">
        <div class="section-title"><div><h3>Resumo do mês</h3><div class="muted">Indicadores executivos mensais</div></div></div>
        <div class="dashboard-grid">
          <div class="card stat"><h4>Vendas totais do mês</h4><strong>${formatMoney(totalMonthRevenue)}</strong></div>
          <div class="card stat"><h4>Vendas de frangos</h4><strong>${formatMoney(chickenMonthRevenue)}</strong></div>
          <div class="card stat"><h4>Vendas de ovos</h4><strong>${formatMoney(eggMonthRevenue)}</strong></div>
          <div class="card stat"><h4>Compras do mês</h4><strong>${formatMoney(monthPurchases)}</strong></div>
          <div class="card stat"><h4>Caixa real do mês</h4><strong>${formatMoney(realMonthCashBalance)}</strong></div>
          <div class="card stat"><h4>Saldo do mês</h4><strong>${formatMoney(monthBalance)}</strong></div>
        </div>
      </div>

      <div data-section="2" class="card">
        <div class="section-title"><div><h3>Contas a Receber</h3><div class="muted">Resumo de recebimentos pendentes</div></div></div>
        <div class="dashboard-grid">
          <div class="card stat"><h4>Total por receber</h4><strong>${formatMoney(totalReceivables)}</strong></div>
          <div class="card stat"><h4>Frangos por receber</h4><strong>${formatMoney(pendingChickenAmount)}</strong></div>
          <div class="card stat"><h4>Ovos por receber</h4><strong>${formatMoney(pendingEggAmount)}</strong></div>
          <div class="card stat"><h4>Outras dívidas por receber</h4><strong>${formatMoney(manualReceivables)}</strong></div>
          <div class="card stat"><h4>Dívidas a pagar</h4><strong>${formatMoney(manualPayables)}</strong></div>
          <div class="card stat"><h4>Vendas pendentes</h4><strong>${formatNumber(totalPendingSales)}</strong></div>
        </div>
      </div>

      <div data-section="3" class="card">
        <div class="section-title"><div><h3>Operacional</h3><div class="muted">Estado produtivo actual</div></div></div>
        <div class="dashboard-grid">
          <div class="card stat"><h4>Frangos vivos</h4><strong>${formatNumber(data.total_birds_alive)}</strong></div>
          <div class="card stat"><h4>Mortes de frangos</h4><strong>${formatNumber(data.total_birds_dead)}</strong></div>
          <div class="card stat"><h4>Poedeiras vivas</h4><strong>${formatNumber(eggSummary?.layers_alive || 0)}</strong></div>
          <div class="card stat"><h4>Ovos produzidos</h4><strong>${formatNumber(eggSummary?.eggs_produced || 0)}</strong></div>
          <div class="card stat"><h4>Ovos vendidos</h4><strong>${formatNumber(eggSummary?.eggs_sold || 0)}</strong></div>
          <div class="card stat"><h4>Stock de ovos</h4><strong>${formatNumber(eggSummary?.eggs_in_stock || 0)}</strong></div>
          <div class="card stat"><h4>Receita acumulada de frangos</h4><strong>${formatMoney(chickenAccumulatedRevenue)}</strong></div>
          <div class="card stat"><h4>Receita acumulada de ovos</h4><strong>${formatMoney(eggSummary?.egg_revenue || 0)}</strong></div>
        </div>
      </div>

      <div data-section="3" class="card">
        <h3>Stock por lote</h3>
        <div class="table-wrap"><table><thead><tr><th>Lote</th><th>Início</th><th>Entradas</th><th>Mortes</th><th>Vendas</th><th>Disponível</th></tr></thead>
        <tbody>${(stockData || []).map((row) => `<tr><td>${row.name}</td><td>${row.start_date || ''}</td><td>${formatNumber(row.birds_in)}</td><td>${formatNumber(row.birds_dead)}</td><td>${formatNumber(row.birds_sold)}</td><td><strong>${formatNumber(row.birds_available)}</strong></td></tr>`).join('') || '<tr><td colspan="6">Sem dados.</td></tr>'}</tbody></table></div>
      </div>
    </div>
  `;

  sections(dom.pageContent.firstElementChild,['Caixa e contas','Resumo mensal','Dívidas','Produção e stock']);
  document.querySelectorAll('[data-quick]').forEach((card) => {
    card.addEventListener('click', () => navTo(card.dataset.quick));
  });

  document.querySelector('#btn-manual-deposit')?.addEventListener('click', () => {
    openFinancialModal({
      title: 'Depositar valor',
      submitLabel: 'Guardar depósito',
      fields: `
        <div class="field"><label>Conta destino</label><select name="account_id" required><option value="">Selecionar conta</option>${accountOptions}</select></div>
        <div class="field"><label>Valor</label><input type="number" name="amount" min="0.01" step="0.01" required /></div>
        <div class="field"><label>Data</label><input type="date" name="transaction_date" required /></div>
        <div class="field full"><label>Descrição / notas</label><textarea name="description"></textarea></div>
      `,
      onSubmit: async (fd) => {
        await createManualDeposit({
          account_id: fd.get('account_id'),
          amount: Number(fd.get('amount')),
          transaction_date: fd.get('transaction_date'),
          description: fd.get('description'),
          created_by: getCurrentUserId(),
        });
        await renderDashboard();
      },
    });
  });

  document.querySelector('#btn-transfer')?.addEventListener('click', () => {
    openFinancialModal({
      title: 'Transferir entre contas',
      submitLabel: 'Guardar transferência',
      fields: `
        <div class="field"><label>Conta origem</label><select name="from_account_id" required><option value="">Selecionar conta</option>${accountOptions}</select></div>
        <div class="field"><label>Conta destino</label><select name="to_account_id" required><option value="">Selecionar conta</option>${accountOptions}</select></div>
        <div class="field"><label>Valor</label><input type="number" name="amount" min="0.01" step="0.01" required /></div>
        <div class="field"><label>Data</label><input type="date" name="transaction_date" required /></div>
        <div class="field full"><label>Descrição / notas</label><textarea name="description"></textarea></div>
      `,
      onSubmit: async (fd) => {
        await createAccountTransfer({
          from_account_id: fd.get('from_account_id'),
          to_account_id: fd.get('to_account_id'),
          amount: Number(fd.get('amount')),
          transaction_date: fd.get('transaction_date'),
          description: fd.get('description'),
          created_by: getCurrentUserId(),
        });
        await renderDashboard();
      },
    });
  });
}
