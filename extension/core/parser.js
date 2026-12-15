(() => {
  if (globalThis.NexusSmartMigrateParser) return;

  const clean = value => (value || "").replace(/\s+/g, " ").trim();
  const visible = el => !!(el && el.getClientRects && el.getClientRects().length);
  const text = el => clean(el?.innerText || el?.textContent || "");
  const norm = value => clean(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function parseNumber(value) {
    const s = clean(value).replace(/[R$\s]/g, "").replace(/%$/, "");
    if (!s) return null;
    const n = Number(s.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  function tableRows(table) {
    return [...table.querySelectorAll("tr")].filter(visible);
  }
  function rowCells(row) {
    return [...row.querySelectorAll(":scope > th, :scope > td")];
  }
  function findHeaderRow(table, requiredLabels) {
    return tableRows(table).find(row => {
      const labels = rowCells(row).map(text);
      return requiredLabels.every(label => labels.some(h => norm(h).includes(norm(label))));
    }) || null;
  }
  function indexOf(headers, label) {
    return headers.findIndex(h => norm(h) === norm(label) || norm(h).includes(norm(label)));
  }

  function parseAnalysisTable(root) {
    for (const table of [...root.querySelectorAll("table")].filter(visible)) {
      const headerRow = findHeaderRow(table, ["Fat. Atual", "Fat. Simulação"]);
      if (!headerRow) continue;
      const headers = rowCells(headerRow).map(text);
      const rows = tableRows(table);
      const headerPosition = rows.indexOf(headerRow);
      const valueRow = rows.slice(headerPosition + 1).find(row => rowCells(row).some(cell => text(cell)));
      if (!valueRow) return { headers, values: null, numeric: null };
      const cells = rowCells(valueRow).map(text);
      const get = label => {
        const i = indexOf(headers, label);
        return i >= 0 ? (cells[i] ?? null) : null;
      };
      const values = {
        faturamentoAtual: get("Fat. Atual"),
        faturamentoLimite: get("Fat. Limite"),
        reducaoLimite: get("Red. Limite"),
        faturamentoSimulacao: get("Fat. Simulação"),
        deltaSimulacao: get("Delta Simulação"),
        deltaAlcada: get("Delta Alçada")
      };
      return {
        headers, values,
        numeric: {
          faturamentoAtual: parseNumber(values.faturamentoAtual),
          faturamentoLimite: parseNumber(values.faturamentoLimite),
          reducaoLimitePct: parseNumber(values.reducaoLimite),
          faturamentoSimulacao: parseNumber(values.faturamentoSimulacao),
          deltaSimulacaoPct: parseNumber(values.deltaSimulacao),
          deltaAlcadaPct: parseNumber(values.deltaAlcada)
        }
      };
    }
    return null;
  }

  function selectedValue(cell, placeholderPattern) {
    if (!cell) return "";
    const selected = cell.querySelector(".ng-value-label, .ng-value .ng-value-label, [class*='ng-value-label']");
    if (selected) return text(selected).replace(/\bUP\b/g, "").trim();
    let value = text(cell);
    value = value.replace(placeholderPattern, " ")
      .replace(/\bUP\b/g, " ")
      .replace(/[×✕]/g, " ")
      .replace(/\s+/g, " ").trim();
    return value;
  }

  function parseExpandedFinancialRow(mainRow) {
    // A linha expandida é a próxima TR irmã da linha principal.
    const detailRow = mainRow.nextElementSibling;
    if (!detailRow || !detailRow.classList.contains("table-recomendacao-expanded")) {
      return { expandida: false, faturamentoAtual: null, faturamentoNovo: null };
    }
    const detailTable = detailRow.querySelector(".sf-simulacao-esteira-tabela-detalhe table");
    if (!detailTable) {
      return { expandida: true, faturamentoAtual: null, faturamentoNovo: null };
    }
    const detailRows = [...detailTable.querySelectorAll("tr")]
      .filter(row => row.closest("table") === detailTable);
    const header = detailRows.find(row => {
      const labels = rowCells(row).map(text);
      return labels.some(v => norm(v) === norm("Fat. Atual")) &&
             labels.some(v => norm(v) === norm("Fat. Para"));
    });
    if (!header) return { expandida: true, faturamentoAtual: null, faturamentoNovo: null };
    const headers = rowCells(header).map(text);
    const valuesRow = detailRows.slice(detailRows.indexOf(header) + 1)
      .find(row => rowCells(row).length >= headers.length);
    if (!valuesRow) return { expandida: true, faturamentoAtual: null, faturamentoNovo: null };
    const values = rowCells(valuesRow).map(text);
    const currentIndex = indexOf(headers, "Fat. Atual");
    const newIndex = indexOf(headers, "Fat. Para");
    const currentText = currentIndex >= 0 ? values[currentIndex] : null;
    const newText = newIndex >= 0 ? values[newIndex] : null;
    return {
      expandida: true,
      faturamentoAtual: currentText,
      faturamentoNovo: newText,
      faturamentoAtualValor: parseNumber(currentText),
      faturamentoNovoValor: parseNumber(newText)
    };
  }

  function parseLineTable(root) {
    const required = ["Número", "Tipo Negociação", "M Linha", "Plano De", "Exceção", "Plano Para"];
    for (const table of [...root.querySelectorAll("table")].filter(visible)) {
      const headerRow = findHeaderRow(table, required);
      if (!headerRow) continue;
      const headers = rowCells(headerRow).map(text);
      const ix = {
        numero: indexOf(headers, "Número"),
        negociacao: indexOf(headers, "Tipo Negociação"),
        mLinha: indexOf(headers, "M Linha"),
        planoDe: indexOf(headers, "Plano De"),
        excecao: indexOf(headers, "Exceção"),
        planoPara: indexOf(headers, "Plano Para")
      };
      const rows = tableRows(table).filter(row => row.closest("table") === table);
      const headerPosition = rows.indexOf(headerRow);
      const lines = rows.slice(headerPosition + 1).filter(row => {
        // Captura linhas principais visíveis; detalhes são lidos por relação de irmãos,
        // mesmo se estiverem recolhidos/ocultos no layout.
        return !row.classList.contains("table-recomendacao-expanded") &&
          rowCells(row).length >= required.length;
      }).map(row => {
        const cells = rowCells(row);
        const cellText = i => i >= 0 ? text(cells[i]) : "";
        const phoneCell = cellText(ix.numero);
        const phoneMatch = phoneCell.match(/(?:\+?55\s*)?(?:\(\d{2}\)\s*|\d{2}\s*)?\d{4,5}[-\s]?\d{4}/);
        const dddMatch = phoneCell.match(/\((\d{2})\)/) || phoneCell.match(/(?:^|\D)(\d{2})\s*\d{4,5}[-\s]?\d{4}/);
        const statusMatch = phoneCell.match(/Não elegível para Migração|Elegível para Migração/i);
        const negotiation = selectedValue(cells[ix.negociacao], /Selecione/gi);
        const plan = selectedValue(cells[ix.planoPara], /Selecione o Plano|Selecione/gi);
        const exceptionInput = ix.excecao >= 0 ? cells[ix.excecao]?.querySelector('input[type="checkbox"]') : null;
        const firstCheckbox = row.querySelector('td:first-child input[type="checkbox"]');
        const financial = parseExpandedFinancialRow(row);
        const mLineText = cellText(ix.mLinha);
        const mLine = Number(String(mLineText).replace(",", ".").match(/-?\d+(?:\.\d+)?/)?.[0]);
        return {
          numero: phoneMatch ? clean(phoneMatch[0]) : phoneCell,
          ddd: dddMatch ? (dddMatch[1] || dddMatch[1]) : "—",
          statusElegibilidade: statusMatch ? statusMatch[0] : null,
          tipoNegociacao: negotiation,
          mLinha: mLineText,
          planoDe: cellText(ix.planoDe),
          planoPara: plan,
          indicadorUpgrade: /\bUP\b/.test(cellText(ix.planoPara)),
          excecaoMarcada: !!exceptionInput?.checked,
          excecaoHabilitada: exceptionInput ? !exceptionInput.disabled : null,
          selecionada: !!firstCheckbox?.checked,
          faixa: Number.isFinite(mLine) ? (mLine <= 6 ? "M0 a M6" : mLine <= 14 ? "M7 a M14" : "M15+") : "Faixa não identificada",
          ...financial
        };
      }).filter(line => line.numero || line.planoDe || line.mLinha);
      const paginationText = text(root).match(/(?:page|página)\s*1\s*(?:\/|de)\s*(\d+)/i);
      return {
        headers,
        totalLinhasVisiveis: lines.length,
        linhas: lines,
        paginacao: paginationText ? { paginaAtual: 1, totalPaginas: Number(paginationText[1]) } : null
      };
    }
    return null;
  }

  function summarizeGroups(lines) {
    const definitions = [
      { faixa: "M0 a M6", test: line => line.faixa === "M0 a M6" },
      { faixa: "M7 a M14", test: line => line.faixa === "M7 a M14" },
      { faixa: "M15+", test: line => line.faixa === "M15+" }
    ];
    return definitions.map(group => {
      const members = lines.filter(group.test);
      const missing = members.filter(line =>
        line.faturamentoAtualValor === null || line.faturamentoNovoValor === null
      );
      const current = members.reduce((sum, line) => sum + (line.faturamentoAtualValor ?? 0), 0);
      const next = members.reduce((sum, line) => sum + (line.faturamentoNovoValor ?? 0), 0);
      const complete = members.length > 0 && missing.length === 0;
      const growth = complete && current !== 0 ? ((next - current) / current) * 100 : null;
      let crm = "Não calculado";
      if (group.faixa === "M0 a M6") crm = "FORA DO MAILING";
      else if (complete && growth !== null) {
        if (group.faixa === "M7 a M14") {
          crm = growth > 10 ? "UPGRADE" : "FORA DO MAILING";
        } else {
          crm = growth < 0 ? "DOWNGRADE" : growth >= 5 ? "UPGRADE" : "PADRÃO";
        }
      }
      return {
        faixa: group.faixa,
        quantidade: members.length,
        faturamentoAtual: complete ? current : null,
        faturamentoNovo: complete ? next : null,
        crescimentoPct: growth,
        resultadoCRM: crm,
        linhasSemFaturamento: missing.length,
        dadosCompletos: members.length === 0 || complete
      };
    });
  }

  function summarizeOrder(lines, faixaResumo) {
    // O tipo do produto é determinado pelo resultado agregado da faixa M,
    // nunca pelo selo UP isolado no seletor de Plano Para.
    const resultByBand = new Map((faixaResumo || []).map(group => [group.faixa, group.resultadoCRM]));
    const groups = new Map();

    for (const line of lines) {
      const resultadoFaixa = resultByBand.get(line.faixa) || "Não calculado";
      let tipo;
      if (resultadoFaixa === "UPGRADE") tipo = "MIG MOVEL UP";
      else if (resultadoFaixa === "PADRÃO") tipo = "MIG MOVEL PADRAO";
      else if (resultadoFaixa === "DOWNGRADE") tipo = "MIG MOVEL DOWN";
      else if (resultadoFaixa === "FORA DO MAILING") tipo = "FORA DO MAILING";
      else tipo = "AGUARDANDO ANÁLISE";

      const plan = clean(line.planoPara).replace(/\bUP\b/g, "").trim() || "Plano não identificado";
      const ddd = line.ddd || "—";
      const base = "BASE";
      const key = `${tipo}|${base}|${ddd}|${plan}`;
      if (!groups.has(key)) groups.set(key, {
        tipo, base, ddd, plano: plan, qtd: 0, total: 0,
        totalFm: 0, valoresCompletos: true
      });
      const item = groups.get(key);
      item.qtd += 1;
      if (line.faturamentoNovoValor === null || line.faturamentoNovoValor === undefined) {
        item.valoresCompletos = false;
      } else {
        item.total += line.faturamentoNovoValor;
      }
    }

    const order = [...groups.values()].map(item => ({
      ...item,
      valorUnitario: item.qtd && item.valoresCompletos ? item.total / item.qtd : null,
      total: item.valoresCompletos ? item.total : null
    }));
    const rank = { "MIG MOVEL UP": 0, "MIG MOVEL PADRAO": 1, "MIG MOVEL DOWN": 2, "FORA DO MAILING": 3, "AGUARDANDO ANÁLISE": 4 };
    return order.sort((a,b) =>
      (rank[a.tipo] ?? 9) - (rank[b.tipo] ?? 9) ||
      String(a.ddd).localeCompare(String(b.ddd)) ||
      a.plano.localeCompare(b.plano)
    );
  }

  function findPopupRoot(doc) {
    const selectors = [
      ".sf-recomendacao-editar",
      ".sf-recomendacao-accordion",
      "app-financeiro-faturameto-migracao"
    ];
    const candidates = [...doc.querySelectorAll(selectors.join(","))].filter(visible);
    const matching = candidates.filter(el => {
      const content = norm(text(el));
      return content.includes("recomendacao movel") && content.includes("analise de migracao");
    });
    // Prefer the smallest matching container to avoid selecting the entire page.
    matching.sort((a, b) => a.querySelectorAll("*").length - b.querySelectorAll("*").length);
    return matching[0] || null;
  }


  function capture(doc = document) {
    const root = findPopupRoot(doc);
    if (!root) return {
      found: false, status: "popup_nao_encontrado",
      message: "Popup não encontrado. Abra “Recomendação Móvel por Linhas - Lista de Telefones”."
    };
    const analysis = parseAnalysisTable(root);
    const lineTable = parseLineTable(root);
    const warnings = [];
    let grupos = [];
    if (lineTable) {
      grupos = summarizeGroups(lineTable.linhas);
      lineTable.resumoPedido = summarizeOrder(lineTable.linhas, grupos);
      const collapsed = lineTable.linhas.filter(line => !line.expandida);
      const missing = lineTable.linhas.filter(line =>
        line.faturamentoAtualValor === null || line.faturamentoNovoValor === null
      );
      if (collapsed.length) warnings.push(`${collapsed.length} linha(s) estão recolhidas e não expõem Fat. Atual/Fat. Para no DOM disponível. Se o Simplifique só carregar esses valores ao expandir, não é possível calculá-los sem abrir a linha; nenhuma linha será aberta automaticamente.`);
      if (missing.length) warnings.push(`${missing.length} linha(s) sem Fat. Atual ou Fat. Para; os totais das respectivas faixas não serão apresentados como completos.`);
    }
    if (!analysis) warnings.push("Tabela Análise de Migração não localizada.");
    if (!lineTable) warnings.push("Tabela de telefones não localizada.");
    if (lineTable && lineTable.totalLinhasVisiveis === 0) warnings.push("A tabela foi encontrada, mas não há linhas visíveis.");
    return {
      found: true,
      status: analysis && lineTable ? "capturado" : "parcial",
      popup: "Recomendação Móvel por Linhas - Lista de Telefones",
      capturedAt: new Date().toISOString(),
      analiseMigracao: analysis,
      tabelaTelefones: lineTable,
      resumoPorFaixa: grupos,
      resumoPedido: lineTable?.resumoPedido || [],
      warnings
    };
  }

  globalThis.NexusSmartMigrateParser = { capture };
})();
