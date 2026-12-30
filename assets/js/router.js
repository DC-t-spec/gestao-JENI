import { state } from './core/state.js';
import { canAccessAdmin } from './core/utils.js';
import { renderDashboard } from './pages/dashboard.js?v=5';
import { renderPurchases } from './pages/compras.js?v=5';
import { renderBirdEntries } from './pages/entradas.js';
import { renderSales } from './pages/vendas.js?v=5';
import { renderMortality } from './pages/mortalidade.js';
import { renderReports } from './pages/relatorios.js';
import { renderSettings } from './pages/configuracao.js';
import { renderEggs } from './pages/ovos.js?v=5';
import { renderDebts } from './pages/dividas.js?v=5';
import { renderGeneralManagement } from './pages/gestao-geral.js?v=5';

import { renderRetail } from './pages/comercio.js?v=5';

const routes = {
  papelaria: () => renderRetail('papelaria'), gelinhos: () => renderRetail('gelinhos'),
  dashboard: renderDashboard, compras: renderPurchases, entradas: renderBirdEntries,
  vendas: renderSales, mortalidade: renderMortality, ovos: renderEggs, dividas: renderDebts,
  relatorios: renderReports, configuracao: renderSettings, 'gestao-geral': renderGeneralManagement,
};

export function navTo(route) {
  state.route = route;
  window.location.hash = `#/${route}`;
  renderRoute(route);
}

export async function renderRoute(route) {
  if (['configuracao', 'gestao-geral', 'dividas'].includes(route) && !canAccessAdmin()) route = 'dashboard';
  await (routes[route] || routes.dashboard)();
  document.querySelectorAll('.nav-link').forEach(link => link.classList.toggle('active', link.dataset.route === route));
}

export async function startRouter() {
  const handleRoute = () => renderRoute((window.location.hash || '#/dashboard').replace('#/', '') || 'dashboard');
  window.addEventListener('hashchange', handleRoute);
  await handleRoute();
}
