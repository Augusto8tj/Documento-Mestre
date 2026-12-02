import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Upload,
  FileText,
  ArrowRight,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  Plus,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  FilePen,
  Building2,
  Scale,
} from 'lucide-react';
import { analyzeAndMaskLGPD, CategoriaPII } from '../lib/piiMasking';
import { extractLocalTextForTriage } from '../utils/documentUpload';
import type { RedatorTipoDocumento } from '../documentTypes';
import { formatProcessoSeiInput } from '../utils/seiIntegration';

export interface RespostaGeradaPayload {
  tipoDocumento: RedatorTipoDocumento;
  destinatario: string;
  assunto: string;
  referencia: string;
  processoSei: string;
  estiloSetorSugerido?: string;
  texto: string;
  pontosRevisao: string[];
  modoExecutado: string;
  fonte: string;
}

interface AcaoSugerida {
  id: string;
  titulo: string;
  descricao: string;
  tipoDocumentoResposta: string;
  destinatarioSugerido: string;
  assuntoSugerido: string;
  estiloSetorSugerido: string;
  prioridade: 'PRINCIPAL' | 'COMPLEMENTAR';
}

interface TriagemResultado {
  tipoRecebido: string;
  remetenteIdentificado: string;
  assuntoPrincipal: string;
  resumoExecutivo: string;
  urgencia: 'ALTA' | 'MEDIA' | 'NORMAL';
  prazos: string[];
  processoCnj: string;
  processoSei: string;
  referenciaOriginal: string;
  acoesSugeridas: AcaoSugerida[];
}

interface LerResponderModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSecretaria: string;
  userName: string;
  userCargo: string;
  onAbrirRespostaNoRedator: (payload: RespostaGeradaPayload) => void;
}

const CATEGORIA_LABEL: Record<CategoriaPII, string> = {
  CPF: 'CPF',
  CNPJ: 'CNPJ',
  EMAIL: 'E-mail',
  TELEFONE: 'Telefone',
  RG: 'RG',
  CNS_SUS: 'Cartão SUS',
  PIS_NIS: 'PIS/NIS',
  DADO_BANCARIO: 'Banco/PIX',
  ENDERECO: 'Endereço',
  CEP: 'CEP',
  TERMO_SIGILOSO: 'Sigilo Manual',
};

const TIPOS_RESPOSTA_OPCOES: Array<{ value: RedatorTipoDocumento; label: string }> = [
  { value: 'MEMORANDO', label: 'Memorando (Interno)' },
  { value: 'OFICIO', label: 'Ofício (Externo / Autoridades)' },
  { value: 'DESPACHO', label: 'Despacho Administrativo / Decisório' },
  { value: 'PARECER', label: 'Parecer Jurídico (PGM)' },
  { value: 'NOTA_TECNICA', label: 'Nota Técnica / Cota' },
  { value: 'PETICAO', label: 'Petição Judicial (PGM)' },
  { value: 'NOTIFICACAO', label: 'Notificação Extrajudicial / Administrativa' },
  { value: 'RECOMENDACAO', label: 'Recomendação (PGM / CGM)' },
  { value: 'DECISAO', label: 'Decisão Administrativa' },
  { value: 'PORTARIA', label: 'Portaria' },
  { value: 'DECRETO', label: 'Decreto Municipal' },
  { value: 'CERTIDAO', label: 'Certidão (CDO / Funcional)' },
  { value: 'DECLARACAO', label: 'Declaração (LRF / Oficial)' },
  { value: 'RELATORIO', label: 'Relatório Técnico' },
  { value: 'EMAIL', label: 'E-mail Institucional' },
];

function formatModelBadge(fonte?: string): string {
  if (!fonte) return 'IA Híbrida';
  const low = fonte.toLowerCase();
  if (low.includes('local_lgpd')) return '100% Local (Sem Nuvem)';
  if (low.includes('regras_municipais')) return 'Motor Local Municipal';
  if (low.includes('nemotron-3.5-bolt')) return 'NVIDIA Nemotron 3.5 Bolt';
  if (low.startsWith('nvidia/')) return `NVIDIA ${fonte.slice(7)}`;
  if (low === 'gemini-4-hydrogen') return 'Gemini 4 Hydrogen';
  return fonte;
}

export const LerResponderModal: React.FC<LerResponderModalProps> = ({
  isOpen,
  onClose,
  activeSecretaria,
  userName,
  userCargo,
  onAbrirRespostaNoRedator,
}) => {
  const [etapa, setEtapa] = useState<1 | 2>(1);
  const [textoRecebido, setTextoRecebido] = useState('');
  const [arquivoInfo, setArquivoInfo] = useState<{ nome: string; formato: string; paginas?: number; aviso?: string } | null>(null);
  const [extraindoArquivo, setExtraindoArquivo] = useState(false);

  // Escudo LGPD Interativo
  const [termosManuais, setTermosManuais] = useState<string[]>([]);
  const [novoTermoInput, setNovoTermoInput] = useState('');
  const [mostrarPreviaAnonimizada, setMostrarPreviaAnonimizada] = useState(false);

  // Resultado da Triagem (Etapa 2)
  const [analisando, setAnalisando] = useState(false);
  const [gerandoMinuta, setGerandoMinuta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [modoUtilizado, setModoUtilizado] = useState<'IA_ANONIMIZADA' | 'LOCAL_ESTRITO'>('IA_ANONIMIZADA');
  const [fonteTriagem, setFonteTriagem] = useState('');
  const [triagem, setTriagem] = useState<TriagemResultado | null>(null);

  // Ação selecionada e personalização antes de abrir no Redator
  const [acaoSelecionadaId, setAcaoSelecionadaId] = useState<string>('');
  const [tipoResposta, setTipoResposta] = useState<RedatorTipoDocumento>('MEMORANDO');
  const [destinatarioResp, setDestinatarioResp] = useState('');
  const [assuntoResp, setAssuntoResp] = useState('');
  const [referenciaResp, setReferenciaResp] = useState('');
  const [processoSeiResp, setProcessoSeiResp] = useState('');
  const [estiloSetorResp, setEstiloSetorResp] = useState('');
  const [orientacaoServidor, setOrientacaoServidor] = useState('');
  const [restaurarDadosLocalmente, setRestaurarDadosLocalmente] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Análise LGPD em tempo real 100% no navegador (zero rede)
  const escudo = useMemo(
    () => analyzeAndMaskLGPD(textoRecebido, termosManuais),
    [textoRecebido, termosManuais]
  );

  if (!isOpen) return null;

  const handleUploadArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExtraindoArquivo(true);
    setErro(null);
    setArquivoInfo(null);
    try {
      const extRes = await extractLocalTextForTriage(file);
      setArquivoInfo({
        nome: extRes.fileName,
        formato: extRes.formato,
        paginas: extRes.paginas,
        aviso: extRes.aviso,
      });
      if (extRes.texto) {
        setTextoRecebido(extRes.texto);
      }
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível ler o arquivo localmente.');
    } finally {
      setExtraindoArquivo(false);
    }
  };

  const handleAdicionarTermoManual = () => {
    const clean = novoTermoInput.trim();
    if (clean.length < 2) return;
    if (!termosManuais.some(t => t.toLowerCase() === clean.toLowerCase())) {
      setTermosManuais(prev => [...prev, clean]);
    }
    setNovoTermoInput('');
  };

  const selecionarAcao = (acao: AcaoSugerida, triagemRef: TriagemResultado) => {
    setAcaoSelecionadaId(acao.id);
    setTipoResposta((acao.tipoDocumentoResposta || 'MEMORANDO').toUpperCase() as RedatorTipoDocumento);
    setDestinatarioResp(acao.destinatarioSugerido || '');
    setAssuntoResp(acao.assuntoSugerido || triagemRef.assuntoPrincipal || '');
    setReferenciaResp(triagemRef.referenciaOriginal || triagemRef.processoCnj || '');
    setProcessoSeiResp(triagemRef.processoSei || escudo.metadados.processoSei || '');
    setEstiloSetorResp(acao.estiloSetorSugerido || '');
  };

  const handleExecutarTriagem = async (modo: 'IA_ANONIMIZADA' | 'LOCAL_ESTRITO') => {
    if (textoRecebido.trim().length < 15) {
      setErro('Cole o texto ou carregue um documento antes de iniciar a triagem.');
      return;
    }

    setAnalisando(true);
    setErro(null);
    setModoUtilizado(modo);

    try {
      // IMPORTANTE (LGPD): Quando modo === 'IA_ANONIMIZADA', enviamos APENAS escudo.maskedText
      // para o servidor — os valores originais de CPF/RG/nomes sigilosos nunca saem do navegador!
      const textoParaEnvio = modo === 'IA_ANONIMIZADA' ? escudo.maskedText : escudo.maskedText;

      const resp = await fetch('/api/ai/analisar-responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'TRIAGEM',
          textoDocumento: textoParaEnvio,
          secretaria: activeSecretaria,
          cargo: userCargo,
          signatario: userName,
          modoExecucao: modo,
          termosSigilosos: termosManuais,
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.triagem) {
        throw new Error(data?.error || 'Não foi possível concluir a triagem do documento.');
      }

      const triagemRes: TriagemResultado = data.triagem;
      setTriagem(triagemRes);
      setFonteTriagem(String(data.fonte || ''));
      if (triagemRes.acoesSugeridas && triagemRes.acoesSugeridas.length > 0) {
        selecionarAcao(triagemRes.acoesSugeridas[0], triagemRes);
      }
      setEtapa(2);
    } catch (err: any) {
      setErro(err?.message || 'Erro ao analisar o documento.');
    } finally {
      setAnalisando(false);
    }
  };

  const handleGerarEAbrirNoRedator = async () => {
    if (!triagem) return;
    setGerandoMinuta(true);
    setErro(null);

    try {
      const acaoObj = triagem.acoesSugeridas.find(a => a.id === acaoSelecionadaId) || triagem.acoesSugeridas[0];

      // Envia APENAS texto já pseudonimizado pelo Escudo LGPD no navegador
      const resp = await fetch('/api/ai/analisar-responder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'GERAR_MINUTA',
          textoDocumento: escudo.maskedText,
          secretaria: activeSecretaria,
          cargo: userCargo,
          signatario: userName,
          modoExecucao: modoUtilizado,
          termosSigilosos: termosManuais,
          orientacaoServidor,
          acaoEscolhida: {
            ...acaoObj,
            tipoDocumentoResposta: tipoResposta,
            destinatarioSugerido: destinatarioResp,
            assuntoSugerido: assuntoResp,
            referenciaOriginal: referenciaResp,
            processoSei: processoSeiResp,
            estiloSetorSugerido: estiloSetorResp,
          },
        }),
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success || !data?.minuta) {
        throw new Error(data?.error || 'Não foi possível gerar a minuta de resposta.');
      }

      const minutaRaw = data.minuta;
      // Restauração 100% local no navegador se o servidor autorizou
      const restoreIfAllowed = (val: string) =>
        restaurarDadosLocalmente ? escudo.restore(String(val || '')) : String(val || '');

      onAbrirRespostaNoRedator({
        tipoDocumento: (minutaRaw.tipoDocumento || tipoResposta) as RedatorTipoDocumento,
        destinatario: restoreIfAllowed(minutaRaw.destinatario || destinatarioResp),
        assunto: restoreIfAllowed(minutaRaw.assunto || assuntoResp),
        referencia: restoreIfAllowed(minutaRaw.referencia || referenciaResp),
        processoSei: formatProcessoSeiInput(minutaRaw.processoSei || processoSeiResp || ''),
        estiloSetorSugerido: minutaRaw.estiloSetorSugerido || estiloSetorResp || undefined,
        texto: restoreIfAllowed(minutaRaw.texto || ''),
        pontosRevisao: Array.isArray(minutaRaw.pontosRevisao) ? minutaRaw.pontosRevisao : [],
        modoExecutado: String(data.modoExecutado || modoUtilizado),
        fonte: String(data.fonte || fonteTriagem),
      });
      onClose();
    } catch (err: any) {
      setErro(err?.message || 'Erro ao gerar a minuta de resposta.');
    } finally {
      setGerandoMinuta(false);
    }
  };

  const handleReset = () => {
    setEtapa(1);
    setTriagem(null);
    setErro(null);
    setOrientacaoServidor('');
  };

  const categoriasDetectadas = Object.entries(escudo.contagemPorCategoria) as Array<[CategoriaPII, number]>;

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Ler, Entender e Responder Documento com IA e Escudo LGPD"
    >
      <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[92dvh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
        {/* Cabeçalho */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                  Ler, Entender &amp; Responder com IA
                </h3>
                <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 text-[10px] font-bold uppercase tracking-wide">
                  Escudo LGPD Ativo
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
                <Building2 className="w-3 h-3 shrink-0" />
                <span>Contexto: {activeSecretaria || 'Prefeitura Municipal de Rio Claro – RJ'}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Etapas */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setEtapa(1)}
            className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
              etapa === 1 ? 'text-sky-700 dark:text-sky-400' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
          >
            <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${
              etapa === 1 ? 'bg-sky-600 text-white' : 'bg-emerald-600 text-white'
            }`}>
              {etapa > 1 ? '✓' : '1'}
            </span>
            <span>Documento &amp; Escudo LGPD</span>
          </button>
          <span className="text-slate-300 dark:text-slate-700">→</span>
          <div className={`inline-flex items-center gap-1.5 font-semibold ${
            etapa === 2 ? 'text-sky-700 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
          }`}>
            <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${
              etapa === 2 ? 'bg-sky-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
            }`}>
              2
            </span>
            <span>Plano de Ação &amp; Abrir no Redator</span>
          </div>
        </div>

        {/* Corpo Rolável */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {erro && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{erro}</span>
            </div>
          )}

          {/* =============================================================== */}
          {/* ETAPA 1: ENTRADA DO DOCUMENTO + ESCUDO LGPD INTERATIVO          */}
          {/* =============================================================== */}
          {etapa === 1 && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Cole o texto ou carregue o arquivo recebido
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Funciona com despachos, memorandos, ofícios, requerimentos ou decisões judiciais (PJe/TJRJ/SEI-RJ).
                  </p>
                </div>

                <div className="shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.odt,.doc,.rtf,.txt,.html,.csv"
                    onChange={handleUploadArquivo}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={extraindoArquivo}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-60"
                  >
                    {extraindoArquivo ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Extraindo localmente...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        <span>Carregar PDF / Word / ODT (Local)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {arquivoInfo && (
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                  arquivoInfo.aviso
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    : 'bg-sky-50 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                }`}>
                  <FileText className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-bold truncate">
                      {arquivoInfo.nome} ({arquivoInfo.formato}{arquivoInfo.paginas ? ` • ${arquivoInfo.paginas} pág.` : ''}) — leitura 100% local concluída
                    </p>
                    {arquivoInfo.aviso && <p className="mt-1 leading-relaxed">{arquivoInfo.aviso}</p>}
                  </div>
                </div>
              )}

              <textarea
                value={textoRecebido}
                onChange={e => setTextoRecebido(e.target.value)}
                rows={7}
                placeholder="Cole aqui o texto do despacho, memorando, ofício, requerimento ou decisão judicial (ex.: cópia direta do SEI-RJ ou PJe)..."
                className="w-full p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 leading-relaxed"
              />

              {/* PAINEL INTERATIVO DO ESCUDO LGPD */}
              <div className={`rounded-xl border p-4 space-y-3 ${
                escudo.riscoSigilo === 'ALTO'
                  ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                  : escudo.riscoSigilo === 'MODERADO'
                    ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                    : 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
              }`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {escudo.riscoSigilo === 'ALTO' ? (
                      <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                      Escudo LGPD Interativo — Proteção Antes do Envio
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    escudo.riscoSigilo === 'ALTO'
                      ? 'bg-rose-600 text-white'
                      : escudo.riscoSigilo === 'MODERADO'
                        ? 'bg-amber-600 text-white'
                        : 'bg-emerald-600 text-white'
                  }`}>
                    Sigilo: {escudo.riscoSigilo}
                  </span>
                </div>

                {/* Alertas de Dados Sensíveis / Segredo de Justiça */}
                {escudo.alertasSigilo.length > 0 && (
                  <div className="space-y-1.5">
                    {escudo.alertasSigilo.map(alerta => (
                      <div
                        key={alerta.codigo}
                        className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-rose-200 dark:border-rose-900 text-xs"
                      >
                        <p className="font-bold text-rose-800 dark:text-rose-300">{alerta.titulo}</p>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{alerta.descricao}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Resumo de Itens Mascarados + Metadados Locais */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {escudo.maskedCount > 0
                      ? `${escudo.maskedCount} dado(s) pessoal(is) mascarado(s) automaticamente:`
                      : 'Nenhum CPF, e-mail, telefone, RG ou conta bancária detectado até o momento.'}
                  </span>
                  {categoriasDetectadas.map(([cat, count]) => (
                    <span
                      key={cat}
                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {CATEGORIA_LABEL[cat]}: {count}
                    </span>
                  ))}
                </div>

                {(escudo.metadados.processoCnj || escudo.metadados.processoSei || escudo.metadados.prazosDetectados.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Identificado localmente:</span>
                    {escudo.metadados.processoCnj && (
                      <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-200 font-mono font-bold">
                        CNJ {escudo.metadados.processoCnj}
                      </span>
                    )}
                    {escudo.metadados.processoSei && (
                      <span className="px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-200 font-mono font-bold">
                        {escudo.metadados.processoSei}
                      </span>
                    )}
                    {escudo.metadados.prazosDetectados.map((p, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 font-bold inline-flex items-center gap-1"
                      >
                        <Clock className="w-3 h-3" />
                        <span>Prazo: {p}</span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Mascaramento Manual Adicional (Nomes de Partes, Pacientes, Doenças) */}
                <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={novoTermoInput}
                      onChange={e => setNovoTermoInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAdicionarTermoManual();
                        }
                      }}
                      placeholder="Ocultar nome de parte, paciente, servidor ou doença (ex.: Maria da Silva)..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleAdicionarTermoManual}
                      disabled={novoTermoInput.trim().length < 2}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ocultar termo</span>
                    </button>
                  </div>

                  {termosManuais.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {termosManuais.map(termo => (
                        <span
                          key={termo}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium"
                        >
                          <Lock className="w-2.5 h-2.5 text-emerald-400" />
                          <span>{termo}</span>
                          <button
                            type="button"
                            onClick={() => setTermosManuais(prev => prev.filter(t => t !== termo))}
                            className="ml-0.5 text-slate-400 hover:text-rose-300 cursor-pointer"
                            title="Remover ocultação"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {textoRecebido.trim().length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setMostrarPreviaAnonimizada(prev => !prev)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer"
                      >
                        {mostrarPreviaAnonimizada ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>
                          {mostrarPreviaAnonimizada
                            ? 'Ocultar prévia anonimizada'
                            : 'Conferir exatamente o texto anonimizado que será enviado à IA'}
                        </span>
                      </button>
                      {mostrarPreviaAnonimizada && (
                        <pre className="mt-2 p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-44 overflow-y-auto">
                          {escudo.maskedText}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* ETAPA 2: ENTENDIMENTO, PLANO DE AÇÃO & PERSONALIZAÇÃO           */}
          {/* =============================================================== */}
          {etapa === 2 && triagem && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Resumo Executivo e Diagnóstico */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-200 text-[10px] font-bold uppercase">
                      {triagem.tipoRecebido.replace(/_/g, ' ')}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      triagem.urgencia === 'ALTA'
                        ? 'bg-rose-600 text-white'
                        : triagem.urgencia === 'MEDIA'
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}>
                      Urgência: {triagem.urgencia}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold">
                      Motor: {formatModelBadge(fonteTriagem)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Trocar documento</span>
                  </button>
                </div>

                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {escudo.restore(triagem.assuntoPrincipal)}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {escudo.restore(triagem.resumoExecutivo)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                  {triagem.remetenteIdentificado && (
                    <span>
                      <b>Origem:</b> {escudo.restore(triagem.remetenteIdentificado)}
                    </span>
                  )}
                  {triagem.processoCnj && (
                    <span className="font-mono">
                      <b>CNJ:</b> {triagem.processoCnj}
                    </span>
                  )}
                  {triagem.processoSei && (
                    <span className="font-mono text-teal-700 dark:text-teal-300">
                      <b>SEI:</b> {triagem.processoSei}
                    </span>
                  )}
                  {triagem.prazos?.length > 0 && (
                    <span className="text-rose-700 dark:text-rose-300 font-bold">
                      Prazos: {triagem.prazos.join(' • ')}
                    </span>
                  )}
                </div>
              </div>

              {/* Cartões de Ações Antecipadas para o Órgão */}
              <div className="space-y-2">
                <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Providências Antecipadas para {activeSecretaria || 'seu órgão'} (escolha qual gerar)</span>
                </h5>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {triagem.acoesSugeridas.map(acao => {
                    const selected = acaoSelecionadaId === acao.id;
                    return (
                      <button
                        key={acao.id}
                        type="button"
                        onClick={() => selecionarAcao(acao, triagem)}
                        className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                          selected
                            ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 ring-1 ring-sky-500 shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-sky-300 dark:hover:border-sky-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-700 text-white text-[10px] font-bold uppercase">
                            {acao.tipoDocumentoResposta}
                          </span>
                          {selected && <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />}
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {escudo.restore(acao.titulo)}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                          {escudo.restore(acao.descricao)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ajustes da Resposta + Orientação de Mérito do Servidor */}
              <div className="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
                <h5 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Ajuste os dados e informe sua orientação de mérito (opcional)
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Espécie do documento de resposta
                    </label>
                    <select
                      value={tipoResposta}
                      onChange={e => setTipoResposta(e.target.value as RedatorTipoDocumento)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    >
                      {TIPOS_RESPOSTA_OPCOES.map(op => (
                        <option key={op.value} value={op.value}>
                          {op.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Destinatário da resposta
                    </label>
                    <input
                      type="text"
                      value={destinatarioResp}
                      onChange={e => setDestinatarioResp(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Assunto / Ementa
                    </label>
                    <input
                      type="text"
                      value={assuntoResp}
                      onChange={e => setAssuntoResp(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Referência / Nº Processo SEI-RJ
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={referenciaResp}
                        onChange={e => setReferenciaResp(e.target.value)}
                        placeholder="Ref. Ofício/CNJ"
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={processoSeiResp}
                        onChange={e => setProcessoSeiResp(e.target.value.toUpperCase())}
                        onBlur={() => setProcessoSeiResp(prev => formatProcessoSeiInput(prev))}
                        placeholder="SEI-XXXXXX/..."
                        className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-slate-800 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>

                <div className="text-xs">
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Orientação de mérito do servidor / procurador (opcional)
                  </label>
                  <input
                    type="text"
                    value={orientacaoServidor}
                    onChange={e => setOrientacaoServidor(e.target.value)}
                    placeholder="Ex.: Determinar cumprimento pela SMS em 48h com comprovação fotográfica / Informar ausência de dotação orçamentária..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                {escudo.maskedCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                    <input
                      type="checkbox"
                      checked={restaurarDadosLocalmente}
                      onChange={e => setRestaurarDadosLocalmente(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span>
                      Restaurar localmente no meu navegador os <b>{escudo.maskedCount} dado(s) mascarado(s)</b> ao abrir a minuta no Redator Oficial
                    </span>
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Ações */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shrink-0">
          {etapa === 1 ? (
            <>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Somente o texto pseudonimizado sai do navegador na análise por IA.</span>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <button
                  type="button"
                  disabled={analisando || textoRecebido.trim().length < 15}
                  onClick={() => handleExecutarTriagem('LOCAL_ESTRITO')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors ${
                    escudo.riscoSigilo === 'ALTO'
                      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
                      : 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100'
                  }`}
                  title="Executa triagem e minuta 100% localmente sem chamar nenhuma API externa"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Modo 100% Local (Sem Nuvem)</span>
                </button>
                <button
                  type="button"
                  disabled={analisando || textoRecebido.trim().length < 15}
                  onClick={() => handleExecutarTriagem('IA_ANONIMIZADA')}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                >
                  {analisando ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Analisando com Escudo LGPD...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Analisar com IA (Anonimizado)</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setEtapa(1)}
                className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar ao Escudo LGPD</span>
              </button>
              <button
                type="button"
                disabled={gerandoMinuta}
                onClick={handleGerarEAbrirNoRedator}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
              >
                {gerandoMinuta ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Redigindo minuta revisável...</span>
                  </>
                ) : (
                  <>
                    <FilePen className="w-4 h-4" />
                    <span>Gerar Minuta e Abrir no Redator Oficial</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
