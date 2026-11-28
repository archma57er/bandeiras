// =====================================================================
//  🌫️ Névoa (fog of war)
//  · O mapa começa escuro. Por onde andas, a névoa escura desaparece: 100 m para cada lado a pé, 25 m de carro.
//  · Nos sítios onde não voltas, vai aparecendo uma névoa BRANCA: começa ao fim de 1 dia e fica cheia aos 30 dias.
//    Passar outra vez limpa-a. A névoa escura nunca volta: o que descobriste fica descoberto.
//  · A casa e as torres estão sempre limpas.
//  · Os POIs só aparecem nas zonas já descobertas (os teus, os reconhecidos e o que estás a anexar aparecem sempre).
//  · À meia-noite, a zona totalmente visível (sem névoa nenhuma nas últimas 24 h) dá ciência: 2 🔬 por cada 2 km²
//    (o que sobra dos 2 km² fica guardado para o dia seguinte).
//  Guarda-se numa grelha de quadrados de 100 m: P.nevoa["i,j"] = hora (de jogo) em que se viu pela última vez.
//  Usa as variáveis do jogo (P, mapa, agora, posAtual…), que já existem quando isto corre.
// =====================================================================
const NEVOA = { celula: 100, raioPe: 100, raioCarro: 25, horasLimpo: 24, diasBranca: 30, cienciaPor: 2, km2Por: 2,
  escura: [14, 17, 11, 190], branca: [244, 246, 248], brancaMax: 165 };
const N_COS = Math.cos(39.5 * Math.PI / 180);   // as células são quadradas em Portugal (na Irlanda ficam um pouco mais estreitas)
const N_DLAT = NEVOA.celula / 111320, N_DLNG = NEVOA.celula / (111320 * N_COS);
const KM2_CELULA = NEVOA.celula * NEVOA.celula / 1e6;
const horaJogo = () => Math.floor(agora() / 36e5);
const celulaDe = (lat, lng) => [Math.floor(lat / N_DLAT), Math.floor(lng / N_DLNG)];
const descoberto = (lat, lng) => { const [i, j] = celulaDe(lat, lng); return !!(P.nevoa && P.nevoa[i + ',' + j]); };
const poiVisivel = p => { const e = P.pois[p.id]; return descoberto(p.lat, p.lng) || !!(e && (e.dono || e.recon)) || P.anexando === p.id; };
let carroAgora = false;   // o último troço foi de carro? (destapa menos)

// Limpa a névoa num círculo (h = hora em que se viu; por omissão, agora)
function revelar(lat, lng, raio, h = horaJogo()) {
  P.nevoa = P.nevoa || {};
  const [ci, cj] = celulaDe(lat, lng), n = Math.ceil(raio / NEVOA.celula);
  let mudou = false;
  for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
    if (i !== ci || j !== cj) {
      const dy = ((i + .5) * N_DLAT - lat) * 111320, dx = ((j + .5) * N_DLNG - lng) * 111320 * N_COS;
      if (Math.hypot(dx, dy) > raio + NEVOA.celula * .35) continue;
    }
    const k = i + ',' + j;
    if ((P.nevoa[k] || 0) < h) { P.nevoa[k] = h; mudou = true; }
  }
  if (mudou) nevoaMudou();
}
// Ao longo de um troço andado
function revelarCaminho(de, para, carro, h) {
  const d = L.latLng(de).distanceTo(para), n = Math.max(1, Math.ceil(d / 40)), r = carro ? NEVOA.raioCarro : NEVOA.raioPe;
  for (let s = 0; s <= n; s++) { const t = s / n; revelar(de.lat + (para.lat - de.lat) * t, de.lng + (para.lng - de.lng) * t, r, h); }
}
// Casa e torres: sempre limpas (de hora a hora) · onde estás agora: sempre
let nevoaHoraTerr = -1;
function revelarSempre() {
  const h = horaJogo();
  if (h !== nevoaHoraTerr) { nevoaHoraTerr = h; for (const c of circulosTerritorio()) revelar(c.lat, c.lng, c.raio, h); }
  if (posAtual) revelar(posAtual.lat, posAtual.lng, carroAgora ? NEVOA.raioCarro : NEVOA.raioPe, h);
}
// Jogos que já existiam: o percurso guardado e os POIs reconhecidos/anexados contam como descobertos (há 10 dias)
function semearNevoa() {
  P.nevoa = {};
  const h = horaJogo() - 10 * 24, porId = new Map(POIS.map(p => [p.id, p]));
  for (const seg of P.percurso || []) {
    if (seg.length === 1) revelar(seg[0][0], seg[0][1], NEVOA.raioPe, h);
    for (let k = 1; k < seg.length; k++) revelarCaminho(L.latLng(seg[k - 1]), L.latLng(seg[k]), false, h);
  }
  for (const [id, e] of Object.entries(P.pois)) { const p = porId.get(id); if (p && (e.recon || e.dono)) revelar(p.lat, p.lng, NEVOA.raioPe, h); }
}

// ---- Contas ----
function areasNevoa() {
  const h = horaJogo(); let todas = 0, limpas = 0;
  for (const k in P.nevoa || {}) { todas++; if (h - P.nevoa[k] <= NEVOA.horasLimpo) limpas++; }
  return { descoberto: todas * KM2_CELULA, visivel: limpas * KM2_CELULA };
}
// À meia-noite: ciência pela zona totalmente visível nas últimas 24 h
function cienciaNevoa() {
  const hoje = diaDe(agora());
  if (!P.nevoaDia) { P.nevoaDia = hoje; return; }
  if (P.nevoaDia === hoje) return;
  P.nevoaDia = hoje;
  const km2 = areasNevoa().visivel;
  P.nevoaOntem = km2; P.nevoaResto = (P.nevoaResto || 0) + km2;
  const n = Math.floor(P.nevoaResto / NEVOA.km2Por);
  if (n) {
    P.nevoaResto -= n * NEVOA.km2Por; ganhar({ ciencia: n * NEVOA.cienciaPor }, 'névoa');
    setTimeout(() => aviso(`🌫️ ${fmtKm2(km2)} sem névoa ontem · +${n * NEVOA.cienciaPor} 🔬`), 200);
  }
}
const fmtKm2 = v => (v < 10 ? v.toFixed(2) : v.toFixed(1)).replace('.', ',') + ' km²';

// ---- Desenho: uma camada por cima do mapa (e por baixo dos POIs) ----
// Cada célula é 1 pixel numa imagem pequena, que se estica para o ecrã com suavização:
// assim as margens da névoa ficam macias e o telemóvel desenha depressa.
let nevoaCanvas = null, nevoaPeq = null, nevoaPendente = false;
function iniciarNevoa() {
  mapa.createPane('nevoa');
  const pane = mapa.getPane('nevoa'); pane.style.zIndex = 390; pane.style.pointerEvents = 'none';
  nevoaCanvas = L.DomUtil.create('canvas', '', pane); nevoaPeq = document.createElement('canvas');
  mapa.on('moveend zoomend resize viewreset', desenharNevoa);
  mapa.on('zoomstart', () => { nevoaCanvas.style.visibility = 'hidden'; });
  if (!P.nevoa) semearNevoa();
  revelarSempre(); desenharNevoa(); verPins();
  setInterval(desenharNevoa, 60000);   // a névoa branca vai crescendo
}
function nevoaMudou() {
  if (nevoaPendente || !nevoaCanvas) return;
  nevoaPendente = true;
  setTimeout(() => { nevoaPendente = false; desenharNevoa(); verPins(); }, 500);
}
function desenharNevoa() {
  if (!nevoaCanvas || !mapa || !mapa._loaded) return;
  const tam = mapa.getSize(), W = tam.x * 2, H = tam.y * 2;   // o dobro do ecrã: ao arrastar o mapa não se vê a margem
  L.DomUtil.setPosition(nevoaCanvas, mapa.containerPointToLayerPoint([-tam.x / 2, -tam.y / 2]));
  if (nevoaCanvas.width !== W || nevoaCanvas.height !== H) { nevoaCanvas.width = W; nevoaCanvas.height = H; nevoaCanvas.style.width = W + 'px'; nevoaCanvas.style.height = H + 'px'; }
  nevoaCanvas.style.visibility = '';
  const ctx = nevoaCanvas.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const nw = mapa.containerPointToLatLng([-tam.x / 2, -tam.y / 2]), se = mapa.containerPointToLatLng([tam.x * 1.5, tam.y * 1.5]);
  const [i0, j0] = celulaDe(se.lat, nw.lng), [i1, j1] = celulaDe(nw.lat, se.lng);
  const ni = i1 - i0 + 1, nj = j1 - j0 + 1;
  const E = NEVOA.escura;
  if (ni * nj > 1.2e6) { ctx.fillStyle = `rgba(${E[0]},${E[1]},${E[2]},${E[3] / 255})`; ctx.fillRect(0, 0, W, H); return; }   // muito longe: só a escura
  nevoaPeq.width = nj; nevoaPeq.height = ni;
  const pctx = nevoaPeq.getContext('2d'), img = pctx.createImageData(nj, ni), d = img.data;
  for (let p = 0; p < d.length; p += 4) { d[p] = E[0]; d[p + 1] = E[1]; d[p + 2] = E[2]; d[p + 3] = E[3]; }
  const h = horaJogo(), B = NEVOA.branca, rampa = NEVOA.diasBranca * 24 - NEVOA.horasLimpo;
  for (const k in P.nevoa) {
    const c = k.indexOf(','), i = +k.slice(0, c), j = +k.slice(c + 1);
    if (i < i0 || i > i1 || j < j0 || j > j1) continue;
    const idade = h - P.nevoa[k], p = ((i1 - i) * nj + (j - j0)) * 4;
    d[p] = B[0]; d[p + 1] = B[1]; d[p + 2] = B[2];
    d[p + 3] = idade <= NEVOA.horasLimpo ? 0 : Math.round(Math.min(1, (idade - NEVOA.horasLimpo) / rampa) * NEVOA.brancaMax);
  }
  pctx.putImageData(img, 0, 0);
  const a = mapa.latLngToContainerPoint([(i1 + 1) * N_DLAT, j0 * N_DLNG]), b = mapa.latLngToContainerPoint([i0 * N_DLAT, (j1 + 1) * N_DLNG]);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(nevoaPeq, a.x + tam.x / 2, a.y + tam.y / 2, b.x - a.x, b.y - a.y);
}
