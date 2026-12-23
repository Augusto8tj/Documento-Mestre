import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  X,
  Send,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  BookOpen,
  ShieldCheck,
  ShieldAlert,
  MessageSquare,
  Minimize2,
  Eye,
  EyeOff,
  ScanSearch,
  Globe,
  Search,
  Lock,
  GripVertical,
  RotateCcw,
  Navigation,
  ScanEye,
} from 'lucide-react';
import { analyzeAndMaskLGPD } from '../lib/piiMasking';
import {
  AiGuidedStep,
  scanVisibleUiTargets,
  startAiGuidedTour,
} from './FloatingTips';
import { DossieContextoIA } from '../utils/dossiesProcessos';

export interface TelaContextoSnapshot {
  telaAtual: string;
  dossie?: DossieContextoIA;
  redator?: {
    tipoDocumento: string;
    modoAvancado: boolean;
    modoSeiAtivo: boolean;
    processoSeiStatus: 'VALIDO' | 'FORMATO_INVALIDO' | 'NAO_INFORMADO';
    numeroGerado: string;
    estiloVisual: string;
    modoAssinatura: string;
    temDestinatario: boolean;
    temAssunto: boolean;
    temReferencia: boolean;
    assuntoBruto: string;
    textoBruto: string;
  };
  livro?: {
    abaAtiva: string;
    totalRegistros: number;
    filtroRapido: string;
    apenasMeus: boolean;
    termoBusca: string;
  };
  modelos?: {
    totalModelos: number;
    tipoFiltrado: string;
    categoriaSelecionada: string | null;
    buscaAtiva: string;
  };
  geral?: {
    temRascunhoSalvo: boolean;
    rascunhoTipo?: string;
    pendenciasAdmin: number;
    totalLivroEscopo: number;
  };
}

interface ChatTurn {
  id: string;
  pergunta: string;
  resposta: string;
  passosGuiados?: AiGuidedStep[];
  fonte?: string;
  usouVisaoTela?: boolean;
  timestamp: string;
}

interface SuporteIAWidgetProps {
  telaAtual: string;
  userRole: string;
  activeSecretaria: string;
  userName: string;
  contextoTela: TelaContextoSnapshot;
  onAbrirGuiaCompleto: () => void;
  onAbrirLerResponder: () => void;
  onAbrirTriagemAutos?: () => void;
  onAbrirBuscaGlobal?: () => void;
  onToggleModoSeiRedator?: (ativar: boolean) => void;
  onCopiarParaSeiRedator?: () => void;
}

function formatModelLabel(fonte?: string | null): string | null {
  if (!fonte) return null;
  const f = fonte.trim();
  if (!f) return null;
  const lower = f.toLowerCase();
  if (lower.startsWith('ollama:')) return `Ollama Local • ${f.slice(7)}`;
  if (lower.includes('nemotron-3.5-super-vl')) return 'NVIDIA Nemotron 3.5 Super VL';
  if (lower.includes('nemotron-3.5-bolt')) return 'NVIDIA Nemotron 3.5 Bolt';
  if (lower.includes('qwen4-35b')) return 'NVIDIA Qwen 4 35B';
  if (lower.includes('deepseek-v4.1-flash')) return 'NVIDIA DeepSeek V4.1 Flash';
  if (lower.startsWith('nvidia/')) return `NVIDIA ${f.slice(7)}`;
  if (lower === 'gemini-4-hydrogen') return 'Gemini 4 Hydrogen';
  return f;
}

function renderInlineRich(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900 dark:text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[10px] text-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderMessageBody(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (/^[-•*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-0.5">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-600 dark:bg-sky-400 shrink-0" />
              <span>{renderInlineRich(line.replace(/^[-•*]\s+/, ''))}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)[.)]\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5">
              <span className="mt-0.5 w-4 h-4 rounded-full bg-sky-100 dark:bg-sky-900/70 text-sky-800 dark:text-sky-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                {numMatch[1]}
              </span>
              <span>{renderInlineRich(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineRich(line)}</p>;
      })}
    </div>
  );
}

/** Extrai marcadores [CAMPOS] pendentes no texto do Redator sem incluir dados pessoais. */
function extractPendingBrackets(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/\[[^\[\]\n]{2,60}\]/g) || [];
  const filtered = matches.filter(
    m => !/^\[(CPF|CNPJ|EMAIL|TELEFONE|RG|SUS|PIS|CONTA|ENDERECO|CEP|SIGILO)_/i.test(m)
  );
  return Array.from(new Set(filtered));
}

export const SuporteIAWidget: React.FC<SuporteIAWidgetProps> = ({
  telaAtual,
  userRole,
  activeSecretaria,
  userName,
  contextoTela,
  onAbrirGuiaCompleto,
  onAbrirLerResponder,
  onAbrirTriagemAutos,
  onAbrirBuscaGlobal,
  onToggleModoSeiRedator,
  onCopiarParaSeiRedator,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [pergunta, setPergunta] = useState('');
  const [historico, setHistorico] = useState<ChatTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modeloAtivo, setModeloAtivo] = useState<string | null>(null);

  // Controles de Visão Contextual da Tela com Escudo LGPD — PAUSADO por padrão (100% sob demanda para economia)
  const [lerContextoTela, setLerContextoTela] = useState(false);
  const [incluirTextoRedatorAnonimizado, setIncluirTextoRedatorAnonimizado] = useState(false);

  // Posição flutuante arrastável do bloco de chat "Suporte IA • Docs PMRC"
  const DIALOG_POS_STORAGE_KEY = 'bm_suporte_ia_dialog_pos_v1';
  const FAB_POS_STORAGE_KEY = 'bm_suporte_ia_fab_pos_v1';
  const [dialogPos, setDialogPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem(DIALOG_POS_STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {}
    return null;
  });
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem(FAB_POS_STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {}
    return null;
  });
  const [isDraggingDialog, setIsDraggingDialog] = useState(false);
  const [isDraggingFab, setIsDraggingFab] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const fabDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressFabClickRef = useRef(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const clampDialogPosition = (x: number, y: number) => {
    const margin = 8;
    const width = dialogRef.current?.offsetWidth || Math.min(420, window.innerWidth - 24);
    const height = dialogRef.current?.offsetHeight || Math.min(630, Math.round(window.innerHeight * 0.76));
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    return {
      x: Math.min(Math.max(margin, Math.round(x)), maxX),
      y: Math.min(Math.max(margin, Math.round(y)), maxY),
    };
  };

  const clampFabPosition = (x: number, y: number) => {
    const margin = 8;
    const width = fabRef.current?.offsetWidth || 148;
    const height = fabRef.current?.offsetHeight || 44;
    const maxX = Math.max(margin, window.innerWidth - width - margin);
    const maxY = Math.max(margin, window.innerHeight - height - margin);
    return {
      x: Math.min(Math.max(margin, Math.round(x)), maxX),
      y: Math.min(Math.max(margin, Math.round(y)), maxY),
    };
  };

  useEffect(() => {
    if (!fabPos) return;
    const handleClampFab = () => {
      setFabPos(prev => (prev ? clampFabPosition(prev.x, prev.y) : null));
    };
    const timer = window.setTimeout(handleClampFab, 50);
    window.addEventListener('resize', handleClampFab);
    window.addEventListener('orientationchange', handleClampFab);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', handleClampFab);
      window.removeEventListener('orientationchange', handleClampFab);
    };
  }, [Boolean(fabPos)]);

  useEffect(() => {
    if (!isOpen) return;
    window.setTimeout(() => {
      inputRef.current?.focus();
      setDialogPos(prev => (prev ? clampDialogPosition(prev.x, prev.y) : null));
    }, 60);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !dialogPos) return;
    const handleResize = () => {
      setDialogPos(prev => (prev ? clampDialogPosition(prev.x, prev.y) : null));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, dialogPos]);

  const handleFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = fabRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    fabDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
  };

  const handleFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = fabDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= 5) {
      drag.moved = true;
      setIsDraggingFab(true);
    }
    if (drag.moved) {
      setFabPos(clampFabPosition(drag.originX + dx, drag.originY + dy));
    }
  };

  const handleFabPointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = fabDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (drag.moved) {
      const finalPos = clampFabPosition(
        drag.originX + (e.clientX - drag.startX),
        drag.originY + (e.clientY - drag.startY)
      );
      setFabPos(finalPos);
      try {
        localStorage.setItem(FAB_POS_STORAGE_KEY, JSON.stringify(finalPos));
      } catch {}
      suppressFabClickRef.current = true;
      window.setTimeout(() => {
        suppressFabClickRef.current = false;
      }, 120);
    }
    fabDragRef.current = null;
    setIsDraggingFab(false);
  };

  const handleFabClick = () => {
    if (suppressFabClickRef.current) {
      suppressFabClickRef.current = false;
      return;
    }
    setIsOpen(prev => !prev);
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button, input, a, select, textarea')) return;
    const rect = dialogRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    setIsDraggingDialog(true);
    setDialogPos(clampDialogPosition(rect.left, rect.top));
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const nextX = drag.originX + (e.clientX - drag.startX);
    const nextY = drag.originY + (e.clientY - drag.startY);
    setDialogPos(clampDialogPosition(nextX, nextY));
  };

  const handleHeaderPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalPos = clampDialogPosition(
      drag.originX + (e.clientX - drag.startX),
      drag.originY + (e.clientY - drag.startY)
    );
    dragStateRef.current = null;
    setIsDraggingDialog(false);
    setDialogPos(finalPos);
    try {
      localStorage.setItem(DIALOG_POS_STORAGE_KEY, JSON.stringify(finalPos));
    } catch {}
  };

  const handleResetDialogPosition = () => {
    setDialogPos(null);
    setFabPos(null);
    try {
      localStorage.removeItem(DIALOG_POS_STORAGE_KEY);
      localStorage.removeItem(FAB_POS_STORAGE_KEY);
    } catch {}
  };

  // Sem chamada automática a /api/ai/modelo-ativo na abertura (modo econômico: exibe o modelo retornado pela própria resposta)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [historico, isLoading]);

  // Análise LGPD local sob demanda — só executa quando o pop-up está ABERTO e o servidor ativou a leitura da tela
  const escudoRedator = useMemo(() => {
    if (!isOpen || !lerContextoTela) return null;
    const r = contextoTela.redator;
    if (!r) return null;
    const textoLimpo = (r.textoBruto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const pendingBrackets = extractPendingBrackets(textoLimpo);
    const escudoTexto = analyzeAndMaskLGPD(textoLimpo.slice(0, 1200));
    const escudoAssunto = analyzeAndMaskLGPD((r.assuntoBruto || '').slice(0, 220));
    const altoSigilo = escudoTexto.riscoSigilo === 'ALTO' || escudoAssunto.riscoSigilo === 'ALTO';
    const alertasSigilo = Array.from(
      new Set([...escudoTexto.alertasSigilo, ...escudoAssunto.alertasSigilo].map(a => a.titulo))
    );
    return {
      textoCaracteres: textoLimpo.length,
      pendingBrackets,
      escudoTexto,
      escudoAssunto,
      altoSigilo,
      alertasSigilo,
    };
  }, [isOpen, lerContextoTela, contextoTela.redator]);

  // Resumo curto e transparente do que o pop-up "vê" na tela atual
  const resumoVisaoTela = useMemo(() => {
    if (!lerContextoTela) return 'Visão da tela pausada pelo servidor';
    if (contextoTela.dossie) {
      const d = contextoTela.dossie;
      const prazoTxt =
        d.nivelPrazo === 'ENCERRADO'
          ? 'Encerrado'
          : d.diasRestantes < 0
          ? `Prazo excedido (${Math.abs(d.diasRestantes)}d)`
          : `${d.diasRestantes}d restantes`;
      return `${d.tipoLabel} • Fase ${d.faseAtualNumero}/4 • ${prazoTxt} • LGPD OK`;
    }
    if (contextoTela.redator && escudoRedator) {
      const r = contextoTela.redator;
      const partes = [
        r.tipoDocumento,
        r.modoSeiAtivo ? 'SEI-RJ ON' : 'Numeração PMRC',
      ];
      if (escudoRedator.pendingBrackets.length > 0) {
        partes.push(`${escudoRedator.pendingBrackets.length} campo(s) [...]`);
      } else if (!r.temDestinatario || !r.temAssunto) {
        partes.push('Campos essenciais pendentes');
      } else {
        partes.push('Pronto p/ revisão');
      }
      return partes.join(' • ');
    }
    if (contextoTela.livro) {
      const l = contextoTela.livro;
      return `${l.totalRegistros} registro(s)${l.filtroRapido !== 'TODOS' ? ` • Filtro: ${l.filtroRapido}` : ''}${l.termoBusca ? ' • Busca ativa' : ''}`;
    }
    if (contextoTela.modelos) {
      const m = contextoTela.modelos;
      return `${m.totalModelos} modelo(s)${m.categoriaSelecionada ? ` • ${m.categoriaSelecionada.slice(0, 24)}` : ''}`;
    }
    if (contextoTela.geral) {
      const g = contextoTela.geral;
      const itens = [`${g.totalLivroEscopo} ato(s) no Livro`];
      if (g.temRascunhoSalvo) itens.push('Rascunho pendente');
      if (userRole === 'ADMIN' && g.pendenciasAdmin > 0) itens.push(`${g.pendenciasAdmin} autorização(ões)`);
      return itens.join(' • ');
    }
    return telaAtual;
  }, [lerContextoTela, contextoTela, escudoRedator, userRole, telaAtual]);

  // Sugestões inteligentes adaptadas ao que realmente está na tela agora (foco em passo a passo guiado)
  const sugestoesContextuais = useMemo(() => {
    const telaLower = telaAtual.toLowerCase();
    if (telaLower.includes('triagem inteligente')) {
      return [
        'Passo a passo: como subir PDFs/DOCX ou colar texto na Central Inteligente e lançar ou atualizar um Dossiê automaticamente?',
        'Como usar a Tarja Visual LGPD, o modo Somente Local e fazer perguntas aos autos?',
        'Como gerar a próxima peça obrigatória, exportar o relatório HTML ou arquivar no Google Drive?',
      ];
    }
    if (telaLower.includes('central técnica')) {
      return [
        'Passo a passo: como listar meus modelos do Ollama local e rodar o ranking justo descontando o aquecimento na VRAM?',
        'Como configurar prioridade 100% gratuita (Ollama → NVIDIA NIM → OpenRouter) com fallback automático?',
        'Como funciona o Modo Econômico Sob Demanda para centenas de servidores?',
      ];
    }
    if (contextoTela.dossie) {
      const d = contextoTela.dossie;
      return [
        'Passo a passo: como gerar o Termo de Remessa / Índice Cronológico em 1 clique e acompanhar a Linha do Tempo das 4 Fases?',
        `Estou na ${d.faseAtualTitulo} (${d.tipoLabel}). Qual a próxima peça obrigatória agora?`,
        'Passo a passo: como usar a Triagem PDF/OCR neste dossiê para detectar prorrogações, prazos e riscos de nulidade?',
      ];
    }
    if (contextoTela.redator && escudoRedator) {
      const r = contextoTela.redator;
      const sugs: string[] = [];
      if (escudoRedator.pendingBrackets.length > 0 || !r.temDestinatario || !r.temAssunto) {
        sugs.push('O que ainda falta preencher neste documento? Como usar a Etapa 05 (Conferência da IA)?');
      } else {
        sugs.push('Passo a passo: como usar a Etapa 05 (Conferência da IA) e os balões de revisão antes de emitir?');
      }
      if (r.processoSeiStatus === 'FORMATO_INVALIDO') {
        sugs.push('Por que o Nº Processo SEI-RJ está marcando formato inválido?');
      } else if (!r.modoSeiAtivo) {
        sugs.push('Passo a passo: quando e como ativar o Modo SEI-RJ neste documento?');
      } else {
        sugs.push('Passo a passo: como colar esta minuta no Editor Interno do SEI-RJ sem quebrar a formatação?');
      }
      if (['DECRETO', 'PROJETO_LEI', 'PORTARIA'].includes(r.tipoDocumento) && r.modoAssinatura === 'INDIVIDUAL') {
        sugs.push(`Passo a passo: devo usar Assinatura Dupla / Referendo neste ${r.tipoDocumento}?`);
      } else if (!r.modoAvancado) {
        sugs.push('Passo a passo: quais recursos ganho ao ativar o Modo Avançado (¶, Aa Itens, tabelas, régua)?');
      } else {
        sugs.push('Passo a passo: como enviar esta minuta para a Pasta da Chefia sem queimar número oficial?');
      }
      return sugs;
    }

    if (contextoTela.livro) {
      return [
        'Passo a passo: como editar um documento já salvo mantendo o mesmo número oficial?',
        'Como filtrar documentos da Pasta da Chefia ou pesquisar pelo Nº SEI-RJ?',
        'Qual a diferença entre Higienizar (Excluir) e Anular um número?',
      ];
    }

    if (telaLower.includes('gestão') || (userRole === 'ADMIN' && (contextoTela.geral?.pendenciasAdmin || 0) > 0)) {
      return [
        'Passo a passo: como configurar o Roteador de IA Custo Zero (Ollama Local + NVIDIA NIM) na Central Técnica?',
        'Passo a passo: como vincular autoridades (Vínculo de Assessoria) no cadastro de um servidor?',
        'Como aprovar cadastros pendentes, configurar Marco Zero ou editar o Quadro de Cargos?',
      ];
    }

    const baseSugs = [
      'Passo a passo: como usar a Central Inteligente (PDF/OCR/Word/print) com Tarja Visual LGPD e lançar um Dossiê automaticamente?',
      'Passo a passo: como alternar entre Modo Simples e Completo e executar comandos rápidos no Ctrl+K?',
      'Passo a passo: como conduzir uma Sindicância/PAD na Linha do Tempo das 4 Fases e gerar o Termo de Remessa em 1 clique?',
    ];
    if (userRole === 'ADMIN') {
      baseSugs.push('Passo a passo: como configurar modelos gratuitos NVIDIA NIM e Ollama local na Central Técnica?');
    } else {
      baseSugs.push('Passo a passo: como imprimir o Manual Oficial (A4) de capacitação e usar a Pasta da Chefia?');
    }
    return baseSugs;
  }, [contextoTela, escudoRedator, telaAtual, userRole]);

  // Constrói payload sanitizado da tela atual APENAS quando solicitado sob demanda (respeitando o Escudo LGPD)
  const buildSanitizedScreenPayload = (forcarLeituraPontual = false) => {
    if (!lerContextoTela && !forcarLeituraPontual) return null;
    const payload: Record<string, any> = {
      telaAtual,
    };

    if (contextoTela.redator) {
      const r = contextoTela.redator;
      const textoLimpo = (r.textoBruto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const pendingBrackets = escudoRedator ? escudoRedator.pendingBrackets : extractPendingBrackets(textoLimpo);
      const escudoTexto = escudoRedator ? escudoRedator.escudoTexto : analyzeAndMaskLGPD(textoLimpo.slice(0, 1200));
      const escudoAssunto = escudoRedator ? escudoRedator.escudoAssunto : analyzeAndMaskLGPD((r.assuntoBruto || '').slice(0, 220));
      const altoSigilo = escudoRedator
        ? escudoRedator.altoSigilo
        : escudoTexto.riscoSigilo === 'ALTO' || escudoAssunto.riscoSigilo === 'ALTO';
      const podeEnviarTrecho = incluirTextoRedatorAnonimizado && !altoSigilo && textoLimpo.length > 0;
      payload.redator = {
        tipoDocumento: r.tipoDocumento,
        modoAvancado: r.modoAvancado,
        modoSeiAtivo: r.modoSeiAtivo,
        processoSeiStatus:
          r.processoSeiStatus === 'VALIDO'
            ? 'Preenchido e válido (padrão SEI-RJ)'
            : r.processoSeiStatus === 'FORMATO_INVALIDO'
            ? 'Preenchido, mas fora do padrão SEI-XXXXXX/XXXXXX/AAAA'
            : 'Não informado',
        numeroGerado: r.numeroGerado || '',
        estiloVisual: r.estiloVisual,
        modoAssinatura: r.modoAssinatura,
        temDestinatario: r.temDestinatario,
        temAssunto: r.temAssunto,
        temReferencia: r.temReferencia,
        textoCaracteres: textoLimpo.length,
        camposPendentesColchetes: pendingBrackets.length,
        exemplosColchetes: pendingBrackets.slice(0, 6),
        assuntoAnonimizado: !altoSigilo ? escudoAssunto.maskedText : '',
        trechoTextoAnonimizado: podeEnviarTrecho ? escudoTexto.maskedText : '',
      };
    }

    if (contextoTela.livro) {
      payload.livro = {
        abaAtiva: contextoTela.livro.abaAtiva,
        totalRegistros: contextoTela.livro.totalRegistros,
        filtroRapido: contextoTela.livro.filtroRapido,
        apenasMeus: contextoTela.livro.apenasMeus,
        termoBusca: analyzeAndMaskLGPD(contextoTela.livro.termoBusca || '').maskedText,
      };
    }

    if (contextoTela.modelos) {
      payload.modelos = {
        totalModelos: contextoTela.modelos.totalModelos,
        tipoFiltrado: contextoTela.modelos.tipoFiltrado,
        categoriaSelecionada: contextoTela.modelos.categoriaSelecionada,
        buscaAtiva: analyzeAndMaskLGPD(contextoTela.modelos.buscaAtiva || '').maskedText,
      };
    }

    if (contextoTela.dossie) {
      payload.dossie = contextoTela.dossie;
    }

    if (contextoTela.geral) {
      payload.geral = contextoTela.geral;
    }

    // Mapeia os ícones e botões realmente visíveis na tela neste instante (0 PII) para os balões guiados da IA
    const elementosVisiveis = scanVisibleUiTargets();
    if (elementosVisiveis.length > 0) {
      payload.elementosVisiveis = elementosVisiveis;
    }

    return payload;
  };

  const enviarMensagem = async (texto?: string, opts?: { incluirContextoTelaPontual?: boolean }) => {
    const q = (texto !== undefined ? texto : pergunta).trim();
    if (!q || isLoading) return;

    setIsLoading(true);
    setErro(null);
    setPergunta('');

    const screenPayload = buildSanitizedScreenPayload(Boolean(opts?.incluirContextoTelaPontual));
    // Mesmo em modo econômico (sem ler conteúdo/rascunho da tela), informa apenas os IDs dos botões visíveis (0 PII)
    // para que a Ajuda IA possa acender os balões guiados passo a passo sobre os botões reais da tela.
    const elementosVisiveisGuia = !screenPayload ? scanVisibleUiTargets() : [];
    const contextoTelaFinal =
      screenPayload ||
      (elementosVisiveisGuia.length > 0
        ? { telaAtual, elementosVisiveis: elementosVisiveisGuia }
        : null);

    try {
      const resp = await fetch('/api/ai/ajuda-sistema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pergunta: q,
          historico: historico.slice(-4).map(h => ({
            pergunta: h.pergunta,
            resposta: h.resposta,
          })),
          contextoUsuario: {
            perfil: userRole,
            secretaria: activeSecretaria,
            nome: userName,
            origem: `Pop-up Suporte em Tempo Real (${telaAtual})`,
          },
          contextoTela: contextoTelaFinal,
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.resposta) {
        throw new Error(data?.error || 'Não foi possível obter resposta agora.');
      }

      if (data.fonte) setModeloAtivo(String(data.fonte));

      const passosGuiados: AiGuidedStep[] = Array.isArray(data.passosGuiados)
        ? data.passosGuiados.filter((p: any) => p && p.alvo && p.texto)
        : [];

      if (passosGuiados.length > 0) {
        startAiGuidedTour(passosGuiados, 0);
      }

      setHistorico(prev => [
        ...prev,
        {
          id: `pop-${Date.now()}`,
          pergunta: q,
          resposta: String(data.resposta),
          passosGuiados,
          fonte: data.fonte,
          usouVisaoTela: Boolean(screenPayload),
          timestamp: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err: any) {
      setErro(err?.message || 'Erro de conexão com o suporte IA.');
    } finally {
      setIsLoading(false);
    }
  };

  const enviarMensagemRef = useRef(enviarMensagem);
  enviarMensagemRef.current = enviarMensagem;

  useEffect(() => {
    const handleOpenWithPrompt = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prompt?: string }>).detail;
      setIsOpen(true);
      if (detail?.prompt && detail.prompt.trim()) {
        window.setTimeout(() => {
          enviarMensagemRef.current(detail.prompt);
        }, 120);
      }
    };
    window.addEventListener('sgep:open-ai-with-prompt', handleOpenWithPrompt);
    return () => window.removeEventListener('sgep:open-ai-with-prompt', handleOpenWithPrompt);
  }, []);

  const handleDiagnosticarTela = () => {
    if (contextoTela.dossie) {
      enviarMensagem(
        `Analise o dossiê aberto (${contextoTela.dossie.tipoLabel}) na minha tela agora: avalie prazo, fase atual, peças já concluídas e alertas, e me diga qual é a próxima peça exata que devo gerar e como evitar nulidade.`,
        { incluirContextoTelaPontual: true }
      );
    } else if (contextoTela.redator) {
      enviarMensagem(
        'Analise os dados da minha tela do Redator Oficial agora: diga o que já está ok, o que falta preencher ou corrigir (campos, colchetes [...], SEI-RJ ou assinatura) e qual o próximo passo recomendado.',
        { incluirContextoTelaPontual: true }
      );
    } else {
      enviarMensagem(
        `Analise minha tela atual (${telaAtual}) e me oriente sobre as ações mais úteis disponíveis aqui agora.`,
        { incluirContextoTelaPontual: true }
      );
    }
  };

  const handleCopy = (turn: ChatTurn) => {
    navigator.clipboard.writeText(turn.resposta);
    setCopiedId(turn.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const ultimaFonte = historico.length > 0 ? historico[historico.length - 1].fonte : null;
  const poweredLabel = formatModelLabel(ultimaFonte || modeloAtivo);

  const computedDialogPos = useMemo(() => {
    if (dialogPos) return dialogPos;
    if (!fabPos || typeof window === 'undefined') return null;
    const width = Math.min(420, window.innerWidth - 24);
    const height = Math.min(630, Math.round(window.innerHeight * 0.76));
    const fabW = fabRef.current?.offsetWidth || 148;
    const fabH = fabRef.current?.offsetHeight || 44;
    const preferredX = fabPos.x + fabW / 2 > window.innerWidth / 2
      ? fabPos.x + fabW - width
      : fabPos.x;
    const preferredY = fabPos.y > height + 20
      ? fabPos.y - height - 12
      : fabPos.y + fabH + 12;
    return clampDialogPosition(preferredX, preferredY);
  }, [dialogPos, fabPos, isOpen]);

  return (
    <>
      {/* Janela Pop-up Flutuante e Arrastável de Interação em Tempo Real com Visão Contextual da Tela */}
      {isOpen && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label="Pop-up de Suporte IA em Tempo Real"
          style={
            computedDialogPos
              ? {
                  left: `${computedDialogPos.x}px`,
                  top: `${computedDialogPos.y}px`,
                }
              : undefined
          }
          className={`fixed z-[76] print:hidden ${
            computedDialogPos
              ? ''
              : 'bottom-32 md:bottom-20 right-3 sm:right-5'
          } w-[calc(100vw-1.5rem)] sm:w-[420px] h-[76dvh] max-h-[630px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden ${
            isDraggingDialog
              ? 'transition-none ring-2 ring-sky-400/70 select-none'
              : 'animate-in slide-in-from-bottom-4 fade-in duration-200'
          }`}
        >
          {/* Header do Pop-up (Arrastável para mover na tela; duplo clique restaura posição padrão) */}
          <div
            onPointerDown={handleHeaderPointerDown}
            onPointerMove={handleHeaderPointerMove}
            onPointerUp={handleHeaderPointerEnd}
            onPointerCancel={handleHeaderPointerEnd}
            onDoubleClick={e => {
              if ((e.target as HTMLElement).closest('button')) return;
              handleResetDialogPosition();
            }}
            title="Arraste para movimentar esta janela pela tela (duplo clique para restaurar a posição padrão)"
            className={`sgep-ajuda-ia-header px-3.5 py-3 text-white flex items-center justify-between gap-2 shrink-0 select-none touch-none ${
              isDraggingDialog ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripVertical className="w-4 h-4 text-white/60 shrink-0" aria-hidden="true" />
              <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs sm:text-sm font-bold truncate">Suporte IA • Docs PMRC</h4>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Online" />
                </div>
                <p className="text-[10px] text-white/80 truncate">
                  {telaAtual} • {activeSecretaria === 'TODAS' ? 'Auditoria Geral' : activeSecretaria}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {(dialogPos || fabPos) && (
                <button
                  type="button"
                  onClick={handleResetDialogPosition}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
                  title="Restaurar posição padrão do botão e da janela"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
              {historico.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHistorico([]);
                    setErro(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
                  title="Limpar conversa"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer"
                title="Minimizar suporte IA"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Barra de Visão Contextual da Tela (LGPD) */}
          <div className="px-3 py-2 bg-sky-50/80 dark:bg-sky-950/35 border-b border-sky-200/80 dark:border-sky-900/60 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-sky-950 dark:text-sky-200">
                {lerContextoTela ? (
                  <Eye className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className="font-semibold truncate" title={resumoVisaoTela}>
                  {resumoVisaoTela}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setLerContextoTela(prev => !prev)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                    lerContextoTela
                      ? 'bg-sky-600 text-white border-sky-700'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                  title="Modo econômico: a leitura da tela fica pausada por padrão e só envia dados quando você ativar ou clicar em Diagnosticar"
                >
                  {lerContextoTela ? 'Lendo tela' : 'Sob demanda'}
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleDiagnosticarTela}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[10px] font-bold cursor-pointer transition-colors"
                  title="Ler a tela pontualmente neste clique e sugerir o próximo passo"
                >
                  <ScanSearch className="w-3 h-3" />
                  <span>Diagnosticar</span>
                </button>
              </div>
            </div>

            {/* Controle LGPD opcional para leitura do texto em edição no Redator */}
            {lerContextoTela && contextoTela.redator && escudoRedator && escudoRedator.textoCaracteres > 0 && (
              <div className="pt-1 border-t border-sky-200/70 dark:border-sky-900/50 flex items-center justify-between gap-2 text-[10px]">
                {escudoRedator.altoSigilo ? (
                  <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-semibold">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      Texto protegido (sigilo detectado: {escudoRedator.alertasSigilo[0] || 'LGPD'})
                    </span>
                  </span>
                ) : (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={incluirTextoRedatorAnonimizado}
                      onChange={e => setIncluirTextoRedatorAnonimizado(e.target.checked)}
                      className="w-3.5 h-3.5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span>
                      Ler trecho do rascunho (anonimizado LGPD
                      {escudoRedator.escudoTexto.itensMascarados.length > 0
                        ? ` • ${escudoRedator.escudoTexto.itensMascarados.length} dado(s) mascarado(s)`
                        : ''}
                      )
                    </span>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Atalhos Executáveis Contextuais */}
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto text-[11px] shrink-0 scrollbar-none">
            {contextoTela.redator && onToggleModoSeiRedator && !contextoTela.redator.modoSeiAtivo && (
              <button
                type="button"
                onClick={() => onToggleModoSeiRedator(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 font-semibold whitespace-nowrap cursor-pointer"
              >
                <Globe className="w-3 h-3" />
                <span>Ativar Modo SEI-RJ</span>
              </button>
            )}
            {contextoTela.redator && onCopiarParaSeiRedator && contextoTela.redator.modoSeiAtivo && (
              <button
                type="button"
                onClick={onCopiarParaSeiRedator}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-semibold whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copiar p/ SEI-RJ</span>
              </button>
            )}
            {onAbrirTriagemAutos && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onAbrirTriagemAutos();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/70 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-semibold whitespace-nowrap cursor-pointer"
                title="Abrir Triagem Inteligente de Autos & RH (PDF/OCR local + LGPD)"
              >
                <ScanEye className="w-3 h-3" />
                <span>Triagem Autos</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onAbrirLerResponder();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Ler &amp; Responder</span>
            </button>
            {!contextoTela.redator && onAbrirBuscaGlobal && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onAbrirBuscaGlobal();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold whitespace-nowrap cursor-pointer"
              >
                <Search className="w-3 h-3" />
                <span>Ctrl+K</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onAbrirGuiaCompleto();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold whitespace-nowrap cursor-pointer ml-auto"
            >
              <BookOpen className="w-3 h-3" />
              <span>Guia A4</span>
            </button>
          </div>

          {/* Área de Conversa em Tempo Real */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/40 dark:bg-slate-950/40">
            {/* Boas-vindas iniciais + Sugestões Contextuais */}
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs space-y-2">
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Olá, <b>{(userName || 'Servidor').split(/\s+/)[0]}</b>! Posso te guiar <b>passo a passo com balões na tela</b> sobre qualquer módulo (Triagem de Autos PDF/OCR, Editor Visual LGPD, Sindicância/PAD, Redator, Chefia ou Ollama/IA). O modo econômico fica pausado em segundo plano — clique em <b>Diagnosticar</b> ou escolha um roteiro abaixo:
                </p>
              </div>
              <div className="space-y-1.5 pt-1">
                {sugestoesContextuais.map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={isLoading}
                    onClick={() => enviarMensagem(sug)}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-200 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-700 text-[11px] text-slate-700 dark:text-slate-300 hover:text-sky-900 dark:hover:text-sky-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            {historico.map(turn => (
              <div key={turn.id} className="space-y-2">
                {/* Mensagem do servidor */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] px-3 py-2 rounded-2xl rounded-br-sm bg-sky-600 text-white text-xs leading-relaxed shadow-2xs">
                    {turn.pergunta}
                  </div>
                </div>
                {/* Resposta da IA */}
                <div className="flex justify-start">
                  <div className="max-w-[92%] p-3 rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs space-y-2">
                    {renderMessageBody(turn.resposta)}
                    {turn.passosGuiados && turn.passosGuiados.length > 0 && (
                      <div className="pt-2 border-t border-amber-200/70 dark:border-amber-900/50 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-amber-700 dark:text-amber-300 uppercase tracking-wide">
                            <Navigation className="w-3 h-3" />
                            <span>Guia Visual ({turn.passosGuiados.length} {turn.passosGuiados.length === 1 ? 'passo' : 'passos'})</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => startAiGuidedTour(turn.passosGuiados!, 0)}
                            className="px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer transition-colors"
                            title="Reexibir balões piscando passo a passo na tela"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Mostrar na tela</span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {turn.passosGuiados.map((step, sIdx) => (
                            <button
                              key={`${turn.id}-step-${sIdx}`}
                              type="button"
                              onClick={() => startAiGuidedTour(turn.passosGuiados!, sIdx)}
                              className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-sky-200 dark:border-sky-800 hover:border-amber-400 text-[10px] font-semibold text-sky-900 dark:text-sky-200 cursor-pointer transition-colors"
                              title={`Apontar balão piscando para o passo ${sIdx + 1}: ${step.titulo}`}
                            >
                              {sIdx + 1}. {step.titulo}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <span>{turn.timestamp}</span>
                        {turn.usouVisaoTela && (
                          <span className="text-sky-600 dark:text-sky-400 font-semibold">• Visão da tela</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(turn)}
                        className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {copiedId === turn.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="px-3 py-2 rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-600" />
                  <span>Analisando sua tela e consultando IA...</span>
                </div>
              </div>
            )}

            {erro && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-200 flex items-start gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{erro}</span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Barra de Envio */}
          <form
            onSubmit={e => {
              e.preventDefault();
              enviarMensagem();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5 shrink-0"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={pergunta}
                onChange={e => setPergunta(e.target.value)}
                disabled={isLoading}
                placeholder="Pergunte sobre o que está na sua tela..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={isLoading || !pergunta.trim()}
                className="p-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white cursor-pointer transition-colors shrink-0"
                title="Enviar pergunta"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 px-0.5">
              <span>DRH/SMA • Ramal 407</span>
              {poweredLabel && (
                <span>
                  Powered by <strong className="text-slate-500 dark:text-slate-300">{poweredLabel}</strong>
                </span>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Botão Flutuante Livremente Arrastável (Mouse e Toque • compatível com navegadores/SOs antigos) */}
      <div
        style={
          fabPos
            ? {
                left: `${fabPos.x}px`,
                top: `${fabPos.y}px`,
              }
            : undefined
        }
        className={`fixed z-[75] print:hidden ${
          fabPos ? '' : 'bottom-20 md:bottom-5 right-3 sm:right-5'
        }`}
      >
        <button
          ref={fabRef}
          type="button"
          onPointerDown={handleFabPointerDown}
          onPointerMove={handleFabPointerMove}
          onPointerUp={handleFabPointerEnd}
          onPointerCancel={handleFabPointerEnd}
          onClick={handleFabClick}
          className={`sgep-ajuda-ia-fab inline-flex items-center gap-2 pl-2.5 pr-4 py-2.5 rounded-full font-bold select-none touch-none ${
            isDraggingFab
              ? 'cursor-grabbing scale-[1.03] ring-2 ring-sky-300/80 transition-none'
              : 'cursor-grab active:scale-95 transition-transform'
          } ${isOpen ? 'sgep-ajuda-ia-fab-open' : ''}`}
          title={
            isOpen
              ? 'Clique para fechar ou arraste para mover o botão pela tela'
              : 'Clique para abrir o Suporte IA ou arraste para posicionar livremente na tela'
          }
          aria-expanded={isOpen}
        >
          <GripVertical className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
          {isOpen ? (
            <>
              <X className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold hidden sm:inline">Fechar Ajuda</span>
            </>
          ) : (
            <>
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span className="text-xs font-extrabold tracking-wide">Ajuda IA</span>
              <span className="sgep-ajuda-ia-fab-dot w-2.5 h-2.5 rounded-full shrink-0" />
            </>
          )}
        </button>
      </div>
    </>
  );
};
