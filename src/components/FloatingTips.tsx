import React, { useEffect, useState, useRef, useCallback } from 'react';

export interface DicaItem {
  id: string;
  sel: string;
  t: string;
  x: string;
  /** Se true, só é usado como alvo de guia visual pela Ajuda IA (não dispara no hover de novatos). */
  somenteGuiaIA?: boolean;
}

export interface AiGuidedStep {
  alvo: string;
  titulo: string;
  texto: string;
}

export interface VisibleUiTarget {
  id: string;
  label: string;
}

export const DICAS_SGEP: DicaItem[] = [
  { id: "pasta", sel: "#wrapper-seletor-secretaria-ativa, [data-tip=\"pasta\"]", t: "Sua pasta / Secretaria", x: "Os números e o Livro seguem a secretaria escolhida aqui. Confira sempre antes de gerar um ato oficial." },
  { id: "tipos", sel: "#type-filters, [data-tip=\"tipos\"]", t: "Tipo de documento", x: "Clique em Memorando, Ofício, Despacho, Portaria… para filtrar modelos daquela espécie." },
  { id: "indice", sel: "#category-list, [data-tip=\"indice\"]", t: "Índice Temático", x: "Escolha um assunto específico para ver apenas as minutas e modelos pertinentes." },
  { id: "busca", sel: "#search-input, [data-tip=\"busca\"]", t: "Busca inteligente", x: "Procure por título, teor do modelo, base legal, palavra-chave ou número de lei." },
  { id: "buscaglobal", sel: "#btn-global-search, [data-tip=\"buscaglobal\"]", t: "Busca Global (Ctrl+K)", x: "Pesquise em 1 segundo qualquer documento do Livro, Nº Processo SEI-RJ, modelo ou servidor.", somenteGuiaIA: true },
  { id: "navinicio", sel: "#btn-nav-central-inicio", t: "Central de Início", x: "Volte ao painel principal com alertas da Chefia, rascunhos, Ler & Responder e atos recentes.", somenteGuiaIA: true },
  { id: "navmodelos", sel: "#btn-nav-banco-modelos", t: "Banco de Modelos", x: "Navegue por todos os modelos oficiais organizados por espécie e tema.", somenteGuiaIA: true },
  { id: "favorito", sel: "[data-tip=\"favorito\"], button[title*=\"Favorito\"], button[title*=\"favorito\"]", t: "Favoritar", x: "Marque os modelos que você mais utiliza no dia a dia para acessá-los rapidamente." },
  { id: "personalizar", sel: "[data-tip=\"personalizar\"], button[title*=\"Personalizar\"]", t: "Personalizar", x: "Preencha as variáveis e campos do modelo (nomes, datas, valores) antes de copiar ou baixar." },
  { id: "redator", sel: "#btn-abrir-redator, [data-tip=\"redator\"], button:has(.lucide-pen-tool)", t: "Redator Oficial", x: "Cria Memorando, Ofício, Despacho ou Circular com numeração automática e folha timbrada oficial." },
  { id: "pastachefia", sel: "#btn-pasta-chefia, [data-tip=\"pastachefia\"]", t: "Pasta da Chefia", x: "Gerencie minutas enviadas para conferência/assinatura do Secretário ou Prefeito e documentos devolvidos para ajuste." },
  { id: "dossies", sel: "#btn-abrir-dossies, [data-tip=\"dossies\"]", t: "Processos & Dossiês (Sindicância / PAD)", x: "Agrupe documentos por processo, siga a trilha guiada em 4 fases (MOD-087 a MOD-108), faça triagem PDF/OCR dos autos, controle prazos legais e exporte em PDF, Word ou HTML." },
  { id: "dossie_nova_peca", sel: "[data-tip=\"dossie_nova_peca\"]", t: "Gerar Peça do Processo", x: "Abre o Redator Oficial pré-carregado com o modelo disciplinar certo, número do processo SEI, portaria e comissão do dossiê.", somenteGuiaIA: true },
  { id: "dossie_triagem", sel: "#btn-dossie-triagem-pdf, [data-tip=\"dossie_triagem\"]", t: "Triagem PDF/OCR dos Autos", x: "Suba vários PDFs ou folhas digitalizadas do processo para leitura 100% local com OCR, detecção de prorrogações, pendências e aplicação direta no dossiê.", somenteGuiaIA: true },
  { id: "triagemautos", sel: "#btn-triagem-autos-inicio, [data-tip=\"triagemautos\"]", t: "Triagem de Autos & RH (PDF/OCR)", x: "Analise processos administrativos, sindicâncias, requerimentos de RH ou ofícios em lote com OCR 100% local, Escudo LGPD e diagnóstico de prazos e pendências." },
  { id: "lerresponder", sel: "#btn-ler-responder-inicio, [data-tip=\"lerresponder\"]", t: "Ler & Responder (LGPD + Revisão Visual)", x: "Cole texto ou envie PDF/imagem (inclusive Ctrl+V) para revisão visual LGPD com destruição irreversível de pixels e resposta pronta no Redator Oficial." },
  { id: "centraltecnica", sel: "#btn-central-tecnica, [data-tip=\"centraltecnica\"]", t: "Central Técnica (Roteador IA & Ollama)", x: "Gerencie modelos gratuitos NVIDIA NIM, modelos locais do Ollama (com ranking justo de VRAM), modo econômico sob demanda e código GAS.", somenteGuiaIA: true },
  { id: "integracoes", sel: "#btn-abrir-integracoes, [data-tip=\"integracoes\"]", t: "Central de Integrações (SGEP / SGRH)", x: "Recepcione, visualize, armazene no Livro e recrie documentos PDF do SGEP (Estágio Probatório) e SGRH (RH), ou emita o Memorando técnico aos outros editores." },
  { id: "gerarnum", sel: "#btn-redator-gerar-num, [data-tip=\"gerarnum\"]", t: "Número oficial", x: "Cada número gerado fica registrado com o seu nome e matrícula no Livro. Gere quando o ato for valer." },
  { id: "ia", sel: "#btn-redator-ia, [data-tip=\"ia\"], button:has(.lucide-sparkles)", t: "Assistente de IA (Custo Zero + LGPD)", x: "Redige, formaliza ou resume textos com roteador gratuito (Ollama Local + NVIDIA NIM + fallback). CPFs e dados sensíveis são mascarados automaticamente pela LGPD." },
  { id: "modoredator", sel: "#btn-redator-modo, [data-tip=\"modoredator\"]", t: "Modo Simples / Avançado", x: "Ative o Modo Avançado para liberar régua A4, fontes por item (Aa Itens), tabelas, localizar/substituir (Ctrl+H) e marcas de parágrafo (¶).", somenteGuiaIA: true },
  { id: "fontesitens", sel: "#btn-redator-fontes-secoes, [data-tip=\"fontesitens\"]", t: "Fontes e Tamanhos por Item (Aa Itens)", x: "Personalize fonte e tamanho (pt) separadamente para cabeçalho, assunto, vocativo, corpo, fecho e assinatura.", somenteGuiaIA: true },
  { id: "caracteresocultos", sel: "#btn-redator-caracteres-ocultos, [data-tip=\"caracteresocultos\"]", t: "Caracteres Não Imprimíveis (¶)", x: "Mostra espaços duplos, quebras de linha e marcas de parágrafo durante a edição sem aparecer no PDF.", somenteGuiaIA: true },
  { id: "tabela", sel: "#btn-redator-tabela, [data-tip=\"tabela\"]", t: "Inserir Tabela Oficial", x: "Insere tabelas editáveis em grade livre ou modelos prontos (cronograma, orçamento, servidores).", somenteGuiaIA: true },
  { id: "simbolos", sel: "#btn-redator-simbolos, [data-tip=\"simbolos\"]", t: "Símbolos Jurídicos (§)", x: "Insere em 1 clique §, º, ª, —, • e data oficial por extenso no corpo do texto.", somenteGuiaIA: true },
  { id: "buscarsubstituir", sel: "#btn-redator-buscar-substituir, [data-tip=\"buscarsubstituir\"]", t: "Localizar e Substituir (Ctrl+H)", x: "Localiza palavras no texto e substitui individualmente ou todas de uma vez.", somenteGuiaIA: true },
  { id: "copiarsei", sel: "#btn-redator-copiar-sei, [data-tip=\"copiarsei\"]", t: "Copiar p/ SEI-RJ", x: "Copia o documento em HTML limpo pronto para colar no Editor Interno do SEI-RJ sem quebrar a formatação.", somenteGuiaIA: true },
  { id: "blocoident", sel: "#redator-sec-identificacao", t: "Bloco 01: Identificação, Destino e Numeração", x: "Configure espécie documental, destinatário (único ou múltiplos), secretaria e numeração oficial.", somenteGuiaIA: true },
  { id: "blocoredacao", sel: "#redator-sec-redacao", t: "Bloco 02: Redação Oficial", x: "Preencha assunto, vocativo, texto no editor visual, cláusulas rápidas e assistente de IA.", somenteGuiaIA: true },
  { id: "blocoassinatura", sel: "#redator-sec-assinatura", t: "Bloco 03: Assinatura e Fecho", x: "Defina fecho oficial, matrícula nº, assinatura individual, dupla/referendo ou comissão PAD/TAC.", somenteGuiaIA: true },
  { id: "blocoestilo", sel: "#redator-sec-estilo", t: "Bloco 04: Timbrado, Aparência e SEI-RJ", x: "Escolha Modelo Visual, personalize timbrado/endereço, clone PDF/DOCX ou ative o Modo SEI-RJ.", somenteGuiaIA: true },
  { id: "word", sel: "#btn-redator-word, [data-tip=\"word\"]", t: "Baixar para o Word (.doc)", x: "Gera o arquivo editável contendo o cabeçalho timbrado e o brasão oficial da Prefeitura." },
  { id: "salvarpdf", sel: "#btn-salvar-pdf-redator, [data-tip=\"salvarpdf\"], button[title*=\"Salvar em PDF\"]", t: "Salvar em PDF Timbrado A4", x: "Gera o PDF final em padrão A4 de alta definição com o brasão oficial para impressão ou assinatura digital." },
  { id: "previaflutuante", sel: "#btn-toggle-floating-preview, [data-tip=\"previaflutuante\"]", t: "Visualização Flutuante", x: "Fixe o documento em uma janela flutuante em tempo real e clique em 'Folha A4' para ver a proporção exata de impressão (A4, Ofício, Carta ou A5, Retrato/Paisagem e quebras de página)." },
  { id: "livro", sel: "#btn-abrir-livro, [data-tip=\"livro\"], button:has(.lucide-book-open)", t: "Livro de Numeração", x: "Registro completo de todos os documentos numerados na Prefeitura. Permite busca, filtros, reimpressão e resposta cruzada." },
  { id: "salvarnuvem", sel: "#btn-salvar-nuvem-livro, [data-tip=\"salvarnuvem\"]", t: "Salvar na Nuvem", x: "Verifica se algum documento salvo neste navegador ainda não está gravado integralmente na planilha Google e envia em lote." },
  { id: "meusdocs", sel: "#btn-meus-docs-livro, [data-tip=\"meusdocs\"]", t: "Meus Docs", x: "Filtra rapidamente apenas os documentos expedidos sob sua matrícula." },
  { id: "sync", sel: "#btn-sync-header, [data-tip=\"sync\"], [title^=\"Sincronizar\"]", t: "Sincronização em Nuvem", x: "Atualiza os modelos e a numeração com a planilha mestre do Google Apps Script em tempo real." },
  { id: "senha", sel: "#btn-alterar-senha, [data-tip=\"senha\"], [title^=\"Alterar Minha Senha\"]", t: "Sua senha", x: "Altere sua senha de acesso periodicamente ou sempre que julgar necessário para maior segurança." },
  { id: "admin", sel: "#btn-gestao-admin, [data-tip=\"admin\"]", t: "Painel de Administração", x: "Área restrita para cadastrar servidores, editar o Quadro Oficial de Cargos e Funções, configurar Marco Zero e auditar acessos." },
  { id: "ajuda", sel: "#btn-guia-ajuda, [data-tip=\"ajuda\"]", t: "Guia de Orientações", x: "Não sabe por onde começar? Abra o passo a passo completo, consulte perguntas frequentes ou reative estes balões de ajuda." },
  { id: "combotopo", sel: "#combo-livro-numeracao, [data-tip=\"combotopo\"]", t: "Consulta Rápida de Atos", x: "Consulte atos emitidos recentemente direto aqui no topo para ler detalhes ou responder na hora." },
  { id: "responderdoc", sel: "[data-tip=\"responderdoc\"], button:has(.lucide-reply)", t: "Resposta Oficial Cruzada", x: "Abre o Redator com o número anterior citado no assunto e o destinatário já configurados para resposta." },
  { id: "tiposredator", sel: "#redator-tipo-botoes, [data-tip=\"tiposredator\"]", t: "Espécie Documental", x: "Selecione Memorando, Ofício, Despacho, Circular, Portaria ou Decreto. A numeração e a estrutura se adaptam automaticamente." },
  { id: "destcombo", sel: "#redator-destinatario-combo, [data-tip=\"destcombo\"]", t: "Destinatários Oficiais", x: "Selecione secretarias, fundações ou tribunais da base oficial sem risco de errar o nome ou a sigla." },
  { id: "atalhosdest", sel: "#redator-atalhos-dest, [data-tip=\"atalhosdest\"]", t: "Pastas Frequentes", x: "Toque nestes atalhos rápidos para preencher Saúde, Educação, SMA, PGM ou Gabinete com um clique." },
  { id: "assuntocombo", sel: "#redator-assunto-combo, [data-tip=\"assuntocombo\"]", t: "Modelos Padronizados", x: "Carregue minutas prontas com redação técnica e fundamentação jurídica oficial da Prefeitura." },
  { id: "toolbar", sel: "#redator-toolbar, .sgep-toolbar, [data-tip=\"toolbar\"]", t: "Barra de Redação Oficial", x: "Aplique Negrito, Itálico, Listas numeradas e marcadores diretamente no Editor Visual em tempo real (WYSIWYG)." },
  { id: "tabulacao", sel: "#btn-redator-tab, [data-tip=\"tabulacao\"]", t: "Tabulação & Recuo", x: "Aumente ou diminua o recuo do texto com os botões ou diretamente pelas teclas Tab e Shift+Tab." },
  { id: "reguaparagrafo", sel: "#redator-regua-paragrafo, #btn-redator-toggle-regua, [data-tip=\"reguaparagrafo\"]", t: "Régua de Margens e Parágrafos", x: "Arraste as alças roxas na régua A4 (0–21 cm) para ajustar as Margens Esquerda/Direita e os marcadores ▼ / ▲ para os recuos de 1ª e 2ª linha." },
  { id: "margensdoc", sel: "#btn-redator-toggle-margens, [data-tip=\"margensdoc\"]", t: "Margens da Folha A4", x: "Ajuste as margens superior, inferior, esquerda e direita em centímetros.", somenteGuiaIA: true },
  { id: "autosave", sel: "#sgep-autosave-indicator, [data-tip=\"autosave\"]", t: "Salvamento em Tempo Real", x: "Seu rascunho é guardado automaticamente a cada digitação. Você não perde o texto mesmo se a página fechar." },
  { id: "copiarformatado", sel: "#btn-redator-copiar-formatado, [data-tip=\"copiarformatado\"]", t: "Copiar com Formatação", x: "Copia o texto preservando parágrafos, negritos e listas para colar no Word, Docs ou Outlook." },
  { id: "imprimirtimbrado", sel: "#btn-redator-imprimir-timbrado, [data-tip=\"imprimirtimbrado\"]", t: "Folha Timbrada A4", x: "Visualiza e imprime em folha timbrada oficial da Prefeitura de Rio Claro com brasão vetorizado." },
  { id: "emailredator", sel: "#btn-redator-mailto, [data-tip=\"emailredator\"]", t: "Encaminhar por E-mail", x: "Abre seu programa de e-mail institucional já com destinatário, número oficial e teor do documento preenchidos." },
  { id: "salvarredator", sel: "#btn-redator-salvar-registro, [data-tip=\"salvarredator\"]", t: "Emitir e Registrar", x: "Salva o documento no histórico oficial da Prefeitura e registra o ato no Livro de Numeração de forma definitiva." },
  { id: "filtrosecglobal", sel: "#container-filtro-secretaria, #filtro-secretaria-global, [data-tip=\"filtrosecglobal\"]", t: "Sigilo e Filtro por Pasta", x: "Filtra os modelos e o histórico para a sua secretaria, assegurando a privacidade e o sigilo departamental." },
  { id: "filtroseclivro", sel: "#filtro-secretaria-livro-modal, [data-tip=\"filtroseclivro\"]", t: "Secretaria no Livro", x: "Consulte apenas os atos emitidos pela secretaria municipal selecionada." },
  { id: "filtrodeptolivro", sel: "#filtro-depto-livro-modal, [data-tip=\"filtrodeptolivro\"]", t: "Filtro por Departamento", x: "Refine a pesquisa por divisões internas (ex: DRH, Protocolo, Compras) da secretaria selecionada." },
  { id: "copiarcitacao", sel: "[data-tip=\"copiarcitacao\"], button[title*=\"Copiar Referência\"]", t: "Copiar Citação Oficial", x: "Copia a referência padronizada do documento (ex: Memorando nº 012/2026 - SMA) para anexar em pareceres." },
  { id: "siglanumero", sel: "#chk-incluir-sigla, label:has(#chk-incluir-sigla), [data-tip=\"siglanumero\"]", t: "Padrão da Numeração", x: "Marque para incluir a sigla da secretaria no número (ex: 001/2026 - SMA) ou desmarque para manter apenas o número." },
  { id: "pwainstalar", sel: "#btn-instalar-pwa, [data-tip=\"pwainstalar\"]", t: "Instalar Aplicativo", x: "Instale o Banco Mestre na Área de Trabalho ou celular para abrir direto como aplicativo rápido." },
  { id: "modotema", sel: "#theme-toggle, [data-tip=\"modotema\"]", t: "Modo Escuro / Noturno", x: "Alterne entre visual claro e escuro ou escolha uma paleta de cores confortável para longos expedientes." },
  { id: "importardoc", sel: "#btn-importar-catalogar-docs, [data-tip=\"importardoc\"], button[title*=\"Importar PDF ou Word\"]", t: "Importar PDF ou Word / OCR", x: "Traga documentos prontos (PDF ou DOCX) para extrair o texto, catalogar como novo modelo ou abrir direto no Redator." },
  { id: "usarbase", sel: "[data-tip=\"usarbase\"], button[title*=\"Duplicar dados deste documento\"]", t: "Usar como Base", x: "Copia assunto e destinatário de um ato anterior para o Redator, mas com numeração limpa para emitir um novo documento." },
  { id: "localdata", sel: "[data-tip=\"localdata\"]", t: "Local e Data (Modo Avançado)", x: "Por padrão o sistema imprime 'Rio Claro – RJ' com a data de hoje. Ative para digitar outra data ou cidade." },
  { id: "wysiwyg", sel: "[data-tip=\"wysiwyg\"]", t: "Editor Visual em Tempo Real", x: "Formate negrito, itálico, listas e recuos vendo o resultado na hora — igual ao Word, sem códigos estranhos." },
  { id: "proximonum", sel: "[data-tip=\"proximonum\"]", t: "Próximo Número Previsto", x: "Mostra automaticamente qual número sequencial será emitido nesta secretaria (ou na sequência global para Decretos/Portarias)." },
  { id: "higienizarnum", sel: "[data-tip=\"higienizarnum\"]", t: "Higienização vs. Anulação (Admin)", x: "Use 'Excluir' para limpar testes/duplicidades da planilha ou 'Anular' para manter o número reservado no protocolo com justificativa." },
  { id: "quadrovagas", sel: "[data-tip=\"quadrovagas\"]", t: "Quadro Oficial de Cargos e Funções", x: "Consulte, edite e exporte as vagas em Lei (Anexo I SS/CC, Anexo II FG) e a situação do Quadro Efetivo (* Em Extinção / ** Extinto)." },
  { id: "marcozero", sel: "[data-tip=\"marcozero\"]", t: "Marco Zero de Implantação", x: "Registre o último número usado no livro físico/planilha antiga da secretaria para o sistema continuar exatamente do número seguinte." },
  { id: "assinaturas", sel: "[data-tip=\"assinaturas\"]", t: "Assinatura Oficial Inteligente", x: "Se você tiver Cargo em Comissão ou Função Gratificada no cadastro, ele aparece automaticamente na assinatura do documento." },
];

const AI_TOUR_EVENT_NAME = 'sgep:ai-guided-tour';

/** Verifica se um elemento do DOM está efetivamente renderizado e visível na tela. */
function isElementVisibleInDom(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity || '1') === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/** Localiza o elemento DOM visível correspondente a um id de dica/alvo. */
export function findVisibleElementByTipId(tipId: string): HTMLElement | null {
  if (typeof document === 'undefined' || !tipId) return null;
  const cleanId = tipId.trim().toLowerCase();
  const dica = DICAS_SGEP.find(d => d.id.toLowerCase() === cleanId);
  if (!dica) return null;

  const selectors = dica.sel.split(',').map(s => s.trim()).filter(Boolean);
  for (const sel of selectors) {
    try {
      const nodes = document.querySelectorAll(sel);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i] as HTMLElement;
        if (isElementVisibleInDom(el)) return el;
      }
    } catch {
      // Ignora seletores :has() em navegadores antigos
    }
  }
  return null;
}

/** Retorna a lista compacta dos ícones/botões realmente visíveis na tela neste instante (0 PII). */
export function scanVisibleUiTargets(): VisibleUiTarget[] {
  if (typeof document === 'undefined') return [];
  const visibles: VisibleUiTarget[] = [];
  for (let i = 0; i < DICAS_SGEP.length; i++) {
    const d = DICAS_SGEP[i];
    if (findVisibleElementByTipId(d.id)) {
      visibles.push({ id: d.id, label: d.t });
    }
  }
  return visibles;
}

/** Inicia ou pula para um passo do Guia Visual Interativo da Ajuda IA. */
export function startAiGuidedTour(steps: AiGuidedStep[], startIndex = 0): void {
  if (typeof window === 'undefined' || !Array.isArray(steps) || steps.length === 0) return;
  window.dispatchEvent(
    new CustomEvent(AI_TOUR_EVENT_NAME, {
      detail: { type: 'START', steps, startIndex },
    })
  );
}

/** Encerra o Guia Visual Interativo da Ajuda IA. */
export function stopAiGuidedTour(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(AI_TOUR_EVENT_NAME, {
      detail: { type: 'STOP' },
    })
  );
}

interface FloatingTipsProps {
  currentUserMatricula?: string;
  onShowToast?: (msg: string) => void;
}

export const FloatingTips: React.FC<FloatingTipsProps> = ({ currentUserMatricula = 'anon', onShowToast }) => {
  // === 1. Estado original das Dicas para Novatos (Hover) ===
  const [activeDica, setActiveDica] = useState<DicaItem | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);

  const activeElementRef = useRef<HTMLElement | null>(null);
  const seenTimerRef = useRef<any>(null);
  const hideTimerRef = useRef<any>(null);
  const touchTimerRef = useRef<any>(null);

  // === 2. Estado do Guia Visual Interativo comandado pela Ajuda IA ===
  const [aiSteps, setAiSteps] = useState<AiGuidedStep[]>([]);
  const [aiStepIndex, setAiStepIndex] = useState<number>(0);
  const [aiPosition, setAiPosition] = useState<{ top: number; left: number; placement: 'bottom' | 'top' | 'center'; arrowOffsetLeft: number } | null>(null);
  const [aiTargetFound, setAiTargetFound] = useState<boolean>(false);

  const aiTargetElRef = useRef<HTMLElement | null>(null);
  const aiAdvanceTimerRef = useRef<any>(null);
  const aiRetryCountRef = useRef<number>(0);

  const isAiTourActive = aiSteps.length > 0 && aiStepIndex >= 0 && aiStepIndex < aiSteps.length;
  const currentAiStep = isAiTourActive ? aiSteps[aiStepIndex] : null;

  const getStorageKey = () => `sgep_dicas_${currentUserMatricula || 'anon'}`;

  const readState = (): { v?: Record<string, number>; off?: boolean } => {
    try {
      const data = localStorage.getItem(getStorageKey());
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  };

  const saveState = (state: { v?: Record<string, number>; off?: boolean }) => {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(state));
    } catch {}
  };

  const markSeen = (id: string) => {
    const s = readState();
    s.v = s.v || {};
    s.v[id] = 1;
    saveState(s);
  };

  const clearTimers = () => {
    if (seenTimerRef.current) clearTimeout(seenTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (touchTimerRef.current) clearTimeout(touchTimerRef.current);
  };

  const closeTooltip = () => {
    clearTimers();
    setActiveDica(null);
    setPosition(null);
    activeElementRef.current = null;
  };

  const clearAiHighlightClass = useCallback(() => {
    if (aiTargetElRef.current) {
      aiTargetElRef.current.classList.remove('sgep-ai-target-blink');
      aiTargetElRef.current = null;
    }
  }, []);

  const closeAiTour = useCallback(() => {
    if (aiAdvanceTimerRef.current) clearTimeout(aiAdvanceTimerRef.current);
    clearAiHighlightClass();
    setAiSteps([]);
    setAiStepIndex(0);
    setAiPosition(null);
    setAiTargetFound(false);
  }, [clearAiHighlightClass]);

  // Calcula posição ancorada do balão da IA em relação ao ícone-alvo
  const updateAiBalloonPosition = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const margin = 12;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const approxW = Math.min(325, W - margin * 2);
    const approxH = 165;

    let placement: 'bottom' | 'top' = 'bottom';
    let top = rect.bottom + 14;
    if (top + approxH > H - margin && rect.top - approxH - 14 >= margin) {
      placement = 'top';
      top = rect.top - approxH - 14;
    }
    if (top < margin) top = margin;
    if (top + approxH > H - margin) top = Math.max(margin, H - approxH - margin);

    const targetCenterX = rect.left + rect.width / 2;
    let left = targetCenterX - approxW / 2;
    if (left < margin) left = margin;
    if (left + approxW > W - margin) left = W - approxW - margin;

    const arrowOffsetLeft = Math.min(Math.max(20, targetCenterX - left), approxW - 20);
    setAiPosition({ top, left, placement, arrowOffsetLeft });
  }, []);

  // Escuta eventos globais disparados pela Ajuda IA (SuporteIAWidget / AjudaAssistenteIA)
  useEffect(() => {
    const onTourEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<{ type: 'START' | 'STOP'; steps?: AiGuidedStep[]; startIndex?: number }>;
      const detail = customEv.detail;
      if (!detail) return;
      if (detail.type === 'STOP') {
        closeAiTour();
        return;
      }
      if (detail.type === 'START' && Array.isArray(detail.steps) && detail.steps.length > 0) {
        closeTooltip();
        aiRetryCountRef.current = 0;
        setAiSteps(detail.steps);
        setAiStepIndex(Math.min(Math.max(0, detail.startIndex || 0), detail.steps.length - 1));
      }
    };
    window.addEventListener(AI_TOUR_EVENT_NAME, onTourEvent);
    return () => window.removeEventListener(AI_TOUR_EVENT_NAME, onTourEvent);
  }, [closeAiTour]);

  // Aplica destaque piscando no elemento-alvo do passo atual e escuta clique para auto-avançar
  useEffect(() => {
    if (!currentAiStep) {
      clearAiHighlightClass();
      return;
    }

    let cancelled = false;
    let pollTimer: any = null;
    let rafId: number | null = null;
    let boundEl: HTMLElement | null = null;
    let clickHandler: (() => void) | null = null;

    const attachToElement = (el: HTMLElement, shouldScroll: boolean) => {
      if (cancelled) return;
      if (aiTargetElRef.current && aiTargetElRef.current !== el) {
        aiTargetElRef.current.classList.remove('sgep-ai-target-blink');
      }
      aiTargetElRef.current = el;
      el.classList.add('sgep-ai-target-blink');
      setAiTargetFound(true);

      if (shouldScroll) {
        try {
          const r = el.getBoundingClientRect();
          const outOfView = r.top < 50 || r.bottom > window.innerHeight - 50 || r.left < 0 || r.right > window.innerWidth;
          if (outOfView) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
          }
        } catch {}
      }

      updateAiBalloonPosition(el);

      if (boundEl !== el) {
        if (boundEl && clickHandler) {
          boundEl.removeEventListener('click', clickHandler, true);
        }
        boundEl = el;
        clickHandler = () => {
          // Quando o servidor clica no ícone destacado, avança automaticamente para o próximo passo!
          if (aiAdvanceTimerRef.current) clearTimeout(aiAdvanceTimerRef.current);
          aiAdvanceTimerRef.current = setTimeout(() => {
            setAiStepIndex(prevIdx => {
              if (prevIdx + 1 < aiSteps.length) {
                aiRetryCountRef.current = 0;
                return prevIdx + 1;
              }
              closeAiTour();
              return prevIdx;
            });
          }, 320);
        };
        el.addEventListener('click', clickHandler, true);
      }
    };

    const tryLocate = (shouldScroll: boolean) => {
      if (cancelled) return;
      const el = findVisibleElementByTipId(currentAiStep.alvo);
      if (el) {
        attachToElement(el, shouldScroll);
      } else {
        clearAiHighlightClass();
        setAiTargetFound(false);
        const W = window.innerWidth;
        const approxW = Math.min(340, W - 24);
        setAiPosition({
          top: 76,
          left: Math.max(12, Math.round((W - approxW) / 2)),
          placement: 'center',
          arrowOffsetLeft: Math.round(approxW / 2),
        });
      }
    };

    // Tentativa imediata + polling curto para acompanhar abertura de modais (ex: Redator / Livro)
    tryLocate(true);
    pollTimer = setInterval(() => {
      if (cancelled) return;
      const el = findVisibleElementByTipId(currentAiStep.alvo);
      if (el) {
        attachToElement(el, !aiTargetElRef.current);
      } else if (aiTargetElRef.current && !isElementVisibleInDom(aiTargetElRef.current)) {
        tryLocate(false);
      }
    }, 350);

    const handleReposition = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (aiTargetElRef.current && isElementVisibleInDom(aiTargetElRef.current)) {
          updateAiBalloonPosition(aiTargetElRef.current);
        }
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAiTour();
    };

    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (rafId) cancelAnimationFrame(rafId);
      if (boundEl && clickHandler) {
        boundEl.removeEventListener('click', clickHandler, true);
      }
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('keydown', handleKeyDown);
      clearAiHighlightClass();
    };
  }, [currentAiStep, aiSteps.length, clearAiHighlightClass, closeAiTour, updateAiBalloonPosition]);

  // Global function to reset/re-enable novice hover tips
  useEffect(() => {
    (window as any).reiniciarDicas = () => {
      saveState({});
      setIsDismissed(false);
      if (onShowToast) {
        onShowToast('Dicas e orientações reativadas! Elas voltarão a aparecer ao navegar pelo sistema.');
      }
    };
    return () => {
      delete (window as any).reiniciarDicas;
    };
  }, [currentUserMatricula, onShowToast]);

  // === Listener original das Dicas para Novatos (Hover) ===
  useEffect(() => {
    const handlePointerEnter = (e: MouseEvent | TouchEvent) => {
      // Se o Guia Visual da IA estiver ativo, pausa o hover de novatos para evitar sobreposição
      if (isAiTourActive) return;

      const s = readState();
      if (s.off) {
        setIsDismissed(true);
        return;
      }

      const target = e.target as HTMLElement;
      if (!target || !target.closest) return;

      // Don't trigger if hovering the tooltip popover itself
      const popElement = document.getElementById('dica-pop');
      if (popElement && popElement.contains(target)) {
        if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
        return;
      }

      // Check against all novice tips (excluindo alvos exclusivos da IA)
      for (let i = 0; i < DICAS_SGEP.length; i++) {
        const dica = DICAS_SGEP[i];
        if (dica.somenteGuiaIA) continue;
        if (s.v && s.v[dica.id]) continue; // Already seen

        try {
          const matchingElement = target.closest(dica.sel) as HTMLElement;
          if (matchingElement) {
            if (activeDica && activeDica.id === dica.id) {
              if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
              return;
            }

            clearTimers();
            activeElementRef.current = matchingElement;
            setActiveDica(dica);

            // Compute coordinates
            const rect = matchingElement.getBoundingClientRect();
            const margin = 8;
            const W = window.innerWidth;
            const H = window.innerHeight;
            const approxW = 280;
            const approxH = 110;

            let top = rect.bottom + margin;
            let left = rect.left + rect.width / 2 - approxW / 2;

            if (top + approxH > H - margin) {
              top = rect.top - approxH - margin;
            }
            if (top < margin) top = margin;
            if (left < margin) left = margin;
            if (left + approxW > W - margin) left = W - approxW - margin;

            setPosition({ top, left });

            // Auto-mark as seen after 1.8 seconds of continuous hovering
            seenTimerRef.current = setTimeout(() => {
              markSeen(dica.id);
            }, 1800);

            if (e.type === 'touchstart') {
              touchTimerRef.current = setTimeout(closeTooltip, 6000);
            }
            return;
          }
        } catch {}
      }
    };

    const handlePointerLeave = (e: MouseEvent) => {
      if (isAiTourActive) return;
      const related = e.relatedTarget as HTMLElement;
      const popElement = document.getElementById('dica-pop');
      if (popElement && popElement.contains(related)) {
        return;
      }
      hideTimerRef.current = setTimeout(closeTooltip, 200);
    };

    document.addEventListener('mouseover', handlePointerEnter, true);
    document.addEventListener('mouseout', handlePointerLeave, true);
    document.addEventListener('touchstart', handlePointerEnter, { passive: true, capture: true });

    return () => {
      document.removeEventListener('mouseover', handlePointerEnter, true);
      document.removeEventListener('mouseout', handlePointerLeave, true);
      document.removeEventListener('touchstart', handlePointerEnter, true);
      clearTimers();
    };
  }, [activeDica, currentUserMatricula, isAiTourActive]);

  // === Renderização do Balão Piscando do Guia Visual da Ajuda IA ===
  if (isAiTourActive && currentAiStep && aiPosition) {
    const isFirst = aiStepIndex === 0;
    const isLast = aiStepIndex === aiSteps.length - 1;
    const targetCatalog = DICAS_SGEP.find(d => d.id.toLowerCase() === currentAiStep.alvo.toLowerCase());

    return (
      <div
        id="dica-pop-ai"
        role="dialog"
        aria-live="assertive"
        aria-label={`Guia Visual da IA — Passo ${aiStepIndex + 1} de ${aiSteps.length}`}
        style={{
          position: 'fixed',
          top: `${aiPosition.top}px`,
          left: `${aiPosition.left}px`,
          zIndex: 9999,
          width: '320px',
          maxWidth: 'calc(100vw - 24px)',
        }}
        className="no-print sgep-ai-balloon-blink bg-slate-950/95 text-slate-100 text-xs p-3.5 rounded-2xl backdrop-blur-md pointer-events-auto transition-all duration-200"
      >
        {/* Seta direcional apontando para o ícone destacado */}
        {aiTargetFound && aiPosition.placement === 'bottom' && (
          <div
            style={{ left: `${aiPosition.arrowOffsetLeft - 7}px` }}
            className="absolute -top-2 w-3.5 h-3.5 bg-slate-950 border-t-2 border-l-2 border-amber-400 rotate-45"
          />
        )}
        {aiTargetFound && aiPosition.placement === 'top' && (
          <div
            style={{ left: `${aiPosition.arrowOffsetLeft - 7}px` }}
            className="absolute -bottom-2 w-3.5 h-3.5 bg-slate-950 border-b-2 border-r-2 border-amber-400 rotate-45"
          />
        )}

        {/* Cabeçalho com selo piscando */}
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="flex items-center flex-wrap gap-1.5 min-w-0">
            <span className="sgep-ai-badge-blink inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide shadow-xs shrink-0">
              <span>✨ Guia IA</span>
              <span>•</span>
              <span>Passo {aiStepIndex + 1}/{aiSteps.length}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={closeAiTour}
            className="text-slate-400 hover:text-white px-1 py-0.5 rounded cursor-pointer transition-colors shrink-0"
            title="Encerrar guia visual (Esc)"
          >
            ✕
          </button>
        </div>

        {/* Título e orientação do passo */}
        <div className="font-extrabold text-white text-[13px] leading-snug mb-1">
          {currentAiStep.titulo || targetCatalog?.t || 'Ação recomendada'}
        </div>
        <p className="text-slate-200 text-[11.5px] leading-relaxed mb-2.5">
          {currentAiStep.texto}
        </p>

        {/* Aviso útil quando o botão ainda está em outra aba/modal */}
        {!aiTargetFound && (
          <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[10.5px] leading-snug">
            Este botão aparecerá assim que você abrir a tela indicada ({targetCatalog?.t || currentAiStep.alvo}). O balão vai piscar automaticamente assim que ele surgir.
          </div>
        )}

        {/* Dica de clique automático */}
        {aiTargetFound && (
          <div className="mb-2.5 text-[10px] text-sky-300/90 font-medium">
            Clique no ícone piscando na tela para avançar automaticamente, ou use os botões abaixo:
          </div>
        )}

        {/* Controles do passo a passo */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setAiStepIndex(i => Math.max(0, i - 1))}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-[11px] cursor-pointer transition-colors"
              >
                ← Anterior
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  closeAiTour();
                } else {
                  setAiStepIndex(i => Math.min(aiSteps.length - 1, i + 1));
                }
              }}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-xs active:scale-95 transition-all cursor-pointer"
            >
              {isLast ? 'Concluir ✓' : 'Próximo →'}
            </button>
          </div>

          <button
            type="button"
            onClick={closeAiTour}
            className="text-[10px] text-slate-400 hover:text-amber-300 underline cursor-pointer transition-colors"
          >
            Fechar guia
          </button>
        </div>
      </div>
    );
  }

  // === Renderização original das Dicas para Novatos (Hover) ===
  if (!activeDica || !position || isDismissed) return null;

  return (
    <div
      id="dica-pop"
      role="tooltip"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
        zIndex: 9999,
        maxWidth: '300px',
        minWidth: '240px'
      }}
      className="no-print bg-slate-900/95 text-slate-100 text-xs p-3 rounded-xl shadow-2xl border border-sky-500/40 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 pointer-events-auto"
      onMouseEnter={() => {
        if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      }}
      onMouseLeave={() => {
        hideTimerRef.current = setTimeout(closeTooltip, 200);
      }}
    >
      <div className="flex items-start justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 font-bold text-sky-400 text-[12px]">
          <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse"></span>
          <span className="d-t">{activeDica.t}</span>
        </div>
        <button
          type="button"
          onClick={closeTooltip}
          className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer transition-colors"
          title="Fechar dica"
        >
          ✕
        </button>
      </div>

      <p className="d-x text-slate-200 text-[11px] leading-relaxed mb-2.5">
        {activeDica.x}
      </p>

      <div className="d-b flex items-center justify-between pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={() => {
            markSeen(activeDica.id);
            closeTooltip();
          }}
          className="d-ok px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] rounded-md shadow-xs active:scale-95 transition-all cursor-pointer"
        >
          Entendi
        </button>

        <button
          type="button"
          onClick={() => {
            const s = readState();
            s.off = true;
            saveState(s);
            setIsDismissed(true);
            closeTooltip();
            if (onShowToast) {
              onShowToast('Dicas desativadas. Você pode reativá-las a qualquer momento no Guia de Ajuda (?)');
            }
          }}
          className="d-off text-[10px] text-slate-400 hover:text-sky-300 underline cursor-pointer transition-colors"
        >
          Parar dicas
        </button>
      </div>
    </div>
  );
};
