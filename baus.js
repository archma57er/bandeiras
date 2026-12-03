// =====================================================================
//  🧰 Baús do trilho (missões de descoberta)
//  · Todas as semanas (lançados à sexta-feira), em cada concelho, aparecem 10 baús em sítios ao calhas das zonas
//    verdes (matas, parques, pinhais) e dos monumentos grandes: 6 comuns, 3 raros e 1 lendário.
//    São iguais para todos os jogadores (dependem só da semana e do concelho). Cada um só se abre uma vez por semana.
//  · 🗺️ O baú diário de sexta-feira traz um mapa do tesouro: a zona aproximada de um baú ao calhas,
//    num concelho ao calhas do país do jogador.
//  · Estão escondidos: descobres um quando passas a menos de 40 m. A menos de 250 m o jogo avisa que há um perto.
//  · Para o abrir aceitas uma missão: andar (km, ou passos na app), reconhecer, anexar ou construir, num prazo.
//    Quanto mais raro, mais difícil. Se o prazo acabar, o baú perde-se. No máximo 3 missões de baú ao mesmo tempo.
//  · Prémio: uma skin (avatar ou parte da bandeira) dessa raridade que ainda não tenhas, e XP.
//    Se já tiveres todas, dá 💎.
//  Usa as variáveis e funções do jogo (P, agora, posAtual, mapa, NATUREZA, POIS, aviso…).
// =====================================================================
const BAUS_TRILHO = {
  porConcelho: { comum: 6, raro: 3, lendario: 1 },
  raioDescobrir: 40, raioPressentir: 250, maxMissoes: 3, passosPorKm: 1300,
  raridades: {
    comum:    { nome: 'Comum',    icone: '🧰', cor: '#9c6b3c', xp: 10, gemas: 5,
      missoes: [{ tipo: 'andar', alvo: 1000, horas: 24 }, { tipo: 'reconhecer', alvo: 2, horas: 24 }, { tipo: 'anexar', alvo: 1, horas: 48 }] },
    raro:     { nome: 'Raro',     icone: '💠', cor: '#2f80c0', xp: 25, gemas: 15,
      missoes: [{ tipo: 'andar', alvo: 3000, horas: 24 }, { tipo: 'reconhecer', alvo: 5, horas: 48 }, { tipo: 'anexar', alvo: 2, horas: 72 }, { tipo: 'construir', alvo: 1, horas: 72 }] },
    lendario: { nome: 'Lendário', icone: '👑', cor: '#c9a227', xp: 60, gemas: 40,
      missoes: [{ tipo: 'andar', alvo: 8000, horas: 48 }, { tipo: 'reconhecer', alvo: 12, horas: 72 }, { tipo: 'anexar', alvo: 4, horas: 168 }, { tipo: 'construir', alvo: 2, horas: 168 }] },
  },
};

// ---- Números ao calhas, mas iguais para todos (semente = dia + concelho) ----
function aleatorioDe(texto) {
  let h = 2166136261; for (const ch of texto) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
}

// ---- Onde podem aparecer: zonas verdes e monumentos grandes de cada concelho ----
let zonasBau = null;
function zonasDoConcelho(c) {
  if (!zonasBau) {
    zonasBau = {};
    for (const n of (typeof NATUREZA !== 'undefined' ? NATUREZA : [])) (zonasBau[n.c] ||= []).push({ anel: n.a, b: n.b, peso: Math.sqrt(n.ha || 1) });
    for (const p of POIS) if (p.cat === 'monumento-grande' && p.geo && p.concelho)
      for (const a of p.geo.areas || []) if (a.length > 2) {
        const la = a.map(x => x[0]), ln = a.map(x => x[1]);
        (zonasBau[p.concelho] ||= []).push({ anel: a, b: [Math.min(...la), Math.min(...ln), Math.max(...la), Math.max(...ln)], peso: 8 });
      }
  }
  return zonasBau[c] || [];
}
function pontoNaZona(z, rnd) {
  const anel = [...z.anel, z.anel[0]];
  for (let t = 0; t < 40; t++) {
    const lat = z.b[0] + (z.b[2] - z.b[0]) * rnd(), lng = z.b[1] + (z.b[3] - z.b[1]) * rnd();
    if (dentroDeTrocos(lat, lng, [anel])) return [lat, lng];
  }
  return z.anel[Math.floor(rnd() * z.anel.length)];
}
// Os 10 baús de um concelho num dia
const cacheBaus = {};
// A semana dos baús começa à sexta-feira (0h): devolve o dia dessa sexta (ex.: "2026-11-27")
function semanaDe(t) { const d = new Date(t); d.setDate(d.getDate() - (d.getDay() - 5 + 7) % 7); d.setHours(0, 0, 0, 0); return diaDe(d.getTime()); }
const eSexta = () => new Date(agora()).getDay() === 5;
// Os baús de um concelho numa semana (`dia` = a sexta-feira em que a semana começa)
function bausDoDia(concelho, dia) {
  const chave = concelho + '|' + dia;
  if (cacheBaus[chave]) return cacheBaus[chave];
  const zonas = zonasDoConcelho(concelho), rnd = aleatorioDe('bau:' + chave), lista = [];
  if (zonas.length) {
    const total = zonas.reduce((t, z) => t + z.peso, 0);
    const raridades = Object.entries(BAUS_TRILHO.porConcelho).flatMap(([r, n]) => Array(n).fill(r));
    raridades.forEach((r, i) => {
      // há zonas verdes que passam a fronteira: o baú tem de ficar MESMO dentro do concelho
      let lat, lng;
      for (let t = 0; t < 12; t++) {
        let x = rnd() * total, z = zonas[0];
        for (const zz of zonas) { x -= zz.peso; if (x <= 0) { z = zz; break; } }
        [lat, lng] = pontoNaZona(z, rnd);
        if (concelhoDe(lat, lng, CONCELHOS) === concelho) break;
      }
      const op = BAUS_TRILHO.raridades[r].missoes;
      lista.push({ id: `${dia}:${concelho}:${i}`, raridade: r, lat, lng, missao: op[Math.floor(rnd() * op.length)] });
    });
  }
  return (cacheBaus[chave] = lista);
}

// ---- Em que concelho estás (só se volta a calcular quando andas mais de 300 m) ----
let concelhoAqui = null, concelhoPos = null;
function concelhoAtual() {
  if (!posAtual) return null;
  if (!concelhoPos || posAtual.distanceTo(concelhoPos) > 300) { concelhoPos = posAtual; concelhoAqui = concelhoDe(posAtual.lat, posAtual.lng, CONCELHOS); }
  return concelhoAqui;
}

// ---- Estado do jogador ----
// P.trilho = { semana, achados: { id: true }, usados: { id: true }, missoes: [ { id, raridade, missao, base, inicio, fim } ], premios: [...] }
function trilho() {
  const sem = semanaDe(agora());
  P.trilho = P.trilho || { semana: sem, achados: {}, usados: {}, missoes: [], premios: [] };
  // semana nova (sexta-feira): baús novos · os achados e não aceites desaparecem
  if (P.trilho.semana !== sem) { P.trilho.semana = sem; P.trilho.achados = {}; P.trilho.usados = {}; delete P.trilho.dia; }
  P.trilho.usados = P.trilho.usados || {};
  if (P.mapaTesouro && P.mapaTesouro.semana !== sem) delete P.mapaTesouro;   // o mapa do tesouro só vale nessa semana
  return P.trilho;
}
const bausHoje = () => { const c = concelhoAtual(); return c ? bausDoDia(c, trilho().semana) : []; };
const metrosAPe = () => P.distancia - (P.distanciaCarro || 0);
const usaPassos = () => typeof passosAtivos !== 'undefined' && passosAtivos && !!P.passos;
// Contadores que as missões usam (o valor no início guarda-se; o progresso é a diferença)
function contador(tipo, emPassos) {
  if (tipo === 'andar') return emPassos ? P.passos.total : metrosAPe();
  if (tipo === 'reconhecer') { let n = 0; for (const e of Object.values(P.pois)) if (e.recon) n++; return n; }
  if (tipo === 'anexar') return P.contAnexar || 0;
  if (tipo === 'construir') return P.contObras || 0;
  return 0;
}
const alvoMissao = m => m.missao.tipo === 'andar' && m.passos ? Math.round(m.missao.alvo / 1000 * BAUS_TRILHO.passosPorKm) : m.missao.alvo;
const progressoMissao = m => Math.min(alvoMissao(m), Math.max(0, contador(m.missao.tipo, m.passos) - m.base));
function textoMissao(missao, passos) {
  const a = missao.alvo, prazo = missao.horas >= 48 ? `${missao.horas / 24} dias` : `${missao.horas} h`;
  return ({
    andar: passos ? `Dar ${Math.round(a / 1000 * BAUS_TRILHO.passosPorKm).toLocaleString('pt-PT')} passos` : `Andar ${fmtDist(a)} a pé`,
    reconhecer: `Fazer ${a} reconhecimento${a > 1 ? 's' : ''}`,
    anexar: `Anexar ${a} POI${a > 1 ? 's' : ''}`,
    construir: `Acabar ${a} construç${a > 1 ? 'ões' : 'ão'} (casa, edifícios, torres…)`,
  })[missao.tipo] + ` em ${prazo}`;
}
const fmtProgMissao = (m, v) => m.missao.tipo === 'andar' && !m.passos ? fmtDist(v) : Math.floor(v).toLocaleString('pt-PT');

// ---- Prémios: skins dessa raridade ----
// Comum: o que custa até 150 💎 · Raro: 200 a 300 💎 e as exclusivas raras · Lendário: 400 💎 ou mais e as exclusivas lendárias
// (os preços foram ×10: comparam-se com o preço antigo)
function skinsDaRaridade(r) {
  const base = g => g / MULT_PRECO_GEMAS, preco = d => base(d && d.gemas || 0), cabe = p => r === 'comum' ? p > 0 && p <= 15 : r === 'raro' ? p >= 20 && p <= 30 : p >= 40;
  const lista = [];
  for (const [id, A] of Object.entries(AVATARES_DEF)) if (A.gemas && cabe(base(A.gemas))) lista.push({ cat: 'avatar', id, nome: `avatar ${A.nome}` });
  for (const [cat, partes] of Object.entries(PARTES_BANDEIRA)) for (const [id, it] of Object.entries(partes)) {
    if (!it.desb) continue;
    if ((it.desb.bau === r) || (it.desb.gemas && cabe(preco(it.desb)))) lista.push({ cat, id, nome: `${NOMES_PARTE[cat].toLowerCase()} «${it.nome}»` });
  }
  return lista.filter(s => !(P.compras || []).includes(s.cat + ':' + s.id));
}
function abrirBauTrilho(m) {
  const R = BAUS_TRILHO.raridades[m.raridade], T = trilho();
  T.missoes = T.missoes.filter(x => x !== m);
  const op = skinsDaRaridade(m.raridade), rnd = aleatorioDe(m.id + ':premio');
  let premio;
  if (op.length) { const s = op[Math.floor(rnd() * op.length)]; (P.compras = P.compras || []).push(s.cat + ':' + s.id); premio = `🎨 ${s.nome}`; }
  else { P.gemas = (P.gemas || 0) + R.gemas; premio = `💎 ${R.gemas} gemas (já tinhas todas as skins desta raridade)`; }
  darXp(R.xp);
  T.premios.unshift({ raridade: m.raridade, premio, t: agora() }); T.premios = T.premios.slice(0, 10);
  P.bausAbertos = (P.bausAbertos || 0) + 1;
  aviso(`${R.icone} Baú ${R.nome.toLowerCase()} aberto! ${premio} · +${R.xp} XP`);
  if (typeof redesenharBandeira === 'function') redesenharBandeira();
}

// ---- Todos os segundos (tick): descobrir baús, ver missões, devolver a dica para a barra de cima ----
let ultimaVerMissoes = 0;
function verBausTrilho() {
  if (!P || !posAtual) return '';
  const T = trilho(), lista = bausHoje();
  let dica = '', perto = Infinity;
  if (passeAtivo('mensal') && (!P.mapaEspecial || P.mapaEspecial.semana !== T.semana)) gerarMapaEspecial();   // ✨ semana nova
  for (const b of lista) {
    if (T.achados[b.id] || T.usados[b.id] || T.missoes.some(m => m.id === b.id)) continue;
    const d = posAtual.distanceTo([b.lat, b.lng]);
    if (d <= BAUS_TRILHO.raioDescobrir) {
      T.achados[b.id] = true; const R = BAUS_TRILHO.raridades[b.raridade];
      aviso(P.mapaTesouro && P.mapaTesouro.id === b.id ? `🗺️ Encontraste o baú do mapa do tesouro! Toca nele para veres a missão`
        : `${R.icone} Descobriste um baú ${R.nome.toLowerCase()}! Toca nele no mapa para veres a missão`);
      desenharBausTrilho();
    } else perto = Math.min(perto, d);
  }
  if (perto <= BAUS_TRILHO.raioPressentir) dica = `✨ Há um baú escondido a menos de ${BAUS_TRILHO.raioPressentir} m · procura-o`;
  // 🗺️ dentro da zona do mapa do tesouro: pistas de frio/quente até ao baú verdadeiro
  const bm = bauDoMapa();
  if (bm && posAtual.distanceTo([P.mapaTesouro.lat, P.mapaTesouro.lng]) <= P.mapaTesouro.raio + 100) dica = pistaTesouro(posAtual.distanceTo([bm.lat, bm.lng]));
  // missões: concluídas abrem o baú; fora de prazo perdem-se
  if (Date.now() - ultimaVerMissoes > 3000) {
    ultimaVerMissoes = Date.now();
    for (const m of [...T.missoes]) {
      if (progressoMissao(m) >= alvoMissao(m)) abrirBauTrilho(m);
      else if (agora() > m.fim) { T.missoes = T.missoes.filter(x => x !== m); aviso(`⌛ O baú ${BAUS_TRILHO.raridades[m.raridade].nome.toLowerCase()} perdeu-se: o prazo da missão acabou`, true); }
    }
  }
  return dica;
}
function aceitarMissaoBau(b) {
  const T = trilho();
  if (T.missoes.length >= BAUS_TRILHO.maxMissoes) return aviso(`🧰 Já tens ${BAUS_TRILHO.maxMissoes} missões de baú · acaba uma primeiro`, true);
  const passos = b.missao.tipo === 'andar' && usaPassos();
  T.missoes.push({ id: b.id, raridade: b.raridade, missao: b.missao, passos, base: contador(b.missao.tipo, passos), inicio: agora(), fim: agora() + b.missao.horas * HORA });
  delete T.achados[b.id]; T.usados[b.id] = true;   // este baú já não volta a aparecer esta semana
  aviso(`🧰 Missão aceite: ${textoMissao(b.missao, passos)}`);
  desenharBausTrilho(); fechar(); tick();
}

// ---- Desenho: o baú (SVG) e os baús achados no mapa ----
function svgBau(r) {
  const R = BAUS_TRILHO.raridades[r], c = R.cor, esc = tom(c, -.4), cla = tom(c, .35), metal = r === 'comum' ? '#c9a227' : r === 'raro' ? '#e6eef2' : '#fff1b8';
  return `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
    ${r === 'lendario' ? '<circle cx="16" cy="17" r="15" fill="#ffe066" opacity=".35"/>' : r === 'raro' ? '<circle cx="16" cy="17" r="14" fill="#74c0fc" opacity=".3"/>' : ''}
    <ellipse cx="16" cy="28.5" rx="12" ry="2" fill="#000" opacity=".3"/>
    <rect x="4" y="14" width="24" height="13" rx="2" fill="${c}"/><rect x="4" y="14" width="24" height="4" fill="${esc}" opacity=".5"/>
    <path d="M4 14 C4 7 28 7 28 14 Z" fill="${cla}"/><path d="M7 12 C9 9 14 8.5 17 8.5" stroke="#fff" stroke-opacity=".45" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <rect x="9" y="8.3" width="2.4" height="18.7" fill="${metal}"/><rect x="20.6" y="8.3" width="2.4" height="18.7" fill="${metal}"/>
    <rect x="13.5" y="15" width="5" height="6" rx="1" fill="${metal}" stroke="${esc}" stroke-width=".6"/><circle cx="16" cy="17.6" r=".9" fill="${esc}"/>
    ${r === 'lendario' ? '<path d="M16 2 L17 5 L20 5 L17.6 6.8 L18.5 9.6 L16 8 L13.5 9.6 L14.4 6.8 L12 5 L15 5 Z" fill="#fff3bf"/>' : ''}
  </svg>`;
}
let camadaBausTrilho = null;
function desenharBausTrilho() {
  if (!mapa) return;
  if (camadaBausTrilho) mapa.removeLayer(camadaBausTrilho);
  const T = trilho();
  const camadas = bausHoje().filter(b => T.achados[b.id]).map(b => L.marker([b.lat, b.lng], { zIndexOffset: 500,
    icon: L.divIcon({ className: 'pinBau', iconSize: [38, 38], iconAnchor: [19, 32], html: `<div class="bau ${b.raridade}">${svgBau(b.raridade)}</div>` }) })
    .on('click', ev => { L.DomEvent.stopPropagation(ev); abrir('bau', b); }));
  // 🗺️ mapa do tesouro: a zona aproximada (círculo tracejado) com um pergaminho no meio
  const M = P.mapaTesouro;
  if (M && !T.usados[M.id] && !T.achados[M.id]) camadas.push(
    L.circle([M.lat, M.lng], { radius: M.raio, color: '#c9a227', weight: 3, dashArray: '8 8', fillColor: '#f2c94c', fillOpacity: .12, interactive: false }),
    L.marker([M.lat, M.lng], { zIndexOffset: 400, icon: L.divIcon({ className: 'pinBau', iconSize: [40, 40], iconAnchor: [20, 20],
      html: `<div class="bau mapaT">🗺️</div><div class="etiqueta" style="top:40px">Zona do tesouro · ${BAUS_TRILHO.raridades[M.raridade].nome.toLowerCase()}</div>` }) })
      .on('click', ev => { L.DomEvent.stopPropagation(ev); abrir('baus'); }));
  // ✨ mapa especial: os 2 baús no sítio exato (meio transparentes até os descobrires a menos de 40 m)
  for (const b of bausEspeciais()) camadas.push(L.marker([b.lat, b.lng], { zIndexOffset: 450, opacity: .8,
    icon: L.divIcon({ className: 'pinBau', iconSize: [38, 38], iconAnchor: [19, 32], html: `<div class="bau especial ${b.raridade}">${svgBau(b.raridade)}</div><div class="etiqueta" style="top:38px">✨ Mapa especial</div>` }) })
    .on('click', ev => { L.DomEvent.stopPropagation(ev); aviso(`✨ Baú ${BAUS_TRILHO.raridades[b.raridade].nome.toLowerCase()}: vai até ele para o descobrires`); }));
  camadaBausTrilho = L.layerGroup(camadas).addTo(mapa);
}
// ---- 🗺️ Mapa do tesouro (baú diário de sexta-feira) ----
// Um baú ao calhas desta semana, num concelho ao calhas do país do jogador (o da casa, ou onde está).
// Mostra só a zona aproximada: um círculo de 600 m com o baú algures lá dentro.
const PAIS_CONCELHO = { Kildare: 'Irlanda' };   // os outros concelhos são de Portugal
const paisDe = c => PAIS_CONCELHO[c] || 'Portugal';
function darMapaTesouro() {
  const T = trilho(), base = P.casa ? concelhoDe(P.casa.lat, P.casa.lng, CONCELHOS) : concelhoAtual(), pais = paisDe(base || '');
  const rnd = aleatorioDe('mapa:' + T.semana + ':' + (P.nome || '') + ':' + Date.now());
  const concelhos = Object.keys(CONCELHOS).filter(c => paisDe(c) === pais).sort(() => rnd() - .5);
  for (const c of concelhos) {
    const lista = bausDoDia(c, T.semana).filter(b => !T.usados[b.id] && !T.achados[b.id]);
    if (!lista.length) continue;
    const b = lista[Math.floor(rnd() * lista.length)], raio = 600, ang = rnd() * 2 * Math.PI, dist = rnd() * raio * .7;
    // o centro do círculo não é o baú: fica desviado até 70% do raio (o baú está sempre lá dentro)
    P.mapaTesouro = { id: b.id, raridade: b.raridade, concelho: c, semana: T.semana, raio,
      lat: b.lat + dist * Math.sin(ang) / 111320, lng: b.lng + dist * Math.cos(ang) / (111320 * Math.cos(b.lat * Math.PI / 180)) };
    setTimeout(() => aviso(`🗺️ Mapa do tesouro! Um baú ${BAUS_TRILHO.raridades[b.raridade].nome.toLowerCase()} escondido em ${c} · vê no menu 🧰`), 4200);
    desenharBausTrilho();
    return;
  }
}
// ---- ✨ Mapa especial (passe mensal 👑): o sítio EXATO de 2 baús desta semana no concelho da casa ----
function gerarMapaEspecial(forcar) {
  if (!passeAtivo('mensal')) return;
  const T = trilho();
  if (!forcar && P.mapaEspecial && P.mapaEspecial.semana === T.semana) return;
  const c = P.casa ? concelhoDe(P.casa.lat, P.casa.lng, CONCELHOS) : concelhoAtual();
  if (!c) return;
  const ja = P.mapaEspecial && P.mapaEspecial.semana === T.semana ? P.mapaEspecial.ids : [];
  const rnd = aleatorioDe('especial:' + T.semana + ':' + Date.now());
  const lista = bausDoDia(c, T.semana).filter(b => !T.usados[b.id] && !T.achados[b.id] && !ja.includes(b.id)).sort(() => rnd() - .5);
  P.mapaEspecial = { semana: T.semana, concelho: c, ids: lista.slice(0, 2).map(b => b.id) };
  if (P.mapaEspecial.ids.length) setTimeout(() => aviso(`✨ Mapa especial: ${P.mapaEspecial.ids.length} baús marcados em ${c} · vê no menu 🧰`), 4200);
  desenharBausTrilho();
}
const bausEspeciais = () => {
  const E = P.mapaEspecial, T = trilho();
  if (!E || E.semana !== T.semana) return [];
  return bausDoDia(E.concelho, E.semana).filter(b => E.ids.includes(b.id) && !T.usados[b.id] && !T.achados[b.id]);
};
// O baú verdadeiro do mapa do tesouro (enquanto não foi achado nem usado)
function bauDoMapa() {
  const M = P.mapaTesouro, T = trilho();
  if (!M || T.usados[M.id] || T.achados[M.id]) return null;
  return bausDoDia(M.concelho, M.semana).find(b => b.id === M.id) || null;
}
// Pistas: quanto mais perto, mais quente
const pistaTesouro = d => d <= 80 ? `🔥🔥 Muito quente! O baú do tesouro está mesmo aqui perto (a ${BAUS_TRILHO.raioDescobrir} m descobres-o)`
  : d <= 200 ? '🔥 Quente · o baú do tesouro está perto'
  : d <= 400 ? '🌤️ Morno · estás na zona do tesouro, procura à volta'
  : '❄️ Frio · o baú do tesouro está longe daqui, noutro canto da zona';
function verMapaTesouro() {
  const M = P.mapaTesouro; if (!M) return;
  fechar(); mapa.setView([M.lat, M.lng], 15);
}
// Folha de um baú achado
function renderBau() {
  const b = alvo, R = BAUS_TRILHO.raridades[b.raridade], T = trilho(), passos = b.missao.tipo === 'andar' && usaPassos();
  cab(R.icone, `Baú ${R.nome.toLowerCase()}`, 'Achado no trilho · desaparece na sexta-feira (baús novos) se não aceitares a missão');
  const n = skinsDaRaridade(b.raridade).length;
  $('fCorpo').innerHTML = `<div class="previewBau">${svgBau(b.raridade)}</div>
    <div class="bloco"><div class="r">🎯 Missão para o abrir</div><div class="v">${textoMissao(b.missao, passos)}</div>
      <div class="nota">Conta a partir de quando aceitas. Se o prazo acabar, o baú perde-se.</div></div>
    <div class="bloco"><div class="r">🎁 Prémio</div><div class="v">Uma skin ${R.nome.toLowerCase()} · +${R.xp} XP</div>
      <div class="nota">${n ? `Há ${n} skin(s) ${R.nome.toLowerCase()}(s) que ainda não tens: avatares e partes da bandeira.` : `Já tens todas: dá ${R.gemas} 💎.`}</div></div>
    <div class="acoes">${btn('Mais tarde', fechar)}${btn(`Aceitar missão (${T.missoes.length}/${BAUS_TRILHO.maxMissoes})`, () => aceitarMissaoBau(b), T.missoes.length < BAUS_TRILHO.maxMissoes, 'ok')}</div>`;
}
// ---- 🧰 O menu dos baús (botão próprio no mapa): o baú diário e os baús do trilho ----
// Botão: baú fechado; quando há um baú para abrir (o diário ou um achado no trilho) abre-se e sai uma mochila.
function svgBotaoBau(animado) {
  return `<svg class="${animado ? 'bauAnim' : ''}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" width="34" height="34">
    ${animado ? '<circle class="brilho" cx="20" cy="17" r="15" fill="#ffe066"/>' : ''}
    <ellipse cx="20" cy="35.5" rx="14" ry="2" fill="#000" opacity=".3"/>
    <g class="mochila">
      <path d="M15.5 9 C15.5 5.5 24.5 5.5 24.5 9" stroke="#5a3a1e" stroke-width="1.6" fill="none"/>
      <rect x="12.5" y="8" width="15" height="15" rx="4" fill="#3f8f4a"/><rect x="12.5" y="8" width="15" height="4" rx="2" fill="#2f6f38"/>
      <path d="M12.5 12 H27.5 V14.5 C24 16.5 16 16.5 12.5 14.5 Z" fill="#4fa95a"/>
      <rect x="16" y="17" width="8" height="5" rx="1.5" fill="#2f6f38"/><circle cx="20" cy="14.8" r="1" fill="#f2c94c"/>
    </g>
    <rect x="6" y="19" width="28" height="15" rx="2" fill="#9c6b3c"/><rect x="6" y="19" width="28" height="4" fill="#6e4523" opacity=".55"/>
    <rect x="11" y="19" width="3" height="15" fill="#c9a227"/><rect x="26" y="19" width="3" height="15" fill="#c9a227"/>
    <rect x="17" y="21" width="6" height="6" rx="1" fill="#f2c94c" stroke="#6e4523" stroke-width=".6"/>
    <g class="tampa"><path d="M6 19 C6 11 34 11 34 19 Z" fill="#b5834e"/><path d="M9 16 C11 13.5 16 12.5 20 12.5" stroke="#fff" stroke-opacity=".4" stroke-width="1.3" fill="none" stroke-linecap="round"/>
      <rect x="11" y="13.2" width="3" height="5.8" fill="#c9a227"/><rect x="26" y="13.2" width="3" height="5.8" fill="#c9a227"/></g>
    ${animado ? '<path class="faisca" d="M33 6 l1 2.5 2.5 1 -2.5 1 -1 2.5 -1 -2.5 -2.5 -1 2.5 -1 Z" fill="#fff3bf"/><path class="faisca f2" d="M7 7 l.8 2 2 .8 -2 .8 -.8 2 -.8 -2 -2 -.8 2 -.8 Z" fill="#fff3bf"/>' : ''}
  </svg>`;
}
const bausParaAbrir = () => (bauAbertoHoje() ? 0 : 1) + extrasPorAbrir() + Object.keys(trilho().achados).length;
function atualizarBotaoBaus() {
  const b = $('btnBaus'); if (!b || !P) return;
  const n = bausParaAbrir(), estado = n ? 'anim' : 'parado';
  if (b.dataset.estado !== estado) { b.dataset.estado = estado; b.innerHTML = svgBotaoBau(!!n) + '<span class="badge escondido" id="badgeBaus"></span>'; }
  $('badgeBaus').textContent = n; $('badgeBaus').classList.toggle('escondido', !n);
}
function renderBaus() {
  const feito = bauAbertoHoje(), meiaNoite = new Date(agora()); meiaNoite.setHours(24, 0, 0, 0);
  cab('🧰', 'Baús', 'O baú diário e os baús que achas nos trilhos');
  let h = `<div class="seccao">🎁 Baú diário</div>
    <div class="linhaItem${feito ? ' feita' : ''}"><span class="miniBau">${svgBotaoBau(!feito)}</span><span class="t">${feito ? 'Já abriste o baú de hoje' : 'Tens um baú à tua espera'}
      <small>${feito ? `${P.bauPremio ? 'Deu ' + fmtRec(P.bauPremio) + ' · ' : ''}novo baú em ${fmtTempo(meiaNoite - agora())}` : `Dá ${BAU_DIARIO.quantos} destes ao calhas, ${BAU_DIARIO.quantidade} de cada: ${BAU_DIARIO.recursos.map(k => ic(k) + ' ' + RECURSOS[k].nome).join(' · ')} · e +${GEMAS_BAU} 💎${eSexta() ? ' · 🗺️ e hoje, sexta-feira, um mapa do tesouro!' : ''}`}</small></span>${feito ? '' : btn('Abrir', abrirBauDiario, true, 'ok')}</div>`;
  // 🎟️ baús extra dos passes
  if (extrasPorDia()) h += `<div class="linhaItem${extrasPorAbrir() ? '' : ' feita'}"><span class="miniBau">${svgBotaoBau(!!extrasPorAbrir())}</span><span class="t">Baús extra do passe · ${extrasPorAbrir()}/${extrasPorDia()} por abrir hoje
      <small>${['semanal', 'mensal'].filter(passeAtivo).map(k => `${LOJA.passes[k].icone} ${LOJA.passes[k].nome} até ${dataCurta(P.passes[k])}`).join(' · ')}</small></span>${extrasPorAbrir() ? btn('Abrir', abrirBauExtra, true, 'ok') : ''}</div>`;
  else h += `<div class="nota">🎟️ Com um passe da loja 🛒 tens baús extra todos os dias.</div>`;
  h = `<div class="acoes" style="margin:0 0 6px">${btn('🛒 Loja de gemas e passes', abrirLoja)}</div>` + h;
  // ✨ mapa especial do passe mensal
  const especiais = bausEspeciais();
  if (especiais.length) h += `<div class="seccao">✨ Mapa especial · ${esc(P.mapaEspecial.concelho)}</div>` + especiais.map(b => {
    const R = BAUS_TRILHO.raridades[b.raridade];
    return `<div class="linhaItem"><span class="miniBau">${svgBau(b.raridade)}</span><span class="t">Baú ${R.nome.toLowerCase()} · sítio exato
      <small>${posAtual ? `a ${fmtDist(posAtual.distanceTo([b.lat, b.lng]))} de ti · ` : ''}vale até à próxima sexta-feira</small></span>${btn('Ver no mapa', () => { fechar(); mapa.setView([b.lat, b.lng], 17); }, true, 'ok')}</div>`;
  }).join('');
  const M = P.mapaTesouro, T = trilho();
  if (M && !T.usados[M.id]) h += `<div class="seccao">🗺️ Mapa do tesouro</div>
    <div class="linhaItem"><span class="miniBau">${svgBau(M.raridade)}</span><span class="t">Baú ${BAUS_TRILHO.raridades[M.raridade].nome.toLowerCase()} em ${esc(M.concelho)}
      <small>O baú está escondido algures dentro do círculo tracejado (${M.raio} m), não no 🗺️ do meio · vale até à próxima sexta-feira<br>${!posAtual ? '' : posAtual.distanceTo([M.lat, M.lng]) <= M.raio + 100 && bauDoMapa()
        ? `Estás na zona! ${pistaTesouro(posAtual.distanceTo([bauDoMapa().lat, bauDoMapa().lng]))} (a pista aparece na barra de cima enquanto andas).`
        : `A zona fica a ${fmtDist(Math.max(0, posAtual.distanceTo([M.lat, M.lng]) - M.raio))} de ti.`}</small></span>${btn('Ver no mapa', verMapaTesouro, true, 'ok')}</div>`;
  else if (!M) h += `<div class="nota">🗺️ O baú diário de sexta-feira traz um mapa do tesouro com a zona de um baú, num concelho ao calhas.</div>`;
  $('fCorpo').innerHTML = h + htmlBausTrilho();
}
function htmlBausTrilho() {
  const T = trilho(), c = concelhoAtual(), lista = c ? bausDoDia(c, T.semana) : [];
  const porAceitar = lista.filter(b => T.achados[b.id]), abertos = lista.filter(b => T.usados[b.id]).length;
  let h = `<div class="seccao">🧭 Baús do trilho${c ? ' · ' + esc(c) : ''} · ${abertos}/${lista.length} esta semana</div>`;
  if (!T.missoes.length && !porAceitar.length) h += `<div class="nota">Há ${lista.length - abertos} baús escondidos nas zonas verdes e nos monumentos grandes deste concelho (10 por semana: 6 comuns, 3 raros e 1 lendário, novos todas as sextas-feiras). A menos de ${BAUS_TRILHO.raioPressentir} m o jogo avisa; a menos de ${BAUS_TRILHO.raioDescobrir} m descobres o baú.</div>`;
  for (const b of porAceitar) {
    const R = BAUS_TRILHO.raridades[b.raridade];
    h += `<div class="linhaItem"><span class="miniBau">${svgBau(b.raridade)}</span><span class="t">Baú ${R.nome.toLowerCase()} achado
      <small>${textoMissao(b.missao, b.missao.tipo === 'andar' && usaPassos())} · desaparece na sexta-feira</small></span>${btn('Ver', () => abrir('bau', b), true, 'ok')}</div>`;
  }
  for (const m of T.missoes) {
    const R = BAUS_TRILHO.raridades[m.raridade], v = progressoMissao(m), a = alvoMissao(m);
    h += `<div class="linhaItem"><span class="miniBau">${svgBau(m.raridade)}</span><span class="t">${textoMissao(m.missao, m.passos)}
      <small>${fmtProgMissao(m, v)} / ${fmtProgMissao(m, a)} · faltam ${fmtTempo(Math.max(0, m.fim - agora()))}</small>
      <div class="barra ouro" style="margin-top:4px"><div style="width:${v / a * 100}%"></div></div></span><span class="xp">${R.nome}</span></div>`;
  }
  if (T.premios.length) h += `<div class="seccao">🎁 Últimos prémios</div>` + T.premios.slice(0, 5).map(p =>
    `<div class="nota">${BAUS_TRILHO.raridades[p.raridade].icone} ${BAUS_TRILHO.raridades[p.raridade].nome} · ${p.premio}</div>`).join('');
  return h;
}
