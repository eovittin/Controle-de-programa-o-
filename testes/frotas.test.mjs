// A relação de frotas, sem navegador: node --test testes/
// Os bens, as placas e os nomes daqui são inventados.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "../js/frotas.js";
import * as D from "../js/dados.js";
import { banco } from "../js/armazem.js";
import { lerArquivo, montarZip } from "../js/excel.js";

const NBSP = "\u00a0";

/** Uma planilha como a da operação: relação geral, cavalos, implementos e
 *  homem × frota (com as listas de escolha ao lado). */
const planilha = () => [
  { nome: "Relação Geral", linhas: [
    ["Filial", "Status", "ATRELADO", "Bem", "Ação", "Placa", "Nome do Bem", "Metragem", "Em posse", "Categoria", "Contrato de Arrendamento", ""],
    ["01 - Matriz", "Operacional", "", "900", "Seguir para Natal/RN", "AAA1A11", "CAVALO TRATOR ", "N/A", "CASA", "Particular MKE ", "N/A", ""],
    ["01 - Matriz", "Operacional", "SIM", "0150", "", "BBB2B22", "CARRETA CARGA SECA", "14 METROS", "CASA", "Aluguel", "OK ", ""],
    ["04 - Filial", "Inoperante", "", "901", "", "CCC3C33", "CAVALO TRATOR C/ MUNCK", "N/A", "UNIDADE NORTE", "Aluguel", NBSP + "NÃO está cadastrado", ""],
    ["04 - Filial", "Operacional", "", "1040", "", "DDD4D44", "CARRETA PRANCHA 04 EIXOS", "12 METROS", "CASA", "Aluguel", "OK", ""],
    ["", "", "", "", "", "", "", "", "", "", "", ""],
  ] },
  { nome: "Relação de Cavalos", linhas: [
    ["Filial", "Status", "Bem", "PLACA ", "Nome do Bem", "Modelo", "CMT", "CtaCont", "DescConta", "EM POSSE", "Homem Frota", "Categoria", "CONTRATO DE ARREDAMENTO "],
    ["04 - Filial", "Operacional", "900", "AAA1A11", "CAVALO TRATOR ", "MARCA X 540 6X4T", "80", "0000000000000", "CASA", "SIM", "SIM", "Particular MKE ", "N/A"],
    ["04 - Filial", "Operacional", "901", "CCC3C33", "CAVALO TRATOR C/ MUNCK", "MARCA Y 440", "", "0000000000000", "CASA", "SIM", "NÃO", "Aluguel", " NÃO está cadastrado"],
  ] },
  { nome: "Relação de Implementos", linhas: [
    ["Filial", "Status", "Bem", "PLACA ", "Nome do Bem", "CtaCont", "Metragem", "Locker", "Categoria", "CONTRATO DE ARREDAMENTO "],
    ["01 - Matriz", "040009", "0150", "BBB2B22", "CARRETA CARGA SECA", "0000000000000", "14 METROS", "SIM", "Aluguel", "OK "],
    ["04 - Filial", "", "1040", "DDD4D44", "CARRETA PRANCHA 04", "0000000000000", "12 METROS", "NÃO", "Aluguel", "OK"],
  ] },
  { nome: "HOMEM x FROTA", linhas: [
    ["NOME", "FUNÇÃO", "FROTA", "MODELO", "CARRETA 1", "CARRETA 2", "CARRETA 3", "CAVALOS", "IMPLEMENTOS", "", ""],
    ["MOTORISTA UM", "MOTORISTA CARRETEIRO LT", "900", "MARCA X 540 6X4T", "150", "1040", "", "900", "0150"],
    ["", "MOTORISTA CARRETEIRO LS", "901", "MARCA Y 440", "", "", "", "901", "1040"],
    ["", "", "", "", "", "", "", "", "1041"],
  ] },
  { nome: "Notas", linhas: [["só um texto solto"]] },
];

const carregar = () => F.daPlanilha(planilha(), "relacao.xlsx", "2026-12-25T12:00:00.000Z");

test("planilha: as abas reconhecidas, limpas e na ordem", () => {
  const { relacao, deFora } = carregar();
  assert.deepEqual(deFora, ["Notas"], "aba sem tabela fica de fora");
  assert.deepEqual(relacao.abas.map(a => a.tipo), ["geral", "cavalos", "implementos", "motoristas"]);
  const [geral, cavalos, implementos, mot] = relacao.abas;
  assert.equal(geral.linhas.length, 4, "a linha vazia sai");
  assert.deepEqual(geral.linhas[2].slice(-2), ["Aluguel", "NÃO está cadastrado"], "sem o espaço duro nem o espaço sobrando");
  assert.deepEqual(cavalos.colunas.map(c => c.titulo),
    ["Filial", "Status", "Bem", "Placa", "Nome do Bem", "Modelo", "CMT", "DescConta", "Em posse", "Homem Frota", "Categoria", "Contrato de arredamento"],
    "a conta zerada sai; os títulos em maiúsculas ficam legíveis");
  assert.ok(!implementos.colunas.some(c => c.id === "ctacont"));
  assert.deepEqual(mot.colunas.map(c => c.id), ["nome", "funcao", "frota", "modelo", "carreta 1", "carreta 2"],
    "a carreta 3 vazia e as listas de cavalos e implementos saem");
  assert.equal(mot.linhas.length, 2, "a linha que só tinha a lista de implementos sai");
  assert.ok(F.temBens(relacao));
  assert.ok(!F.temBens(F.daPlanilha([{ nome: "Notas", linhas: [["a", "b"], ["1", "2"]] }], "x.xlsx").relacao));
});

test("planilha: aba de nome diferente é reconhecida pelo cabeçalho", () => {
  const abas = planilha();
  abas[1].nome = "Folha2";
  abas[2].nome = "Folha3";
  abas[3].nome = "Folha4";
  abas[0].linhas.unshift(["RELAÇÃO DE FROTAS — DEZEMBRO"], []);
  const { relacao } = F.daPlanilha(abas, "x.xlsx");
  assert.deepEqual(relacao.abas.map(a => [a.nome, a.tipo]),
    [["Relação Geral", "geral"], ["Folha2", "cavalos"], ["Folha3", "implementos"], ["Folha4", "motoristas"]]);
  assert.equal(relacao.abas[0].linhas.length, 4, "o título acima do cabeçalho não atrapalha");
});

test("os números do alto vêm da relação geral", () => {
  const n = F.numeros(carregar().relacao);
  assert.equal(n.bens, 4);
  assert.equal(n.cavalos, 2);
  assert.equal(n.implementos, 2);
  assert.deepEqual(n.categorias, [["Aluguel", 3], ["Particular MKE", 1]]);
  assert.equal(n.pendentes, 1);
  assert.equal(n.fora, 1);
  assert.deepEqual(n.onde, [["UNIDADE NORTE", 1]]);
  assert.equal(n.inoperantes, 1);
  assert.equal(n.comAcao, 1);
  assert.equal(n.frotas, 2);
  assert.equal(n.motoristas, 1);
  assert.equal(n.semMotorista, 1);
});

test("filtros, busca e ordem", () => {
  const [geral, cavalos, , mot] = carregar().relacao.abas;
  const passa = (aba, id) => aba.linhas.filter(F.filtros(aba).find(f => f.id === id).passa).map(l => l[F.colunaDoBem(aba)]);
  assert.deepEqual(F.filtros(geral).map(f => f.id), ["todos", "pendente", "fora", "inoperante", "acao", "cat:aluguel", "cat:particular mke"]);
  assert.deepEqual(passa(geral, "pendente"), ["901"]);
  assert.deepEqual(passa(geral, "fora"), ["901"]);
  assert.deepEqual(passa(geral, "acao"), ["900"]);
  assert.ok(!F.filtros(cavalos).some(f => f.id === "fora"), "em posse SIM/NÃO não é unidade");
  assert.deepEqual(passa(mot, "semMotorista"), ["901"]);
  assert.deepEqual(F.ordenar(geral, geral.linhas).map(l => l[3]), ["0150", "900", "901", "1040"], "o 0150 é o 150");
  const busca = t => geral.linhas.filter(l => F.casaBusca(l, t, l[3])).map(l => l[3]);
  assert.deepEqual(busca("ccc3c33"), ["901"]);
  assert.deepEqual(busca("CCC-3C33"), ["901"]);
  assert.deepEqual(busca("F-1040"), ["1040"]);
  assert.deepEqual(busca("F-90"), ["900", "901"], "a frota pelo começo do número");
  assert.deepEqual(busca("F-150"), ["0150"], "o zero da frente não conta");
  assert.deepEqual(busca("F-4"), [], "a placa com 4 no meio não é a frota 4");
  assert.deepEqual(busca("4"), ["0150", "901", "1040"], "o número sozinho acha em qualquer coluna (o 14 METROS também)");
  assert.deepEqual(busca("nao esta cadastrado"), ["901"]);
});

test("as colunas que o site pinta", () => {
  const [geral, , , mot] = carregar().relacao.abas;
  assert.deepEqual(geral.colunas.map((_, j) => F.papel(geral, j)),
    ["", "status", "", "bem", "acao", "placa", "", "", "posse", "categoria", "contrato"]);
  assert.deepEqual(mot.colunas.map((_, j) => F.papel(mot, j)), ["motorista", "", "bem", "", "carreta", "carreta"]);
  assert.equal(F.contrato(" NÃO está cadastrado"), "pendente");
  assert.equal(F.contrato("OK "), "ok");
  assert.equal(F.contrato("N/A"), "na");
});

test("ficha do cavalo: os campos de todas as abas, o motorista e as carretas", () => {
  const rel = carregar().relacao;
  const f = F.ficha(rel, "F-900");
  assert.equal(f.bem, "900");
  assert.deepEqual(f.abas, ["Relação Geral", "Relação de Cavalos"]);
  const campo = t => f.campos.filter(c => c.titulo === t).map(c => c.valor);
  assert.deepEqual(campo("Placa"), ["AAA1A11"], "o que se repete aparece uma vez");
  assert.deepEqual(campo("Contrato de Arrendamento"), ["N/A"]);
  assert.deepEqual(campo("Contrato de arredamento"), [], "o contrato da outra aba, com o mesmo valor, não repete");
  assert.deepEqual(campo("Filial (Relação de Cavalos)"), ["04 - Filial"], "o que discorda vem com o nome da aba");
  assert.deepEqual(campo("Modelo"), ["MARCA X 540 6X4T"]);
  assert.deepEqual(f.dirige, [{ frota: "900", motorista: "MOTORISTA UM", funcao: "MOTORISTA CARRETEIRO LT", carretas: ["150", "1040"] }]);
  assert.deepEqual(f.puxa, []);
  const c = F.resumoDoBem(rel, "150");
  assert.deepEqual([c.achou, c.placa, c.nome, c.metragem, c.categoria, c.contrato], [true, "BBB2B22", "CARRETA CARGA SECA", "14 METROS", "Aluguel", "OK"]);
});

test("ficha da carreta: quem puxa; e o bem que não está na planilha", () => {
  const rel = carregar().relacao;
  const f = F.ficha(rel, "150");
  assert.equal(f.bem, "0150", "o bem como está na planilha");
  assert.deepEqual(f.puxa.map(c => [c.frota, c.motorista]), [["900", "MOTORISTA UM"]]);
  assert.ok(f.campos.some(c => c.titulo === "Locker" && c.valor === "SIM"));
  assert.ok(f.campos.some(c => c.titulo === "Status (Relação de Implementos)" && c.valor === "040009"));
  const nada = F.ficha(rel, "777");
  assert.deepEqual([nada.campos, nada.dirige, nada.puxa, nada.abas], [[], [], [], []]);
  assert.equal(F.resumoDoBem(rel, "777").achou, false);
});

test("guardar, backup e restaurar: a relação vai e volta; a mais velha não troca a nova", () => {
  D.apagarTudo();
  assert.equal(F.relacao(), null);
  const rel = carregar().relacao;
  F.guardar(rel);
  const backup = D.backup();
  assert.ok(JSON.parse(backup).frotas, "o backup leva a relação");
  D.apagarTudo();
  assert.equal(F.relacao(), null, "apagar tudo tira a relação");
  assert.equal(D.restaurarBackup(backup).frotas, "nova");
  assert.deepEqual(F.relacao(), rel);

  const velho = JSON.parse(backup);
  velho.frotas.em = "2026-11-01T00:00:00.000Z";
  velho.frotas.arquivo = "velha.xlsx";
  assert.equal(D.restaurarBackup(JSON.stringify(velho)).frotas, "", "juntar: a de agora é mais nova, fica");
  assert.equal(F.relacao().arquivo, "relacao.xlsx");
  assert.equal(D.restaurarBackup(JSON.stringify(velho), true).frotas, "atualizada", "substituir troca");
  assert.equal(F.relacao().arquivo, "velha.xlsx");

  const novo = JSON.parse(backup);
  novo.frotas.em = "2027-01-02T00:00:00.000Z";
  assert.equal(D.restaurarBackup(JSON.stringify(novo)).frotas, "atualizada", "a do backup é mais nova: troca");

  F.remover();
  assert.equal(banco.frotas, null);
  D.apagarTudo();
});

test("homem × frota: os cavalos, implementos e motoristas disponíveis", () => {
  const rel = carregar().relacao;
  const [geral, , , mot] = rel.abas;
  // um cavalo e uma carreta sem conjunto, e dois motoristas sem frota rodando
  geral.linhas.push(["01 - Matriz", "Operacional", "", "902", "", "EEE5E55", "CAVALO TRATOR", "N/A", "CASA", "Aluguel", "OK"]);
  geral.linhas.push(["01 - Matriz", "Operacional", "", "1050", "", "FFF6F66", "CARRETA EXTENSIVA", "20 METROS", "UNIDADE NORTE", "Aluguel", "OK"]);
  mot.linhas.push(["MOTORISTA DOIS", "MOTORISTA CARRETEIRO", "", "", "", ""]);
  mot.linhas.push(["MOTORISTA TRES", "MOTORISTA CARRETEIRO", "901", "", "", ""]);
  const d = F.disponiveis(rel);
  assert.deepEqual(d.cavalos.map(c => [c.bem, c.placa, c.posse]), [["902", "EEE5E55", ""]], "o 900 tem motorista; o 901 está inoperante");
  assert.deepEqual(d.implementos.map(c => [c.bem, c.posse]), [["1050", "UNIDADE NORTE"]], "as carretas do 900 (150 e 1040) estão atreladas");
  assert.deepEqual(d.inoperantes.map(c => [c.bem, c.cavalo]), [["901", true]]);
  assert.deepEqual(d.motoristas.map(m => [m.nome, m.motivo]), [["MOTORISTA DOIS", "sem frota"], ["MOTORISTA TRES", "frota inoperante"]]);

  // sem as abas de bens: os cavalos livres são as frotas sem motorista
  const so = { ...rel, abas: [rel.abas[3]] };
  assert.deepEqual(F.disponiveis(so).cavalos.map(c => c.bem), ["901"]);
  assert.equal(F.disponiveis({ ...rel, abas: rel.abas.slice(0, 3) }), null, "sem o homem × frota, não sabe");
});

test("editar a relação: células, linhas e colunas, com desfazer", () => {
  D.apagarTudo();
  const rel = carregar().relacao;
  F.guardar(rel);
  const iMot = 3, mot = F.relacao().abas[iMot];
  assert.deepEqual(F.ondeEsta(F.relacao(), "F-150"), [{ i: 0, r: 1 }, { i: 2, r: 0 }], "o bem nas abas de bens");
  assert.deepEqual(F.ondeEsta(F.relacao(), "901"), [{ i: 0, r: 2 }, { i: 1, r: 1 }, { i: 3, r: 1 }], "e no homem × frota, pela frota");

  assert.ok(F.editarCelula(iMot, 1, F.coluna(mot, "nome"), "  MOTORISTA NOVO "));
  assert.equal(mot.linhas[1][0], "MOTORISTA NOVO");
  assert.ok(F.relacao().editadaEm, "fica marcada como mexida aqui");

  const { j } = F.novaColuna(iMot, "Telefone");
  assert.equal(j, 6);
  assert.deepEqual(mot.colunas[j], { titulo: "Telefone", id: "telefone" });
  assert.ok(mot.linhas.every(l => l.length === 7 && l[6] === ""), "vazia em todas as linhas");
  assert.equal(F.novaColuna(iMot, "telefone").j, 7);
  assert.equal(mot.colunas[7].id, "telefone 2", "o mesmo nome não repete o id");
  assert.deepEqual(F.novaColuna(iMot, "  "), { erro: "Escreva o nome da coluna." });

  F.renomearColuna(iMot, 7, "Escala");
  assert.deepEqual(mot.colunas[7], { titulo: "Escala", id: "escala" });
  F.renomearColuna(iMot, F.colunaDoBem(mot), "Nº da frota");
  assert.equal(mot.colunas[2].id, "frota", "a coluna da frota muda o título, mas o site continua achando");
  assert.equal(F.colunaDoBem(mot), 2);

  assert.match(F.excluirColuna(iMot, 2).erro, /não sai/);
  F.editarCelula(iMot, 0, 7, "12x36");
  const saiu = F.excluirColuna(iMot, 7);
  assert.equal(mot.colunas.length, 7);
  F.devolverColuna(saiu);
  assert.equal(mot.linhas[0][7], "12x36", "desfazer devolve a coluna com os valores");

  const r = F.novaLinha(iMot, ["MOTORISTA QUATRO", "", "", "", "", ""]);
  assert.equal(r, 2);
  assert.equal(mot.linhas[2].length, 8, "a linha nova tem todas as colunas");
  assert.deepEqual(F.conferirLinha(mot, ["", "MOTORISTA", ""]), { linha: "Escreva o nome do motorista ou a frota." });
  assert.deepEqual(F.conferirLinha(F.relacao().abas[0], ["", "", "", ""]), { linha: "Escreva o bem." });
  assert.deepEqual(F.conferirLinha(mot, ["", "", "905"]), {});
  const tirada = F.excluirLinha(iMot, 0);
  assert.equal(mot.linhas.length, 2);
  F.devolverLinha(tirada);
  assert.equal(mot.linhas[0][0], "MOTORISTA UM", "desfazer devolve no mesmo lugar");

  F.editarLinha(0, 0, ["01 - Matriz", "Operacional", "", "900", "", "AAA1A11", "CAVALO TRATOR", "N/A", "CASA", "Aluguel", "OK", "a mais"]);
  assert.equal(F.relacao().abas[0].linhas[0].length, F.relacao().abas[0].colunas.length, "o que passa das colunas não entra");

  // a relação mexida aqui é mais nova que a da planilha carregada antes
  const backup = JSON.parse(D.backup());
  assert.ok(backup.frotas.editadaEm);
  const planilhaVelha = carregar().relacao;
  F.guardar(planilhaVelha);
  assert.equal(D.restaurarBackup(JSON.stringify(backup)).frotas, "atualizada", "a editada (no backup) troca a sem edição");
  assert.equal(F.relacao().abas[3].colunas.length, 8);
  D.apagarTudo();
});

test("sanear: o que não é relação não entra", () => {
  assert.equal(F.sanear(null), null);
  assert.equal(F.sanear({ abas: "x" }), null);
  assert.equal(F.sanear({ abas: [{ nome: "x", colunas: [], linhas: [] }] }), null);
  const r = F.sanear({ arquivo: "a.xlsx", em: "não é data", abas: [
    { nome: "Geral", tipo: "inventado", colunas: [{ titulo: "Bem", id: "bem" }], linhas: [["1", "a mais"], "não é linha", [""], [7]] }] });
  assert.equal(r.em, new Date(0).toISOString());
  assert.equal(r.abas[0].tipo, "outra");
  assert.deepEqual(r.abas[0].linhas, [["1"], ["7"]]);
});

test("planilha com formatação até a última linha do Excel: só as linhas com valor", async () => {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const vazias = Array.from({ length: 2000 }, (_, i) => `<row r="${1048576 - 1999 + i}" spans="3:13"><c r="C${1048576 - 1999 + i}" s="4"/><c r="D${1048576 - 1999 + i}" s="5"/></row>`).join("");
  const bytes = await montarZip([
    ["_rels/.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="Cavalos" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", `<worksheet ${NS}><sheetData>` +
      `<row r="1"><c r="A1" t="inlineStr"><is><t>Bem</t></is></c><c r="B1" t="inlineStr"><is><t>Placa</t></is></c></row>` +
      `<row r="2"><c r="A2"><v>900</v></c><c r="B2" t="inlineStr"><is><t>AAA1A11</t></is></c></row>` +
      `<row r="3" s="4"><c r="A3" s="4"/></row>` +
      `<row r="4"><c r="A4"><v>901</v></c></row>` + vazias +
      `</sheetData></worksheet>`],
  ]);
  const [aba] = await lerArquivo(bytes, "x.xlsx");
  assert.deepEqual(aba.linhas, [["Bem", "Placa"], ["900", "AAA1A11"], [], ["901"]]);
});
