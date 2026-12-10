import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type SistemaIntegradoOrigem = 'SGEP' | 'SGRH';
export type StatusRecepcaoIntegracao = 'RECEBIDO' | 'CATALOGADO' | 'RECRIADO' | 'ARQUIVADO';

export interface DocumentoIntegracaoRecebido {
  id: string;
  protocolo: string;
  sistemaOrigem: SistemaIntegradoOrigem;
  categoriaOrigem: string;
  tipoDocumentoSugerido: string;
  titulo: string;
  assunto: string;
  numeroExterno?: string;
  idExterno?: string;
  processoSei?: string;
  secretaria: string;
  departamento?: string;
  servidorAlvoNome?: string;
  servidorAlvoMatricula?: string;
  servidorAlvoCargo?: string;
  emissorOrigem?: string;
  dataDocumento?: string;
  conteudoTexto: string;
  dadosEstruturados: Record<string, string>;
  temPdfOriginal: boolean;
  pdfNomeArquivo?: string;
  pdfTamanhoBytes?: number;
  pdfCompactadoBytes?: number;
  pdfEconomiaPct?: number;
  driveFileId?: string;
  driveFileUrl?: string;
  driveFolderId?: string;
  driveFolderUrl?: string;
  driveArquivoNome?: string;
  driveArquivadoEm?: string;
  hashSha256: string;
  recebidoEm: string;
  status: StatusRecepcaoIntegracao;
  numeroDocsPmrc?: string;
  dossieId?: string;
  atualizadoEm?: string;
  origemEnvio: 'API_EXTERNA' | 'UPLOAD_LOCAL' | 'PACOTE_JSON' | 'GAS_NUVEM';
}

const DATA_DIR = path.resolve(__dirname, '..', '..', 'data');
const INBOX_FILE = path.resolve(DATA_DIR, 'integracao-inbox.json');
const PDF_DIR = path.resolve(DATA_DIR, 'integracao-pdfs');
const MAX_PDF_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_INBOX_ITEMS = 300;
const ALLOWED_SYSTEMS = new Set<SistemaIntegradoOrigem>(['SGEP', 'SGRH']);
const ALLOWED_STATUSES = new Set<StatusRecepcaoIntegracao>(['RECEBIDO', 'CATALOGADO', 'RECRIADO', 'ARQUIVADO']);

function ensureStorageDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(PDF_DIR)) {
    fs.mkdirSync(PDF_DIR, { recursive: true });
  }
}

function resolveSafePdfPath(id: string, compressed = false): string | null {
  const cleanId = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(cleanId)) return null;
  const ext = compressed ? '.pdf.gz' : '.pdf';
  const resolved = path.resolve(PDF_DIR, `${cleanId}${ext}`);
  if (!resolved.startsWith(PDF_DIR + path.sep)) return null;
  return resolved;
}

function readStoredPdfBuffer(id: string): Buffer | null {
  const gzPath = resolveSafePdfPath(id, true);
  if (gzPath && fs.existsSync(gzPath)) {
    const compressed = fs.readFileSync(gzPath);
    return zlib.gunzipSync(compressed);
  }
  const rawPath = resolveSafePdfPath(id, false);
  if (rawPath && fs.existsSync(rawPath)) {
    return fs.readFileSync(rawPath);
  }
  return null;
}

function loadInbox(): DocumentoIntegracaoRecebido[] {
  try {
    ensureStorageDirs();
    if (!fs.existsSync(INBOX_FILE)) return [];
    const raw = fs.readFileSync(INBOX_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveInbox(items: DocumentoIntegracaoRecebido[]): void {
  ensureStorageDirs();
  const trimmed = items.slice(0, MAX_INBOX_ITEMS);
  const tmpFile = `${INBOX_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(trimmed, null, 2), 'utf8');
  fs.renameSync(tmpFile, INBOX_FILE);
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyIntegrationKey(req: express.Request): { configured: boolean; valid: boolean } {
  const expected = (process.env.INTEGRACAO_API_KEY || '').trim();
  if (!expected) {
    return { configured: false, valid: false };
  }
  const headerKey = String(req.header('x-pmrc-integration-key') || '').trim();
  const authHeader = String(req.header('authorization') || '').trim();
  const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const provided = headerKey || bearerKey;
  if (!provided) {
    return { configured: true, valid: false };
  }
  return { configured: true, valid: timingSafeMatch(provided, expected) };
}

function verifySameOriginAppRequest(req: express.Request): boolean {
  const marker = String(req.header('x-requested-with') || '').trim();
  const matricula = String(req.header('x-pmrc-user-matricula') || '').trim();
  if (marker !== 'DocsPMRC' || !matricula || matricula.length > 40 || !/^[A-Za-z0-9._-]+$/.test(matricula)) {
    return false;
  }

  const secFetchSite = String(req.header('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return false;
  }

  const forwardedHost = String(req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const origin = String(req.header('origin') || '').trim();
  const referer = String(req.header('referer') || '').trim();
  const sourceUrl = origin || referer;

  // Exige Origin ou Referer válido pertencente exatamente ao mesmo host do servidor
  if (!sourceUrl || !forwardedHost) {
    return false;
  }
  try {
    const sourceHost = new URL(sourceUrl).host.toLowerCase();
    if (sourceHost !== forwardedHost) {
      return false;
    }
  } catch {
    return false;
  }

  // Em requisições com chave de integração configurada, exige também token de sessão ou fetch same-origin do navegador
  const sessionToken = String(req.header('x-pmrc-session-token') || '').trim();
  if (!sessionToken && secFetchSite !== 'same-origin') {
    return false;
  }

  return true;
}

function getAllowedCorsOrigins(): Set<string> {
  const raw = (process.env.INTEGRACAO_ALLOWED_ORIGINS || '').trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map(s => s.trim())
      .filter(s => /^https?:\/\/[^*\s]+$/i.test(s))
  );
}

function sanitizeText(val: unknown, maxLen: number): string {
  return String(val ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeStructuredFields(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 40);
  for (const [k, v] of entries) {
    const cleanKey = sanitizeText(k, 60);
    if (!cleanKey || cleanKey === '__proto__' || cleanKey === 'constructor' || cleanKey === 'prototype') continue;
    const cleanVal = sanitizeText(v, 500);
    if (cleanVal) out[cleanKey] = cleanVal;
  }
  return out;
}

function sanitizeFilenameAscii(name: string): string {
  return (name || 'documento.pdf')
    .normalize('NFD')
    .replace(/[\u0000-\u001f\u007f-\uffff]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80) || 'documento.pdf';
}

export const integracaoRouter = express.Router();

// CORS estrito baseado exclusivamente na allowlist INTEGRACAO_ALLOWED_ORIGINS (nunca wildcard '*')
integracaoRouter.use((req, res, next) => {
  const origin = String(req.header('origin') || '').trim();
  if (origin) {
    const allowlist = getAllowedCorsOrigins();
    if (allowlist.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-PMRC-Integration-Key, X-Requested-With, X-PMRC-User-Matricula, X-PMRC-Session-Token'
      );
    }
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

/**
 * GET /api/integracao/status
 * Handshake e diagnóstico não-sensível para os sistemas SGEP e SGRH validarem conectividade.
 */
integracaoRouter.get('/status', (_req, res) => {
  const items = loadInbox();
  const pendentes = items.filter(i => i.status === 'RECEBIDO').length;
  return res.json({
    success: true,
    protocolo: 'PMRC-BRIDGE v1',
    sistemaReceptor: 'Docs PMRC — Gerador de Documentos (Prefeitura Municipal de Rio Claro – RJ)',
    sistemasSuportados: ['SGEP', 'SGRH'],
    chaveConfigurada: Boolean((process.env.INTEGRACAO_API_KEY || '').trim()),
    endpointRecepcao: '/api/integracao/receber-documento',
    limitePdfMb: 8,
    totalRecebidos: items.length,
    totalPendentes: pendentes,
  });
});

/**
 * POST /api/integracao/receber-documento
 * Recepciona PDF + metadados estruturados enviados pelo SGEP ou SGRH (server-to-server com X-PMRC-Integration-Key)
 * ou cadastrados localmente a partir do próprio Docs PMRC autenticado.
 */
integracaoRouter.post('/receber-documento', (req, res) => {
  try {
    const isInternalApp = verifySameOriginAppRequest(req);
    const keyStatus = verifyIntegrationKey(req);

    if (!isInternalApp) {
      if (!keyStatus.configured) {
        return res.status(503).json({
          success: false,
          error:
            'Chave INTEGRACAO_API_KEY ainda não configurada nos Secrets do servidor Docs PMRC. Configure a mesma chave nos Secrets do Docs PMRC, SGEP e SGRH.',
        });
      }
      if (!keyStatus.valid) {
        return res.status(401).json({
          success: false,
          error: 'Acesso não autorizado: cabeçalho X-PMRC-Integration-Key ausente ou inválido.',
        });
      }
    }

    const body = req.body || {};
    const sistemaRaw = sanitizeText(body.sistemaOrigem, 20).toUpperCase() as SistemaIntegradoOrigem;
    if (!ALLOWED_SYSTEMS.has(sistemaRaw)) {
      return res.status(400).json({
        success: false,
        error: 'Campo sistemaOrigem obrigatório e deve ser "SGEP" ou "SGRH".',
      });
    }

    const titulo = sanitizeText(body.titulo || body.assunto, 220);
    const assunto = sanitizeText(body.assunto || body.titulo, 320);
    if (!titulo && !assunto) {
      return res.status(400).json({
        success: false,
        error: 'Informe ao menos o título ou assunto do documento enviado.',
      });
    }

    const categoriaOrigem = sanitizeText(body.categoriaOrigem || (sistemaRaw === 'SGEP' ? 'AVALIACAO_ESTAGIO_PROBATORIO' : 'ATO_FUNCIONAL_RH'), 80);
    const tipoDocumentoSugerido = sanitizeText(body.tipoDocumentoSugerido || body.tipoDocumento || (sistemaRaw === 'SGEP' ? 'PARECER' : 'PORTARIA'), 40).toUpperCase();
    const conteudoTexto = sanitizeText(body.conteudoTexto || body.textoExtraido || '', 45000);
    const dadosEstruturados = sanitizeStructuredFields(body.dadosEstruturados);
    const idExterno = sanitizeText(body.idExterno, 80) || undefined;
    const numeroExterno = sanitizeText(body.numeroExterno, 60) || undefined;
    const processoSei = sanitizeText(body.processoSei, 60) || undefined;
    const secretaria = sanitizeText(body.secretaria, 160) || 'Secretaria Municipal de Administração';
    const departamento = sanitizeText(body.departamento, 120) || (sistemaRaw === 'SGEP' ? 'Comissão de Estágio Probatório' : 'Departamento de Recursos Humanos (DRH)');
    const servidorAlvoNome = sanitizeText(body.servidorAlvo?.nome ?? body.servidorAlvoNome, 140) || undefined;
    const servidorAlvoMatricula = sanitizeText(body.servidorAlvo?.matricula ?? body.servidorAlvoMatricula, 40) || undefined;
    const servidorAlvoCargo = sanitizeText(body.servidorAlvo?.cargo ?? body.servidorAlvoCargo, 120) || undefined;
    const emissorOrigem = sanitizeText(body.emissorOrigem, 140) || `${sistemaRaw} (Integração Automática)`;
    const dataDocumento = sanitizeText(body.dataDocumento, 40) || new Date().toISOString().slice(0, 10);

    // Processamento seguro do PDF opcional (valida magic bytes %PDF- e limite 8 MB)
    let pdfBuffer: Buffer | null = null;
    let pdfNomeArquivo: string | undefined;
    if (body.pdfBase64 && typeof body.pdfBase64 === 'string' && body.pdfBase64.trim()) {
      const cleanB64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const approxBytes = Math.floor((cleanB64.length * 3) / 4);
      if (approxBytes > MAX_PDF_BYTES) {
        return res.status(413).json({
          success: false,
          error: 'PDF excede o limite máximo de 8 MB permitido para recepção.',
        });
      }
      const decoded = Buffer.from(cleanB64, 'base64');
      if (decoded.length === 0 || decoded.length > MAX_PDF_BYTES) {
        return res.status(400).json({
          success: false,
          error: 'Arquivo PDF inválido ou acima de 8 MB.',
        });
      }
      const headerMagic = decoded.subarray(0, 5).toString('ascii');
      if (headerMagic !== '%PDF-') {
        return res.status(400).json({
          success: false,
          error: 'Conteúdo pdfBase64 rejeitado: cabeçalho binário não corresponde a um PDF válido (%PDF-).',
        });
      }
      pdfBuffer = decoded;
      pdfNomeArquivo = sanitizeFilenameAscii(
        sanitizeText(body.pdfNomeArquivo, 100) || `${sistemaRaw}_${Date.now()}.pdf`
      );
      if (!pdfNomeArquivo.toLowerCase().endsWith('.pdf')) {
        pdfNomeArquivo += '.pdf';
      }
    }

    if (!pdfBuffer && !conteudoTexto && Object.keys(dadosEstruturados).length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Envie ao menos o pdfBase64, conteudoTexto ou dadosEstruturados do documento.',
      });
    }

    const nowIso = new Date().toISOString();
    const id = `INT_${sistemaRaw}_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const protocolo = `${sistemaRaw}-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const hashCalculado = pdfBuffer
      ? sha256Hex(pdfBuffer)
      : sha256Hex(`${sistemaRaw}|${titulo}|${assunto}|${conteudoTexto}|${JSON.stringify(dadosEstruturados)}`);

    let pdfCompactadoBytes: number | undefined;
    let pdfEconomiaPct: number | undefined;
    if (pdfBuffer) {
      ensureStorageDirs();
      const targetGzPath = resolveSafePdfPath(id, true);
      if (!targetGzPath) {
        return res.status(500).json({ success: false, error: 'Erro interno ao alocar armazenamento compactado de PDF.' });
      }
      const compressedBuf = zlib.gzipSync(pdfBuffer, { level: 9 });
      pdfCompactadoBytes = compressedBuf.length;
      pdfEconomiaPct = pdfBuffer.length > 0
        ? Math.max(0, Math.round((1 - compressedBuf.length / pdfBuffer.length) * 100))
        : 0;
      const tmpPdf = `${targetGzPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPdf, compressedBuf);
      fs.renameSync(tmpPdf, targetGzPath);
    }

    const origemEnvio: DocumentoIntegracaoRecebido['origemEnvio'] = isInternalApp
      ? (body.origemEnvio === 'PACOTE_JSON' ? 'PACOTE_JSON' : 'UPLOAD_LOCAL')
      : 'API_EXTERNA';

    const novoItem: DocumentoIntegracaoRecebido = {
      id,
      protocolo,
      sistemaOrigem: sistemaRaw,
      categoriaOrigem,
      tipoDocumentoSugerido,
      titulo: titulo || assunto,
      assunto: assunto || titulo,
      numeroExterno,
      idExterno,
      processoSei,
      secretaria,
      departamento,
      servidorAlvoNome,
      servidorAlvoMatricula,
      servidorAlvoCargo,
      emissorOrigem,
      dataDocumento,
      conteudoTexto,
      dadosEstruturados,
      temPdfOriginal: Boolean(pdfBuffer),
      pdfNomeArquivo,
      pdfTamanhoBytes: pdfBuffer ? pdfBuffer.length : undefined,
      pdfCompactadoBytes,
      pdfEconomiaPct,
      hashSha256: hashCalculado,
      recebidoEm: nowIso,
      status: 'RECEBIDO',
      origemEnvio,
    };

    const inbox = loadInbox();
    // Deduplicação idempotente se mesmo sistema reenviar mesmo idExterno
    const filtered = idExterno
      ? inbox.filter(i => !(i.sistemaOrigem === sistemaRaw && i.idExterno === idExterno))
      : inbox;
    saveInbox([novoItem, ...filtered]);

    return res.status(201).json({
      success: true,
      id: novoItem.id,
      protocolo: novoItem.protocolo,
      sistemaOrigem: novoItem.sistemaOrigem,
      hashSha256: novoItem.hashSha256,
      temPdfOriginal: novoItem.temPdfOriginal,
      recebidoEm: novoItem.recebidoEm,
      status: novoItem.status,
      mensagem: `Documento ${sistemaRaw} recepcionado com sucesso no Docs PMRC (Protocolo ${novoItem.protocolo}).`,
    });
  } catch (err: any) {
    console.error('Erro em /api/integracao/receber-documento:', err);
    return res.status(500).json({
      success: false,
      error: 'Erro interno ao recepcionar documento.',
    });
  }
});

/**
 * GET /api/integracao/caixa-entrada
 * Lista os documentos recepcionados de SGEP e SGRH para o módulo Central de Integrações do Docs PMRC.
 */
integracaoRouter.get('/caixa-entrada', (req, res) => {
  const isInternalApp = verifySameOriginAppRequest(req);
  const keyStatus = verifyIntegrationKey(req);
  if (!isInternalApp && !keyStatus.valid) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária para consultar a caixa de integração.' });
  }

  let items = loadInbox();
  const sistema = sanitizeText(req.query.sistema, 16).toUpperCase();
  const status = sanitizeText(req.query.status, 20).toUpperCase();
  if (sistema && ALLOWED_SYSTEMS.has(sistema as SistemaIntegradoOrigem)) {
    items = items.filter(i => i.sistemaOrigem === sistema);
  }
  if (status && ALLOWED_STATUSES.has(status as StatusRecepcaoIntegracao)) {
    items = items.filter(i => i.status === status);
  }
  return res.json({
    success: true,
    total: items.length,
    chaveConfigurada: Boolean((process.env.INTEGRACAO_API_KEY || '').trim()),
    documentos: items,
  });
});

/**
 * GET /api/integracao/caixa-entrada/:id/pdf
 * Entrega o PDF original armazenado de forma segura para visualização ou download.
 */
integracaoRouter.get('/caixa-entrada/:id/pdf', (req, res) => {
  const isInternalApp = verifySameOriginAppRequest(req);
  const keyStatus = verifyIntegrationKey(req);
  if (!isInternalApp && !keyStatus.valid) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
  }

  const id = sanitizeText(req.params.id, 64);
  const pdfBuf = readStoredPdfBuffer(id);
  if (!pdfBuf) {
    return res.status(404).json({ success: false, error: 'PDF original não encontrado para este protocolo.' });
  }

  const inbox = loadInbox();
  const meta = inbox.find(i => i.id === id);
  const safeFile = sanitizeFilenameAscii(meta?.pdfNomeArquivo || `${id}.pdf`);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(pdfBuf);
});

/**
 * GET /api/integracao/caixa-entrada/:id/pdf-base64
 * Retorna o PDF descompactado em Base64 (autenticado) para arquivamento ZIP no Dossiê do Servidor no Google Drive.
 */
integracaoRouter.get('/caixa-entrada/:id/pdf-base64', (req, res) => {
  const isInternalApp = verifySameOriginAppRequest(req);
  const keyStatus = verifyIntegrationKey(req);
  if (!isInternalApp && !keyStatus.valid) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
  }

  const id = sanitizeText(req.params.id, 64);
  const pdfBuf = readStoredPdfBuffer(id);
  if (!pdfBuf) {
    return res.status(404).json({ success: false, error: 'PDF original não encontrado para arquivamento no Drive.' });
  }
  const inbox = loadInbox();
  const meta = inbox.find(i => i.id === id);
  return res.json({
    success: true,
    fileName: sanitizeFilenameAscii(meta?.pdfNomeArquivo || `${id}.pdf`),
    originalBytes: pdfBuf.length,
    pdfBase64: pdfBuf.toString('base64'),
  });
});

/**
 * POST /api/integracao/caixa-entrada/:id/status
 * Atualiza status do documento recepcionado (CATALOGADO, RECRIADO, ARQUIVADO) e metadados do Dossiê no Google Drive.
 */
integracaoRouter.post('/caixa-entrada/:id/status', (req, res) => {
  const isInternalApp = verifySameOriginAppRequest(req);
  const keyStatus = verifyIntegrationKey(req);
  if (!isInternalApp && !keyStatus.valid) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
  }

  const id = sanitizeText(req.params.id, 64);
  const novoStatus = sanitizeText(req.body?.status, 24).toUpperCase() as StatusRecepcaoIntegracao;
  if (!ALLOWED_STATUSES.has(novoStatus)) {
    return res.status(400).json({ success: false, error: 'Status inválido.' });
  }

  const inbox = loadInbox();
  const idx = inbox.findIndex(i => i.id === id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Protocolo não encontrado.' });
  }

  const safeDriveUrl = (raw: unknown): string | undefined => {
    const val = sanitizeText(raw, 400);
    if (!val) return undefined;
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' && (parsed.hostname === 'drive.google.com' || parsed.hostname.endsWith('.google.com'))) {
        return parsed.toString();
      }
    } catch {}
    return undefined;
  };

  inbox[idx] = {
    ...inbox[idx],
    status: novoStatus,
    ...(req.body?.numeroDocsPmrc ? { numeroDocsPmrc: sanitizeText(req.body.numeroDocsPmrc, 60) } : {}),
    ...(req.body?.dossieId ? { dossieId: sanitizeText(req.body.dossieId, 80) } : {}),
    ...(req.body?.servidorAlvoNome ? { servidorAlvoNome: sanitizeText(req.body.servidorAlvoNome, 140) } : {}),
    ...(req.body?.servidorAlvoMatricula ? { servidorAlvoMatricula: sanitizeText(req.body.servidorAlvoMatricula, 40) } : {}),
    ...(req.body?.driveFileId ? { driveFileId: sanitizeText(req.body.driveFileId, 120) } : {}),
    ...(safeDriveUrl(req.body?.driveFileUrl) ? { driveFileUrl: safeDriveUrl(req.body?.driveFileUrl) } : {}),
    ...(req.body?.driveFolderId ? { driveFolderId: sanitizeText(req.body.driveFolderId, 120) } : {}),
    ...(safeDriveUrl(req.body?.driveFolderUrl) ? { driveFolderUrl: safeDriveUrl(req.body?.driveFolderUrl) } : {}),
    ...(req.body?.driveArquivoNome ? { driveArquivoNome: sanitizeText(req.body.driveArquivoNome, 180) } : {}),
    ...(req.body?.driveArquivadoEm ? { driveArquivadoEm: sanitizeText(req.body.driveArquivadoEm, 40) } : {}),
    atualizadoEm: new Date().toISOString(),
  };
  saveInbox(inbox);

  return res.json({ success: true, documento: inbox[idx] });
});

/**
 * DELETE /api/integracao/caixa-entrada/:id
 * Remove item da caixa de recepção e apaga o PDF (compactado ou bruto) correspondente.
 */
integracaoRouter.delete('/caixa-entrada/:id', (req, res) => {
  const isInternalApp = verifySameOriginAppRequest(req);
  const keyStatus = verifyIntegrationKey(req);
  if (!isInternalApp && !keyStatus.valid) {
    return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
  }

  const id = sanitizeText(req.params.id, 64);
  const inbox = loadInbox();
  const exists = inbox.some(i => i.id === id);
  if (!exists) {
    return res.status(404).json({ success: false, error: 'Protocolo não encontrado.' });
  }

  saveInbox(inbox.filter(i => i.id !== id));
  [resolveSafePdfPath(id, true), resolveSafePdfPath(id, false)].forEach(pdfPath => {
    if (pdfPath && fs.existsSync(pdfPath)) {
      try {
        fs.unlinkSync(pdfPath);
      } catch {}
    }
  });
  return res.json({ success: true });
});
