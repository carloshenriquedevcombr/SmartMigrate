// Rodar: node --test extension/tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../core/fatura.js");
const A = require("../core/abordagem.js");

const fx = n => fs.readFileSync(path.join(__dirname, "fixtures", n), "utf8");
const fatura = F.calcularFatura(F.parseFaturaText(fx("outubro.txt")));
const migracao = JSON.parse(fx("migracao-outubro.json"));

test("abordagem de outubro: fatura e internet hoje x depois", () => {
  const r = A.calcularAbordagem(migracao, fatura);
  assert.equal(r.linhas, 7);
  assert.equal(r.fatAtualMig, 222.15);
  assert.equal(r.fatNovoMig, 250);
  assert.equal(r.gbMigHoje, 9);
  assert.equal(r.gbMigDepois, 115);
  assert.equal(r.fatura.totalDepois, 670.52);
  assert.equal(r.fatura.delta, 27.85);
  assert.equal(r.fatura.gbHoje, 162.5);
  assert.equal(r.fatura.gbVozHoje, 42.5);
  assert.equal(r.fatura.gbDepois, 268.5);
  assert.deepEqual(r.avisos, []);
});

test("conciliação: linhas migradas e sobra de R$ 243,64", () => {
  const r = A.calcularAbordagem(migracao, fatura);
  assert.equal(r.fatura.sobraPorConta, 243.64);
  assert.equal(r.fatura.sobraPorItens, 243.92);
  const custos = r.fatura.linhasAlocadas.map(l => l.custo);
  assert.deepEqual(custos, [30.32, 30.32, 30.32, 30.32, 30.32, 30.32, 39.93]);
  assert.deepEqual(r.fatura.linhasAlocadas[6].itens.map(i => i.nome),
    ["SMART EMPRESAS 6GB MAS", "SERVICO GESTAO DADOS EMPRESAS", "SERVICO GESTAO VOZ EMPRESAS", "SKEELO V5", "VIVO NEWS PLUS"]);
  const sobra = Object.fromEntries(r.fatura.sobra.map(i => [i.nome, i.qtd]));
  assert.equal(sobra["SMART EMPRESAS 30GB MAS"], 1);
  assert.equal(sobra["SMART EMPRESAS 3GB MAS"], 1);
  assert.equal(sobra["SMART EMPRESAS 0.5GB MAS"], 1);
  assert.equal(sobra["SERVICO GESTAO DADOS EMPRESAS"], 3);
  assert.equal(sobra["SMART EMPRESAS 6GB MAS"], undefined);
  assert.equal(sobra["INTERNET MOVEL 10GB EMP 4G"], undefined);
});

test("sem fatura: calcula só as linhas", () => {
  const r = A.calcularAbordagem(migracao, null);
  assert.equal(r.fatura, null);
  assert.equal(r.deltaMig, 27.85);
  assert.match(A.textoAbordagem(r), /9 GB para 115 GB/);
});

test("GB do nome do plano", () => {
  assert.equal(A.gbDoPlano("Smart Empresas 0.5GB Mas"), 0.5);
  assert.equal(A.gbDoPlano("SMART EMPRESAS 25GB"), 25);
  assert.equal(A.gbDoPlano("INTERNET BOX 100GB EMP 4G"), 100);
  assert.equal(A.gbDoPlano("VIVO NEWS"), null);
});
