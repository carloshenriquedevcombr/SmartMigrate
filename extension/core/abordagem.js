/*
 * Nexus SmartMigrate — abordagem do cliente na migração.
 *
 * Junta a captura do Simplifique (linhas em migração: Plano De, Plano Para, Fat. Atual, Fat. Para)
 * com a Fatura Móvel do Portal Info B2B e calcula:
 *   - fatura hoje x depois (Total − Fat. Atual das linhas migradas + Fat. Para);
 *   - internet (GB) das linhas migradas e do cliente inteiro, hoje x depois;
 *   - conciliação: quais itens da fatura são das linhas migradas e o que sobra.
 *
 * Módulo puro (sem DOM): roda no painel e no Node (testes). Depende de core/fatura.js.
 */
(() => {
  const F = (typeof module !== "undefined" && module.exports) ? require("./fatura.js") : globalThis.NexusFatura;

  const clean = v => String(v ?? "").replace(/[ \s]+/g, " ").trim();
  const norm = v => clean(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  // "Smart Empresas 0.5GB Mas" → 0.5 ; "INTERNET BOX 100GB EMP 4G" → 100
  function gbDoPlano(nome) {
    const m = norm(nome).match(/(\d+(?:[.,]\d+)?)\s*GB/);
    return m ? Number(m[1].replace(",", ".")) : null;
  }
  const fmtGB = n => n === null || n === undefined ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB`;

  // Nome do plano sem sufixos do portal ("MAS", "UP"), para comparar Simplifique x fatura.
  const chavePlano = nome => norm(nome).replace(/\bUP\b/g, "").replace(/\bMAS\b/g, "").replace(/\s+/g, " ").trim();

  // Serviços que cada linha de voz carrega na fatura (1 de cada grupo por linha).
  const POR_LINHA_FIXOS = ["SERVICO GESTAO DADOS EMPRESAS", "SERVICO GESTAO VOZ EMPRESAS"];
  const GRUPOS_ESCOLHA = [
    { id: "skeelo", teste: n => /^SKEELO/.test(n), obrigatorio: true },
    { id: "news", teste: n => /^VIVO NEWS/.test(n), obrigatorio: true },
    { id: "dispositivo", teste: n => /^VIVO GESTAO DISPOSITIVO/.test(n), obrigatorio: false }
  ];

  /*
   * Estoque de unidades da fatura: cada item vira { nome, restante, unit }.
   */
  function estoqueDaFatura(itens) {
    return itens.filter(i => i.qtd > 0).map(i => ({ nome: i.nome, chave: norm(i.nome), restante: i.qtd, qtd: i.qtd, valor: i.valor || 0, unit: (i.valor || 0) / i.qtd }));
  }
  function retirar(estoque, item, usados) {
    item.restante -= 1;
    const u = usados.get(item.nome) || { nome: item.nome, qtd: 0, valor: 0 };
    u.qtd += 1; u.valor += item.unit;
    usados.set(item.nome, u);
  }

  /*
   * Para uma linha migrada, separa da fatura: 1 unidade do plano (Plano De), as gestões fixas e a
   * combinação de Skeelo / News / Gestão Dispositivo que mais se aproxima da Fat. Atual da linha.
   */
  function alocarLinha(estoque, linha, usados) {
    const resultado = { numero: linha.numero, planoDe: linha.planoDe, itens: [], custo: 0, exato: true, observacao: null };
    const pega = item => { retirar(estoque, item, usados); resultado.itens.push({ nome: item.nome, valor: item.unit }); resultado.custo += item.unit; };

    const chave = chavePlano(linha.planoDe);
    const plano = estoque.find(i => i.restante > 0 && /^SMART EMPRESAS/.test(i.chave) && chavePlano(i.nome) === chave)
      || estoque.find(i => i.restante > 0 && /^SMART EMPRESAS/.test(i.chave) && gbDoPlano(i.nome) === gbDoPlano(linha.planoDe));
    if (!plano) {
      resultado.exato = false;
      resultado.observacao = `Plano "${linha.planoDe}" não encontrado na fatura.`;
      return resultado;
    }
    pega(plano);
    POR_LINHA_FIXOS.forEach(nome => { const i = estoque.find(x => x.restante > 0 && x.chave === nome); if (i) pega(i); });

    const alvo = linha.faturamentoAtualValor;
    if (alvo === null || alvo === undefined) {
      resultado.exato = false;
      resultado.observacao = "Sem Fat. Atual da linha: Skeelo/News não atribuídos.";
      return resultado;
    }
    const opcoes = GRUPOS_ESCOLHA.map(g => {
      const lista = estoque.filter(i => i.restante > 0 && g.teste(i.chave));
      return g.obrigatorio && lista.length ? lista : [null, ...lista];
    });
    let melhor = null;
    const combinar = (k, escolha, soma) => {
      if (k === opcoes.length) {
        const diff = Math.abs(resultado.custo + soma - alvo);
        if (!melhor || diff < melhor.diff - 1e-9) melhor = { diff, escolha: [...escolha] };
        return;
      }
      for (const item of opcoes[k]) { escolha.push(item); combinar(k + 1, escolha, soma + (item?.unit || 0)); escolha.pop(); }
    };
    combinar(0, [], 0);
    (melhor?.escolha || []).filter(Boolean).forEach(pega);
    resultado.custo = round2(resultado.custo);
    resultado.diferenca = round2(resultado.custo - alvo);
    if (Math.abs(resultado.diferenca) > 0.5) {
      resultado.exato = false;
      resultado.observacao = `Composição difere ${F.formatBRL(resultado.diferenca)} da Fat. Atual.`;
    }
    return resultado;
  }

  function linhasEmMigracao(migracao) {
    const linhas = migracao?.tabelaTelefones?.linhas || [];
    return linhas.filter(l => clean(l.planoPara) && !/selecione/i.test(l.planoPara) && !/^n[aã]o/i.test(clean(l.tipoNegociacao)));
  }

  function agruparPlanos(linhas) {
    const grupos = new Map();
    for (const l of linhas) {
      const de = clean(l.planoDe), para = clean(l.planoPara).replace(/\bUP\b/g, "").trim();
      const k = `${norm(de)}|${norm(para)}`;
      if (!grupos.has(k)) grupos.set(k, { planoDe: de, planoPara: para, qtd: 0, atual: 0, novo: 0, valoresCompletos: true, gbDe: gbDoPlano(de), gbPara: gbDoPlano(para) });
      const g = grupos.get(k);
      g.qtd += 1;
      if (l.faturamentoAtualValor == null || l.faturamentoNovoValor == null) g.valoresCompletos = false;
      g.atual += l.faturamentoAtualValor || 0;
      g.novo += l.faturamentoNovoValor || 0;
    }
    return [...grupos.values()].map(g => ({
      ...g,
      atual: round2(g.atual), novo: round2(g.novo),
      atualPorLinha: g.valoresCompletos ? round2(g.atual / g.qtd) : null,
      novoPorLinha: g.valoresCompletos ? round2(g.novo / g.qtd) : null
    }));
  }

  /*
   * migracao: objeto da captura do Simplifique (NexusSmartMigrateParser.capture).
   * fatura:   resultado de NexusFatura.calcularFatura (precisa de itens: passe `itens` junto).
   */
  function calcularAbordagem(migracao, fatura, itensFatura) {
    const avisos = [];
    const linhas = linhasEmMigracao(migracao);
    const grupos = agruparPlanos(linhas);
    const num = migracao?.analiseMigracao?.numeric || {};

    const somaLinhas = campo => linhas.every(l => l[campo] != null) ? round2(linhas.reduce((s, l) => s + l[campo], 0)) : null;
    const fatAtualMig = somaLinhas("faturamentoAtualValor") ?? num.faturamentoAtual ?? null;
    const fatNovoMig = somaLinhas("faturamentoNovoValor") ?? num.faturamentoSimulacao ?? null;
    if (linhas.length && somaLinhas("faturamentoAtualValor") === null) avisos.push("Nem todas as linhas têm Fat. Atual; usei o Fat. Atual da Análise de Migração.");

    const gbMigHoje = linhas.reduce((s, l) => s + (gbDoPlano(l.planoDe) || 0), 0);
    const gbMigDepois = linhas.reduce((s, l) => s + (gbDoPlano(l.planoPara) || 0), 0);
    linhas.forEach(l => { if (gbDoPlano(l.planoPara) === null) avisos.push(`Não identifiquei os GB do plano "${clean(l.planoPara)}".`); });

    const out = {
      linhas: linhas.length, grupos, fatAtualMig, fatNovoMig,
      deltaMig: fatAtualMig != null && fatNovoMig != null ? round2(fatNovoMig - fatAtualMig) : null,
      gbMigHoje: round2(gbMigHoje), gbMigDepois: round2(gbMigDepois),
      fatura: null, avisos
    };
    if (!linhas.length) avisos.push("Nenhuma linha em migração capturada. Abra o popup Recomendação Móvel no Simplifique.");

    if (!fatura || fatura.total == null) {
      avisos.push("Fatura Móvel não lida. Abra a Visão 360 no Portal Info B2B para completar a abordagem.");
      return out;
    }
    const itens = itensFatura || fatura.itens || [];
    const planosFatura = itens.filter(i => /^(SMART EMPRESAS|INTERNET (MOVEL|BOX) \d)/.test(norm(i.nome)) && gbDoPlano(i.nome) !== null);
    const gbHoje = round2(planosFatura.reduce((s, i) => s + gbDoPlano(i.nome) * i.qtd, 0));
    const gbVozHoje = round2(planosFatura.filter(i => /^SMART/.test(norm(i.nome))).reduce((s, i) => s + gbDoPlano(i.nome) * i.qtd, 0));

    // Conciliação item a item.
    const estoque = estoqueDaFatura(itens);
    const usados = new Map();
    const linhasAlocadas = linhas.map(l => alocarLinha(estoque, l, usados));
    linhasAlocadas.filter(l => l.observacao).forEach(l => avisos.push(`${l.numero || l.planoDe}: ${l.observacao}`));
    const foraInternet = new Set([...F.ITENS_INTERNET, F.ITEM_DESCONTO_INTERNET].map(norm));
    const sobra = estoque
      .filter(i => i.restante > 0 && i.valor && !foraInternet.has(i.chave))
      .map(i => ({ nome: i.nome, qtd: i.restante, unit: round2(i.unit), valor: round2(i.unit * i.restante) }))
      .sort((a, b) => b.valor - a.valor);

    const totalDepois = fatAtualMig != null && fatNovoMig != null ? round2(fatura.total - fatAtualMig + fatNovoMig) : null;
    out.fatura = {
      mes: fatura.mes,
      totalHoje: fatura.total,
      totalDepois,
      delta: totalDepois != null ? round2(totalDepois - fatura.total) : null,
      deltaPct: totalDepois != null && fatura.total ? round2((totalDepois / fatura.total - 1) * 100) : null,
      internetLiquida: fatura.internetLiquida,
      semInternet: fatura.baseSemInternet,
      sobraPorConta: fatAtualMig != null ? round2(fatura.baseSemInternet - fatAtualMig) : null,
      sobraPorItens: round2(sobra.reduce((s, i) => s + i.valor, 0)),
      sobra,
      linhasAlocadas,
      composicaoMig: [...usados.values()].map(u => ({ ...u, valor: round2(u.valor) })),
      gbHoje, gbVozHoje, gbDepois: round2(gbHoje - gbMigHoje + gbMigDepois),
      gbInternetFixa: round2(gbHoje - gbVozHoje)
    };
    const somaMig = round2(linhasAlocadas.reduce((s, l) => s + l.custo, 0));
    if (fatAtualMig != null && Math.abs(somaMig - fatAtualMig) > 1) {
      avisos.push(`Os itens da fatura das linhas migradas somam ${F.formatBRL(somaMig)} e o Simplifique mostra ${F.formatBRL(fatAtualMig)}. Confira se a fatura e a migração são do mesmo cliente e do mesmo mês.`);
    }
    return out;
  }

  function textoAbordagem(r) {
    if (!r?.linhas) return "";
    const brl = F.formatBRL;
    const partes = [];
    if (r.fatura) {
      partes.push(`Hoje a sua fatura móvel é de ${brl(r.fatura.totalHoje)} e vocês têm ${fmtGB(r.fatura.gbHoje)} de internet no total.`);
    }
    const linhasTxt = r.grupos.map(g => {
      const porLinha = g.atualPorLinha != null && g.novoPorLinha != null
        ? ` (de ${brl(g.atualPorLinha)} para ${brl(g.novoPorLinha)} por linha, ${g.novoPorLinha - g.atualPorLinha >= 0 ? "+" : ""}${brl(round2(g.novoPorLinha - g.atualPorLinha))})`
        : "";
      return `${g.qtd} ${g.qtd > 1 ? "linhas" : "linha"} de ${fmtGB(g.gbDe)} ${g.qtd > 1 ? "passam" : "passa"} para ${fmtGB(g.gbPara)}${porLinha}`;
    });
    partes.push(`Na migração, ${linhasTxt.join("; ")}.`);
    partes.push(`Nessas ${r.linhas} linhas a internet vai de ${fmtGB(r.gbMigHoje)} para ${fmtGB(r.gbMigDepois)} (${r.gbMigHoje ? `${Math.round(r.gbMigDepois / r.gbMigHoje)}x mais` : `+${fmtGB(r.gbMigDepois)}`}).`);
    if (r.fatura?.totalDepois != null) {
      partes.push(`A fatura fica em ${brl(r.fatura.totalDepois)} (${r.fatura.delta >= 0 ? "+" : ""}${brl(r.fatura.delta)} por mês) e a internet total sobe para ${fmtGB(r.fatura.gbDepois)}.`);
    } else if (r.deltaMig != null) {
      partes.push(`A diferença na fatura é de ${r.deltaMig >= 0 ? "+" : ""}${brl(r.deltaMig)} por mês.`);
    }
    return partes.join(" ");
  }

  const api = { calcularAbordagem, textoAbordagem, gbDoPlano, fmtGB, linhasEmMigracao };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.NexusAbordagem = api;
})();
