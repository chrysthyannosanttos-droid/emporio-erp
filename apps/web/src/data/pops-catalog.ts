export interface PopAnnotation {
  num: number;
  label: string;
  tx: number; // alvo X (0..1400)
  ty: number; // alvo Y (0..860)
  lx: number; // caixa etiqueta X
  ly: number; // caixa etiqueta Y
}

export interface PopImage {
  src: string;
  caption: string;
  annotations?: PopAnnotation[];
}

export interface PopStep {
  title: string;
  items: string[];
}

export interface PopModule {
  id: string;
  code: string;
  moduleName: string;
  sector: string;
  route: string;
  frequency: string;
  objective: string;
  images: PopImage[];
  steps: PopStep[];
  goldenRules: string[];
}

export const POPS_CATALOG: PopModule[] = [
  {
    id: "financeiro",
    code: "POP-01",
    moduleName: "Financeiro, Conciliação & Plano de Contas",
    sector: "Financeiro",
    route: "/finance",
    frequency: "Diário / Semanal / Mensal",
    objective:
      "Padronizar o lançamento de contas (internet, salários, energia, aluguel, fornecedores), a baixa semanal, a conciliação bancária no dia seguinte e a conferência geral do mês.",
    images: [
      {
        src: "/pops/real-finance-1-lancamento.png",
        caption: "Etapa 1 — Lançamento de Despesa / Conta Fixa com atalhos e frequência mensal",
        annotations: [
          { num: 1, label: "Tipo: Conta a Pagar ou Saída", tx: 455, ty: 245, lx: 110, ly: 210 },
          { num: 2, label: "Atalhos (Internet, Salário...)", tx: 525, ty: 345, lx: 110, ly: 345 },
          { num: 3, label: "Frequência: Única / Fixa / Parcelada", tx: 500, ty: 745, lx: 95, ly: 730 },
          { num: 4, label: "Confirmar Lançamento", tx: 605, ty: 825, lx: 820, ly: 810 },
        ],
      },
      {
        src: "/pops/real-finance-2-pagar.png",
        caption: "Etapa 2 — Fluxo semanal em Contas a Pagar (Esta Semana / Baixar / Baixar Marcadas)",
        annotations: [
          { num: 1, label: "Filtro rápido: Esta Semana", tx: 465, ty: 445, lx: 180, ly: 320 },
          { num: 2, label: "Marcar ou clicar em Baixar", tx: 1180, ty: 560, lx: 920, ly: 350 },
        ],
      },
      {
        src: "/pops/real-finance-3-conciliacao.png",
        caption: "Etapa 3 — Conciliação Bancária no dia seguinte (Ontem) conferindo com o extrato",
        annotations: [
          { num: 1, label: "Aba Dia Seguinte (Ontem)", tx: 310, ty: 485, lx: 120, ly: 345 },
          { num: 2, label: "Totais: Pago x Conferido x Falta", tx: 700, ty: 565, lx: 860, ly: 430 },
          { num: 3, label: "Conciliar ou ajustar valor", tx: 1210, ty: 710, lx: 950, ly: 760 },
        ],
      },
      {
        src: "/pops/real-finance-4-conferencia.png",
        caption: "Etapa 4 — Conferência Geral de Fim de Mês (Conciliados, Sem Conciliar e Em Aberto)",
        annotations: [
          { num: 1, label: "Escolher Mês / Ano", tx: 290, ty: 455, lx: 120, ly: 335 },
          { num: 2, label: "4 Blocos do Fechamento", tx: 700, ty: 555, lx: 780, ly: 410 },
          { num: 3, label: "Pendências para zerar o mês", tx: 520, ty: 715, lx: 160, ly: 770 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Lançamento de Contas (Internet, Salários, Despesas)",
        items: [
          "Clique em '+ Lançar Despesa / Conta' no topo do módulo Financeiro.",
          "Use os atalhos rápidos (Internet, Salário, Energia, Água, Aluguel, Contabilidade) ou digite a descrição.",
          "Informe Fornecedor/Colaborador, Vencimento, Categoria e Valor.",
          "Escolha 'Conta Única', 'Fixa Mensal' (repete de 2 a 24 meses) ou 'Parcelada' e confirme.",
        ],
      },
      {
        title: "2. Fluxo Semanal de Pagamentos (Baixa)",
        items: [
          "Na aba 'Contas a Pagar', clique no filtro rápido 'Esta Semana' (ou 'Vencidas' / 'Hoje').",
          "Clique em 'Baixar' (ou marque várias contas e clique em 'Baixar Marcadas').",
          "Informe a Data real do pagamento, a Forma/Origem (PIX, Dinheiro, Banco, Boleto, Cartão) e eventuais Juros/Descontos.",
        ],
      },
      {
        title: "3. Conciliação Bancária (Dia Seguinte)",
        items: [
          "No dia seguinte, abra a aba 'Conciliação & Mês' → 'Conferência do Dia Seguinte' (já abre em 'Ontem').",
          "Compare com o extrato do banco e clique em 'Conciliar' (ou use o lápis para ajustar centavos/tarifas se o banco debitou diferente).",
        ],
      },
      {
        title: "4. Conferência Geral de Fim de Mês & Plano de Contas",
        items: [
          "Em 'Conferência Geral do Mês', selecione o mês e confira os 4 blocos: Entradas, Pagos & Conciliados, Pagos SEM Conciliar e Em Aberto.",
          "Valide na aba 'Plano de Contas' o saldo de Bancos (1.1.1.03) e os totais por categoria no Grupo 5.",
        ],
      },
    ],
    goldenRules: [
      "Pago ≠ Conciliado: dar baixa registra o pagamento; conciliar confirma que saiu do extrato bancário pelo valor exato.",
      "O fechamento do mês só termina quando 'Pagos SEM Conciliar' estiver zerado.",
    ],
  },
  {
    id: "pdv",
    code: "POP-02",
    moduleName: "PDV Caixa & Fechamento de Turno",
    sector: "Vendas & Frente de Loja",
    route: "/pdv",
    frequency: "Contínuo / Por Turno",
    objective:
      "Orientar a abertura de caixa, registro de vendas no balcão, recebimento nas formas corretas, emissão de NFC-e e fechamento de turno sem divergências.",
    images: [
      {
        src: "/pops/real-pdv.png",
        caption: "Tela real da Frente de Caixa (PDV) — Leitura de produtos, pagamento e emissão de NFC-e",
        annotations: [
          { num: 1, label: "Bipar código ou buscar produto", tx: 360, ty: 210, lx: 110, ly: 115 },
          { num: 2, label: "Itens da venda / Quantidade", tx: 360, ty: 430, lx: 110, ly: 660 },
          { num: 3, label: "Total e Finalizar / Forma Pgto", tx: 1080, ty: 650, lx: 820, ly: 760 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Abertura do Caixa",
        items: [
          "Ao iniciar o turno, confira o fundo de troco físico na gaveta e informe o valor exato na abertura do PDV.",
        ],
      },
      {
        title: "2. Registro da Venda",
        items: [
          "Bipe o código de barras ou pesquise o produto pelo nome/código interno.",
          "Se houver cliente cadastrado ou venda no crediário, vincule o cliente antes de finalizar.",
        ],
      },
      {
        title: "3. Recebimento e Emissão Fiscal",
        items: [
          "Selecione a forma exata paga pelo cliente (Dinheiro, PIX, Débito, Crédito ou Crediário).",
          "Finalize a venda para emitir a NFC-e e entregue o cupom ao cliente.",
        ],
      },
      {
        title: "4. Sangria, Suprimento e Fechamento",
        items: [
          "Sempre registre sangrias ou reforços de troco pelo botão do caixa durante o expediente.",
          "Ao encerrar o turno, conte o dinheiro físico e os comprovantes antes de fechar o caixa.",
        ],
      },
    ],
    goldenRules: [
      "Nunca misture forma de pagamento no PDV: se pagou no PIX, lance em PIX; se foi dinheiro, lance em Dinheiro.",
      "Em caso de queda de internet, verifique as notas pendentes na Central Fiscal ao restabelecer a conexão.",
    ],
  },
  {
    id: "fiscal",
    code: "POP-03",
    moduleName: "Central Fiscal & SEFAZ (NFC-e / NF-e)",
    sector: "Fiscal & SEFAZ",
    route: "/fiscal",
    frequency: "Diário",
    objective:
      "Garantir que todas as notas emitidas estejam autorizadas na SEFAZ, tratar notas pendentes/rejeitadas e identificar notas emitidas em duplicidade.",
    images: [
      {
        src: "/pops/real-fiscal.png",
        caption: "Tela real da Central Fiscal & SEFAZ — Filtros, Repetidas < 2 min e visualização do Cupom",
        annotations: [
          { num: 1, label: "Resumo: Autorizadas e Pendentes", tx: 440, ty: 300, lx: 140, ly: 170 },
          { num: 2, label: "Retransmitir / Corrigir NCMs", tx: 810, ty: 480, lx: 820, ly: 370 },
          { num: 3, label: "Aba: Repetidas < 2 min", tx: 110, ty: 675, lx: 110, ly: 550 },
          { num: 4, label: "Ver Cupom no Modal / Cancelar", tx: 1180, ty: 780, lx: 820, ly: 670 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Conferência Diária de Notas Pendentes",
        items: [
          "Acesse 'Fiscal & Notas → Central Fiscal & SEFAZ' e clique na aba 'Pendentes / Rejeitadas'.",
          "Clique em 'Retransmitir' ou 'Corrigir NCM' conforme o motivo informado pela SEFAZ.",
        ],
      },
      {
        title: "2. Verificação de Notas Repetidas (< 2 min)",
        items: [
          "Use a aba 'Repetidas < 2 min' para localizar rapidamente cupons emitidos com o mesmo valor em intervalo menor que 2 minutos.",
          "Clique em 'Cupom' para visualizar os itens da nota direto no modal, sem sair da página.",
        ],
      },
      {
        title: "3. Cancelamento ou Inutilização",
        items: [
          "Para notas autorizadas dentro do prazo legal (até 30 min para NFC-e em AL), utilize 'Cancelar'. Fora do prazo, encaminhe a lista para a contabilidade.",
        ],
      },
    ],
    goldenRules: [
      "Não clique várias vezes seguidas em Emitir/Retransmitir sem aguardar a resposta da SEFAZ para evitar duplicidade.",
    ],
  },
  {
    id: "radar",
    code: "POP-04",
    moduleName: "Radar XML & Entrada de Notas (NF-e)",
    sector: "Fiscal & Compras",
    route: "/invoices",
    frequency: "Diário / Na chegada de mercadoria",
    objective:
      "Baixar automaticamente as notas fiscais emitidas contra o CNPJ do Empório na SEFAZ Nacional e dar entrada no estoque e no contas a pagar sem digitação manual.",
    images: [
      {
        src: "/pops/real-radar.png",
        caption: "Tela real do Radar XML & Entrada de Notas — Sincronização SEFAZ e Entrada no Estoque",
        annotations: [
          { num: 1, label: "Sincronizar Radar SEFAZ (1 clique)", tx: 1180, ty: 260, lx: 860, ly: 150 },
          { num: 2, label: "Buscar por Chave de Acesso", tx: 520, ty: 530, lx: 160, ly: 410 },
          { num: 3, label: "Manifestar / Dar Entrada no Estoque", tx: 1140, ty: 680, lx: 780, ly: 760 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Sincronizar com a SEFAZ",
        items: [
          "Acesse 'Radar XML & Entrada de Notas' e clique 1 vez em 'Sincronizar Radar SEFAZ'.",
          "Se precisar buscar uma nota específica imediatamente, digite os 44 dígitos da Chave de Acesso.",
        ],
      },
      {
        title: "2. Manifestar e Dar Entrada",
        items: [
          "Localize a NF-e do fornecedor na lista e clique em 'Dar Entrada no Estoque'.",
          "Confira o vínculo de cada produto do XML com o produto cadastrado no sistema (e o fator de conversão de caixa/fardo para unidade, se houver).",
          "Selecione o COI correto (Compra para Revenda, Insumo ou Uso/Consumo) e confirme a entrada.",
        ],
      },
    ],
    goldenRules: [
      "Se a SEFAZ responder '656 - Consumo Indevido', aguarde 1 hora antes de clicar em Sincronizar novamente (regra da Receita).",
      "Sempre confira a unidade de conversão (ex.: 1 caixa = 12 unidades) antes de confirmar a entrada no estoque.",
    ],
  },
  {
    id: "compras",
    code: "POP-05",
    moduleName: "Compras & Cadastro de Fornecedores",
    sector: "Compras & Suprimentos",
    route: "/suppliers",
    frequency: "Sob demanda",
    objective:
      "Manter o cadastro de fornecedores atualizado e organizar cotações e pedidos de compra para controle de custos e recebimento.",
    images: [
      {
        src: "/pops/real-suppliers.png",
        caption: "Tela real de Cadastro de Fornecedores",
        annotations: [
          { num: 1, label: "Botão + Novo Fornecedor", tx: 1210, ty: 200, lx: 890, ly: 115 },
          { num: 2, label: "Lista de Fornecedores e CNPJ", tx: 460, ty: 480, lx: 150, ly: 360 },
        ],
      },
      {
        src: "/pops/real-purchases.png",
        caption: "Tela real de Pedidos de Compra & Cotações",
        annotations: [
          { num: 1, label: "Criar Pedido / Cotação", tx: 1190, ty: 210, lx: 890, ly: 120 },
          { num: 2, label: "Acompanhar Status e Totais", tx: 600, ty: 490, lx: 180, ly: 370 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Cadastro de Fornecedores",
        items: [
          "Acesse 'Compras & Fornecedores → Cadastro de Fornecedores' e clique em '+ Novo Fornecedor'.",
          "Preencha CNPJ, Razão Social, Nome Fantasia, telefone/WhatsApp, categoria e condições de pagamento.",
        ],
      },
      {
        title: "2. Pedidos de Compra & Cotações",
        items: [
          "Em 'Pedidos de Compra & Cotações', crie a cotação ou pedido selecionando o fornecedor e os itens necessários.",
          "Após aprovar e receber a mercadoria, vincule ao recebimento da nota fiscal.",
        ],
      },
    ],
    goldenRules: [
      "Mantenha o CNPJ do fornecedor correto para que o Radar XML associe as notas automaticamente.",
    ],
  },
  {
    id: "estoque",
    code: "POP-06",
    moduleName: "Produtos & Estoque",
    sector: "Produtos & Estoque",
    route: "/stock",
    frequency: "Diário / Semanal",
    objective:
      "Controlar cadastro de novos produtos, custos, preços de venda, saldos de estoque, inativação de itens fora de linha e inventários.",
    images: [
      {
        src: "/pops/real-stock.png",
        caption: "Tela real de Estoque & Produtos — Filtros, seleção em lote e Inativar/Reativar",
        annotations: [
          { num: 1, label: "Abas: Todos / Baixo / Inativos", tx: 340, ty: 390, lx: 120, ly: 270 },
          { num: 2, label: "Botão + Cadastrar Produto", tx: 1210, ty: 205, lx: 880, ly: 115 },
          { num: 3, label: "Marcar p/ Inativar em Lote", tx: 90, ty: 560, lx: 110, ly: 730 },
          { num: 4, label: "Inativar / Editar na linha", tx: 1250, ty: 560, lx: 900, ly: 730 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Cadastrar Novo Produto ou Insumo",
        items: [
          "Clique em '+ Cadastrar Produto' (ou 'Produtos & Estoque → Cadastrar Produto').",
          "Informe Nome, Código de Barras/Interno, Unidade (UN, KG, L), Custo de Compra, Preço de Venda e Estoque Inicial.",
          "Se for insumo de cozinha/produção, marque a opção correspondente.",
        ],
      },
      {
        title: "2. Inativar ou Reativar Produtos (Individual ou em Lote)",
        items: [
          "Para tirar um item de linha sem perder o histórico, clique em 'Inativar' na linha ou marque vários itens e use 'Inativar em Lote'.",
          "Para consultar ou reativar itens inativos, clique na aba '🚫 Inativos'.",
        ],
      },
      {
        title: "3. Balanço & Inventário",
        items: [
          "Periodicamente acesse 'Balanço & Inventário' para contar fisicamente os corredores e ajustar divergências.",
        ],
      },
    ],
    goldenRules: [
      "Nunca exclua um produto que já teve vendas ou notas; use sempre 'Inativar'.",
    ],
  },
  {
    id: "producao",
    code: "POP-07",
    moduleName: "Produção Própria & Fichas Técnicas",
    sector: "Produção & Cozinha",
    route: "/restaurant/recipes",
    frequency: "Sempre que criar produto próprio / Diário",
    objective:
      "Padronizar a montagem de fichas técnicas com custo real, lucro por unidade, margem de lucro e baixa automática dos insumos na produção/venda.",
    images: [
      {
        src: "/pops/real-recipes.png",
        caption: "Tela real de Fichas Técnicas — Insumos, Custo Unitário, Lucro por Unidade e Margem de Lucro (%)",
        annotations: [
          { num: 1, label: "Lista de Pratos / Receitas", tx: 220, ty: 650, lx: 110, ly: 430 },
          { num: 2, label: "+ Nova Ficha / + Novo Insumo", tx: 1180, ty: 215, lx: 840, ly: 115 },
          { num: 3, label: "Insumos e Qtd. de Baixa", tx: 760, ty: 680, lx: 640, ly: 520 },
          { num: 4, label: "Custo, Lucro e Margem (%)", tx: 900, ty: 810, lx: 780, ly: 760 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Criar ou Editar Ficha Técnica",
        items: [
          "Acesse 'Restaurante → Fichas Técnicas' e selecione o prato/produto ou clique em '+ Nova Ficha Técnica'.",
          "Adicione todos os insumos e embalagens com a quantidade exata de baixa por unidade produzida.",
        ],
      },
      {
        title: "2. Analisar Custo, Lucro e Margem",
        items: [
          "Confira no resumo inferior o 'Custo Unitário', 'Preço Venda', 'Lucro por Unidade (R$)' e a 'Margem de Lucro (%)'.",
        ],
      },
      {
        title: "3. Registrar Produção Própria",
        items: [
          "Para itens produzidos em lote (ex.: bolos, porções pré-preparadas), registre a ordem em 'Produção Própria' para dar entrada no produto acabado e baixar os insumos.",
        ],
      },
    ],
    goldenRules: [
      "Se o insumo for cadastrado em porção (ex.: 100G ou 50G), use unidade 'UN' para a baixa representar 1 porção e não 1 KG inteiro.",
    ],
  },
  {
    id: "vendas",
    code: "POP-08",
    moduleName: "Vendas & Venda Direta",
    sector: "Vendas & Atendimento",
    route: "/sales",
    frequency: "Diário",
    objective:
      "Consultar histórico completo de vendas realizadas no PDV ou Venda Direta, reimprimir cupons e realizar estornos autorizados.",
    images: [
      {
        src: "/pops/real-sales.png",
        caption: "Tela real de Vendas — Consulta, filtros e detalhamento de cupons",
        annotations: [
          { num: 1, label: "Filtrar por Data / Forma Pgto", tx: 420, ty: 330, lx: 140, ly: 205 },
          { num: 2, label: "Ver Cupom / Estornar Venda", tx: 1210, ty: 540, lx: 860, ly: 400 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Consultar Vendas",
        items: [
          "Acesse 'Vendas & Atendimento → Vendas' para filtrar por data, cliente ou forma de pagamento.",
          "Clique para conferir os itens vendidos ou reimprimir o comprovante.",
        ],
      },
      {
        title: "2. Lançar Venda Direta",
        items: [
          "Em 'Venda Direta', registre vendas de balcão/atacado rápidas com seleção de cliente, desconto e condição de pagamento.",
        ],
      },
      {
        title: "3. Estornar / Cancelar Venda",
        items: [
          "Quando autorizado pela gerência, use o estorno/cancelamento para devolver os itens ao estoque e estornar o valor no financeiro.",
        ],
      },
    ],
    goldenRules: [
      "Todo estorno de venda fica registrado na auditoria com usuário, data e motivo.",
    ],
  },
  {
    id: "perdas",
    code: "POP-09",
    moduleName: "Avarias, Perdas & Controle de Validades",
    sector: "Produtos & Estoque",
    route: "/losses",
    frequency: "Diário / Semanal",
    objective:
      "Evitar prejuízos acompanhando produtos próximos ao vencimento e registrar corretamente descartes/avarias para manter o estoque real e o Plano de Contas (4.2) exatos.",
    images: [
      {
        src: "/pops/real-losses.png",
        caption: "Tela real de Avarias & Perdas — Registro de baixa e recibo de descarte",
        annotations: [
          { num: 1, label: "Registrar Nova Perda / Avaria", tx: 1180, ty: 210, lx: 840, ly: 115 },
          { num: 2, label: "Histórico e Recibo de Descarte", tx: 600, ty: 520, lx: 220, ly: 390 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Monitorar Validades",
        items: [
          "Acesse 'Controle de Validades' semanalmente para identificar lotes perto do vencimento e fazer promoções de giro rápido.",
        ],
      },
      {
        title: "2. Registrar Perda ou Avaria",
        items: [
          "Quando um produto estragar, quebrar ou vencer, acesse 'Avarias & Perdas'.",
          "Selecione o produto, informe a quantidade exata, escolha o motivo (Vencimento, Avaria, Quebra) e registre para baixar do estoque e gerar o recibo.",
        ],
      },
    ],
    goldenRules: [
      "Nunca jogue mercadoria fora sem dar baixa em 'Avarias & Perdas', senão o estoque fica furado e o CMV errado.",
    ],
  },
  {
    id: "clientes",
    code: "POP-10",
    moduleName: "Clientes, Cardápio Digital & Relatórios",
    sector: "Atendimento & Gestão",
    route: "/customers",
    frequency: "Diário / Gerencial",
    objective:
      "Gerenciar clientes e limites de crediário, acompanhar pedidos do Cardápio Digital e extrair relatórios gerenciais em PDF/Excel.",
    images: [
      {
        src: "/pops/real-customers.png",
        caption: "Tela real de Clientes & Crediário",
        annotations: [
          { num: 1, label: "+ Cadastrar Novo Cliente", tx: 1200, ty: 210, lx: 870, ly: 115 },
          { num: 2, label: "Lista, Limite e Crediário", tx: 520, ty: 500, lx: 180, ly: 370 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Cadastro de Clientes & Crediário",
        items: [
          "Em 'Clientes', cadastre CPF/CNPJ, telefone/WhatsApp e defina limite de crédito para clientes revenda ou colaboradores.",
        ],
      },
      {
        title: "2. Pedidos do Cardápio Digital",
        items: [
          "Em 'Cardápio Digital', acompanhe novos pedidos online e atualize o status (Em Preparo → Saiu para Entrega → Concluído).",
        ],
      },
      {
        title: "3. Relatórios & BI",
        items: [
          "Em 'Relatórios & BI', visualize faturamento, margem por categoria, compras por fornecedor e exporte em PDF ou Excel.",
        ],
      },
    ],
    goldenRules: [
      "Mantenha os preços e fotos atualizados no cadastro de produtos para refletir corretamente no Cardápio Digital.",
    ],
  },
  {
    id: "balancas",
    code: "POP-11",
    moduleName: "Balanças (Toledo MGV6)",
    sector: "Produtos & Estoque",
    route: "/scales",
    frequency: "Sempre que alterar preço de item pesável",
    objective:
      "Gerar e enviar a carga de produtos pesáveis (padaria, hortifrúti, frios, carnes) para as balanças Toledo MGV6.",
    images: [
      {
        src: "/pops/real-scales.png",
        caption: "Tela real do módulo Balanças (Toledo MGV6)",
        annotations: [
          { num: 1, label: "Gerar / Exportar Carga MGV6", tx: 1160, ty: 240, lx: 820, ly: 130 },
          { num: 2, label: "Itens Pesáveis Sincronizados", tx: 540, ty: 520, lx: 180, ly: 390 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Conferir Produtos Pesáveis",
        items: [
          "Garanta que o produto esteja marcado para envio à balança no cadastro de produtos com código interno/PLU e preço atualizado.",
        ],
      },
      {
        title: "2. Gerar / Enviar Carga MGV6",
        items: [
          "Acesse 'Produtos & Estoque → Balanças (Toledo MGV6)' e exporte/envie o arquivo atualizado de carga para a rede das balanças.",
        ],
      },
    ],
    goldenRules: [
      "Sempre que reajustar o preço de um item pesável, envie uma nova carga para a balança no mesmo dia.",
    ],
  },
  {
    id: "etiquetas",
    code: "POP-12",
    moduleName: "Impressão de Etiquetas",
    sector: "Produtos & Estoque",
    route: "/labels",
    frequency: "Na entrada de mercadoria / Alteração de preço",
    objective:
      "Emitir etiquetas de gôndola e código de barras com preço atualizado para evitar divergência entre prateleira e PDV.",
    images: [
      {
        src: "/pops/real-labels.png",
        caption: "Tela real de Impressão de Etiquetas",
        annotations: [
          { num: 1, label: "Buscar Produtos p/ Etiqueta", tx: 420, ty: 330, lx: 140, ly: 205 },
          { num: 2, label: "Modelo e Botão Imprimir", tx: 1160, ty: 240, lx: 840, ly: 130 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Selecionar Produtos",
        items: [
          "Acesse 'Produtos & Estoque → Impressão de Etiquetas', busque os produtos novos ou com preço alterado e adicione à fila de impressão.",
        ],
      },
      {
        title: "2. Escolher Modelo e Imprimir",
        items: [
          "Escolha o formato da etiqueta (gôndola ou adesiva) e clique em Imprimir.",
        ],
      },
    ],
    goldenRules: [
      "Nunca deixe mercadoria na prateleira com etiqueta de preço desatualizada.",
    ],
  },
  {
    id: "precificacao",
    code: "POP-13",
    moduleName: "Precificação & Margens",
    sector: "Financeiro & Estoque",
    route: "/pricing",
    frequency: "Na entrada de notas / Revisão semanal",
    objective:
      "Lançar e atualizar preços de venda de forma individual ou em lote (por Seção, por Nota Fiscal ou por Família), garantindo que nenhum produto fique com margem negativa ou sem custo.",
    images: [
      {
        src: "/pops/real-pricing.png",
        caption: "Tela real de Precificação & Margens — Filtros por margem, edição na linha e reajuste em lote",
        annotations: [
          { num: 1, label: "Alertas: Sem Custo / Negativa", tx: 480, ty: 280, lx: 140, ly: 150 },
          { num: 2, label: "Lote: Seção / NF / Família", tx: 1140, ty: 380, lx: 820, ly: 245 },
          { num: 3, label: "Editar Preço ou Margem % na linha", tx: 960, ty: 580, lx: 460, ly: 730 },
          { num: 4, label: "Salvar Novo Preço", tx: 1270, ty: 580, lx: 980, ly: 730 },
        ],
      },
    ],
    steps: [
      {
        title: "1. Identificar Produtos para Precificar",
        items: [
          "Acesse 'Produtos & Estoque → Precificação & Margens'.",
          "Clique nos cards de alerta no topo ('Sem Custo', 'Margem Negativa' ou 'Margem < 15%') ou filtre por Seção.",
        ],
      },
      {
        title: "2. Lançar Preço Individual (Direto na Linha)",
        items: [
          "Na linha do produto, digite o 'Preço de Venda (R$)' desejado (o sistema calcula a margem % na hora) OU digite a 'Margem (%)' desejada (o sistema calcula o preço de venda sobre o custo).",
          "Clique no botão 'Salvar' da linha para gravar o novo preço no PDV.",
        ],
      },
      {
        title: "3. Lançar / Reajustar Preços em Lote",
        items: [
          "Clique em 'Por Seção', 'Por Nota Fiscal' (ideal após dar entrada de NF-e) ou 'Por Família'.",
          "Selecione a Seção, Nota Fiscal ou Família, informe a Margem (%) desejada e clique em 'Aplicar' para atualizar todos os produtos daquele grupo de uma vez.",
        ],
      },
      {
        title: "4. Atualizar Gôndola e Balança",
        items: [
          "Após salvar os novos preços, acesse 'Impressão de Etiquetas' (POP-12) e, se houver item pesável, envie a carga em 'Balanças' (POP-11).",
        ],
      },
    ],
    goldenRules: [
      "Sempre que o custo de compra subir na NF-e de entrada, use o botão 'Por Nota Fiscal' em Precificação para atualizar os preços daquela nota.",
      "Nunca deixe produto com card 'Margem Negativa' ativo no PDV sem revisar o custo ou o preço.",
    ],
  },
];
