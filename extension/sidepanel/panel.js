const $ = id => document.getElementById(id);
let latest = null;

function metric(label, value) {
  const box = document.createElement("div");
  box.className = "metric";
  const small = document.createElement("small");
  small.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = value ?? "—";
  box.append(small, strong);
  return box;
}
function render(data) {
  latest = data;
  globalThis.NexusUltimaMigracao = data;
  document.dispatchEvent(new Event("nexus-migracao"));
  $("analysis").replaceChildren();
  $("groups").replaceChildren();
  $("order").replaceChildren();
  $("orderFoot").replaceChildren();
  $("lines").replaceChildren();
  $("warnings").replaceChildren();
  $("status").textContent = data?.found
    ? (data.status === "capturado" ? "Popup identificado; captura concluída." : "Popup identificado; captura parcial.")
    : (data?.message || "Não foi possível identificar o popup.");
  if (!data?.found) return;

  const a = data.analiseMigracao?.values;
  [
    ["Fat. Atual", a?.faturamentoAtual],
    ["Fat. Limite", a?.faturamentoLimite],
    ["Red. Limite", a?.reducaoLimite],
    ["Fat. Simulação", a?.faturamentoSimulacao],
    ["Delta Simulação", a?.deltaSimulacao],
    ["Delta Alçada", a?.deltaAlcada]
  ].forEach(([label, value]) => $("analysis").append(metric(label, value)));


  const orderRows = data.resumoPedido || [];
  $("orderCount").textContent = `(${orderRows.length} grupos)`;
  const money = value => value === null || value === undefined
    ? "—"
    : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  let orderTotal = 0, orderQty = 0, allOrderTotalsKnown = true;
  orderRows.forEach(item => {
    const tr = document.createElement("tr");
    const vals = [
      item.tipo, item.base, item.ddd, item.plano,
      money(item.valorUnitario), String(item.qtd), money(item.total),
      "—", "—", money(item.totalFm)
    ];
    vals.forEach(v => {
      const td = document.createElement("td");
      td.textContent = v;
      tr.append(td);
    });
    $("order").append(tr);
    orderQty += item.qtd;
    if (item.total === null) allOrderTotalsKnown = false;
    else orderTotal += item.total;
  });
  if (orderRows.length) {
    const tr = document.createElement("tr");
    tr.className = "order-total";
    const tdLabel = document.createElement("td");
    tdLabel.colSpan = 5;
    tdLabel.textContent = "Total do pedido";
    tr.append(tdLabel);
    const tdQty = document.createElement("td");
    tdQty.textContent = String(orderQty);
    tr.append(tdQty);
    const tdTotal = document.createElement("td");
    tdTotal.textContent = allOrderTotalsKnown ? money(orderTotal) : "Incompleto";
    tr.append(tdTotal);
    const tdFm = document.createElement("td");
    tdFm.colSpan = 3;
    tdFm.textContent = money(0);
    tr.append(tdFm);
    $("orderFoot").append(tr);
  } else {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 10;
    td.className = "muted";
    td.textContent = "Nenhum grupo de plano identificado.";
    tr.append(td);
    $("order").append(tr);
  }

  (data.resumoPorFaixa || []).forEach(group => {
    const summary = document.createElement("div");
    summary.className = "metric";
    const label = document.createElement("small");
    label.textContent = `${group.faixa} · ${group.quantidade} linha(s)`;
    const strong = document.createElement("strong");
    const growth = group.crescimentoPct === null || group.crescimentoPct === undefined
      ? "—"
      : `${group.crescimentoPct.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
    strong.textContent = `${money(group.faturamentoAtual)} → ${money(group.faturamentoNovo)} | ${growth} | ${group.resultadoCRM}`;
    summary.append(label, strong);
    $("groups").append(summary);
  });

  const lines = data.tabelaTelefones?.linhas || [];
  $("count").textContent = `(${lines.length} visíveis)`;
  if (!lines.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7;
    td.className = "muted";
    td.textContent = "Nenhuma linha identificada.";
    tr.append(td);
    $("lines").append(tr);
  } else {
    lines.forEach(line => {
      const tr = document.createElement("tr");
      const values = [
        line.numero,
        line.statusElegibilidade || "Não informado",
        line.tipoNegociacao,
        line.mLinha,
        line.planoDe,
        line.planoPara,
        line.faturamentoAtual || "—",
        line.faturamentoNovo || "—",
        line.excecaoMarcada ? "Sim" : "Não"
      ];
      values.forEach((value, index) => {
        const td = document.createElement("td");
        td.textContent = value ?? "—";
        if (index === 1 && /não elegível/i.test(value || "")) td.className = "not-eligible";
        tr.append(td);
      });
      $("lines").append(tr);
    });
  }
  const pagination = data.tabelaTelefones?.paginacao;
  $("pagination").textContent = pagination
    ? `Página ${pagination.paginaAtual} de ${pagination.totalPaginas}`
    : "Somente registros atualmente visíveis";
  (data.warnings || []).forEach(warning => {
    const div = document.createElement("div");
    div.textContent = warning;
    $("warnings").append(div);
  });
}

async function capture() {
  if (!globalThis.NexusLicense || !globalThis.NexusLicense.isActive()) { $("status").textContent = "Ative uma licença válida."; return; }
  $("status").textContent = "Verificando acesso à aba…";
  $("capture").disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.startsWith("https://book2.simplifiquevivoemp.com.br/")) {
      $("status").textContent = "A aba ativa não é do domínio autorizado do Simplifique.";
      return;
    }

    let response;
    try {
      response = await chrome.tabs.sendMessage(tab.id, { type: "NEXUS_CAPTURE_POPUP" });
    } catch {
      $("status").textContent = "Preparando leitor na página…";
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["core/parser.js", "content/content.js"]
      });
      await new Promise(resolve => setTimeout(resolve, 250));
      response = await chrome.tabs.sendMessage(tab.id, { type: "NEXUS_CAPTURE_POPUP" });
    }

    if (!response?.ok) {
      $("status").textContent = response?.error || "O leitor não respondeu corretamente.";
      return;
    }
    render(response.data);
  } catch (error) {
    $("status").textContent = `Falha na captura: ${String(error?.message || error)}`;
  } finally {
    $("capture").disabled = false;
  }
}

$("capture").addEventListener("click", capture);
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === "NEXUS_POPUP_CAPTURE") render(message.data);
});
globalThis.NexusMigracaoCapture = capture;
