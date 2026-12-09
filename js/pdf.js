// Ler um PDF no navegador, só o que o site precisa: as páginas e o desenho de
// cada uma em linhas (as polilinhas, com a camada do CAD em que estão).
//
// Os planos de mobilização saem do AutoCAD, e lá o texto não é texto: cada
// letra é desenhada com riscos (fonte SHX). Por isso aqui interessam as
// linhas, e quem transforma os riscos em letras é o leitor-plano.js.
//
// Sem biblioteca de fora: o PDF é texto com objetos numerados, e o conteúdo
// das páginas vem comprimido em zlib, que o navegador já sabe abrir.

export class ErroPdf extends Error { constructor(m) { super(m); this.name = "ErroPdf"; } }

const BRANCO = new Set([0x20, 0x0a, 0x0d, 0x09, 0x0c, 0x00]);
const DELIM = new Set([...'()<>[]{}/%'].map(c => c.charCodeAt(0)));

class Ref { constructor(n) { this.n = n; } }
class Nome { constructor(s) { this.s = s; } toString() { return this.s; } }

/** Lê um objeto PDF a partir de `i` no texto `s`. Devolve [valor, fim]. */
function lerObjeto(s, i) {
  const pular = () => {
    for (;;) {
      while (i < s.length && BRANCO.has(s.charCodeAt(i))) i++;
      if (s[i] === "%") { while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; continue; }
      return;
    }
  };
  const valor = () => {
    pular();
    const c = s[i];
    if (c === "<" && s[i + 1] === "<") {
      i += 2;
      const d = new Map();
      for (;;) {
        pular();
        if (s[i] === ">" && s[i + 1] === ">") { i += 2; return d; }
        if (i >= s.length) throw new ErroPdf("dicionário sem fim");
        const k = valor();
        d.set(String(k), valor());
      }
    }
    if (c === "[") {
      i++;
      const a = [];
      for (;;) {
        pular();
        if (s[i] === "]") { i++; return a; }
        if (i >= s.length) throw new ErroPdf("lista sem fim");
        a.push(valor());
      }
    }
    if (c === "/") {
      let j = i + 1;
      while (j < s.length && !BRANCO.has(s.charCodeAt(j)) && !DELIM.has(s.charCodeAt(j))) j++;
      const nome = s.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      i = j;
      return new Nome(nome);
    }
    if (c === "(") {
      let nivel = 0, out = "";
      i++;
      for (; i < s.length; i++) {
        const ch = s[i];
        if (ch === "\\") {
          const e = s[++i];
          const mapa = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
          if (mapa[e]) out += mapa[e];
          else if (/[0-7]/.test(e)) { let o = e; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; out += String.fromCharCode(parseInt(o, 8)); }
          else if (e === "\r" || e === "\n") { if (e === "\r" && s[i + 1] === "\n") i++; }
          else out += e;
        } else if (ch === "(") { nivel++; out += ch; }
        else if (ch === ")") { if (nivel-- === 0) { i++; return out; } out += ch; }
        else out += ch;
      }
      throw new ErroPdf("texto sem fim");
    }
    if (c === "<") {
      const j = s.indexOf(">", i);
      const hex = s.slice(i + 1, j).replace(/\s+/g, "");
      i = j + 1;
      let out = "";
      for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt((hex.slice(k, k + 2) + "0").slice(0, 2), 16));
      return out;
    }
    // número, referência (12 0 R), true, false, null
    const m = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(s.slice(i, i + 32));
    if (m) {
      i += m[0].length;
      const r = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(s.slice(i, i + 24));
      if (r && /^\d+$/.test(m[0])) { i += r[0].length; return new Ref(Number(m[0])); }
      return Number(m[0]);
    }
    const p = /^[A-Za-z]+/.exec(s.slice(i, i + 16));
    if (p) { i += p[0].length; return p[0] === "true" ? true : p[0] === "false" ? false : null; }
    throw new ErroPdf(`objeto inesperado em ${i}`);
  };
  const v = valor();
  return [v, i];
}

async function inflar(bytes) {
  if (typeof DecompressionStream === "undefined") throw new ErroPdf("Este navegador é antigo demais para ler PDF. Use o Chrome ou o Edge atualizados.");
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  const partes = [];
  const leitor = s.getReader();
  try {
    for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); }
  } catch {
    // zlib cortado no fim (acontece): fica o que deu para abrir
  }
  const total = partes.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

const latin1 = bytes => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return s;
};

/** O PDF aberto: os objetos e as páginas, na ordem. */
export async function abrirPdf(bytes) {
  const s = latin1(bytes);
  if (!s.startsWith("%PDF")) throw new ErroPdf("Esse arquivo não é um PDF.");
  // onde está cada objeto (o último com o mesmo número vale: atualizações no fim)
  const onde = new Map();
  for (const m of s.matchAll(/(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g)) onde.set(Number(m[1]), m.index + m[0].length);
  const cache = new Map();
  const doFluxo = new Map();   // objetos que moram dentro de /ObjStm

  function obj(n) {
    if (n instanceof Ref) n = n.n;
    if (cache.has(n)) return cache.get(n);
    let v = null;
    if (onde.has(n)) {
      const [valor, fim] = lerObjeto(s, onde.get(n));
      v = valor;
      const depois = /^\s*stream(\r\n|\n|\r)/.exec(s.slice(fim, fim + 20));
      if (depois && v instanceof Map) {
        const ini = fim + depois[0].length;
        let len = resolver(v.get("Length"));
        if (typeof len !== "number" || s.slice(ini + len, ini + len + 30).indexOf("endstream") < 0) len = s.indexOf("endstream", ini) - ini;
        v = { dic: v, bruto: bytes.subarray(ini, ini + len) };
      }
    } else if (doFluxo.has(n)) {
      v = doFluxo.get(n);
    }
    cache.set(n, v);
    return v;
  }
  const resolver = v => v instanceof Ref ? obj(v) : v;

  async function dados(fluxo) {
    let filtros = resolver(fluxo.dic.get("Filter"));
    filtros = filtros == null ? [] : Array.isArray(filtros) ? filtros : [filtros];
    let b = fluxo.bruto;
    for (const f of filtros) {
      if (String(f) === "FlateDecode") b = await inflar(b);
      else throw new ErroPdf(`Este PDF usa uma compressão que o site não lê (${f}).`);
    }
    const parm = resolver(fluxo.dic.get("DecodeParms"));
    const pred = parm instanceof Map ? resolver(parm.get("Predictor")) : 1;
    if (pred >= 10) b = semPreditorPng(b, resolver(parm.get("Columns")) || 1);
    return b;
  }

  // objetos comprimidos (PDF 1.5+)
  for (const [n] of onde) {
    const o = obj(n);
    if (o && o.dic && String(o.dic.get("Type")) === "ObjStm") {
      const txt = latin1(await dados(o));
      const qtd = resolver(o.dic.get("N")), primeiro = resolver(o.dic.get("First"));
      const nums = txt.slice(0, primeiro).trim().split(/\s+/).map(Number);
      for (let k = 0; k < qtd; k++) {
        if (!onde.has(nums[2 * k])) doFluxo.set(nums[2 * k], lerObjeto(txt, primeiro + nums[2 * k + 1])[0]);
      }
    }
  }

  // a raiz: no trailer, ou num /XRef, ou o /Catalog
  let raiz = null;
  const trailer = [...s.matchAll(/trailer\s*<</g)].at(-1);
  if (trailer) raiz = resolver(lerObjeto(s, trailer.index + 7)[0].get("Root"));
  if (!raiz) {
    for (const [n] of [...onde, ...doFluxo]) {
      const o = obj(n);
      const d = o?.dic || o;
      if (d instanceof Map && String(d.get("Type")) === "XRef" && d.get("Root")) { raiz = resolver(d.get("Root")); break; }
      if (d instanceof Map && String(d.get("Type")) === "Catalog") { raiz = d; break; }
    }
  }
  if (!(raiz instanceof Map)) throw new ErroPdf("Não achei as páginas deste PDF.");

  // as páginas, com o que herdam do pai (recursos e tamanho)
  const paginas = [];
  const vistos = new Set();
  (function andar(no, herdado) {
    if (!(no instanceof Map) || vistos.has(no)) return;
    vistos.add(no);
    const h = { ...herdado };
    for (const k of ["Resources", "MediaBox"]) if (no.has(k)) h[k] = resolver(no.get(k));
    if (String(no.get("Type")) === "Page" || !no.has("Kids")) { paginas.push({ dic: no, ...h }); return; }
    for (const filho of resolver(no.get("Kids")) || []) andar(resolver(filho), h);
  })(resolver(raiz.get("Pages")), {});

  return { paginas, obj, resolver, dados };
}

function semPreditorPng(b, colunas) {
  const linha = colunas + 1, out = new Uint8Array(Math.floor(b.length / linha) * colunas);
  for (let r = 0; r * linha < b.length; r++) {
    const tipo = b[r * linha];
    for (let c = 0; c < colunas; c++) {
      const x = b[r * linha + 1 + c] || 0, a = c ? out[r * colunas + c - 1] : 0, up = r ? out[(r - 1) * colunas + c] : 0;
      const ul = r && c ? out[(r - 1) * colunas + c - 1] : 0;
      const p = a + up - ul, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - ul);
      out[r * colunas + c] = (x + [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : ul][tipo] || 0) & 255;
    }
  }
  return out;
}

/** Texto de um objeto PDF: em UTF-16 quando começa com FE FF. */
export function textoPdf(v) {
  const s = String(v ?? "");
  if (s.charCodeAt(0) === 0xfe && s.charCodeAt(1) === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < s.length; i += 2) out += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
    return out;
  }
  return s;
}

// ── o desenho de uma página ──────────────────────────────────────────────────

const mult = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];

/** As polilinhas de uma página: [{ camada, pts: [x0, y0, x1, y1, …] }], em
 *  pontos (1/72 de polegada), na ordem em que foram desenhadas. */
export async function linhasDaPagina(doc, pagina) {
  const tracos = [];
  async function interpretar(bytes, recursos, ctmInicial) {
    const props = doc.resolver(recursos?.get?.("Properties"));
    const xobjs = doc.resolver(recursos?.get?.("XObject"));
    const camadaDe = nome => {
      const oc = props instanceof Map ? doc.resolver(props.get(nome)) : null;
      return oc instanceof Map ? textoPdf(doc.resolver(oc.get("Name")) ?? nome) : nome;
    };
    const s = latin1(bytes);
    const re = /\/[^\s/[\]()<>{}%]+|[+-]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+[01*]?|\(|\[|\]|<<|>>|<[0-9A-Fa-f\s]*>|%[^\r\n]*/g;
    let ctm = ctmInicial, pilha = [], camadas = [], nums = [], atual = null, inicio = null, caminho = [];
    // os pedaços do caminho só valem quando ele é pintado (S risca, f preenche, n descarta)
    const fechar = () => { if (atual && atual.length >= 4) caminho.push(atual); atual = null; };
    const pintar = cheio => {
      fechar();
      const camada = camadas.at(-1) ?? "";
      for (const pts of caminho) tracos.push(cheio ? { camada, pts, cheio } : { camada, pts });
      caminho = [];
    };
    const ponto = (x, y) => { atual.push(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]); };
    let m;
    while ((m = re.exec(s))) {
      const t = m[0];
      const c = t.charCodeAt(0);
      if ((c >= 48 && c <= 57) || c === 45 || c === 43 || c === 46) { nums.push(+t); continue; }
      if (c === 47) { nums.push(t); continue; }
      if (t === "(") {   // texto: pula até o ) que fecha
        let nivel = 0, j = re.lastIndex;
        for (; j < s.length; j++) {
          if (s[j] === "\\") { j++; continue; }
          if (s[j] === "(") nivel++;
          else if (s[j] === ")" && nivel-- === 0) break;
        }
        re.lastIndex = j + 1;
        nums.push("");
        continue;
      }
      if (c === 37 || t === "[" || t === "]" || t === "<<" || t === ">>" || c === 60) { continue; }
      switch (t) {
        case "q": pilha.push(ctm); break;
        case "Q": if (pilha.length) ctm = pilha.pop(); break;
        case "cm": if (nums.length >= 6) ctm = mult(nums.slice(-6), ctm); break;
        case "m": fechar(); atual = []; ponto(nums.at(-2), nums.at(-1)); inicio = atual.slice(0, 2); break;
        case "l": if (atual) ponto(nums.at(-2), nums.at(-1)); break;
        case "c": if (atual) ponto(nums.at(-2), nums.at(-1)); break;
        case "v": case "y": if (atual) ponto(nums.at(-2), nums.at(-1)); break;
        case "h": if (atual && inicio) atual.push(inicio[0], inicio[1]); break;
        case "re": {
          fechar();
          const [x, y, w, h] = nums.slice(-4);
          atual = [];
          ponto(x, y); ponto(x + w, y); ponto(x + w, y + h); ponto(x, y + h); ponto(x, y);
          fechar();
          break;
        }
        case "S": case "s": pintar(false); break;
        case "f": case "F": case "f*": case "B": case "B*": case "b": case "b*": pintar(true); break;
        case "n": atual = null; caminho = []; break;
        case "BDC": camadas.push(typeof nums.at(-1) === "string" && nums.at(-1).startsWith("/") ? camadaDe(nums.at(-1).slice(1)) : ""); break;
        case "BMC": camadas.push(camadas.at(-1) ?? ""); break;
        case "EMC": camadas.pop(); break;
        case "Do": {
          const nome = String(nums.at(-1) || "").slice(1);
          const x = xobjs instanceof Map ? doc.resolver(xobjs.get(nome)) : null;
          if (x?.dic && String(x.dic.get("Subtype")) === "Form") {
            atual = null; caminho = [];
            const matriz = doc.resolver(x.dic.get("Matrix")) || [1, 0, 0, 1, 0, 0];
            await interpretar(await doc.dados(x), doc.resolver(x.dic.get("Resources")) || recursos, mult(matriz, ctm));
          }
          break;
        }
        case "ID": {   // imagem no meio do conteúdo: pula até EI
          const fim = s.indexOf("EI", re.lastIndex);
          if (fim > 0) re.lastIndex = fim + 2;
          break;
        }
        default: break;
      }
      nums = [];
    }
  }
  let conteudo = doc.resolver(pagina.dic.get("Contents"));
  conteudo = Array.isArray(conteudo) ? conteudo.map(doc.resolver) : conteudo ? [conteudo] : [];
  const partes = [];
  for (const f of conteudo) if (f?.bruto) partes.push(await doc.dados(f), new Uint8Array([10]));
  const tudo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of partes) { tudo.set(p, o); o += p.length; }
  await interpretar(tudo, pagina.Resources, [1, 0, 0, 1, 0, 0]);
  const caixa = (pagina.MediaBox || [0, 0, 595, 842]).map(Number);
  return { largura: caixa[2] - caixa[0], altura: caixa[3] - caixa[1], tracos };
}
