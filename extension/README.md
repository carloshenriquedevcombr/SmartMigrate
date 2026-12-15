# Nexus SmartMigrate — Popup 0.3.0

Extensão Chrome Manifest V3 focada exclusivamente no popup **Recomendação Móvel por Linhas - Lista de Telefones** do Simplifique.

## Correções desta versão
- Recuperação automática: se o content script não responder, o painel tenta injetar o leitor na aba ativa e repetir a captura.
- Permissão `scripting` limitada pelo host permission ao domínio `book2.simplifiquevivoemp.com.br`.
- Leitura das tabelas mais tolerante à estrutura HTML: identifica cabeçalhos em linhas `tr`, mesmo quando não estão em `thead`.
- Captura separada de elegibilidade, negociação, plano de origem/destino, indicador UP, exceção e estado de seleção.
- Mostra quantidade de linhas capturadas e, quando identificável, paginação.
- Evita inicializar duas vezes o observador do content script.

## Instalação / atualização
1. Extraia o ZIP em uma pasta.
2. Acesse `chrome://extensions`.
3. Remova ou desative a versão anterior para evitar confusão.
4. Ative **Modo do desenvolvedor**.
5. Clique em **Carregar sem compactação** e selecione a pasta `nexus-smartmigrate-popup-v0.3.0`.
6. Abra ou atualize o Simplifique em `https://book2.simplifiquevivoemp.com.br/`.
7. Abra o popup alvo e o painel Nexus.
8. Clique em **Capturar popup agora**.

Se a extensão já estiver carregada sem compactação, use o botão de recarregar na página `chrome://extensions` e atualize a aba do Simplifique.

## Segurança e limites
- Somente leitura do DOM visível do popup.
- Não acessa endpoints, cookies, tokens, armazenamento do CRM nem tráfego de rede.
- Não envia dados para servidores externos.
- Não persiste dados em `storage`.
- Não clica em controles, não marca/desmarca caixas, não altera `ng-select`, não aciona download/reprocessamento e nunca aciona **Concluir Migração**.
- Captura somente as linhas atualmente renderizadas/visíveis; não navega a paginação.
- Não calcula elegibilidade comercial nem recomenda planos. As regras oficiais ainda precisam ser confirmadas e integradas separadamente.

## Validação
A versão foi construída com base no DOM/HTML fornecido e no conteúdo textual da aba consultada. Isso não substitui um teste funcional na sessão autenticada do Chrome. Valide primeiro com um cliente de teste autorizado.


## Regras SmartMigrate 0.4.0
O motor classifica cada linha usando **Delta Simulação**:
- M0–M6: Manter plano atual; não alterar.
- M7–M14: acima de 10% = UP obrigatório; a bandeira UP é conferida. Até 10% = Fora do Mailing.
- M15–M22: >=5% = UP; 0% a 4,99% = Padrão; negativo = Fora do Mailing / não elegível.
- M23+: >=5% = UP; 0% a 4,99% = Padrão; negativo = DOWNGRADE.

Quando o percentual indicar UP mas a bandeira não for detectada no plano de destino, o resultado sinaliza conferência em vez de presumir que a bandeira está correta. O motor é consultivo e não altera o CRM.


## Versão 0.5.0 — cálculo por faixa

- Lê `Fat. Atual` e `Fat. Para` na linha de detalhe expandida de cada telefone.
- Agrupa por M Linha: M0–M6, M7–M14 e M15+.
- Soma os faturamentos e calcula o crescimento por faixa.
- Não usa o Delta Simulação global para classificar linhas.
- Linhas recolhidas ou sem valores financeiros são sinalizadas; totais incompletos não são apresentados como válidos.
- Continua sendo uma extensão de leitura: não altera controles, planos ou dados do CRM.

**Importante:** esta versão calcula e apresenta os resultados por faixa. As classificações exibidas são regras de sinal para conferência (M7–M14 positivo = UPGRADE; M15+ negativo = DOWNGRADE); regras adicionais de corte/alçada ainda precisam ser formalizadas antes de automatizar todas as situações.


## Correção 0.5.1 — faixas de crescimento

- M7–M14: crescimento acima de 10% = UPGRADE; até 10% = FORA DO MAILING.
- M15+: crescimento negativo = DOWNGRADE; de 0% até 4,99% = PADRÃO; a partir de 5% = UPGRADE.


## Versão 0.5.2 — identidade visual Simplifique

- Interface clara com roxo, violeta, magenta e lavanda inspirados no popup do Simplifique.
- Cabeçalho, botão, cartões, tabela, estados e avisos ajustados para a nova paleta.
- Sem alteração na lógica de captura ou classificação.


## Versão 0.6.0 — relatório do pedido e leitura sem expansão automática

- Adiciona tabela no formato do relatório de pedido: Tipo, Base?, DDD, Plano, Valor, Qtd, Total, Vlr FM, Qtd FM e Total FM.
- Agrupa linhas por DDD e Plano Para; totaliza Fat. Para quando disponível.
- Mantém o resumo de faturamento por faixa.
- Não expande linhas, não aciona botões e não altera campos do CRM.
- Tenta ler a linha de detalhe já presente no DOM mesmo quando oculta.
- Se o CRM remover o detalhe do DOM ao recolher a linha, sinaliza que o valor não está disponível; não inventa valores.
- Vlr FM e Qtd FM não são calculados sem campos de origem explícitos; são exibidos como não disponíveis.


## Versão 0.6.1 — agrupamento conforme pedido do CRM

- O relatório separa os grupos por tipo de migração (MIG MOVEL UP ou MIG MOVEL PADRAO), DDD e plano de destino.
- Linhas com selo UP são agrupadas como MIG MOVEL UP.
- Linhas sem selo UP são agrupadas como MIG MOVEL PADRAO.
- Quantidade e total são somados por grupo usando Fat. Para capturado por linha.
- Mantém as cores e tons digitais do Manual da Marca Vivo.


## Versão 0.6.2 — regra das faixas M aplicada ao pedido

- A classificação do grupo (MIG MOVEL UP / MIG MOVEL PADRAO / MIG MOVEL DOWN) é derivada do resultado agregado da faixa M.
- O selo UP do seletor de plano não determina sozinho o tipo do pedido.
- M7–M14: UPGRADE quando crescimento >10%; caso contrário, FORA DO MAILING.
- M15+: DOWNGRADE quando negativo; PADRÃO de 0% a 4,99%; UPGRADE a partir de 5%.
- Depois da classificação, agrupa por tipo, DDD e Plano Para.


## Versão 0.8.0 — aba Fatura (Portal Info B2B)

- Nova aba **Fatura** no painel. Abre sozinha quando a aba ativa é `https://www.portalinfob2b.com.br/` (Visão Cliente › Visão 360).
- Lê a seção **Fatura Móvel** do Mês Referência escolhido e recalcula a cada troca de mês.
- Cálculo:
  - Internet líquida = (INTERNET MOVEL 10GB EMP 4G + INTERNET BOX 100GB EMP 4G) − |DESC 24 MESES INTERNET R$ 100|
  - Fatura sem internet = Total − Internet líquida
  - **Valor real** = Fatura sem internet − serviços obrigatórios
- Serviços obrigatórios (nome exato): Vivo News, Vivo News Light, Serviço Gestão Dados Empresas, Serviço Gestão Voz Empresas, Skeelo V5, Skeelo V2, Vivo Gestão Dispositivo Standard, Vivo Gestão Dispositivo Start, Volte Wifi. A lista fica em `core/fatura.js` (`SERVICOS_OBRIGATORIOS`).
- Tabela **Meses analisados** compara os meses lidos do mesmo CNPJ (só em memória; some ao fechar o painel).
- Aviso quando a soma dos itens não bate com o Total, ou quando falta internet/desconto no mês.
- Somente leitura: não troca o mês, não clica no portal, não envia dados para fora.
- Testes: `node --test extension/tests/*.test.js` (agosto R$ 391,66; setembro R$ 156,52; outubro R$ 391,66).
- A aba Migração e as regras de faixa não mudaram.

## Versão 0.8.1 — composição e alertas da Fatura

- **Composição da fatura**: itens agrupados em Descontos, Planos de voz (Smart), Planos de dados (Internet), Serviços de gestão, SVA (Skeelo, News, Gestão Dispositivo) e Uso/gratuidades, com valor e % do Total. Item com valor fora desses grupos aparece em "Outros".
- **Alerta de desconto com prazo** (ex.: DESC 24 MESES): mostra quanto a fatura fica sem o desconto (agosto: R$ 842,67). O portal não mostra quando o desconto começou.
- **Mês fora do padrão**: na tabela de meses, o mês com Total mais de 30% longe da mediana é destacado como possível pró-rata (setembro: −65,43%).
- Nova coluna "Sem desconto" em Meses analisados.
- O Valor real e as regras de faixa não mudaram.

## Versão 0.8.2 — foco no que foi contratado fora do modelo

- A aba Fatura passa a mostrar **só os planos e serviços contratados além do modelo**: tira INTERNET MOVEL 10GB EMP 4G, INTERNET BOX 100GB EMP 4G, o DESC 24 MESES e os serviços obrigatórios. Itens de R$ 0,00 não entram.
- Lista separada em Plano (SMART EMPRESAS) e Serviço, com quantidade e valor. A soma é o valor real da fatura (agosto: 11 itens, R$ 391,66).
- O que foi retirado fica num bloco recolhido. A composição por grupo e o alerta de desconto (0.8.1) saíram da tela.

## Versão 0.9.0 — aba Abordagem

- Nova aba **Abordagem**, que junta a migração capturada no Simplifique com a fatura lida no Portal Info B2B (os dois ficam guardados no painel enquanto ele está aberto; trocar de site não troca de aba).
- Mostra, em cartões: fatura móvel hoje → depois (Total − Fat. Atual das linhas migradas + Fat. Para), internet total do cliente hoje → depois (GB pelo nome dos planos: Smart + Internet 10GB + Box) e o resumo das linhas em migração.
- Tabela simples das linhas: quantidade, plano de → para, GB e valor por linha.
- **Texto para o cliente** pronto, com botão Copiar.
- **Conciliação** recolhida: para cada linha migrada, separa da fatura o plano (Plano De), as Gestões Dados/Voz Empresas e o Skeelo/News que mais se aproxima da Fat. Atual da linha; lista o que fica fora da migração.
- Exemplo (outubro): fatura R$ 642,67 → R$ 670,52 (+R$ 27,85); internet 162,5 GB → 268,5 GB; linhas migradas 9 GB → 115 GB; sobra R$ 243,64.
