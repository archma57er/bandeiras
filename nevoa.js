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
// 🍃 Bosque sagrado do clã: a névoa limpa mais à volta de quem anda a pé
const raioPeNevoa = () => NEVOA.raioPe * (1 + ((typeof bonus === 'function' && P) ? (bonus().nevoaRaio || 0) : 0));
// Ao longo de um troço andado
function revelarCaminho(de, para, carro, h) {
  const d = L.latLng(de).distanceTo(para), n = Math.max(1, Math.ceil(d / 40)), r = carro ? NEVOA.raioCarro : raioPeNevoa();
  for (let s = 0; s <= n; s++) { const t = s / n; revelar(de.lat + (para.lat - de.lat) * t, de.lng + (para.lng - de.lng) * t, r, h); }
}
// Casa e torres: sempre limpas (de hora a hora) · onde estás agora: sempre
let nevoaHoraTerr = -1;
function revelarSempre() {
  const h = horaJogo();
  if (h !== nevoaHoraTerr) { nevoaHoraTerr = h; for (const c of circulosTerritorio()) revelar(c.lat, c.lng, c.raio, h); }
  if (posAtual) revelar(posAtual.lat, posAtual.lng, carroAgora ? NEVOA.raioCarro : raioPeNevoa(), h);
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
    const cien = n * (NEVOA.cienciaPor + (bonus().cienciaNevoaExtra || 0));   // 🍃 bosque sagrado: +1 por cada 2 km²
    P.nevoaResto -= n * NEVOA.km2Por; ganhar({ ciencia: cien }, 'névoa');
    setTimeout(() => aviso(`🌫️ ${fmtKm2(km2)} sem névoa ontem · +${cien} 🔬`), 200);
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
  // redesenha quando o mapa pára (e outra vez logo a seguir: no fim de um zoom o Leaflet ainda acerta a posição)
  mapa.on('moveend zoomend resize viewreset', () => { desenharNevoa(); setTimeout(desenharNevoa, 60); });
  // durante a animação do zoom, a névoa estica junto com o mapa (como as camadas do próprio Leaflet)
  mapa.on('zoomanim', e => {
    const s = mapa.getZoomScale(e.zoom), tam = mapa.getSize();
    const off = mapa._latLngToNewLayerPoint(mapa.containerPointToLatLng([-tam.x / 2, -tam.y / 2]), e.zoom, e.center);
    L.DomUtil.setTransform(nevoaCanvas, off, s);
  });
  nevoaCanvas.classList.add('leaflet-zoom-animated');
  if (!P.nevoa) semearNevoa();
  revelarSempre(); desenharNevoa(); verPins();
  setInterval(desenharNevoa, 60000);   // a névoa branca vai crescendo
}
function nevoaMudou() {
  if (nevoaPendente || !nevoaCanvas) return;
  nevoaPendente = true;
  setTimeout(() => { nevoaPendente = false; desenharNevoa(); verPins(); }, 500);
}
// ---- Nuvens: uma textura de "ruído" (fBm) que se repete, presa ao mapa (anda com ele) ----
const RUIDO_T = 256;
const RUIDO = (() => {
  const v = new Float32Array(RUIDO_T * RUIDO_T), rnd = (() => { let s = 1234567; return () => (s = Math.imul(s ^ (s >>> 15), 2246822519) + 374761393 >>> 0) / 4294967296; })();
  let soma = 0;
  for (const [g, peso] of [[4, .5], [8, .25], [16, .14], [32, .07], [64, .04]]) {
    const rede = Array.from({ length: g * g }, rnd), passo = RUIDO_T / g;
    for (let y = 0; y < RUIDO_T; y++) for (let x = 0; x < RUIDO_T; x++) {
      const gx = x / passo, gy = y / passo, x0 = Math.floor(gx), y0 = Math.floor(gy);
      const fx = gx - x0, fy = gy - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const q = (a, b) => rede[(b % g) * g + (a % g)];
      const top = q(x0, y0) + (q(x0 + 1, y0) - q(x0, y0)) * sx, bot = q(x0, y0 + 1) + (q(x0 + 1, y0 + 1) - q(x0, y0 + 1)) * sx;
      v[y * RUIDO_T + x] += (top + (bot - top) * sy) * peso;
    }
    soma += peso;
  }
  let mn = 1, mx = 0; for (let i = 0; i < v.length; i++) { v[i] /= soma; mn = Math.min(mn, v[i]); mx = Math.max(mx, v[i]); }
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - mn) / (mx - mn);   // de 0 a 1
  return v;
})();
// Desenha-se numa imagem mais pequena (1/3), píxel a píxel, e estica-se para o ecrã (as nuvens são macias).
// A máscara (o que já viste e há quanto tempo) decide onde há nuvem; o ruído faz as margens fofas e irregulares,
// os tufos mais claros e a sombra de cada tufo (luz de cima à esquerda).
let nevoaBuf = null;
function desenharNevoa() {
  if (!nevoaCanvas || !mapa || !mapa._loaded) return;
  const tam = mapa.getSize(), W = tam.x * 2, H = tam.y * 2, S = 3;   // o dobro do ecrã: ao arrastar o mapa não se vê a margem
  L.DomUtil.setPosition(nevoaCanvas, mapa.containerPointToLayerPoint([-tam.x / 2, -tam.y / 2]));
  if (nevoaCanvas.width !== W || nevoaCanvas.height !== H) { nevoaCanvas.width = W; nevoaCanvas.height = H; nevoaCanvas.style.width = W + 'px'; nevoaCanvas.style.height = H + 'px'; }
  nevoaCanvas.style.visibility = '';
  const ctx = nevoaCanvas.getContext('2d'); ctx.clearRect(0, 0, W, H);
  const nw = mapa.containerPointToLatLng([-tam.x / 2, -tam.y / 2]), se = mapa.containerPointToLatLng([tam.x * 1.5, tam.y * 1.5]);
  const [i0, j0] = celulaDe(se.lat, nw.lng), [i1, j1] = celulaDe(nw.lat, se.lng);
  const ni = i1 - i0 + 1, nj = j1 - j0 + 1;
  // 1) máscara: 1 píxel por célula · vermelho = névoa escura (nunca visto) · verde = névoa branca (há quanto tempo)
  const longe = ni * nj > 1.2e6;
  if (!longe) {
    nevoaPeq.width = nj; nevoaPeq.height = ni;
    const pctx = nevoaPeq.getContext('2d'), img = pctx.createImageData(nj, ni), d = img.data;
    for (let p = 0; p < d.length; p += 4) { d[p] = 255; d[p + 3] = 255; }
    const h = horaJogo(), rampa = NEVOA.diasBranca * 24 - NEVOA.horasLimpo;
    for (const k in P.nevoa) {
      const c = k.indexOf(','), i = +k.slice(0, c), j = +k.slice(c + 1);
      if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      const idade = h - P.nevoa[k], p = ((i1 - i) * nj + (j - j0)) * 4;
      d[p] = 0; d[p + 1] = idade <= NEVOA.horasLimpo ? 0 : Math.round(Math.min(1, (idade - NEVOA.horasLimpo) / rampa) * 255);
    }
    pctx.putImageData(img, 0, 0);
  }
  // 2) a máscara esticada para a imagem pequena (com suavização: margens macias)
  const Wb = Math.ceil(W / S), Hb = Math.ceil(H / S);
  nevoaBuf = nevoaBuf || document.createElement('canvas');
  if (nevoaBuf.width !== Wb || nevoaBuf.height !== Hb) { nevoaBuf.width = Wb; nevoaBuf.height = Hb; }
  const bctx = nevoaBuf.getContext('2d', { willReadFrequently: true });
  bctx.fillStyle = '#f00'; bctx.fillRect(0, 0, Wb, Hb);
  if (!longe) {
    const a = mapa.latLngToContainerPoint([(i1 + 1) * N_DLAT, j0 * N_DLNG]), b = mapa.latLngToContainerPoint([i0 * N_DLAT, (j1 + 1) * N_DLNG]);
    bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(nevoaPeq, (a.x + tam.x / 2) / S, (a.y + tam.y / 2) / S, (b.x - a.x) / S, (b.y - a.y) / S);
  }
  // 3) nuvens, píxel a píxel
  const img = bctx.getImageData(0, 0, Wb, Hb), d = img.data;
  const o = mapa.project(nw, mapa.getZoom()), ox = Math.round(o.x / S), oy = Math.round(o.y / S), M = RUIDO_T - 1, esc = 5 / S;
  for (let y = 0, p = 0; y < Hb; y++) {
    const ry = Math.floor((oy + y) / esc), ryl = Math.floor((oy + y - 4) / esc);
    for (let x = 0; x < Wb; x++, p += 4) {
      const md = d[p] / 255, mw = d[p + 1] / 255;
      if (md < .02 && mw < .02) { d[p + 3] = 0; continue; }
      const rx = Math.floor((ox + x) / esc), n = RUIDO[(ry & M) * RUIDO_T + (rx & M)];
      const luz = Math.max(-1, Math.min(1, (n - RUIDO[(ryl & M) * RUIDO_T + (Math.floor((ox + x - 4) / esc) & M)]) * 6));   // >0 = lado iluminado do tufo
      let ad = md * 1.6 - (1 - n) * .75; ad = ad < 0 ? 0 : ad > 1 ? 1 : ad;
      let aw = mw * 1.6 - (1 - n) * .75; aw = (aw < 0 ? 0 : aw > 1 ? 1 : aw) * .88;
      // escura: nuvem de tempestade (cinzento-azulado, tufos mais claros) · branca: nuvem de bom tempo
      const td = 20 + n * 55 + luz * 18, tw = 200 + n * 50 + luz * 12;
      const A = ad + aw * (1 - ad);
      if (A <= 0) { d[p + 3] = 0; continue; }
      const kd = ad / A, kw = aw * (1 - ad) / A;
      d[p] = td * kd + tw * kw; d[p + 1] = (td + 5) * kd + (tw + 3) * kw; d[p + 2] = (td + 12) * kd + (tw + 8) * kw;
      d[p + 3] = A * (ad > 0 ? 235 : 225);
    }
  }
  bctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(nevoaBuf, 0, 0, Wb * S, Hb * S);
}
