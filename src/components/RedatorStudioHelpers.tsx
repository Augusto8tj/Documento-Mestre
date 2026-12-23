import React, { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  History,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ProvisionalVersionItem } from '../utils/provisionalVersions';

export type RedatorBlockId = 'identificacao' | 'redacao' | 'assinatura' | 'estilo' | 'conferencia';

export interface RedatorSnapshotItem {
  id: string;
  label: string;
  savedAt: string;
  assunto: string;
  destinatario: string;
  texto: string;
  vocativo: string;
  fecho: string;
  charCount: number;
}

export interface RedatorReadinessItem {
  id: string;
  label: string;
  ok: boolean;
  warning?: boolean;
  detail?: string;
  targetBlock: RedatorBlockId;
  onClick?: () => void;
}

interface RedatorSectionBlockProps {
  id: string;
  stepNumber: string;
  title: string;
  summary?: string;
  isOpen: boolean;
  onToggle: () => void;
  status?: 'complete' | 'attention' | 'neutral';
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const RedatorSectionBlock: React.FC<RedatorSectionBlockProps> = ({
  id,
  stepNumber,
  title,
  summary,
  isOpen,
  onToggle,
  status = 'neutral',
  headerRight,
  children,
}) => {
  return (
    <section
      id={id}
      className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl transition-colors"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 select-none">
        <button
          type="button"
          onClick={onToggle}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
          aria-expanded={isOpen}
        >
          <span
            className={`w-6 h-6 rounded-md text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 transition-colors ${
              isOpen
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 group-hover:bg-slate-200 dark:group-hover:bg-slate-700'
            }`}
          >
            {stepNumber}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h4 className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h4>
              {status === 'complete' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              {status === 'attention' && (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
            </div>
            {!isOpen && summary && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {summary}
              </p>
            )}
          </div>
          <span className="text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0 ml-1">
            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        </button>
        {headerRight && (
          <div className="flex items-center gap-1.5 shrink-0">{headerRight}</div>
        )}
      </div>

      {isOpen && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800/90 space-y-4">
          {children}
        </div>
      )}
    </section>
  );
};

interface RedatorReadinessStripProps {
  items: RedatorReadinessItem[];
  onJumpToBlock: (block: RedatorBlockId) => void;
}

export const RedatorReadinessStrip: React.FC<RedatorReadinessStripProps> = ({
  items,
  onJumpToBlock,
}) => {
  const pendingCount = items.filter(i => !i.ok).length;

  return (
    <div className="px-3 py-2 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px]">
      <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 shrink-0">
        {pendingCount === 0 ? (
          <>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Conferência pré-emissão OK</span>
          </>
        ) : (
          <>
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="tabular-nums">
              {pendingCount} {pendingCount === 1 ? 'ponto para revisar' : 'pontos para revisar'}
            </span>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {items.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (item.onClick) {
                item.onClick();
              } else {
                onJumpToBlock(item.targetBlock);
              }
            }}
            title={item.detail || `Ir para ${item.label}`}
            className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              item.ok
                ? 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                : item.warning
                  ? 'text-amber-700 dark:text-amber-300 font-semibold hover:underline'
                  : 'text-rose-700 dark:text-rose-300 font-semibold hover:underline'
            }`}
          >
            {item.ok ? (
              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle
                className={`w-3 h-3 shrink-0 ${
                  item.warning ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              />
            )}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export interface OfficialSnippet {
  id: string;
  categoria: 'Abertura' | 'Instrução e Prazo' | 'Fundamentação' | 'Encerramento';
  titulo: string;
  texto: string;
}

export const OFFICIAL_MUNICIPAL_SNIPPETS: OfficialSnippet[] = [
  {
    id: 'abertura-formal',
    categoria: 'Abertura',
    titulo: 'Abertura formal padrão',
    texto:
      'Cumprimentando-o(a) cordialmente, sirvo-me do presente para encaminhar a Vossa Senhoria as informações e documentações pertinentes, para conhecimento e adoção das providências administrativas cabíveis.',
  },
  {
    id: 'abertura-resposta',
    categoria: 'Abertura',
    titulo: 'Em resposta a expediente anterior',
    texto:
      'Em atendimento ao expediente referenciado em epígrafe, informamos que esta unidade administrativa procedeu à análise técnica solicitada, apresentando a seguir os esclarecimentos pertinentes:',
  },
  {
    id: 'encaminhamento-autos',
    categoria: 'Instrução e Prazo',
    titulo: 'Encaminhamento para parecer / ciência',
    texto:
      'Diante do exposto, encaminhamos os autos do presente processo administrativo para ciência, análise técnica e posterior manifestação no âmbito das competências desse órgão.',
  },
  {
    id: 'prazo-urgencia',
    categoria: 'Instrução e Prazo',
    titulo: 'Solicitação com prazo determinado',
    texto:
      'Considerando os prazos legais e administrativos vigentes, solicitamos, por gentileza, o retorno das informações no prazo de [COMPLETAR: número de dias] dias úteis a contar do recebimento deste expediente.',
  },
  {
    id: 'fund-lei-14133',
    categoria: 'Fundamentação',
    titulo: 'Fundamentação — Lei nº 14.133/2021',
    texto:
      'O presente procedimento observa estritamente os princípios da legalidade, impessoalidade, moralidade, publicidade e eficiência, bem como as disposições da Lei Federal nº 14.133/2021 (Nova Lei de Licitações e Contratos Administrativos).',
  },
  {
    id: 'fund-lgpd',
    categoria: 'Fundamentação',
    titulo: 'Sigilo e proteção de dados (LGPD)',
    texto:
      'Ressalta-se que os dados pessoais eventualmente constantes nos anexos deverão ser tratados com estrita observância à Lei Federal nº 13.709/2018 (Lei Geral de Proteção de Dados — LGPD), restringindo-se o acesso aos agentes públicos legalmente autorizados.',
  },
  {
    id: 'fund-estatuto',
    categoria: 'Fundamentação',
    titulo: 'Instrução funcional / RH',
    texto:
      'A presente medida encontra respaldo nas normas estatutárias municipais e nos registros funcionais sob guarda desta Administração, assegurados a regularidade cadastral e o controle interno.',
  },
  {
    id: 'encerramento-disposicao',
    categoria: 'Encerramento',
    titulo: 'Colocar-se à disposição',
    texto:
      'Sem mais para o momento, renovamos protestos de elevada estima e consideração, permanecendo à inteira disposição para quaisquer esclarecimentos adicionais que se façam necessários.',
  },
  {
    id: 'encerramento-arquivamento',
    categoria: 'Encerramento',
    titulo: 'Ciência e arquivamento',
    texto:
      'Adotadas as providências acima descritas e inexistindo pendências administrativas vinculadas ao presente expediente, sugere-se a ciência dos interessados e o consequente arquivamento dos autos.',
  },
];

interface RedatorSnippetsDrawerProps {
  onInsert: (texto: string) => void;
  onClose: () => void;
}

export const RedatorSnippetsDrawer: React.FC<RedatorSnippetsDrawerProps> = ({
  onInsert,
  onClose,
}) => {
  const [catAtiva, setCatAtiva] = useState<'Todas' | OfficialSnippet['categoria']>('Todas');
  const categorias: Array<'Todas' | OfficialSnippet['categoria']> = [
    'Todas',
    'Abertura',
    'Instrução e Prazo',
    'Fundamentação',
    'Encerramento',
  ];

  const filtrados =
    catAtiva === 'Todas'
      ? OFFICIAL_MUNICIPAL_SNIPPETS
      : OFFICIAL_MUNICIPAL_SNIPPETS.filter(s => s.categoria === catAtiva);

  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2.5 animate-in fade-in duration-150">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <BookMarked className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
          <span>Cláusulas e Frases Oficiais (Inserção em 1 Clique)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
        >
          Fechar
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {categorias.map(cat => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatAtiva(cat)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              catAtiva === cat
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
        {filtrados.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => onInsert(item.texto)}
            className="text-left p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 hover:border-blue-400 dark:hover:border-blue-500 transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-300">
                {item.titulo}
              </span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                <Plus className="w-3 h-3" />
                Inserir
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
              {item.texto}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
};

interface RedatorSnapshotsDrawerProps {
  snapshots: RedatorSnapshotItem[];
  onSaveSnapshot: () => void;
  onRestoreSnapshot: (snap: RedatorSnapshotItem) => void;
  onDeleteSnapshot: (id: string) => void;
  onClose: () => void;
  provisionalVersions?: ProvisionalVersionItem[];
  onRestoreProvisional?: (v: ProvisionalVersionItem) => void;
  onDeleteProvisional?: (id: string) => void;
  onSaveProvisionalNow?: () => void;
  nextProvisionalInSec?: number;
}

export const RedatorSnapshotsDrawer: React.FC<RedatorSnapshotsDrawerProps> = ({
  snapshots,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onClose,
  provisionalVersions = [],
  onRestoreProvisional,
  onDeleteProvisional,
  onSaveProvisionalNow,
  nextProvisionalInSec,
}) => {
  return (
    <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl space-y-3 animate-in fade-in duration-150">
      {/* Bloco 1: Cópias Provisórias Automáticas (a cada 60s, persistidas contra queda de energia) */}
      <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-900/60 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Cópias Provisórias Automáticas (a cada 60s)</span>
            <span className="text-[11px] font-normal text-emerald-700 dark:text-emerald-300 tabular-nums">
              ({provisionalVersions.length})
            </span>
            {typeof nextProvisionalInSec === 'number' && (
              <span className="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80 tabular-nums">
                • próxima em {nextProvisionalInSec}s
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onSaveProvisionalNow && (
              <button
                type="button"
                onClick={onSaveProvisionalNow}
                className="px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Clock className="w-3 h-3" />
                <span>Salvar provisória agora</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
        <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-snug">
          Proteção contra quedas de energia e fechamento acidental. Assim que o documento for salvo/finalizado, estas cópias provisórias são apagadas automaticamente.
        </p>

        {provisionalVersions.length === 0 ? (
          <p className="text-[11px] text-emerald-800/75 dark:text-emerald-300/75 py-1">
            A primeira cópia provisória será gravada automaticamente após 60 segundos de edição com conteúdo (ou clique em <strong>Salvar provisória agora</strong>).
          </p>
        ) : (
          <div className="divide-y divide-emerald-200/70 dark:divide-emerald-900/60 max-h-44 overflow-y-auto rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-900">
            {provisionalVersions.map(v => (
              <div
                key={v.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    <Clock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{v.label}</span>
                    <span className="text-[10px] font-normal text-slate-400 tabular-nums shrink-0">
                      {v.wordCount} pal. · {v.charCount} car.
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {v.assunto || 'Sem assunto'}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onRestoreProvisional && (
                    <button
                      type="button"
                      onClick={() => onRestoreProvisional(v)}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 inline-flex items-center gap-1 cursor-pointer"
                      title="Restaurar esta cópia provisória no editor"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restaurar</span>
                    </button>
                  )}
                  {onDeleteProvisional && (
                    <button
                      type="button"
                      onClick={() => onDeleteProvisional(v.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                      title="Excluir esta cópia provisória"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bloco 2: Pontos de Restauração Manuais desta Sessão */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <History className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
            <span>Pontos de Restauração Manuais</span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
              ({snapshots.length})
            </span>
          </div>
          <button
            type="button"
            onClick={onSaveSnapshot}
            className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3 h-3" />
            <span>Salvar ponto manual</span>
          </button>
        </div>

        {snapshots.length === 0 ? (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 py-1">
            Nenhum ponto manual salvo nesta sessão. Clique em <strong>Salvar ponto manual</strong> antes de testar alterações maiores no texto.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-700/80 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            {snapshots.map(snap => (
              <div
                key={snap.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{snap.label}</span>
                    <span className="text-[10px] font-normal text-slate-400 tabular-nums shrink-0">
                      {snap.savedAt} · {snap.charCount} car.
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {snap.assunto || 'Sem assunto'}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onRestoreSnapshot(snap)}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 inline-flex items-center gap-1 cursor-pointer"
                    title="Restaurar esta versão no editor"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSnapshot(snap.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                    title="Remover ponto salvo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
