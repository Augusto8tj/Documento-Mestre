import { BRASAO_RIO_CLARO } from '../brasaoBase64';
import { APP_VERSION, APP_VERSION_FULL } from '../config/appVersion';

export interface GuiaFaqItem {
  q: string;
  a: string;
}

export interface PrintGuiaOptions {
  faqs: GuiaFaqItem[];
  userName?: string;
  activeSecretaria?: string;
  userRole?: string;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Gera o HTML completo em padrão editorial A4 (timbrado institucional da PMRC)
 * contendo todas as seções do Guia de Orientações & Ajuda ao Servidor.
 */
export function buildGuiaAjudaPrintHtml(options: PrintGuiaOptions): string {
  const { faqs, userName, activeSecretaria, userRole } = options;
  const dataEmissao = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const horaEmissao = new Date().toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const emissorLinha = [
    userName ? `Emitido por: <strong>${escapeHtml(userName)}</strong>` : '',
    activeSecretaria ? `Secretaria/Pasta: <strong>${escapeHtml(activeSecretaria)}</strong>` : '',
    userRole ? `Perfil: <strong>${escapeHtml(userRole)}</strong>` : '',
  ]
    .filter(Boolean)
    .join(' &nbsp;•&nbsp; ');

  const faqsHtml = faqs
    .map(
      (item, idx) => `
      <div class="faq-item">
        <div class="faq-q"><span class="faq-num">${String(idx + 1).padStart(2, '0')}</span> ${escapeHtml(item.q)}</div>
        <div class="faq-a">${escapeHtml(item.a)}</div>
      </div>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Guia de Orientações &amp; Ajuda ao Servidor — Docs PMRC (Rio Claro – RJ)</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 16mm 14mm 18mm 14mm;
      @bottom-left {
        content: "Prefeitura Municipal de Rio Claro – RJ  •  Docs PMRC — Guia Oficial do Servidor (${APP_VERSION})";
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 7.5pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Página " counter(page) " de " counter(pages);
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 7.5pt;
        font-weight: 700;
        color: #082552;
      }
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      font-size: 9.2pt;
      line-height: 1.48;
    }

    .doc-wrapper {
      width: 100%;
      max-width: 100%;
    }

    /* Cabeçalho Institucional Timbrado */
    .header-official {
      border-bottom: 3px solid #082552;
      padding-bottom: 10px;
      margin-bottom: 12px;
      position: relative;
    }
    .header-official::after {
      content: "";
      display: block;
      height: 3px;
      background: #00995d;
      margin-top: 8px;
      margin-bottom: -10px;
    }
    .header-grid {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .header-brasao {
      width: 56px;
      height: 65px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .header-text {
      flex: 1;
    }
    .header-uf {
      font-size: 8pt;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #082552;
    }
    .header-pmrc {
      font-size: 13.5pt;
      font-weight: 900;
      letter-spacing: -0.01em;
      text-transform: uppercase;
      color: #082552;
      line-height: 1.15;
    }
    .header-orgao {
      font-size: 8.5pt;
      font-weight: 600;
      color: #334155;
      margin-top: 2px;
    }
    .header-badge {
      text-align: right;
      flex-shrink: 0;
    }
    .badge-version {
      display: inline-block;
      background: #082552;
      color: #ffffff;
      font-size: 8pt;
      font-weight: 800;
      padding: 4px 9px;
      border-radius: 5px;
      letter-spacing: 0.03em;
    }
    .badge-sub {
      display: block;
      font-size: 7.5pt;
      color: #00995d;
      font-weight: 800;
      margin-top: 4px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* Faixa de Título do Manual */
    .title-banner {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-left: 5px solid #082552;
      border-radius: 6px;
      padding: 11px 14px;
      margin-bottom: 14px;
    }
    .title-banner h1 {
      margin: 0;
      font-size: 14pt;
      font-weight: 900;
      color: #082552;
      letter-spacing: -0.01em;
    }
    .title-banner .subtitle {
      margin: 3px 0 0 0;
      font-size: 8.8pt;
      color: #475569;
    }
    .meta-strip {
      margin-top: 8px;
      padding-top: 7px;
      border-top: 1px dashed #cbd5e1;
      font-size: 8pt;
      color: #334155;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 6px;
    }

    /* Sumário */
    .toc-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 13px;
      margin-bottom: 14px;
      break-inside: avoid;
    }
    .toc-title {
      font-size: 8.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #082552;
      margin: 0 0 7px 0;
    }
    .toc-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 18px;
      font-size: 8.4pt;
      color: #1e293b;
    }
    .toc-item {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .toc-num {
      font-weight: 800;
      color: #00995d;
      min-width: 18px;
    }

    /* Títulos de Seção */
    .section {
      margin-bottom: 15px;
    }
    .section-header {
      display: flex;
      align-items: center;
      gap: 8px;
      border-bottom: 1.5px solid #082552;
      padding-bottom: 4px;
      margin: 14px 0 8px 0;
      break-after: avoid;
      page-break-after: avoid;
    }
    .section-num {
      background: #082552;
      color: #ffffff;
      font-size: 8pt;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 4px;
      letter-spacing: 0.03em;
      flex-shrink: 0;
    }
    .section-title {
      margin: 0;
      font-size: 11pt;
      font-weight: 800;
      color: #082552;
    }

    /* Grids & Cards */
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    .card {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card-soft {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .card h4, .card-soft h4 {
      margin: 0 0 4px 0;
      font-size: 9pt;
      font-weight: 800;
      color: #082552;
    }
    .card p, .card-soft p {
      margin: 0;
      font-size: 8.5pt;
      color: #334155;
    }

    /* Passos Numerados */
    .steps {
      margin: 6px 0;
      padding: 0;
      list-style: none;
    }
    .steps li {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 6px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .step-badge {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: #082552;
      color: #ffffff;
      font-size: 8pt;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .step-badge.green {
      background: #00995d;
    }
    .step-body {
      flex: 1;
      font-size: 8.7pt;
      color: #1e293b;
    }
    .step-body strong.step-title {
      display: block;
      color: #0f172a;
      font-size: 8.9pt;
      margin-bottom: 1px;
    }

    /* Callouts */
    .callout {
      border-radius: 6px;
      padding: 8px 11px;
      margin: 8px 0;
      font-size: 8.5pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .callout-info {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 4px solid #1d4ed8;
      color: #1e3a8a;
    }
    .callout-green {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-left: 4px solid #00995d;
      color: #065f46;
    }
    .callout-amber {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-left: 4px solid #d97706;
      color: #78350f;
    }
    .callout-rose {
      background: #fff1f2;
      border: 1px solid #fecdd3;
      border-left: 4px solid #be123c;
      color: #881337;
    }

    /* Tabelas */
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 7px 0 10px 0;
      font-size: 8.3pt;
    }
    thead {
      display: table-header-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th {
      background: #082552;
      color: #ffffff;
      text-align: left;
      padding: 6px 8px;
      font-weight: 700;
      font-size: 8.2pt;
      border: 1px solid #082552;
    }
    td {
      padding: 5.5px 8px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      color: #1e293b;
    }
    tbody tr:nth-child(even) td {
      background: #f8fafc;
    }

    ul.bullet-list {
      margin: 4px 0 6px 0;
      padding-left: 16px;
    }
    ul.bullet-list li {
      margin-bottom: 3.5px;
      font-size: 8.6pt;
      color: #1e293b;
      break-inside: avoid;
    }

    code {
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 3px;
      padding: 0 3.5px;
      font-family: Consolas, "Courier New", monospace;
      font-size: 8pt;
      color: #0f172a;
    }

    /* FAQ */
    .faq-item {
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 7px 10px;
      margin-bottom: 6px;
      background: #ffffff;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .faq-q {
      font-weight: 800;
      font-size: 8.7pt;
      color: #082552;
      margin-bottom: 3px;
    }
    .faq-num {
      display: inline-block;
      background: #e2e8f0;
      color: #082552;
      font-size: 7.5pt;
      font-weight: 800;
      padding: 0 5px;
      border-radius: 3px;
      margin-right: 4px;
    }
    .faq-a {
      font-size: 8.4pt;
      color: #334155;
      line-height: 1.45;
    }

    /* Combinados e Rodapé */
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
      margin: 8px 0 12px 0;
    }
    .rule-card {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-top: 3px solid #00995d;
      border-radius: 5px;
      padding: 7px 8px;
      font-size: 8pt;
      color: #334155;
      break-inside: avoid;
    }
    .rule-card strong {
      display: block;
      color: #082552;
      font-size: 8.3pt;
      margin-bottom: 2px;
    }

    .footer-support {
      margin-top: 12px;
      padding: 10px 13px;
      border: 1.5px solid #082552;
      border-radius: 6px;
      background: #f8fafc;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-support .left {
      font-size: 8.4pt;
      color: #1e293b;
    }
    .footer-support .left strong {
      color: #082552;
      display: block;
      font-size: 8.9pt;
    }
    .footer-support .right {
      text-align: right;
      font-size: 8.3pt;
      font-weight: 700;
      color: #082552;
      font-family: Consolas, "Courier New", monospace;
    }

    .page-break {
      break-before: page;
      page-break-before: always;
    }
  </style>
</head>
<body>
  <div class="doc-wrapper">

    <!-- CABEÇALHO TIMBRADO OFICIAL -->
    <header class="header-official">
      <div class="header-grid">
        <img class="header-brasao" src="${BRASAO_RIO_CLARO}" alt="Brasão Municipal de Rio Claro – RJ" />
        <div class="header-text">
          <div class="header-uf">Estado do Rio de Janeiro</div>
          <div class="header-pmrc">Prefeitura Municipal de Rio Claro</div>
          <div class="header-orgao">Secretaria Municipal de Administração (SMA) • Departamento de Recursos Humanos (DRH)</div>
        </div>
        <div class="header-badge">
          <span class="badge-version">DOCS PMRC • ${APP_VERSION_FULL}</span>
          <span class="badge-sub">Manual do Servidor</span>
        </div>
      </div>
    </header>

    <!-- BANNER TÍTULO DO MANUAL -->
    <section class="title-banner">
      <h1>Guia de Orientações &amp; Ajuda ao Servidor</h1>
      <p class="subtitle">Manual completo de operação do Docs PMRC: Redator Timbrado A4 (Modo Simples e Avançado), Assessoria Documental &amp; Pasta da Chefia, Integração SEI-RJ, Ler &amp; Responder com IA (Escudo LGPD), Suporte IA Arrastável, Busca Global (Ctrl+K), OCR e Edição Auditada.</p>
      <div class="meta-strip">
        <div>${emissorLinha || 'Documento Institucional de Referência para todas as Secretarias e Órgãos Municipais'}</div>
        <div>Impresso em: <strong>${escapeHtml(dataEmissao)} às ${escapeHtml(horaEmissao)}</strong></div>
      </div>
    </section>

    <!-- SUMÁRIO -->
    <nav class="toc-box">
      <div class="toc-title">Sumário do Manual (13 Seções + FAQ)</div>
      <div class="toc-grid">
        <div class="toc-item"><span class="toc-num">01</span> Primeiros Passos, Central de Início &amp; Busca Global (Ctrl+K)</div>
        <div class="toc-item"><span class="toc-num">08</span> Numeração Oficial, Marco Zero, Livro &amp; Edição Auditada</div>
        <div class="toc-item"><span class="toc-num">02</span> Redator Oficial (4 Blocos Temáticos, Cláusulas, Versões &amp; Conferência A4)</div>
        <div class="toc-item"><span class="toc-num">09</span> Acesso, Verificação de Matrícula &amp; Senhas</div>
        <div class="toc-item"><span class="toc-num">03</span> Assessoria Documental, Delegação &amp; Pasta da Chefia</div>
        <div class="toc-item"><span class="toc-num">10</span> Comissões de PAD, Sindicância &amp; CAC/TAC</div>
        <div class="toc-item"><span class="toc-num">04</span> Integração SEI-RJ (Fase 1 Assistida &amp; Fase 2 API)</div>
        <div class="toc-item"><span class="toc-num">11</span> Instalar como Aplicativo (PC/Celular) &amp; Temas</div>
        <div class="toc-item"><span class="toc-num">05</span> Ler &amp; Responder com IA, Escudo LGPD &amp; Suporte IA Arrastável</div>
        <div class="toc-item"><span class="toc-num">12</span> Gestão &amp; Administração Municipal (Perfil ADMIN)</div>
        <div class="toc-item"><span class="toc-num">06</span> Perfis Visuais, Clonador de PDF &amp; Modelos Setoriais</div>
        <div class="toc-item"><span class="toc-num">13</span> Glossário Oficial, Perguntas Frequentes (FAQ) &amp; Suporte</div>
        <div class="toc-item"><span class="toc-num">07</span> Importação Multi-Formato, OCR &amp; Assinatura Digital</div>
      </div>
    </nav>

    <!-- SEÇÃO 01 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">01</span>
        <h2 class="section-title">Os 3 Primeiros Passos &amp; Navegação na Central de Início</h2>
      </div>
      <div class="grid-3">
        <div class="card-soft">
          <h4>1. Confira sua Pasta Ativa</h4>
          <p>Na <strong>Central de Início</strong>, confirme sua <strong>Secretaria Ativa</strong> (que define o livro e o prefixo sequencial), veja alertas da <strong>Pasta da Chefia</strong>, rascunhos pendentes, atos recentes e tire dúvidas na barra de <strong>Perguntar à IA</strong>.</p>
        </div>
        <div class="card-soft">
          <h4>2. Escolha a Tarefa</h4>
          <p>Acesse com 1 clique o <strong>Redator Oficial</strong>, <strong>Despachos</strong>, <strong>Livro de Numeração</strong>, <strong>Pasta da Chefia</strong>, <strong>Importar / OCR</strong> ou alterne entre <strong>Início</strong> e <strong>Modelos</strong> no topo da tela.</p>
        </div>
        <div class="card-soft">
          <h4>3. Gere o Número e Exporte</h4>
          <p>Clique em <strong>Gerar Número Oficial</strong> (ou envie para conferência sem numerar), confira na prévia timbrada A4 e exporte pronto para assinatura em <strong>PDF Timbrado</strong> ou <strong>Word (.doc)</strong>.</p>
        </div>
      </div>
      <div class="callout callout-info">
        <strong>Busca Global Instantânea (<code>Ctrl+K</code>) &amp; Sincronização Silenciosa:</strong> Pressione <code>Ctrl+K</code> (ou clique em <strong>Buscar</strong> no topo) para pesquisar simultaneamente documentos do Livro (inclusive Nº Processo SEI-RJ), modelos setoriais, servidores/matrículas e tópicos do Guia. A sincronização em segundo plano atualiza os dados sem recarregar a página nem interromper sua redação.
      </div>
    </section>

    <!-- SEÇÃO 02 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">02</span>
        <h2 class="section-title">Redator Oficial: Blocos Temáticos, Modo Por Etapa, Cláusulas, Versões &amp; Conferência A4</h2>
      </div>
      <ol class="steps">
        <li>
          <span class="step-badge">1</span>
          <div class="step-body">
            <strong class="step-title">Organização em 4 Blocos Temáticos + "Ver Tudo" / "Por Etapa" e "Simples / Avançado"</strong>
            O Redator organiza todo o trabalho em <strong>4 blocos temáticos recolhíveis</strong> com barra de navegação rápida: <strong>01. Identificação, Destino e Numeração</strong>, <strong>02. Redação Oficial</strong>, <strong>03. Assinatura e Fecho</strong> e <strong>04. Timbrado, Aparência e SEI-RJ</strong> (recolhido por padrão com resumo ao vivo). Alterne entre <strong>Ver Tudo</strong> ou <strong>Por Etapa</strong> (foco em um bloco por vez com <em>Anterior / Próximo</em>) e ative <strong>"Avançado"</strong> no topo para liberar a suíte editorial completa (<em>Local/Data, parágrafos individuais, espaçamento, <code>¶</code>, <code>Aa Itens</code>, <code>Ctrl+H</code>, Caixa, Tabelas, Símbolos Jurídicos, Pincel, Margens A4 e Comissões PAD/TAC</em>).
          </div>
        </li>
        <li>
          <span class="step-badge">2</span>
          <div class="step-body">
            <strong class="step-title">Espécies Documentais, Múltiplos Destinatários (Mesmo Teor) &amp; Vocativo Editável</strong>
            No <strong>Bloco 01</strong>, escolha entre mais de 20 espécies (<strong>Memorando</strong>, <strong>Ofício</strong>, <strong>Despacho</strong>, <strong>Circular</strong>, <strong>Portaria</strong>, <strong>Decreto</strong>, <strong>Parecer</strong>, <strong>Ato PAD</strong>, <strong>Termo TAC</strong> etc.). Para expedir o mesmo teor a <strong>2 ou mais secretarias</strong>, clique em <strong>"+ Múltiplos Destinatários"</strong> (ou <strong>"+ Todas as Secretarias"</strong>) e escolha entre <strong>Mesmo Nº (Conjunto / Circular)</strong> ou <strong>1 Nº por Destinatário (Lote)</strong> com <strong>Impressão / PDF do Lote</strong> (1 via por página A4) e envio em lote à Pasta da Chefia. No <strong>Bloco 02</strong>, personalize o <strong>Chamamento Inicial (Vocativo)</strong> com pronomes padronizados ou texto livre.
          </div>
        </li>
        <li>
          <span class="step-badge">3</span>
          <div class="step-body">
            <strong class="step-title">Cláusulas Rápidas, Parágrafos Individuais, <code>¶</code> Não Imprimíveis &amp; <code>Aa Itens</code></strong>
            Use <strong>Cláusulas Rápidas</strong> no editor para inserir em 1 clique frases oficiais de <em>Abertura</em>, <em>Instrução e Prazo</em>, <em>Fundamentação Legal</em> (Lei 14.133/2021, LGPD, Estatuto) e <em>Encerramento</em>. Padrão oficial A4 PMRC: <strong>Esq. 3,0 cm • Dir. 2,0 cm • Sup. 2,5 cm • Inf. 2,0 cm</strong> e recuo de <strong>1ª Linha em 1,50 cm</strong>. No Modo Avançado, personalize <strong>recuos e tabulações por parágrafo</strong> (<code>Tab</code> / <code>Shift+Tab</code>), ajuste o <strong>espaçamento entre linhas</strong>, ative <strong><code>¶</code></strong> (sem sair no PDF), e use <strong><code>Aa Itens</code></strong> para escolher a <strong>fonte</strong> (<em>Arial, Times New Roman ou Calibri</em>) e o <strong>tamanho</strong> de cada item do documento ou de <strong>todos os itens</strong> de uma vez.
          </div>
        </li>
        <li>
          <span class="step-badge">4</span>
          <div class="step-body">
            <strong class="step-title">Assistente de IA Híbrido (100% Gratuito + Proteção LGPD)</strong>
            Clique em <strong>"Assistente IA"</strong> para redigir minutas do zero, revisar gramática, formalizar a linguagem administrativa ou resumir ofícios. Antes de qualquer envio externo, o filtro de conformidade LGPD (<strong>PII Masking</strong>) mascara automaticamente CPFs e e-mails detectados no texto.
          </div>
        </li>
        <li>
          <span class="step-badge">5</span>
          <div class="step-body">
            <strong class="step-title">Conferência Pré-Emissão, Prévia Flutuante em Folha A4, Assinatura &amp; Rodapé Organizado</strong>
            Acima da prévia A4, a barra de <strong>Conferência Pré-Emissão</strong> valida destinatário, assunto, texto, <code>[CAMPOS]</code> pendentes e signatário com salto em 1 clique, ao lado do controle de <strong>Zoom da Prévia (85% / 100% / 115%)</strong>. Na <strong>Visualização Flutuante</strong>, o botão <strong>"Folha A4"</strong> exibe a simulação real de impressão mantendo a proporção exata de <strong>A4, Ofício, Carta ou A5</strong> (<em>Retrato/Paisagem</em>, escala <em>Ajustar / 50% / 75% / 100%</em>, margens reais em cm e guias de quebra de página). No <strong>Bloco 03</strong>, o sistema prioriza automaticamente seu <strong>Cargo em Comissão</strong> ou <strong>Função Gratificada</strong> e preenche <strong>Matrícula nº</strong> (Individual e <strong>Dupla / Referendo</strong>). No rodapé limpo, <strong>Word (.doc)</strong>, <strong>PDF</strong>, <strong>Imprimir</strong>, <strong>Copiar p/ SEI</strong> e o botão principal <strong>Emitir e Registrar</strong> ficam em destaque, com extras (<em>Copiar Texto, .txt, E-mail e API SEI-RJ</em>) agrupados em <strong>Mais</strong>.
          </div>
        </li>
      </ol>
      <div class="grid-2">
        <div class="card-soft">
          <h4>Ferramentas Produtivas do Modo Avançado</h4>
          <ul class="bullet-list">
            <li><strong>Localizar e Substituir (<code>Ctrl+H</code>):</strong> busca e substitui palavras individualmente ou em lote no texto.</li>
            <li><strong>Conversor de Caixa (<code>Aa▾</code>):</strong> transforma seleções em MAIÚSCULAS, minúsculas, Título ou Frase.</li>
            <li><strong>Tabelas Oficiais Editáveis &amp; Símbolos (<code>§</code>):</strong> insere tabelas prontas ou grade livre com barra rápida ao clicar em qualquer célula para <em>+ Linha, Excluir Linha, + Coluna, Excluir Coluna e Excluir Tabela</em>, além de símbolos jurídicos (<code>§</code>, <code>º</code>, <code>ª</code>, <code>—</code>) e <em>Data por Extenso</em>.</li>
          </ul>
        </div>
        <div class="card-soft">
          <h4>Segurança Editorial &amp; Versões da Sessão</h4>
          <ul class="bullet-list">
            <li><strong>Histórico de Versões (Pontos de Restauração):</strong> salve versões nomeadas da minuta pelo botão <em>Versões</em> e restaure qualquer texto em 1 clique.</li>
            <li><strong>Botão "Novo" com Backup Automático:</strong> guarda uma cópia de segurança na lista de versões antes de limpar os campos para um novo expediente.</li>
            <li><strong>Pincel + Métricas A4 + Auto-save:</strong> replica estilos, exibe palavras/páginas estimadas e salva automaticamente contra quedas de energia.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 03: ASSESSORIA DOCUMENTAL & PASTA DA CHEFIA -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">03</span>
        <h2 class="section-title">Assessoria Documental, Delegação de Redação &amp; Pasta da Chefia</h2>
      </div>
      <div class="grid-2">
        <div class="card-soft">
          <h4>Como Secretárias e Assessores Redigem para Chefias</h4>
          <ul class="bullet-list">
            <li><strong>Vínculo de Assessoria (Admin):</strong> em <em>Gestão &gt; Servidores</em>, o Administrador vincula para quais autoridades (ex.: <em>Prefeito Municipal</em>, Secretários, Diretores) o servidor pode redigir.</li>
            <li><strong>Seletor 1-Clique "Elaborando para:":</strong> no topo do Redator, o assessor escolhe a autoridade — preenchendo nome, cargo, matrícula e secretaria do signatário automaticamente.</li>
            <li><strong>Elaborador × Signatário &amp; Rodapé de Gabinete:</strong> a assinatura sai em nome da chefia enquanto a auditoria separa quem elaborou de quem assina, com opção de rodapé discreto (<em>Elaborado por: iniciais — Mat.</em>).</li>
          </ul>
        </div>
        <div class="card-soft">
          <h4>Fluxo Duplo &amp; Gestão na Pasta da Chefia</h4>
          <ul class="bullet-list">
            <li><strong>Emitir em Nome da Chefia (Direto):</strong> quando já autorizado previamente, gera o número oficial na hora com selo <code>ASSESSORIA</code>.</li>
            <li><strong>Enviar p/ Chefia (Sem Numerar):</strong> salva a minuta na <strong>Pasta da Chefia</strong> com status <code>AGUARDANDO CHEFIA</code> <em>sem queimar número oficial</em>.</li>
            <li><strong>Conferir, Aprovar ou Devolver:</strong> no botão <strong>Pasta da Chefia</strong> (topo) ou alertas da Central de Início, a chefia revisa, clica em <strong>Aprovar e Numerar</strong> (gerando o número definitivo) ou <strong>Devolver c/ Observação</strong> para ajustes.</li>
          </ul>
        </div>
      </div>
      <div class="callout callout-green">
        <strong>Rastreabilidade Completa sem Desperdício de Numeração:</strong> Documentos em conferência ou devolvidos não consomem número sequencial. No Livro de Numeração, os selos <code>AGUARDANDO CHEFIA</code>, <code>DEVOLVIDO</code>, <code>ASSESSORIA</code> e <code>APROVADO CHEFIA</code> permitem filtrar rapidamente toda a fila do gabinete.
      </div>
    </section>

    <!-- SEÇÃO 04: INTEGRAÇÃO SEI-RJ -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">04</span>
        <h2 class="section-title">Integração SEI-RJ (Sistema Eletrônico de Informações — Estado do RJ)</h2>
      </div>
      <div class="grid-2">
        <div class="card-soft">
          <h4>Fase 1 Ativa — Redação Inteligente Pré-SEI</h4>
          <ul class="bullet-list">
            <li><strong>Modo SEI-RJ (Minuta p/ SEI):</strong> no Redator Oficial, oculta a numeração local para delegar o número ao SEI-RJ sem duplicidade.</li>
            <li><strong>Nº Processo SEI-RJ:</strong> máscara e validação automática no padrão estadual <code>SEI-XXXXXX/XXXXXX/AAAA</code>, exibido em selo clicável no Livro e pesquisável via <code>Ctrl+K</code>.</li>
            <li><strong>Copiar p/ SEI-RJ (HTML Limpo):</strong> copia o conteúdo pronto para <code>Ctrl+V</code> no Editor Interno (CKEditor) do SEI-RJ, preservando parágrafos, negritos, listas e citações <em>sem duplicar brasão nem assinatura</em>.</li>
            <li><strong>Mapeamento de Série SEI:</strong> orienta automaticamente a Série equivalente no SEI-RJ (<em>Documento Interno</em> no editor ou <em>PDF p/ Doc. Externo SEI</em>).</li>
          </ul>
        </div>
        <div class="card-soft">
          <h4>Fase 2 Preparada — API WebServices PRODERJ</h4>
          <p style="margin-bottom: 6px;">O servidor do Docs PMRC já conta com validação de protocolo SEI, codificação em Base64 UTF-8 conforme o método <code>incluirDocumento</code> e detecção automática de credenciais institucionais.</p>
          <p>Assim que a Prefeitura/PRODERJ liberar as chaves da API em dezembro, o botão <strong>"Enviar ao SEI-RJ (API)"</strong> será ativado automaticamente no Redator, permitindo criar minutas diretamente dentro do processo SEI.</p>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 05: LER & RESPONDER + ESCUDO LGPD + POP-UP SUPORTE IA ARRASTÁVEL -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">05</span>
        <h2 class="section-title">Ler &amp; Responder com IA, Escudo LGPD &amp; Suporte IA Flutuante Arrastável</h2>
      </div>
      <div class="grid-2">
        <div class="card-soft">
          <h4>Escudo LGPD Interativo &amp; Modo 100% Local</h4>
          <ul class="bullet-list">
            <li><strong>Extração 100% Local:</strong> PDFs digitais, DOCX, ODT, DOC, RTF e TXT são lidos localmente, sem enviar arquivos sigilosos para serviços de OCR externos.</li>
            <li><strong>Anonimização Reversível (11 categorias):</strong> mascara automaticamente CPF, CNPJ, RG, Cartão SUS (CNS), PIS/NIS, telefones, e-mails, dados bancários/PIX, endereços, CEP e <em>termos sigilosos manuais</em> antes de qualquer consulta à IA, com prévia obrigatória.</li>
            <li><strong>Segredo de Justiça / Dados Sensíveis:</strong> ao identificar gatilhos legais (CPC art. 189, Saúde/CID, ECA/menores, PAD ou sigilo fiscal), recomenda o <strong>Modo 100% Local (Sem Nuvem)</strong> — zero saída de dados externos.</li>
          </ul>
        </div>
        <div class="card-soft">
          <h4>Antecipação por Órgão &amp; Suporte IA Arrastável</h4>
          <ul class="bullet-list">
            <li><strong>Plano de Ação sob Medida:</strong> analisa expedientes recebidos, identifica prazos/CNJ/SEI e sugere de 2 a 4 respostas adequadas ao órgão ativo (PGM, Gabinete, SMA/DRH, SMF, CGM e Secretarias), abrindo no Redator com checklist <code>[COMPLETAR]</code>.</li>
            <li><strong>Botão e Janela Livremente Arrastáveis + Alta Visibilidade:</strong> tanto o botão flutuante <strong>"Ajuda IA"</strong> quanto a janela do chat podem ser <strong>arrastados livremente</strong> com o mouse ou toque para qualquer ponto da tela (com memorização automática e restauração em 1 clique ao canto padrão), mantendo alto contraste inclusive em computadores antigos.</li>
            <li><strong>Visão Contextual da Tela (LGPD):</strong> com os botões <strong>Lendo tela / Pausado</strong> e <strong>Diagnosticar</strong>, analisa o estado da tela atual sem expor dados sigilosos.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 06 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">06</span>
        <h2 class="section-title">Perfis Visuais por Setor, Clonador de PDF, Assinatura Dupla &amp; Modelos Setoriais</h2>
      </div>
      <div class="grid-2">
        <div class="card">
          <h4>6 Perfis Visuais + Clonador de PDF/DOCX/ODT</h4>
          <p>No topo do Redator, selecione o <strong>Modelo Visual</strong> (<em>Meus Modelos Pessoais, PMRC/SMA, Gabinete Solene, PGM Jurídico, Controladoria CGM, Finanças SMF ou Secretarias</em>). Para reproduzir exatamente o layout de um arquivo já usado na sua pasta, clique em <strong>"Clonar PDF/DOCX"</strong>, envie o arquivo modelo e clique em <strong>"Salvar p/ Setor"</strong>.</p>
        </div>
        <div class="card">
          <h4>Assinatura Dupla / Referendo com Matrícula nº</h4>
          <p>Na área de assinaturas (inclusive no Modo Simples), clique em <strong>"Dupla / Referendo"</strong> e escolha a 2ª autoridade no combo. As duas assinaturas (com <strong>Matrícula nº</strong> editável) saem alinhadas lado a lado na prévia, impressão, PDF, Word (<code>.doc</code>) e <code>.txt</code> — ativada automaticamente em Decretos, Projetos de Lei e Termos de Posse.</p>
        </div>
      </div>

      <div class="callout" style="margin-top: 10px;">
        <strong>Personalização Completa de Cabeçalho, Endereço, Setor, Assinatura &amp; Salvamento Individual por Usuário:</strong>
        Clique em <strong>"Personalizar Timbrado &amp; Assinatura"</strong> na barra de Modelo Visual (tudo atualiza ao vivo na prévia A4, impressão, PDF, Word <code>.doc</code> e <code>.txt</code>):
        <ul style="margin: 6px 0 0 18px; padding: 0;">
          <li><strong>Posição do Setor &amp; Itens do Cabeçalho:</strong> coloque o Setor <em>Abaixo da Secretaria</em>, <em>Acima da Secretaria</em> ou <em>Oculto</em>; ligue/desligue <em>Brasão Oficial</em> (ideal para papel pré-timbrado), <em>Estado</em>, <em>Prefeitura</em>, <em>Secretaria</em>, <em>Linha Divisória</em> e <em>Prefeitura no Destinatário</em> (útil em Ofícios externos).</li>
          <li><strong>Endereço Próprio da Secretaria, CNPJ &amp; Contato:</strong> escolha se o endereço aparece no <em>Cabeçalho</em>, no <em>Rodapé</em>, em <em>Ambos</em> ou <em>Oculto</em>; informe o <strong>endereço próprio da Secretaria/Setor</strong>, ligue/desligue o CNPJ e inclua telefone/e-mail institucional.</li>
          <li><strong>Campos e Alinhamento da Assinatura:</strong> escolha alinhamento (<em>Esquerda, Centro ou Direita</em>) e decida individualmente quais campos exibir (<em>Linha, Cargo/Função, Matrícula nº, Setor/Departamento, Secretaria/Órgão e Prefeitura Municipal</em>).</li>
          <li><strong>Salvamento Individual por Usuário:</strong> clique em <strong>"Salvar Meu Padrão"</strong> (carrega automaticamente sempre que <em>você</em> logar, isolado pela sua matrícula) ou em <strong>"Salvar Modelo Pessoal"</strong> (fica na sua lista exclusiva <em>★ Meus Modelos</em>).</li>
        </ul>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 28%;">Setor / Órgão Municipal</th>
            <th>Principais Modelos Prontos na Biblioteca</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Gabinete do Prefeito (GP)</strong></td>
            <td>Decretos (Normativo, Ponto Facultativo, Crédito Suplementar, Nomeação/Exoneração), Projetos de Lei, Mensagem de Veto, Portarias, Ofício de Gabinete, Despacho Decisório e Termo de Posse.</td>
          </tr>
          <tr>
            <td><strong>Procuradoria-Geral (PGM)</strong></td>
            <td>Parecer Jurídico (art. 53 Lei 14.133/21), Nota Técnica/Cota, Petição Judicial (CPC/Fazenda Pública), Notificação Extrajudicial, Recomendação, Contrato/Aditivo, Decisão, CDA, Procuração e Checklist.</td>
          </tr>
          <tr>
            <td><strong>Controladoria-Geral (CGM)</strong></td>
            <td>Relatório de Auditoria Interna, Recomendação de Controle Interno, Nota Técnica Preventiva e Diligência / Prestação de Contas.</td>
          </tr>
          <tr>
            <td><strong>Fazenda e Finanças (SMF)</strong></td>
            <td>Declaração de Adequação Orçamentária (LRF arts. 16 e 17), Certidão de Disponibilidade Orçamentária (CDO), Parecer de Impacto e Notificação Fiscal.</td>
          </tr>
          <tr>
            <td><strong>Licitações — Lei 14.133/21</strong></td>
            <td>DFD (Documento de Formalização de Demanda), ETP (Estudo Técnico Preliminar), Termo de Referência (TR), Justificativa de Dispensa/Inexigibilidade e Termo Aditivo/Apostilamento.</td>
          </tr>
          <tr>
            <td><strong>Secretarias Finalísticas</strong></td>
            <td>Saúde (SMS), Educação (SME), Obras e Medição (SMOSP), Assistência Social (SMAS), Posturas/Meio Ambiente e Previdência (IPRC).</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- SEÇÃO 07 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">07</span>
        <h2 class="section-title">Importação Multi-Formato, OCR &amp; Proteção de Assinatura Digital</h2>
      </div>
      <table>
        <thead>
          <tr>
            <th style="width: 30%;">Categoria de Arquivo</th>
            <th style="width: 36%;">Extensões Aceitas</th>
            <th style="width: 14%;">Limite</th>
            <th>Processamento</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>PDF &amp; Imagens / Fotos</strong></td>
            <td><code>.pdf</code> (digital, escaneado ou apresentação), <code>.jpg</code>, <code>.png</code>, <code>.webp</code></td>
            <td>Até 10 MB</td>
            <td>Extração híbrida + OCR automático</td>
          </tr>
          <tr>
            <td><strong>Documentos &amp; Planilhas</strong></td>
            <td><code>.odt</code> (LibreOffice), <code>.docx</code>, <code>.doc</code> (97–2003), <code>.rtf</code>, <code>.csv</code>, <code>.txt</code>, <code>.html</code></td>
            <td>Até 5 MB</td>
            <td>Leitura estrutural + OCR em imagens embutidas</td>
          </tr>
        </tbody>
      </table>

      <div class="grid-3">
        <div class="card-soft">
          <h4>Destino: Livro de Numeração</h4>
          <p>Cataloga o documento preservando número original, hash <strong>SHA-256</strong> e vínculo do arquivo intacto.</p>
        </div>
        <div class="card-soft">
          <h4>Destino: Banco de Modelos</h4>
          <p>Cria minutas limpas com campos <code>[PARAMETRIZADOS]</code> (sem dados pessoais ou assinaturas) para a equipe reutilizar.</p>
        </div>
        <div class="card-soft">
          <h4>Destino: Redator Oficial</h4>
          <p>Abre o conteúdo extraído (ou cópia editável derivada) diretamente no Timbrado A4 oficial.</p>
        </div>
      </div>

      <div class="callout callout-amber">
        <strong>Preservação de Assinatura Digital (ICP-Brasil / Gov.br / PAdES / XMLDSig):</strong> Ao identificar assinatura criptográfica ou carimbo Gov.br/SEI, o sistema ativa o <em>Modo Preservação</em>: lê em modo somente-leitura, calcula o <strong>hash SHA-256</strong> sem alterar o arquivo original e orienta a indexação no Livro sem reexportar, preservando 100% da validade jurídica.
      </div>
      <div class="callout callout-green">
        <strong>Abastecimento Inteligente via OCR (com Validação Humana):</strong> Ao importar Portarias, Ofícios ou Memorandos, o OCR identifica servidores, matrículas, departamentos, cargos, destinatários frequentes e Marco Zero. Nada é gravado sem confirmação — um painel exibe os achados para validação em 1 clique pelo usuário ou Administrador.
      </div>
    </section>

    <!-- SEÇÃO 08 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">08</span>
        <h2 class="section-title">Numeração Oficial Sequencial, Marco Zero, Livro Eletrônico &amp; Edição Auditada</h2>
      </div>
      <div class="grid-2">
        <div class="card">
          <h4>Regras de Ouro da Numeração</h4>
          <ul class="bullet-list">
            <li><strong>Sequencial, anual e por Secretaria:</strong> o Memorando 001/2026 da SMA não conflita com o 001/2026 da SME.</li>
            <li><strong>Emita apenas quando definitivo:</strong> não reserve números para testes; em documentos de assessoria para conferência, use <em>Enviar p/ Chefia (Sem Numerar)</em>.</li>
            <li><strong>Sequência Global Municipal:</strong> espécies normativas como <code>DECRETO</code> e <code>PORTARIA</code> seguem numeração única para toda a Prefeitura.</li>
            <li><strong>Marco Zero &amp; Sigla:</strong> secretarias implantadas no meio do ano continuam do último número físico (ex.: <code>412/2026</code> → <code>413/2026</code>) com opção de incluir sigla.</li>
          </ul>
        </div>
        <div class="card">
          <h4>Livro de Numeração &amp; Edição Auditada</h4>
          <ul class="bullet-list">
            <li><strong>Edição Auditada de Documentos Salvos:</strong> o criador/elaborador (ou chefia/Admin) pode clicar em <strong>"Editar"</strong> mantendo o mesmo número oficial já gerado — toda edição exige justificativa e é gravada automaticamente nos <strong>Logs de Auditoria</strong>.</li>
            <li><strong>Filtros &amp; Selos de Chefia:</strong> filtros rápidos (<em>Todos, Meus, Hoje, Este mês, Ofícios, Memorandos, Pasta da Chefia</em>) com selos <code>AGUARDANDO CHEFIA</code>, <code>DEVOLVIDO</code>, <code>ASSESSORIA</code> e <code>APROVADO CHEFIA</code>.</li>
            <li><strong>Reaproveitar &amp; Responder:</strong> <em>"Usar como base"</em> gera novo número; <em>"Responder"</em> cita automaticamente o expediente anterior.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 09 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">09</span>
        <h2 class="section-title">Acesso, Verificação de Matrícula, Senhas &amp; Segurança</h2>
      </div>
      <div class="grid-2">
        <div class="card-soft">
          <h4>Verificação Instantânea &amp; Primeiro Acesso</h4>
          <ul class="bullet-list">
            <li>Digite apenas os números da matrícula (sem pontos/traços): o login informa na hora se você está <strong>Cadastrado</strong>, <strong>Aguardando autorização</strong> ou <strong>Não cadastrado</strong>.</li>
            <li>Em <strong>"Primeiro acesso / Esqueci minha senha"</strong>, servidores cadastrados enviam pedido de redefinição e novos servidores solicitam cadastro (sujeito à aprovação do Administrador).</li>
            <li>Após 5 tentativas incorretas consecutivas, a conta é bloqueada por 15 minutos por segurança.</li>
          </ul>
        </div>
        <div class="card-soft">
          <h4>Alterar Nome/Senha Logado &amp; LGPD</h4>
          <ul class="bullet-list">
            <li>Clique no ícone da <strong>Chave (🔑)</strong> no cabeçalho para corrigir seu <strong>Nome Completo</strong> (refletido nas assinaturas) ou trocar sua senha.</li>
            <li>A sessão expira automaticamente após períodos prolongados de inatividade.</li>
            <li><strong>Nunca compartilhe sua senha:</strong> todo documento emitido fica vinculado juridicamente à matrícula do titular.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 10 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">10</span>
        <h2 class="section-title">Comissões Processantes, PAD, Sindicância &amp; Ajuste de Conduta (CAC/TAC)</h2>
      </div>
      <div class="callout callout-info">
        <strong>Fundamentação Jurídica (Categoria 8 Oficial):</strong> 12 modelos padronizados (<code>MOD-087</code> a <code>MOD-098</code>) com observância ao Contraditório e Ampla Defesa (CF/88, art. 5º, LV), Estatuto dos Servidores de Rio Claro – RJ e arts. 20, 21 e 26 da LINDB.
      </div>
      <div class="grid-2">
        <div class="card">
          <h4>Fluxo Sequencial da Comissão (PAD / Sindicância)</h4>
          <ul class="bullet-list">
            <li><strong>MOD-087 e 088:</strong> Registro de Ocorrência e Representação Funcional.</li>
            <li><strong>MOD-089 e 090:</strong> Portaria de Instauração e Ata de Instalação dos Trabalhos.</li>
            <li><strong>MOD-091:</strong> Mandado de Citação e Notificação Inicial com contrafé.</li>
            <li><strong>MOD-092 e 093:</strong> Notificação de Testemunha e Termo de Depoimento/Inquirição.</li>
            <li><strong>MOD-094:</strong> Termo de Indiciação Formal com capitulação para Defesa Prévia.</li>
            <li><strong>MOD-095, 096 e 097:</strong> Relatório Final, Decisão da Autoridade e Termo de Juntada.</li>
          </ul>
        </div>
        <div class="card">
          <h4>Ajuste de Conduta (CAC/TAC — MOD-098) &amp; Assinaturas</h4>
          <ul class="bullet-list">
            <li><strong>Cabimento:</strong> faltas puníveis com advertência ou suspensão até 30 dias, sem má-fé dolosa, primariedade e sem dano irreversível ao erário.</li>
            <li><strong>Efeitos:</strong> suspende o PAD durante o cumprimento (6 a 24 meses); cumpridas as metas, extingue a punibilidade sem registro desabonador.</li>
            <li><strong>Assinaturas em Trio:</strong> no Redator, escolha <em>Comissão PAD/Sindicância (Trio)</em>, preencha Presidente, Secretário e Vogal, clique em <strong>"Sincronizar no Texto"</strong> (substitui <code>[PRESIDENTE]</code>, <code>[SECRETÁRIO]</code>, <code>[VOGAL]</code>) e salve o trio para reuso.</li>
          </ul>
        </div>
      </div>
    </section>

    <!-- SEÇÃO 11 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">11</span>
        <h2 class="section-title">Instalar como Aplicativo (Docs PMRC no PC e Celular) &amp; Personalização</h2>
      </div>
      <div class="grid-2">
        <div class="card-soft">
          <h4>No Computador (Windows / Mac / Linux)</h4>
          <p>No Chrome ou Edge, clique no botão <strong>"Instalar App"</strong> no topo do sistema (ou no ícone de monitor na barra de endereços) e confirme. Um atalho com o ícone oficial <strong>Docs PMRC</strong> será criado na Área de Trabalho com abertura rápida e suporte offline.</p>
        </div>
        <div class="card-soft">
          <h4>No Celular (Android &amp; iPhone / iPad)</h4>
          <p><strong>Android (Chrome):</strong> toque nos 3 pontinhos (⋮) e escolha <em>"Instalar aplicativo"</em>.<br /><strong>iPhone/iPad (Safari):</strong> toque em <em>Compartilhar</em> e depois em <em>"Adicionar à Tela de Início"</em>.</p>
        </div>
      </div>
      <div class="callout callout-green">
        <strong>Tema, Cores e Formulários para Celular:</strong> No botão de Tema (Sol/Lua/Monitor), escolha <em>Claro, Escuro ou Automático</em>, selecione entre <strong>6 Paletas de Cores</strong> (incluindo <em>Rosa Romântico</em>, preservando o papel A4 sempre branco puro para impressão) e ative <strong>"Celular / Toque Ampliado"</strong> ou <strong>"Alto Contraste"</strong> para máximo conforto visual.
      </div>
    </section>

    <!-- SEÇÃO 12 -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">12</span>
        <h2 class="section-title">Rotinas do Painel de Gestão &amp; Administração Municipal (Perfil ADMIN)</h2>
      </div>
      <ul class="bullet-list">
        <li><strong>Autorizações, Recusa de Pendentes &amp; Gestão Mobile:</strong> O painel <strong>"Gestão Admin"</strong> é 100% responsivo para celulares e telas pequenas (cards otimizados ao toque para Servidores, Mapa de Numeração e Quadro de Vagas). Na aba <em>Autorizações &amp; Senhas</em>, aprove novos cadastros, redefina senhas ou utilize o botão <strong>"Recusar"</strong> para remover pedidos indevidos de servidores inativos com registro em auditoria.</li>
        <li><strong>Cadastro Inteligente &amp; Vínculo de Assessoria:</strong> O campo <em>Departamento / Divisão</em> apresenta lista combo filtrada pelas secretarias do servidor, mantendo separação entre <em>Cargo Efetivo</em> e <em>Cargo em Comissão / FG</em>. Configure também o <strong>Vínculo de Assessoria (Redigir em Nome de...)</strong> para autorizar secretárias e assessores a elaborarem documentos para o Prefeito Municipal ou Secretários.</li>
        <li><strong>Quadro Oficial de Cargos e Funções Editável ("Quadro de Vagas"):</strong> Controle vagas legais × ocupadas × disponíveis para <strong>Anexo I (SS / CC-01 a CC-08)</strong>, <strong>Anexo II (FG)</strong> e <strong>Efetivos</strong> (<code>*</code> Em Extinção e <code>**</code> Extintos), com botão <strong>"Editar"</strong> em cada linha, inclusão por nova lei municipal e exportação em CSV.</li>
        <li><strong>Higienização vs. Anulação na Planilha <code>Numeração</code>:</strong> Administradores contam com seleção individual ou em lote para <strong>Excluir (Higienização)</strong> de testes/duplicidades ou <strong>Anular Número (Protocolo)</strong> preservando a sequência com marcação <code>[ANULADO - motivo]</code> e auditoria nos Logs.</li>
        <li><strong>Marco Zero, Escopo de Leitura &amp; Auditoria:</strong> Configure o último número herdado de livros físicos por secretaria, defina o escopo de leitura de cada servidor (<em>Toda a Secretaria</em>, <em>Apenas o Departamento</em> ou <em>Apenas Próprios</em>) e audite nos Logs toda edição pós-emissão e delegação Elaborador × Signatário.</li>
      </ul>
    </section>

    <!-- SEÇÃO 13: GLOSSÁRIO + FAQ + COMBINADOS -->
    <section class="section">
      <div class="section-header">
        <span class="section-num">13</span>
        <h2 class="section-title">Glossário Oficial, Perguntas Frequentes (FAQ) &amp; Combinados</h2>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 28%;">Termo / Conceito</th>
            <th>Significado na Rotina Municipal</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Modelo Documental</strong></td>
            <td>Minuta administrativa ou jurídica pré-estruturada com campos entre colchetes para adaptação rápida.</td>
          </tr>
          <tr>
            <td><strong>Secretaria / Pasta Ativa</strong></td>
            <td>Órgão municipal em nome do qual o servidor está operando, definindo o livro e a sigla da numeração.</td>
          </tr>
          <tr>
            <td><strong>Marco Zero &amp; Sequência Global</strong></td>
            <td><em>Marco Zero</em> registra o último número anterior à implantação. <em>Sequência Global</em> unifica Decretos e Portarias em toda a Prefeitura.</td>
          </tr>
          <tr>
            <td><strong>Higienização vs. Anulação</strong></td>
            <td><em>Higienização</em> exclui lançamentos de teste/duplicados. <em>Anulação</em> preserva o número protocolado com <code>[ANULADO]</code>.</td>
          </tr>
          <tr>
            <td><strong>Anexo I (SS/CC) &amp; Anexo II (FG)</strong></td>
            <td>Cargos de Subsídio, Comissão (CC-01 a CC-08) e Funções Gratificadas previstos na estrutura legal de Rio Claro – RJ.</td>
          </tr>
          <tr>
            <td><strong>Efetivos: <code>*</code> e <code>**</code></strong></td>
            <td>Marcações legais do quadro permanente: <code>*</code> indica <em>Cargo em Extinção</em> (na vacância) e <code>**</code> indica <em>Cargo Extinto</em>.</td>
          </tr>
          <tr>
            <td><strong>Memorando vs. Ofício</strong></td>
            <td><em>Memorando</em> tramita internamente entre setores da Prefeitura. <em>Ofício</em> destina-se a órgãos externos, autoridades ou cidadãos.</td>
          </tr>
          <tr>
            <td><strong>Timbrado A4 &amp; PII Masking</strong></td>
            <td><em>Timbrado</em> traz o brasão oficial de Rio Claro em A4. <em>PII Masking</em> mascara CPFs e e-mails antes de consultar a IA (LGPD).</td>
          </tr>
          <tr>
            <td><strong>SEI-RJ (Modo SEI &amp; HTML Limpo)</strong></td>
            <td>Modo que vincula processos <code>SEI-XXXXXX/XXXXXX/AAAA</code>, delega a numeração ao SEI-RJ e copia HTML limpo para o Editor Interno do SEI.</td>
          </tr>
          <tr>
            <td><strong>Busca Global (<code>Ctrl+K</code>)</strong></td>
            <td>Barra única que pesquisa simultaneamente documentos do Livro (inclusive Nº SEI), modelos setoriais, servidores/matrículas e tópicos do Guia.</td>
          </tr>
          <tr>
            <td><strong>Escudo LGPD &amp; Modo 100% Local</strong></td>
            <td>Proteção que mascara 11 categorias de dados pessoais localmente antes da IA e permite processar expedientes em Segredo de Justiça sem envio à nuvem.</td>
          </tr>
          <tr>
            <td><strong>Ler &amp; Responder + Suporte IA Arrastável</strong></td>
            <td>Triagem de expedientes que antecipa planos de ação por órgão abrindo direto no Redator, somada ao chat flutuante arrastável com <em>Visão Contextual da Tela (Escudo LGPD)</em>.</td>
          </tr>
          <tr>
            <td><strong>Assessoria &amp; Pasta da Chefia</strong></td>
            <td>Delegação em que secretárias/assessores redigem em nome de autoridades (Elaborador × Signatário), podendo emitir direto ou enviar para conferência <em>sem queimar número oficial</em>.</td>
          </tr>
          <tr>
            <td><strong>Edição Auditada Pós-Emissão</strong></td>
            <td>Correção de documento já salvo no Livro pelo criador/elaborador (ou chefia/Admin) preservando o número oficial, com justificativa e resumo gravados nos Logs.</td>
          </tr>
          <tr>
            <td><strong>Não Imprimíveis (<code>¶</code>) &amp; <code>Aa Itens</code></strong></td>
            <td>Recursos do Modo Avançado que exibem espaços/quebras durante a revisão (sem sair no PDF) e permitem escolher a fonte (Arial, Times ou Calibri) e o tamanho para cada parte do documento ou para todos de uma vez.</td>
          </tr>
          <tr>
            <td><strong>Matrícula nº &amp; Vocativo Editável</strong></td>
            <td>Identificação funcional impressa sob o cargo do signatário (Individual ou Dupla) e escolha/edição livre do chamamento inicial do documento.</td>
          </tr>
          <tr>
            <td><strong>Nuvem Multi-Dispositivo &amp; Remontagem 100% Fiel (GAS v4.6)</strong></td>
            <td>Grava em nuvem corpo integral + retrato visual/assinaturas/comissões (<code>Conteudo</code>/<code>MetadadosJSON</code>), documentos importados/OCR mantendo o número original (<code>CATALOGAR_DOCUMENTO</code>), Pasta da Chefia (<code>MinutasChefia</code>), Delegações, Logs, Quadro de Vagas/Comissões (<code>ConfigSistema</code>) e Meu Padrão, exigindo confirmação da planilha Google para impedir duplicidades.</td>
          </tr>
        </tbody>
      </table>

      <div class="section-header" style="margin-top: 10px;">
        <span class="section-num" style="background:#00995d;">FAQ</span>
        <h2 class="section-title" style="font-size: 10pt;">Perguntas Frequentes &amp; Resolução de Problemas (${faqs.length} tópicos)</h2>
      </div>

      ${faqsHtml}

      <div class="grid-4">
        <div class="rule-card">
          <strong>1. Senha é pessoal</strong>
          Tudo o que é emitido fica registrado no seu nome e matrícula funcional.
        </div>
        <div class="rule-card">
          <strong>2. Confira a pasta</strong>
          Verifique a secretaria ativa e o destinatário antes de gerar o número.
        </div>
        <div class="rule-card">
          <strong>3. Revise a IA</strong>
          A IA acelera minutas e dúvidas, mas a revisão técnica final é sempre do servidor.
        </div>
        <div class="rule-card">
          <strong>4. Saia ao terminar</strong>
          Encerre sua sessão sempre que utilizar computadores compartilhados.
        </div>
      </div>

      <footer class="footer-support">
        <div class="left">
          <strong>Suporte Técnico &amp; Gestão do Sistema — Docs PMRC</strong>
          Secretaria Municipal de Administração (SMA) • Departamento de Recursos Humanos (DRH) • Prefeitura Municipal de Rio Claro – RJ
        </div>
        <div class="right">
          Ramal 407 • DRH/SMA<br />
          rh@rioclaro.rj.gov.br
        </div>
      </footer>
    </section>

  </div>
</body>
</html>`;
}

/**
 * Imprime o Manual Oficial completo em A4 usando um iframe oculto isolado
 * (sem window.open, compatível com iframes, desktop, mobile e "Salvar como PDF").
 */
export function printGuiaAjudaOficial(options: PrintGuiaOptions): void {
  const html = buildGuiaAjudaPrintHtml(options);

  const existing = document.getElementById('iframe-print-guia-ajuda');
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const iframe = document.createElement('iframe');
  iframe.id = 'iframe-print-guia-ajuda';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.print();
    }
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 60_000);
  };

  // Aguarda carregamento completo das imagens embutidas (Brasão) antes de abrir o diálogo de impressão
  const images = Array.from(doc.images || []);
  if (images.length === 0 || images.every(img => img.complete)) {
    setTimeout(triggerPrint, 120);
  } else {
    let loaded = 0;
    let done = false;
    const checkDone = () => {
      if (done) return;
      loaded += 1;
      if (loaded >= images.length) {
        done = true;
        setTimeout(triggerPrint, 120);
      }
    };
    images.forEach(img => {
      img.onload = checkDone;
      img.onerror = checkDone;
    });
    setTimeout(() => {
      if (!done) {
        done = true;
        triggerPrint();
      }
    }, 1000);
  }
}
