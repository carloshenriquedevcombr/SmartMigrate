/*
 * Nexus SmartMigrate — análise da Fatura Móvel (Portal Info B2B › Visão Cliente › Visão 360).
 *
 * Lê o texto da seção "Fatura Móvel" e calcula:
 *   internetLiquida = (INTERNET MOVEL 10GB EMP 4G + INTERNET BOX 100GB EMP 4G) − |DESC 24 MESES INTERNET R$ 100|
 *   baseSemInternet = Total − internetLiquida
 *   valorReal       = baseSemInternet − soma dos serviços obrigatórios
 *
 * O portal mostra o desconto negativo (ex.: -R$ 200,00); o cálculo usa o valor absoluto,
 * ou seja, retira da fatura somente a parte de internet que o cliente paga de fato.
 *
 * Módulo puro (sem DOM): roda no painel lateral e no Node (testes).
 */
(() => {
  const clean = value => String(value ?? "").replace(/[ \s]+/g, " ").trim();
  const norm = value => clean(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

  const MESES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO",
    "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
  const MESES_EXIBICAO = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
    "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  // Itens de internet retirados do total.
  const ITENS_INTERNET = ["INTERNET MOVEL 10GB EMP 4G", "INTERNET BOX 100GB EMP 4G"];
  const ITEM_DESCONTO_INTERNET = "DESC 24 MESES INTERNET R$ 100";

  // Serviços obrigatórios dos planos (lista do Carlos, 15/12/2026). Comparação por nome exato,
  // sem acento: "VIVO NEWS" não pega "VIVO NEWS PLUS", "SKEELO V5" não pega "SKEELO V1"/"V10".
  const SERVICOS_OBRIGATORIOS = [
    "VIVO NEWS",
    "VIVO NEWS LIGHT",
    "SERVICO GESTAO DADOS EMPRESAS",
    "SERVICO GESTAO VOZ EMPRESAS",
    "SKEELO V5",
    "SKEELO V2",
    "VIVO GESTAO DISPOSITIVO STANDARD",
    "VIVO GESTAO DISPOSITIVO START",
    "VOLTE WIFI"
  ];

  // Grupos informativos (análise do Carlos, 15/12/2026). A ordem importa: a primeira regra que casa vence.
  const GRUPOS = [
    { id: "desconto", rotulo: "Descontos", teste: n => /^DESC\b/.test(n) },
    { id: "plano_voz", rotulo: "Planos de voz (Smart)", teste: n => /^SMART EMPRESAS/.test(n) },
    { id: "plano_dados", rotulo: "Planos de dados (Internet)", teste: n => /^INTERNET (MOVEL|BOX) \d+GB/.test(n) },
    { id: "gestao", rotulo: "Serviços de gestão", teste: n => /^SERVICO GESTAO/.test(n) },
    { id: "sva", rotulo: "SVA (Skeelo, News, Gestão Dispositivo)", teste: n => /^(SKEELO|VIVO NEWS|VIVO GESTAO DISPOSITIVO)/.test(n) },
    { id: "uso", rotulo: "Uso e gratuidades", teste: () => true }
  ];

  function classificarItem(item) {
    const n = norm(item.nome);
    const grupo = GRUPOS.find(g => g.teste(n));
    if (grupo.id === "uso" && item.valor) return "outros";
    return grupo.id;
  }

  function agruparItens(itens) {
    const grupos = GRUPOS.map(g => ({ id: g.id, rotulo: g.rotulo, qtd: 0, valor: 0, itens: [] }));
    grupos.push({ id: "outros", rotulo: "Outros itens com valor", qtd: 0, valor: 0, itens: [] });
    for (const item of itens) {
      const g = grupos.find(x => x.id === classificarItem(item));
      g.itens.push(item);
      g.qtd += item.qtd || 0;
      g.valor = round2(g.valor + (item.valor || 0));
    }
    return grupos.filter(g => g.itens.length);
  }

  // Prazo do desconto ("DESC 24 MESES ...") — o portal não mostra quando começou.
  function descontosComPrazo(itens) {
    return itens
      .filter(i => /^DESC\b/.test(norm(i.nome)) && i.valor)
      .map(i => {
        const m = norm(i.nome).match(/(\d+)\s*MES(ES)?/);
        return { nome: i.nome, valor: i.valor, meses: m ? Number(m[1]) : null };
      });
  }

  const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  // "R$ 642,67" → 642.67 ; "-R$ 200,00" → -200 ; "R$ 1.507,48" → 1507.48
  function parseMoney(value) {
    const s = clean(value);
    const m = s.match(/(-)?\s*R\$\s*(-)?\s*([\d.]+(?:,\d{1,2})?)/);
    if (!m) return null;
    const n = Number(m[3].replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(n)) return null;
    return (m[1] || m[2]) ? -n : n;
  }

  function detectarMes(linhas) {
    for (const linha of linhas) {
      const n = norm(linha);
      const i = MESES.findIndex(mes => new RegExp(`(^|[^A-Z])${mes}([^A-Z]|$)`).test(n));
      if (i >= 0) return MESES_EXIBICAO[i];
    }
    return null;
  }

  /*
   * Recebe o innerText da página (ou só do trecho da fatura) e devolve
   * { encontrada, mes, total, itens: [{nome, qtd, valor}], avisos }.
   */
  function parseFaturaText(texto) {
    const linhas = String(texto ?? "").split(/\r?\n/).map(l => l.replace(/ /g, " ")).filter(l => clean(l));
    const avisos = [];
    const inicio = linhas.findIndex(l => norm(l) === "FATURA MOVEL");
    if (inicio < 0) {
      return { encontrada: false, mes: null, total: null, itens: [], avisos: ["Seção \"Fatura Móvel\" não encontrada na página. Abra Visão 360 e escolha o Mês Referência."] };
    }

    // Mês: entre "Mês Referência" e "Fatura Móvel".
    let mes = null;
    let idxMes = -1;
    for (let i = inicio - 1; i >= 0; i--) {
      if (norm(linhas[i]).startsWith("MES REFERENCIA")) { idxMes = i; break; }
    }
    if (idxMes >= 0) {
      const rotulo = norm(linhas[idxMes]).replace(/^MES REFERENCIA/, "");
      mes = detectarMes([rotulo, ...linhas.slice(idxMes + 1, inicio)]);
    }

    const fimRel = linhas.slice(inicio + 1).findIndex(l => {
      const n = norm(l);
      return n.startsWith("UTILIZACAO DENTRO DO PLANO") || n === "FIXA BASICA" || n.startsWith("TRAFEGO MEDIO");
    });
    const secao = linhas.slice(inicio + 1, fimRel < 0 ? undefined : inicio + 1 + fimRel);

    // Total: linha "Total" seguida do valor (mesma linha ou a próxima).
    let total = null;
    for (let i = 0; i < secao.length && total === null; i++) {
      const n = norm(secao[i]);
      if (!n.startsWith("TOTAL")) continue;
      total = parseMoney(secao[i]);
      if (total === null && i + 1 < secao.length) total = parseMoney(secao[i + 1]);
    }

    const itens = [];
    for (const linha of secao) {
      let nome, qtd, valorTxt;
      const cols = linha.split("\t").map(clean).filter(Boolean);
      if (cols.length >= 3 && /^\d+$/.test(cols[cols.length - 2]) && parseMoney(cols[cols.length - 1]) !== null) {
        valorTxt = cols[cols.length - 1];
        qtd = Number(cols[cols.length - 2]);
        nome = cols.slice(0, -2).join(" ");
      } else {
        const m = clean(linha).match(/^(.+?)\s+(\d+)\s+(-?\s*R\$\s*-?\s*[\d.]+(?:,\d{1,2})?)$/);
        if (!m) continue;
        [, nome, qtd, valorTxt] = m;
        qtd = Number(qtd);
      }
      if (/^PRODUTO\s*\/\s*SERVICO/.test(norm(nome))) continue;
      itens.push({ nome: clean(nome), qtd, valor: parseMoney(valorTxt) });
    }

    if (total === null) avisos.push("Total da Fatura Móvel não identificado.");
    if (!itens.length) avisos.push("Nenhum item de Produto / Serviço identificado na Fatura Móvel.");
    if (!mes) avisos.push("Mês Referência não identificado.");
    return { encontrada: true, mes, total, itens, avisos };
  }

  function somarItens(itens, nomes) {
    const alvo = new Set(nomes.map(norm));
    const encontrados = itens.filter(item => alvo.has(norm(item.nome)));
    return { encontrados, soma: round2(encontrados.reduce((s, item) => s + (item.valor || 0), 0)) };
  }

  /*
   * Aplica a fórmula do Carlos sobre o resultado de parseFaturaText.
   */
  function calcularFatura(fatura, opcoes = {}) {
    const obrigatorios = opcoes.servicosObrigatorios || SERVICOS_OBRIGATORIOS;
    const avisos = [...(fatura?.avisos || [])];
    const itens = fatura?.itens || [];
    const total = fatura?.total ?? null;

    const internet = somarItens(itens, ITENS_INTERNET);
    const desconto = somarItens(itens, [ITEM_DESCONTO_INTERNET]);
    const descontoAbs = round2(Math.abs(desconto.soma));
    const internetLiquida = round2(internet.soma - descontoAbs);
    const servicos = somarItens(itens, obrigatorios);

    ITENS_INTERNET.forEach(nome => {
      if (!internet.encontrados.some(i => norm(i.nome) === norm(nome))) avisos.push(`Item "${nome}" não está na fatura deste mês (considerado R$ 0,00).`);
    });
    if (!desconto.encontrados.length) avisos.push(`Desconto "${ITEM_DESCONTO_INTERNET}" não está na fatura deste mês (considerado R$ 0,00).`);

    const somaItens = round2(itens.reduce((s, i) => s + (i.valor || 0), 0));
    if (total !== null && itens.length && Math.abs(somaItens - total) > 0.05) {
      avisos.push(`A soma dos itens (${formatBRL(somaItens)}) difere do Total da fatura (${formatBRL(total)}). Confira se todos os itens foram lidos.`);
    }

    const descontos = descontosComPrazo(itens);
    const totalDescontos = round2(descontos.reduce((acc, d) => acc + d.valor, 0));
    const totalSemDesconto = total === null ? null : round2(total - totalDescontos);
    const alertas = [];
    descontos.forEach(d => alertas.push(
      `Desconto com prazo: "${d.nome}" (${formatBRL(d.valor)}${d.meses ? `, ${d.meses} meses` : ""}). Quando acabar, a fatura vai a ${formatBRL(totalSemDesconto)} sem mudar de plano. O portal não mostra quando o desconto começou.`
    ));

    const baseSemInternet = total === null ? null : round2(total - internetLiquida);
    const valorReal = baseSemInternet === null ? null : round2(baseSemInternet - servicos.soma);

    // O que o cliente contratou além do modelo fixo: tudo com valor, exceto internet 10GB/Box,
    // o desconto da internet e os serviços obrigatórios.
    const fora = new Set([...ITENS_INTERNET, ITEM_DESCONTO_INTERNET, ...obrigatorios].map(norm));
    const contratados = itens
      .filter(i => i.valor && !fora.has(norm(i.nome)))
      .map(i => ({ ...i, tipo: classificarItem(i) === "plano_voz" ? "Plano" : "Serviço" }))
      .sort((a, b) => (a.tipo === b.tipo ? b.valor - a.valor : a.tipo === "Plano" ? -1 : 1));
    const totalContratados = round2(contratados.reduce((acc, i) => acc + i.valor, 0));
    if (valorReal !== null && Math.abs(totalContratados - valorReal) > 0.05) {
      avisos.push(`A soma dos contratados (${formatBRL(totalContratados)}) difere do valor real (${formatBRL(valorReal)}). Confira itens com valor que a extensão não reconheceu.`);
    }

    return {
      mes: fatura?.mes ?? null,
      total,
      internetBruta: internet.soma,
      itensInternet: internet.encontrados,
      descontoInternet: desconto.soma,
      internetLiquida,
      baseSemInternet,
      servicosObrigatorios: servicos.encontrados,
      totalServicosObrigatorios: servicos.soma,
      valorReal,
      somaItens,
      grupos: agruparItens(itens),
      descontos,
      totalSemDesconto,
      itens,
      contratados,
      totalContratados,
      alertas,
      avisos
    };
  }

  /*
   * Compara os meses lidos do mesmo cliente. Um mês com Total muito abaixo da mediana
   * costuma ser fatura proporcional (pró-rata), como setembro no exemplo (≈ 40% de agosto).
   */
  function mesesForaDoPadrao(resultados, limite = 0.3) {
    const totais = resultados.map(r => r.total).filter(v => v !== null && v !== undefined).sort((a, b) => a - b);
    if (totais.length < 2) return [];
    const meio = Math.floor(totais.length / 2);
    const mediana = totais.length % 2 ? totais[meio] : (totais[meio - 1] + totais[meio]) / 2;
    if (!mediana) return [];
    return resultados
      .filter(r => r.total !== null && Math.abs(r.total - mediana) / mediana > limite)
      .map(r => ({ mes: r.mes, total: r.total, mediana: round2(mediana), variacaoPct: round2((r.total / mediana - 1) * 100) }));
  }

  function formatBRL(value) {
    if (value === null || value === undefined) return "—";
    return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  const api = {
    parseMoney, parseFaturaText, calcularFatura, formatBRL, classificarItem, agruparItens, mesesForaDoPadrao,
    SERVICOS_OBRIGATORIOS, ITENS_INTERNET, ITEM_DESCONTO_INTERNET, MESES_EXIBICAO
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.NexusFatura = api;
})();
