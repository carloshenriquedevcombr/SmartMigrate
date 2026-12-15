// Aba "Abordagem": junta a migração (Simplifique) e a fatura (Portal Info B2B) numa tela simples.
(() => {
  const $ = id => document.getElementById(id);
  const A = globalThis.NexusAbordagem;
  const F = globalThis.NexusFatura;
  const brl = F.formatBRL;
  const sinal = v => (v >= 0 ? "+" : "") + brl(v);

  function td(tr, value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "—";
    tr.append(cell);
  }
  function row(tbody, values, className) {
    const tr = document.createElement("tr");
    if (className) tr.className = className;
    values.forEach(v => td(tr, v));
    tbody.append(tr);
  }
  function heroCard(titulo, de, para, delta, negativo) {
    const card = document.createElement("div");
    card.className = "hero-card";
    const small = Object.assign(document.createElement("small"), { textContent: titulo });
    const big = document.createElement("span");
    big.className = "big";
    big.append(document.createTextNode(`${de} → `), Object.assign(document.createElement("b"), { textContent: para }));
    card.append(small, big);
    if (delta) card.append(Object.assign(document.createElement("span"), { className: negativo ? "delta neg" : "delta", textContent: delta }));
    return card;
  }
  function fonte(id, ok, texto) {
    $(id).classList.toggle("ok", ok);
    $(id).querySelector("strong").textContent = texto;
  }

  function render() {
    const mig = globalThis.NexusUltimaMigracao;
    const fat = globalThis.NexusUltimaFatura;
    const temMig = !!mig?.found && A.linhasEmMigracao(mig).length > 0;
    const temFat = fat?.total != null;

    fonte("abFonteMig", temMig, temMig ? `${A.linhasEmMigracao(mig).length} linha(s) capturadas` : "Abra o popup no Simplifique");
    fonte("abFonteFat", temFat, temFat ? `${fat.mes || "Mês ?"} · ${brl(fat.total)}` : "Abra a Visão 360 no portal");

    ["abHero", "abLinhas", "abLinhasFoot", "abSobra", "abSobraFoot", "abAvisos"].forEach(id => $(id).replaceChildren());
    $("abHero").hidden = $("abLinhasSec").hidden = $("abTextoSec").hidden = $("abConcSec").hidden = true;
    $("abAvisos").hidden = true;

    if (!temMig) {
      $("abStatus").textContent = "Falta a migração: abra o popup Recomendação Móvel por Linhas no Simplifique.";
      return;
    }
    const r = A.calcularAbordagem(mig, temFat ? fat : null);
    $("abStatus").textContent = temFat
      ? "Migração e fatura lidas. Confira se são do mesmo cliente."
      : "Migração lida. Abra a fatura no portal para ver a fatura e a internet totais.";

    // Números principais.
    $("abHero").hidden = false;
    if (r.fatura?.totalDepois != null) {
      $("abHero").append(heroCard("Fatura móvel do cliente", brl(r.fatura.totalHoje), brl(r.fatura.totalDepois),
        `${sinal(r.fatura.delta)} por mês (${r.fatura.deltaPct.toLocaleString("pt-BR")}%)`, r.fatura.delta < 0));
      $("abHero").append(heroCard("Internet total do cliente", A.fmtGB(r.fatura.gbHoje), A.fmtGB(r.fatura.gbDepois),
        `+${A.fmtGB(Math.round((r.fatura.gbDepois - r.fatura.gbHoje) * 10) / 10)} · voz ${A.fmtGB(r.fatura.gbVozHoje)} + internet/box ${A.fmtGB(r.fatura.gbInternetFixa)} hoje`));
    }
    $("abHero").append(heroCard(`Nas ${r.linhas} linhas em migração`, `${brl(r.fatAtualMig)} · ${A.fmtGB(r.gbMigHoje)}`,
      `${brl(r.fatNovoMig)} · ${A.fmtGB(r.gbMigDepois)}`, r.deltaMig != null ? `${sinal(r.deltaMig)} por mês` : null, r.deltaMig < 0));

    // Linhas agrupadas por plano.
    $("abLinhasSec").hidden = false;
    r.grupos.forEach(g => row($("abLinhas"), [
      `${g.qtd}×`, g.planoDe, g.planoPara,
      `${A.fmtGB(g.gbDe)} → ${A.fmtGB(g.gbPara)}`,
      g.atualPorLinha != null ? `${brl(g.atualPorLinha)} → ${brl(g.novoPorLinha)}` : "—"
    ]));
    row($("abLinhasFoot"), [`${r.linhas}`, "Total", "", `${A.fmtGB(r.gbMigHoje)} → ${A.fmtGB(r.gbMigDepois)}`, `${brl(r.fatAtualMig)} → ${brl(r.fatNovoMig)}`], "order-total");

    // Texto pronto.
    $("abTextoSec").hidden = false;
    $("abTexto").value = A.textoAbordagem(r);

    // Conciliação.
    if (r.fatura) {
      $("abConcSec").hidden = false;
      $("abConcResumo").textContent = `· sobra ${brl(r.fatura.sobraPorConta)}`;
      const somaMig = r.fatura.linhasAlocadas.reduce((s, l) => s + l.custo, 0);
      $("abConcTexto").textContent =
        `Fatura sem internet ${brl(r.fatura.semInternet)} − Fat. Atual das linhas em migração ${brl(r.fatAtualMig)} = ${brl(r.fatura.sobraPorConta)}. ` +
        `Pelos itens da fatura, as linhas migradas somam ${brl(Math.round(somaMig * 100) / 100)} (plano, Gestão Dados/Voz Empresas e o Skeelo/News que mais se aproxima da Fat. Atual de cada linha); o que sobra está abaixo. Internet 10GB, Box e o desconto ficam fora.`;
      r.fatura.sobra.forEach(i => row($("abSobra"), [i.nome, String(i.qtd), brl(i.unit), brl(i.valor)]));
      row($("abSobraFoot"), ["Total", "", "", brl(r.fatura.sobraPorItens)], "order-total");
    }

    $("abAvisos").hidden = !r.avisos.length;
    r.avisos.forEach(a => $("abAvisos").append(Object.assign(document.createElement("div"), { textContent: a })));
  }

  $("abCopiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("abTexto").value); $("abCopiar").textContent = "Copiado!"; }
    catch { $("abTexto").select(); document.execCommand?.("copy"); $("abCopiar").textContent = "Copiado!"; }
    setTimeout(() => { $("abCopiar").textContent = "Copiar texto"; }, 1500);
  });
  document.addEventListener("nexus-migracao", render);
  document.addEventListener("nexus-fatura", render);
  render();
  globalThis.NexusAbordagemPanel = { render };
})();
