// Ler o plano de mobilização em PDF (o que sai do AutoCAD) e montar o plano:
// cada carreta com o número, o conjunto transportador, a carga, o peso e a
// rota (origem e destino da folha). O PDF fica só no navegador: nada é enviado.

import { abrirPdf, linhasDaPagina, ErroPdf } from "./pdf.js";
import { glifos, linhas, lerLinha } from "./letras.js";
import { semAcento } from "./util.js";

export { ErroPdf };

const esperar = () => new Promise(r => setTimeout(r, 0));

/** O texto de cada página: linhas com posição (em pt, y para cima). */
export async function textoDasPaginas(bytes, aoAvancar = () => {}) {
  const doc = await abrirPdf(bytes);
  const out = [];
  for (let i = 0; i < doc.paginas.length; i++) {
    aoAvancar(i + 1, doc.paginas.length);
    await esperar();
    const p = await linhasDaPagina(doc, doc.paginas[i]);
    const ls = [];
    for (const l of linhas(glifos(p.tracos))) {
      if (l.altura < 1.5 || l.altura > 40) continue;
      const r = lerLinha(l);
      const t = r.texto.replace(/\s+/g, " ").trim();
      if (!t || r.duvidas > l.glifos.length * 0.3) continue;
      ls.push({ t, x0: l.x0, x1: l.x1, y0: l.y0, y1: l.y0 + l.altura, H: l.altura });
    }
    out.push({ numero: i + 1, linhas: ls });
  }
  return out;
}

// ── o plano a partir do texto ────────────────────────────────────────────────

const chave = s => semAcento(s).toUpperCase();
const meio = l => (l.y0 + l.y1) / 2;

const ROTULOS = {
  conj: /^CONJ\.?\s*TRANSP(ORTADOR)?\.?\s*:?\s*/,
  peso: /^PESO\s*TOTAL(\s*DA\s*CARGA)?\.?\s*:?\s*/,
  itens: /^(TOTAL|QTD\.?)\s*DE\s*ITENS\.?\s*:?\s*/,
  medida: /^(COMP|LARG|ALT)\.?\s*:/,
  origem: /^ORIGEM\s*:?\s*/,
  destino: /^DESTINO\s*:?\s*/,
  equipamento: /^EQUIPAMENTO\s*:?\s*/,
  configuracao: /^CONFIGURACAO\s*:?\s*/,
  cliente: /^CLIENTE\s*:?\s*/,
  obra: /^OBRA\s*:?\s*/,
  site: /^SITE(\s*\/\s*AREA)?\s*:?\s*/,
  titulo: /^TITULO\s*:?\s*/,
  obs: /^OBS\.?\s*:?\s*/,
  projeto: /^N[º°O]?\.?\s*(DO\s*)?PROJETO\s*:?\s*/,
  outros: /^(DESENHO|PROJETO|REVISAO|APROVACAO|CREA|ESCALA|PAGINA|FORMATO|UNIDADE)\b/,
};
const ehRotulo = l => Object.values(ROTULOS).some(re => re.test(chave(l.t)));

/** O valor de um rótulo: o que vem depois dele na mesma linha, ou a linha à direita. */
function valor(ls, rot, re) {
  const m = re.exec(chave(rot.t));
  const resto = rot.t.slice(m ? m[0].length : 0).replace(/^[\s:.]+/, "").trim();
  if (resto) return resto;
  let melhor = null, nota = Infinity;
  for (const l of ls) {
    if (l === rot || l.x0 < rot.x1 - 1 || l.x0 - rot.x1 > 260 || ehRotulo(l)) continue;
    const H = Math.max(l.H, rot.H), dy = Math.abs(meio(l) - meio(rot));
    if (dy > H * 1.4) continue;
    const n = dy / H + (l.x0 - rot.x1) / 100;
    if (n < nota) { nota = n; melhor = l; }
  }
  return melhor ? melhor.t : "";
}

/** O valor que fica embaixo do rótulo (o número do projeto, no carimbo). */
function valorAbaixo(ls, rot) {
  let melhor = null, dist = Infinity;
  for (const l of ls) {
    if (l === rot || l.y1 > rot.y0 + 0.5 || Math.abs(l.x0 - rot.x0) > 40 || ehRotulo(l)) continue;
    const d = rot.y0 - l.y1;
    if (d < rot.H * 3 && d < dist) { dist = d; melhor = l; }
  }
  return melhor ? melhor.t : "";
}

function achar(ls, re) { return ls.find(l => re.test(chave(l.t))) || null; }
function campoDe(paginas, nome) {
  for (const p of paginas) {
    const rot = achar(p.linhas, ROTULOS[nome]);
    if (!rot) continue;
    const v = nome === "projeto" ? valor(p.linhas, rot, ROTULOS[nome]) || valorAbaixo(p.linhas, rot) : valor(p.linhas, rot, ROTULOS[nome]);
    if (v) return v;
  }
  return "";
}

const numero = s => {
  const m = /(\d+(?:[.,]\d+)?)/.exec(String(s ?? ""));
  return m ? Number(m[1].replace(",", ".")) : null;
};

const PARTICULAS = new Set(["de", "da", "do", "das", "dos", "e", "d"]);
/** "SÃO BENTO DO NORTE–RN" → "São Bento do Norte, RN". */
export function cidade(s) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  const m = /^(.*?)\s*[-–/,]\s*([A-Za-z]{2})\.?$/.exec(t);
  const nome = (m ? m[1] : t).toLowerCase().split(" ").filter(Boolean)
    .map((w, i) => i && PARTICULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return m ? `${nome}, ${m[2].toUpperCase()}` : nome;
}

/** "SEÇÃO INTERMEDIÁRIA W 7.0m" → "Seção intermediária W 7,0m". */
export function frase(s) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim().split(" ").map(w => {
    if (/\d/.test(w)) return w.replace(/(\d)\.(\d)/g, "$1,$2");
    if (/^[A-Z]$/.test(w)) return w;
    return w.toLowerCase();
  }).join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** O nome com letras: "M0B" → "MOB" (no carimbo o 0 e o O se confundem). */
function codigo(s) {
  return String(s ?? "").replace(/\s+/g, "").split(/([-_./])/).map(p =>
    /[A-Z]/.test(p) && /\d/.test(p) && !/^\d+[A-Z]?$/.test(p) ? p.replace(/(?<=[A-Z])0|0(?=[A-Z])/g, "O") : p).join("");
}

const pesoBr = n => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "01 - 02 x LASTRO CENTRAL TIPO 1 (5.50t);" → { qtd: 2, desc, peso: 5.5 } */
export function lerItem(t) {
  let s = t.replace(/^\s*\d{1,2}\s*[-–]\s*/, "").trim();
  const q = /^(\d{1,3})\s*[xX]\s*/.exec(s);
  const qtd = q ? Number(q[1]) : 1;
  if (q) s = s.slice(q[0].length);
  s = s.replace(/[\s.;,]+$/, "");
  const p = /\(\s*(\d+(?:[.,]\d+)?)\s*(t|ton|kg)\s*\)$/i.exec(s);
  let peso = null;
  if (p) {
    peso = Number(p[1].replace(",", "."));
    if (/kg/i.test(p[2])) peso /= 1000;
    s = s.slice(0, p.index).trim();
  }
  return { qtd, desc: s, peso };
}
const ehItem = t => /^\s*\d{1,2}\s*[-–]\s*\d{1,3}\s*[xX]/.test(t) || /^\s*\d{1,3}\s*[xX]\s+\S/.test(t);

/** As carretas de uma página. */
function carretasDaPagina(p) {
  const ls = p.linhas;
  const conjs = ls.filter(l => ROTULOS.conj.test(chave(l.t))).sort((a, b) => meio(b) - meio(a));
  if (!conjs.length) return [];
  const rotOrigem = achar(ls, ROTULOS.origem), rotDestino = achar(ls, ROTULOS.destino);
  const origem = rotOrigem ? cidade(valor(ls, rotOrigem, ROTULOS.origem)) : "";
  const destino = rotDestino ? cidade(valor(ls, rotDestino, ROTULOS.destino)) : "";
  // o fim da tabela: o carimbo (origem/destino) ou o pé da página
  const piso = Math.max(rotOrigem ? meio(rotOrigem) + rotOrigem.H : 0, rotDestino ? meio(rotDestino) + rotDestino.H : 0);
  const out = [];
  conjs.forEach((cj, i) => {
    const H = cj.H;
    const topo = meio(cj) + H * 0.6;
    const fundo = i + 1 < conjs.length ? meio(conjs[i + 1]) + H * 0.6 : piso;
    const noBloco = l => meio(l) <= topo && meio(l) > fundo;
    const bloco = ls.filter(l => noBloco(l) && l.x0 >= cj.x0 - 3).sort((a, b) => meio(b) - meio(a) || a.x0 - b.x0);
    const conjunto = valor(ls, cj, ROTULOS.conj);
    const rotPeso = bloco.find(l => ROTULOS.peso.test(chave(l.t)));
    const pesoTotal = rotPeso ? numero(valor(ls, rotPeso, ROTULOS.peso)) : null;
    // o número grande da carreta, à esquerda da tabela, na altura do conjunto
    // (número de um algarismo só costuma ser pedaço de desenho)
    const nums = ls.filter(l => /^\d{1,3}$/.test(l.t) && l.H >= H * 1.6 && l.x1 <= cj.x0 && meio(l) <= topo + H * 2 && meio(l) > fundo)
      .sort((a, b) => (a.t.length > 1 ? 0 : 1) - (b.t.length > 1 ? 0 : 1) || Math.abs(meio(a) - meio(cj)) - Math.abs(meio(b) - meio(cj)));
    // os itens da carga (e as linhas que continuam um item comprido)
    const itens = [];
    let ult = null;
    for (const l of bloco) {
      if (ehItem(l.t)) { ult = l; itens.push(l.t); continue; }
      if (ult && !ehRotulo(l) && Math.abs(l.x0 - ult.x0) < H * 4 && meio(ult) - meio(l) < H * 2.6 && !/^[\d.,]+\s*(t|mm)?$/i.test(l.t)) {
        itens[itens.length - 1] += " " + l.t;
        ult = l;
        continue;
      }
      ult = null;
    }
    const lidos = itens.map(lerItem);
    const soma = lidos.every(x => x.peso != null) && lidos.length ? Math.round(lidos.reduce((s, x) => s + x.qtd * x.peso, 0) * 100) / 100 : null;
    out.push({
      numero: nums.length ? Number(nums[0].t) : null,
      conjunto: frase(conjunto),
      origem, destino,
      peso: pesoTotal ?? soma,
      soma,
      carga: lidos.map(x => `${x.qtd}x ${frase(x.desc)}` + (x.peso != null ? ` (${pesoBr(x.peso)} t)` : "")).join("\n"),
      itens: lidos.length,
      pagina: p.numero,
    });
  });
  return out;
}

/** Junta tudo: { plano, carretas, avisos }. */
export function montarPlano(paginas, nomeArquivo = "") {
  const carretas = paginas.flatMap(carretasDaPagina);
  const avisos = [];
  // número: o do PDF; se faltar (ou repetir), o próximo livre
  const usados = new Set();
  for (const c of carretas) {
    if (c.numero != null && !usados.has(c.numero)) usados.add(c.numero);
    else c.numero = null;
  }
  let prox = 1;
  for (const c of carretas) {
    if (c.numero != null) continue;
    while (usados.has(prox)) prox++;
    c.numero = prox;
    usados.add(prox);
    c.semNumero = true;
  }
  for (const c of carretas) {
    const n = String(c.numero).padStart(2, "0");
    const falta = [!c.conjunto && "o conjunto", !c.origem && "a origem", !c.destino && "o destino", c.peso == null && "o peso", !c.carga && "a carga"].filter(Boolean);
    if (falta.length) avisos.push(`Carreta ${n}: não achei ${falta.join(", ").replace(/, ([^,]*)$/, " e $1")} (página ${c.pagina}).`);
    if (c.semNumero) avisos.push(`Carreta ${n}: o número não estava legível; confira (página ${c.pagina}).`);
    if (c.soma != null && c.peso != null && Math.abs(c.soma - c.peso) > 0.005)
      avisos.push(`Carreta ${n}: a soma dos itens dá ${pesoBr(c.soma)} t, mas o peso total no PDF é ${pesoBr(c.peso)} t (ficou o total).`);
  }
  carretas.sort((a, b) => a.numero - b.numero);

  const projeto = codigo(campoDe(paginas, "projeto"));
  const titulo = campoDe(paginas, "titulo");
  const obra = campoDe(paginas, "obra"), site = campoDe(paginas, "site");
  const obs = campoDe(paginas, "obs"), config = campoDe(paginas, "configuracao");
  const d = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(obs);
  const data = d ? `${d[3].length === 2 ? "20" + d[3] : d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : "";
  const arquivo = String(nomeArquivo).replace(/\.pdf$/i, "");
  const plano = {
    nome: [projeto || arquivo, titulo && `(${frase(titulo).toLowerCase()})`].filter(Boolean).join(" ") || "Plano do PDF",
    equipamento: campoDe(paginas, "equipamento").replace(/–/g, "-"),
    cliente: cidade(campoDe(paginas, "cliente")),
    obra: [frase(obra), site && cidade(site)].filter(Boolean).join(" — "),
    data,
    obs: [`Lido do PDF ${nomeArquivo || ""}`.trim() + ".", config && `Configuração: ${config}.`, obs && `Obs. do PDF: ${obs}`]
      .filter(Boolean).join(" "),
  };
  return { plano, carretas, avisos };
}

/** Do arquivo ao plano. */
export async function lerPlanoPdf(bytes, nomeArquivo, aoAvancar) {
  const paginas = await textoDasPaginas(bytes, aoAvancar);
  return { ...montarPlano(paginas, nomeArquivo), paginas: paginas.length };
}
