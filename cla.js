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
    if (!eu) { RC.cla = null; RC.eu = null; RC.membros = []; RC.locs = []; sincronizarClaLocal(null); await redeCriarCla(); }
    else {
      const [k, ms, locs] = await Promise.all([
        R.sb.from('clas').select('*').eq('id', eu.cla_id).maybeSingle(),
        R.sb.from('cla_membros').select('jogador,facao,cargo,entrou,faltas').eq('cla_id', eu.cla_id),
        R.sb.from('cla_localizacoes').select('*').eq('cla_id', eu.cla_id)]);
      RC.cla = k.data; RC.eu = eu; RC.membros = ms.data || []; RC.locs = locs.data || [];
      sincronizarClaLocal(RC.cla, eu);
    }
    RC.carregado = true; desenharMapaCla();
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
    ${prox ? `Próximo nível da sede (${prox.membros} membros) aos ${prox.pontos} pontos do clã${k.pontos >= prox.pontos ? ' ✅ já desbloqueado (constrói-se com o cofre do clã, na fase seguinte)' : ''}.` : 'A sede está no nível máximo.'}<br>
    📍 O fundador, os conselheiros e o construtor veem onde é a casa de cada membro e onde está.</div></div>`;
  h += '<div class="seccao">👥 Membros</div>';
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
  if (!RC.cla || !veLocalizacoes() || !RC.mostrarMapa) return;
  const l = [];
  for (const loc of RC.locs) {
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
