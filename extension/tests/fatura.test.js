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

test("grupos somam o Total e batem com a análise de outubro", () => {
  const r = F.calcularFatura(F.parseFaturaText(ler("outubro.txt")));
  const g = Object.fromEntries(r.grupos.map(x => [x.id, x.valor]));
  assert.deepEqual(g, { desconto: -200, plano_voz: 268.76, plano_dados: 376.88, gestao: 73.82, sva: 123.21, uso: 0 });
  assert.equal(Math.round(r.grupos.reduce((s, x) => s + x.valor, 0) * 100) / 100, r.total);
});

test("alerta de desconto com prazo e fatura sem desconto", () => {
  const r = F.calcularFatura(F.parseFaturaText(ler("agosto.txt")));
  assert.deepEqual(r.descontos, [{ nome: "DESC 24 MESES INTERNET R$ 100", valor: -200, meses: 24 }]);
  assert.equal(r.totalSemDesconto, 842.67);
  assert.equal(r.alertas.length, 1);
});

test("setembro sai como mês fora do padrão (pró-rata)", () => {
  const rs = ["agosto.txt", "setembro.txt", "outubro.txt"].map(a => F.calcularFatura(F.parseFaturaText(ler(a))));
  const fora = F.mesesForaDoPadrao(rs);
  assert.equal(fora.length, 1);
  assert.equal(fora[0].mes, "Setembro");
  assert.equal(fora[0].variacaoPct, -65.43);
});

test("contratados fora do modelo: agosto", () => {
  const r = F.calcularFatura(F.parseFaturaText(ler("agosto.txt")));
  assert.deepEqual(r.contratados.map(i => [i.tipo, i.nome, i.valor]), [
    ["Plano", "SMART EMPRESAS 0.5GB MAS", 132.23],
    ["Plano", "SMART EMPRESAS 30GB MAS", 82.66],
    ["Plano", "SMART EMPRESAS 3GB MAS", 27.62],
    ["Plano", "SMART EMPRESAS 6GB MAS", 26.25],
    ["Serviço", "SKEELO V8", 39.68],
    ["Serviço", "SKEELO V1", 33.74],
    ["Serviço", "SKEELO V10", 25.78],
    ["Serviço", "SERVICO GESTAO DADOS", 13],
    ["Serviço", "SKEELO V4", 7.5],
    ["Serviço", "VIVO GESTÃO DISPOSITIVO AVANÇADO", 1.6],
    ["Serviço", "VIVO NEWS PLUS", 1.6]
  ]);
  assert.equal(r.totalContratados, 391.66);
  assert.equal(r.totalContratados, r.valorReal);
});

test("contratados: setembro soma o valor real", () => {
  const r = F.calcularFatura(F.parseFaturaText(ler("setembro.txt")));
  assert.equal(r.totalContratados, 156.52);
  assert.equal(r.contratados.length, 11);
});
