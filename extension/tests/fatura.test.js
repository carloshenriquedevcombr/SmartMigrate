// Rodar: node --test extension/tests
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const F = require("../core/fatura.js");

const ler = nome => fs.readFileSync(path.join(__dirname, "fixtures", nome), "utf8");

const casos = [
  // total, internet bruta, desconto, internet líquida, base sem internet, obrigatórios, valor real
  ["agosto.txt", "Agosto", 642.67, 376.88, -200, 176.88, 465.79, 74.13, 391.66],
  ["setembro.txt", "Setembro", 222.14, 150.74, -114.66, 36.08, 186.06, 29.54, 156.52],
  ["outubro.txt", "Outubro", 642.67, 376.88, -200, 176.88, 465.79, 74.13, 391.66]
];

for (const [arq, mes, total, bruta, desc, liq, base, obrig, real] of casos) {
  test(`fatura ${mes}`, () => {
    const fatura = F.parseFaturaText(ler(arq));
    assert.equal(fatura.encontrada, true);
    assert.equal(fatura.mes, mes);
    assert.equal(fatura.total, total);
    const r = F.calcularFatura(fatura);
    assert.equal(r.internetBruta, bruta);
    assert.equal(r.descontoInternet, desc);
    assert.equal(r.internetLiquida, liq);
    assert.equal(r.baseSemInternet, base);
    assert.equal(r.totalServicosObrigatorios, obrig);
    assert.equal(r.valorReal, real);
    assert.equal(r.somaItens, total, "soma dos itens deve bater com o Total");
    assert.deepEqual(r.avisos, []);
  });
}

test("nomes exatos: VIVO NEWS PLUS, SKEELO V1/V10 e SERVICO GESTAO DADOS não contam como obrigatórios", () => {
  const r = F.calcularFatura(F.parseFaturaText(ler("agosto.txt")));
  const nomes = r.servicosObrigatorios.map(i => i.nome);
  for (const fora of ["VIVO NEWS PLUS", "SKEELO V1", "SKEELO V10", "SERVICO GESTAO DADOS", "VIVO GESTÃO DISPOSITIVO AVANÇADO"]) {
    assert.ok(!nomes.includes(fora), fora);
  }
});

test("página sem a seção Fatura Móvel", () => {
  const f = F.parseFaturaText("Dados Cadastrais\nFat. Móvel\tR$ 642,67");
  assert.equal(f.encontrada, false);
});

test("parseMoney", () => {
  assert.equal(F.parseMoney("R$ 1.507,48"), 1507.48);
  assert.equal(F.parseMoney("-R$ 200,00"), -200);
  assert.equal(F.parseMoney("R$ -5,10"), -5.1);
  assert.equal(F.parseMoney("sem valor"), null);
});
