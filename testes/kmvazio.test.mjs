// O Controle de KM vazio, sem navegador: node --test testes/*.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as D from "../js/dados.js";
import * as K from "../js/kmvazio.js";
import { lerArquivo } from "../js/excel.js";
import { brData, hoje } from "../js/util.js";

test("da planilha à tabela: o título em cima sai, o cabeçalho é a primeira linha cheia", async () => {
  const abas = await lerArquivo(new Uint8Array(readFileSync(new URL("./arquivos/km-vazio-exemplo.xlsx", import.meta.url))), "x.xlsx");
  const t = K.daAba(abas[0].linhas);
  assert.deepEqual(t.colunas, ["Data", "Frota", "Motorista", "Origem", "Destino", "KM Vazio", "Observação"]);
  assert.equal(t.linhas.length, 3, "as três viagens; a linha do total fica de fora");
  assert.equal(t.totais, 1);
  assert.equal(K.daAba([["Data", "KM"], ["01/11", "10"], ["", "Totalizador X"], ["Soma", "10"], ["SUBTOTAL", "10"]]).linhas.length, 2,
    "\"Totalizador\" não é linha de total");
  assert.deepEqual(t.linhas[0], ["03/11/2026", "617", "José Ávila", "Mossoró/RN", "Natal/RN", "278,5", "retorno sem carga"]);
  assert.equal(K.daAba([[], [""]]), null, "aba vazia");
  // coluna sem nome: com dados vira "Coluna N", sem nada sai
  const s = K.daAba([["A", "", "B", ""], ["1", "x", "2", ""]]);
  assert.deepEqual(s.colunas, ["A", "Coluna 2", "B"]);
  assert.deepEqual(s.linhas, [["1", "x", "2"]]);
});

test("criar, editar, nova linha com a data de hoje, excluir e desfazer", () => {
  D.apagarTudo();
  const t = K.criar({ arquivo: "km.xlsx", aba: "Nov", colunas: ["Data", "Frota", "Motorista", "Origem", "Destino", "KM vazio", "Observação"],
    linhas: [["03/11/2026", "617", "Zé", "", "", "278,5", ""]] });
  assert.equal(K.tabela(), t);
  K.editar(t.linhas[0].id, 5, " 300 ");
  assert.equal(t.linhas[0].c[5], "300");
  const nova = K.novaLinha();
  assert.equal(nova.c[0], brData(hoje()), "a coluna Data já vem com hoje");
  assert.equal(t.linhas.length, 2);
  const guardada = K.excluirLinha(t.linhas[0].id);
  assert.equal(t.linhas.length, 1);
  K.devolverLinha(guardada);
  assert.equal(t.linhas[0].c[1], "617");
});

test("totais: só as colunas de número que se somam, e a coluna do KM", () => {
  D.apagarTudo();
  const t = K.criar({ colunas: ["Data", "Frota", "KM Vazio", "KM rodado", "Motorista", "Diesel (L)"], linhas: [
    ["03/11/2026", "617", "278,5", "500", "Zé", "80"],
    ["04/11/2026", "620", "1.000", "", "Pedro", "120,5"],
    ["05/11/2026", "433", "", "200 km", "Ana", "não sei"],
  ] });
  const deNumero = K.colunasDeNumero(t);
  assert.deepEqual(deNumero, [false, false, true, true, false, false], "frota e data não somam; diesel tem texto demais");
  assert.equal(K.colunaKm(t, deNumero), 2, "a do KM vazio, antes do KM rodado");
  assert.deepEqual(K.totais(t, t.linhas, deNumero), [null, null, 1278.5, 700, null, null]);
  assert.equal(K.formatar(1278.5), "1.278,5");
  assert.ok(K.casaBusca(t.linhas[1], "pedro 620"));
  assert.ok(!K.casaBusca(t.linhas[1], "ze"));
});

test("a tabela vai no backup e chega no outro aparelho", () => {
  D.apagarTudo();
  const t = K.criar({ arquivo: "km.xlsx", colunas: ["Data", "KM vazio"], linhas: [["03/11/2026", "10"]] });
  const copia = D.backup();

  D.apagarTudo();
  assert.equal(K.tabela(), null);
  assert.equal(D.restaurarBackup(copia).kmVazio, "nova");
  assert.equal(K.tabela().linhas[0].c[1], "10");

  // juntando: a mesma tabela mais nova atualiza; uma tabela diferente não passa por cima
  const maisNova = JSON.parse(copia);
  maisNova.kmvazio.atualizadoEm = "2099-01-01T00:00:00Z";
  maisNova.kmvazio.linhas[0].c[1] = "20";
  assert.equal(D.restaurarBackup(JSON.stringify(maisNova)).kmVazio, "atualizada");
  assert.equal(K.tabela().linhas[0].c[1], "20");
  const outra = JSON.parse(copia);
  outra.kmvazio.id = "outra";
  assert.equal(D.restaurarBackup(JSON.stringify(outra)).kmVazio, "mantida");
  assert.equal(K.tabela().id, t.id);
  assert.equal(D.restaurarBackup(JSON.stringify(outra), true).kmVazio, "nova", "substituindo, entra");

  assert.equal(K.sanear({ colunas: "x" }), null);
  assert.deepEqual(K.sanear({ colunas: ["A", ""], linhas: [{ c: ["1"] }, "lixo"] }).linhas.map(l => l.c), [["1", ""]]);
});

test("a coluna de KM soma mesmo vazia; origem e destino são achados pelo nome", () => {
  D.apagarTudo();
  const t = K.criar({ colunas: K.COLUNAS_PADRAO, linhas: [["01/12/2026", "332/763", "P4", "John Kennedy", "", "", "Fortaleza/CE", "Joao Camara/RN", "", "", "", ""]] });
  const deNumero = K.colunasDeNumero(t);
  assert.equal(K.colunaKm(t, deNumero), K.COLUNAS_PADRAO.indexOf("KM vazio"), "não a de R$/km nem a de valor");
  assert.deepEqual(K.colunasDaRota(t), { origem: 6, destino: 7 });
  assert.deepEqual(K.colunasDoValor(t), { tipo: 2, porKm: 9, valor: 10 });
  assert.equal(deNumero[9], false, "R$/km não se soma");
  assert.equal(deNumero[10], true, "o valor em R$ se soma");
  assert.deepEqual(K.colunasDaRota({ colunas: ["Data", "KM"] }), { origem: -1, destino: -1 });
});

test("colunas: acrescentar, renomear, excluir; a tabela feita aqui ganha Operação e Projeto", () => {
  D.apagarTudo();
  // uma tabela feita aqui antes de 01/12, sem Operação e Projeto
  const antiga = { arquivo: "", colunas: ["Data", "Frota", "Motorista", "Origem", "Destino", "KM vazio", "Observação"],
    linhas: [{ id: "a", c: ["30/11/2026", "332/763", "John Kennedy", "Fortaleza/CE", "Joao Camara/RN", "", ""] }] };
  const t = K.completar(K.sanear(antiga));
  assert.deepEqual(t.colunas, K.COLUNAS_PADRAO, "Operação, Projeto, o tipo e os valores, cada um no seu lugar");
  assert.deepEqual(t.linhas[0].c, ["30/11/2026", "332/763", "", "John Kennedy", "", "", "Fortaleza/CE", "Joao Camara/RN", "", "", "", ""]);
  assert.deepEqual(K.completar(t).colunas, t.colunas, "não acrescenta duas vezes");
  const importada = K.sanear({ arquivo: "km.xlsx", colunas: ["Data", "KM"], linhas: [] });
  assert.deepEqual(K.completar(importada).colunas, ["Data", "KM"], "a planilha carregada fica como veio");

  K.criar({ colunas: ["Data", "KM"], linhas: [["01/12/2026", "10"]] });
  assert.equal(K.adicionarColuna("Placa", 0), 1, "depois de Data");
  assert.deepEqual(K.tabela().colunas, ["Data", "Placa", "KM"]);
  assert.deepEqual(K.tabela().linhas[0].c, ["01/12/2026", "", "10"]);
  assert.equal(K.adicionarColuna("placa"), -1, "nome repetido");
  assert.equal(K.adicionarColuna("Obs"), 3, "sem posição: no fim");
  assert.ok(K.renomearColuna(1, "Placa do cavalo"));
  assert.ok(!K.renomearColuna(1, "KM"), "não repete nome");
  assert.ok(K.excluirColuna(1));
  assert.deepEqual(K.tabela().colunas, ["Data", "KM", "Obs"]);
  assert.deepEqual(K.tabela().linhas[0].c, ["01/12/2026", "10", ""]);
  assert.deepEqual(K.sugestoesDaColuna(K.tabela(), 0), ["01/12/2026"]);
});

test("filtrar o controle: frota, mês e tipo do conjunto, pelo que a tabela tem", () => {
  D.apagarTudo();
  const t = K.criar({ arquivo: "", aba: "KM", colunas: ["Data", "Frota", "Tipo de conjunto", "KM vazio", "R$/km vazio", "Valor KM vazio (R$)"],
    linhas: [
      ["03/11/2026", "617", "P4", "278,5", "", ""],
      ["28/11/2026 14:30", "F-0617", "cs", "120", "", ""],
      ["2026-12-02", "F620", "CS", "300", "", ""],
      ["5/12/26", "", "", "10", "", ""],
      ["sem data", "620", "P4", "", "", ""],
    ] });
  assert.deepEqual(["617", "F617", "F-0617", " f-617 ", "Bitrem 1"].map(K.frotaDaCelula), ["F-617", "F-617", "F-617", "F-617", "BITREM 1"]);
  assert.deepEqual(["03/11/2026", "3/1/26", "2026-12-02", "31/13/2026", "12/2026", "", "03/11/20261"].map(K.mesDaCelula),
    ["2026-11", "2026-01", "2026-12", "", "", "", ""]);
  const f = K.filtrosDaTabela(t);
  assert.deepEqual([f.frota.col, f.mes.col, f.tipo.col], [1, 0, 2]);
  assert.deepEqual(f.frota.opcoes, ["F-617", "F-620"]);
  assert.deepEqual(f.mes.opcoes, ["2026-12", "2026-11"], "do mais novo ao mais velho");
  assert.deepEqual(f.tipo.opcoes, ["CS", "P4"]);
  const linhas = escolha => t.linhas.filter(l => K.passaFiltros(l, f, escolha)).map(l => t.linhas.indexOf(l));
  assert.deepEqual(linhas({}), [0, 1, 2, 3, 4]);
  assert.deepEqual(linhas({ frota: "F-617" }), [0, 1]);
  assert.deepEqual(linhas({ mes: "2026-12" }), [2, 3]);
  assert.deepEqual(linhas({ tipo: "CS" }), [1, 2]);
  assert.deepEqual(linhas({ frota: "F-620", tipo: "P4" }), [4]);
  assert.deepEqual(linhas({ frota: "F-617", mes: "2026-12" }), []);
  const sem = K.filtrosDaTabela(K.criar({ arquivo: "", aba: "x", colunas: ["Motorista", "KM"], linhas: [["Zé", "10"]] }));
  assert.deepEqual([sem.frota.col, sem.mes.col, sem.tipo.col], [-1, -1, -1]);
  assert.ok(K.passaFiltros(K.tabela().linhas[0], sem, { frota: "F-617" }), "sem a coluna, o filtro não conta");
  D.apagarTudo();
});
