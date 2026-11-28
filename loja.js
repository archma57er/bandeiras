// =====================================================================
//  🛒 Loja: pacotes de gemas (dinheiro real, quando a app estiver na Google Play)
//  e passes, que se compram com gemas:
//  · 🎟️ Passe semanal: +1 baú diário extra por dia, durante 7 dias
//  · 👑 Passe mensal: +1 baú diário extra por dia durante 30 dias e, todas as semanas, um mapa especial
//    com o sítio EXATO de 2 baús do trilho no concelho da casa (ao calhas)
//  Os dois passes somam-se (com os dois: 2 baús extra por dia).
//  Usa as funções do jogo (P, agora, perguntar, aviso…), que já existem quando isto corre.
// =====================================================================
const LOJA = {
  pacotes: [
    { gemas: 100, preco: '0,99 €' },
    { gemas: 550, preco: '4,99 €', extra: '+10%' },
    { gemas: 1200, preco: '9,99 €', extra: '+20%' },
    { gemas: 2600, preco: '19,99 €', extra: '+30%' },
    { gemas: 7000, preco: '49,99 €', extra: '+40%' },
  ],
  passes: {
    semanal: { nome: 'Passe semanal', icone: '🎟️', dias: 7, gemas: 200, texto: '+1 baú diário extra por dia, durante 7 dias' },
    mensal:  { nome: 'Passe mensal', icone: '👑', dias: 30, gemas: 600,
      texto: '+1 baú diário extra por dia durante 30 dias e, todas as semanas, um mapa especial com o sítio exato de 2 baús do trilho no concelho da tua casa' },
  },
};
const passeAtivo = k => !!(P.passes && P.passes[k] > agora());
const dataCurta = t => new Date(t).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });
// ---- Baús extra (dos passes) ----
const extrasPorDia = () => (passeAtivo('semanal') ? 1 : 0) + (passeAtivo('mensal') ? 1 : 0);
function extrasHoje() { const h = diaDe(agora()); if (!P.extras || P.extras.dia !== h) P.extras = { dia: h, n: 0 }; return P.extras; }
const extrasPorAbrir = () => Math.max(0, extrasPorDia() - extrasHoje().n);
function abrirBauExtra() {
  if (!extrasPorAbrir()) return;
  const g = sortearBauDiario(); extrasHoje().n++; ganhar(g, 'baú extra'); P.gemas = (P.gemas || 0) + GEMAS_BAU;
  aviso(`🎟️ Baú extra: ${fmtRec(g)} · +${GEMAS_BAU} 💎`); tick();
}
// ---- Compras ----
function comprarPasse(k) {
  const L = LOJA.passes[k];
  if ((P.gemas || 0) < L.gemas) return aviso(`💎 Faltam ${L.gemas - (P.gemas || 0)} gemas para o ${L.nome.toLowerCase()}`, true);
  perguntar(L.icone, `Comprar o ${L.nome.toLowerCase()}?`, `Custa <b>${L.gemas} 💎</b> (tens ${P.gemas}). ${L.texto}.${passeAtivo(k) ? ` Já o tens até ${dataCurta(P.passes[k])}: somas mais ${L.dias} dias.` : ''}`,
    `Comprar · ${L.gemas} 💎`, () => {
      if ((P.gemas || 0) < L.gemas) return;
      P.gemas -= L.gemas; P.passes = P.passes || {};
      P.passes[k] = Math.max(agora(), P.passes[k] || 0) + L.dias * DIA;
      if (k === 'mensal') gerarMapaEspecial(true);
      aviso(`${L.icone} ${L.nome} ativo até ${dataCurta(P.passes[k])}`); abrirLoja(); tick();
    }, abrirLoja);
}
const modoLojaTeste = () => typeof PEDIU_TESTE !== 'undefined' && PEDIU_TESTE && !ONLINE;
function comprarGemas(pk) {
  // Ainda não há pagamentos a sério: no modo de teste a compra é simulada (para experimentar a loja)
  if (modoLojaTeste()) { P.gemas = (P.gemas || 0) + pk.gemas; aviso(`🧪 Compra simulada (modo de teste): +${pk.gemas} 💎`); abrirLoja(); tick(); return; }
  aviso('🛒 As compras de gemas com dinheiro chegam quando a app estiver na Google Play', true);
}
// ---- A folha da loja ----
function abrirLoja() {
  cab('🛒', 'Loja', `💎 ${P.gemas || 0} gemas`);
  let h = `<div class="seccao">🎟️ Passes</div>`;
  for (const [k, L] of Object.entries(LOJA.passes)) {
    const ativo = passeAtivo(k);
    h += `<div class="linhaItem${ativo ? ' passeAtivo' : ''}"><span style="font-size:24px">${L.icone}</span><span class="t">${L.nome}
      <small>${L.texto}${ativo ? `<br>✅ Ativo até ${dataCurta(P.passes[k])}` : ''}</small></span>${btn(`${ativo ? 'Prolongar' : 'Comprar'} · ${L.gemas} 💎`, () => comprarPasse(k), true, 'ok')}</div>`;
  }
  h += `<div class="seccao">💎 Gemas</div><div class="grelha" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr))">`;
  h += LOJA.pacotes.map(pk => btn(`<div style="font-size:26px">💎</div><div style="font-weight:800;font-size:17px">${pk.gemas.toLocaleString('pt-PT')}</div>${pk.extra ? `<div class="nota" style="margin:0;color:var(--acento)">${pk.extra} grátis</div>` : '<div class="nota" style="margin:0">&nbsp;</div>'}<div style="margin-top:6px;font-weight:700">${pk.preco}</div>`,
    () => comprarGemas(pk), true, 'pacoteGemas')).join('');
  h += `</div><div class="nota">${modoLojaTeste() ? '🧪 Modo de teste: as compras de gemas são simuladas (não se paga nada).' : 'As compras com dinheiro chegam quando a app estiver na Google Play. Até lá, ganhas gemas com as conquistas 🏅 e os baús 🎁.'}</div>
    <div class="acoes">${btn('OK', fechar, true, 'ok')}</div>`;
  $('fCorpo').innerHTML = h; aberto = 'loja'; $('folha').classList.remove('escondido');
}
