// Das linhas de uma página às linhas de texto: junta os riscos em letras e as
// letras em linhas, e reconhece cada letra comparando com o desenho da fonte
// do AutoCAD (fonte-cad.js).

import { FONTE } from "./fonte-cad.js";

const MAIOR_RISCO = 14;   // pt: risco maior que isso não é letra (é tabela, desenho)

function caixa(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/** Junta os riscos seguidos que se sobrepõem na horizontal: cada grupo é uma letra. */
export function glifos(tracos) {
  const out = [];
  let g = null;
  for (const t of tracos) {
    if (t.cheio) continue;   // letra preenchida é fonte TrueType (as notas), não a do CAD
    const b = caixa(t.pts);
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (w > MAIOR_RISCO || h > MAIOR_RISCO || (w < 0.02 && h < 0.02)) { if (g) out.push(g); g = null; continue; }
    if (g && g.camada === t.camada && b.x0 <= g.x1 + 0.05 && b.x1 >= g.x0 - 0.05) {
      const alt = Math.max(g.y1 - g.y0, h, 0.5);
      if (b.y0 <= g.y1 + alt * 0.9 && b.y1 >= g.y0 - alt * 0.9) {
        g.tracos.push(t.pts);
        g.x0 = Math.min(g.x0, b.x0); g.x1 = Math.max(g.x1, b.x1);
        g.y0 = Math.min(g.y0, b.y0); g.y1 = Math.max(g.y1, b.y1);
        // o risco que atravessa da letra anterior até esta junta as duas (o "H":
        // perna, perna, e a barra no meio)
        const ant = out.at(-1);
        if (ant && ant.camada === g.camada && b.x0 <= ant.x1 + 0.05 && b.x1 >= ant.x0 - 0.05 &&
            b.y0 <= ant.y1 && b.y1 >= ant.y0) {
          out.pop();
          ant.tracos.push(...g.tracos);
          ant.x0 = Math.min(ant.x0, g.x0); ant.x1 = Math.max(ant.x1, g.x1);
          ant.y0 = Math.min(ant.y0, g.y0); ant.y1 = Math.max(ant.y1, g.y1);
          g = ant;
        }
        continue;
      }
    }
    if (g) out.push(g);
    g = { camada: t.camada, tracos: [t.pts], ...b };
  }
  if (g) out.push(g);
  return out;
}

const mediana = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** As letras seguidas, da esquerda para a direita, na mesma altura, viram linhas. */
export function linhas(gs) {
  const out = [];
  let l = null;
  const fechar = () => { if (l) out.push(l); l = null; };
  for (const g of gs) {
    if (l) {
      const ult = l.glifos.at(-1);
      const alt = Math.max(l.y1 - l.y0, 0.5);
      const meio = (g.y0 + g.y1) / 2;
      // os dois pontos do ":" (e o acento) caem um em cima do outro: é a mesma letra;
      // e o til vem em pedacinhos quase encostados
      const miudo = x => Math.max(x.x1 - x.x0, x.y1 - x.y0) < alt * 0.3;
      const sobre = g.x0 < ult.x1 - 0.05 && g.x1 > ult.x0 + 0.05;
      const pedaco = miudo(g) && miudo(ult) && g.x0 - ult.x1 < alt * 0.1 && g.x1 > ult.x0;
      if (g.camada === l.camada && (sobre || pedaco) &&
          meio >= l.y0 - alt * 0.6 && meio <= l.y1 + alt * 0.6 && Math.max(g.y1, ult.y1) - Math.min(g.y0, ult.y0) <= alt * 1.8) {
        ult.tracos.push(...g.tracos);
        ult.x0 = Math.min(ult.x0, g.x0); ult.x1 = Math.max(ult.x1, g.x1);
        ult.y0 = Math.min(ult.y0, g.y0); ult.y1 = Math.max(ult.y1, g.y1);
        l.x1 = Math.max(l.x1, g.x1);
        continue;
      }
      const junto = g.camada === l.camada && g.x0 >= ult.x1 - 0.3 && g.x0 - ult.x1 <= alt * 3.2 &&
        meio >= l.y0 - alt * 0.45 && meio <= l.y1 + alt * 0.45 && (g.y1 - g.y0) <= alt * 1.6;
      if (!junto) fechar();
    }
    if (!l) l = { camada: g.camada, glifos: [], x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1 };
    l.glifos.push(g);
    l.x1 = Math.max(l.x1, g.x1);
    // a faixa da linha: a das letras "normais" (sem contar acento, ponto e parêntese)
    const maxH = Math.max(...l.glifos.map(x => x.y1 - x.y0));
    const grandes = l.glifos.filter(x => x.y1 - x.y0 >= maxH * 0.5);
    const med = mediana(grandes.map(x => x.y1 - x.y0));
    const normais = grandes.filter(x => x.y1 - x.y0 >= med * 0.85 && x.y1 - x.y0 <= med * 1.15);
    l.y0 = mediana(normais.map(x => x.y0));
    l.y1 = mediana(normais.map(x => x.y1));
  }
  fechar();
  for (const x of out) {
    x.altura = Math.max(x.y1 - x.y0, 0.3);
    x.base = x.y0;
  }
  return out;
}

// ── reconhecer uma letra ─────────────────────────────────────────────────────
// Tudo em unidades da altura da letra maiúscula (H), com a origem no canto
// esquerdo da linha de base. Cada letra vira uma nuvem de pontos ao longo dos
// riscos; a distância entre duas letras é a média das distâncias de cada
// ponto de uma ao risco mais próximo da outra (nos dois sentidos).

const PASSO = 0.06;
const CEL = 0.05, GX = 33, GY = 41, OY = -0.5;   // nós da grade: u ∈ [0, 1.6], v ∈ [-0.5, 1.5]

/** Os riscos de uma letra em unidades de H. */
export function normalizar(g, base, H) {
  return g.tracos.map(pts => {
    const out = [];
    for (let i = 0; i < pts.length; i += 2) out.push(+((pts[i] - g.x0) / H).toFixed(3), +((pts[i + 1] - base) / H).toFixed(3));
    return out;
  });
}

function pontos(tracos) {
  const out = [];
  for (const pts of tracos) {
    if (pts.length === 2) { out.push(pts[0], pts[1]); continue; }
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const x0 = pts[i], y0 = pts[i + 1], x1 = pts[i + 2], y1 = pts[i + 3];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / PASSO));
      for (let k = 0; k < n; k++) out.push(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n);
    }
    out.push(pts.at(-2), pts.at(-1));
  }
  return out;
}

function distSeg(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x0) * dx + (py - y0) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
}

/** Distância de cada nó da grade até o risco mais próximo. */
function campo(tracos) {
  const d = new Float32Array(GX * GY).fill(9);
  const R = 0.3;
  for (const pts of tracos) {
    const segs = pts.length === 2 ? [[pts[0], pts[1], pts[0], pts[1]]] : [];
    for (let i = 0; i + 3 < pts.length; i += 2) segs.push([pts[i], pts[i + 1], pts[i + 2], pts[i + 3]]);
    for (const [x0, y0, x1, y1] of segs) {
      const ax = Math.max(0, Math.floor((Math.min(x0, x1) - R) / CEL)), bx = Math.min(GX - 1, Math.ceil((Math.max(x0, x1) + R) / CEL));
      const ay = Math.max(0, Math.floor((Math.min(y0, y1) - R - OY) / CEL)), by = Math.min(GY - 1, Math.ceil((Math.max(y0, y1) + R - OY) / CEL));
      for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
        const dd = distSeg(x * CEL, y * CEL + OY, x0, y0, x1, y1);
        if (dd < d[y * GX + x]) d[y * GX + x] = dd;
      }
    }
  }
  for (let k = 0; k < 2; k++) {
    for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
      const i = y * GX + x;
      if (x) d[i] = Math.min(d[i], d[i - 1] + CEL);
      if (y) d[i] = Math.min(d[i], d[i - GX] + CEL);
    }
    for (let y = GY - 1; y >= 0; y--) for (let x = GX - 1; x >= 0; x--) {
      const i = y * GX + x;
      if (x < GX - 1) d[i] = Math.min(d[i], d[i + 1] + CEL);
      if (y < GY - 1) d[i] = Math.min(d[i], d[i + GX] + CEL);
    }
  }
  return d;
}

/** Média da distância dos pontos até o risco (interpolando na grade). */
function media(d, pts) {
  let s = 0;
  const n = pts.length / 2;
  for (let i = 0; i < pts.length; i += 2) {
    const fx = pts[i] / CEL, fy = (pts[i + 1] - OY) / CEL;
    if (fx < 0 || fy < 0 || fx >= GX - 1 || fy >= GY - 1) { s += 1; continue; }
    const x = Math.floor(fx), y = Math.floor(fy), ax = fx - x, ay = fy - y, k = y * GX + x;
    s += (d[k] * (1 - ax) + d[k + 1] * ax) * (1 - ay) + (d[k + GX] * (1 - ax) + d[k + GX + 1] * ax) * ay;
  }
  return n ? s / n : 9;
}

export function preparar(tracos) {
  const pts = pontos(tracos);
  let x1 = 0, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { pts, campo: campo(tracos), larg: x1, y0, y1 };
}

export const distancia = (a, b) => (media(a.campo, b.pts) + media(b.campo, a.pts)) / 2;

let modelos = null;
function osModelos() {
  if (!modelos) modelos = FONTE.map(([letra, tracos]) => ({ letra, ...preparar(tracos) }));
  return modelos;
}

/** A letra mais parecida e a distância (em H; abaixo de ~0,04 é a mesma). */
const vistos = new Map();   // a mesma letra se repete muito: guarda o resultado pelo desenho
export function reconhecer(tracosNorm) {
  const k = JSON.stringify(tracosNorm);
  if (vistos.has(k)) return vistos.get(k);
  if (vistos.size > 50000) vistos.clear();
  const r = reconhecerSemGuardar(tracosNorm);
  vistos.set(k, r);
  return r;
}

function reconhecerSemGuardar(tracosNorm) {
  const c = preparar(tracosNorm);
  let melhor = null, dist = Infinity;
  for (const m of osModelos()) {
    if (Math.abs(m.larg - c.larg) > 0.25 || Math.abs(m.y0 - c.y0) > 0.25 || Math.abs(m.y1 - c.y1) > 0.25) continue;
    const d = distancia(m, c);
    if (d < dist) { dist = d; melhor = m.letra; }
  }
  return { letra: melhor, dist };
}

/** O texto de uma linha (espaços pelas distâncias entre as letras). */
export function lerLinha(l, limite = 0.08) {
  let texto = "", duvidas = 0, ant = null;
  for (const g of l.glifos) {
    if (ant && g.x0 - ant.x1 > l.altura * 0.75) texto += " ";
    const r = reconhecer(normalizar(g, l.base, l.altura));
    if (r.letra && r.dist <= limite) texto += r.letra;
    else { texto += "?"; duvidas++; }
    ant = g;
  }
  return { texto: texto.replace(/''/g, '"'), duvidas };
}
