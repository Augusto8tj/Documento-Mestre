/**
 * Módulo de Versões Provisórias (60s), Assinatura de Conteúdo e Integridade Multi-Usuário
 * Docs PMRC — Prefeitura Municipal de Rio Claro – RJ
 *
 * Responsabilidades:
 * 1. Persistir cópias provisórias a cada 60s em localStorage isoladas por matrícula e documento,
 *    protegendo contra quedas de energia, fechamento acidental ou travamento do navegador.
 * 2. Purgar automaticamente todas as cópias provisórias assim que o documento for salvo/finalizado.
 * 3. Fornecer chaves canônicas estritas e validação de compatibilidade de snapshots para impedir
 *    que documentos ou números de servidores/secretarias diferentes se misturem.
 */

import type { RegistroNumeracao } from '../mockData';
import type { RedatorSnapshotItem } from '../components/RedatorStudioHelpers';

export interface ProvisionalVersionItem extends RedatorSnapshotItem {
  isProvisional: true;
  docScopeKey: string;
  ownerMatricula: string;
  tipoDocumento: string;
  destinatariosExtras?: string[];
  referenciaDoc?: string;
  processoSei?: string;
  savedAtIso: string;
  contentHash: string;
  wordCount: number;
}

const PROVISIONAL_PREFIX = 'bm_provisional_versions_v1_';
const MAX_PROVISIONAL_PER_SCOPE = 60; // 1 hora de cópias minuto-a-minuto por documento
const MAX_PROVISIONAL_TOTAL_USER = 100;

export function getProvisionalStorageKey(matricula?: string | null): string {
  const clean = String(matricula || 'anon')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return `${PROVISIONAL_PREFIX}${clean || 'anon'}`;
}

/**
 * Gera uma chave de escopo estável para o documento atualmente aberto no Redator:
 * - Documento novo ainda sem número -> "NOVO"
 * - Minuta em revisão -> "MINUTA|<minutaId>"
 * - Edição de documento já numerado -> "DOC|<tipo>|<numero>|<sigla>"
 */
export function buildProvisionalDocScopeKey(params: {
  editingDoc?: Pick<RegistroNumeracao, 'tipoDocumento' | 'numero' | 'secretaria' | 'minutaId'> | null;
  redatorNumero?: string;
  tipoDocumento?: string;
  siglaSecretaria?: string;
}): string {
  const ed = params.editingDoc;
  if (ed?.minutaId) {
    return `MINUTA|${String(ed.minutaId).trim().toUpperCase()}`;
  }
  const num = String(ed?.numero || params.redatorNumero || '').trim().toUpperCase();
  if (num && !/^(RASCUNHO|AGUARDANDO|MINUTA)/i.test(num)) {
    const tipo = String(ed?.tipoDocumento || params.tipoDocumento || 'MEMORANDO').trim().toUpperCase();
    const sigla = String(params.siglaSecretaria || '').trim().toUpperCase();
    return `DOC|${tipo}|${num}|${sigla}`;
  }
  return 'NOVO';
}

/**
 * Hash leve determinístico (FNV-1a 32-bit) para detectar alterações reais
 * e verificar integridade de conteúdo salvo na nuvem.
 */
export function computeFastTextHash(input: string): string {
  let hash = 0x811c9dc5;
  const str = String(input || '');
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function countTextWords(text: string): number {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function generateClientRequestId(matricula?: string | null): string {
  const mat = String(matricula || 'srv')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 12)
    .toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `REQ-${mat}-${ts}-${rnd}`;
}

export function loadProvisionalVersions(
  matricula?: string | null,
  docScopeKey?: string
): ProvisionalVersionItem[] {
  try {
    const raw = localStorage.getItem(getProvisionalStorageKey(matricula));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item: any): item is ProvisionalVersionItem =>
        Boolean(item && typeof item === 'object' && item.id && typeof item.texto === 'string')
    );
    if (!docScopeKey) return valid;
    return valid.filter(v => v.docScopeKey === docScopeKey);
  } catch {
    return [];
  }
}

export function saveProvisionalVersion(
  matricula: string | null | undefined,
  entry: Omit<ProvisionalVersionItem, 'id' | 'isProvisional' | 'savedAt' | 'savedAtIso' | 'contentHash' | 'wordCount' | 'charCount' | 'label'> & {
    customLabel?: string;
    forceEvenIfUnchanged?: boolean;
  }
): { saved: boolean; item?: ProvisionalVersionItem; allForScope: ProvisionalVersionItem[] } {
  const key = getProvisionalStorageKey(matricula);
  const all = loadProvisionalVersions(matricula);
  const scopeItems = all.filter(v => v.docScopeKey === entry.docScopeKey);

  const fingerprintSource = [
    entry.tipoDocumento,
    entry.assunto,
    entry.destinatario,
    (entry.destinatariosExtras || []).join('|'),
    entry.referenciaDoc || '',
    entry.processoSei || '',
    entry.vocativo,
    entry.fecho,
    entry.texto,
  ].join('\u001f');
  const contentHash = computeFastTextHash(fingerprintSource);

  // Evita duplicar cópia provisória se nada mudou desde a última gravação
  if (!entry.forceEvenIfUnchanged && scopeItems.length > 0 && scopeItems[0].contentHash === contentHash) {
    return { saved: false, item: scopeItems[0], allForScope: scopeItems };
  }

  const now = new Date();
  const hhmmss = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const hhmm = hhmmss.slice(0, 5);

  const newItem: ProvisionalVersionItem = {
    id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    isProvisional: true,
    docScopeKey: entry.docScopeKey,
    ownerMatricula: String(matricula || 'anon').trim(),
    tipoDocumento: entry.tipoDocumento,
    label: entry.customLabel || `Cópia provisória (${hhmmss})`,
    savedAt: hhmm,
    savedAtIso: now.toISOString(),
    assunto: entry.assunto,
    destinatario: entry.destinatario,
    destinatariosExtras: entry.destinatariosExtras,
    referenciaDoc: entry.referenciaDoc,
    processoSei: entry.processoSei,
    texto: entry.texto,
    vocativo: entry.vocativo,
    fecho: entry.fecho,
    charCount: entry.texto.length,
    wordCount: countTextWords(entry.texto),
    contentHash,
  };

  const nextScope = [newItem, ...scopeItems].slice(0, MAX_PROVISIONAL_PER_SCOPE);
  const otherScopes = all.filter(v => v.docScopeKey !== entry.docScopeKey);
  let combined = [...nextScope, ...otherScopes].slice(0, MAX_PROVISIONAL_TOTAL_USER);

  // Tenta salvar respeitando a cota do navegador (reduz gradualmente se quota estourar)
  while (combined.length > 0) {
    try {
      localStorage.setItem(key, JSON.stringify(combined));
      return { saved: true, item: newItem, allForScope: nextScope };
    } catch {
      if (combined.length <= 1) break;
      combined = combined.slice(0, Math.max(1, Math.floor(combined.length * 0.7)));
    }
  }

  return { saved: false, allForScope: scopeItems };
}

/**
 * Apaga todas as cópias provisórias do escopo informado (chamado ao salvar/emitir/finalizar o documento).
 */
export function purgeProvisionalVersions(
  matricula: string | null | undefined,
  docScopeKey?: string
): number {
  const key = getProvisionalStorageKey(matricula);
  try {
    const all = loadProvisionalVersions(matricula);
    if (!docScopeKey) {
      localStorage.removeItem(key);
      return all.length;
    }
    const remaining = all.filter(v => v.docScopeKey !== docScopeKey);
    const removedCount = all.length - remaining.length;
    if (remaining.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(remaining));
    }
    return removedCount;
  } catch {
    return 0;
  }
}

export function deleteSingleProvisionalVersion(
  matricula: string | null | undefined,
  provisionalId: string
): ProvisionalVersionItem[] {
  const key = getProvisionalStorageKey(matricula);
  try {
    const all = loadProvisionalVersions(matricula);
    const remaining = all.filter(v => v.id !== provisionalId);
    if (remaining.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(remaining));
    }
    return remaining;
  } catch {
    return [];
  }
}

// =========================================================================
// AUDITORIA E PROTEÇÃO ANTI-MISTURA DE SNAPSHOTS E DOCUMENTOS NA NUVEM
// =========================================================================

export function extractMatriculaDigits(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const paren = s.match(/\((?:Mat\.?\s*)?(\d{2,12})\)/i);
  if (paren) return paren[1];
  const digitsOnly = s.replace(/\D+/g, '');
  if (digitsOnly.length >= 2 && digitsOnly.length <= 12 && /^\d+$/.test(s.replace(/[\s.-]/g, ''))) {
    return digitsOnly;
  }
  return '';
}

function normalizeTextTokens(raw?: string): Set<string> {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  return new Set(cleaned.split(/\s+/).filter(t => t.length >= 3));
}

/**
 * Valida se um snapshot local de cache pertence REALMENTE ao documento da nuvem,
 * impedindo que o conteúdo de um servidor ou de outro número vaze para o documento errado.
 */
export function isSnapshotCompatibleWithDoc(
  cloudDoc: Partial<
    Pick<
      RegistroNumeracao,
      'tipoDocumento' | 'numero' | 'secretaria' | 'assunto' | 'servidor' | 'usuario' | 'elaboradoPorMatricula' | 'assinadoPorMatricula' | 'totalEdicoes' | 'dataHora'
    >
  >,
  snap: Partial<RegistroNumeracao> & { _ownerMatricula?: string }
): boolean {
  if (!snap) return false;

  // 1. Comparação estrita do número (incluindo sufixo de secretaria):
  // Nunca cruza "001/2026 - SMA" com "001/2026 - SMS" nem um número com sufixo contra outro sem sufixo.
  const cNum = String(cloudDoc.numero || '').trim().toUpperCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
  const sNum = String(snap.numero || '').trim().toUpperCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
  if (cNum && sNum) {
    const cSuffix = cNum.includes('-') ? cNum.split('-').slice(1).join('-').trim() : '';
    const sSuffix = sNum.includes('-') ? sNum.split('-').slice(1).join('-').trim() : '';
    if (cSuffix !== sSuffix) {
      return false;
    }
  }

  // 2. Validação temporal: se ambos possuem dataHora válida com diferença superior a 24 horas,
  // trata-se de documentos distintos (ex.: numeração reiniciada / colisão em planilha antiga).
  if (cloudDoc.dataHora && snap.dataHora) {
    const cTime = Date.parse(String(cloudDoc.dataHora));
    const sTime = Date.parse(String(snap.dataHora));
    if (Number.isFinite(cTime) && Number.isFinite(sTime)) {
      const diffHours = Math.abs(cTime - sTime) / (1000 * 60 * 60);
      if (diffHours > 24) {
        return false;
      }
    }
  }

  // 3. Validação estrita de autor/matrícula:
  // Impede categoricamente que o cache local de um servidor contamine documento criado por outro servidor.
  const cloudMat =
    extractMatriculaDigits(cloudDoc.elaboradoPorMatricula) ||
    extractMatriculaDigits(cloudDoc.servidor) ||
    extractMatriculaDigits(cloudDoc.usuario);
  const snapMat =
    extractMatriculaDigits(snap.elaboradoPorMatricula) ||
    extractMatriculaDigits(snap.servidor) ||
    extractMatriculaDigits(snap.usuario) ||
    extractMatriculaDigits(snap._ownerMatricula);
  const cloudSigMat = extractMatriculaDigits(cloudDoc.assinadoPorMatricula);

  if (cloudMat && snapMat && cloudMat !== snapMat && snapMat !== cloudSigMat) {
    return false;
  }

  // 4. Validação de assunto (SEMPRE ativa, independentemente de totalEdicoes):
  // Se ambos têm assuntos reais distintos e baixa sobreposição vocabular, rejeita imediatamente.
  const cAss = String(cloudDoc.assunto || '').trim().toLowerCase();
  const sAss = String(snap.assunto || '').trim().toLowerCase();
  const genericAssunto = (a: string) =>
    !a || a.startsWith('sem assunto') || a.startsWith('documento salvo') || a.startsWith('documento catalogado');
  if (!genericAssunto(cAss) && !genericAssunto(sAss) && cAss !== sAss) {
    const cTokens = normalizeTextTokens(cAss);
    const sTokens = normalizeTextTokens(sAss);
    let overlap = 0;
    cTokens.forEach(t => {
      if (sTokens.has(t)) overlap++;
    });
    const minTokens = Math.min(cTokens.size, sTokens.size);
    if (minTokens >= 2 && overlap / minTokens < 0.4) {
      return false;
    }
    if (minTokens === 1 && overlap === 0) {
      return false;
    }
  }

  // Se um lado não possui matrícula identificável e o assunto é genérico, não arrisca mesclar cache cego
  if ((!cloudMat || !snapMat) && (genericAssunto(cAss) || genericAssunto(sAss))) {
    return false;
  }

  return true;
}

export interface CloudIntegrityDiagnostic {
  duplicateNumbers: Array<{
    tipoDocumento: string;
    numero: string;
    secretaria: string;
    count: number;
    autores: string[];
  }>;
  cloudMissingContentCount: number;
  foreignLocalSnapshotsCount: number;
  isGasOutdatedForIdempotency: boolean;
}

/**
 * Executa auditoria estrutural dos dados retornados da planilha Google + cache local
 * para detectar números duplicados, registros sem conteúdo salvo e risco de mistura entre servidores.
 */
export function runCloudIntegrityAudit(params: {
  cloudDocs: RegistroNumeracao[];
  localSnaps: Record<string, Partial<RegistroNumeracao> & { _ownerMatricula?: string }>;
  currentUserMatricula?: string;
  isAdmin: boolean;
  gasVersion: string | null;
  normalizeTipo: (raw?: string) => string;
  getSigla: (sec?: string) => string;
}): CloudIntegrityDiagnostic {
  const { cloudDocs, localSnaps, currentUserMatricula, isAdmin, gasVersion, normalizeTipo, getSigla } = params;

  const byKey = new Map<string, { tipoDocumento: string; numero: string; secretaria: string; autores: Set<string>; count: number }>();
  let cloudMissingContentCount = 0;

  cloudDocs.forEach(doc => {
    const ass = String(doc.assunto || '').trim();
    if (/^\[ANULADO/i.test(ass) || /^\[MARCO ZERO/i.test(ass)) return;

    const numClean = String(doc.numero || '').trim().toUpperCase();
    if (!numClean) return;
    const tipoNorm = normalizeTipo(doc.tipoDocumento || 'MEMORANDO');
    const sigla = getSigla(doc.secretaria || '').toUpperCase();
    const k = `${tipoNorm}|${numClean}|${sigla}`;

    const entry = byKey.get(k);
    const autor = String(doc.servidor || doc.usuario || 'Não identificado').trim();
    if (!entry) {
      byKey.set(k, {
        tipoDocumento: tipoNorm,
        numero: doc.numero,
        secretaria: doc.secretaria || sigla,
        autores: new Set([autor]),
        count: 1,
      });
    } else {
      entry.count += 1;
      entry.autores.add(autor);
    }

    if (!String(doc.conteudo || '').trim()) {
      cloudMissingContentCount += 1;
    }
  });

  const duplicateNumbers = Array.from(byKey.values())
    .filter(e => e.count > 1)
    .map(e => ({
      tipoDocumento: e.tipoDocumento,
      numero: e.numero,
      secretaria: e.secretaria,
      count: e.count,
      autores: Array.from(e.autores),
    }));

  const myMat = extractMatriculaDigits(currentUserMatricula);
  let foreignLocalSnapshotsCount = 0;
  if (!isAdmin && myMat) {
    Object.values(localSnaps).forEach(snap => {
      if (!snap) return;
      const ownerMat =
        extractMatriculaDigits(snap._ownerMatricula) ||
        extractMatriculaDigits(snap.elaboradoPorMatricula) ||
        extractMatriculaDigits(snap.servidor) ||
        extractMatriculaDigits(snap.usuario);
      if (ownerMat && ownerMat !== myMat) {
        foreignLocalSnapshotsCount += 1;
      }
    });
  }

  const gasVerNum = gasVersion ? parseFloat(String(gasVersion).replace(/[^0-9.]/g, '')) : 0;
  const isGasOutdatedForIdempotency = Boolean(gasVersion && Number.isFinite(gasVerNum) && gasVerNum < 5.0);

  return {
    duplicateNumbers,
    cloudMissingContentCount,
    foreignLocalSnapshotsCount,
    isGasOutdatedForIdempotency,
  };
}
