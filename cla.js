// =====================================================================
//  🏰 Clãs online (fase 1): fundar, entrar, sair, cargos e a partilha de localização com o conselho
//  · Cargos: 👑 fundador · 🎖️ conselheiros (o fundador nomeia) · 🔨 construtor (o conselho nomeia; se não houver, é o fundador)
//  · Ao entrar, o jogador declara que sabe que o fundador, os conselheiros e o construtor veem onde é a casa
//    dele e onde ele está. Pode sempre jogar sem clã. Para quem não é do clã, a casa nunca aparece.
//  · O servidor decide tudo (servidor/cla-fase1.sql): limites de membros, regras das fações, quem pode o quê.
//  Só funciona no jogo online. Usa as variáveis do jogo e de rede.js (P, R, ONLINE, euId, aviso…).
// =====================================================================
// Níveis da sede: os pontos do clã desbloqueiam cada nível (subir paga-se com o cofre do clã · fase 2)
const NIVEIS_SEDE = [
  { nivel: 1, pontos: 0,    membros: 3,  conselheiros: 1, custo: { ouro: 100, ferro: 10, madeira: 10, pedra: 10 } },
  { nivel: 2, pontos: 100,  membros: 5,  conselheiros: 2, custo: { ouro: 400, ferro: 40, madeira: 40, pedra: 40 } },
  { nivel: 3, pontos: 500,  membros: 8,  conselheiros: 2, custo: { ouro: 1200, ferro: 100, madeira: 100, pedra: 100 } },
  { nivel: 4, pontos: 1500, membros: 12, conselheiros: 3, custo: { ouro: 3000, ferro: 250, madeira: 250, pedra: 250 } },
  { nivel: 5, pontos: 4000, membros: 16, conselheiros: 3, custo: { ouro: 7000, ferro: 600, madeira: 600, pedra: 600 } },
];
const nivelSede = n => NIVEIS_SEDE[Math.max(1, Math.min(5, n || 1)) - 1];
const CARGOS = { fundador: '👑 Fundador', conselheiro: '🎖️ Conselheiro', membro: 'Membro' };
const RC = { cla: null, eu: null, membros: [], locs: [], lista: null, carregado: false, mostrarMapa: true, aCriar: false };
const nomeDe = id => (R.jogadores[id] && R.jogadores[id].nome) || 'jogador';
const souConselho = () => !!(RC.eu && ['fundador', 'conselheiro'].includes(RC.eu.cargo));
const construtorId = () => RC.cla ? (RC.cla.construtor || RC.cla.fundador) : null;
const veLocalizacoes = () => souConselho() || (RC.cla && RC.cla.construtor === euId());

// ---- Ler o meu clã (de minuto a minuto, com o resto do mundo) ----
async function redeCarregarCla() {
  if (!ONLINE || !euId() || !R.sb) return;
  try {
    const { data: eu, error } = await R.sb.from('cla_membros').select('cla_id,cargo,faltas').eq('jogador', euId()).maybeSingle();
    if (error) throw error;
    if (!eu) { RC.cla = null; RC.eu = null; RC.membros = []; RC.locs = []; RC.constr = []; sincronizarClaLocal(null); await redeCriarCla(); }
    else {
      const [k, ms, locs, cs, doa] = await Promise.all([
        R.sb.from('clas').select('*').eq('id', eu.cla_id).maybeSingle(),
        R.sb.from('cla_membros').select('*').eq('cla_id', eu.cla_id),
        R.sb.from('cla_localizacoes').select('*').eq('cla_id', eu.cla_id),
        R.sb.from('cla_construcoes').select('*').eq('cla_id', eu.cla_id),   // 🏗️ fase 2
        R.sb.from('cla_movimentos').select('recursos').eq('cla_id', eu.cla_id).eq('jogador', euId()).eq('tipo', 'doacao').gte('quando', inicioSemanaUTC())]);
      RC.cla = k.data; RC.eu = eu; RC.membros = ms.data || []; RC.locs = locs.data || []; RC.constr = cs.data || [];
      RC.doadoSemana = {}; for (const m of doa.data || []) for (const [r, v] of Object.entries(m.recursos || {})) RC.doadoSemana[r] = (RC.doadoSemana[r] || 0) + v;
      sincronizarClaLocal(RC.cla, eu);
    }
    RC.carregado = true; desenharMapaCla(); atualizarBotaoCla();
    if (RC.cla) redeClaSemana();   // 📅 fase 3: semanas, quota e entregas
    if (aberto === 'cla') renderCla();
  } catch (e) { console.warn('cla', e); }
}
// O clã do servidor passa para o jogo (bónus, nome no HUD, pontos)
function sincronizarClaLocal(k, eu) {
  if (!k) {
    if (P.cla && P.cla.id) {   // estava num clã online e já não está
      aviso('🏰 Já não estás no clã', true);
      P.cla = P.niv.sede ? { desde: agora() } : null;   // o fundador que saiu pode fundar outro com a sede que tem
    }
    return;
  }
  const antes = P.cla || {};
  P.cla = { ...antes, id: k.id, nome: k.nome, tipo: k.tipo, facao: k.facao || antes.facao, pontos: k.pontos, cargo: eu.cargo, nivelSede: k.nivel_sede };
  if (P.pontosClaBase == null) P.pontosClaBase = P.pontos || 0;
}
// O fundador (com a sede pronta, o tipo e o nome escolhidos) cria o clã no servidor
async function redeCriarCla() {
  const C = P.cla;
  if (!ONLINE || !C || !C.tipo || !C.nome || C.id || RC.aCriar || !P.niv.sede) return;
  RC.aCriar = true;
  try {
    const { data, error } = await R.sb.rpc('criar_cla', { p_nome: C.nome, p_tipo: C.tipo, p_facao: P.facao });
    if (error) return aviso(/unique|duplicate/i.test(error.message) ? `🏰 Já existe um clã «${C.nome}» · muda o nome na folha da casa 🏠` : '🏰 ' + error.message, true);
    C.id = data; P.pontosClaBase = P.pontos || 0;
    aviso(`🏰 Clã «${C.nome}» criado · outros jogadores já podem entrar`); await redeCarregarCla();
  } finally { RC.aCriar = false; }
}
// A cada gravação: partilho a casa e onde estou com o conselho, e envio os pontos da bandeira para o clã
async function redeClaGravar() {
  if (!RC.cla) return;
  try {
    const torres = (P.torres || []).filter(t => t.pronta).map(t => ({ lat: t.lat, lng: t.lng, raio: Math.round(TERRITORIO.torre.raio * fatorRaioTerr()) }));
    await R.sb.rpc('partilhar_localizacao', { p_casa_lat: P.casa ? P.casa.lat : null, p_casa_lng: P.casa ? P.casa.lng : null, p_casa_raio: P.casa ? Math.round(raioCasaTerr() || RAIO_CASA) : null,
      p_torres: torres, p_pos_lat: posAtual ? posAtual.lat : null, p_pos_lng: posAtual ? posAtual.lng : null });
    const novos = Math.floor((P.pontos || 0) - (P.pontosClaBase || 0));
    if (novos >= 1) { const n = Math.min(200, novos); const { error } = await R.sb.rpc('somar_pontos_cla', { p_pontos: n }); if (!error) P.pontosClaBase += n; }
    if (RC.eu && RC.eu.cargo === 'fundador' && RC.cla && 'concelho' in RC.cla && !RC.cla.concelho && P.casa) {   // 📍 o concelho da sede (onde é a casa do fundador)
      const conc = concelhoDe(P.casa.lat, P.casa.lng, CONCELHOS);
      if (conc) { const { error } = await R.sb.rpc('definir_concelho_cla', { p: conc }); if (!error) RC.cla.concelho = conc; }
    }
    const me = RC.membros.find(m => m.jogador === euId());   // 🐕 os meus cães contam para a alcateia
    if (me && 'caes' in me && (me.caes || 0) !== (P.caes || 0)) { const { error } = await R.sb.rpc('atualizar_caes', { n: P.caes || 0 }); if (!error) me.caes = P.caes || 0; }
  } catch (e) { console.warn('cla gravar', e); }
}

// ---- Ações ----
async function acaoCla(fn, args, ok) {
  const { error } = await R.sb.rpc(fn, args);
  if (error) return aviso('🏰 ' + error.message, true);
  if (ok) aviso(ok);
  await redeCarregarCla();
}
function sairCla() {
  const fundador = RC.eu && RC.eu.cargo === 'fundador';
  perguntar('🚪', 'Sair do clã?', `Deixas de ter os bónus do clã e o conselho deixa de ver onde estás.${fundador ? '<br>És o fundador: o clã passa para o conselheiro (ou o membro) mais antigo. Se fores o último, o clã acaba.' : ''}`,
    'Sair do clã', async () => { await acaoCla('sair_cla', {}, '🏰 Saíste do clã'); P.pontosClaBase = null; abrir('cla'); }, 'cla');
}
function expulsarDoCla(id) {
  perguntar('🚪', `Expulsar ${esc(nomeDe(id))}?`, 'Sai do clã já e deixa de ter os bónus.', 'Expulsar', () => acaoCla('expulsar', { p_jogador: id }, `🚪 ${nomeDe(id)} foi expulso`).then(() => abrir('cla')), 'cla');
}
// Entrar: primeiro a declaração (obrigatória) sobre a partilha da localização
async function carregarListaClas() {
  try {
    const [k, ms] = await Promise.all([R.sb.from('clas').select('id,nome,tipo,facao,pontos,nivel_sede,fundador').order('pontos', { ascending: false }).limit(100), lerTudo('cla_membros', 'cla_id,facao')]);
    const n = {}; for (const m of ms) (n[m.cla_id] ||= []).push(m.facao);
    RC.lista = (k.data || []).map(c => ({ ...c, facoes: n[c.id] || [] }));
  } catch (e) { RC.lista = []; console.warn('lista clãs', e); }
  if (aberto === 'cla') renderCla();
}
function abrirEntrarCla(k) {
  cab('🏰', `Entrar no clã «${k.nome}»`, 'Lê com atenção antes de entrar');
  $('fCorpo').innerHTML = `<div class="bloco"><div class="r">📍 Partilha da tua localização (obrigatória)</div>
      <div class="nota" style="font-size:14px;line-height:1.5">Num clã, o <b>fundador</b>, os <b>conselheiros</b> e o <b>construtor</b> ficam a saber <b>onde é a tua casa</b> (e as tuas torres) e <b>onde estás</b> enquanto jogas. É assim que o clã organiza as construções e a defesa.<br><br>
      Os outros jogadores, de fora do clã, nunca veem a tua casa.<br><br>
      <b>Não és obrigado a entrar num clã:</b> podes continuar a jogar sem clã. Se saíres, deixas de partilhar.</div></div>
    <label style="display:flex;gap:10px;align-items:flex-start;margin:12px 0;font-size:14px"><input type="checkbox" id="aceitoCla" style="width:22px;height:22px;flex-shrink:0">
      <span>Declaro que sei que o fundador, os conselheiros e o construtor do clã vão ver onde é a minha casa e onde estou.</span></label>
    <div class="acoes">${btn('Voltar', () => abrir('cla'))}${btn('Entrar no clã', async () => {
      if (!$('aceitoCla').checked) return aviso('Tens de marcar a declaração para entrar', true);
      const { error } = await R.sb.rpc('entrar_cla', { p_cla: k.id, p_facao: P.facao, p_aceito: true });
      if (error) return aviso('🏰 ' + error.message, true);
      P.pontosClaBase = P.pontos || 0; aviso(`🏰 Entraste no clã «${k.nome}»!`); await redeCarregarCla(); await redeClaGravar(); abrir('cla');
    }, true, 'ok')}</div>`;
  aberto = 'claEntrar'; $('folha').classList.remove('escondido');
}
// O que o jogo sabe das regras (o servidor confirma): posso entrar neste clã?
function bloqueioEntrar(k) {
  if (!P.facao) return 'escolhe primeiro a fação (nível 10)';
  if (k.facoes.length >= nivelSede(k.nivel_sede).membros) return 'cheio';
  if (k.tipo === 'facao' && k.facao !== P.facao) return `só ${FACOES[k.facao].nome}`;
  if (k.tipo === 'multi' && k.facoes.length < 3 && k.facoes.includes(P.facao)) return 'precisa de outra fação';
  if (k.tipo === 'multi' && k.facoes.length >= 3) {
    const d = f => { const n = f.length; return Object.keys(FACOES).reduce((t, x) => { const p = f.filter(y => y === x).length / n; return t + Math.max(0, p - .5) + Math.max(0, .1 - p); }, 0); };
    const antes = d(k.facoes), depois = d([...k.facoes, P.facao]);
    if (depois > 0 && depois >= antes) return 'a tua fação desequilibrava';
  }
  return '';
}

// ---- A folha do clã ----
function renderCla() {
  if (!ONLINE) {
    cab('🏰', 'Clãs', 'Só no jogo online');
    $('fCorpo').innerHTML = `<div class="nota" style="font-size:14px">Os clãs com outros jogadores só existem no jogo online. Aqui, no jogo sozinho, o teu clã (se tiveres sede) é só teu: vê-o na folha da casa 🏠.</div><div class="acoes">${btn('OK', fechar, true, 'ok')}</div>`;
    return;
  }
  if (!RC.carregado) { cab('🏰', 'Clã', 'A carregar…'); $('fCorpo').innerHTML = '<div class="nota">A carregar…</div>'; redeCarregarCla(); return; }
  if (RC.cla) return renderMeuCla();
  // Sem clã: explicar, e a lista dos clãs para entrar
  cab('🏰', 'Clãs', 'Entrar num clã é opcional');
  let h = `<div class="nota" style="font-size:14px">Podes jogar sem clã. Num clã ganhas os bónus dele e juntas pontos com os outros membros. ${P.niv.sede && !(P.cla && P.cla.tipo) ? 'Tens uma sede: podes fundar o teu clã na folha da casa 🏠.' : ''}</div>`;
  if (!RC.lista) { carregarListaClas(); h += '<div class="nota">A carregar os clãs…</div>'; }
  else if (!RC.lista.length) h += '<div class="nota">Ainda não há clãs. Constrói a sede 🏰 (na folha da casa) para fundares o primeiro.</div>';
  else for (const k of RC.lista) {
    const S = nivelSede(k.nivel_sede), b = bloqueioEntrar(k);
    h += `<div class="linhaItem"><span>🏰</span><span class="t">${esc(k.nome)}<small>${k.tipo === 'multi' ? '🌍 Multicultural' : `${FACOES[k.facao].icone} Só ${FACOES[k.facao].nome}`} · sede nível ${k.nivel_sede} · 👥 ${k.facoes.length}/${S.membros} (${Object.keys(FACOES).map(f => `${FACOES[f].icone}${k.facoes.filter(x => x === f).length}`).join(' ')}) · 🏆 ${k.pontos}${b ? ' · ' + b : ''}</small></span>${btn('Entrar', () => abrirEntrarCla(k), !b, 'ok')}</div>`;
  }
  $('fCorpo').innerHTML = h + `<div class="acoes">${btn('🔄 Atualizar', () => { RC.lista = null; renderCla(); })}${btn('OK', fechar, true, 'ok')}</div>`;
}
function renderMeuCla() {
  const k = RC.cla, S = nivelSede(k.nivel_sede), prox = NIVEIS_SEDE[k.nivel_sede], ncons = RC.membros.filter(m => m.cargo === 'conselheiro').length;
  cab('🏰', k.nome, `${k.tipo === 'multi' ? '🌍 Multicultural' : `${FACOES[k.facao].icone} Só ${FACOES[k.facao].nome}`} · sede nível ${k.nivel_sede} · 🏆 ${k.pontos} pontos`);
  let h = `<div class="bloco"><div class="r">O teu cargo: ${CARGOS[RC.eu.cargo]}${construtorId() === euId() ? ' · 🔨 Construtor' : ''}</div>
    <div class="nota">👥 ${RC.membros.length}/${S.membros} membros · 🎖️ ${ncons}/${S.conselheiros} conselheiros · 🔨 construtor: ${esc(nomeDe(construtorId()))}${k.construtor ? '' : ' (o fundador, por não haver outro)'}<br>
    ${prox ? `Próximo nível da sede (${prox.membros} membros) aos ${prox.pontos} pontos do clã${k.pontos >= prox.pontos ? ' ✅ já desbloqueado: o 🔨 construtor sobe-a com o cofre do clã' : ''}.` : 'A sede está no nível máximo.'}<br>
    📍 O fundador, os conselheiros e o construtor veem onde é a casa de cada membro e onde está.</div></div>`;
  h += htmlCofreCla() + htmlQuotaCla() + htmlConstrucoesCla() + '<div class="seccao">👥 Membros</div>';
  const ordem = { fundador: 0, conselheiro: 1, membro: 2 };
  for (const m of [...RC.membros].sort((a, b) => ordem[a.cargo] - ordem[b.cargo] || a.entrou.localeCompare(b.entrou))) {
    const j = R.jogadores[m.jogador] || {}, eu = m.jogador === euId(), loc = RC.locs.find(l => l.jogador === m.jogador);
    let acoes = '';
    if (!eu && RC.eu.cargo === 'fundador' && m.cargo !== 'fundador') acoes += btn(m.cargo === 'conselheiro' ? 'Tirar 🎖️' : '🎖️', () => acaoCla('nomear_conselheiro', { p_jogador: m.jogador, p_sim: m.cargo !== 'conselheiro' }, m.cargo === 'conselheiro' ? `${nomeDe(m.jogador)} deixou de ser conselheiro` : `🎖️ ${nomeDe(m.jogador)} é conselheiro`));
    if (souConselho()) acoes += btn(construtorId() === m.jogador && k.construtor ? 'Tirar 🔨' : '🔨', () => acaoCla('nomear_construtor', { p_jogador: construtorId() === m.jogador && k.construtor ? null : m.jogador }, '🔨 Construtor mudado'), !(construtorId() === m.jogador && !k.construtor));
    if (!eu && (RC.eu.cargo === 'fundador' || (RC.eu.cargo === 'conselheiro' && m.cargo === 'membro'))) acoes += btn('🚪', () => expulsarDoCla(m.jogador), true, 'perigo');
    const onde = veLocalizacoes() && loc && loc.pos_lat ? `<br>📍 visto há ${fmtTempo(Date.now() - new Date(loc.atualizado).getTime())}${posAtual ? ' · a ' + fmtDist(posAtual.distanceTo([loc.pos_lat, loc.pos_lng])) : ''}` : '';
    h += `<div class="linhaItem"><span>${avatarMini(j.avatar || 'elfa', j.cor || '#556', m.facao)}</span><span class="t">${esc(j.nome || 'jogador')}${eu ? ' (tu)' : ''}
      <small>${FACOES[m.facao] ? FACOES[m.facao].icone + ' ' + FACOES[m.facao].nome : ''} · ${CARGOS[m.cargo]}${construtorId() === m.jogador ? ' · 🔨' : ''} · nível ${j.nivel || 0}${onde}</small></span><span style="display:flex;gap:4px">${acoes}</span></div>`;
  }
  h += '<div class="seccao">🏰 Níveis da sede</div>' + NIVEIS_SEDE.map(n => `<div class="linhaItem${n.nivel <= k.nivel_sede ? ' feita' : ''}"><span>${n.nivel <= k.nivel_sede ? '✅' : k.pontos >= n.pontos ? '🔓' : '🔒'}</span><span class="t">Nível ${n.nivel}
    <small>aos ${n.pontos} pontos · ${n.membros} membros · ${n.conselheiros} conselheiro(s) · custo ${fmtRec(n.custo)}</small></span></div>`).join('');
  h += `<div class="acoes">${veLocalizacoes() ? btn(RC.mostrarMapa ? '🗺️ Esconder casas no mapa' : '🗺️ Ver casas no mapa', () => { RC.mostrarMapa = !RC.mostrarMapa; desenharMapaCla(); renderCla(); }) : ''}${btn('Sair do clã', sairCla, true, 'perigo')}</div>`;
  $('fCorpo').innerHTML = h;
}

// ---- 🗺️ Mapa do conselho: casas, torres e posições dos membros (só para quem tem direito) ----
let camadaCla = null;
function desenharMapaCla() {
  if (!mapa) return;
  if (camadaCla) { mapa.removeLayer(camadaCla); camadaCla = null; }
  if (!RC.cla) return;
  const l = construcoesNoMapa();   // 🏗️ as construções do clã: todos os membros veem
  for (const loc of veLocalizacoes() && RC.mostrarMapa ? RC.locs : []) {
    if (loc.jogador === euId()) continue;
    const j = R.jogadores[loc.jogador] || {}, cor = j.cor || '#888', nome = esc(j.nome || 'membro');
    if (loc.casa_lat != null) {
      l.push(L.circle([loc.casa_lat, loc.casa_lng], { radius: loc.casa_raio || 50, color: cor, weight: 2, dashArray: '4 6', fillOpacity: .06, interactive: false }));
      l.push(L.marker([loc.casa_lat, loc.casa_lng], { interactive: false, icon: L.divIcon({ className: 'pinpoi', iconSize: [30, 30], iconAnchor: [15, 15],
        html: `<div class="p" style="border-color:${cor};width:30px;height:30px;font-size:16px">🏠</div><div class="etiqueta" style="top:32px">Casa · ${nome}</div>` }) }));
      for (const t of loc.torres || []) l.push(L.circle([t.lat, t.lng], { radius: t.raio, color: cor, weight: 1, dashArray: '3 5', fillOpacity: .04, interactive: false }));
    }
    if (loc.pos_lat != null) l.push(L.marker([loc.pos_lat, loc.pos_lng], { interactive: false, zIndexOffset: 900, icon: L.divIcon({ className: 'marcador', iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<div class="avatar" style="width:30px;height:30px;background:${cor}">${svgAvatar(j.avatar || 'elfa', cor, j.facao)}</div><div class="etiqueta" style="top:32px">${nome}</div>` }) }));
  }
  camadaCla = L.layerGroup(l).addTo(mapa);
}

// =====================================================================
//  🏰 Fase 2: cofre do clã, construções do clã, doações e alcateia (servidor/cla-fase2.sql)
//  · Cofre: 🪙 na sede · pedra/ferro/madeira no 🏚️ armazém (os Elfos guardam nos 🌳 bosques, escondidos) · comida no 🌾 silo
//  · Só o 🔨 construtor constrói, com o cofre. O sítio: um membro a menos de 120 m, no território (casa/torres)
//    de um membro ou a menos de 100 m de um POI de um membro. As regras repetem-se no servidor (def_cla).
// =====================================================================
const CONSTRUCOES_CLA = {
  "armazem": { "nome": "Armazém", "icone": "🏚️", "so": "todos", "sem": "elfos", "max": 1, "segueSede": true,
    "efeito": "Guarda pedra, ferro e madeira do clã.",
    "niveis": [
      { "pontos": 0,    "custo": { "ouro": 150,  "madeira": 20 }, "horas": 12, "cap": 300 },
      { "pontos": 100,  "custo": { "ouro": 400,  "madeira": 40,  "pedra": 40,  "ferro": 40 },  "horas": 24,  "cap": 800 },
      { "pontos": 500,  "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48,  "cap": 2000 },
      { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96,  "cap": 5000 },
      { "pontos": 4000, "custo": { "ouro": 6000, "madeira": 600, "pedra": 600, "ferro": 600 }, "horas": 168, "cap": 12000 } ] },
  "bosque": { "nome": "Bosque", "icone": "🌳", "so": "elfos", "max": 3, "segueSede": true, "natureza": true, "escondido": true,
    "efeito": "Os Elfos não têm armazém: guardam pedra, ferro e madeira nos bosques (até 3), numa zona verde. Os ladrões só os descobrem se passarem muito perto.",
    "niveis": [
      { "pontos": 0,    "custo": { "ouro": 150,  "madeira": 20 }, "horas": 12, "cap": 150 },
      { "pontos": 100,  "custo": { "ouro": 400,  "madeira": 40,  "pedra": 40,  "ferro": 40 },  "horas": 24,  "cap": 400 },
      { "pontos": 500,  "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48,  "cap": 1000 },
      { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96,  "cap": 2500 },
      { "pontos": 4000, "custo": { "ouro": 6000, "madeira": 600, "pedra": 600, "ferro": 600 }, "horas": 168, "cap": 6000 } ] },
  "silo": { "nome": "Silo", "icone": "🌾", "so": "todos", "max": 1, "segueSede": true,
    "efeito": "Guarda a comida do clã (comida, pão e peixe).",
    "niveis": [
      { "pontos": 0,    "custo": { "ouro": 150,  "madeira": 20 }, "horas": 12, "cap": 200 },
      { "pontos": 100,  "custo": { "ouro": 400,  "madeira": 40,  "pedra": 40,  "ferro": 40 },  "horas": 24,  "cap": 600 },
      { "pontos": 500,  "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48,  "cap": 1500 },
      { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96,  "cap": 4000 },
      { "pontos": 4000, "custo": { "ouro": 6000, "madeira": 600, "pedra": 600, "ferro": 600 }, "horas": 168, "cap": 10000 } ] },
  "muralha": { "nome": "Muralha", "icone": "🛡️", "so": "todos", "max": 1, "fase": 4,
    "efeito": "Cada nível tira 10% ao que os ladrões levam do clã (até −40%).",
    "niveis": [
      { "pontos": 500,  "custo": { "ouro": 400,  "madeira": 40,  "pedra": 40,  "ferro": 40 },  "horas": 24,  "defesa": 0.1 },
      { "pontos": 1000, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48,  "defesa": 0.2 },
      { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96,  "defesa": 0.3 },
      { "pontos": 4000, "custo": { "ouro": 6000, "madeira": 600, "pedra": 600, "ferro": 600 }, "horas": 168, "defesa": 0.4 } ] },
  "guarida": { "nome": "Guarida de ladrões", "icone": "🦹", "so": "todos", "max": 1, "fase": 4,
    "efeito": "Os ladrões do clã vão roubar o armazém, os bosques, o silo e o cofre de outros clãs. Mais níveis, mais roubos por semana. Os ladrões dos Gnomos são os mais eficazes.",
    "niveis": [
      { "pontos": 500,  "custo": { "ouro": 400,  "madeira": 40,  "pedra": 40,  "ferro": 40 },  "horas": 24 },
      { "pontos": 1500, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48 },
      { "pontos": 4000, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96 } ] },
  "banco": { "nome": "Banco do clã", "icone": "🏦", "so": "gnomos", "max": 1,
    "efeito": "O ouro do cofre rende 2% por semana (com a manutenção em dia).",
    "niveis": [ { "pontos": 500, "custo": { "ouro": 400, "madeira": 40, "pedra": 40, "ferro": 40 }, "horas": 24 } ] },
  "feira": { "nome": "Feira do clã", "icone": "🎪", "so": "gnomos", "max": 1, "fase": "breve",
    "efeito": "Os outros clãs vêm comprar e vender; o clã fica com 5% de cada venda no cofre.",
    "niveis": [ { "pontos": 1000, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48 } ] },
  "oficina": { "nome": "Oficina do clã", "icone": "🏭", "so": "humanos", "max": 1,
    "efeito": "As obras de todos os membros ficam 10% mais rápidas.",
    "niveis": [ { "pontos": 500, "custo": { "ouro": 400, "madeira": 40, "pedra": 40, "ferro": 40 }, "horas": 24 } ] },
  "celeiro": { "nome": "Celeiro comunitário", "icone": "🏡", "so": "humanos", "max": 1,
    "efeito": "O silo do clã guarda +50%.",
    "niveis": [ { "pontos": 1000, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48 } ] },
  "torreVigia": { "nome": "Torre de vigia", "icone": "🗼", "so": "humanos", "max": 1, "fase": 4,
    "efeito": "Avisa o clã quando há ladrões por perto e a defesa contra roubos sobe +15%.",
    "niveis": [ { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96 } ] },
  "santuario": { "nome": "Santuário", "icone": "⛩️", "so": "elfos", "max": 1, "natureza": true,
    "efeito": "Numa zona verde. +1 alegria aos membros a menos de 500 m e +1 🪵 por dia a cada membro.",
    "niveis": [ { "pontos": 500, "custo": { "ouro": 400, "madeira": 40, "pedra": 40, "ferro": 40 }, "horas": 24 } ] },
  "bosqueSagrado": { "nome": "Bosque sagrado", "icone": "🍃", "so": "elfos", "max": 1, "natureza": true,
    "efeito": "A névoa limpa +50% à volta dos membros e dá +1 🔬 por cada 2 km² sem névoa.",
    "niveis": [ { "pontos": 1000, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48 } ] },
  "batedores": { "nome": "Posto de batedores", "icone": "🏹", "so": "elfos", "max": 1, "fase": 4,
    "efeito": "Os ladrões que vêm roubar o clã ficam visíveis no mapa; cada membro recebe a pista de 1 baú do trilho por semana.",
    "niveis": [ { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96 } ] },
  "embaixada": { "nome": "Embaixada", "icone": "🏛️", "so": "multi", "max": 1,
    "efeito": "Cada fação presente no clã dá um bónus a todos: Humanos −5% no tempo das obras, Elfos +5% de madeira do território, Gnomos +5% de ouro.",
    "niveis": [ { "pontos": 500, "custo": { "ouro": 400, "madeira": 40, "pedra": 40, "ferro": 40 }, "horas": 24 } ] },
  "mercado": { "nome": "Mercado de trocas", "icone": "🤝", "so": "multi", "max": 1, "fase": "breve",
    "efeito": "Os membros trocam recursos entre si sem perdas, até 20 de cada por semana.",
    "niveis": [ { "pontos": 1000, "custo": { "ouro": 1000, "madeira": 100, "pedra": 100, "ferro": 100 }, "horas": 48 } ] },
  "academia": { "nome": "Academia", "icone": "🎓", "so": "multi", "max": 1,
    "efeito": "A investigação de ciência fica 10% mais barata para todos os membros.",
    "niveis": [ { "pontos": 1500, "custo": { "ouro": 2500, "madeira": 250, "pedra": 250, "ferro": 250 }, "horas": 96 } ] }
};
const COFRE_SEDE = [1500, 4500, 12000, 30000, 75000];   // 🪙 que a sede guarda em cada nível
const BASE_SEDE = { mat: 100, comida: 100 };              // o que a sede guarda sem armazém nem silo
const DOACAO_SEMANA = { ouro: 50, outro: 2 };             // por semana, por cada nível da sede
const REC_COFRE = ['ouro', 'pedra', 'ferro', 'madeira', 'comida', 'pao', 'peixe'];
const identCla = k => k.tipo === 'multi' ? 'multi' : k.facao;
const emObraCla = b => new Date(b.obra_fim).getTime() > Date.now();
const nivelEf = b => emObraCla(b) ? b.nivel - 1 : b.nivel;   // durante a obra conta o nível anterior
const souConstrutor = () => !!RC.cla && construtorId() === euId();
const temConstrCla = t => (RC.constr || []).some(b => b.tipo === t && nivelEf(b) >= 1);
const construcoesDoCla = k => Object.entries(CONSTRUCOES_CLA).filter(([, d]) => (d.so === 'todos' || d.so === identCla(k)) && d.sem !== identCla(k));
const cofre = () => ({ ouro: 0, pedra: 0, ferro: 0, madeira: 0, comida: 0, pao: 0, peixe: 0, ...((RC.cla && RC.cla.cofre) || {}) });
const cofreTem = c => { const C = cofre(); return Object.entries(c).every(([k, v]) => (C[k] || 0) >= v); };
function capCla() {
  let mat = BASE_SEDE.mat, silo = 0;
  for (const b of RC.constr || []) {
    const n = nivelEf(b), d = CONSTRUCOES_CLA[b.tipo]; if (n < 1 || !d) continue;
    const c = d.niveis[n - 1].cap || 0;
    if (b.tipo === 'armazem' || b.tipo === 'bosque') mat += c;
    if (b.tipo === 'silo') silo += c;
  }
  return { ouro: COFRE_SEDE[Math.max(1, Math.min(5, RC.cla.nivel_sede)) - 1], mat, comida: BASE_SEDE.comida + silo * (temConstrCla('celeiro') ? 1.5 : 1) };
}
// Bónus das construções do clã para os membros (somam-se aos outros em bonus())
function bonusConstrCla() {
  const b = {};
  if (!ONLINE || !RC.cla || RC.cla.sem_manutencao) return b;   // 🔧 sem manutenção paga, sem bónus
  const soma = (k, v) => { b[k] = (b[k] || 0) + v; };
  if (temConstrCla('oficina')) soma('tempoObra', 0.10);
  if (temConstrCla('academia')) soma('cienciaDesconto', 0.10);
  if (temConstrCla('santuario')) soma('madeiraDiaCla', 1);                                     // ⛩️ +1 🪵 por dia
  if (temConstrCla('bosqueSagrado')) { soma('nevoaRaio', 0.5); soma('cienciaNevoaExtra', 1); }   // 🍃 névoa
  if (temConstrCla('embaixada')) {
    const f = new Set(RC.membros.map(m => m.facao));
    if (f.has('humanos')) soma('tempoObra', 0.05);
    if (f.has('gnomos')) soma('ouroExtra', 0.05);
    if (f.has('elfos')) soma('madeiraTerritorio', 0.05);
  }
  return b;
}
const textoEfeitoCla = (d, n) => { const nv = d.niveis[Math.max(0, n - 1)];
  return d.efeito + (nv.cap ? ` Guarda ${nv.cap}.` : '') +(d.fase ? ` <i>(${d.fase === 4 ? 'o efeito chega com os roubos, na fase 4' : 'o efeito ainda não está no jogo'})</i>` : ''); };
const inicioSemanaUTC = () => { const d = new Date(), dia = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia)).toISOString(); };

// ---- 💰 Cofre ----
function htmlCofreCla() {
  const k = RC.cla, c = cofre(), cap = capCla(), elfos = identCla(k) === 'elfos', prox = NIVEIS_SEDE[k.nivel_sede];
  const mat = c.pedra + c.ferro + c.madeira, com = c.comida + c.pao + c.peixe;
  let h = `<div class="seccao">💰 Cofre do clã</div><div class="bloco">
    <div class="r">🪙 ${Math.floor(c.ouro)}/${cap.ouro} · ${elfos ? '🌳 bosques' : '🏚️ armazém'} ${Math.floor(mat)}/${cap.mat} · 🌾 silo ${Math.floor(com)}/${cap.comida}</div>
    <div class="nota">${REC_COFRE.filter(r => r !== 'ouro' && c[r] >= 1).map(r => `${ic(r)} ${Math.floor(c[r])}`).join(' · ') || 'Ainda não há recursos no cofre.'}<br>
    O ouro fica na sede (cabe mais a cada nível). ${elfos ? 'Os Elfos guardam a pedra, o ferro e a madeira nos bosques 🌳, que os ladrões têm dificuldade em descobrir.' : 'A pedra, o ferro e a madeira ficam no armazém 🏚️.'}
    A comida, o pão e o peixe ficam no silo 🌾. Sem armazém nem silo, a sede guarda ${BASE_SEDE.mat} de materiais e ${BASE_SEDE.comida} de comida.</div>`;
  if (RC.membros.some(m => m.facao === 'humanos')) {
    const caes = RC.membros.reduce((t, m) => t + (m.caes || 0), 0);
    h += `<div class="nota">🐕 Alcateia do clã: ${caes} cão${caes === 1 ? '' : 'es'}. Cada membro humano compra os seus cães (folha da casa) e todos contam para a defesa do clã <i>(os roubos chegam na fase 4)</i>.</div>`;
  }
  h += `<div class="acoes">${btn('🎁 Doar ao cofre', abrirDoarCla, true, 'ok')}${souConstrutor() && prox ? btn(`🏰 Subir a sede ao nível ${prox.nivel} · ${fmtRec(prox.custo)}${k.pontos < prox.pontos ? ` · aos ${prox.pontos} pontos` : !cofreTem(prox.custo) ? ' · falta no cofre' : ''}`, subirSedeCla, k.pontos >= prox.pontos && cofreTem(prox.custo)) : ''}</div></div>`;
  return h;
}
function abrirDoarCla() {
  const n = RC.cla.nivel_sede, ja = RC.doadoSemana || {};
  const lim = r => Math.max(0, (r === 'ouro' ? DOACAO_SEMANA.ouro : DOACAO_SEMANA.outro) * n - (ja[r] || 0));
  cab('🎁', 'Doar ao cofre do clã', `Esta semana: até ${DOACAO_SEMANA.ouro * n} 🪙 e ${DOACAO_SEMANA.outro * n} de cada recurso`);
  let h = '<div class="nota">O limite sobe com o nível da sede e volta ao início à segunda-feira. O que não couber no cofre fica contigo.</div>';
  for (const r of REC_COFRE) {
    const tem = Math.floor(P.r[r] || 0), max = Math.min(lim(r), tem);
    h += `<div class="linhaItem"><span>${ic(r)}</span><span class="t">${RECURSOS[r].nome}<small>tens ${tem} · podes doar mais ${lim(r)} esta semana</small></span>
      <input type="number" id="doar_${r}" min="0" max="${max}" value="0" inputmode="numeric" style="width:72px;font-size:16px;padding:6px" ${max ? '' : 'disabled'}></div>`;
  }
  $('fCorpo').innerHTML = h + `<div class="acoes">${btn('Voltar', () => abrir('cla'))}${btn('🎁 Doar', doarCla, true, 'ok')}</div>`;
  aberto = 'claDoar'; $('folha').classList.remove('escondido');
}
async function doarCla() {
  const p = {};
  for (const r of REC_COFRE) { const v = Math.min(Math.floor(+$('doar_' + r).value || 0), Math.floor(P.r[r] || 0)); if (v > 0) p[r] = v; }
  if (!Object.keys(p).length) return aviso('Escolhe quanto queres doar', true);
  const { data, error } = await R.sb.rpc('doar_cla', { p });
  if (error) return aviso('🏰 ' + error.message, true);
  const aceite = data || {};
  if (!Object.keys(aceite).length) return aviso('🏰 Não entrou nada: o limite da semana ou o espaço do cofre já chegaram', true);
  pagar(aceite); guardar(); aviso(`🎁 Doaste ${fmtRec(aceite)} ao clã`);
  await redeCarregarCla(); abrir('cla');
}
const subirSedeCla = () => acaoCla('subir_sede', {}, `🏰 A sede subiu ao nível ${RC.cla.nivel_sede + 1}`);
const melhorarCla = b => acaoCla('melhorar_cla', { p_id: b.id }, `⬆️ ${CONSTRUCOES_CLA[b.tipo].nome} a subir ao nível ${b.nivel + 1}`);

// ---- 🏗️ Construções ----
function htmlConstrucoesCla() {
  const k = RC.cla, eu = souConstrutor();
  let h = `<div class="seccao">🏗️ Construções do clã</div><div class="nota">${eu ? 'És o 🔨 construtor: constróis e melhoras com o cofre do clã.' : `Quem constrói é o 🔨 construtor (${esc(nomeDe(construtorId()))}), com o cofre do clã.`}
    Constrói-se em qualquer sítio do concelho da sede${concelhoCla() ? ` (${esc(concelhoCla())})` : ''}, desde que esteja um membro do clã a menos de 120 m nesse momento.</div>`;
  for (const [t, d] of construcoesDoCla(k)) {
    const feitas = (RC.constr || []).filter(b => b.tipo === t);
    for (const b of feitas) {
      const n = b.nivel, prox = d.niveis[n], obra = emObraCla(b);
      const bloq = !prox || obra ? '' : k.pontos < prox.pontos ? `aos ${prox.pontos} pontos` : d.segueSede && n + 1 > k.nivel_sede ? `sobe a sede ao nível ${n + 1}` : !cofreTem(prox.custo) ? 'falta no cofre' : '';
      h += `<div class="linhaItem${obra ? '' : ' feita'}"><span>${d.icone}</span><span class="t">${d.nome} · nível ${obra ? `${n - 1} → ${n}` : n}${posAtual ? ' · a ' + fmtDist(posAtual.distanceTo([b.lat, b.lng])) : ''}
        <small>${textoEfeitoCla(d, Math.max(1, nivelEf(b)))}${obra ? `<br>🔨 Em obra: falta ${fmtTempo(new Date(b.obra_fim).getTime() - Date.now())}` : ''}${prox && !obra ? `<br>→ nível ${n + 1}: ${fmtRec(prox.custo)} · ${prox.horas} h${bloq ? ' · ' + bloq : ''}` : !prox ? '<br>Nível máximo.' : ''}</small></span>
        ${eu && prox && !obra ? btn('⬆️', () => melhorarCla(b), !bloq) : ''}</div>`;
    }
    if (feitas.length < d.max) {
      const nv = d.niveis[0], bloq = k.pontos < nv.pontos ? `aos ${nv.pontos} pontos` : !cofreTem(nv.custo) ? 'falta no cofre' : '';
      h += `<div class="linhaItem"><span>${k.pontos >= nv.pontos ? '🔓' : '🔒'}</span><span class="t">${d.icone} ${d.nome}${d.max > 1 ? ` · ${feitas.length}/${d.max}` : ''}
        <small>${textoEfeitoCla(d, 1)}<br>${fmtRec(nv.custo)} do cofre · ${nv.horas} h${d.natureza ? ' · numa zona verde' : ''}${bloq ? ' · ' + bloq : ''}</small></span>${eu ? btn('🏗️', () => comecarEscolherCla(t), !bloq, 'ok') : ''}</div>`;
    }
  }
  return h;
}

// Onde se pode construir: no concelho da sede do clã, com um membro do clã a menos de 120 m nesse momento
const concelhoCla = () => RC.cla && RC.cla.concelho;
function membroPerto(ponto) {
  const pts = RC.locs.filter(l => l.pos_lat != null && l.jogador !== euId() && Date.now() - new Date(l.atualizado).getTime() < 15 * 60000).map(l => [l.pos_lat, l.pos_lng]);
  if (posAtual) pts.push([posAtual.lat, posAtual.lng]);
  return pts.some(p => ponto.distanceTo(p) <= 120);
}
let escolhaCla = null;
function comecarEscolherCla(tipo) {
  if (!posAtual) return aviso('📍 Sem GPS', true);
  fechar();
  let el = $('escolhaCla');
  if (!el) {
    el = document.createElement('div'); el.id = 'escolhaCla'; el.className = 'escolhaCasa escondido';
    el.innerHTML = '<div id="escClaTxt"></div><div class="acoes"><button id="escClaCancelar">Cancelar</button><button id="escClaOk" class="ok" disabled>🏗️ Construir aqui</button></div>';
    $('escolhaCasa').after(el);
    $('escClaCancelar').onclick = () => { acabarEscolherCla(); abrir('cla'); };
    $('escClaOk').onclick = confirmarEscolhaCla;
  }
  el.classList.remove('escondido');
  escolhaCla = { tipo, ponto: null, concelho: null, camadas: L.layerGroup().addTo(mapa) };
  mapa.setView(posAtual, 17);
  mapa.on('click', tocarSitioCla);
  atualizarEscolhaCla();
}
function tocarSitioCla(ev) { if (escolhaCla) { escolhaCla.ponto = ev.latlng; atualizarEscolhaCla(); } }
function atualizarEscolhaCla() {
  const E = escolhaCla; if (!E) return;
  E.camadas.clearLayers();
  const d = CONSTRUCOES_CLA[E.tipo], conc = concelhoCla();
  if (conc && CONCELHOS[conc]) L.geoJSON(CONCELHOS[conc], { interactive: false, style: { color: '#d99a00', weight: 3, dashArray: '8 6', fillColor: '#ffd166', fillOpacity: .08 } }).addTo(E.camadas);
  let ok = false, msg = !conc ? '⚠️ O clã ainda não sabe o concelho da sede: o fundador tem de abrir o jogo online.'
    : `Toca no mapa onde queres ${d.icone} ${d.nome}: no concelho da sede (${esc(conc)}, a amarelo)${d.natureza ? ', numa zona verde' : ''}, com um membro do clã a menos de 120 m.`;
  if (E.ponto && conc) {
    E.concelho = concelhoDe(E.ponto.lat, E.ponto.lng, CONCELHOS);
    const noConc = E.concelho === conc, perto = membroPerto(E.ponto), verde = !d.natureza || naNatureza(E.ponto.lat, E.ponto.lng);
    ok = noConc && perto && verde;
    const cor = ok ? '#3a9d5d' : '#b0413e';
    L.circle(E.ponto, { radius: 120, color: cor, weight: 2, dashArray: '3 6', fillOpacity: 0, interactive: false }).addTo(E.camadas);
    L.marker(E.ponto, { interactive: false, icon: L.divIcon({ className: 'pinpoi', iconSize: [36, 36], iconAnchor: [18, 18], html: `<div class="p" style="border-color:${cor}">${d.icone}</div>` }) }).addTo(E.camadas);
    msg = !noConc ? `Esse sítio fica fora do concelho da sede (${esc(conc)}).`
      : !verde ? 'Tem de ser numa zona verde (mata, pinhal, floresta ou parque).'
      : !perto ? 'Não há nenhum membro do clã a menos de 120 m desse sítio (o tracejado).'
      : `${d.icone} ${d.nome} aqui · ${fmtRec(d.niveis[0].custo)} do cofre · ${d.niveis[0].horas} h de obra.`;
  }
  $('escClaTxt').innerHTML = msg; $('escClaOk').disabled = !ok;
}
function acabarEscolherCla() {
  if (!escolhaCla) return;
  mapa.off('click', tocarSitioCla); escolhaCla.camadas.remove(); escolhaCla = null;
  $('escolhaCla').classList.add('escondido');
}
async function confirmarEscolhaCla() {
  const E = escolhaCla; if (!E || !E.ponto) return;
  $('escClaOk').disabled = true;
  await redeClaGravar();   // a minha posição, fresca, no servidor
  const { error } = await R.sb.rpc('construir_cla', { p_tipo: E.tipo, p_lat: E.ponto.lat, p_lng: E.ponto.lng, p_concelho: E.concelho });
  if (error) { $('escClaOk').disabled = false; return aviso('🏰 ' + error.message, true); }
  const d = CONSTRUCOES_CLA[E.tipo];
  acabarEscolherCla(); aviso(`🏗️ ${d.nome} em obra · ${d.niveis[0].horas} h`); await redeCarregarCla(); abrir('cla');
}
// No mapa: as construções do clã (só os membros as veem)
function construcoesNoMapa() {
  return (RC.constr || []).map(b => {
    const d = CONSTRUCOES_CLA[b.tipo] || { icone: '🏗️', nome: b.tipo }, obra = emObraCla(b);
    return L.marker([b.lat, b.lng], { interactive: false, icon: L.divIcon({ className: 'pinpoi', iconSize: [32, 32], iconAnchor: [16, 16],
      html: `<div class="p" style="border-color:#ffd166;width:32px;height:32px;font-size:17px${obra ? ';opacity:.6' : ''}">${d.icone}</div><div class="etiqueta" style="top:34px">${d.nome} ${obra ? '🔨' : b.nivel}</div>` }) });
  });
}

// =====================================================================
//  🏰 Fase 3: quota semanal, penalizações, manutenção, banco e distribuição mensal (servidor/cla-fase3.sql)
//  · O jogo paga a quota sozinho no início da semana (segunda-feira), se o jogador tiver os recursos. O fundador paga metade.
//  · As semanas fecham-se quando um membro abre o jogo: faltas/expulsões, manutenção (5%) e juros do 🏦 banco.
//  · No fim do mês (a partir do dia 25) o conselho vota dar 20% do cofre a todos por igual.
// =====================================================================
const QUOTA_ESCALOES = [1, 2, 4, 8];
const PENALIZACOES = {
  suave:  { nome: 'Suave',  texto: '3 semanas de aviso, expulsão à 4.ª' },
  media:  { nome: 'Média',  texto: '1 semana de aviso, expulsão à 2.ª' },
  rigida: { nome: 'Rígida', texto: 'expulsão logo à 1.ª semana sem pagar' },
};
function quotaDe(escalao, fundador) {
  const m = QUOTA_ESCALOES[Math.max(1, Math.min(4, escalao || 1)) - 1], c = v => Math.ceil(v * m * (fundador ? .5 : 1));
  return { ouro: c(20), pedra: c(1), ferro: c(1), madeira: c(1), comida: c(1) };
}
const minhaQuota = () => quotaDe(RC.cla.quota, !!RC.eu && RC.eu.cargo === 'fundador');
const mesUTC = () => new Date().toISOString().slice(0, 7);
// Manutenção semanal: 5% do que se pagou pelas construções que já contam
function manutencaoCla() {
  const t = {};
  for (const b of RC.constr || []) {
    const d = CONSTRUCOES_CLA[b.tipo]; if (!d) continue;
    for (let i = 0; i < nivelEf(b); i++) for (const [k, v] of Object.entries(d.niveis[i].custo)) t[k] = (t[k] || 0) + v * .05;
  }
  for (const k in t) t[k] = Math.ceil(t[k]);
  return t;
}
// ⛩️ Santuário: +1 alegria a menos de 500 m dele
const alegriaCla = () => ONLINE && RC.cla && !RC.cla.sem_manutencao && posAtual &&
  (RC.constr || []).some(b => b.tipo === 'santuario' && nivelEf(b) >= 1 && posAtual.distanceTo([b.lat, b.lng]) <= 500) ? 1 : 0;

// De 10 em 10 minutos (e ao abrir): fechar semanas, recolher o que o clã deu, pagar a quota
let claSemanaA = false;
async function redeClaSemana(forcar) {
  if (claSemanaA || !RC.cla || !('quota' in RC.cla)) return;
  if (!forcar && RC.semanaUlt && Date.now() - RC.semanaUlt < 10 * 60000) return;
  claSemanaA = true; RC.semanaUlt = Date.now();
  let recarregar = false;
  try {
    if ('semana_proc' in RC.cla && new Date(RC.cla.semana_proc) < new Date(inicioSemanaUTC())) {
      const { data } = await R.sb.rpc('processar_cla'); if (data > 0) recarregar = true;
    }
    const { data: e } = await R.sb.rpc('recolher_entregas');
    if (e && Object.keys(e).length) { ganhar(e, 'clã'); guardar(); aviso(`🎁 O clã deu-te ${fmtRec(e)}`); }
    const [q, v] = await Promise.all([
      R.sb.from('cla_quotas').select('recursos').eq('jogador', euId()).eq('semana', inicioSemanaUTC()).maybeSingle(),
      R.sb.from('cla_votos').select('jogador').eq('cla_id', RC.cla.id).eq('mes', mesUTC())]);
    RC.quotaPaga = q.error ? null : !!q.data; RC.votos = (v.data || []).map(x => x.jogador);
    if (RC.quotaPaga === false && temRec(minhaQuota()) && await pagarQuotaCla(true)) recarregar = true;
  } catch (err) { console.warn('cla semana', err); }
  claSemanaA = false;
  if (recarregar) await redeCarregarCla();
  else if (aberto === 'cla') renderCla();
}
async function pagarQuotaCla(auto) {
  const q = minhaQuota();
  if (!temRec(q)) { if (!auto) aviso(`Faltam recursos para a quota: ${fmtRec(q)}`, true); return false; }
  const { data, error } = await R.sb.rpc('pagar_quota');
  if (error) { if (!auto) aviso('🏰 ' + error.message, true); return false; }
  const pago = data || q;
  for (const [k, v] of Object.entries(pago)) P.r[k] = Math.max(0, (P.r[k] || 0) - v);
  guardar(); RC.quotaPaga = true; if (RC.eu) RC.eu.faltas = 0;
  aviso(`📅 Quota do clã paga: ${fmtRec(pago)}`);
  return true;
}
async function votarDistribuicao() {
  const { data, error } = await R.sb.rpc('votar_distribuicao');
  if (error) return aviso('🏰 ' + error.message, true);
  aviso(data.feito ? `🎁 Distribuição aprovada: cada membro recebe ${fmtRec(data.cada || {})}` : `🗳️ Voto registado (${data.votos}/${data.conselho})`);
  await redeCarregarCla(); redeClaSemana(true);
}

function htmlQuotaCla() {
  const k = RC.cla; if (!('quota' in k) || !('semana_proc' in k)) return '';
  const q = minhaQuota(), pen = PENALIZACOES[k.penalizacao] || PENALIZACOES.suave, faltas = (RC.eu && RC.eu.faltas) || 0, man = manutencaoCla();
  let h = `<div class="seccao">📅 Quota e regras do clã</div><div class="bloco">
    <div class="r">Quota: escalão ${k.quota} (${QUOTA_ESCALOES[k.quota - 1]}×) · a tua: ${fmtRec(q)}${RC.eu.cargo === 'fundador' ? ' · fundador paga metade' : ''}</div>
    <div class="nota">${RC.quotaPaga ? '✅ Já pagaste a quota desta semana.' : RC.quotaPaga === false ? `⏳ Ainda não pagaste a quota desta semana.${temRec(q) ? '' : ' Faltam-te recursos.'}` : ''}
    O jogo paga-a sozinho no início da semana (segunda-feira), se tiveres os recursos. O que não couber no cofre perde-se.<br>
    ⚖️ Penalização: ${pen.nome} (${pen.texto}).${faltas ? `<br>⚠️ Tens ${faltas} semana${faltas === 1 ? '' : 's'} sem pagar.` : ''}<br>
    🔧 Manutenção das construções: ${Object.keys(man).length ? fmtRec(man) + ' por semana, paga pelo cofre' : 'ainda não há'}.${k.sem_manutencao ? '<br>⚠️ <b>O cofre não chegou para a manutenção: os bónus das construções estão parados até haver.</b>' : ''}</div>
    ${RC.quotaPaga === false ? `<div class="acoes">${btn(`📅 Pagar a quota · ${fmtRec(q)}`, () => pagarQuotaCla(false).then(() => renderCla()), temRec(q), 'ok')}</div>` : ''}`;
  if (souConselho()) {
    h += `<div class="nota" style="margin-top:10px">🎖️ O conselho escolhe a quota de todos:</div>
      <div class="acoes" style="flex-wrap:wrap">${[1, 2, 3, 4].map(n => btn(`${k.quota === n ? '✅ ' : ''}${QUOTA_ESCALOES[n - 1]}× · ${quotaDe(n, false).ouro} 🪙`, () => acaoCla('definir_regras_cla', { p_quota: n, p_penalizacao: k.penalizacao }, `📅 Quota: escalão ${n}`), k.quota !== n)).join('')}</div>
      <div class="nota">E a penalização para quem não paga:</div>
      <div class="acoes" style="flex-wrap:wrap">${Object.entries(PENALIZACOES).map(([id, p]) => btn(`${k.penalizacao === id ? '✅ ' : ''}${p.nome}`, () => acaoCla('definir_regras_cla', { p_quota: k.quota, p_penalizacao: id }, `⚖️ Penalização: ${p.nome}`), k.penalizacao !== id)).join('')}</div>`;
  }
  h += '</div>';
  const dia = new Date().getUTCDate(), conselho = RC.membros.filter(m => ['fundador', 'conselheiro'].includes(m.cargo)).length;
  const votos = (RC.votos || []).length, votei = (RC.votos || []).includes(euId()), feito = k.dist_mes === mesUTC();
  h += `<div class="seccao">🗳️ Distribuição do mês</div><div class="bloco"><div class="nota">No fim de cada mês (a partir do dia 25) o conselho pode votar para dar 20% do cofre, dividido por igual por todos os membros. Precisa da maioria do conselho (${Math.floor(conselho / 2) + 1} de ${conselho}).<br>
    ${feito ? '✅ Este mês já houve distribuição.' : dia < 25 ? `A votação abre no dia 25 (faltam ${25 - dia} dias).` : `Votos este mês: ${votos}/${conselho}.`}</div>
    ${souConselho() && dia >= 25 && !feito ? `<div class="acoes">${btn(votei ? '✅ Já votaste' : '🗳️ Votar a favor', votarDistribuicao, !votei, 'ok')}</div>` : ''}</div>`;
  return h;
}
// 🏰 Botão do clã no topo da coluna: só para quem está num clã online
function atualizarBotaoCla() { const b = $('btnCla'); if (b) b.classList.toggle('escondido', !(ONLINE && RC.cla)); }
