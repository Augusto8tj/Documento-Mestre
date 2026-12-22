import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  ListOrdered,
  BookOpen,
  Users,
  HelpCircle,
  Sparkles,
  FilePen,
  CornerDownLeft,
  ArrowRight,
  Send,
  Copy,
  Building2,
  Shield,
  Bot,
  Upload,
  ShieldCheck,
  ScanEye,
  Gavel,
  Briefcase,
  ArrowLeftRight,
  Printer,
  Code2,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { isUsuarioCriadorDocumento, type ModeloDocumental, type RegistroNumeracao, type UsuarioSistema } from '../mockData';
import type { RedatorTipoDocumento } from '../documentTypes';
import type { GuiaAbaId } from './GuiaAjudaModal';
import { extractProcessoSeiFromText } from '../utils/seiIntegration';

export interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  numeracoes: RegistroNumeracao[];
  modelos: ModeloDocumental[];
  usuarios: UsuarioSistema[];
  currentUser?: UsuarioSistema | null;
  isAdmin: boolean;
  formatDataHoraExibicao: (val: string, withTime?: boolean) => string;
  onUsarDocumentoComoBase: (doc: RegistroNumeracao) => void;
  onResponderDocumento: (doc: RegistroNumeracao) => void;
  onEditarDocumentoSalvo?: (doc: RegistroNumeracao) => void;
  onAbrirLivroComBusca: (termo?: string) => void;
  onAbrirModelo: (modelo: ModeloDocumental) => void;
  onRedigirParaServidor: (servidor: UsuarioSistema) => void;
  onAbrirServidorNaGestao: (servidor: UsuarioSistema) => void;
  onAbrirGuiaNaAba: (aba: GuiaAbaId, perguntaIa?: string) => void;
  onAbrirRedatorNovo: () => void;
  onAbrirRedatorTipo?: (tipo: RedatorTipoDocumento) => void;
  onAbrirImportacao: () => void;
  onAbrirLerResponder?: () => void;
  onAbrirCentralInteligente?: () => void;
  onAbrirDossies?: () => void;
  onAbrirPastaChefia?: () => void;
  onAbrirIntegracoes?: () => void;
  onAbrirCentralTecnica?: () => void;
  onAlternarModoInicio?: () => void;
  homeViewMode?: 'completo' | 'simples';
}

type SearchCategoryFilter = 'TODOS' | 'ACOES' | 'LIVRO' | 'MODELOS' | 'SERVIDORES' | 'GUIA';

interface QuickActionCommand {
  id: string;
  titulo: string;
  subtitulo: string;
  grupo: string;
  keywords: string;
  tone: 'sky' | 'teal' | 'amber' | 'indigo' | 'emerald' | 'slate';
  icon: 'redator' | 'central' | 'dossie' | 'chefia' | 'livro' | 'integracao' | 'importar' | 'manual' | 'modo' | 'tecnica';
  run: () => void;
}

interface GuiaTopicItem {
  id: string;
  titulo: string;
  resumo: string;
  aba: GuiaAbaId;
  keywords: string;
}

const GUIA_TOPICS: GuiaTopicItem[] = [
  {
    id: 'guia-ia',
    titulo: 'Assistente IA de Dúvidas do Sistema',
    resumo: 'Tire dúvidas em linguagem natural sobre qualquer tela, botão ou fluxo do Docs PMRC.',
    aba: 'ia',
    keywords: 'ia inteligencia artificial assistente ajuda pergunta duvida chat',
  },
  {
    id: 'guia-escrever',
    titulo: 'Redator Oficial (4 Blocos Temáticos, Por Etapa, Cláusulas, Versões & Conferência)',
    resumo: 'Blocos recolhíveis, modo Ver Tudo/Por Etapa, cláusulas oficiais em 1 clique, histórico de versões, conferência pré-emissão, zoom A4, múltiplos destinatários e Aa Itens.',
    aba: 'escrever',
    keywords: 'redator escrever memorando oficio despacho circular decreto portaria pdf word wysiwyg rascunho avancado blocos tematicos ver tudo por etapa foco clausulas rapidas frases oficiais versoes historico restauracao backup novo documento conferencia pre emissao checklist zoom previa 85 100 115 multiplos destinatarios varios secretarias mesmo teor conjunto lote individual paragrafo recuo espacamento nao imprimiveis aa itens fonte por item fontes todos arial times calibri localizar substituir ctrl+h caixa tabela excluir linha excluir coluna adicionar linha coluna simbolo juridico pincel vocativo chamamento matricula',
  },
  {
    id: 'guia-chefia',
    titulo: 'Assessoria Documental, Delegação & Pasta da Chefia',
    resumo: 'Secretárias e assessores redigindo para Prefeito/Chefias (Elaborando para), envio sem numerar, aprovação e devolução.',
    aba: 'chefia',
    keywords: 'assessoria delegacao pasta chefia chefe prefeito secretaria elaborando para elaborador signatario rodape gabinete sem numerar conferir aprovar devolver observacao aguardando chefia',
  },
  {
    id: 'guia-estilos',
    titulo: 'Personalizar Timbrado, Endereço, Setor, Assinatura & Modelos Pessoais',
    resumo: 'Posição do setor acima/abaixo da secretaria, endereço próprio no cabeçalho ou rodapé, campos da assinatura, salvamento por usuário e clonagem PDF/DOCX.',
    aba: 'estilos',
    keywords: 'estilo visual personalizar timbrado cabecalho rodape endereco secretaria setor acima abaixo ocultar brasao pre timbrado assinatura campos alinhamento matricula meu padrao modelo pessoal usuario clonar pdf docx odt assinatura dupla referendo prefeito secretario pgm gabinete controladoria fazenda licitacoes 14133',
  },
  {
    id: 'guia-importar',
    titulo: 'Importar Documentos, OCR e Assinatura Digital',
    resumo: 'Leitura de PDFs escaneados, fotos, DOCX/ODT/DOC/CSV e preservação SHA-256 de ICP-Brasil/Gov.br.',
    aba: 'importar',
    keywords: 'importar ocr pdf escaneado foto docx odt doc csv assinatura digital icp brasil gov.br sha256 catalogar',
  },
  {
    id: 'guia-numero',
    titulo: 'Numeração Oficial, Sequência Global e Marco Zero',
    resumo: 'Como gerar números sem duplicidade (LockService), sigla da secretaria e continuação de livros.',
    aba: 'numero',
    keywords: 'numero numeracao sequencial marco zero global lockservice secretaria sigla',
  },
  {
    id: 'guia-livro',
    titulo: 'Livro de Numeração, Edição Auditada, Responder e Anular',
    resumo: 'Consulta ao histórico, edição de documento salvo com auditoria, filtros da Pasta da Chefia, anulação e higienização.',
    aba: 'livro',
    keywords: 'livro historico protocolo editar salvo auditoria logs anular cancelar excluir higienizar responder reaproveitar aguardando chefia devolvido assessoria',
  },
  {
    id: 'guia-comissoes',
    titulo: 'Processos & Dossiês (Sindicância, PAD, CAC/TAC), Linha do Tempo & Termo de Remessa',
    resumo: 'Gestão completa de autos, Linha do Tempo visual das 4 Fases, Termo de Remessa em 1 clique, Radar Proativo de Prazos e modelos MOD-087 a MOD-108.',
    aba: 'comissoes',
    keywords: 'pad sindicancia comissao tac cac ajuste conduta trio presidente secretario vogal dossie processo autos prazo radar prorrogacao linha do tempo 4 fases termo de remessa indice cronologico drive',
  },
  {
    id: 'guia-senha',
    titulo: 'Acesso, Matrícula, Primeiro Acesso e Alteração de Senha',
    resumo: 'Recuperação de senha, aprovação de cadastro novo e atualização de nome na assinatura.',
    aba: 'senha',
    keywords: 'senha login matricula primeiro acesso esqueci recuperar alterar nome perfil',
  },
  {
    id: 'guia-app',
    titulo: 'Instalar Aplicativo (PWA), Modo Simples vs. Completo, Tema Escuro e Celular',
    resumo: 'Alternância entre Modo Simples e Completo na Central de Início, Paleta Ctrl+K, instalação PWA no PC/celular e 6 paletas de cores.',
    aba: 'app',
    keywords: 'pwa instalar aplicativo celular android iphone tema escuro claro paleta cores rosa romantico feminino toque ampliado modo simples completo central inicio atalho ctrl+k',
  },
  {
    id: 'guia-admin',
    titulo: 'Painel de Gestão Municipal, Roteador IA Custo Zero & Modo Econômico (Admin)',
    resumo: 'Aprovação de servidores, Vínculo de Assessoria, Anexos I/II (CC/FG), Roteador IA (Ollama Local + NVIDIA NIM Free) e Modo Econômico Sob Demanda.',
    aba: 'admin',
    keywords: 'admin gestao autorizacoes vinculo assessoria delegacao cargos funcoes gratificadas anexo secretarias departamentos roteador ia custo zero ollama nvidia nim openrouter modo economico ranking vram central tecnica',
  },
  {
    id: 'guia-sei',
    titulo: 'Integração SEI-RJ (Modo SEI, HTML Limpo e Processo SEI)',
    resumo: 'Copiar HTML limpo para o Editor do SEI-RJ, vincular SEI-XXXXXX/XXXXXX/AAAA e evitar numeração dupla.',
    aba: 'sei',
    keywords: 'sei sei-rj processo eletronico proderj copiar html limpo ckeditor minuta numeracao delegada fase 2 api',
  },
  {
    id: 'guia-ler-responder',
    titulo: 'Central Inteligente — Leitura, Triagem & Encaminhamento + Tarja Visual LGPD',
    resumo: 'Ferramenta unificada com Modo Automático, upload múltiplo (PDF/OCR, prints Ctrl+V, Word/ODT), Tarja Visual LGPD, Radar de Dossiês e Perguntar aos Autos.',
    aba: 'ler_responder',
    keywords: 'central inteligente ler responder triagem autos ia decisao judicial despacho oficio lgpd escudo tarja visual redacao sigilo segredo de justica local sem nuvem perguntar aos autos pdf ocr print ctrl+v popup chat suporte',
  },
  {
    id: 'guia-faq',
    titulo: 'Perguntas Frequentes (FAQ), Manual Impresso (A4) e Solução de Problemas',
    resumo: 'Respostas rápidas, Manual Oficial A4 para curso de capacitação e suporte DRH Ramal 407.',
    aba: 'faq',
    keywords: 'faq perguntas frequentes manual a4 imprimir curso treinamento capacitacao erro travado ramal 407 drh suporte',
  },
];

function normalizeSearch(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const norm = normalizeSearch(haystack);
  return tokens.every(tok => norm.includes(tok));
}

type SearchResultItem =
  | { kind: 'ACAO'; id: string; acao: QuickActionCommand }
  | { kind: 'LIVRO'; id: string; doc: RegistroNumeracao }
  | { kind: 'MODELO'; id: string; modelo: ModeloDocumental }
  | { kind: 'SERVIDOR'; id: string; servidor: UsuarioSistema }
  | { kind: 'GUIA'; id: string; topic: GuiaTopicItem }
  | { kind: 'ASK_AI'; id: string; query: string };

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  numeracoes,
  modelos,
  usuarios,
  currentUser = null,
  isAdmin,
  formatDataHoraExibicao,
  onUsarDocumentoComoBase,
  onResponderDocumento,
  onEditarDocumentoSalvo,
  onAbrirLivroComBusca,
  onAbrirModelo,
  onRedigirParaServidor,
  onAbrirServidorNaGestao,
  onAbrirGuiaNaAba,
  onAbrirRedatorNovo,
  onAbrirRedatorTipo,
  onAbrirImportacao,
  onAbrirLerResponder,
  onAbrirCentralInteligente,
  onAbrirDossies,
  onAbrirPastaChefia,
  onAbrirIntegracoes,
  onAbrirCentralTecnica,
  onAlternarModoInicio,
  homeViewMode = 'completo',
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategoryFilter>('TODOS');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const tokens = useMemo(
    () => normalizeSearch(query).split(/\s+/).filter(Boolean),
    [query]
  );

  const quickActions = useMemo<QuickActionCommand[]>(() => {
    const abrirTipo = (tipo: RedatorTipoDocumento) => {
      if (onAbrirRedatorTipo) onAbrirRedatorTipo(tipo);
      else onAbrirRedatorNovo();
    };
    const list: QuickActionCommand[] = [
      {
        id: 'cmd-novo-oficio',
        titulo: 'Novo Ofício Oficial',
        subtitulo: 'Abre o Redator Timbrado A4 já configurado como Ofício',
        grupo: 'Redação',
        keywords: 'novo oficio redigir escrever documento externo redator criar',
        tone: 'sky',
        icon: 'redator',
        run: () => abrirTipo('OFICIO'),
      },
      {
        id: 'cmd-novo-memorando',
        titulo: 'Novo Memorando Interno',
        subtitulo: 'Abre o Redator Timbrado A4 já configurado como Memorando',
        grupo: 'Redação',
        keywords: 'novo memorando interno setor secretaria redigir escrever criar',
        tone: 'sky',
        icon: 'redator',
        run: () => abrirTipo('MEMORANDO'),
      },
      {
        id: 'cmd-novo-despacho',
        titulo: 'Novo Despacho / Encaminhamento',
        subtitulo: 'Abre o Redator para instrução ou encaminhamento processual',
        grupo: 'Redação',
        keywords: 'novo despacho encaminhamento decisorio processo redigir criar',
        tone: 'sky',
        icon: 'redator',
        run: () => abrirTipo('DESPACHO'),
      },
      {
        id: 'cmd-nova-portaria',
        titulo: 'Nova Portaria Municipal',
        subtitulo: 'Abre o Redator com sequência normativa global de Portaria',
        grupo: 'Redação',
        keywords: 'nova portaria nomeacao comissao instauracao ato normativo criar',
        tone: 'sky',
        icon: 'redator',
        run: () => abrirTipo('PORTARIA'),
      },
    ];

    if (onAbrirCentralInteligente || onAbrirLerResponder) {
      list.push({
        id: 'cmd-central-inteligente',
        titulo: 'Abrir Central Inteligente (Ler, Triar & Encaminhar)',
        subtitulo: 'Subir PDFs, prints (Ctrl+V), Word/ODT, Tarja Visual LGPD e Perguntar aos Autos',
        grupo: 'IA & Triagem',
        keywords: 'central inteligente triar triagem pdf autos ler responder ocr lgpd tarja visual print imagem perguntar autos',
        tone: 'teal',
        icon: 'central',
        run: () => {
          if (onAbrirCentralInteligente) onAbrirCentralInteligente();
          else onAbrirLerResponder?.();
        },
      });
    }

    if (onAbrirDossies) {
      list.push({
        id: 'cmd-dossies',
        titulo: 'Processos & Dossiês — Sindicância, PAD e Coleções',
        subtitulo: 'Prazos, Linha do Tempo 4 Fases, Termo de Remessa e peças vinculadas',
        grupo: 'Processos',
        keywords: 'dossie dossies processos sindicancia pad comissao prazo prorrogacao linha do tempo termo remessa colecao',
        tone: 'amber',
        icon: 'dossie',
        run: onAbrirDossies,
      });
    }

    if (onAbrirPastaChefia) {
      list.push({
        id: 'cmd-pasta-chefia',
        titulo: 'Abrir Pasta da Chefia & Delegações',
        subtitulo: 'Minutas aguardando aprovação, devolvidas ou enviadas para chefia',
        grupo: 'Fluxo',
        keywords: 'pasta chefia aprovar devolver minuta delegacao assessoria gabinete chefe prefeito',
        tone: 'amber',
        icon: 'chefia',
        run: onAbrirPastaChefia,
      });
    }

    list.push({
      id: 'cmd-livro',
      titulo: 'Abrir Livro de Numeração Oficial',
      subtitulo: 'Consultar atos emitidos, filtrar por espécie, editar com auditoria ou responder',
      grupo: 'Arquivo',
      keywords: 'livro numeracao protocolo historico emitidos planilha consulta',
      tone: 'indigo',
      icon: 'livro',
      run: () => onAbrirLivroComBusca(''),
    });

    if (onAbrirIntegracoes) {
      list.push({
        id: 'cmd-integracoes',
        titulo: 'Integrações (SGEP / SGRH)',
        subtitulo: 'Caixa de entrada de documentos vindos de outros sistemas municipais',
        grupo: 'Integrações',
        keywords: 'integracao integracoes sgep sgrh ponte recebidos sistemas',
        tone: 'indigo',
        icon: 'integracao',
        run: onAbrirIntegracoes,
      });
    }

    list.push({
      id: 'cmd-importar-ocr',
      titulo: 'Importar & Catalogar Arquivo (OCR)',
      subtitulo: 'Catalogar PDF, DOCX, ODT ou foto preservando assinatura digital SHA-256',
      grupo: 'Arquivo',
      keywords: 'importar ocr catalogar arquivo pdf docx odt foto assinatura digital',
      tone: 'emerald',
      icon: 'importar',
      run: onAbrirImportacao,
    });

    list.push({
      id: 'cmd-guia-manual',
      titulo: 'Abrir Guia Oficial & Imprimir Manual (A4)',
      subtitulo: 'Manual de capacitação v4.5 em A4, passo a passo e Assistente IA',
      grupo: 'Ajuda',
      keywords: 'guia ajuda manual a4 imprimir curso treinamento capacitacao tutorial',
      tone: 'slate',
      icon: 'manual',
      run: () => onAbrirGuiaNaAba('ia'),
    });

    if (onAlternarModoInicio) {
      list.push({
        id: 'cmd-modo-inicio',
        titulo:
          homeViewMode === 'simples'
            ? 'Mudar Central de Início para Modo Completo'
            : 'Mudar Central de Início para Modo Simples',
        subtitulo:
          homeViewMode === 'simples'
            ? 'Exibir também Processos & Dossiês, Integrações e Importar/OCR'
            : 'Tela mais limpa com apenas os módulos essenciais do dia a dia',
        grupo: 'Preferência',
        keywords: 'modo simples completo enxuto inicio central tela limpar simplificar',
        tone: 'slate',
        icon: 'modo',
        run: onAlternarModoInicio,
      });
    }

    if (isAdmin && onAbrirCentralTecnica) {
      list.push({
        id: 'cmd-central-tecnica',
        titulo: 'Abrir Central Técnica (Roteador IA & GAS)',
        subtitulo: 'Ranking Ollama/NVIDIA NIM, Modo Econômico Sob Demanda e script GAS',
        grupo: 'Admin',
        keywords: 'central tecnica roteador ia ollama nvidia nim ranking gas script planilha admin economico',
        tone: 'indigo',
        icon: 'tecnica',
        run: onAbrirCentralTecnica,
      });
    }

    return list;
  }, [
    isAdmin,
    homeViewMode,
    onAbrirRedatorTipo,
    onAbrirRedatorNovo,
    onAbrirCentralInteligente,
    onAbrirLerResponder,
    onAbrirDossies,
    onAbrirPastaChefia,
    onAbrirLivroComBusca,
    onAbrirIntegracoes,
    onAbrirImportacao,
    onAbrirGuiaNaAba,
    onAlternarModoInicio,
    onAbrirCentralTecnica,
  ]);

  const grouped = useMemo(() => {
    const limitPerGroup = category === 'TODOS' ? 5 : 15;

    const acaoMatches =
      category === 'ACOES'
        ? quickActions.filter(a =>
            matchesAllTokens(`${a.titulo} ${a.subtitulo} ${a.grupo} ${a.keywords}`, tokens)
          )
        : category === 'TODOS' && tokens.length > 0
        ? quickActions
            .filter(a =>
              matchesAllTokens(`${a.titulo} ${a.subtitulo} ${a.grupo} ${a.keywords}`, tokens)
            )
            .slice(0, 4)
        : [];

    const livroMatches =
      category === 'TODOS' || category === 'LIVRO'
        ? numeracoes
            .filter(n =>
              matchesAllTokens(
                `${n.numero} ${n.tipoDocumento} ${n.assunto} ${n.destinatario} ${n.servidor || n.usuario || ''} ${n.secretaria || ''} ${n.departamento || ''} ${n.processoSei || ''} ${n.dataHora}`,
                tokens
              )
            )
            .slice(0, limitPerGroup)
        : [];

    const modeloMatches =
      category === 'TODOS' || category === 'MODELOS'
        ? modelos
            .filter(m =>
              matchesAllTokens(
                `${m.ID} ${m.Titulo} ${m.Categoria} ${m.TipoDocumento} ${m.PalavrasChave || ''} ${m.BaseLegal || ''} ${(m.Texto || '').slice(0, 400)}`,
                tokens
              )
            )
            .slice(0, limitPerGroup)
        : [];

    const servidorMatches =
      category === 'TODOS' || category === 'SERVIDORES'
        ? usuarios
            .filter(u =>
              matchesAllTokens(
                `${u.nome} ${u.matricula} ${u.secretaria} ${(u.secretarias || []).join(' ')} ${u.departamento || ''} ${u.cargo || ''} ${u.funcaoGratificada || ''}`,
                tokens
              )
            )
            .slice(0, limitPerGroup)
        : [];

    const guiaMatches =
      category === 'TODOS' || category === 'GUIA'
        ? GUIA_TOPICS.filter(t =>
            matchesAllTokens(`${t.titulo} ${t.resumo} ${t.keywords}`, tokens)
          ).slice(0, category === 'TODOS' ? 4 : 12)
        : [];

    return { acaoMatches, livroMatches, modeloMatches, servidorMatches, guiaMatches };
  }, [quickActions, numeracoes, modelos, usuarios, tokens, category]);

  const flatItems = useMemo<SearchResultItem[]>(() => {
    const list: SearchResultItem[] = [];
    grouped.acaoMatches.forEach(acao =>
      list.push({ kind: 'ACAO', id: acao.id, acao })
    );
    grouped.livroMatches.forEach((doc, idx) =>
      list.push({ kind: 'LIVRO', id: `livro-${doc.numero}-${idx}`, doc })
    );
    grouped.modeloMatches.forEach(modelo =>
      list.push({ kind: 'MODELO', id: `modelo-${modelo.ID}`, modelo })
    );
    grouped.servidorMatches.forEach(servidor =>
      list.push({ kind: 'SERVIDOR', id: `srv-${servidor.matricula}`, servidor })
    );
    grouped.guiaMatches.forEach(topic =>
      list.push({ kind: 'GUIA', id: topic.id, topic })
    );
    if (query.trim().length >= 2) {
      list.push({ kind: 'ASK_AI', id: 'ask-ai-action', query: query.trim() });
    }
    return list;
  }, [grouped, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category]);

  const executeItem = (item: SearchResultItem) => {
    onClose();
    if (item.kind === 'ACAO') {
      item.acao.run();
    } else if (item.kind === 'LIVRO') {
      onUsarDocumentoComoBase(item.doc);
    } else if (item.kind === 'MODELO') {
      onAbrirModelo(item.modelo);
    } else if (item.kind === 'SERVIDOR') {
      if (isAdmin) {
        onAbrirServidorNaGestao(item.servidor);
      } else {
        onRedigirParaServidor(item.servidor);
      }
    } else if (item.kind === 'GUIA') {
      onAbrirGuiaNaAba(item.topic.aba);
    } else if (item.kind === 'ASK_AI') {
      onAbrirGuiaNaAba('ia', item.query);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(prev => (flatItems.length > 0 ? (prev + 1) % flatItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(prev =>
          flatItems.length > 0 ? (prev - 1 + flatItems.length) % flatItems.length : 0
        );
      } else if (e.key === 'Enter' && flatItems[activeIndex]) {
        e.preventDefault();
        executeItem(flatItems[activeIndex]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, flatItems, activeIndex]);

  if (!isOpen) return null;

  const hasQuery = query.trim().length > 0;
  const totalResults =
    grouped.acaoMatches.length +
    grouped.livroMatches.length +
    grouped.modeloMatches.length +
    grouped.servidorMatches.length +
    grouped.guiaMatches.length;

  let runningIndex = -1;

  const renderActionIcon = (icon: QuickActionCommand['icon']) => {
    switch (icon) {
      case 'redator':
        return <FilePen className="w-4 h-4" />;
      case 'central':
        return <ScanEye className="w-4 h-4" />;
      case 'dossie':
        return <Gavel className="w-4 h-4" />;
      case 'chefia':
        return <Briefcase className="w-4 h-4" />;
      case 'livro':
        return <ListOrdered className="w-4 h-4" />;
      case 'integracao':
        return <ArrowLeftRight className="w-4 h-4" />;
      case 'importar':
        return <Upload className="w-4 h-4" />;
      case 'manual':
        return <Printer className="w-4 h-4" />;
      case 'modo':
        return <SlidersHorizontal className="w-4 h-4" />;
      case 'tecnica':
        return <Code2 className="w-4 h-4" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/75 backdrop-blur-xs flex items-start justify-center p-2 sm:p-6 sm:pt-[8vh]"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de Comandos e Busca Global"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86dvh] animate-in fade-in zoom-in-95 duration-150">
        {/* Campo de Busca Principal */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900">
          <Search className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Digite um comando (ex.: novo ofício, triar PDF, dossiê, manual) ou busque no Livro, modelos e servidores..."
            className="flex-1 bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              title="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="sm:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Fechar busca"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filtros por Escopo */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 flex items-center gap-1.5 overflow-x-auto text-xs">
          {(
            [
              { id: 'TODOS', label: 'Tudo' },
              { id: 'ACOES', label: `Ações Rápidas (${quickActions.length})` },
              { id: 'LIVRO', label: `Livro (${numeracoes.length})` },
              { id: 'MODELOS', label: `Modelos (${modelos.length})` },
              { id: 'SERVIDORES', label: `Servidores (${usuarios.length})` },
              { id: 'GUIA', label: 'Guia & Ajuda' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                category === tab.id
                  ? 'bg-sky-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Corpo de Resultados */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {/* Atalhos Rápidos quando a busca está vazia */}
          {!hasQuery && category === 'TODOS' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>Atalhos de Comando Rápido</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setCategory('ACOES')}
                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Ver todos ({quickActions.length})
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAbrirRedatorNovo();
                  }}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 hover:bg-sky-100 dark:hover:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 text-left transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                    <FilePen className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Novo Documento</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Ofício, Memorando, Ato</p>
                  </div>
                </button>

                {(onAbrirCentralInteligente || onAbrirLerResponder) && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onAbrirCentralInteligente) onAbrirCentralInteligente();
                      else onAbrirLerResponder?.();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-teal-50/80 dark:bg-teal-950/30 hover:bg-teal-100 dark:hover:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                      <ScanEye className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Central Inteligente</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Ler, Triar &amp; LGPD</p>
                    </div>
                  </button>
                )}

                {onAbrirDossies ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAbrirDossies();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                      <Gavel className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Processos &amp; Dossiês</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Sindicância, PAD, Remessa</p>
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onAbrirImportacao();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <Upload className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Importar / OCR</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">PDF, DOCX, ODT ou foto</p>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAbrirGuiaNaAba('ia');
                  }}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-violet-50/80 dark:bg-violet-950/30 hover:bg-violet-100 dark:hover:bg-violet-950/60 border border-violet-200 dark:border-violet-800/70 text-left transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">Ajuda IA / Manual</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Passo a passo guiado</p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* 0. Ações Rápidas (Paleta de Comandos) */}
          {grouped.acaoMatches.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>Ações Rápidas (Executar com Enter)</span>
                </h4>
                {category === 'TODOS' && (
                  <button
                    type="button"
                    onClick={() => setCategory('ACOES')}
                    className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Ver todos os comandos
                  </button>
                )}
              </div>

              <div className="space-y-1">
                {grouped.acaoMatches.map(acao => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isActive = activeIndex === itemIdx;
                  const toneIconBg =
                    acao.tone === 'sky'
                      ? 'bg-sky-600 text-white'
                      : acao.tone === 'teal'
                      ? 'bg-teal-600 text-white'
                      : acao.tone === 'amber'
                      ? 'bg-amber-600 text-white'
                      : acao.tone === 'indigo'
                      ? 'bg-indigo-600 text-white'
                      : acao.tone === 'emerald'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-700 text-white';
                  return (
                    <button
                      key={acao.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(itemIdx)}
                      onClick={() => {
                        onClose();
                        acao.run();
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2.5 ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${toneIconBg}`}>
                          {renderActionIcon(acao.icon)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {acao.titulo}
                            </p>
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 shrink-0">
                              {acao.grupo}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {acao.subtitulo}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 1. Livro de Numeração */}
          {grouped.livroMatches.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ListOrdered className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Livro de Numeração</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAbrirLivroComBusca(query.trim());
                  }}
                  className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Abrir Livro completo
                </button>
              </div>

              <div className="space-y-1">
                {grouped.livroMatches.map((doc, idx) => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isActive = activeIndex === itemIdx;
                  return (
                    <div
                      key={`livro-${doc.numero}-${idx}`}
                      onMouseEnter={() => setActiveIndex(itemIdx)}
                      onClick={() => {
                        onClose();
                        onUsarDocumentoComoBase(doc);
                      }}
                      className={`p-2.5 rounded-xl border transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white font-mono text-[10px] font-bold">
                            {doc.numero}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-bold uppercase">
                            {doc.tipoDocumento}
                          </span>
                          {(doc.processoSei || extractProcessoSeiFromText(doc.assunto)) && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                              {doc.processoSei || extractProcessoSeiFromText(doc.assunto)}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {formatDataHoraExibicao(doc.dataHora, false)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate mt-1">
                          {doc.assunto || 'Sem assunto informado'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Para: {doc.destinatario || '—'} • Emissor: {doc.servidor || doc.usuario || '—'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onEditarDocumentoSalvo && isUsuarioCriadorDocumento(currentUser, doc) && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onClose();
                              onEditarDocumentoSalvo(doc);
                            }}
                            className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Editar este documento salvo mantendo o número (registrado na Auditoria)"
                          >
                            <FilePen className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onClose();
                            onResponderDocumento(doc);
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Redigir resposta citando este documento"
                        >
                          <Send className="w-3 h-3" />
                          <span>Responder</span>
                        </button>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onClose();
                            onUsarDocumentoComoBase(doc);
                          }}
                          className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Reaproveitar texto como base no Redator"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Base</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 2. Modelos Setoriais & Banco de Modelos */}
          {grouped.modeloMatches.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-1">
                <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Modelos Setoriais &amp; Banco de Modelos</span>
              </h4>

              <div className="space-y-1">
                {grouped.modeloMatches.map(modelo => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isActive = activeIndex === itemIdx;
                  return (
                    <button
                      key={`modelo-${modelo.ID}`}
                      type="button"
                      onMouseEnter={() => setActiveIndex(itemIdx)}
                      onClick={() => {
                        onClose();
                        onAbrirModelo(modelo);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase">
                            {modelo.TipoDocumento}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">#{modelo.ID}</span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {modelo.Categoria}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                          {modelo.Titulo}
                        </p>
                      </div>
                      <span className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0">
                        <Sparkles className="w-3 h-3" />
                        <span>Usar</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. Servidores & Matrículas */}
          {grouped.servidorMatches.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-1">
                <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Servidores &amp; Matrículas</span>
              </h4>

              <div className="space-y-1">
                {grouped.servidorMatches.map(srv => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isActive = activeIndex === itemIdx;
                  return (
                    <div
                      key={`srv-${srv.matricula}`}
                      onMouseEnter={() => setActiveIndex(itemIdx)}
                      onClick={() => {
                        onClose();
                        if (isAdmin) {
                          onAbrirServidorNaGestao(srv);
                        } else {
                          onRedigirParaServidor(srv);
                        }
                      }}
                      className={`p-2.5 rounded-xl border transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                            {srv.nome}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-[10px]">
                            Mat. {srv.matricula}
                          </span>
                          {!srv.ativo && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                              Pendente
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1 mt-0.5">
                          <Building2 className="w-3 h-3 shrink-0" />
                          <span>
                            {srv.secretaria}
                            {srv.departamento ? ` • ${srv.departamento}` : ''}
                            {srv.funcaoGratificada || srv.cargo
                              ? ` • ${srv.funcaoGratificada || srv.cargo}`
                              : ''}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onClose();
                            onRedigirParaServidor(srv);
                          }}
                          className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Iniciar Memorando endereçado a este servidor"
                        >
                          <FilePen className="w-3 h-3" />
                          <span>Redigir p/ setor</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onClose();
                              onAbrirServidorNaGestao(srv);
                            }}
                            className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Abrir cadastro no Painel de Gestão"
                          >
                            <Shield className="w-3 h-3" />
                            <span>Gestão</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4. Tópicos do Guia & Ajuda */}
          {grouped.guiaMatches.length > 0 && (
            <section className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-1">
                <HelpCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Guia de Orientações &amp; Ajuda</span>
              </h4>

              <div className="space-y-1">
                {grouped.guiaMatches.map(topic => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isActive = activeIndex === itemIdx;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(itemIdx)}
                      onClick={() => {
                        onClose();
                        onAbrirGuiaNaAba(topic.aba);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700'
                          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {topic.titulo}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {topic.resumo}
                        </p>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Nenhum resultado local */}
          {hasQuery && totalResults === 0 && (
            <div className="py-6 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Nenhum registro encontrado para &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tente outro termo ou pergunte diretamente ao Assistente IA abaixo.
              </p>
            </div>
          )}

          {/* Ação Inteligente: Perguntar à IA */}
          {query.trim().length >= 2 && (() => {
            runningIndex += 1;
            const itemIdx = runningIndex;
            const isActive = activeIndex === itemIdx;
            return (
              <button
                type="button"
                onMouseEnter={() => setActiveIndex(itemIdx)}
                onClick={() => {
                  onClose();
                  onAbrirGuiaNaAba('ia', query.trim());
                }}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  isActive
                    ? 'bg-violet-50 dark:bg-violet-950/60 border-violet-400 dark:border-violet-600'
                    : 'bg-violet-50/50 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800/70 hover:bg-violet-50 dark:hover:bg-violet-950/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-violet-900 dark:text-violet-100 truncate">
                      Perguntar à IA sobre &ldquo;{query.trim()}&rdquo;
                    </p>
                    <p className="text-[11px] text-violet-700/80 dark:text-violet-300/80">
                      Abre o Assistente IA do Docs PMRC já pronto para responder sua dúvida
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
              </button>
            );
          })()}
        </div>

        {/* Rodapé com Dicas de Teclado */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="hidden sm:flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">↑↓</kbd>
              navegar
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[10px] inline-flex items-center"><CornerDownLeft className="w-2.5 h-2.5" /></kbd>
              abrir
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-[10px]">ESC</kbd>
              fechar
            </span>
          </div>
          <span className="ml-auto font-medium">
            Busca Global Instantânea • Docs PMRC
          </span>
        </div>
      </div>
    </div>
  );
};
