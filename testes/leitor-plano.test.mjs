// Ler o plano em PDF. Os planos de verdade são confidenciais e ficam fora do
// repositório: aqui o teste monta um PDF fictício do mesmo jeito que o AutoCAD
// faz (o texto desenhado em riscos, com a fonte romans) e lê de volta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { FONTE } from "../js/fonte-cad.js";
import { lerPlanoPdf, montarPlano, cidade, frase, lerItem } from "../js/leitor-plano.js";
import { acharTipo } from "../js/precos.js";

// ── um PDF fictício ──────────────────────────────────────────────────────────

const S = 0.12;   // o AutoCAD escreve em 1/0.12 de ponto e põe "0.12 0 0 0.12 2 2 cm"
const fmt = v => (v / S).toFixed(1);

/** O texto em riscos a partir de (x, y), altura H; devolve [conteúdo, x do fim]. */
function riscar(texto, x, y, H) {
  let out = "";
  for (const ch of texto) {
    if (ch === " ") { x += H * 0.9; continue; }
    const modelo = FONTE.find(([l]) => l === ch);
    assert.ok(modelo, `a fonte não tem "${ch}"`);
    let larg = 0;
    for (const pts of modelo[1]) {
      for (let i = 0; i < pts.length; i += 2) {
        larg = Math.max(larg, pts[i]);
        out += `${fmt(x + pts[i] * H - 2)} ${fmt(y + pts[i + 1] * H - 2)} ${i ? "l" : "m"}\n`;
      }
      if (pts.length === 2) out += `${fmt(x + pts[0] * H - 2)} ${fmt(y + pts[1] * H - 2)} l\n`;
      out += "S\n";
    }
    x += larg * H + H * 0.3;
  }
  return [out, x];
}

/** Rótulo e valor na mesma linha (o valor é outro texto, à direita). */
function par(rotulo, valor, x, y, H = 4.6) {
  const [a, fim] = riscar(rotulo, x, y, H);
  return a + riscar(valor, fim + H * 1.2, y, H)[0];
}

function carreta(num, conj, itens, peso, topo) {
  let s = riscar(num, 74, topo - 4, 10.4)[0];
  s += par("CONJ. TRANSP.:", conj, 328, topo);
  s += par("COMP.:", "16600mm", 328, topo - 14);
  itens.forEach((it, i) => { s += riscar(it, 329, topo - 28 - i * 8.6, 4.6)[0]; });
  s += par("TOTAL DE ITENS.:", String(itens.length).padStart(2, "0"), 328, topo - 94);
  s += par("PESO TOTAL DA CARGA:", peso, 440, topo - 94);
  // uma linha da tabela, comprida: não é letra
  s += `${fmt(320)} ${fmt(topo - 100)} m ${fmt(575)} ${fmt(topo - 100)} l S\n`;
  return s;
}

function carimbo(origem, destino) {
  let s = par("ORIGEM:", origem, 74, 173, 4.2) + par("DESTINO:", destino, 216, 173, 4.2);
  s += par("EQUIPAMENTO:", "LR 1000 FROTA-100", 74, 160, 4.3);
  // no carimbo o valor é maior e fica um pouco abaixo do rótulo
  const [cli, fimCli] = riscar("CLIENTE:", 296, 147, 5.6);
  const [obra, fimObra] = riscar("OBRA:", 296, 124, 5.6);
  s += cli + riscar("EMPRESA TESTE", fimCli + 30, 139, 10)[0];
  s += obra + riscar("PARQUE EÓLICO", fimObra + 4, 118, 9.4)[0];
  s += riscar("Nº PROJETO :", 296, 40, 5.6)[0] + riscar("XX-TESTE-001", 298, 30, 3.8)[0];
  s += par("OBS.:", "05/03/27 - EMISSÃO INICIAL.", 358, 186, 4.2);
  return s;
}

function montarPdf(conteudos) {
  const objs = [null, null];
  const kids = [];
  for (const c of conteudos) {
    const z = deflateSync(Buffer.from(`q ${S} 0 0 ${S} 2 2 cm\n0.5 w\n${c}Q\n`, "latin1"));
    objs.push(Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`), z, Buffer.from("\nendstream")]));
    const conteudo = objs.length;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${conteudo} 0 R /Resources << >> >>`);
    kids.push(objs.length);
  }
  objs[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const partes = [Buffer.from("%PDF-1.4\n")];
  const pos = [];
  let n = partes[0].length;
  objs.forEach((o, i) => {
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(o) ? o : Buffer.from(o, "latin1"), Buffer.from("\nendobj\n")]);
    pos.push(n);
    n += b.length;
    partes.push(b);
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + pos.map(p => `${String(p).padStart(10, "0")} 00000 n \n`).join("") +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${n}\n%%EOF\n`;
  partes.push(Buffer.from(xref));
  return new Uint8Array(Buffer.concat(partes));
}

const PDF = montarPdf([
  carreta("01", "CAVALO MECÂNICO + CARGA SECA 12m 3 EIXOS",
    ["01 - 02 x BLOCO DE CONCRETO (5.00t);", "02 - 01 x CAIXA DE FERRAMENTAS (0.50t)."], "10.50t", 800) +
  carreta("02", "CAVALO MECÂNICO + PRANCHA RETA 14m 4 EIXOS", ["01 - 01 x GANCHO PRINCIPAL (12.00t)."], "12.00t", 690) +
  carimbo("MOSSORÓ-RN", "NATAL-RN"),
  carreta("03", "CAVALO MECÂNICO + PRANCHA RETA 12m 4 + DOLLY", ["01 - 01 X CHASSI (40.00t)."], "41.00t", 800) +
  carimbo("NATAL-RN", "FORTALEZA-CE"),
]);

test("lê o plano fictício: carretas, rotas, pesos e o carimbo", async () => {
  const passos = [];
  const r = await lerPlanoPdf(PDF, "XX-TESTE-001.pdf", (i, n) => passos.push(`${i}/${n}`));
  assert.deepEqual(passos, ["1/2", "2/2"]);
  assert.equal(r.paginas, 2);
  assert.deepEqual(r.carretas.map(c => [c.numero, c.conjunto, c.origem, c.destino, c.peso, c.carga]), [
    [1, "Cavalo mecânico + carga seca 12m 3 eixos", "Mossoró, RN", "Natal, RN", 10.5,
      "2x Bloco de concreto (5,00 t)\n1x Caixa de ferramentas (0,50 t)"],
    [2, "Cavalo mecânico + prancha reta 14m 4 eixos", "Mossoró, RN", "Natal, RN", 12, "1x Gancho principal (12,00 t)"],
    [3, "Cavalo mecânico + prancha reta 12m 4 + dolly", "Natal, RN", "Fortaleza, CE", 41, "1x Chassi (40,00 t)"],
  ]);
  assert.equal(r.plano.nome, "XX-TESTE-001");
  assert.equal(r.plano.equipamento, "LR 1000 FROTA-100");
  assert.equal(r.plano.cliente, "Empresa Teste");
  assert.equal(r.plano.obra, "Parque eólico");
  assert.equal(r.plano.data, "2027-03-05");
  // o total do PDF manda; a diferença vira aviso
  assert.deepEqual(r.avisos, ["Carreta 03: a soma dos itens dá 40,00 t, mas o peso total no PDF é 41,00 t (ficou o total)."]);
  // os conjuntos lidos acham o tipo da Tabela de preços
  assert.deepEqual(r.carretas.map(c => acharTipo(c.conjunto)?.codigo), ["CS", "P4", "P4+DOLLY"]);
});

test("PDF que não é plano: nenhuma carreta; arquivo que não é PDF: erro", async () => {
  const vazio = await lerPlanoPdf(montarPdf([riscar("RELATÓRIO MENSAL", 100, 700, 6)[0]]), "x.pdf");
  assert.equal(vazio.carretas.length, 0);
  await assert.rejects(lerPlanoPdf(new TextEncoder().encode("não sou um PDF"), "x.pdf"), { name: "ErroPdf" });
});

test("carreta sem número legível ganha o próximo livre, com aviso", () => {
  const l = (t, x0, y0, H = 4.6) => ({ t, x0, x1: x0 + t.length * H * 0.55, y0, y1: y0 + H, H });
  const pag = { numero: 1, linhas: [
    l("CONJ. TRANSP.:", 328, 800), l("CARGA SECA", 384, 800), l("01 - 01 x PEÇA (2.00t).", 329, 780),
    l("CONJ. TRANSP.:", 328, 700), l("CARGA SECA", 384, 700), l("01 - 01 x OUTRA PEÇA (3.00t).", 329, 680),
    l("07", 74, 796, 10.4),
  ] };
  const r = montarPlano([pag], "plano.pdf");
  assert.deepEqual(r.carretas.map(c => [c.numero, c.peso, c.carga]), [[1, 3, "1x Outra peça (3,00 t)"], [7, 2, "1x Peça (2,00 t)"]]);
  assert.equal(r.plano.nome, "plano");
  assert.ok(r.avisos.some(a => /Carreta 01: o número não estava legível/.test(a)));
  assert.ok(r.avisos.includes("Carreta 01: não achei a origem e o destino (página 1)."));
});

test("cidade, frase e item", () => {
  assert.equal(cidade("SÃO BENTO DO NORTE–RN"), "São Bento do Norte, RN");
  assert.equal(cidade("JOÃO CÂMARA-RN"), "João Câmara, RN");
  assert.equal(cidade("IPOJUCA - PE"), "Ipojuca, PE");
  assert.equal(frase("SEÇÃO INTERMEDIÁRIA W 7.0m"), "Seção intermediária W 7,0m");
  assert.equal(frase("CAVALO MECÂNICO + CARGA SECA 18m 3 EIXOS"), "Cavalo mecânico + carga seca 18m 3 eixos");
  assert.deepEqual(lerItem("01 - 02 x LASTRO CENTRAL TIPO 1 (5.50t);"), { qtd: 2, desc: "LASTRO CENTRAL TIPO 1", peso: 5.5 });
  assert.deepEqual(lerItem("02 – 01X CARRO DE MONTAGEM (0.50t)."), { qtd: 1, desc: "CARRO DE MONTAGEM", peso: 0.5 });
  assert.deepEqual(lerItem("03 - 1 x CABO DE AÇO (850kg)"), { qtd: 1, desc: "CABO DE AÇO", peso: 0.85 });
  assert.deepEqual(lerItem("01 - 04 x CINTAS"), { qtd: 4, desc: "CINTAS", peso: null });
});
