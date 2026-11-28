// =====================================================================
//  💰 Rendimento passivo (perfil) e 📋 o que tens construído (casa)
//  Contas por dia, com os bónus de agora (alegria, ciência, clã, fação).
//  É o máximo: os POIs e as construções à volta da casa param quando estão cheios até os recolheres.
//  Usa as funções do jogo (P, meus, bonus, nvDe, fatorAlegria…), que já existem quando isto corre.
// =====================================================================
const somarEm = (t, g, s = 1) => { for (const [k, v] of Object.entries(g || {})) t[k] = (t[k] || 0) + v * s; return t; };
// Quanto um POI teu dá por dia (como em recolherPoi)
function porDiaPoi(p) {
  const c = categoriaPorId(p.cat), e = est(p.id), b = bonus();
  if (c.soClas && !podePescar()) return {};
  if (c.depositaAs !== undefined) return comTesouro({ ...c.produz });   // banco: entrega sozinho uma vez por dia
  if (P.consumo.semOuro) return {};                                      // sem ouro para o consumo: parados
  const ciclos = (c.horasPorDia || 24) / c.cicloHoras, extra = (b.producaoPoi || 0) + (b.producaoTerritorio && noTerritorio(p) ? b.producaoTerritorio : 0);
  const nvMon = (e.nv || 1) - 1, fA = fatorAlegria(), g = {};
  for (const [k, v] of Object.entries(c.produz))
    g[k] = v * ciclos * (k !== 'ouro' && k !== 'ciencia' ? 1 + extra : 1) * (k === 'ouro' ? 1 + (b.ouroExtra || 0) : 1)
      * (1 + ARVORES_FACAO.elfos.guardioes.producaoPorNivel * nvMon) * fA;
  return g;
}
// Construções à volta da casa (fábricas, quinta, moinho): por dia
function porDiaFora(k) {
  const nv = nvDe(k), n = 24 / nv.cicloHoras, f = fatorAlegria() * (1 + (bonus().producaoFora || 0));
  return { ganha: mult(nv.produz, n * f), gasta: nv.consome ? mult(nv.consome, n) : null };
}
function rendimentoDia() {
  const fontes = [], despesas = [], grupos = {};
  for (const p of meus()) { const x = grupos[p.cat] ||= { n: 0, g: {} }; x.n++; somarEm(x.g, porDiaPoi(p)); }
  for (const [cat, x] of Object.entries(grupos)) {
    const c = categoriaPorId(cat), horas = c.maxCiclos * c.cicloHoras;   // quanto tempo de produção cada um guarda
    fontes.push({ icone: c.icone, nome: `${c.nome} × ${x.n}`, g: x.g,
      nota: c.depositaAs !== undefined ? `entrega sozinho às ${c.depositaAs}h` : horas < 24 ? `só guarda ${horas} h: para teres isto tudo, recolhe ${Math.ceil(24 / horas)} vezes por dia` : '' });
  }
  for (const k of FORA) if (P.niv[k]) { const r = porDiaFora(k); fontes.push({ icone: CONSTRUCOES[k].icone, nome: `${CONSTRUCOES[k].nome} nível ${P.niv[k]}`, g: r.ganha, gasta: r.gasta }); }
  if (P.niv.biblioteca) fontes.push({ icone: '📚', nome: 'Biblioteca', g: { ciencia: nvDe('biblioteca').cienciaPorHora * 24 } });
  if (bandeiraEmCasa()) fontes.push({ icone: '🚩', nome: 'Bandeira em casa', g: { ouro: CONSTRUCOES.bandeira.emCasa.ouroDia } });
  const gT = ganhosTerritorioDia(); if (Object.keys(gT).length) fontes.push({ icone: '🗼', nome: 'Bónus do território', g: gT });
  if (typeof areasNevoa === 'function' && P.nevoa) { const v = areasNevoa().visivel; if (v > 0) fontes.push({ icone: '🌫️', nome: `Zona sem névoa · ${fmtKm2(v)}`, g: { ciencia: v / NEVOA.km2Por * NEVOA.cienciaPor } }); }
  if (nivel() >= NIVEL_CONSUMO) despesas.push({ icone: '🍽️', nome: 'Consumo diário', g: consumoDia() });
  if (P.niv.sede) despesas.push({ icone: '🏰', nome: 'Manutenção da sede', g: { ...CONSTRUCOES.sede.manutencaoDia } });
  const total = {}, gastos = {};
  for (const f of fontes) { somarEm(total, f.g); if (f.gasta) somarEm(gastos, f.gasta); }
  for (const d of despesas) somarEm(gastos, d.g);
  return { fontes, despesas, total, gastos, saldo: somarEm({ ...total }, gastos, -1) };
}
const fmtSaldo = o => Object.entries(o).filter(([, v]) => Math.abs(v) >= .05)
  .map(([k, v]) => `<span style="white-space:nowrap${v < 0 ? ';color:#ef8a7f' : ''}">${ic(k)} ${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}</span>`).join(' ') || '0';

// ---- Perfil: todo o rendimento passivo ----
function htmlRendimento() {
  const R = rendimentoDia();
  let h = `<div class="seccao">💰 Rendimento passivo · por dia</div>`;
  if (!R.fontes.length) h += `<div class="nota">Ainda não tens rendimento passivo: anexa POIs e constrói à volta da casa.</div>`;
  for (const f of R.fontes) h += `<div class="linhaItem"><span>${f.icone}</span><span class="t">${f.nome}${f.gasta ? `<small>gasta ${fmtRec(f.gasta)}</small>` : ''}${f.nota ? `<small>${f.nota}</small>` : ''}</span><span class="xp">+${fmtRec(f.g)}</span></div>`;
  for (const d of R.despesas) h += `<div class="linhaItem"><span>${d.icone}</span><span class="t">${d.nome}</span><span class="xp" style="color:#ef8a7f">−${fmtRec(d.g)}</span></div>`;
  if (R.fontes.length || R.despesas.length) h += `<div class="bloco"><div class="r">Saldo por dia</div><div class="v">${fmtSaldo(R.saldo)}</div>
    <div class="nota">Ganhas ${fmtRec(R.total) || 'nada'}${Object.keys(R.gastos).length ? ` e gastas ${fmtRec(R.gastos)}` : ''}. É o máximo: os POIs e as construções à volta da casa param quando estão cheios até os recolheres.${P.niv.casa ? ` Em casa ganhas ainda ${fmtRec(comTesouro(nvDe('casa').emCasaPorHora))} por hora.` : ''}${P.niv.bandeira ? ` 🏆 +${24 * CONSTRUCOES.bandeira.pontosHora} pontos por dia.` : ''}${P.consumo.semOuro ? ' ⚠️ Agora os POIs estão parados: falta pagar o consumo.' : ''}</div></div>`;
  return h;
}

// ---- Casa: 📋 o que tens construído e o que cada construção dá ----
function textoConstrucao(k) {
  const C = CONSTRUCOES[k], nv = nvDe(k);
  if (FORA.includes(k)) {
    const r = porDiaFora(k), pronto = ciclosProntos(k);
    return `${fmtRec(r.ganha)} por dia${r.gasta ? ` (gasta ${fmtRec(r.gasta)})` : ''} · acumula até ${maxHorasFora(k)} h e recolhes em casa · pronto agora: ${pronto ? fmtRec(mult(nv.produz, pronto)) : 'nada'}`;
  }
  switch (k) {
    case 'cama': return `4 h seguidas em casa = +${nv.energiaDescanso} ⚡`;
    case 'sofa': return `Em casa: +${nv.energiaHoraEmCasa} ⚡ por hora e +${nv.alegriaEmCasa} alegria`;
    case 'escritorio': return `${nv.recolhasRemotasDia} recolhas por dia dos POIs anexados, a partir de casa`;
    case 'biblioteca': return `${nv.cienciaPorHora} 🔬 por hora = ${nv.cienciaPorHora * 24} por dia, entregues sozinhas às ${nv.entregaAs}h`;
    case 'frigorifico': return `Guarda ${capFrigorifico()} 🍞 de comida (pode ser roubado)`;
    case 'bandeira': {
      const B = CONSTRUCOES.bandeira;
      return (bandeiraComigo() ? `Contigo: gastas metade da energia e nos POIs recolhes +1 por cada ${B.comigo.extraPorCada}` : `Em casa: +${B.emCasa.alegria} alegria e ${B.emCasa.ouroDia} 🪙 por dia`) + ` · 🏆 ${B.pontosHora} ponto por hora`;
    }
    case 'sede': {
      const info = bonusClaInfo();
      return `${info ? (claAtivo() ? '✅ ' : '⚠️ sem bónus até pagares · ') + info.texto : 'Escolhe o tipo de clã na folha da casa'} · manutenção ${fmtRec(C.manutencaoDia)} por dia`;
    }
    default: return C.descricao || '';
  }
}
function renderConstruido() {
  cab('📋', 'O que tens construído', 'E o que cada construção te dá agora');
  const linhas = [], add = (icone, nome, txt) => linhas.push(`<div class="linhaItem"><span>${icone}</span><span class="t">${nome}<small>${txt}</small></span></div>`);
  if (P.niv.casa) {
    const nv = nvDe('casa');
    add('🏠', `Casa nível ${P.niv.casa}`, `Em casa: ${fmtRec(comTesouro(nv.emCasaPorHora))} por hora e +${nv.alegriaEmCasa} alegria · território de ${Math.round(raioCasaTerr())} m · ${nv.espacosDentro} espaços dentro e ${espacosFora()} fora`);
  }
  for (const k of Object.keys(CONSTRUCOES)) if (k !== 'casa' && P.niv[k]) add(CONSTRUCOES[k].icone, `${CONSTRUCOES[k].nome}${CONSTRUCOES[k].niveis && CONSTRUCOES[k].niveis.length > 1 ? ' nível ' + P.niv[k] : ''}`, textoConstrucao(k));
  const torres = (P.torres || []).filter(t => t.pronta).length;
  if (torres) add(TERRITORIO.torre.icone, `Torres × ${torres}`, `Cada uma alarga o território num círculo de ${Math.round(TERRITORIO.torre.raio * fatorRaioTerr())} m: os POIs lá dentro passam a ser teus`);
  if (P.baus) add('🧰', `Baús × ${P.baus}`, `Guardam ${P.baus * CONSTRUCOES.bau.niveis[0].capacidade} 🧱 de materiais (podem ser roubados)`);
  if (P.caes) add(CONSTRUCOES.cao.icone, `Cão de guarda × ${P.caes}`, `${Math.round(bonus().defesaCao * 100)}% de chance de pôr um ladrão a correr`);
  const fora = FORA.filter(k => P.niv[k]);
  let h = linhas.join('') || '<div class="nota">Ainda não tens nada construído.</div>';
  if (fora.length) { const t = {}; fora.forEach(k => somarEm(t, porDiaFora(k).ganha)); h += `<div class="bloco"><div class="r">À volta da casa, por dia</div><div class="v">${fmtRec(t)}</div><div class="nota">Com a alegria de agora (+${Math.round((fatorAlegria() - 1) * 100)}%). O rendimento todo está no perfil 👤.</div></div>`; }
  $('fCorpo').innerHTML = h + `<div class="acoes">${btn('Voltar à casa', () => abrir('casa'), true, 'ok')}</div>`;
}
