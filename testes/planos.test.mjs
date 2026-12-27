// O Plano de mobilização e a otimização de carga, sem navegador:
// node --test testes/*.test.mjs
// (dados inventados: lugares e cargas de exemplo)

import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../js/dados.js";
import * as PL from "../js/planos.js";
import * as P from "../js/precos.js";
import { banco } from "../js/armazem.js";

const MOS = "Mossoró, RN", NAT = "Natal, RN", FOR = "Fortaleza, CE";
const CS = "Cavalo mecânico + carga seca 12m 3 eixos";

/** Um plano com duas rotas: três carretas Mossoró → Natal e uma Fortaleza → Natal. */
function planoDeExemplo() {
  D.apagarTudo();
  const p = PL.criarPlano({ nome: "Plano teste", equipamento: "Guindaste 1", data: "2026-12-08" });
  const a = PL.novaCarreta(p.id, { numero: "1", conjunto: CS, origem: MOS, destino: NAT, carga: "Bloco A\nBloco B", peso: "8,00" });
  const b = PL.novaCarreta(p.id, { numero: "2", conjunto: "Prancha reta 14m 4 eixos", origem: MOS, destino: NAT, peso: "15" });
  const c = PL.novaCarreta(p.id, { numero: "3", conjunto: CS, origem: "MOSSORÓ-RN", destino: "natal/rn", peso: "3,5" });
  const d = PL.novaCarreta(p.id, { numero: "4", conjunto: CS, origem: FOR, destino: NAT, peso: "2,3" });
  return { p, a, b, c, d };
}

test("o tipo da tabela de preços sai do conjunto transportador escrito", () => {
  D.apagarTudo();
  const tipo = t => PL.tipoDoConjunto(t)?.codigo ?? null;
  assert.equal(tipo("Cavalo mecânico + carga seca 03 eixos"), "CS", "o exemplo: carga seca = R$ 12/km");
  assert.equal(PL.tipoDoConjunto("CAVALO MECÂNICO + CARGA SECA 03 EIXOS").valorKm, 12);
  assert.equal(tipo("CS 12m 3 eixos"), "CS");
  assert.equal(tipo("Carga seca 18m 3e"), "CS");
  assert.equal(tipo("Prancha reta 14m 4 eixos"), "P4");
  assert.equal(tipo("Prancha reta 12m 3 eixos"), "P3");
  assert.equal(tipo("Prancha reta 12m 4 + dolly"), "P4+DOLLY");
  assert.equal(tipo("Cavalo mecânico + prancha reta 12m 4 eixos + dolly"), "P4+DOLLY");
  assert.equal(tipo("Prancha 04 eixos com dolly"), "P4+DOLLY", "o nome usado nas Mobilizações");
  assert.equal(tipo("Prancha 6 eixos"), "P6");
  assert.equal(tipo("Bitrem"), "BITREM");
  assert.equal(tipo("P5"), "P5", "o próprio código");
  assert.equal(tipo("Linha de eixo"), null, "o que não está na tabela fica sem tipo");
  assert.equal(tipo(""), null);
});

test("a mesma rota escrita de jeitos diferentes é uma rota só", () => {
  assert.equal(PL.chaveRota("São Bento do Norte, RN", "Natal"), PL.chaveRota("SAO BENTO DO NORTE-RN", "natal"));
  const { p } = planoDeExemplo();
  const rs = PL.rotas(p);
  assert.equal(rs.length, 2);
  assert.deepEqual(rs[0].carretas.map(c => c.numero), [1, 2, 3]);
  assert.deepEqual(rs[1].carretas.map(c => c.numero), [4]);
});

test("o valor de cada carreta é o R$/km do conjunto × o KM da rota", () => {
  const { p, a, b, d } = planoDeExemplo();
  let k = PL.contas(p);
  assert.equal(k.linhas.get(a.id).valor, null, "sem KM, sem valor");
  assert.equal(k.total.semValor, 4);
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280, { auto: true });
  PL.definirKm(p.id, PL.chaveRota(FOR, NAT), 520);
  k = PL.contas(p);
  assert.equal(k.linhas.get(a.id).valor, 12 * 280, "carga seca: 12 × 280 = 3.360");
  assert.equal(k.linhas.get(b.id).valor, 24 * 280, "prancha 4 eixos: 24 × 280");
  assert.equal(k.linhas.get(d.id).valor, 12 * 520);
  assert.equal(k.total.valor, 12 * 280 * 2 + 24 * 280 + 12 * 520);
  assert.equal(k.total.peso, 28.8);
  assert.equal(k.total.semValor, 0);
  assert.equal(k.total.economia, 0, "sem otimizar, sem economia");
  assert.equal(k.porRota.get(PL.chaveRota(MOS, NAT)).n, 3);
});

test("otimizar: a carreta que sai vale zero, e a carga soma no peso de quem recebe", () => {
  const { p, a, b, c } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280);
  PL.definirKm(p.id, PL.chaveRota(FOR, NAT), 520);
  assert.equal(PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id }), true);
  const k = PL.contas(p);
  assert.equal(k.linhas.get(c.id).valorOtim, 0);
  assert.equal(k.linhas.get(c.id).economia, 12 * 280);
  assert.deepEqual(k.linhas.get(a.id).recebe.map(x => x.numero), [3]);
  assert.equal(k.linhas.get(a.id).pesoFinal, 11.5, "8 + 3,5");
  assert.equal(k.total.ficam, 3);
  assert.equal(k.total.saem, 1);
  assert.equal(k.total.economia, 3360);
  assert.equal(k.total.valorOtim, k.total.valor - 3360);
  assert.equal(Math.round(k.total.pct * 10) / 10, Math.round(3360 / k.total.valor * 1000) / 10);
  // de volta ao plano
  PL.otimizar(p.id, c.id, { sai: false });
  assert.equal(PL.contas(p).total.economia, 0);
  assert.equal(PL.achar(p.id).carretas.find(x => x.id === c.id).vaiPara, "");
  void b;
});

test("a carga só vai para outra carreta da mesma rota, e sem fazer círculo", () => {
  const { p, a, b, c, d } = planoDeExemplo();
  assert.equal(PL.otimizar(p.id, d.id, { sai: true, vaiPara: a.id }), false, "outra rota");
  assert.equal(PL.otimizar(p.id, a.id, { sai: true, vaiPara: a.id }), false, "ela mesma");
  assert.equal(PL.otimizar(p.id, c.id, { sai: true, vaiPara: b.id }), true);
  assert.equal(PL.otimizar(p.id, b.id, { sai: true, vaiPara: c.id }), false, "a 3 já manda para a 2");
  // corrente: a 2 sai para a 1 → a carga da 3 acaba na 1
  assert.equal(PL.otimizar(p.id, b.id, { sai: true, vaiPara: a.id }), true);
  const plano = PL.achar(p.id);
  assert.equal(PL.destinoFinal(plano, plano.carretas.find(x => x.id === c.id)).numero, 1);
  assert.equal(PL.contas(plano).linhas.get(a.id).pesoFinal, 26.5, "8 + 15 + 3,5");
  // sai sem dizer para onde (carga dividida em outras)
  assert.equal(PL.otimizar(p.id, d.id, { sai: true }), true);
  assert.equal(PL.contas(plano).total.ficam, 1);
});

test("trocar o conjunto no plano otimizado também é economia", () => {
  const { p, b } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 100);
  PL.editarCarreta(p.id, b.id, { ...b, numero: "2", peso: "15", tipoOtim: "CS" });
  const l = PL.contas(p).linhas.get(b.id);
  assert.equal(l.trocou, true);
  assert.equal(l.valor, 2400);
  assert.equal(l.valorOtim, 1200);
  assert.equal(l.economia, 1200);
  assert.equal(PL.contas(p).total.trocas, 1);
});

test("conferir a carreta: número, rota e conjunto", () => {
  const { p, a } = planoDeExemplo();
  const base = { numero: "9", conjunto: CS, origem: MOS, destino: NAT };
  assert.deepEqual(PL.conferirCarreta(p, base).erros, {});
  assert.match(PL.conferirCarreta(p, { ...base, numero: "1" }).erros.numero, /Já existe a carreta 01/);
  assert.deepEqual(PL.conferirCarreta(p, { ...base, numero: "1" }, a.id).erros, {}, "a própria carreta pode manter o número");
  assert.ok(PL.conferirCarreta(p, { ...base, numero: "x" }).erros.numero);
  assert.ok(PL.conferirCarreta(p, { ...base, origem: "" }).erros.origem);
  assert.ok(PL.conferirCarreta(p, { ...base, conjunto: "" }).erros.conjunto);
  assert.deepEqual(PL.conferirCarreta(p, { ...base, conjunto: "", tipo: "p4" }).erros, {}, "o tipo escolhido basta");
  assert.equal(PL.conferirCarreta(p, { ...base, tipo: "p4" }).limpo.tipo, "P4");
  assert.ok(PL.conferirCarreta(p, { ...base, peso: "muito" }).erros.peso);
  assert.equal(PL.conferirCarreta(p, { ...base, peso: "29,75 t" }).limpo.peso, 29.75);
  assert.ok(PL.conferirCarreta(p, { ...base, origem: FOR, sai: true, vaiPara: a.id }).erros.otim, "outra rota");
  assert.equal(PL.proximoNumero(p), 5);
});

test("excluir a carreta que recebia carga desfaz o 'vai para', e o desfazer volta", () => {
  const { p, a, c } = planoDeExemplo();
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  const guardado = PL.excluirCarreta(p.id, a.id);
  const plano = PL.achar(p.id);
  assert.equal(plano.carretas.find(x => x.id === c.id).vaiPara, "");
  assert.equal(plano.carretas.find(x => x.id === c.id).sai, true, "continua fora do plano");
  PL.devolverCarreta(guardado);
  assert.equal(plano.carretas.find(x => x.id === c.id).vaiPara, a.id);
  assert.deepEqual(plano.carretas.map(x => x.numero), [1, 2, 3, 4]);
});

test("mudar a rota de uma carreta desfaz a carga que ia para ela de outra rota", () => {
  const { p, a, c } = planoDeExemplo();
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  PL.editarCarreta(p.id, a.id, { ...a, numero: "1", peso: "8", origem: FOR });
  assert.equal(PL.achar(p.id).carretas.find(x => x.id === c.id).vaiPara, "");
});

test("alterar origem e destino da rota: todas as carretas dela, e o KM só fica se o lugar é o mesmo", () => {
  const { p, a, b, c, d } = planoDeExemplo();
  const velha = PL.chaveRota(MOS, NAT);
  PL.definirKm(p.id, velha, 280, { auto: true });
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });

  // só a escrita: o KM e a otimização ficam
  let r = PL.mudarRota(p.id, velha, { origem: "  MOSSORO - RN ", destino: "Natal/RN" });
  assert.deepEqual([r.n, r.nova, r.juntou], [3, velha, false]);
  let plano = PL.achar(p.id);
  assert.deepEqual(plano.carretas.filter(x => x.numero <= 3).map(x => [x.origem, x.destino]),
    Array(3).fill(["MOSSORO - RN", "Natal/RN"]), "as três, a 03 escrita de outro jeito também");
  assert.equal(plano.kms[velha].km, 280);
  assert.equal(plano.carretas.find(x => x.id === c.id).vaiPara, a.id);

  // outro lugar: o KM da rota velha sai (calcula de novo); a otimização entre elas fica
  r = PL.mudarRota(p.id, velha, { origem: "Areia Branca, RN", destino: NAT });
  const nova = PL.chaveRota("Areia Branca, RN", NAT);
  assert.deepEqual([r.n, r.nova, r.juntou], [3, nova, false]);
  plano = PL.achar(p.id);
  assert.equal(plano.kms[velha], undefined);
  assert.equal(plano.kms[nova], undefined);
  assert.equal(PL.contas(plano).linhas.get(a.id).valor, null, "sem KM até calcular");
  assert.equal(plano.carretas.find(x => x.id === c.id).vaiPara, a.id, "mudaram juntas: a carga continua indo para a 01");
  assert.deepEqual(PL.rotas(plano).map(x => x.carretas.length), [3, 1]);

  // para uma rota que já está no plano: junta, com o KM dela
  PL.definirKm(p.id, PL.chaveRota(FOR, NAT), 520);
  r = PL.mudarRota(p.id, nova, { origem: FOR, destino: NAT });
  assert.equal(r.juntou, true);
  plano = PL.achar(p.id);
  assert.deepEqual(PL.rotas(plano).map(x => x.carretas.map(y => y.numero)), [[1, 2, 3, 4]]);
  assert.equal(PL.contas(plano).linhas.get(b.id).valor, 24 * 520);

  // invertida (a volta) é outra rota
  r = PL.mudarRota(p.id, PL.chaveRota(FOR, NAT), { origem: NAT, destino: FOR });
  assert.deepEqual([r.n, r.nova, r.juntou], [4, PL.chaveRota(NAT, FOR), false]);
  void d;
});

test("alterar a rota: o que não serve não muda nada", () => {
  const { p } = planoDeExemplo();
  const velha = PL.chaveRota(MOS, NAT);
  assert.deepEqual(PL.mudarRota(p.id, velha, { origem: "", destino: NAT }).erros, { origem: "Escreva a origem." });
  assert.deepEqual(PL.mudarRota(p.id, velha, { origem: NAT, destino: "NATAL - RN" }).erros, { destino: "O destino é o mesmo lugar da origem." });
  assert.ok(PL.mudarRota(p.id, "lugar|nenhum", { origem: MOS, destino: FOR }).erros.origem);
  assert.ok(PL.mudarRota("nao-existe", velha, { origem: MOS, destino: FOR }).erros.origem);
  assert.deepEqual(PL.rotas(PL.achar(p.id)).map(r => r.carretas.length), [3, 1]);
});

test("filtrar as carretas: busca, rota e situação", () => {
  const { p, a, b, c, d } = planoDeExemplo();
  PL.editarCarreta(p.id, b.id, { ...b, numero: "2", peso: "15", frota: "617", carga: "Contrapeso de lança" });
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280);
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  const plano = PL.achar(p.id);
  const k = PL.contas(plano);
  const nums = f => [...PL.filtrar(plano, k, f)].map(id => plano.carretas.find(x => x.id === id).numero).sort();
  assert.deepEqual(nums({}), [1, 2, 3, 4]);
  assert.deepEqual(nums({ rota: PL.chaveRota(FOR, NAT) }), [4]);
  assert.deepEqual(nums({ filtro: "saem" }), [3]);
  assert.deepEqual(nums({ filtro: "ficam" }), [1, 2, 4]);
  assert.deepEqual(nums({ filtro: "recebem" }), [1]);
  assert.deepEqual(nums({ filtro: "semValor" }), [4], "a rota de Fortaleza ainda sem KM");
  assert.deepEqual(nums({ filtro: "semFrota" }), [1, 3, 4]);
  assert.deepEqual(nums({ filtro: "naoexiste" }), [1, 2, 3, 4]);
  assert.deepEqual(nums({ busca: "F-617" }), [2]);
  assert.deepEqual(nums({ busca: "617" }), [2]);
  assert.deepEqual(nums({ busca: "contrapeso" }), [2]);
  assert.deepEqual(nums({ busca: "prancha" }), [2], "pelo conjunto");
  assert.deepEqual(nums({ busca: "fortaleza" }), [4]);
  assert.deepEqual(nums({ busca: "03" }), [3]);
  assert.deepEqual(nums({ busca: "bloco", filtro: "ficam" }), [1]);
  assert.deepEqual(nums({ busca: "mossoro", rota: PL.chaveRota(FOR, NAT) }), []);
  void d;
});

test("duplicar o plano copia as carretas e a otimização, com ids novos", () => {
  const { p, a, c } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280);
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  const copia = PL.duplicarPlano(p.id);
  assert.notEqual(copia.id, p.id);
  assert.equal(copia.nome, "Plano teste (cópia)");
  assert.equal(copia.carretas.length, 4);
  const c2 = copia.carretas.find(x => x.numero === 3), a2 = copia.carretas.find(x => x.numero === 1);
  assert.notEqual(c2.id, c.id);
  assert.equal(c2.vaiPara, a2.id, "aponta para a carreta da cópia");
  assert.equal(PL.contas(copia).total.economia, PL.contas(p).total.economia);
  // mexer na cópia não mexe no original
  PL.otimizar(copia.id, c2.id, { sai: false });
  assert.equal(PL.contas(p).total.saem, 1);
});

test("o plano vai no backup e volta (juntando ou substituindo)", () => {
  const { p, a, c } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280, { auto: true, achado: "Mossoró, RN → Natal, RN" });
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  const texto = D.backup();
  D.apagarTudo();
  assert.equal(PL.todos().length, 0);
  const r = D.restaurarBackup(texto, false);
  assert.equal(r.planosNovos, 1);
  const volta = PL.achar(p.id);
  assert.equal(volta.carretas.length, 4);
  assert.equal(volta.kms[PL.chaveRota(MOS, NAT)].km, 280);
  assert.equal(volta.carretas.find(x => x.id === c.id).vaiPara, a.id);
  assert.equal(volta.carretas.find(x => x.id === a.id).carga, "Bloco A\nBloco B", "a carga guarda as linhas");
  // de novo, juntando: atualiza, não duplica
  assert.equal(D.restaurarBackup(texto, false).planosAtualizados, 1);
  assert.equal(PL.todos().length, 1);
  // backup antigo, sem planos, não mexe nos planos
  D.restaurarBackup(JSON.stringify({ itens: [] }), true);
  assert.equal(PL.todos().length, 1);
});

test("um backup só com o plano (o do link) entra sem estragar nada", () => {
  D.apagarTudo();
  const r = D.restaurarBackup(JSON.stringify({ itens: [], planos: [
    { id: "x1", nome: "Do link", carretas: [
      { id: "c1", numero: 1, conjunto: CS, origem: MOS, destino: NAT, peso: 8 },
      { id: "c2", numero: 2, conjunto: CS, origem: MOS, destino: NAT, peso: 3, sai: true, vaiPara: "c1" },
      { id: "c3", numero: 2, conjunto: CS, origem: MOS, destino: NAT },          // número repetido: fica de fora
      { id: "c4", numero: 4, conjunto: CS, origem: MOS, destino: NAT, sai: true, vaiPara: "nao-existe" },
      null, "lixo",
    ], kms: { [PL.chaveRota(MOS, NAT)]: { km: "280" }, "sem-barra": { km: 1 } } },
    { nome: "" },   // sem nome: ignorado
  ] }), false);
  assert.equal(r.planosNovos, 1);
  assert.equal(r.planosIgnorados, 1);
  const p = PL.achar("x1");
  assert.deepEqual(p.carretas.map(c => c.numero), [1, 2, 4]);
  assert.equal(p.carretas.find(c => c.id === "c4").vaiPara, "", "o destino que não existe sai");
  assert.deepEqual(Object.keys(p.kms), [PL.chaveRota(MOS, NAT)]);
  assert.equal(PL.contas(p).total.economia, 12 * 280 * 2);
  assert.equal(banco.itens.length, 0);
});

test("a planilha do plano: cada carreta, o otimizado ao lado e o total", () => {
  const { p, a, c } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 280);
  PL.definirKm(p.id, PL.chaveRota(FOR, NAT), 520);
  PL.otimizar(p.id, c.id, { sai: true, vaiPara: a.id });
  const { colunas, linhas } = PL.planilha(PL.achar(p.id));
  assert.equal(colunas.length, linhas[0].length);
  assert.equal(linhas.length, 5, "4 carretas e o total");
  const col = nome => colunas.indexOf(nome);
  assert.equal(linhas[0][col("Valor (R$)")], "3.360,00");
  assert.equal(linhas[0][col("No plano otimizado")], "Fica e recebe a carga da 03");
  assert.equal(linhas[2][col("No plano otimizado")], "Sai: carga vai para a 01");
  assert.equal(linhas[2][col("Economia (R$)")], "3.360,00");
  assert.equal(linhas.at(-1)[0], "Total");
  assert.equal(linhas.at(-1)[col("Economia (R$)")], "3.360,00");
  assert.equal(linhas.at(-1)[col("No plano otimizado")], "3 carretas");
});

test("a frota da carreta: como no resto do site, vai na planilha, no backup e nas sugestões", () => {
  const { p, a, b } = planoDeExemplo();
  PL.editarCarreta(p.id, a.id, { ...a, frota: "617" });
  PL.editarCarreta(p.id, b.id, { ...b, frota: " cav 12 " });
  const plano = PL.achar(p.id);
  assert.equal(PL.achar(p.id).carretas[0].frota, "F-617", "só o número vira F-617, como na programação");
  assert.equal(plano.carretas[1].frota, "CAV 12");
  assert.equal(plano.carretas[2].frota, "", "sem frota continua vazio");
  const { colunas, linhas } = PL.planilha(plano);
  assert.equal(colunas[1], "Frota");
  assert.equal(linhas[0][1], "F-617");
  assert.equal(colunas.length, linhas.at(-1).length);
  // o backup leva e traz; o backup antigo (sem frota) entra com a frota vazia
  const copia = JSON.parse(JSON.stringify(banco.planos));
  delete copia[0].carretas[1].frota;
  PL.receber(copia, true);
  assert.deepEqual(PL.achar(p.id).carretas.map(c => c.frota), ["F-617", "", "", ""]);
  // as sugestões juntam as frotas do plano e as das outras telas
  D.criar(D.conferir({ frota: "700", categoria: "outro", atividade: "Revisão", data: "2026-12-10" }).limpo);
  assert.deepEqual(PL.frotas(), ["F-617", "F-700"]);
});

test("a tabela de preços editada muda o valor do plano", () => {
  const { p, a } = planoDeExemplo();
  PL.definirKm(p.id, PL.chaveRota(MOS, NAT), 100);
  const i = P.tabela().tipos.findIndex(t => t.codigo === "CS");
  P.editarTipo(i, "valorKm", "13,50");
  assert.equal(PL.contas(p).linhas.get(a.id).valor, 1350);
  P.voltarAoOriginal();
});
