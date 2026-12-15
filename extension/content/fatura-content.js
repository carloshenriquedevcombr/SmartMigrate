// Leitor da Fatura Móvel no Portal Info B2B (Visão Cliente). Somente leitura: não clica,
// não troca o Mês Referência e não envia dados para fora do navegador.
(() => {
  if (globalThis.__NEXUS_FATURA_CONTENT__) return;
  globalThis.__NEXUS_FATURA_CONTENT__ = true;

  let last = "";
  let timer = null;

  function cnpjAtual() {
    for (const input of document.querySelectorAll("input")) {
      const digits = String(input.value || "").replace(/\D/g, "");
      if (digits.length === 14) return digits;
    }
    return null;
  }

  // Envia só o trecho entre "Mês Referência" e "Fixa Básica", que é o que o painel usa.
  function trechoFatura() {
    const texto = document.body?.innerText || "";
    const iFatura = texto.search(/^\s*Fatura M[óo]vel\s*$/m);
    if (iFatura < 0) return "";
    const antes = texto.slice(0, iFatura);
    const mesMatches = [...antes.matchAll(/M[êe]s Refer[êe]ncia/g)];
    const inicio = mesMatches.length ? mesMatches[mesMatches.length - 1].index : iFatura;
    const resto = texto.slice(iFatura);
    const iFim = resto.search(/^\s*Fixa B[áa]sica\s*$/m);
    return texto.slice(inicio, iFim >= 0 ? iFatura + iFim : undefined);
  }

  function snapshot() {
    return { url: location.href, cnpj: cnpjAtual(), texto: trechoFatura(), capturedAt: new Date().toISOString() };
  }

  function send(reason) {
    const data = snapshot();
    const key = `${data.cnpj}|${data.texto}`;
    if (key === last && reason === "auto") return;
    last = key;
    chrome.runtime.sendMessage({ type: "NEXUS_FATURA_CAPTURE", reason, data }).catch(() => {});
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "NEXUS_CAPTURE_FATURA") {
      try { sendResponse({ ok: true, data: snapshot() }); }
      catch (error) { sendResponse({ ok: false, error: String(error?.message || error) }); }
    }
    return true;
  });

  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => send("auto"), 700);
  });
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }
})();
