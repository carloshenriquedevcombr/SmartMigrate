// Aba "Fatura": lê a Fatura Móvel do Portal Info B2B e mostra o valor real por mês.
(() => {
  const $ = id => document.getElementById(id);
  const F = globalThis.NexusFatura;
  const PORTAL = "https://www.portalinfob2b.com.br/";
  const SIMPLIFIQUE = "https://book2.simplifiquevivoemp.com.br/";

  // Histórico só em memória: { cnpj, meses: Map(mes -> resultado) }. Some ao fechar o painel.
  const historico = { cnpj: null, meses: new Map() };

  // ---------- abas ----------
  function showTab(nome) {
    document.querySelectorAll(".tab").forEach(btn => btn.setAttribute("aria-selected", String(btn.dataset.tab === nome)));
    $("tab-migracao").hidden = nome !== "migracao";
    $("tab-fatura").hidden = nome !== "fatura";
  }
  document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
    showTab(btn.dataset.tab);
    if (btn.dataset.tab === "fatura") captureFatura();
  }));

  // ---------- render ----------
  function metric(label, value, destaque) {
    const box = document.createElement("div");
    box.className = destaque ? "metric metric-highlight" : "metric";
    const small = document.createElement("small");
    small.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value ?? "—";
    box.append(small, strong);
    return box;
  }
  function row(values, className) {
    const tr = document.createElement("tr");
    if (className) tr.className = className;
    values.forEach(v => {
      const td = document.createElement("td");
      td.textContent = v ?? "—";
      tr.append(td);
    });
    return tr;
  }
  function emptyRow(colspan, msg) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = colspan;
    td.className = "muted";
    td.textContent = msg;
    tr.append(td);
    return tr;
  }

  function renderHistorico() {
    const body = $("faturaHist");
    body.replaceChildren();
    $("faturaHistCliente").textContent = historico.cnpj ? `(CNPJ ${historico.cnpj})` : "";
    const ordem = F.MESES_EXIBICAO;
    const itens = [...historico.meses.values()].sort((a, b) => ordem.indexOf(a.mes) - ordem.indexOf(b.mes));
    if (!itens.length) {
      body.append(emptyRow(6, "Troque o Mês Referência no portal para comparar meses."));
      return [];
    }
    const fora = new Map(F.mesesForaDoPadrao(itens).map(f => [f.mes, f]));
    itens.forEach(r => body.append(row([r.mes, F.formatBRL(r.total), F.formatBRL(r.totalSemDesconto), F.formatBRL(r.internetLiquida), F.formatBRL(r.totalServicosObrigatorios), F.formatBRL(r.valorReal)], fora.has(r.mes) ? "row-outlier" : "")));
    return [...fora.values()].map(f =>
      `${f.mes} está ${Math.abs(f.variacaoPct).toLocaleString("pt-BR")}% ${f.variacaoPct < 0 ? "abaixo" : "acima"} da mediana dos meses lidos (${F.formatBRL(f.mediana)}). Pode ser fatura proporcional (pró-rata); evite usar esse mês como base.`);
  }

  function renderFatura(data) {
    const fatura = F.parseFaturaText(data?.texto || "");
    const r = F.calcularFatura(fatura);

    $("faturaResumo").replaceChildren();
    $("faturaObrig").replaceChildren();
    $("faturaObrigFoot").replaceChildren();
    $("faturaWarnings").replaceChildren();
    $("faturaAlertas").replaceChildren();
    $("faturaGrupos").replaceChildren();
    $("faturaMes").textContent = r.mes ? `· ${r.mes}` : "";
    $("faturaObrigCount").textContent = "";

    if (!fatura.encontrada) {
      $("faturaStatus").textContent = fatura.avisos[0];
      $("faturaResumo").append(Object.assign(document.createElement("p"), { className: "muted", textContent: "Nenhuma fatura lida." }));
      $("faturaObrig").append(emptyRow(3, "Aguardando leitura."));
      $("faturaGrupos").append(emptyRow(4, "Aguardando leitura."));
      $("faturaAlertas").hidden = true;
      $("faturaWarnings").hidden = true;
      return;
    }

    $("faturaStatus").textContent = r.mes ? `Fatura Móvel de ${r.mes} lida.` : "Fatura Móvel lida (mês não identificado).";

    const cnpj = data?.cnpj || null;
    if (cnpj !== historico.cnpj) { historico.cnpj = cnpj; historico.meses.clear(); }
    if (r.mes && r.total !== null) historico.meses.set(r.mes, r);

    [
      ["Total da fatura", F.formatBRL(r.total)],
      ["Internet (10GB + Box 100GB)", F.formatBRL(r.internetBruta)],
      ["Desc. 24 meses internet", F.formatBRL(r.descontoInternet)],
      ["Internet líquida", F.formatBRL(r.internetLiquida)],
      ["Fatura sem internet", F.formatBRL(r.baseSemInternet)],
      ["Serviços obrigatórios", F.formatBRL(r.totalServicosObrigatorios)]
    ].forEach(([l, v]) => $("faturaResumo").append(metric(l, v)));
    $("faturaResumo").append(metric("Valor real da fatura", F.formatBRL(r.valorReal), true));

    $("faturaObrigCount").textContent = `(${r.servicosObrigatorios.length} itens)`;
    if (!r.servicosObrigatorios.length) {
      $("faturaObrig").append(emptyRow(3, "Nenhum serviço obrigatório nesta fatura."));
    } else {
      r.servicosObrigatorios.forEach(i => $("faturaObrig").append(row([i.nome, String(i.qtd), F.formatBRL(i.valor)])));
      $("faturaObrigFoot").append(row(["Total", "", F.formatBRL(r.totalServicosObrigatorios)], "order-total"));
    }

    r.grupos.forEach(g => {
      const pct = r.total ? `${(g.valor / r.total * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—";
      $("faturaGrupos").append(row([g.rotulo, String(g.qtd), F.formatBRL(g.valor), pct]));
    });
    $("faturaGrupos").append(row(["Total", "", F.formatBRL(r.somaItens), ""], "order-total"));

    const alertasMeses = renderHistorico();
    const alertas = [...r.alertas, ...alertasMeses];
    $("faturaAlertas").hidden = !alertas.length;
    alertas.forEach(a => $("faturaAlertas").append(Object.assign(document.createElement("div"), { textContent: a })));

    $("faturaWarnings").hidden = !r.avisos.length;
    r.avisos.forEach(a => $("faturaWarnings").append(Object.assign(document.createElement("div"), { textContent: a })));
  }

  // ---------- captura ----------
  async function captureFatura() {
    if (!globalThis.NexusLicense || !globalThis.NexusLicense.isActive()) { $("faturaStatus").textContent = "Ative uma licença válida."; return; }
    $("captureFatura").disabled = true;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !tab.url?.startsWith(PORTAL)) {
        $("faturaStatus").textContent = "A aba ativa não é o Portal Info B2B (Visão Cliente).";
        return;
      }
      let response;
      try {
        response = await chrome.tabs.sendMessage(tab.id, { type: "NEXUS_CAPTURE_FATURA" });
      } catch {
        $("faturaStatus").textContent = "Preparando leitor na página…";
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content/fatura-content.js"] });
        await new Promise(resolve => setTimeout(resolve, 250));
        response = await chrome.tabs.sendMessage(tab.id, { type: "NEXUS_CAPTURE_FATURA" });
      }
      if (!response?.ok) { $("faturaStatus").textContent = response?.error || "O leitor não respondeu corretamente."; return; }
      renderFatura(response.data);
    } catch (error) {
      $("faturaStatus").textContent = `Falha na leitura: ${String(error?.message || error)}`;
    } finally {
      $("captureFatura").disabled = false;
    }
  }

  $("captureFatura").addEventListener("click", captureFatura);
  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "NEXUS_FATURA_CAPTURE") renderFatura(message.data);
  });

  // ---------- início: abre a aba conforme o site da aba ativa ----------
  async function start() {
    let url = "";
    try { [{ url = "" } = {}] = await chrome.tabs.query({ active: true, currentWindow: true }); } catch {}
    if (url.startsWith(PORTAL)) { showTab("fatura"); captureFatura(); }
    else if (url.startsWith(SIMPLIFIQUE)) { showTab("migracao"); globalThis.NexusMigracaoCapture?.(); }
    else if (!$("tab-migracao").hidden) globalThis.NexusMigracaoCapture?.();
  }
  // license.js libera no DOMContentLoaded; espera a liberação antes da primeira leitura.
  if (globalThis.NexusLicense?.isActive()) start();
  else document.addEventListener("nexus-license-ready", start, { once: true });
  chrome.tabs.onActivated?.addListener(() => setTimeout(start, 150));

  globalThis.NexusFaturaPanel = { renderFatura, showTab };
})();
