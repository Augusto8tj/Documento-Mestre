export const APPS_SCRIPT_CODE = `// =================================================================
//   Prefeitura Municipal de Rio Claro – RJ
//   Banco Mestre Administrativo Municipal — Backend API v5.2 (GAS)
//   Versão Produção Blindada: Particionamento Automático 49.900 chars (Documento_Partes) + Arquivamento Compactado ZIP no Dossiê do Servidor no Drive (compatível SGEP) + Histórico Visual de Versões + Trava de Edição Simultânea + Autenticação Estrita + Autoria Imutável
//
//   Resumo das Melhorias e Correções Integradas (v5.2):
//   1. Superação do Limite de 50.000 Caracteres por Célula (v5.2):
//      - Particionamento automático em blocos de 49.900 caracteres na aba 'Documento_Partes' com marcador interno [[PMRC_CHUNK_V1::...]] remontado automaticamente na leitura (Numeração, Histórico de Versões e Dossiês/Sindicâncias/PADs).
//   2. Arquivamento Compactado no Google Drive por Dossiê do Servidor (v5.2 — compatível com SGEP v1.66.1):
//      - Usa a mesma pasta raiz SERVER_DOSSIERS_FOLDER_ID e convenção 'Nome - Matrícula' do SGEP para compactar (.zip) e arquivar PDFs recebidos do SGEP/SGRH.
//   3. Histórico Visual de Versões & Aviso de Edição Simultânea (v5.2):
//      - Leitura rápida sem fila de 'Historico_Versoes' (BUSCAR_HISTORICO_VERSOES) e presença de edição em tempo real via CacheService (LOCK_EDICAO_DOCUMENTO / LIBERAR_LOCK_EDICAO).
//   4. Correção Definitiva de Sindicâncias e PADs (v5.2):
//      - Remoção do teto de 48 KB em ConfigSistema (usa particionamento automático) + mesclagem segura por ID no servidor para nunca perder ou sobrescrever processos de outros servidores.
//   5. Blindagem de Segurança, Autoria e Backup Versionado (v5.1) + Idempotência Anti-Duplicidade (v5.0).
// =================================================================

const VERSAO = '5.2';
const TZ = 'America/Sao_Paulo';
const SESSAO_SEG = 12 * 3600; // 12 horas
const MAX_FALHAS = 5;
const SALT_FIXO_PADRAO = 'RioClaro_SGEP_Doc_2026';
const PROP_TIPOS_GLOBAIS = 'SGEP_TIPOS_SEQUENCIA_GLOBAL';
const PROP_DRIVE_DOSSIES = 'SERVER_DOSSIERS_FOLDER_ID';
const DEFAULT_TIPOS_GLOBAIS = ['DECRETO', 'PORTARIA'];
const LIMITE_PARTE_CELULA = 49900;
const CHUNK_MARKER_PREFIX = '[[PMRC_CHUNK_V1::';
const EDIT_LOCK_TTL_SEG = 180; // 3 minutos (renovado a cada 45s pelo Redator aberto)

function getConfigNumeracaoGlobal() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(PROP_TIPOS_GLOBAIS);
    if (!raw) return DEFAULT_TIPOS_GLOBAIS.slice();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(function(t) { return normTipo(t); }).filter(Boolean);
    }
  } catch (e) {}
  return DEFAULT_TIPOS_GLOBAIS.slice();
}

function salvarConfigNumeracaoGlobal(tipos) {
  const clean = Array.isArray(tipos)
    ? tipos.map(function(t) { return normTipo(t); }).filter(Boolean)
    : DEFAULT_TIPOS_GLOBAIS.slice();
  PropertiesService.getScriptProperties().setProperty(PROP_TIPOS_GLOBAIS, JSON.stringify(clean));
  return clean;
}

// -------------------------------------------------------------
// Resposta pré-voo para requisições CORS
// -------------------------------------------------------------
function doOptions(e) {
  return ContentService.createTextOutput('').setMimeType(ContentService.MimeType.JSON);
}

// -------------------------------------------------------------
// Utilitários de Normalização de Texto e Datas
// -------------------------------------------------------------
function norm(str) {
  return String(str == null ? '' : str)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '');
}

function normTipo(str) {
  return norm(str).toUpperCase();
}

function pad3(num) {
  const n = parseInt(num, 10);
  if (isNaN(n)) return String(num || '');
  return n < 1000 ? ('000' + n).slice(-3) : String(n);
}

function textoNumero(v) {
  if (v instanceof Date) {
    const diaOuMes = v.getDate() === 1 ? v.getMonth() + 1 : v.getDate();
    return pad3(diaOuMes) + '/' + v.getFullYear();
  }
  return String(v == null ? '' : v).trim();
}

function textoData(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, TZ, "yyyy-MM-dd'T'HH:mm:ss");
  }
  return String(v == null ? '' : v).trim();
}

function extrairSiglaSecretaria(sec) {
  if (!sec) return 'SMA';
  const str = String(sec).trim();
  const matchParen = str.match(/\\(([^)]+)\\)/);
  if (matchParen) {
    const paren = norm(matchParen[1]).toUpperCase();
    if (paren === 'SEAD' || paren === 'DRH') return 'SMA';
    if (paren === 'SMASC' || paren === 'SMASDH') return 'SMAS';
    if (paren === 'SMPS' || paren === 'FUNPREV') return 'IPRC';
    if (paren === 'SMMAA') return 'SMMA';
    if (paren === 'SEGOV') return 'GP';
    return paren;
  }
  const n = norm(str);
  if (n === 'todas' || n === 'todas as secretarias') return 'TODAS';
  if (n.indexOf('assistencia') !== -1 || n.indexOf('social') !== -1 || n.indexOf('cidadania') !== -1 || n.indexOf('direitos humanos') !== -1 || /\\bsmas\\b|\\bsmasc\\b|\\bsmasdh\\b/.test(n)) return 'SMAS';
  if (n.indexOf('saude') !== -1 || /\\bsms\\b/.test(n)) return 'SMS';
  if (n.indexOf('educacao') !== -1 || /\\bsme\\b/.test(n)) return 'SME';
  if (n.indexOf('fazenda') !== -1 || n.indexOf('financas') !== -1 || /\\bsmf\\b/.test(n)) return 'SMF';
  if (n.indexOf('obras') !== -1 || n.indexOf('planejamento urbano') !== -1 || /\\bsmosp\\b/.test(n)) return 'SMOSP';
  if (n.indexOf('meio ambiente') !== -1 || n.indexOf('agricultura') !== -1 || /\\bsmma\\b|\\bsmmaa\\b/.test(n)) return 'SMMA';
  if (n.indexOf('desenvolvimento economico') !== -1 || n.indexOf('cultura') !== -1 || n.indexOf('turismo') !== -1 || /\\bsmdec\\b/.test(n)) return 'SMDEC';
  if (n.indexOf('ordem publica') !== -1 || n.indexOf('guarda civil') !== -1 || /\\bsmop\\b/.test(n)) return 'SMOP';
  if (n.indexOf('previdencia') !== -1 || n.indexOf('funprev') !== -1 || /\\biprc\\b|\\bsmps\\b/.test(n)) return 'IPRC';
  if (n.indexOf('procuradoria') !== -1 || /\\bpgm\\b/.test(n)) return 'PGM';
  if (n.indexOf('controladoria') !== -1 || /\\bcgm\\b/.test(n)) return 'CGM';
  if (n.indexOf('gabinete') !== -1 || n.indexOf('prefeito') !== -1 || n.indexOf('governo') !== -1 || /\\bgp\\b|\\bsegov\\b/.test(n)) return 'GP';
  if (/\\bsma\\b|\\bsead\\b/.test(n) || n.indexOf('administracao') !== -1 || n === 'departamento de recursos humanos') return 'SMA';
  return str.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'SMA';
}

function extrairSiglaSecretariaEstrita(sec) {
  if (sec == null || String(sec).trim() === '') return '';
  return extrairSiglaSecretaria(sec);
}

function normalizarNumeroComparacaoGas(raw) {
  const cleaned = String(raw == null ? '' : raw)
    .trim()
    .toUpperCase()
    .replace(/[–—]/g, '-')
    .replace(/\\s*\\/\\s*/g, '/')
    .replace(/\\s*-\\s*/g, ' - ')
    .replace(/\\s+/g, ' ');
  const m = cleaned.match(/^0*(\\d+)\\/(\\d{2,4})/);
  const seqAno = m ? (m[1] + '/' + m[2]) : cleaned;
  const full = m ? cleaned.replace(/^0+(\\d+\\/)/, '$1') : cleaned;
  const sufixo = full.indexOf(' - ') !== -1 ? full.split(' - ').slice(1).join(' - ').trim() : '';
  return { full: full, seqAno: seqAno, sufixo: sufixo };
}

function gravarCelulaTextoSeguro(sheet, row1Based, col1Based, valor) {
  const rng = sheet.getRange(row1Based, col1Based);
  rng.setNumberFormat('@');
  rng.setValue(valor == null ? '' : String(valor));
}

function canonicalSigla(sec) {
  return extrairSiglaSecretaria(sec);
}

function mesmaSecretaria(secA, secB) {
  if (!secA || !secB) return false;
  return extrairSiglaSecretariaEstrita(secA) === extrairSiglaSecretariaEstrita(secB);
}

function mesmoDepartamento(depA, depB) {
  const a = norm(depA);
  const b = norm(depB);
  if (!a || !b) return false;
  return a === b;
}

function usuarioAutorizadoParaSecretaria(sessao, secAlvo) {
  if (!sessao) return false;
  if (normTipo(sessao.nivel) === 'ADMIN') return true;
  const lista = [];
  if (sessao.secretaria) lista.push(sessao.secretaria);
  if (Array.isArray(sessao.secretarias)) {
    sessao.secretarias.forEach(function(s) { if (s) lista.push(s); });
  }
  const expandida = [];
  lista.forEach(function(item) {
    String(item).split(/[,;]/).forEach(function(p) {
      if (p && p.trim()) expandida.push(p.trim());
    });
  });
  if (expandida.length === 0) return false;
  return expandida.some(function(secUser) {
    return mesmaSecretaria(secUser, secAlvo);
  });
}

function parseFiltroAcessibilidadeGas(raw, nivel, departamento) {
  const niv = normTipo(nivel || 'PADRAO');
  if (niv === 'ADMIN') {
    return { acessarSecretaria: true, acessarDepartamento: true, acessarProprios: true };
  }
  if (raw && typeof raw === 'object') {
    return {
      acessarSecretaria: Boolean(raw.acessarSecretaria),
      acessarDepartamento: Boolean(raw.acessarDepartamento),
      acessarProprios: Boolean(raw.acessarProprios)
    };
  }
  const str = String(raw || '').trim();
  if (str) {
    try {
      const parsed = JSON.parse(str);
      if (parsed && typeof parsed === 'object') {
        return {
          acessarSecretaria: Boolean(parsed.acessarSecretaria),
          acessarDepartamento: Boolean(parsed.acessarDepartamento),
          acessarProprios: Boolean(parsed.acessarProprios)
        };
      }
    } catch (e) {}
  }
  if (niv === 'EDITOR') {
    return { acessarSecretaria: true, acessarDepartamento: true, acessarProprios: true };
  }
  const dep = norm(departamento);
  if (dep && dep !== 'todos' && dep !== 'todas' && dep !== 'geral' && dep !== 'nao informado') {
    return { acessarSecretaria: false, acessarDepartamento: true, acessarProprios: true };
  }
  return { acessarSecretaria: true, acessarDepartamento: true, acessarProprios: true };
}

function usuarioRestritoADepartamento(sessao) {
  if (!sessao) return false;
  if (normTipo(sessao.nivel || 'PADRAO') === 'ADMIN') return false;
  const dep = norm(sessao.departamento);
  if (!dep || dep === 'todos' || dep === 'todas' || dep === 'geral' || dep === 'nao informado') return false;
  const filtro = parseFiltroAcessibilidadeGas(sessao.filtroAcessibilidade, sessao.nivel, sessao.departamento);
  return !filtro.acessarSecretaria;
}

function registroDoProprioServidor(sessao, servStr) {
  if (!sessao || !servStr) return false;
  const docUser = norm(servStr);
  const mat = norm(sessao.matricula);
  const nome = norm(sessao.nome);
  if (mat && docUser.indexOf(mat) !== -1) return true;
  if (nome && nome.length >= 3 && docUser.indexOf(nome) !== -1) return true;
  return false;
}

function usuarioPodeVisualizarNumeracao(sessao, secStr, deptoStr, servStr) {
  if (!sessao) return false;
  if (normTipo(sessao.nivel) === 'ADMIN') return true;
  if (!usuarioAutorizadoParaSecretaria(sessao, secStr)) return false;

  const filtro = parseFiltroAcessibilidadeGas(sessao.filtroAcessibilidade, sessao.nivel, sessao.departamento);
  if (filtro.acessarSecretaria) return true;

  const depSessao = norm(sessao.departamento);
  const temDeptoEspecifico = Boolean(depSessao && depSessao !== 'todos' && depSessao !== 'todas' && depSessao !== 'geral' && depSessao !== 'nao informado');
  const mesmoDepto = filtro.acessarDepartamento && temDeptoEspecifico && mesmoDepartamento(deptoStr, sessao.departamento);
  const proprio = filtro.acessarProprios && registroDoProprioServidor(sessao, servStr);

  return mesmoDepto || proprio;
}

// -------------------------------------------------------------
// Localizador Resiliente de Colunas (Exato Primeiro, Parcial Depois)
// -------------------------------------------------------------
function findColumnIndex(headers, possibleNames) {
  const cleanHeaders = headers.map(norm);
  const searchTerms = possibleNames.map(norm);

  // 1ª Passagem: Correspondência exata (evita que 'id' case com 'matricula' ou vice-versa)
  for (let i = 0; i < searchTerms.length; i++) {
    const idx = cleanHeaders.indexOf(searchTerms[i]);
    if (idx !== -1) return idx;
  }

  // 2ª Passagem: Correspondência parcial
  for (let i = 0; i < searchTerms.length; i++) {
    const term = searchTerms[i];
    const idx = cleanHeaders.findIndex(function(h) { return h.indexOf(term) !== -1; });
    if (idx !== -1) return idx;
  }

  return -1;
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Garante automaticamente todas as colunas oficiais (A até M) na aba 'Numeração'
function garantirColunasNumeracao(sheetNum) {
  if (sheetNum.getLastRow() === 0) {
    sheetNum.appendRow(['DataHora', 'TipoDocumento', 'Numero', 'Assunto', 'Servidor', 'Destinatario', 'Secretaria', 'Departamento', 'ProcessoSEI', 'Conteudo', 'UltimaEdicao', 'TotalEdicoes', 'MetadadosJSON']);
    sheetNum.getRange('A1:M1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
  }
  let numCols = Math.max(sheetNum.getLastColumn(), 6);
  let headers = sheetNum.getRange(1, 1, 1, numCols).getValues()[0].map(function(h) { return String(h).trim(); });

  const defs = [
    { nome: 'Secretaria', aliases: ['secretaria', 'secretariaorigem', 'lotacao', 'orgao'] },
    { nome: 'Departamento', aliases: ['departamento', 'depto', 'divisao', 'setorinterno', 'setor'] },
    { nome: 'ProcessoSEI', aliases: ['processosei', 'processo_sei', 'sei'] },
    { nome: 'Conteudo', aliases: ['conteudo', 'texto', 'corpo'] },
    { nome: 'UltimaEdicao', aliases: ['ultimaedicao', 'ultima_edicao', 'editadoem'] },
    { nome: 'TotalEdicoes', aliases: ['totaledicoes', 'total_edicoes', 'edicoes'] },
    { nome: 'MetadadosJSON', aliases: ['metadadosjson', 'metadados', 'metadata'] }
  ];

  // Determina a última coluna que realmente possui cabeçalho preenchido
  let ultimaColCab = 0;
  for (let i = 0; i < headers.length; i++) {
    if (headers[i]) ultimaColCab = i + 1;
  }
  if (ultimaColCab < 6) ultimaColCab = 6;

  defs.forEach(function(def) {
    if (findColumnIndex(headers, def.aliases) === -1) {
      ultimaColCab += 1;
      sheetNum.getRange(1, ultimaColCab).setValue(def.nome).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      while (headers.length < ultimaColCab) headers.push('');
      headers[ultimaColCab - 1] = def.nome;
    }
  });

  headers = sheetNum.getRange(1, 1, 1, Math.max(sheetNum.getLastColumn(), ultimaColCab)).getValues()[0].map(function(h) { return String(h).trim(); });
  return {
    headers: headers,
    idxDataHora: findColumnIndex(headers, ['datahora', 'data_hora', 'data', 'hora']),
    idxTipo: findColumnIndex(headers, ['tipodocumento', 'tipo_documento', 'tipodoc', 'tipo', 'documento']),
    idxNumero: findColumnIndex(headers, ['numero', 'num', 'numeracao', 'nº']),
    idxAssunto: findColumnIndex(headers, ['assunto', 'ementa', 'titulo', 'objeto', 'descricao']),
    idxServidor: findColumnIndex(headers, ['servidor', 'usuario', 'autor', 'responsavel']),
    idxDestinatario: findColumnIndex(headers, ['destinatario', 'destino', 'orgao', 'para']),
    idxSecretaria: findColumnIndex(headers, ['secretaria', 'secretariaorigem', 'lotacao', 'orgao', 'pasta']),
    idxDepartamento: findColumnIndex(headers, ['departamento', 'depto', 'divisao', 'setorinterno', 'setor']),
    idxProcessoSei: findColumnIndex(headers, ['processosei', 'processo_sei', 'sei']),
    idxConteudo: findColumnIndex(headers, ['conteudo', 'texto', 'corpo']),
    idxUltimaEdicao: findColumnIndex(headers, ['ultimaedicao', 'ultima_edicao', 'editadoem']),
    idxTotalEdicoes: findColumnIndex(headers, ['totaledicoes', 'total_edicoes', 'edicoes']),
    idxMetadados: findColumnIndex(headers, ['metadadosjson', 'metadados', 'metadata'])
  };
}

// -------------------------------------------------------------
// Criptografia e Verificação Híbrida de Senhas (v3.6 + v3.7 + Texto)
// -------------------------------------------------------------
function hashSenha(senha, sal) {
  sal = sal || Utilities.getUuid().replace(/-/g, '');
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    sal + ':' + senha,
    Utilities.Charset.UTF_8
  );
  const hex = digest.map(function(b) {
    return ('0' + (b & 0xff).toString(16)).slice(-2);
  }).join('');
  return 'sha256$' + sal + '$' + hex;
}

function confereSenha(armazenada, informada) {
  const arm = String(armazenada == null ? '' : armazenada).trim();
  const inf = String(informada == null ? '' : informada).trim();

  // Senha já migrada com hash SHA-256
  if (arm.indexOf('sha256$') === 0) {
    const partes = arm.split('$');
    // Padrão com Salt Dinâmico (v3.6 e v3.8) -> sha256$SALT$HASH
    if (partes.length >= 3) {
      return hashSenha(inf, partes[1]) === arm;
    }
    // Padrão com Salt Fixo (v3.7) -> sha256$HASH
    if (partes.length === 2) {
      const digest = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        SALT_FIXO_PADRAO + inf,
        Utilities.Charset.UTF_8
      );
      const hex = digest.map(function(b) {
        return ('0' + (b & 0xff).toString(16)).slice(-2);
      }).join('');
      return ('sha256$' + hex) === arm;
    }
  }

  // Senha legada em texto puro (remove formatação .0 do Sheets se houver)
  let senSheet = arm.endsWith('.0') ? arm.slice(0, -2) : arm;
  let senComp = inf.endsWith('.0') ? inf.slice(0, -2) : inf;

  return senSheet === senComp;
}

// -------------------------------------------------------------
// Gerenciamento de Sessão por Token (CacheService)
// -------------------------------------------------------------
function criarSessao(usuario) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const cache = CacheService.getScriptCache();
  cache.put('sess_' + token, JSON.stringify(usuario), SESSAO_SEG);
  return token;
}

function validarSessao(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const raw = cache.get('sess_' + token);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function exigirSessao(req) {
  const token = req && req.token ? String(req.token).trim() : '';
  const sessao = token ? validarSessao(token) : null;
  if (!sessao || !sessao.matricula) {
    throw new Error('Sessão inválida ou expirada. Faça login novamente para continuar.');
  }
  return sessao;
}

function exigirAdmin(req, mensagemPersonalizada) {
  const sessao = exigirSessao(req);
  if (normTipo(sessao.nivel) !== 'ADMIN') {
    throw new Error(mensagemPersonalizada || 'Acesso negado: esta operação é exclusiva de Administradores.');
  }
  return sessao;
}

// -------------------------------------------------------------
// Motor de Particionamento 49.900 chars (Documento_Partes) — Supera limite de 50k do Sheets
// -------------------------------------------------------------
function garantirAbaPartes(ss) {
  let sheetPartes = ss.getSheetByName('Documento_Partes');
  if (!sheetPartes) {
    sheetPartes = ss.insertSheet('Documento_Partes');
    sheetPartes.appendRow(['ChaveDocumento', 'TipoCampo', 'ParteIndex', 'TotalPartes', 'ConteudoParte', 'AtualizadoEm']);
    sheetPartes.getRange('A1:F1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
  }
  return sheetPartes;
}

function limparPartesAntigas(sheetPartes, chaveDoc, tipoCampo) {
  if (!sheetPartes || sheetPartes.getLastRow() <= 1) return;
  const data = sheetPartes.getDataRange().getValues();
  for (let i = data.length - 1; i >= 1; i--) {
    if (String(data[i][0] || '').trim() === chaveDoc && String(data[i][1] || '').trim() === tipoCampo) {
      sheetPartes.deleteRow(i + 1);
    }
  }
}

function prepararTextoComPartes(ss, chaveDoc, tipoCampo, textoOriginal) {
  const texto = String(textoOriginal == null ? '' : textoOriginal);
  const chaveLimpa = String(chaveDoc || ('DOC_' + new Date().getTime())).replace(/::/g, '_').trim();
  const campoLimpo = String(tipoCampo || 'CONTEUDO').replace(/::/g, '_').trim().toUpperCase();

  if (texto.length <= LIMITE_PARTE_CELULA) {
    const existing = ss.getSheetByName('Documento_Partes');
    if (existing && existing.getLastRow() > 1) {
      limparPartesAntigas(existing, chaveLimpa, campoLimpo);
    }
    return texto;
  }

  const sheetPartes = garantirAbaPartes(ss);
  limparPartesAntigas(sheetPartes, chaveLimpa, campoLimpo);

  const partes = [];
  for (let pos = 0; pos < texto.length; pos += LIMITE_PARTE_CELULA) {
    partes.push(texto.slice(pos, pos + LIMITE_PARTE_CELULA));
  }
  const agoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
  const rowsToInsert = partes.map(function(parte, idx) {
    return [chaveLimpa, campoLimpo, String(idx + 1), String(partes.length), parte, agoraIso];
  });

  const startRow = sheetPartes.getLastRow() + 1;
  const rng = sheetPartes.getRange(startRow, 1, rowsToInsert.length, 6);
  rng.setNumberFormat('@');
  rng.setValues(rowsToInsert);

  return CHUNK_MARKER_PREFIX + chaveLimpa + '::' + campoLimpo + '::' + partes.length + '::' + texto.length + ']]';
}

function carregarMapaPartes(ss) {
  const mapa = {};
  const sheetPartes = ss.getSheetByName('Documento_Partes');
  if (!sheetPartes || sheetPartes.getLastRow() <= 1) return mapa;
  const data = sheetPartes.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const chave = String(data[i][0] || '').trim();
    const campo = String(data[i][1] || '').trim().toUpperCase();
    const idx = parseInt(data[i][2], 10) || 1;
    const parte = String(data[i][4] == null ? '' : data[i][4]);
    if (!chave || !campo) continue;
    const k = chave + '||' + campo;
    if (!mapa[k]) mapa[k] = [];
    mapa[k].push({ idx: idx, texto: parte });
  }
  Object.keys(mapa).forEach(function(k) {
    mapa[k].sort(function(a, b) { return a.idx - b.idx; });
    mapa[k] = mapa[k].map(function(item) { return item.texto; }).join('');
  });
  return mapa;
}

function remontarTextoComPartes(ss, valorCelula, mapaPartesCache) {
  const raw = String(valorCelula == null ? '' : valorCelula);
  if (raw.indexOf(CHUNK_MARKER_PREFIX) !== 0 || !raw.endsWith(']]')) {
    return raw;
  }
  const miolo = raw.slice(CHUNK_MARKER_PREFIX.length, -2);
  const segs = miolo.split('::');
  if (segs.length < 2) return raw;
  const chave = segs[0];
  const campo = String(segs[1] || '').toUpperCase();
  const k = chave + '||' + campo;
  const mapa = mapaPartesCache || carregarMapaPartes(ss);
  return mapa[k] !== undefined ? mapa[k] : raw;
}

function gerarChaveDocPartes(tipoDoc, numero, secretaria) {
  const sigla = extrairSiglaSecretariaEstrita(secretaria || '') || 'GERAL';
  return normTipo(tipoDoc || 'DOC') + '_' + String(numero || '').replace(/[^A-Za-z0-9/_-]/g, '') + '_' + sigla;
}

// -------------------------------------------------------------
// Pastas de Dossiês no Google Drive (compatível com SGEP v1.66.1)
// -------------------------------------------------------------
function getOrCreateDriveSubfolder(parentFolder, folderName) {
  const safeName = String(folderName || 'Sem_Identificacao').replace(/[\\\\/:*?"<>|]/g, '_').trim().slice(0, 120) || 'Pasta';
  const it = parentFolder.getFoldersByName(safeName);
  return it.hasNext() ? it.next() : parentFolder.createFolder(safeName);
}

function getDossieServidorDriveFolder(serverName, serverMatricula, sistemaOrigem) {
  const rootId = String(PropertiesService.getScriptProperties().getProperty(PROP_DRIVE_DOSSIES) || '').trim();
  if (!rootId) {
    throw new Error('Pasta raiz de Dossiês no Drive (SERVER_DOSSIERS_FOLDER_ID) ainda não configurada. O Administrador pode configurar o mesmo ID de pasta do SGEP no painel da Central de Integrações.');
  }
  const rootFolder = DriveApp.getFolderById(rootId);
  const nomePastaServidor = String(serverName || 'Servidor').trim() + ' - ' + String(serverMatricula || 'SEM_MATRICULA').trim();
  const pastaServidor = getOrCreateDriveSubfolder(rootFolder, nomePastaServidor);
  if (sistemaOrigem) {
    return getOrCreateDriveSubfolder(pastaServidor, 'Integracao_' + String(sistemaOrigem).toUpperCase());
  }
  return pastaServidor;
}

function registrarSnapshotVersaoAnterior(ss, dados) {
  try {
    let sheetHist = ss.getSheetByName('Historico_Versoes');
    if (!sheetHist) {
      sheetHist = ss.insertSheet('Historico_Versoes');
      sheetHist.appendRow([
        'DataSnapshot', 'TipoDocumento', 'Numero', 'Secretaria', 'Departamento',
        'RevisaoAnterior', 'AutorOriginal', 'EditadoPor', 'MotivoEdicao',
        'AssuntoAnterior', 'DestinatarioAnterior', 'ProcessoSEIAnterior',
        'ConteudoAnterior', 'MetadadosAnterior'
      ]);
      sheetHist.getRange('A1:N1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    }
    const chaveSnap = 'HIST_' + gerarChaveDocPartes(dados.tipoDocumento, dados.numero, dados.secretaria) + '_V' + String(dados.revisaoAnterior || 0) + '_' + new Date().getTime();
    const conteudoArmazenado = prepararTextoComPartes(ss, chaveSnap, 'VERSAO_CONTEUDO', String(dados.conteudoAnterior || ''));
    const metadadosArmazenado = prepararTextoComPartes(ss, chaveSnap, 'VERSAO_METADADOS', String(dados.metadadosAnterior || ''));
    const row = [
      String(dados.dataSnapshot || ''),
      String(dados.tipoDocumento || ''),
      String(dados.numero || ''),
      String(dados.secretaria || ''),
      String(dados.departamento || ''),
      String(dados.revisaoAnterior || 0),
      String(dados.autorOriginal || ''),
      String(dados.editadoPor || ''),
      String(dados.motivoEdicao || ''),
      String(dados.assuntoAnterior || ''),
      String(dados.destinatarioAnterior || ''),
      String(dados.processoSeiAnterior || ''),
      conteudoArmazenado,
      metadadosArmazenado
    ];
    const nextRow = sheetHist.getLastRow() + 1;
    const rng = sheetHist.getRange(nextRow, 1, 1, row.length);
    rng.setNumberFormat('@');
    rng.setValues([row]);
  } catch (eHist) {
    Logger.log('Aviso ao gravar snapshot em Historico_Versoes: ' + eHist);
  }
}

// -------------------------------------------------------------
// Gravação Padronizada em Logs_Auditoria
// -------------------------------------------------------------
function registrarLog(usuario, acao, idDoc, detalhes) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheetLogs = ss.getSheetByName('Logs_Auditoria');
    if (!sheetLogs) {
      sheetLogs = ss.insertSheet('Logs_Auditoria');
      sheetLogs.appendRow(['DataHora', 'Usuario', 'Acao', 'DocID_Numero', 'Detalhes']);
      sheetLogs.getRange('A1:E1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    }
    const dataHoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
    sheetLogs.appendRow([dataHoraIso, usuario || 'Sistema', acao, String(idDoc || ''), String(detalhes || '')]);
  } catch (e) {
    Logger.log('Erro ao registrar log de auditoria: ' + e);
  }
}

// -------------------------------------------------------------
// Autenticação Centralizada de Servidores Municipais
// -------------------------------------------------------------
function autenticarServidor(ss, matriculaInformada, senhaInformada) {
  let sheet = ss.getSheetByName('Usuarios');
  if (!sheet) {
    sheet = ss.insertSheet('Usuarios');
    sheet.appendRow(['ID', 'Nome', 'Matricula', 'Senha', 'NivelAcesso', 'Secretaria', 'Departamento', 'Ativo']);
    sheet.getRange('A1:H1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    sheet.appendRow(['USR-001', 'Augusto Lourenço da Silva Júnior', '20851', hashSenha('123456'), 'ADMIN', 'Secretaria Municipal de Administração (SMA)', 'Departamento de Recursos Humanos (DRH)', true]);
  }

  const matInput = String(matriculaInformada || '').trim();
  const senInput = String(senhaInformada || '').trim();

  if (!matInput) throw new Error('Matrícula funcional não informada.');
  if (!senInput) throw new Error('Senha de acesso não informada.');

  // Verificação de bloqueio por tentativas excessivas (Brute Force Protection)
  const cache = CacheService.getScriptCache();
  const chaveBloqueio = 'lock_mat_' + norm(matInput);
  const bloqueadoAte = cache.get(chaveBloqueio);
  if (bloqueadoAte) {
    const segundosRestantes = Math.max(1, Math.round((parseInt(bloqueadoAte, 10) - Date.now()) / 1000));
    const minutos = Math.ceil(segundosRestantes / 60);
    throw new Error('Matrícula temporariamente bloqueada por segurança (' + minutos + ' min restantes após erros consecutivos).');
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    throw new Error("Nenhum registro encontrado na aba 'Usuarios'.");
  }

  const headers = data[0].map(function(h) { return String(h).trim(); });

  const idxMatricula = findColumnIndex(headers, ['matricula', 'mat', 'login']);
  const idxSenha = findColumnIndex(headers, ['senha', 'password', 'pass']);
  const idxAtivo = findColumnIndex(headers, ['ativo', 'status', 'situacao']);
  const idxNome = findColumnIndex(headers, ['nome', 'servidor', 'funcionario']);
  const idxNivel = findColumnIndex(headers, ['nivelacesso', 'nivel', 'perfil', 'role', 'acesso']);
  const idxSec = findColumnIndex(headers, ['secretaria', 'secretarias', 'setor', 'lotacao', 'orgao']);
  const idxDepto = findColumnIndex(headers, ['departamento', 'depto', 'divisao', 'setorinterno']);
  const idxCargo = findColumnIndex(headers, ['cargo', 'cargoefetivo', 'funcao']);
  const idxFuncao = findColumnIndex(headers, ['funcaogratificada', 'funcao_gratificada', 'cargocomissao', 'cargo_comissao', 'comissao', 'fg']);
  const idxAcess = findColumnIndex(headers, ['acessibilidadedocs', 'acessibilidade', 'filtrodocs', 'permissoesdocs']);
  const idxDeleg = findColumnIndex(headers, ['delegacoesautoridades', 'delegacoes', 'assessorias']);
  const idxPref = findColumnIndex(headers, ['preferenciasjson', 'preferencias', 'meupadrao']);

  if (idxMatricula === -1) throw new Error("Coluna 'Matrícula' não encontrada na aba 'Usuarios'.");
  if (idxSenha === -1) throw new Error("Coluna 'Senha' não encontrada na aba 'Usuarios'.");

  let matriculaLocalizada = false;
  let usuarioInativo = false;

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const rawMat = row[idxMatricula];
    if (rawMat === undefined || rawMat === null || rawMat === '') continue;

    let matSheet = String(rawMat).trim();
    if (matSheet.endsWith('.0')) matSheet = matSheet.slice(0, -2);

    let matComp = matInput;
    if (matComp.endsWith('.0')) matComp = matComp.slice(0, -2);

    // Comparação normalizada (elimina falhas por case-sensitive ou acentuação)
    if (norm(matSheet) === norm(matComp)) {
      matriculaLocalizada = true;

      if (idxAtivo !== -1) {
        const valAtivo = String(row[idxAtivo]).trim().toUpperCase();
        if (valAtivo === 'FALSE' || valAtivo === 'INATIVO' || valAtivo === 'NÃO' || valAtivo === 'NAO' || valAtivo === '0') {
          usuarioInativo = true;
          break;
        }
      }

      const rawSen = row[idxSenha];

      if (confereSenha(rawSen, senInput)) {
        cache.remove('falhas_mat_' + norm(matInput));

        const nomeUsuario = (idxNome !== -1 && row[idxNome]) ? String(row[idxNome]).trim() : 'Servidor Municipal';
        const nivelAcesso = (idxNivel !== -1 && row[idxNivel]) ? String(row[idxNivel]).trim().toUpperCase() : 'PADRAO';
        const secBruta = (idxSec !== -1 && row[idxSec]) ? String(row[idxSec]).trim() : 'Secretaria Municipal de Administração (SMA)';
        const depto = (idxDepto !== -1 && row[idxDepto]) ? String(row[idxDepto]).trim() : 'Departamento de Recursos Humanos (DRH)';
        const cargo = (idxCargo !== -1 && row[idxCargo]) ? String(row[idxCargo]).trim() : '';
        const funcaoGratificada = (idxFuncao !== -1 && row[idxFuncao]) ? String(row[idxFuncao]).trim() : '';
        const rawAcess = (idxAcess !== -1 && row[idxAcess]) ? String(row[idxAcess]).trim() : '';
        const filtroAcessibilidade = rawAcess ? parseFiltroAcessibilidadeGas(rawAcess, nivelAcesso, depto) : undefined;
        const rawDeleg = (idxDeleg !== -1 && row[idxDeleg]) ? String(row[idxDeleg]).trim() : '';
        let delegacoesAutoridades = [];
        if (rawDeleg) {
          try {
            const parsedDeleg = JSON.parse(rawDeleg);
            if (Array.isArray(parsedDeleg)) {
              delegacoesAutoridades = parsedDeleg.map(function(d) { return String(d || '').trim(); }).filter(Boolean);
            }
          } catch (errDeleg) {
            delegacoesAutoridades = rawDeleg.split(/[,;]/).map(function(d) { return d.trim(); }).filter(Boolean);
          }
        }
        const rawPref = (idxPref !== -1 && row[idxPref]) ? String(row[idxPref]).trim() : '';

        const secretariasList = secBruta.split(',').map(function(s) { return s.trim(); }).filter(Boolean);
        const secretariaPrincipal = secretariasList[0] || 'Secretaria Municipal de Administração (SMA)';

        // Migração suave: se a senha estava em texto puro ou no salt fixo antigo, atualiza para o hash dinâmico
        const senhaStr = String(rawSen || '').trim();
        if (senhaStr.indexOf('sha256$') !== 0 || senhaStr.split('$').length < 3) {
          try {
            sheet.getRange(i + 1, idxSenha + 1).setNumberFormat('@').setValue(hashSenha(senInput));
          } catch (e) {
            Logger.log('Não foi possível gravar o novo hash no Sheets: ' + e);
          }
        }

        const usuarioObj = {
          nome: nomeUsuario,
          matricula: matComp,
          nivel: nivelAcesso,
          secretaria: secretariaPrincipal,
          secretarias: secretariasList,
          departamento: depto,
          cargo: cargo,
          funcaoGratificada: funcaoGratificada,
          acessibilidadeDocs: rawAcess,
          filtroAcessibilidade: filtroAcessibilidade,
          delegacoesAutoridades: delegacoesAutoridades
        };

        const token = criarSessao(usuarioObj);
        usuarioObj.token = token;
        if (rawPref) {
          usuarioObj.preferenciasJson = rawPref;
        }

        registrarLog(nomeUsuario, 'LOGIN', matComp, 'Autenticação bem-sucedida (' + secretariaPrincipal + ')');

        return createJsonResponse({
          success: true,
          usuario: usuarioObj,
          token: token
        });
      } else {
        const chaveFalhas = 'falhas_mat_' + norm(matInput);
        let falhas = parseInt(cache.get(chaveFalhas) || '0', 10) + 1;
        cache.put(chaveFalhas, String(falhas), 15 * 60);

        registrarLog(matInput, 'LOGIN_FALHA', matInput, 'Senha incorreta (Tentativa ' + falhas + '/' + MAX_FALHAS + ')');

        if (falhas >= MAX_FALHAS) {
          cache.put(chaveBloqueio, String(Date.now() + 15 * 60 * 1000), 15 * 60);
          throw new Error('Limite de 5 tentativas atingido. Matrícula bloqueada temporariamente por 15 minutos.');
        }

        throw new Error('Senha incorreta para a matrícula ' + matInput + '. Tentativa ' + falhas + ' de ' + MAX_FALHAS + '.');
      }
    }
  }

  if (usuarioInativo) {
    throw new Error('A matrícula ' + matInput + ' está desativada no sistema municipal.');
  }

  if (!matriculaLocalizada) {
    throw new Error('Matrícula ' + matInput + ' não cadastrada na base de servidores da Prefeitura.');
  }
}

// -------------------------------------------------------------
// Endpoint GET: Modelos, Histórico, Sugestões e Fallback de Login
// -------------------------------------------------------------
function doGet(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // Login via query string GET bloqueado por segurança (evita exposição de senhas em URL/histórico/logs)
    if (e && e.parameter && String(e.parameter.action).toUpperCase() === 'LOGIN') {
      return createJsonResponse({
        success: false,
        error: 'Autenticação via URL (GET) desativada por segurança. Utilize requisição POST.'
      });
    }

    const token = (e && e.parameter && e.parameter.token) ? String(e.parameter.token).trim() : '';
    const sessao = token ? validarSessao(token) : null;
    const sessaoExpirada = Boolean(token && !sessao);
    const podeLerNumeracao = Boolean(sessao);
    const filtrarPorSessao = Boolean(sessao && normTipo(sessao.nivel) !== 'ADMIN');

    // 1. Carregar Modelos Documentais Ativos (Aba 'Modelos')
    const sheetModelos = ss.getSheetByName('Modelos') || ss.getSheets()[0];
    const dataModelos = sheetModelos.getDataRange().getValues();
    const records = [];

    if (dataModelos.length > 1) {
      const headers = dataModelos[0].map(function(h) { return String(h).trim(); });

      for (let i = 1; i < dataModelos.length; i++) {
        const row = dataModelos[i];
        if (!row[0]) continue;

        const record = {};
        headers.forEach(function(header, index) {
          let val = row[index];
          if (val === 'TRUE' || val === true) val = true;
          else if (val === 'FALSE' || val === false) val = false;
          record[header] = val !== undefined ? val : '';
        });

        // Filtro estrito: apenas modelos ativos
        if (record.Ativo !== false && String(record.Ativo).toUpperCase() !== 'FALSE') {
          records.push(record);
        }
      }
    }

    // 2. Extrair Histórico e Sugestões da Aba 'Numeração' (filtrado pelo escopo da sessão)
    const sugestoes = {
      destinatarios: [],
      assuntos: [],
      secretarias: [
        'Secretaria Municipal de Governo (SEGOV)',
        'Secretaria Municipal de Administração (SMA)',
        'Secretaria Municipal de Finanças (SMF)',
        'Secretaria Municipal de Previdência Social (IPRC)',
        'Secretaria Municipal de Educação (SME)',
        'Secretaria Municipal de Assistência Social e Direitos Humanos (SMAS)',
        'Secretaria Municipal de Planejamento Urbano, Obras e Serviços Públicos (SMOSP)',
        'Secretaria Municipal de Meio Ambiente e Agricultura (SMMA)',
        'Secretaria Municipal de Desenvolvimento Econômico, Cultura, Turismo, Eventos, Esporte e Lazer (SMDEC)',
        'Secretaria Municipal de Ordem Pública (SMOP)',
        'Secretaria Municipal de Saúde (SMS)',
        'Procuradoria-Geral do Município (PGM)',
        'Controladoria-Geral do Município (CGM)'
      ],
      departamentos: [
        'Gabinete',
        'Departamento de Recursos Humanos (DRH)',
        'Divisão de Treinamento e Desenvolvimento',
        'Coordenação de Folha de Pagamento',
        'Departamento de Compras e Licitações',
        'Setor de Protocolo e Arquivo Geral'
      ],
      servidores: []
    };

    const mapaPartesDoGet = carregarMapaPartes(ss);
    const registrosNumeracao = [];
    const sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
    if (sheetNum && podeLerNumeracao) {
      const dataNum = sheetNum.getDataRange().getValues();
      if (dataNum.length > 1) {
        const numHeaders = dataNum[0].map(function(h) { return String(h).trim(); });
        const idxDataHora = findColumnIndex(numHeaders, ['datahora', 'data_hora', 'data', 'hora']);
        const idxTipo = findColumnIndex(numHeaders, ['tipodocumento', 'tipo_documento', 'tipo', 'documento']);
        const idxNumero = findColumnIndex(numHeaders, ['numero', 'num', 'numeracao']);
        const idxAssunto = findColumnIndex(numHeaders, ['assunto', 'ementa', 'titulo']);
        const idxServidor = findColumnIndex(numHeaders, ['servidor', 'usuario', 'autor', 'responsavel']);
        const idxDestinatario = findColumnIndex(numHeaders, ['destinatario', 'destino', 'orgao', 'para']);
        const idxSecretaria = findColumnIndex(numHeaders, ['secretaria', 'secretariaorigem', 'lotacao', 'orgao']);
        const idxDepartamento = findColumnIndex(numHeaders, ['departamento', 'depto', 'divisao', 'setorinterno', 'setor']);
        const idxProcessoSei = findColumnIndex(numHeaders, ['processosei', 'processo_sei', 'sei']);
        const idxConteudo = findColumnIndex(numHeaders, ['conteudo', 'texto', 'corpo']);
        const idxUltimaEdicao = findColumnIndex(numHeaders, ['ultimaedicao', 'ultima_edicao', 'editadoem']);
        const idxTotalEdicoes = findColumnIndex(numHeaders, ['totaledicoes', 'total_edicoes', 'edicoes']);
        const idxMetadados = findColumnIndex(numHeaders, ['metadadosjson', 'metadados', 'metadata']);

        const destSet = new Set();
        const assSet = new Set();
        const secSet = new Set(sugestoes.secretarias);
        const depSet = new Set(sugestoes.departamentos);

        for (let i = 1; i < dataNum.length; i++) {
          const row = dataNum[i];
          const rawData = idxDataHora !== -1 ? row[idxDataHora] : row[0];
          const rawTipo = idxTipo !== -1 ? row[idxTipo] : row[1];
          const rawNum = idxNumero !== -1 ? row[idxNumero] : row[2];
          const rawAss = idxAssunto !== -1 ? row[idxAssunto] : row[3];
          const rawServ = idxServidor !== -1 ? row[idxServidor] : (row.length > 4 ? row[4] : '');
          const rawDest = idxDestinatario !== -1 ? row[idxDestinatario] : (row.length > 5 ? row[5] : '');
          const rawSec = idxSecretaria !== -1 ? row[idxSecretaria] : (row.length > 6 ? row[6] : '');
          const rawDepto = idxDepartamento !== -1 ? row[idxDepartamento] : (row.length > 7 ? row[7] : '');
          const rawSei = idxProcessoSei !== -1 ? row[idxProcessoSei] : '';
          const rawConteudo = idxConteudo !== -1 ? row[idxConteudo] : '';
          const rawUltEdicao = idxUltimaEdicao !== -1 ? row[idxUltimaEdicao] : '';
          const rawTotEdicoes = idxTotalEdicoes !== -1 ? row[idxTotalEdicoes] : 0;
          const rawMeta = idxMetadados !== -1 ? row[idxMetadados] : '';

          let dataHoraStr = '';
          if (rawData instanceof Date) {
            dataHoraStr = Utilities.formatDate(rawData, TZ, "dd/MM/yyyy HH:mm");
          } else {
            dataHoraStr = String(rawData || '').trim();
          }

          const tipoStr = String(rawTipo || 'MEMORANDO').trim().toUpperCase();
          const numStr = textoNumero(rawNum);
          if (!numStr) continue;

          const assStr = String(rawAss || '').trim();
          const servStr = String(rawServ || '').trim() || 'Servidor Municipal';
          const destStr = String(rawDest || '').trim();
          const secStr = String(rawSec || '').trim() || 'Secretaria Municipal de Administração (SMA)';
          const deptoStr = String(rawDepto || '').trim() || (mesmaSecretaria(secStr, 'SMA') ? 'Departamento de Recursos Humanos (DRH)' : 'Gabinete');
          const seiStr = String(rawSei || '').trim();
          const conteudoStr = remontarTextoComPartes(ss, rawConteudo, mapaPartesDoGet);
          const metaRemontadaStr = remontarTextoComPartes(ss, rawMeta, mapaPartesDoGet);
          const ultEdicaoStr = rawUltEdicao instanceof Date
            ? Utilities.formatDate(rawUltEdicao, TZ, "yyyy-MM-dd'T'HH:mm:ss")
            : String(rawUltEdicao || '').trim();
          const totEdicoesNum = parseInt(rawTotEdicoes, 10) || 0;

          // Isolamento estrito por Secretaria, Departamento e Filtro de Acessibilidade no servidor
          if (filtrarPorSessao) {
            if (!usuarioPodeVisualizarNumeracao(sessao, secStr, deptoStr, servStr)) continue;
          }

          if (destStr && destStr !== 'Não informado') destSet.add(destStr);
          if (assStr && assStr !== 'Sem assunto' && assStr !== 'Sem Assunto') assSet.add(assStr);
          if (secStr) secSet.add(secStr);
          if (deptoStr) depSet.add(deptoStr);

          const itemReg = {
            dataHora: dataHoraStr,
            tipoDocumento: tipoStr,
            numero: numStr,
            assunto: assStr,
            usuario: servStr,
            servidor: servStr,
            destinatario: destStr,
            secretaria: secStr,
            departamento: deptoStr
          };
          if (seiStr) itemReg.processoSei = seiStr;
          if (conteudoStr) itemReg.conteudo = conteudoStr;
          if (ultEdicaoStr) itemReg.ultimaEdicaoEm = ultEdicaoStr;
          if (totEdicoesNum > 0) itemReg.totalEdicoes = totEdicoesNum;
          if (metaRemontadaStr) {
            try {
              const metaObj = JSON.parse(String(metaRemontadaStr));
              if (metaObj && typeof metaObj === 'object') {
                const camposPermitidos = [
                  'referenciaDoc', 'vocativo', 'fecho', 'estiloId', 'dataDocumentoExtenso',
                  'elaboradoPor', 'elaboradoPorMatricula', 'assinadoPor', 'assinadoPorCargo', 'assinadoPorMatricula',
                  'redigidoEmNomeDe', 'exibirRodapeElaborador', 'notaAssessoria',
                  'modoAssinatura', 'segundoSignatario', 'segundoCargo', 'segundaSecretaria', 'segundaMatricula',
                  'membrosComissao', 'formatoVisual', 'origemImportacao',
                  'dossieId', 'dossieEtapaId',
                  'ultimaEdicaoPor'
                ];
                camposPermitidos.forEach(function(k) {
                  if (metaObj[k] !== undefined && metaObj[k] !== '') {
                    itemReg[k] = metaObj[k];
                  }
                });
              }
            } catch (errMeta) {}
          }
          registrosNumeracao.push(itemReg);
        }
        sugestoes.destinatarios = Array.from(destSet).filter(Boolean).sort();
        sugestoes.assuntos = Array.from(assSet).filter(Boolean).sort();
        if (!filtrarPorSessao) {
          sugestoes.secretarias = Array.from(secSet).filter(Boolean).sort();
          sugestoes.departamentos = Array.from(depSet).filter(Boolean).sort();
        }
      }
    }

    // 3. Extrair Lista Central de Servidores (estritamente para sessões autenticadas, sem senhas)
    let minhasPreferenciasJson = '';
    const sheetUsers = sessao ? ss.getSheetByName('Usuarios') : null;
    if (sheetUsers && sessao) {
      const dataUsers = sheetUsers.getDataRange().getValues();
      if (dataUsers.length > 1) {
        const uHeaders = dataUsers[0].map(function(h) { return String(h).trim(); });
        const idxM = findColumnIndex(uHeaders, ['matricula', 'mat', 'login']);
        const idxN = findColumnIndex(uHeaders, ['nome', 'servidor', 'funcionario']);
        const idxS = findColumnIndex(uHeaders, ['secretaria', 'secretarias', 'setor', 'lotacao', 'orgao']);
        const idxD = findColumnIndex(uHeaders, ['departamento', 'depto', 'divisao']);
        const idxC = findColumnIndex(uHeaders, ['cargo', 'cargoefetivo', 'funcao']);
        const idxF = findColumnIndex(uHeaders, ['funcaogratificada', 'funcao_gratificada', 'cargocomissao', 'cargo_comissao', 'comissao', 'fg']);
        const idxL = findColumnIndex(uHeaders, ['nivelacesso', 'nivel', 'perfil', 'role', 'acesso']);
        const idxA = findColumnIndex(uHeaders, ['ativo', 'status', 'situacao']);
        const idxAc = findColumnIndex(uHeaders, ['acessibilidadedocs', 'acessibilidade', 'filtrodocs', 'permissoesdocs']);
        const idxDel = findColumnIndex(uHeaders, ['delegacoesautoridades', 'delegacoes', 'assessorias']);
        const idxPrf = findColumnIndex(uHeaders, ['preferenciasjson', 'preferencias', 'meupadrao']);

        const isSessaoAdmin = Boolean(sessao && String(sessao.nivel || '').toUpperCase() === 'ADMIN');

        if (idxM !== -1) {
          for (let u = 1; u < dataUsers.length; u++) {
            const uRow = dataUsers[u];
            let uAtivoBool = true;
            if (idxA !== -1) {
              const uAtivoStr = String(uRow[idxA]).trim().toUpperCase();
              if (uAtivoStr === 'FALSE' || uAtivoStr === 'INATIVO' || uAtivoStr === 'NÃO' || uAtivoStr === 'NAO' || uAtivoStr === '0') {
                uAtivoBool = false;
              }
            }
            // Administradores visualizam também servidores inativos/pendentes de autorização
            if (!uAtivoBool && !isSessaoAdmin) continue;

            let uMat = String(uRow[idxM] !== undefined ? uRow[idxM] : '').trim();
            if (uMat.endsWith('.0')) uMat = uMat.slice(0, -2);
            if (!uMat) continue;

            // Preferências pessoais são estritamente isoladas ao próprio servidor autenticado
            if (sessao && idxPrf !== -1 && norm(uMat) === norm(sessao.matricula)) {
              const rawPrefRow = uRow[idxPrf];
              if (rawPrefRow) minhasPreferenciasJson = String(rawPrefRow).trim();
            }

            const uNome = (idxN !== -1 && uRow[idxN]) ? String(uRow[idxN]).trim() : '';
            const uSec = (idxS !== -1 && uRow[idxS]) ? String(uRow[idxS]).trim() : '';
            const uDepto = (idxD !== -1 && uRow[idxD]) ? String(uRow[idxD]).trim() : '';
            const uCargo = (idxC !== -1 && uRow[idxC]) ? String(uRow[idxC]).trim() : '';
            const uFuncao = (idxF !== -1 && uRow[idxF]) ? String(uRow[idxF]).trim() : '';
            const uNivel = (idxL !== -1 && uRow[idxL]) ? String(uRow[idxL]).trim().toUpperCase() : 'PADRAO';
            const uAcessRaw = (idxAc !== -1 && uRow[idxAc]) ? String(uRow[idxAc]).trim() : '';
            const uFiltro = uAcessRaw ? parseFiltroAcessibilidadeGas(uAcessRaw, uNivel, uDepto) : undefined;
            const uDelegRaw = (idxDel !== -1 && uRow[idxDel]) ? String(uRow[idxDel]).trim() : '';
            let uDelegArr = [];
            if (uDelegRaw) {
              try {
                const parsedD = JSON.parse(uDelegRaw);
                if (Array.isArray(parsedD)) {
                  uDelegArr = parsedD.map(function(d) { return String(d || '').trim(); }).filter(Boolean);
                }
              } catch (eD) {
                uDelegArr = uDelegRaw.split(/[,;]/).map(function(d) { return d.trim(); }).filter(Boolean);
              }
            }

            // Quando autenticado como não-ADMIN, filtra signatários para o mesmo escopo
            if (filtrarPorSessao) {
              const uSecLista = uSec.split(/[,;]/).map(function(p) { return p.trim(); }).filter(Boolean);
              const uAutorizado = uSecLista.some(function(s) { return usuarioAutorizadoParaSecretaria(sessao, s); });
              if (!uAutorizado) continue;
              if (usuarioRestritoADepartamento(sessao) && !mesmoDepartamento(uDepto, sessao.departamento)) continue;
            }

            sugestoes.servidores.push({
              matricula: uMat,
              nome: uNome,
              secretaria: uSec,
              departamento: uDepto,
              cargo: uCargo,
              funcaoGratificada: uFuncao,
              nivel: uNivel,
              ativo: uAtivoBool,
              acessibilidadeDocs: uAcessRaw,
              filtroAcessibilidade: uFiltro,
              delegacoesAutoridades: uDelegArr
            });
          }
        }
      }
    }

    // 4. Carregar Fila de Solicitações de Novos Cadastros e Redefinição de Senha (somente para ADMIN)
    let pedidosAcesso = [];
    if (sessao && String(sessao.nivel || '').toUpperCase() === 'ADMIN') {
      const sheetPedidos = ss.getSheetByName('PedidosAcesso');
      if (sheetPedidos) {
        const dataPed = sheetPedidos.getDataRange().getValues();
        if (dataPed.length > 1) {
          const pHeaders = dataPed[0].map(function(h) { return String(h).trim(); });
          const pIdxId = findColumnIndex(pHeaders, ['id']);
          const pIdxData = findColumnIndex(pHeaders, ['datahora', 'data']);
          const pIdxMat = findColumnIndex(pHeaders, ['matricula', 'mat']);
          const pIdxNome = findColumnIndex(pHeaders, ['nome', 'servidor']);
          const pIdxCargo = findColumnIndex(pHeaders, ['cargo', 'funcao']);
          const pIdxSec = findColumnIndex(pHeaders, ['secretaria', 'lotacao']);
          const pIdxDepto = findColumnIndex(pHeaders, ['departamento', 'depto', 'setor']);
          const pIdxContato = findColumnIndex(pHeaders, ['contato', 'telefone', 'whatsapp']);
          const pIdxTipo = findColumnIndex(pHeaders, ['tipo']);
          const pIdxStatus = findColumnIndex(pHeaders, ['status', 'situacao']);
          const pIdxResEm = findColumnIndex(pHeaders, ['resolvidoem']);
          const pIdxResPor = findColumnIndex(pHeaders, ['resolvidopor']);
          const pIdxSenhaProv = findColumnIndex(pHeaders, ['senhaprovisoria']);

          for (let p = dataPed.length - 1; p >= 1; p--) {
            const pr = dataPed[p];
            let pMat = pIdxMat !== -1 ? String(pr[pIdxMat] == null ? '' : pr[pIdxMat]).trim() : '';
            if (pMat.endsWith('.0')) pMat = pMat.slice(0, -2);
            if (!pMat) continue;
            pedidosAcesso.push({
              id: (pIdxId !== -1 && pr[pIdxId]) ? String(pr[pIdxId]).trim() : ('ped-' + p),
              dataHora: (pIdxData !== -1 && pr[pIdxData]) ? String(pr[pIdxData]).trim() : '',
              matricula: pMat,
              nome: (pIdxNome !== -1 && pr[pIdxNome]) ? String(pr[pIdxNome]).trim() : '',
              cargo: (pIdxCargo !== -1 && pr[pIdxCargo]) ? String(pr[pIdxCargo]).trim() : '',
              secretaria: (pIdxSec !== -1 && pr[pIdxSec]) ? String(pr[pIdxSec]).trim() : '',
              departamento: (pIdxDepto !== -1 && pr[pIdxDepto]) ? String(pr[pIdxDepto]).trim() : '',
              contato: (pIdxContato !== -1 && pr[pIdxContato]) ? String(pr[pIdxContato]).trim() : '',
              tipo: (pIdxTipo !== -1 && pr[pIdxTipo]) ? String(pr[pIdxTipo]).trim().toUpperCase() : 'REDEFINICAO',
              status: (pIdxStatus !== -1 && pr[pIdxStatus]) ? String(pr[pIdxStatus]).trim().toUpperCase() : 'PENDENTE',
              resolvidoEm: (pIdxResEm !== -1 && pr[pIdxResEm]) ? String(pr[pIdxResEm]).trim() : '',
              resolvidoPor: (pIdxResPor !== -1 && pr[pIdxResPor]) ? String(pr[pIdxResPor]).trim() : '',
              senhaProvisoria: (pIdxSenhaProv !== -1 && pr[pIdxSenhaProv]) ? String(pr[pIdxSenhaProv]).trim() : ''
            });
          }
        }
      }
    }

    // 5. Carregar Pasta da Chefia em Nuvem (Aba 'MinutasChefia') — estritamente filtrado pela sessão
    const minutasChefia = [];
    if (sessao) {
      const sheetMin = ss.getSheetByName('MinutasChefia');
      if (sheetMin && sheetMin.getLastRow() > 1) {
        const dataMin = sheetMin.getDataRange().getValues();
        const mH = dataMin[0].map(function(h) { return String(h).trim(); });
        const mIdxId = findColumnIndex(mH, ['minutaid', 'id']);
        const mIdxData = findColumnIndex(mH, ['datahora', 'data']);
        const mIdxStatus = findColumnIndex(mH, ['statusfluxo', 'status']);
        const mIdxTipo = findColumnIndex(mH, ['tipodocumento', 'tipo']);
        const mIdxAssunto = findColumnIndex(mH, ['assunto']);
        const mIdxDest = findColumnIndex(mH, ['destinatario']);
        const mIdxSec = findColumnIndex(mH, ['secretaria']);
        const mIdxDepto = findColumnIndex(mH, ['departamento']);
        const mIdxElab = findColumnIndex(mH, ['elaboradopor']);
        const mIdxElabMat = findColumnIndex(mH, ['elaboradopormatricula']);
        const mIdxAss = findColumnIndex(mH, ['assinadopor']);
        const mIdxAssCargo = findColumnIndex(mH, ['assinadoporcargo']);
        const mIdxAssMat = findColumnIndex(mH, ['assinadopormatricula']);
        const mIdxSei = findColumnIndex(mH, ['processosei']);
        const mIdxCont = findColumnIndex(mH, ['conteudo']);
        const mIdxMeta = findColumnIndex(mH, ['metadadosjson']);
        const mIdxNota = findColumnIndex(mH, ['notaassessoria']);
        const mIdxObs = findColumnIndex(mH, ['observacaochefia']);
        const mIdxDevEm = findColumnIndex(mH, ['devolvidoem']);
        const mIdxDevPor = findColumnIndex(mH, ['devolvidopor']);

        const isAdminMin = normTipo(sessao.nivel) === 'ADMIN';
        const matSessao = String(sessao.matricula || '').replace(/\\D+/g, '').trim();
        const nomeSessao = norm(sessao.nome || '');

        for (let m = dataMin.length - 1; m >= 1; m--) {
          const mr = dataMin[m];
          const mid = mIdxId !== -1 ? String(mr[mIdxId] || '').trim() : '';
          if (!mid) continue;
          const mStatus = mIdxStatus !== -1 ? String(mr[mIdxStatus] || 'AGUARDANDO_ASSINATURA').trim().toUpperCase() : 'AGUARDANDO_ASSINATURA';
          if (mStatus === 'APROVADO_NUMERADO' || mStatus === 'EXCLUIDO') continue;

          const mElab = mIdxElab !== -1 ? String(mr[mIdxElab] || '').trim() : '';
          const mElabMat = mIdxElabMat !== -1 ? String(mr[mIdxElabMat] || '').replace(/\\D+/g, '').trim() : '';
          const mAss = mIdxAss !== -1 ? String(mr[mIdxAss] || '').trim() : '';
          const mAssMat = mIdxAssMat !== -1 ? String(mr[mIdxAssMat] || '').replace(/\\D+/g, '').trim() : '';

          if (!isAdminMin) {
            const ehElab = (matSessao && mElabMat && matSessao === mElabMat) || (nomeSessao && nomeSessao.length >= 3 && norm(mElab).indexOf(nomeSessao) !== -1);
            const ehAss = (matSessao && mAssMat && matSessao === mAssMat) || (nomeSessao && nomeSessao.length >= 3 && norm(mAss).indexOf(nomeSessao) !== -1);
            if (!ehElab && !ehAss) continue;
          }

          const rawDataMin = mIdxData !== -1 ? mr[mIdxData] : '';
          const dataMinStr = rawDataMin instanceof Date
            ? Utilities.formatDate(rawDataMin, TZ, "dd/MM/yyyy HH:mm")
            : String(rawDataMin || '').trim();

          const itemMin = {
            minutaId: mid,
            numero: 'MINUTA',
            dataHora: dataMinStr,
            statusFluxo: mStatus,
            tipoDocumento: mIdxTipo !== -1 ? String(mr[mIdxTipo] || 'OFICIO').trim().toUpperCase() : 'OFICIO',
            assunto: mIdxAssunto !== -1 ? String(mr[mIdxAssunto] || '').trim() : '',
            destinatario: mIdxDest !== -1 ? String(mr[mIdxDest] || '').trim() : '',
            secretaria: mIdxSec !== -1 ? String(mr[mIdxSec] || '').trim() : '',
            departamento: mIdxDepto !== -1 ? String(mr[mIdxDepto] || '').trim() : '',
            usuario: mElab + (mElabMat ? ' (' + mElabMat + ')' : ''),
            servidor: mElab + (mElabMat ? ' (' + mElabMat + ')' : ''),
            elaboradoPor: mElab,
            elaboradoPorMatricula: mElabMat,
            assinadoPor: mAss,
            assinadoPorCargo: mIdxAssCargo !== -1 ? String(mr[mIdxAssCargo] || '').trim() : '',
            assinadoPorMatricula: mAssMat,
            redigidoEmNomeDe: Boolean(mAss && norm(mAss) !== norm(mElab)),
            processoSei: mIdxSei !== -1 ? String(mr[mIdxSei] || '').trim() : '',
            conteudo: mIdxCont !== -1 ? String(mr[mIdxCont] || '') : '',
            notaAssessoria: mIdxNota !== -1 ? String(mr[mIdxNota] || '').trim() : '',
            observacaoChefia: mIdxObs !== -1 ? String(mr[mIdxObs] || '').trim() : '',
            devolvidoEm: mIdxDevEm !== -1 ? String(mr[mIdxDevEm] || '').trim() : '',
            devolvidoPor: mIdxDevPor !== -1 ? String(mr[mIdxDevPor] || '').trim() : ''
          };

          const rawMetaMin = mIdxMeta !== -1 ? mr[mIdxMeta] : '';
          if (rawMetaMin) {
            try {
              const metaObj = JSON.parse(String(rawMetaMin));
              if (metaObj && typeof metaObj === 'object') {
                ['referenciaDoc', 'vocativo', 'fecho', 'estiloId', 'dataDocumentoExtenso', 'exibirRodapeElaborador', 'modoAssinatura', 'segundoSignatario', 'segundoCargo', 'segundaSecretaria', 'segundaMatricula', 'membrosComissao', 'formatoVisual', 'origemImportacao', 'dossieId', 'dossieEtapaId'].forEach(function(k) {
                  if (metaObj[k] !== undefined && metaObj[k] !== '') itemMin[k] = metaObj[k];
                });
              }
            } catch (eMetaMin) {}
          }
          minutasChefia.push(itemMin);
        }
      }
    }

    // 6. Carregar Logs de Auditoria (últimos 250 registros, filtrados por escopo para não-ADMIN)
    const registrosLogs = [];
    if (sessao) {
      const sheetLogs = ss.getSheetByName('Logs_Auditoria');
      if (sheetLogs && sheetLogs.getLastRow() > 1) {
        const lastLogRow = sheetLogs.getLastRow();
        const totalDataRows = lastLogRow - 1;
        const maxRows = Math.min(totalDataRows, 400);
        const startRow = lastLogRow - maxRows + 1;
        const dataLogs = sheetLogs.getRange(startRow, 1, maxRows, Math.min(sheetLogs.getLastColumn(), 5)).getValues();
        const isAdminLog = normTipo(sessao.nivel) === 'ADMIN';
        const matSessaoLog = norm(sessao.matricula || '');
        const nomeSessaoLog = norm(sessao.nome || '');
        const secsSessaoLog = (Array.isArray(sessao.secretarias) && sessao.secretarias.length > 0)
          ? sessao.secretarias
          : [sessao.secretaria || ''];

        for (let l = dataLogs.length - 1; l >= 0 && registrosLogs.length < 250; l--) {
          const lr = dataLogs[l];
          const lDataRaw = lr[0];
          const lDataStr = lDataRaw instanceof Date
            ? Utilities.formatDate(lDataRaw, TZ, "yyyy-MM-dd'T'HH:mm:ss")
            : String(lDataRaw || '').trim();
          const lUsuario = String(lr[1] || '').trim();
          const lAcao = String(lr[2] || '').trim();
          const lDocId = String(lr[3] || '').trim();
          const lDetalhes = String(lr[4] || '').trim();
          if (!lAcao && !lDetalhes) continue;

          if (!isAdminLog) {
            const txtBusca = norm(lUsuario + ' ' + lDocId + ' ' + lDetalhes);
            const bateUsuario = (matSessaoLog && txtBusca.indexOf(matSessaoLog) !== -1) ||
              (nomeSessaoLog && nomeSessaoLog.length >= 3 && txtBusca.indexOf(nomeSessaoLog) !== -1);
            const bateSec = secsSessaoLog.some(function(s) {
              const sigla = extrairSiglaSecretaria(s);
              return sigla && (txtBusca.indexOf(norm(sigla)) !== -1 || txtBusca.indexOf(norm(s)) !== -1);
            });
            if (!bateUsuario && !bateSec) continue;
          }

          registrosLogs.push({
            dataHora: lDataStr,
            usuario: lUsuario,
            acao: lAcao,
            docId: lDocId,
            detalhes: lDetalhes
          });
        }
      }
    }

    // 7. Carregar Configurações Institucionais Compartilhadas (Aba 'ConfigSistema' com remontagem automática de partes > 49.900 chars)
    const configSistema = {};
    if (sessao) {
      const sheetCfg = ss.getSheetByName('ConfigSistema');
      if (sheetCfg && sheetCfg.getLastRow() > 1) {
        const dataCfg = sheetCfg.getDataRange().getValues();
        for (let c = 1; c < dataCfg.length; c++) {
          const chave = String(dataCfg[c][0] || '').trim().toUpperCase();
          const valorRaw = remontarTextoComPartes(ss, dataCfg[c][1], mapaPartesDoGet).trim();
          if (!chave || !valorRaw) continue;
          try {
            const parsedVal = JSON.parse(valorRaw);
            if (chave === 'QUADRO_FUNCOES_OFICIAIS') configSistema.funcoesOficiais = parsedVal;
            else if (chave === 'QUADRO_CARGOS_EFETIVOS') configSistema.cargosEfetivos = parsedVal;
            else if (chave === 'COMISSOES_SALVAS') configSistema.comissoesSalvas = parsedVal;
            else if (chave === 'DOSSIES_PROCESSOS') configSistema.dossiesProcessos = parsedVal;
          } catch (eCfg) {}
        }
      }
      configSistema.driveDossiesConfigurado = Boolean(String(PropertiesService.getScriptProperties().getProperty(PROP_DRIVE_DOSSIES) || '').trim());
    }

    // 8. Carregar Caixa de Integração SGEP & SGRH (Aba 'Integracao_Sistemas')
    const integracaoCaixa = [];
    if (sessao) {
      const sheetInt = ss.getSheetByName('Integracao_Sistemas');
      if (sheetInt && sheetInt.getLastRow() > 1) {
        const dataInt = sheetInt.getDataRange().getValues();
        const startInt = Math.max(1, dataInt.length - 100);
        for (let x = dataInt.length - 1; x >= startInt; x--) {
          const rowInt = dataInt[x];
          const protoId = String(rowInt[0] || '').trim();
          if (!protoId) continue;
          const recebidoEmVal = rowInt[1] instanceof Date
            ? Utilities.formatDate(rowInt[1], TZ, "yyyy-MM-dd'T'HH:mm:ss")
            : String(rowInt[1] || '').trim();
          const sisOrig = String(rowInt[2] || '').trim().toUpperCase();
          if (sisOrig !== 'SGEP' && sisOrig !== 'SGRH') continue;
          const secInt = String(rowInt[7] || '').trim();
          if (!isAdminSessao && secInt && !secretariaPermitidaParaSessao(secInt, secsAutorizadasSessao)) {
            continue;
          }
          let metaObj = {};
          try {
            const rawM = String(rowInt[11] || '').trim();
            if (rawM) metaObj = JSON.parse(rawM);
          } catch (eMetaInt) {}

          integracaoCaixa.push({
            id: String(metaObj.id || protoId),
            protocolo: protoId,
            sistemaOrigem: sisOrig,
            categoriaOrigem: String(rowInt[3] || metaObj.categoriaOrigem || '').trim(),
            tipoDocumentoSugerido: String(metaObj.tipoDocumentoSugerido || 'OFICIO').trim(),
            titulo: String(rowInt[4] || '').trim(),
            assunto: String(rowInt[5] || '').trim(),
            numeroExterno: String(metaObj.numeroExterno || '').trim() || undefined,
            idExterno: String(metaObj.idExterno || '').trim() || undefined,
            dataDocumento: String(metaObj.dataDocumento || '').trim() || undefined,
            processoSei: String(rowInt[8] || '').trim() || undefined,
            secretaria: secInt,
            departamento: String(metaObj.departamento || '').trim() || undefined,
            servidorAlvoNome: String(rowInt[6] || '').trim() || undefined,
            servidorAlvoMatricula: String(metaObj.servidorAlvoMatricula || '').trim() || undefined,
            servidorAlvoCargo: String(metaObj.servidorAlvoCargo || '').trim() || undefined,
            emissorOrigem: String(metaObj.emissorOrigem || sisOrig).trim() || undefined,
            conteudoTexto: String(metaObj.conteudoTexto || '').trim(),
            dadosEstruturados: (metaObj.dadosEstruturados && typeof metaObj.dadosEstruturados === 'object') ? metaObj.dadosEstruturados : {},
            pdfNomeArquivo: String(metaObj.pdfNomeArquivo || (protoId + '.pdf')).trim(),
            pdfTamanhoBytes: Number(metaObj.pdfTamanhoBytes || 0) || undefined,
            temPdfOriginal: Boolean(metaObj.temPdfOriginal),
            hashSha256: String(rowInt[10] || '').trim(),
            status: String(rowInt[9] || 'RECEBIDO').trim().toUpperCase(),
            recebidoEm: recebidoEmVal,
            numeroDocsPmrc: String(metaObj.numeroDocsPmrc || '').trim() || undefined,
            dossieId: String(metaObj.dossieId || '').trim() || undefined,
            origemEnvio: String(metaObj.origemEnvio || 'GAS_NUVEM').trim()
          });
        }
      }
    }

    const listaNumeracaoOrdenada = registrosNumeracao.reverse();

    return createJsonResponse({
      success: true,
      sessaoExpirada: sessaoExpirada,
      data: records,
      sugestoes: sugestoes,
      numeracoes: listaNumeracaoOrdenada,
      registrosNumeracao: listaNumeracaoOrdenada,
      minutasChefia: minutasChefia,
      registrosLogs: registrosLogs,
      configSistema: configSistema,
      integracaoCaixa: integracaoCaixa,
      minhasPreferenciasJson: minhasPreferenciasJson,
      pedidosAcesso: pedidosAcesso,
      configNumeracao: {
        tiposSequenciaGlobal: getConfigNumeracaoGlobal()
      },
      versao: VERSAO,
      versaoBackend: VERSAO
    });

  } catch (error) {
    return createJsonResponse({ success: false, error: error.message || error.toString() });
  }
}

// -------------------------------------------------------------
// Endpoint POST: Leituras Sem Trava + Escritas com Lock Atômico (v5.0)
// -------------------------------------------------------------
function doPost(e) {
  const lock = LockService.getScriptLock();
  let hasLock = false;

  try {
    if (!e || (!e.postData && !e.parameter)) {
      throw new Error('Payload da requisição não fornecido.');
    }

    let req = {};
    if (e.postData && e.postData.contents) {
      try {
        req = JSON.parse(e.postData.contents);
      } catch (err) {
        req = e.parameter || {};
      }
    } else if (e.parameter) {
      req = e.parameter;
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = req.action ? String(req.action).toUpperCase() : 'CARREGAR';

    // Ações somente-leitura / sessão NÃO disputam trava de escrita (elimina filas e timeouts no Livro)
    // 1. AÇÃO: LOGIN
    if (action === 'LOGIN') {
      return autenticarServidor(ss, req.matricula, req.senha);
    }

    // 2. AÇÃO: LOGOUT
    if (action === 'LOGOUT') {
      if (req.token) {
        CacheService.getScriptCache().remove('sess_' + req.token);
      }
      return createJsonResponse({ success: true, message: 'Sessão encerrada com sucesso.' });
    }

    // 3. AÇÃO: CARREGAR
    if (action === 'CARREGAR') {
      return doGet({ parameter: { token: req.token || '' } });
    }

    // 3B. AÇÃO: BUSCAR_HISTORICO_VERSOES (Leitura rápida sem LockService, com remontagem de partes > 49.900 chars)
    if (action === 'BUSCAR_HISTORICO_VERSOES') {
      const sessaoHist = exigirSessao(req);
      const alvoNumHist = String(req.numero || '').trim();
      const alvoTipoHist = normTipo(req.tipoDocumento || '');
      const alvoSecHist = extrairSiglaSecretariaEstrita(req.secretaria || '');
      if (!alvoNumHist) throw new Error('Informe o número do documento para consultar o Histórico de Versões.');

      const sheetHist = ss.getSheetByName('Historico_Versoes');
      if (!sheetHist || sheetHist.getLastRow() <= 1) {
        return createJsonResponse({ success: true, versoes: [] });
      }

      const mapaPartesHist = carregarMapaPartes(ss);
      const dataHist = sheetHist.getDataRange().getValues();
      const numAlvoCmpH = normalizarNumeroComparacaoGas(alvoNumHist);
      const isAdminHist = normTipo(sessaoHist.nivel) === 'ADMIN';
      const versoes = [];

      for (let h = dataHist.length - 1; h >= 1; h--) {
        const hr = dataHist[h];
        const hTipo = normTipo(hr[1] || '');
        const hNum = textoNumero(hr[2]);
        const hSec = String(hr[3] || '').trim();
        const hDepto = String(hr[4] || '').trim();
        const hAutorOrig = String(hr[6] || '').trim();

        const hNumCmp = normalizarNumeroComparacaoGas(hNum);
        const numOk = hNumCmp.full === numAlvoCmpH.full || (hNumCmp.seqAno === numAlvoCmpH.seqAno && (!numAlvoCmpH.sufixo || !hNumCmp.sufixo));
        if (!numOk) continue;
        if (alvoTipoHist && hTipo && hTipo !== alvoTipoHist) continue;
        const hSecSigla = extrairSiglaSecretariaEstrita(hSec);
        if (alvoSecHist && hSecSigla && hSecSigla !== alvoSecHist) continue;

        if (!isAdminHist && !usuarioPodeVisualizarNumeracao(sessaoHist, hSec, hDepto, hAutorOrig)) {
          continue;
        }

        const conteudoRemontado = remontarTextoComPartes(ss, hr[12], mapaPartesHist);
        const metaRemontada = remontarTextoComPartes(ss, hr[13], mapaPartesHist);
        const dataSnapStr = hr[0] instanceof Date
          ? Utilities.formatDate(hr[0], TZ, "yyyy-MM-dd'T'HH:mm:ss")
          : String(hr[0] || '').trim();

        versoes.push({
          id: 'VER_' + h + '_' + String(hr[5] || '0'),
          dataSnapshot: dataSnapStr,
          tipoDocumento: String(hr[1] || '').trim().toUpperCase(),
          numero: hNum,
          secretaria: hSec,
          departamento: hDepto,
          revisaoAnterior: parseInt(hr[5], 10) || 0,
          autorOriginal: hAutorOrig,
          editadoPor: String(hr[7] || '').trim(),
          motivoEdicao: String(hr[8] || '').trim(),
          assuntoAnterior: String(hr[9] || '').trim(),
          destinatarioAnterior: String(hr[10] || '').trim(),
          processoSeiAnterior: String(hr[11] || '').trim(),
          conteudoAnterior: conteudoRemontado,
          metadadosAnterior: metaRemontada
        });
      }

      return createJsonResponse({ success: true, versoes: versoes });
    }

    // 3C. AÇÃO: LOCK_EDICAO_DOCUMENTO (Presença em tempo real via CacheService — "Em edição por [Servidor]")
    if (action === 'LOCK_EDICAO_DOCUMENTO') {
      const sessaoLock = exigirSessao(req);
      const chaveDocLock = gerarChaveDocPartes(req.tipoDocumento, req.numero, req.secretaria);
      const cacheKey = 'doc_edit_lock_' + chaveDocLock;
      const cache = CacheService.getScriptCache();
      const matAtual = String(sessaoLock.matricula || '').replace(/\\D+/g, '').trim();
      const agoraLockIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const rawExistente = cache.get(cacheKey);
      let existente = null;
      if (rawExistente) {
        try { existente = JSON.parse(rawExistente); } catch (eLockP) { existente = null; }
      }

      const outroEditando = Boolean(
        existente &&
        existente.matricula &&
        String(existente.matricula).replace(/\\D+/g, '').trim() !== matAtual
      );

      if (outroEditando && !req.forcarAssumir) {
        return createJsonResponse({
          success: true,
          lockedByOther: true,
          lockInfo: existente
        });
      }

      const novoLock = {
        chaveDoc: chaveDocLock,
        matricula: matAtual,
        nome: String(sessaoLock.nome || '').trim(),
        secretaria: String(sessaoLock.secretaria || '').trim(),
        departamento: String(sessaoLock.departamento || '').trim(),
        iniciadoEm: (!outroEditando && existente && existente.iniciadoEm) ? existente.iniciadoEm : agoraLockIso,
        atualizadoEm: agoraLockIso
      };
      cache.put(cacheKey, JSON.stringify(novoLock), EDIT_LOCK_TTL_SEG);
      return createJsonResponse({
        success: true,
        lockedByOther: false,
        lockInfo: novoLock
      });
    }

    // 3D. AÇÃO: LIBERAR_LOCK_EDICAO (Libera presença ao fechar ou salvar o documento)
    if (action === 'LIBERAR_LOCK_EDICAO') {
      const sessaoRel = exigirSessao(req);
      const chaveDocRel = gerarChaveDocPartes(req.tipoDocumento, req.numero, req.secretaria);
      const cacheKeyRel = 'doc_edit_lock_' + chaveDocRel;
      const cacheRel = CacheService.getScriptCache();
      const rawRel = cacheRel.get(cacheKeyRel);
      if (rawRel) {
        try {
          const objRel = JSON.parse(rawRel);
          const matRel = String(sessaoRel.matricula || '').replace(/\\D+/g, '').trim();
          const ehAdminRel = normTipo(sessaoRel.nivel) === 'ADMIN';
          if (ehAdminRel || String(objRel.matricula || '').replace(/\\D+/g, '').trim() === matRel) {
            cacheRel.remove(cacheKeyRel);
          }
        } catch (eRel) {
          cacheRel.remove(cacheKeyRel);
        }
      }
      return createJsonResponse({ success: true });
    }

    // 3E. AÇÃO: LISTAR_PDFS_DOSSIE_DRIVE (Lista PDFs/ZIPs arquivados na pasta do servidor no Google Drive)
    if (action === 'LISTAR_PDFS_DOSSIE_DRIVE') {
      exigirSessao(req);
      const srvNome = String(req.serverName || '').trim();
      const srvMat = String(req.serverMatricula || '').trim();
      if (!srvNome || !srvMat) throw new Error('Nome e matrícula do servidor são obrigatórios.');
      const pastaSrv = getDossieServidorDriveFolder(srvNome, srvMat, '');
      const arquivos = [];
      const coletar = function(folder, subOrigem) {
        const filesIt = folder.getFiles();
        while (filesIt.hasNext()) {
          const f = filesIt.next();
          arquivos.push({
            id: f.getId(),
            nome: f.getName(),
            url: f.getUrl(),
            tamanhoBytes: f.getSize(),
            origemPasta: subOrigem || 'Dossiê Principal',
            criadoEm: f.getDateCreated().toISOString()
          });
        }
      };
      coletar(pastaSrv, 'Dossiê Principal');
      const subIt = pastaSrv.getFolders();
      while (subIt.hasNext()) {
        const sf = subIt.next();
        coletar(sf, sf.getName());
      }
      return createJsonResponse({
        success: true,
        folderId: pastaSrv.getId(),
        folderUrl: pastaSrv.getUrl(),
        arquivos: arquivos
      });
    }

    // Ações transacionais de escrita adquirem trava atômica de até 25 segundos
    lock.waitLock(25000);
    hasLock = true;

    // 4. AÇÃO: SALVAR_USUARIO (Gestão Administrativa de Servidores + Autocadastro Pendente Seguro)
    if (action === 'SALVAR_USUARIO') {
      const sessaoUsr = req.token ? validarSessao(req.token) : null;
      const ehAdminUsr = Boolean(sessaoUsr && normTipo(sessaoUsr.nivel) === 'ADMIN');

      // Suporte flexível ao payload
      const u = req.usuario || req;
      const matInput = String(u.matricula || '').trim();
      const nomeInput = String(u.nome || '').trim();

      if (!matInput || !nomeInput) {
        throw new Error("Matrícula e nome funcional são obrigatórios.");
      }

      let sheet = ss.getSheetByName('Usuarios');
      if (!sheet) {
        sheet = ss.insertSheet('Usuarios');
        sheet.appendRow(['ID', 'Nome', 'Matricula', 'Senha', 'NivelAcesso', 'Secretaria', 'Departamento', 'Ativo']);
        sheet.getRange('A1:H1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(function(h) { return String(h).trim(); });

      const idxMat = findColumnIndex(headers, ['matricula', 'mat']);
      const idxNome = findColumnIndex(headers, ['nome', 'servidor']);
      const idxSenha = findColumnIndex(headers, ['senha', 'password', 'pass']);
      const idxNivel = findColumnIndex(headers, ['nivelacesso', 'nivel', 'perfil', 'role']);
      const idxSec = findColumnIndex(headers, ['secretaria', 'secretarias', 'lotacao']);
      const idxDepto = findColumnIndex(headers, ['departamento', 'depto', 'setor']);
      const idxAtivo = findColumnIndex(headers, ['ativo', 'status', 'liberado']);
      let idxCargo = findColumnIndex(headers, ['cargo', 'cargoefetivo', 'funcao']);
      let idxFuncao = findColumnIndex(headers, ['funcaogratificada', 'funcao_gratificada', 'cargocomissao', 'cargo_comissao', 'comissao', 'fg']);
      let idxAcess = findColumnIndex(headers, ['acessibilidadedocs', 'acessibilidade', 'filtrodocs', 'permissoesdocs']);
      let idxDeleg = findColumnIndex(headers, ['delegacoesautoridades', 'delegacoes', 'assessorias']);

      const cargoPayload = u.cargo !== undefined ? String(u.cargo || '').trim() : undefined;
      const funcaoPayload = u.funcaoGratificada !== undefined ? String(u.funcaoGratificada || '').trim() : undefined;

      let rowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        let cellMat = String(data[i][idxMat] == null ? '' : data[i][idxMat]).trim();
        if (cellMat.endsWith('.0')) cellMat = cellMat.slice(0, -2);
        if (norm(cellMat) === norm(matInput)) {
          rowIndex = i + 1;
          break;
        }
      }

      // Controle estrito de privilégios:
      // - Admin autenticado: pode criar/editar qualquer servidor.
      // - Servidor autenticado (não-Admin): pode alterar apenas o próprio nome funcional.
      // - Não autenticado (Autocadastro): somente permitido para matrícula NOVA, sempre com perfil PADRAO e ativo = false (pendente de aprovação).
      if (rowIndex !== -1) {
        if (!sessaoUsr) {
          throw new Error('Acesso negado: esta matrícula já está cadastrada. Faça login ou solicite suporte ao Administrador.');
        }
        const ehProprioServidor = norm(sessaoUsr.matricula) === norm(matInput);
        if (!ehAdminUsr && !ehProprioServidor) {
          throw new Error('Acesso negado: apenas Administradores podem alterar dados cadastrais de outros servidores.');
        }
        if (!ehAdminUsr && ehProprioServidor) {
          if (idxNome !== -1 && nomeInput) {
            sheet.getRange(rowIndex, idxNome + 1).setNumberFormat('@').setValue(nomeInput);
          }
          registrarLog(sessaoUsr.nome + ' (' + sessaoUsr.matricula + ')', 'EDITAR_PERFIL', matInput, 'Servidor atualizou o próprio nome funcional para ' + nomeInput);
          return createJsonResponse({ success: true, message: 'Nome funcional atualizado com sucesso.' });
        }
      } else if (!ehAdminUsr && sessaoUsr) {
        throw new Error('Acesso negado: apenas Administradores podem cadastrar novos servidores diretamente.');
      }

      if (idxCargo === -1 && cargoPayload) {
        const nextCol = headers.length + 1;
        sheet.getRange(1, nextCol).setValue('Cargo').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        headers.push('Cargo');
        idxCargo = nextCol - 1;
      }

      if (idxFuncao === -1 && funcaoPayload) {
        const nextCol = headers.length + 1;
        sheet.getRange(1, nextCol).setValue('FuncaoGratificada').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        headers.push('FuncaoGratificada');
        idxFuncao = nextCol - 1;
      }

      const acessPayload = ehAdminUsr
        ? (u.acessibilidadeDocs !== undefined
            ? String(u.acessibilidadeDocs)
            : (u.filtroAcessibilidade ? JSON.stringify(u.filtroAcessibilidade) : ''))
        : '';

      if (idxAcess === -1 && acessPayload) {
        const nextCol = headers.length + 1;
        sheet.getRange(1, nextCol).setValue('AcessibilidadeDocs').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        headers.push('AcessibilidadeDocs');
        idxAcess = nextCol - 1;
      }

      const temDelegPayload = ehAdminUsr && u.delegacoesAutoridades !== undefined;
      const delegPayload = temDelegPayload
        ? (Array.isArray(u.delegacoesAutoridades)
            ? JSON.stringify(u.delegacoesAutoridades.map(function(d) { return String(d || '').trim(); }).filter(Boolean))
            : String(u.delegacoesAutoridades || '').trim())
        : '';

      if (idxDeleg === -1 && temDelegPayload && delegPayload && delegPayload !== '[]') {
        const nextCol = headers.length + 1;
        sheet.getRange(1, nextCol).setValue('DelegacoesAutoridades').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        headers.push('DelegacoesAutoridades');
        idxDeleg = nextCol - 1;
      }

      const secFinal = Array.isArray(u.secretarias) && u.secretarias.length > 0
        ? u.secretarias.join(', ')
        : (u.secretaria || 'Secretaria Municipal de Administração (SMA)');

      const adminLogado = sessaoUsr ? (sessaoUsr.nome + ' (' + sessaoUsr.matricula + ')') : (nomeInput + ' (Autocadastro)');

      if (rowIndex !== -1) {
        // Atualização de Servidor Existente (somente ADMIN chega aqui)
        if (idxNome !== -1 && u.nome) sheet.getRange(rowIndex, idxNome + 1).setValue(u.nome);
        if (idxNivel !== -1 && u.nivel) sheet.getRange(rowIndex, idxNivel + 1).setValue(u.nivel);
        if (idxSec !== -1 && secFinal) sheet.getRange(rowIndex, idxSec + 1).setValue(secFinal);
        if (idxDepto !== -1 && u.departamento !== undefined) sheet.getRange(rowIndex, idxDepto + 1).setValue(u.departamento);
        if (idxCargo !== -1 && cargoPayload !== undefined) sheet.getRange(rowIndex, idxCargo + 1).setValue(cargoPayload);
        if (idxFuncao !== -1 && funcaoPayload !== undefined) sheet.getRange(rowIndex, idxFuncao + 1).setValue(funcaoPayload);
        const ativoParsed = u.ativo === undefined
          ? undefined
          : (u.ativo === true || String(u.ativo).trim().toLowerCase() === 'true');
        if (idxAtivo !== -1 && ativoParsed !== undefined) sheet.getRange(rowIndex, idxAtivo + 1).setValue(ativoParsed);
        if (idxAcess !== -1 && (u.acessibilidadeDocs !== undefined || u.filtroAcessibilidade)) {
          sheet.getRange(rowIndex, idxAcess + 1).setNumberFormat('@').setValue(acessPayload);
        }
        if (idxDeleg !== -1 && temDelegPayload) {
          sheet.getRange(rowIndex, idxDeleg + 1).setNumberFormat('@').setValue(delegPayload);
        }

        const novaSenha = u.novaSenha || u.senha;
        if (idxSenha !== -1 && novaSenha && String(novaSenha).trim()) {
          sheet.getRange(rowIndex, idxSenha + 1).setNumberFormat('@').setValue(hashSenha(String(novaSenha).trim()));
        }

        registrarLog(adminLogado, 'EDITAR_SERVIDOR', matInput, 'Atualização cadastral do servidor ' + (u.nome || matInput));
        return createJsonResponse({ success: true, message: 'Servidor atualizado com sucesso na aba Usuarios.' });
      } else {
        // Cadastro de Novo Servidor (Admin cria com nível/ativo escolhido; Autocadastro sempre PADRAO e inativo até aprovação)
        const novoID = 'USR-' + ('000' + data.length).slice(-3);
        const senhaDef = u.senha && String(u.senha).trim() ? hashSenha(String(u.senha).trim()) : hashSenha('123456');
        const nivelNovo = ehAdminUsr ? (u.nivel || 'PADRAO') : 'PADRAO';
        const ativoNovo = ehAdminUsr
          ? (u.ativo === undefined ? true : (u.ativo === true || String(u.ativo).trim().toLowerCase() === 'true'))
          : false;

        const novaLinha = headers.map(function(h) {
          const nh = norm(h);
          if (nh === 'id' || nh.indexOf('id') === 0) return novoID;
          if (nh.indexOf('nome') !== -1) return u.nome;
          if (nh.indexOf('matricula') !== -1 || nh === 'mat') return matInput;
          if (nh.indexOf('senha') !== -1 || nh.indexOf('password') !== -1) return senhaDef;
          if (nh.indexOf('nivel') !== -1) return nivelNovo;
          if (nh.indexOf('secretaria') !== -1 || nh.indexOf('lotacao') !== -1) return secFinal;
          if (nh.indexOf('departamento') !== -1 || nh.indexOf('depto') !== -1) return u.departamento || 'Gabinete';
          if (nh.indexOf('funcaogratificada') !== -1 || nh.indexOf('cargocomissao') !== -1 || nh === 'fg') return funcaoPayload || '';
          if (nh === 'cargo' || nh === 'cargoefetivo') return cargoPayload || '';
          if (nh.indexOf('ativo') !== -1) return ativoNovo;
          if (nh.indexOf('acessibilidade') !== -1 || nh.indexOf('filtrodocs') !== -1) return acessPayload;
          if (nh.indexOf('delegacoes') !== -1 || nh.indexOf('assessorias') !== -1) return delegPayload;
          return '';
        });

        sheet.appendRow(novaLinha);
        sheet.getRange(sheet.getLastRow(), idxMat + 1).setNumberFormat('@').setValue(matInput);

        registrarLog(adminLogado, 'CRIAR_SERVIDOR', matInput, 'Cadastro do servidor ' + (u.nome || matInput) + (ativoNovo ? ' (Ativo)' : ' (Pendente de Autorização)'));
        return createJsonResponse({
          success: true,
          message: ativoNovo ? 'Novo servidor cadastrado com sucesso!' : 'Solicitação de cadastro registrada! Aguardando autorização do Administrador.',
          novoID: novoID
        });
      }
    }

    // 4B. AÇÃO: CRIAR_PEDIDO_ACESSO (Solicitações de Novo Cadastro e Redefinição de Senha)
    if (action === 'CRIAR_PEDIDO_ACESSO') {
      const p = req.pedido || req;
      const matPed = String(p.matricula || '').trim();
      if (!matPed) throw new Error('Matrícula obrigatória para registrar solicitação.');

      let sheetPed = ss.getSheetByName('PedidosAcesso');
      if (!sheetPed) {
        sheetPed = ss.insertSheet('PedidosAcesso');
        sheetPed.appendRow(['ID', 'DataHora', 'Matricula', 'Nome', 'Cargo', 'Secretaria', 'Departamento', 'Contato', 'Tipo', 'Status', 'ResolvidoEm', 'ResolvidoPor', 'SenhaProvisoria']);
        sheetPed.getRange('A1:M1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const idPed = String(p.id || ('ped-' + Date.now()));
      const dataHoraPed = String(p.dataHora || Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'));
      sheetPed.appendRow([
        idPed,
        dataHoraPed,
        matPed,
        String(p.nome || ''),
        String(p.cargo || 'Servidor Municipal'),
        String(p.secretaria || ''),
        String(p.departamento || ''),
        String(p.contato || ''),
        String(p.tipo || 'REDEFINICAO').toUpperCase(),
        'PENDENTE',
        '',
        '',
        ''
      ]);
      sheetPed.getRange(sheetPed.getLastRow(), 3).setNumberFormat('@').setValue(matPed);

      registrarLog(p.nome || ('Matrícula ' + matPed), 'SOLICITACAO_ACESSO', matPed, 'Nova solicitação (' + (p.tipo || 'REDEFINICAO') + ') aguardando autorização do Administrador.');
      return createJsonResponse({ success: true, id: idPed, message: 'Solicitação registrada na planilha para autorização do Administrador.' });
    }

    // 4C. AÇÃO: ATUALIZAR_PEDIDO_ACESSO (Aprovação ou Recusa — Exclusivo ADMIN autenticado)
    if (action === 'ATUALIZAR_PEDIDO_ACESSO') {
      const sessaoAdminPed = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem aprovar ou cancelar pedidos de acesso.');
      const sheetPed = ss.getSheetByName('PedidosAcesso');
      if (!sheetPed) {
        return createJsonResponse({ success: true, message: 'Aba PedidosAcesso ainda não criada.' });
      }
      const dataPed = sheetPed.getDataRange().getValues();
      const idTarget = String(req.id || '').trim();
      const matTarget = String(req.matricula || '').trim();
      const novoStatus = String(req.status || 'ATENDIDO').toUpperCase();

      for (let i = 1; i < dataPed.length; i++) {
        const rowId = String(dataPed[i][0] || '').trim();
        let rowMat = String(dataPed[i][2] || '').trim();
        if (rowMat.endsWith('.0')) rowMat = rowMat.slice(0, -2);
        const rowStatus = String(dataPed[i][9] || '').trim().toUpperCase();

        if ((idTarget && rowId === idTarget) || (!idTarget && matTarget && norm(rowMat) === norm(matTarget) && rowStatus === 'PENDENTE')) {
          sheetPed.getRange(i + 1, 10).setValue(novoStatus);
          if (req.resolvidoEm) sheetPed.getRange(i + 1, 11).setValue(String(req.resolvidoEm));
          sheetPed.getRange(i + 1, 12).setValue(sessaoAdminPed.nome + ' (' + sessaoAdminPed.matricula + ')');
          if (req.senhaProvisoria !== undefined) sheetPed.getRange(i + 1, 13).setNumberFormat('@').setValue(String(req.senhaProvisoria));
          break;
        }
      }
      return createJsonResponse({ success: true, message: 'Status da solicitação atualizado para ' + novoStatus + '.' });
    }

    // 5. AÇÃO: ALTERAR_STATUS_USUARIO (Exclusivo ADMIN autenticado)
    if (action === 'ALTERAR_STATUS_USUARIO') {
      const sessaoAdminSt = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem ativar ou desativar servidores.');
      const sheet = ss.getSheetByName('Usuarios');
      if (!sheet) throw new Error("Aba 'Usuarios' não configurada.");

      const data = sheet.getDataRange().getValues();
      const idxMat = findColumnIndex(data[0], ['matricula', 'mat']);
      const idxAtivo = findColumnIndex(data[0], ['ativo', 'status', 'liberado']);
      if (idxMat === -1 || idxAtivo === -1) throw new Error("Colunas obrigatórias não encontradas.");

      const matInput = String(req.matricula || '').trim();
      let rowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        let cellMat = String(data[i][idxMat] == null ? '' : data[i][idxMat]).trim();
        if (cellMat.endsWith('.0')) cellMat = cellMat.slice(0, -2);
        if (norm(cellMat) === norm(matInput)) {
          rowIndex = i + 1;
          break;
        }
      }

      if (rowIndex === -1) throw new Error("Servidor não localizado na aba Usuarios.");
      const novoStatus = req.ativo === true || req.ativo === 'true';
      sheet.getRange(rowIndex, idxAtivo + 1).setValue(novoStatus);
      registrarLog(sessaoAdminSt.nome + ' (' + sessaoAdminSt.matricula + ')', 'ALTERAR_STATUS', matInput, (novoStatus ? 'Ativação' : 'Desativação') + ' do servidor matrícula ' + matInput);
      return createJsonResponse({ success: true, message: 'Status do servidor alterado para ' + (novoStatus ? 'ATIVO' : 'INATIVO') + '.' });
    }

    // 5B. AÇÃO: EXCLUIR_USUARIO (Recusar cadastro pendente / Remover servidor inativo — Exclusivo ADMIN autenticado)
    if (action === 'EXCLUIR_USUARIO') {
      const sessaoAdmin = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem recusar ou excluir cadastros de servidores.');

      const matInput = String(req.matricula || '').trim();
      if (!matInput) throw new Error('Informe a matrícula do servidor para recusa/exclusão.');
      if (norm(matInput) === '1001') {
        throw new Error('O administrador mestre (matrícula 1001) é protegido e não pode ser removido.');
      }

      const sheet = ss.getSheetByName('Usuarios');
      if (!sheet) throw new Error("Aba 'Usuarios' não configurada.");

      const motivo = String(req.motivo || 'Cadastro recusado pelo administrador').trim();
      const autor = sessaoAdmin.nome + ' (' + sessaoAdmin.matricula + ')';

      const data = sheet.getDataRange().getValues();
      const idxMat = findColumnIndex(data[0], ['matricula', 'mat']);
      const idxNome = findColumnIndex(data[0], ['nome', 'servidor', 'usuario']);
      if (idxMat === -1) throw new Error("Coluna 'Matricula' não encontrada na aba Usuarios.");

      let rowIndex = -1;
      let nomeRemovido = '';
      for (let i = data.length - 1; i >= 1; i--) {
        let cellMat = String(data[i][idxMat] == null ? '' : data[i][idxMat]).trim();
        if (cellMat.endsWith('.0')) cellMat = cellMat.slice(0, -2);
        if (norm(cellMat) === norm(matInput)) {
          rowIndex = i + 1;
          if (idxNome !== -1) nomeRemovido = String(data[i][idxNome] || '').trim();
          sheet.deleteRow(rowIndex);
          break;
        }
      }

      // Também marca eventual pedido pendente dessa matrícula como CANCELADO na aba PedidosAcesso
      const sheetPed = ss.getSheetByName('PedidosAcesso');
      if (sheetPed) {
        const dataPed = sheetPed.getDataRange().getValues();
        const dataHoraAtual = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm');
        for (let j = 1; j < dataPed.length; j++) {
          let rowMatPed = String(dataPed[j][2] || '').trim();
          if (rowMatPed.endsWith('.0')) rowMatPed = rowMatPed.slice(0, -2);
          const rowStatusPed = String(dataPed[j][9] || '').trim().toUpperCase();
          if (norm(rowMatPed) === norm(matInput) && rowStatusPed === 'PENDENTE') {
            sheetPed.getRange(j + 1, 10).setValue('CANCELADO');
            sheetPed.getRange(j + 1, 11).setValue(dataHoraAtual);
            sheetPed.getRange(j + 1, 12).setValue(autor);
          }
        }
      }

      registrarLog(
        autor,
        'RECUSAR_SERVIDOR',
        matInput,
        'Cadastro ' + (nomeRemovido ? 'de ' + nomeRemovido + ' ' : '') + '(Matrícula ' + matInput + ') recusado/removido. Motivo: ' + motivo
      );

      return createJsonResponse({
        success: true,
        removido: rowIndex !== -1,
        message: rowIndex !== -1
          ? 'Cadastro do servidor matrícula ' + matInput + ' recusado e removido da planilha.'
          : 'Matrícula ' + matInput + ' já não constava na aba Usuarios.'
      });
    }

    // 6. AÇÃO: SALVAR_MODELO (Exige sessão autenticada — edição de modelo institucional reservada a ADMIN)
    if (action === 'SALVAR_MODELO') {
      const sessaoMod = exigirSessao(req);
      const sheet = ss.getSheetByName('Modelos');
      if (!sheet) throw new Error("Aba 'Modelos' não encontrada.");

      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(function(h) { return String(h).trim(); });
      const payload = req.documento || {};
      const usuarioLogado = sessaoMod.nome + ' (' + sessaoMod.matricula + ')';

      let rowIndex = -1;
      if (payload.ID) {
        const idCol = headers.indexOf('ID');
        for (let i = 1; i < data.length; i++) {
          if (String(data[i][idCol]).trim() === String(payload.ID).trim()) {
            rowIndex = i + 1;
            break;
          }
        }
      }

      if (rowIndex !== -1) {
        headers.forEach(function(h, colIndex) {
          if (payload[h] !== undefined && h !== 'ID') {
            sheet.getRange(rowIndex, colIndex + 1).setValue(payload[h]);
          }
        });
        registrarLog(usuarioLogado, 'EDITAR_MODELO', payload.ID, 'Edição de ' + payload.TipoDocumento + ': ' + payload.Titulo);
        return createJsonResponse({ success: true, message: 'Modelo atualizado com sucesso.' });
      } else {
        let maiorId = 0;
        const idCol = headers.indexOf('ID') !== -1 ? headers.indexOf('ID') : 0;
        for (let i = 1; i < data.length; i++) {
          const match = String(data[i][idCol] || '').match(/MOD-(\\d+)/i);
          if (match) {
            const val = parseInt(match[1], 10);
            if (val > maiorId) maiorId = val;
          }
        }

        const novoID = 'MOD-' + ('000' + (maiorId + 1)).slice(-3);
        payload.ID = novoID;
        payload.Ativo = true;
        payload.UsoFrequente = 0;
        payload.Versao = '1.0';

        const newRow = headers.map(function(h) { return payload[h] !== undefined ? payload[h] : ''; });
        sheet.appendRow(newRow);

        registrarLog(usuarioLogado, 'CRIAR_MODELO', novoID, 'Criação de ' + payload.TipoDocumento + ': ' + payload.Titulo);
        return createJsonResponse({ success: true, message: 'Novo modelo cadastrado com sucesso.', novoID: novoID, idGerado: novoID });
      }
    }

    // 7. AÇÃO: GERAR_NUMERO (Blindado v5.0: Idempotência + Texto Puro '@' + Flush Atômico)
    if (action === 'GERAR_NUMERO') {
      let sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) {
        sheetNum = ss.insertSheet('Numeração');
        sheetNum.appendRow(['DataHora', 'TipoDocumento', 'Numero', 'Assunto', 'Servidor', 'Destinatario', 'Secretaria', 'Departamento', 'ProcessoSEI', 'Conteudo', 'UltimaEdicao', 'TotalEdicoes', 'MetadadosJSON']);
        sheetNum.getRange('A1:M1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const clientRequestId = req.clientRequestId ? String(req.clientRequestId).trim().slice(0, 80) : '';
      const scriptCache = CacheService.getScriptCache();

      // 1ª Barreira de Idempotência (CacheService): se o cliente retentou após timeout de rede, devolve o mesmo número já emitido
      if (clientRequestId) {
        try {
          const cachedReceipt = scriptCache.get('req_num_' + clientRequestId);
          if (cachedReceipt) {
            const parsedReceipt = JSON.parse(cachedReceipt);
            if (parsedReceipt && parsedReceipt.numeroGerado) {
              parsedReceipt.idempotente = true;
              return createJsonResponse(parsedReceipt);
            }
          }
        } catch (eCacheIdem) {}
      }

      const sessaoEmissor = exigirSessao(req);

      const rawTipo = req.tipoDocumento ? String(req.tipoDocumento).trim() : 'MEMORANDO';
      const tipoDoc = rawTipo.toUpperCase();
      const tipoNormalizado = normTipo(rawTipo);

      let reqSecretaria = req.secretaria ? String(req.secretaria).trim() : (sessaoEmissor.secretaria || 'Secretaria Municipal de Administração (SMA)');
      let reqDepartamento = req.departamento ? String(req.departamento).trim() : (sessaoEmissor.departamento || 'Departamento de Recursos Humanos (DRH)');
      // Autoria canônica derivada exclusivamente da sessão autenticada (impede falsificação de autoria)
      const reqServidor = sessaoEmissor.nome + ' (' + sessaoEmissor.matricula + ')';

      if (normTipo(sessaoEmissor.nivel) !== 'ADMIN') {
        if (!usuarioAutorizadoParaSecretaria(sessaoEmissor, reqSecretaria)) {
          throw new Error('Acesso negado: sua matrícula (' + sessaoEmissor.matricula + ') não possui autorização para emitir documentos pela pasta "' + reqSecretaria + '".');
        }
        if (usuarioRestritoADepartamento(sessaoEmissor)) {
          reqDepartamento = String(sessaoEmissor.departamento).trim();
        }
      }

      const reqSigla = extrairSiglaSecretaria(reqSecretaria);
      const tiposGlobaisAtivos = getConfigNumeracaoGlobal();
      const usarSequenciaGlobal =
        req.sequenciaGlobal === true ||
        req.sequenciaGlobal === 'true' ||
        tiposGlobaisAtivos.indexOf(tipoNormalizado) !== -1;
      const incluirSigla = !usarSequenciaGlobal && (req.incluirSigla === true || req.incluirSigla === 'true');

      const isTargetSEAD = reqSigla === 'SMA';

      const colsNum = garantirColunasNumeracao(sheetNum);
      const headers = colsNum.headers;
      const idxDataHora = colsNum.idxDataHora;
      const idxTipo = colsNum.idxTipo;
      const idxNumero = colsNum.idxNumero;
      const idxAssunto = colsNum.idxAssunto;
      const idxServidor = colsNum.idxServidor;
      const idxDestinatario = colsNum.idxDestinatario;
      const idxSecretaria = colsNum.idxSecretaria;
      const idxDepartamento = colsNum.idxDepartamento;
      const idxProcessoSei = colsNum.idxProcessoSei;
      const idxConteudo = colsNum.idxConteudo;
      const idxUltimaEdicao = colsNum.idxUltimaEdicao;
      const idxTotalEdicoes = colsNum.idxTotalEdicoes;
      const idxMetadados = colsNum.idxMetadados;

      const anoCorrente = Utilities.formatDate(new Date(), TZ, 'yyyy');
      const numRows = sheetNum.getLastRow();

      // 2ª Barreira de Idempotência (Planilha): varre as últimas 40 linhas procurando o mesmo clientRequestId em MetadadosJSON
      if (clientRequestId && numRows > 1 && idxMetadados !== -1) {
        const startScan = Math.max(2, numRows - 39);
        const scanCount = numRows - startScan + 1;
        const recentRows = sheetNum.getRange(startScan, 1, scanCount, Math.max(headers.length, 13)).getValues();
        for (let r = recentRows.length - 1; r >= 0; r--) {
          const metaStr = String(recentRows[r][idxMetadados] || '');
          if (metaStr && metaStr.indexOf(clientRequestId) !== -1) {
            const numExistente = textoNumero(recentRows[r][idxNumero !== -1 ? idxNumero : 2]);
            const respExistente = {
              success: true,
              idempotente: true,
              numeroGerado: numExistente,
              ano: anoCorrente,
              tipoDocumento: String(recentRows[r][idxTipo !== -1 ? idxTipo : 1] || tipoDoc),
              assunto: String(recentRows[r][idxAssunto !== -1 ? idxAssunto : 3] || ''),
              destinatario: String(recentRows[r][idxDestinatario !== -1 ? idxDestinatario : 5] || ''),
              secretaria: String(recentRows[r][idxSecretaria !== -1 ? idxSecretaria : 6] || reqSecretaria),
              departamento: String(recentRows[r][idxDepartamento !== -1 ? idxDepartamento : 7] || reqDepartamento),
              servidor: String(recentRows[r][idxServidor !== -1 ? idxServidor : 4] || reqServidor),
              dataHora: textoData(recentRows[r][idxDataHora !== -1 ? idxDataHora : 0]),
              incluirSigla: incluirSigla,
              sequenciaGlobal: usarSequenciaGlobal,
              processoSei: idxProcessoSei !== -1 ? String(recentRows[r][idxProcessoSei] || '') : '',
              conteudo: idxConteudo !== -1 ? String(recentRows[r][idxConteudo] || '') : '',
              conteudoGravado: idxConteudo !== -1 ? Boolean(String(recentRows[r][idxConteudo] || '').trim()) : false,
              metadadosJson: metaStr
            };
            return createJsonResponse(respExistente);
          }
        }
      }

      const colTipo = idxTipo !== -1 ? idxTipo + 1 : 2;
      const colNum = idxNumero !== -1 ? idxNumero + 1 : 3;
      const colSec = idxSecretaria !== -1 ? idxSecretaria + 1 : 7;

      let maiorSequencial = 0;
      if (numRows > 1) {
        const tiposRange = sheetNum.getRange(2, colTipo, numRows - 1, 1).getValues();
        const numerosRange = sheetNum.getRange(2, colNum, numRows - 1, 1).getValues();
        let secsRange = null;
        if (sheetNum.getLastColumn() >= colSec) {
          secsRange = sheetNum.getRange(2, colSec, numRows - 1, 1).getValues();
        }

        for (let i = 0; i < tiposRange.length; i++) {
          const tRow = tiposRange[i][0];
          const nRow = numerosRange[i][0];
          const sRow = secsRange ? String(secsRange[i][0] || '').trim() : '';
          if (!tRow || !nRow) continue;

          if (!usarSequenciaGlobal) {
            const rowIsSEAD = !sRow || mesmaSecretaria(sRow, 'SMA');
            const matchSec = isTargetSEAD ? rowIsSEAD : mesmaSecretaria(sRow, reqSecretaria);
            if (!matchSec) continue;
          }

          if (normTipo(tRow) === tipoNormalizado) {
            let seq = 0;
            let anoDoc = anoCorrente;

            if (nRow instanceof Date) {
              seq = nRow.getDate() === 1 ? nRow.getMonth() + 1 : nRow.getDate();
              anoDoc = String(nRow.getFullYear());
            } else {
              const strNum = String(nRow).trim();
              const match = strNum.match(/^(\\d+)[\\/-](\\d{4})/);
              if (match && match[1]) {
                seq = parseInt(match[1], 10);
                anoDoc = match[2];
              } else {
                const matchSimples = strNum.match(/^(\\d+)/);
                if (matchSimples) seq = parseInt(matchSimples[1], 10);
              }
            }

            if (anoDoc === anoCorrente && seq > maiorSequencial) {
              maiorSequencial = seq;
            }
          }
        }
      }

      const proximoSequencial = maiorSequencial + 1;
      const numeroFormatado = pad3(proximoSequencial);
      const novoNumero = incluirSigla
        ? numeroFormatado + '/' + anoCorrente + ' - ' + reqSigla
        : numeroFormatado + '/' + anoCorrente;

      const dataHoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const assuntoFinal = req.assunto ? String(req.assunto).trim() : 'Sem assunto informado';
      const destinatarioFinal = req.destinatario ? String(req.destinatario).trim() : 'Administração Geral';
      const processoSeiFinal = req.processoSei ? String(req.processoSei).trim().toUpperCase() : '';
      const conteudoOriginalCompleto = req.conteudo ? String(req.conteudo) : '';

      // Anexa _clientRequestId e _conteudoHash nos metadados para rastreabilidade e idempotência durável
      let metadadosObj = {};
      if (req.metadadosJson) {
        try {
          metadadosObj = typeof req.metadadosJson === 'string' ? JSON.parse(req.metadadosJson) : req.metadadosJson;
          if (!metadadosObj || typeof metadadosObj !== 'object') metadadosObj = {};
        } catch (eMetaParse) {
          metadadosObj = {};
        }
      }
      if (clientRequestId) metadadosObj._clientRequestId = clientRequestId;
      if (req.conteudoHash) metadadosObj._conteudoHash = String(req.conteudoHash).slice(0, 32);
      // Carimbo imutável de autoria original no servidor (não pode ser falsificado pelo cliente)
      metadadosObj.elaboradoPor = sessaoEmissor.nome;
      metadadosObj.elaboradoPorMatricula = String(sessaoEmissor.matricula).replace(/\\D+/g, '').trim();
      metadadosObj._elaboradoPorOriginal = sessaoEmissor.nome;
      metadadosObj._elaboradoPorMatriculaOriginal = String(sessaoEmissor.matricula).replace(/\\D+/g, '').trim();
      metadadosObj._criadoEmOriginal = dataHoraIso;
      const metadadosCompleto = Object.keys(metadadosObj).length > 0
        ? JSON.stringify(metadadosObj)
        : (req.metadadosJson ? String(req.metadadosJson) : '');

      // Particionamento automático (49.900 chars) para documentos extensos sem perda de texto
      const chavePartesGen = gerarChaveDocPartes(tipoDoc, novoNumero, reqSecretaria);
      const conteudoCelula = conteudoOriginalCompleto
        ? prepararTextoComPartes(ss, chavePartesGen, 'CONTEUDO', conteudoOriginalCompleto)
        : '';
      const metadadosCelula = metadadosCompleto
        ? prepararTextoComPartes(ss, chavePartesGen, 'METADADOS', metadadosCompleto)
        : '';
      const conteudoFinal = conteudoOriginalCompleto;
      const metadadosFinal = metadadosCompleto;

      const totalColunas = Math.max(headers.length, 13);
      const rowToAppend = new Array(totalColunas).fill('');

      rowToAppend[idxDataHora !== -1 ? idxDataHora : 0] = dataHoraIso;
      rowToAppend[idxTipo !== -1 ? idxTipo : 1] = tipoDoc;
      rowToAppend[idxNumero !== -1 ? idxNumero : 2] = novoNumero;
      rowToAppend[idxAssunto !== -1 ? idxAssunto : 3] = assuntoFinal;
      rowToAppend[idxServidor !== -1 ? idxServidor : 4] = reqServidor;
      rowToAppend[idxDestinatario !== -1 ? idxDestinatario : 5] = destinatarioFinal;
      rowToAppend[idxSecretaria !== -1 ? idxSecretaria : 6] = reqSecretaria;
      rowToAppend[idxDepartamento !== -1 ? idxDepartamento : 7] = reqDepartamento;
      if (idxProcessoSei !== -1 && processoSeiFinal) rowToAppend[idxProcessoSei] = processoSeiFinal;
      if (idxConteudo !== -1 && conteudoCelula) rowToAppend[idxConteudo] = conteudoCelula;
      if (idxUltimaEdicao !== -1) rowToAppend[idxUltimaEdicao] = '';
      if (idxTotalEdicoes !== -1) rowToAppend[idxTotalEdicoes] = 0;
      if (idxMetadados !== -1 && metadadosCelula) rowToAppend[idxMetadados] = metadadosCelula;

      // Grava na próxima linha formatando como texto puro ('@') ANTES do setValues para evitar conversão em data ou fórmula (#ERROR!)
      const novaLinha = sheetNum.getLastRow() + 1;
      const targetRange = sheetNum.getRange(novaLinha, 1, 1, totalColunas);
      targetRange.setNumberFormat('@');
      targetRange.setValues([rowToAppend]);
      if (idxTotalEdicoes !== -1) {
        sheetNum.getRange(novaLinha, idxTotalEdicoes + 1).setNumberFormat('0').setValue(0);
      }
      // Flush obrigatório antes de liberar o LockService: garante que o próximo servidor enxergue este número imediatamente
      SpreadsheetApp.flush();

      const detalhesLog = 'Emitiu ' + tipoDoc + ' nº ' + novoNumero + (usarSequenciaGlobal ? ' [Global Municipal]' : '') + ' | Pasta: ' + reqSecretaria + ' (' + reqDepartamento + ') | Dest: ' + destinatarioFinal + ' | Assunto: ' + assuntoFinal;
      registrarLog(reqServidor, 'GERAR_NUMERO', novoNumero, detalhesLog);

      const responsePayload = {
        success: true,
        numeroGerado: novoNumero,
        sequencial: proximoSequencial,
        ano: anoCorrente,
        tipoDocumento: tipoDoc,
        assunto: assuntoFinal,
        destinatario: destinatarioFinal,
        secretaria: reqSecretaria,
        departamento: reqDepartamento,
        servidor: reqServidor,
        dataHora: dataHoraIso,
        incluirSigla: incluirSigla,
        sequenciaGlobal: usarSequenciaGlobal,
        processoSei: processoSeiFinal,
        conteudo: conteudoFinal,
        conteudoGravado: Boolean(conteudoFinal),
        conteudoLength: conteudoFinal.length,
        metadadosJson: metadadosFinal
      };

      if (clientRequestId) {
        try {
          // Armazena recibo de idempotência por 15 minutos no cache do script (sem corpo extenso para caber com folga no limite de 100KB do CacheService)
          const cacheReceipt = Object.assign({}, responsePayload, { conteudo: '' });
          scriptCache.put('req_num_' + clientRequestId, JSON.stringify(cacheReceipt), 900);
        } catch (eCachePut) {}
      }

      return createJsonResponse(responsePayload);
    }

    // 7A. AÇÃO: CATALOGAR_DOCUMENTO (Catalogação em Nuvem de Documentos Importados/OCR mantendo Numeração Original)
    if (action === 'CATALOGAR_DOCUMENTO') {
      const sessaoCat = req.token ? validarSessao(req.token) : null;
      if (!sessaoCat) {
        throw new Error('Sessão inválida ou expirada. Faça login novamente para catalogar documentos no Livro de Numeração.');
      }

      let sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) {
        sheetNum = ss.insertSheet('Numeração');
        sheetNum.appendRow(['DataHora', 'TipoDocumento', 'Numero', 'Assunto', 'Servidor', 'Destinatario', 'Secretaria', 'Departamento', 'ProcessoSEI', 'Conteudo', 'UltimaEdicao', 'TotalEdicoes', 'MetadadosJSON']);
        sheetNum.getRange('A1:M1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const numeroOriginal = String(req.numeroOriginal || req.numero || '').trim().slice(0, 80);
      if (!numeroOriginal) {
        throw new Error('Número original do documento é obrigatório para catalogação direta.');
      }

      const rawTipo = req.tipoDocumento ? String(req.tipoDocumento).trim() : 'DOCUMENTO';
      const tipoDoc = rawTipo.toUpperCase();
      const tipoNormalizado = normTipo(rawTipo);

      let reqSecretaria = req.secretaria ? String(req.secretaria).trim() : (sessaoCat.secretaria || 'Secretaria Municipal de Administração (SMA)');
      let reqDepartamento = req.departamento ? String(req.departamento).trim() : (sessaoCat.departamento || 'Geral');
      const reqServidor = sessaoCat.nome + ' (' + sessaoCat.matricula + ')';

      if (normTipo(sessaoCat.nivel) !== 'ADMIN') {
        if (!usuarioAutorizadoParaSecretaria(sessaoCat, reqSecretaria)) {
          throw new Error('Acesso negado: sua matrícula (' + sessaoCat.matricula + ') não possui autorização para catalogar documentos na pasta "' + reqSecretaria + '".');
        }
        if (usuarioRestritoADepartamento(sessaoCat)) {
          reqDepartamento = String(sessaoCat.departamento).trim();
        }
      }

      const colsCat = garantirColunasNumeracao(sheetNum);
      const headers = colsCat.headers;
      const idxDataHora = colsCat.idxDataHora;
      const idxTipo = colsCat.idxTipo;
      const idxNumero = colsCat.idxNumero;
      const idxAssunto = colsCat.idxAssunto;
      const idxServidor = colsCat.idxServidor;
      const idxDestinatario = colsCat.idxDestinatario;
      const idxSecretaria = colsCat.idxSecretaria;
      const idxDepartamento = colsCat.idxDepartamento;
      const idxProcessoSei = colsCat.idxProcessoSei;
      const idxConteudo = colsCat.idxConteudo;
      const idxUltimaEdicao = colsCat.idxUltimaEdicao;
      const idxTotalEdicoes = colsCat.idxTotalEdicoes;
      const idxMetadados = colsCat.idxMetadados;

      const dataHoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const dataHoraRegistro = (req.dataHoraOriginal && String(req.dataHoraOriginal).trim().length >= 8)
        ? String(req.dataHoraOriginal).trim().slice(0, 40)
        : dataHoraIso;
      const assuntoFinal = req.assunto ? String(req.assunto).trim().slice(0, 500) : 'Documento catalogado via importação';
      const destinatarioFinal = req.destinatario ? String(req.destinatario).trim().slice(0, 300) : 'Administração Geral';
      const processoSeiFinal = req.processoSei ? String(req.processoSei).trim().toUpperCase() : '';
      const conteudoFinal = req.conteudo ? String(req.conteudo) : '';
      const metadadosFinal = req.metadadosJson
        ? (typeof req.metadadosJson === 'string' ? req.metadadosJson : JSON.stringify(req.metadadosJson))
        : '';
      const chavePartesCat = gerarChaveDocPartes(tipoDoc, numeroOriginal, reqSecretaria);

      const colTipo = idxTipo !== -1 ? idxTipo : 1;
      const colNum = idxNumero !== -1 ? idxNumero : 2;
      const colSec = idxSecretaria;
      const allData = sheetNum.getDataRange().getValues();
      let existingRowIdx = -1;
      const numAlvoCmp = normalizarNumeroComparacaoGas(numeroOriginal);
      const reqSiglaCat = extrairSiglaSecretariaEstrita(reqSecretaria);

      const dataHoraOriginalAlvo = String(req.dataHoraOriginal || '').trim().slice(0, 19);
      let fallbackRowIdx = -1;
      for (let r = allData.length - 1; r >= 1; r--) {
        const rowNumCmp = normalizarNumeroComparacaoGas(textoNumero(allData[r][colNum]));
        if (rowNumCmp.sufixo !== numAlvoCmp.sufixo) continue;
        const numOk = rowNumCmp.full === numAlvoCmp.full;
        if (!numOk) continue;

        const rowTipo = normTipo(allData[r][colTipo] || '');
        if (rowTipo !== tipoNormalizado) continue;

        const rowSec = String(allData[r][colSec] || '').trim();
        const rowSigla = extrairSiglaSecretariaEstrita(rowSec);
        const sameSec = Boolean((rowSigla && reqSiglaCat && rowSigla === reqSiglaCat) || (!rowSigla && !reqSiglaCat));
        if (!sameSec) continue;

        const rowDt = String(allData[r][idxDataHora !== -1 ? idxDataHora : 0] || '').trim().slice(0, 19);
        if (dataHoraOriginalAlvo && rowDt && rowDt === dataHoraOriginalAlvo) {
          existingRowIdx = r;
          break;
        }
        if (fallbackRowIdx === -1) {
          fallbackRowIdx = r;
        }
      }
      if (existingRowIdx === -1) existingRowIdx = fallbackRowIdx;

      if (existingRowIdx !== -1) {
        const conteudoExistente = idxConteudo !== -1 ? String(allData[existingRowIdx][idxConteudo] || '').trim() : '';
        const metadadosExistente = idxMetadados !== -1 ? String(allData[existingRowIdx][idxMetadados] || '').trim() : '';
        const seiExistente = idxProcessoSei !== -1 ? String(allData[existingRowIdx][idxProcessoSei] || '').trim() : '';

        if (req.apenasEnriquecerAusentes) {
          let camposAtualizados = [];
          if (!conteudoExistente && conteudoFinal) {
            gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxConteudo + 1, conteudoFinal);
            camposAtualizados.push('Conteudo');
          }
          if (!seiExistente && processoSeiFinal) {
            gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxProcessoSei + 1, processoSeiFinal);
            camposAtualizados.push('ProcessoSEI');
          }
          if (!metadadosExistente && metadadosFinal) {
            gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxMetadados + 1, metadadosFinal);
            camposAtualizados.push('MetadadosJSON');
          }
          if (camposAtualizados.length > 0) {
            gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxUltimaEdicao + 1, dataHoraIso);
            SpreadsheetApp.flush();
            const detalhesSync = 'Sincronizou campos ausentes (' + camposAtualizados.join(', ') + ') em ' + tipoDoc + ' nº ' + numeroOriginal + ' | Pasta: ' + reqSecretaria;
            registrarLog(reqServidor, 'CATALOGAR_DOCUMENTO', numeroOriginal, detalhesSync);
          }
          return createJsonResponse({
            success: true,
            atualizadoExistente: true,
            jaCompleto: camposAtualizados.length === 0,
            camposAtualizados: camposAtualizados,
            numeroCatalogado: numeroOriginal,
            tipoDocumento: tipoDoc,
            assunto: assuntoFinal,
            destinatario: destinatarioFinal,
            secretaria: reqSecretaria,
            departamento: reqDepartamento,
            servidor: reqServidor,
            dataHora: dataHoraRegistro,
            processoSei: processoSeiFinal || seiExistente,
            conteudo: conteudoFinal || conteudoExistente,
            conteudoGravado: Boolean(conteudoFinal || conteudoExistente),
            metadadosJson: metadadosFinal || metadadosExistente
          });
        }

        if (conteudoExistente && !req.sobrescreverSeExistir) {
          throw new Error('Já existe um registro catalogado para ' + tipoDoc + ' nº ' + numeroOriginal + ' nesta Secretaria com conteúdo salvo.');
        }
        // Enriquece registro legado (que existia sem corpo integral) com conteúdo e metadados completos em texto puro '@' + particionamento automático
        if (conteudoFinal) {
          const contCelCat = prepararTextoComPartes(ss, chavePartesCat, 'CONTEUDO', conteudoFinal);
          gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxConteudo + 1, contCelCat);
        }
        if (processoSeiFinal && !seiExistente) {
          gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxProcessoSei + 1, processoSeiFinal);
        }
        if (metadadosFinal) {
          const metaCelCat = prepararTextoComPartes(ss, chavePartesCat, 'METADADOS', metadadosFinal);
          gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxMetadados + 1, metaCelCat);
        }
        gravarCelulaTextoSeguro(sheetNum, existingRowIdx + 1, idxUltimaEdicao + 1, dataHoraIso);
        SpreadsheetApp.flush();

        const detalhesEnriq = 'Enriqueceu registro existente ' + tipoDoc + ' nº ' + numeroOriginal + ' via Importação/OCR | Pasta: ' + reqSecretaria + ' | Conteúdo: ' + conteudoFinal.length + ' chars';
        registrarLog(reqServidor, 'CATALOGAR_DOCUMENTO', numeroOriginal, detalhesEnriq);

        return createJsonResponse({
          success: true,
          atualizadoExistente: true,
          numeroCatalogado: numeroOriginal,
          tipoDocumento: tipoDoc,
          assunto: assuntoFinal,
          destinatario: destinatarioFinal,
          secretaria: reqSecretaria,
          departamento: reqDepartamento,
          servidor: reqServidor,
          dataHora: dataHoraRegistro,
          processoSei: processoSeiFinal,
          conteudo: conteudoFinal,
          conteudoGravado: Boolean(conteudoFinal),
          metadadosJson: metadadosFinal
        });
      }

      const conteudoCelNovoCat = conteudoFinal ? prepararTextoComPartes(ss, chavePartesCat, 'CONTEUDO', conteudoFinal) : '';
      const metadadosCelNovoCat = metadadosFinal ? prepararTextoComPartes(ss, chavePartesCat, 'METADADOS', metadadosFinal) : '';

      const totalColunas = Math.max(headers.length, 13);
      const rowToAppend = new Array(totalColunas).fill('');
      rowToAppend[idxDataHora !== -1 ? idxDataHora : 0] = dataHoraRegistro;
      rowToAppend[colTipo] = tipoDoc;
      rowToAppend[colNum] = numeroOriginal;
      rowToAppend[idxAssunto !== -1 ? idxAssunto : 3] = assuntoFinal;
      rowToAppend[idxServidor !== -1 ? idxServidor : 4] = reqServidor;
      rowToAppend[idxDestinatario !== -1 ? idxDestinatario : 5] = destinatarioFinal;
      rowToAppend[idxSecretaria] = reqSecretaria;
      rowToAppend[idxDepartamento] = reqDepartamento;
      if (processoSeiFinal) rowToAppend[idxProcessoSei] = processoSeiFinal;
      if (conteudoCelNovoCat) rowToAppend[idxConteudo] = conteudoCelNovoCat;
      rowToAppend[idxUltimaEdicao] = '';
      rowToAppend[idxTotalEdicoes] = 0;
      if (metadadosCelNovoCat) rowToAppend[idxMetadados] = metadadosCelNovoCat;

      const novaLinhaCat = sheetNum.getLastRow() + 1;
      const rngCat = sheetNum.getRange(novaLinhaCat, 1, 1, totalColunas);
      rngCat.setNumberFormat('@');
      rngCat.setValues([rowToAppend]);
      sheetNum.getRange(novaLinhaCat, idxTotalEdicoes + 1).setNumberFormat('0').setValue(0);
      SpreadsheetApp.flush();

      const detalhesCat = 'Catalogou (Importação/OCR) ' + tipoDoc + ' nº ' + numeroOriginal + ' | Pasta: ' + reqSecretaria + ' (' + reqDepartamento + ') | Dest: ' + destinatarioFinal + ' | Assunto: ' + assuntoFinal;
      registrarLog(reqServidor, 'CATALOGAR_DOCUMENTO', numeroOriginal, detalhesCat);

      return createJsonResponse({
        success: true,
        atualizadoExistente: false,
        numeroCatalogado: numeroOriginal,
        tipoDocumento: tipoDoc,
        assunto: assuntoFinal,
        destinatario: destinatarioFinal,
        secretaria: reqSecretaria,
        departamento: reqDepartamento,
        servidor: reqServidor,
        dataHora: dataHoraIso,
        processoSei: processoSeiFinal,
        conteudo: conteudoFinal,
        metadadosJson: metadadosFinal
      });
    }

    // 7B. AÇÃO: DEFINIR_MARCO_ZERO (Carga Inicial de Numeração em Implantação — Exclusivo ADMIN autenticado)
    if (action === 'DEFINIR_MARCO_ZERO') {
      const sessaoAdmin = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem registrar Marco Zero de numeração.');

      let sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) {
        sheetNum = ss.insertSheet('Numeração');
        sheetNum.appendRow(['DataHora', 'TipoDocumento', 'Numero', 'Assunto', 'Servidor', 'Destinatario', 'Secretaria', 'Departamento']);
        sheetNum.getRange('A1:H1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const rawTipo = req.tipoDocumento ? String(req.tipoDocumento).trim() : 'OFICIO';
      const tipoDoc = rawTipo.toUpperCase();
      const tipoNormalizado = normTipo(rawTipo);
      const ultimoNum = parseInt(req.ultimoNumero, 10);
      if (isNaN(ultimoNum) || ultimoNum < 1) {
        throw new Error('Informe um número inteiro maior ou igual a 1 para o Marco Zero.');
      }

      const anoRef = (req.ano && /^\\d{4}$/.test(String(req.ano).trim()))
        ? String(req.ano).trim()
        : Utilities.formatDate(new Date(), TZ, 'yyyy');

      const reqSecretaria = req.secretaria ? String(req.secretaria).trim() : 'Gabinete do Prefeito';
      const reqDepartamento = req.departamento ? String(req.departamento).trim() : 'Gabinete';
      const reqServidor = sessaoAdmin.nome + ' (' + sessaoAdmin.matricula + ')';
      const reqSigla = extrairSiglaSecretaria(reqSecretaria);

      const tiposGlobaisAtivos = getConfigNumeracaoGlobal();
      const usarSequenciaGlobal =
        req.sequenciaGlobal === true ||
        req.sequenciaGlobal === 'true' ||
        tiposGlobaisAtivos.indexOf(tipoNormalizado) !== -1;
      const incluirSigla = !usarSequenciaGlobal && (req.incluirSigla === true || req.incluirSigla === 'true');
      const isTargetSEAD = reqSigla === 'SMA';

      const numRows = sheetNum.getLastRow();
      const numCols = Math.max(sheetNum.getLastColumn(), 8);
      let headers = sheetNum.getRange(1, 1, 1, numCols).getValues()[0].map(function(h) { return String(h).trim(); });

      const idxDataHora = findColumnIndex(headers, ['datahora', 'data_hora', 'data', 'hora']);
      const idxTipo = findColumnIndex(headers, ['tipodocumento', 'tipo_documento', 'tipo', 'documento']);
      const idxNumero = findColumnIndex(headers, ['numero', 'num', 'numeracao']);
      const idxAssunto = findColumnIndex(headers, ['assunto', 'ementa', 'titulo']);
      const idxServidor = findColumnIndex(headers, ['servidor', 'usuario', 'autor', 'responsavel']);
      const idxDestinatario = findColumnIndex(headers, ['destinatario', 'destino', 'orgao', 'para']);
      let idxSecretaria = findColumnIndex(headers, ['secretaria', 'secretariaorigem', 'lotacao', 'orgao']);
      let idxDepartamento = findColumnIndex(headers, ['departamento', 'depto', 'divisao', 'setorinterno', 'setor']);

      if (idxSecretaria === -1) {
        const colNovaSec = sheetNum.getLastColumn() + 1;
        sheetNum.getRange(1, colNovaSec).setValue('Secretaria').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        idxSecretaria = colNovaSec - 1;
      }
      if (idxDepartamento === -1) {
        const colNovaDep = sheetNum.getLastColumn() + 1;
        sheetNum.getRange(1, colNovaDep).setValue('Departamento').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        idxDepartamento = colNovaDep - 1;
      }
      headers = sheetNum.getRange(1, 1, 1, sheetNum.getLastColumn()).getValues()[0].map(function(h) { return String(h).trim(); });

      const colTipo = idxTipo !== -1 ? idxTipo + 1 : 2;
      const colNum = idxNumero !== -1 ? idxNumero + 1 : 3;
      const colSec = idxSecretaria + 1;

      let maiorSequencial = 0;
      if (numRows > 1) {
        const tiposRange = sheetNum.getRange(2, colTipo, numRows - 1, 1).getValues();
        const numerosRange = sheetNum.getRange(2, colNum, numRows - 1, 1).getValues();
        const secsRange = sheetNum.getLastColumn() >= colSec
          ? sheetNum.getRange(2, colSec, numRows - 1, 1).getValues()
          : null;

        for (let i = 0; i < tiposRange.length; i++) {
          const tRow = tiposRange[i][0];
          const nRow = numerosRange[i][0];
          const sRow = secsRange ? String(secsRange[i][0] || '').trim() : '';
          if (!tRow || !nRow) continue;

          if (!usarSequenciaGlobal) {
            const rowIsSEAD = !sRow || mesmaSecretaria(sRow, 'SMA');
            const matchSec = isTargetSEAD ? rowIsSEAD : mesmaSecretaria(sRow, reqSecretaria);
            if (!matchSec) continue;
          }

          if (normTipo(tRow) === tipoNormalizado) {
            let seq = 0;
            let anoDoc = anoRef;
            if (nRow instanceof Date) {
              seq = nRow.getDate() === 1 ? nRow.getMonth() + 1 : nRow.getDate();
              anoDoc = String(nRow.getFullYear());
            } else {
              const strNum = String(nRow).trim();
              const match = strNum.match(/^(\\d+)[\\/-](\\d{4})/);
              if (match && match[1]) {
                seq = parseInt(match[1], 10);
                anoDoc = match[2];
              }
            }
            if (anoDoc === anoRef && seq > maiorSequencial) maiorSequencial = seq;
          }
        }
      }

      if (ultimoNum <= maiorSequencial) {
        throw new Error('O número informado (' + pad3(ultimoNum) + '/' + anoRef + ') não pode ser menor ou igual ao maior número já registrado (' + pad3(maiorSequencial) + '/' + anoRef + ').');
      }

      const numeroMarcoZero = incluirSigla
        ? pad3(ultimoNum) + '/' + anoRef + ' - ' + reqSigla
        : pad3(ultimoNum) + '/' + anoRef;
      const proximoNumero = incluirSigla
        ? pad3(ultimoNum + 1) + '/' + anoRef + ' - ' + reqSigla
        : pad3(ultimoNum + 1) + '/' + anoRef;

      const obs = req.observacao ? String(req.observacao).trim() : 'Último número emitido no livro anterior';
      const assuntoFinal = '[MARCO ZERO DE IMPLANTAÇÃO] ' + obs;
      const dataHoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");

      const totalColunas = Math.max(headers.length, 8);
      const rowToAppend = new Array(totalColunas).fill('');
      rowToAppend[idxDataHora !== -1 ? idxDataHora : 0] = dataHoraIso;
      rowToAppend[idxTipo !== -1 ? idxTipo : 1] = tipoDoc;
      rowToAppend[idxNumero !== -1 ? idxNumero : 2] = numeroMarcoZero;
      rowToAppend[idxAssunto !== -1 ? idxAssunto : 3] = assuntoFinal;
      rowToAppend[idxServidor !== -1 ? idxServidor : 4] = reqServidor;
      rowToAppend[idxDestinatario !== -1 ? idxDestinatario : 5] = 'Livro Anterior / Carga Inicial';
      rowToAppend[idxSecretaria !== -1 ? idxSecretaria : 6] = reqSecretaria;
      rowToAppend[idxDepartamento !== -1 ? idxDepartamento : 7] = reqDepartamento;

      sheetNum.appendRow(rowToAppend);
      const ultimaLinha = sheetNum.getLastRow();
      sheetNum.getRange(ultimaLinha, (idxNumero !== -1 ? idxNumero + 1 : 3)).setNumberFormat('@').setValue(numeroMarcoZero);

      registrarLog(
        reqServidor,
        'DEFINIR_MARCO_ZERO',
        numeroMarcoZero,
        'Marco Zero definido para ' + tipoDoc + ' em ' + reqSecretaria + (usarSequenciaGlobal ? ' [Global Municipal]' : '') + '. Próximo nº oficial: ' + proximoNumero
      );

      return createJsonResponse({
        success: true,
        numeroMarcoZero: numeroMarcoZero,
        proximoNumero: proximoNumero,
        tipoDocumento: tipoDoc,
        secretaria: reqSecretaria,
        departamento: reqDepartamento,
        assunto: assuntoFinal,
        dataHora: dataHoraIso,
        sequenciaGlobal: usarSequenciaGlobal
      });
    }

    // 7C. AÇÃO: SALVAR_CONFIG_NUMERACAO (Regras de Sequência Global Municipal — Exclusivo ADMIN autenticado)
    if (action === 'SALVAR_CONFIG_NUMERACAO') {
      const sessaoAdmin = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem alterar regras globais de numeração.');

      const tiposSalvos = salvarConfigNumeracaoGlobal(req.tiposSequenciaGlobal);
      const autor = sessaoAdmin.nome + ' (' + sessaoAdmin.matricula + ')';
      registrarLog(autor, 'CONFIG_NUMERACAO', 'GLOBAL', 'Tipos em sequência global municipal: ' + (tiposSalvos.length ? tiposSalvos.join(', ') : 'Nenhum (todos por Secretaria)'));

      return createJsonResponse({
        success: true,
        configNumeracao: {
          tiposSequenciaGlobal: tiposSalvos
        }
      });
    }

    // 7D. AÇÃO: EXCLUIR_NUMERACAO (Higienização / Exclusão definitiva unitária ou em lote — Exclusivo ADMIN autenticado)
    if (action === 'EXCLUIR_NUMERACAO') {
      const sessaoAdmin = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem excluir registros da aba Numeração.');

      const sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) throw new Error("Aba 'Numeração' não encontrada na planilha.");

      const listaAlvos = Array.isArray(req.registros) && req.registros.length > 0
        ? req.registros
        : (req.numero ? [{
            numero: req.numero,
            tipoDocumento: req.tipoDocumento || '',
            secretaria: req.secretaria || '',
            dataHora: req.dataHora || ''
          }] : []);

      if (listaAlvos.length === 0) {
        throw new Error('Informe ao menos um registro de numeração para exclusão.');
      }

      const motivo = String(req.motivo || 'Higienização administrativa (teste/duplicidade)').trim();
      const autor = req.usuarioLogado || (sessaoAdmin ? sessaoAdmin.nome : 'Administrador');

      const data = sheetNum.getDataRange().getValues();
      const headers = data[0] ? data[0].map(function(h) { return String(h).trim(); }) : [];
      const idxData = findColumnIndex(headers, ['datahora', 'data']);
      const idxTipo = findColumnIndex(headers, ['tipodocumento', 'tipodoc', 'tipo']);
      const idxNum = findColumnIndex(headers, ['numero', 'num', 'nº']);
      const idxSec = findColumnIndex(headers, ['secretaria', 'orgao', 'pasta']);

      const colData = idxData !== -1 ? idxData : 0;
      const colTipo = idxTipo !== -1 ? idxTipo : 1;
      const colNum = idxNum !== -1 ? idxNum : 2;
      const colSec = idxSec !== -1 ? idxSec : 6;

      let removidos = 0;
      const numerosRemovidos = [];
      const alvosPendentes = listaAlvos.slice();

      for (let r = data.length - 1; r >= 1; r--) {
        if (alvosPendentes.length === 0) break;
        const rowNum = textoNumero(data[r][colNum]);
        const rowTipo = normTipo(data[r][colTipo] || '');
        const rowSec = extrairSiglaSecretaria(data[r][colSec] || '');
        const rowDataRaw = data[r][colData];
        const rowDataStr = rowDataRaw instanceof Date
          ? Utilities.formatDate(rowDataRaw, TZ, 'dd/MM/yyyy HH:mm')
          : String(rowDataRaw || '').trim();

        let matchedIdx = -1;
        for (let k = 0; k < alvosPendentes.length; k++) {
          const alvo = alvosPendentes[k];
          const alvoNum = String(alvo.numero || '').trim();
          const alvoTipo = normTipo(alvo.tipoDocumento || '');
          const alvoSec = alvo.secretaria ? extrairSiglaSecretaria(alvo.secretaria) : '';
          const alvoData = String(alvo.dataHora || '').trim();

          if (rowNum !== alvoNum) continue;
          if (alvoTipo && rowTipo && rowTipo !== alvoTipo) continue;
          if (alvoSec && rowSec && rowSec !== alvoSec) continue;
          if (alvoData && rowDataStr && alvoData !== rowDataStr && alvosPendentes.length === 1) {
            // tolera diferença de formato ISO vs dd/MM/yyyy HH:mm
          }
          matchedIdx = k;
          break;
        }

        if (matchedIdx !== -1) {
          sheetNum.deleteRow(r + 1);
          removidos++;
          numerosRemovidos.push((rowTipo ? rowTipo + ' ' : '') + rowNum);
          alvosPendentes.splice(matchedIdx, 1);
        }
      }

      registrarLog(
        autor,
        'EXCLUIR_NUMERACAO',
        numerosRemovidos.slice(0, 5).join(', ') + (numerosRemovidos.length > 5 ? ' (+' + (numerosRemovidos.length - 5) + ')' : ''),
        'Higienização: ' + removidos + ' registro(s) excluído(s). Motivo: ' + motivo
      );

      return createJsonResponse({
        success: true,
        removidos: removidos,
        numerosRemovidos: numerosRemovidos
      });
    }

    // 7E. AÇÃO: ANULAR_NUMERACAO (Mantém número reservado no protocolo com marcação [ANULADO] — Exclusivo ADMIN autenticado)
    if (action === 'ANULAR_NUMERACAO') {
      const sessaoAdmin = exigirAdmin(req, 'Acesso negado: apenas Administradores autenticados podem anular números oficiais.');

      const sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) throw new Error("Aba 'Numeração' não encontrada na planilha.");

      const alvoNum = String(req.numero || '').trim();
      const alvoTipo = normTipo(req.tipoDocumento || '');
      const alvoSec = req.secretaria ? extrairSiglaSecretaria(req.secretaria) : '';
      const motivo = String(req.motivo || 'Cancelado administrativamente').trim();
      const autor = sessaoAdmin.nome + ' (' + sessaoAdmin.matricula + ')';

      if (!alvoNum) throw new Error('Número do documento é obrigatório para anulação.');

      const data = sheetNum.getDataRange().getValues();
      const headers = data[0] ? data[0].map(function(h) { return String(h).trim(); }) : [];
      const idxTipo = findColumnIndex(headers, ['tipodocumento', 'tipodoc', 'tipo']);
      const idxNum = findColumnIndex(headers, ['numero', 'num', 'nº']);
      const idxAssunto = findColumnIndex(headers, ['assunto', 'objeto', 'descricao']);
      const idxSec = findColumnIndex(headers, ['secretaria', 'orgao', 'pasta']);

      const colTipo = idxTipo !== -1 ? idxTipo : 1;
      const colNum = idxNum !== -1 ? idxNum : 2;
      const colAssunto = idxAssunto !== -1 ? idxAssunto : 3;
      const colSec = idxSec !== -1 ? idxSec : 6;

      let atualizado = false;
      let novoAssunto = '';
      for (let r = data.length - 1; r >= 1; r--) {
        const rowNum = textoNumero(data[r][colNum]);
        const rowTipo = normTipo(data[r][colTipo] || '');
        const rowSec = extrairSiglaSecretaria(data[r][colSec] || '');

        if (rowNum !== alvoNum) continue;
        if (alvoTipo && rowTipo && rowTipo !== alvoTipo) continue;
        if (alvoSec && rowSec && rowSec !== alvoSec) continue;

        const assuntoAtual = String(data[r][colAssunto] || '').trim();
        const assuntoSemPrefixo = assuntoAtual.replace(/^\\[ANULADO[^\\]]*\\]\\s*/i, '');
        novoAssunto = '[ANULADO - ' + motivo + '] ' + assuntoSemPrefixo;
        sheetNum.getRange(r + 1, colAssunto + 1).setValue(novoAssunto);
        atualizado = true;
        break;
      }

      if (!atualizado) {
        throw new Error('Registro não encontrado na aba Numeração para anulação.');
      }

      registrarLog(
        autor,
        'ANULAR_NUMERACAO',
        (alvoTipo ? alvoTipo + ' ' : '') + alvoNum,
        'Número anulado (mantido no protocolo). Motivo: ' + motivo
      );

      return createJsonResponse({
        success: true,
        numero: alvoNum,
        novoAssunto: novoAssunto
      });
    }

    // 7F. AÇÃO: EDITAR_DOCUMENTO (Sessão obrigatória + Autoria Imutável + Trava Otimista + Backup Versionado em Historico_Versoes)
    if (action === 'EDITAR_DOCUMENTO') {
      const sessaoEd = exigirSessao(req);
      const sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
      if (!sheetNum) throw new Error("Aba 'Numeração' não encontrada na planilha.");

      const alvoNum = String(req.numero || '').trim();
      const alvoTipo = normTipo(req.tipoDocumento || '');
      if (!alvoNum) throw new Error('Número do documento é obrigatório para edição.');

      // Identidade derivada exclusivamente da sessão verificada no servidor
      const autorNome = String(sessaoEd.nome || '').trim();
      const autorMat = String(sessaoEd.matricula || '').replace(/\\D+/g, '').trim();
      const autorIdent = autorMat ? autorNome + ' (' + autorMat + ')' : (autorNome || 'Servidor Municipal');

      const novoAssunto = String(req.assunto || '').trim() || 'Sem assunto informado';
      const novoDestinatario = String(req.destinatario || '').trim() || 'Não informado';
      const novoDepartamento = String(req.departamento || '').trim();
      const novoProcessoSei = String(req.processoSei || '').trim().toUpperCase();
      const novoConteudo = req.conteudo !== undefined ? String(req.conteudo) : '';
      const novoMetadadosRaw = req.metadadosJson
        ? (typeof req.metadadosJson === 'string' ? req.metadadosJson : JSON.stringify(req.metadadosJson))
        : '';
      const motivoEdicao = String(req.motivo || 'Correção / atualização pelo criador').trim().slice(0, 300);
      const resumoAlteracoes = String(req.resumoAlteracoes || '').trim().slice(0, 500);

      const colsEd = garantirColunasNumeracao(sheetNum);
      const idxProcessoSei = colsEd.idxProcessoSei;
      const idxConteudo = colsEd.idxConteudo;
      const idxUltimaEdicao = colsEd.idxUltimaEdicao;
      const idxTotalEdicoes = colsEd.idxTotalEdicoes;
      const idxMetadados = colsEd.idxMetadados;

      const data = sheetNum.getDataRange().getValues();
      const colTipo = colsEd.idxTipo !== -1 ? colsEd.idxTipo : 1;
      const colNum = colsEd.idxNumero !== -1 ? colsEd.idxNumero : 2;
      const colAssunto = colsEd.idxAssunto !== -1 ? colsEd.idxAssunto : 3;
      const colServ = colsEd.idxServidor !== -1 ? colsEd.idxServidor : 4;
      const colDest = colsEd.idxDestinatario !== -1 ? colsEd.idxDestinatario : 5;
      const colSec = colsEd.idxSecretaria !== -1 ? colsEd.idxSecretaria : 6;
      const colDepto = colsEd.idxDepartamento !== -1 ? colsEd.idxDepartamento : 7;

      const normStrEd = function(s) {
        return String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().replace(/\\s+/g, ' ').trim();
      };

      const alvoNumCmp = normalizarNumeroComparacaoGas(alvoNum);
      const alvoSecEstrita = extrairSiglaSecretariaEstrita(req.secretaria || '');

      const colDataHoraEd = colsEd.idxDataHora !== -1 ? colsEd.idxDataHora : 0;
      const dataHoraOriginalAlvoEd = String(req.dataHoraOriginal || '').trim().slice(0, 19);
      let targetRowIdx = -1;
      let fallbackTargetRowIdx = -1;
      for (let r = data.length - 1; r >= 1; r--) {
        const rowNumCmp = normalizarNumeroComparacaoGas(textoNumero(data[r][colNum]));
        if (rowNumCmp.sufixo !== alvoNumCmp.sufixo) continue;
        const numMatch = rowNumCmp.full === alvoNumCmp.full;
        if (!numMatch) continue;

        const rowTipo = normTipo(data[r][colTipo] || '');
        if (alvoTipo && rowTipo && rowTipo !== alvoTipo) continue;

        const rowSecEstrita = extrairSiglaSecretariaEstrita(data[r][colSec] || '');
        if (alvoSecEstrita && rowSecEstrita && rowSecEstrita !== alvoSecEstrita) continue;

        const rowDt = String(data[r][colDataHoraEd] || '').trim().slice(0, 19);
        if (dataHoraOriginalAlvoEd && rowDt && rowDt === dataHoraOriginalAlvoEd) {
          targetRowIdx = r;
          break;
        }
        if (fallbackTargetRowIdx === -1) {
          fallbackTargetRowIdx = r;
        }
      }
      if (targetRowIdx === -1) targetRowIdx = fallbackTargetRowIdx;

      if (targetRowIdx === -1) {
        throw new Error('Registro não encontrado na aba Numeração para edição.');
      }

      const assuntoAnterior = String(data[targetRowIdx][colAssunto] || '').trim();
      if (/^\\[ANULADO/i.test(assuntoAnterior) || /^\\[MARCO ZERO/i.test(assuntoAnterior)) {
        throw new Error('Documentos anulados ou marcos zero não podem ser editados.');
      }

      const autorOriginalRaw = String(data[targetRowIdx][colServ] || '').trim();
      const matMatchOrig = autorOriginalRaw.match(/\\((?:Mat\\.?\\s*)?(\\d+)\\)/i);
      const origMat = matMatchOrig ? matMatchOrig[1] : '';
      const origNomeSemMat = normStrEd(autorOriginalRaw.replace(/\\([^)]*\\)/g, ''));
      const reqNomeSemMat = normStrEd(autorNome.replace(/\\([^)]*\\)/g, ''));

      let metaPrevObj = null;
      let ehSignatario = false;
      const metaPrevRaw = idxMetadados !== -1 ? String(data[targetRowIdx][idxMetadados] || '') : '';
      if (metaPrevRaw) {
        try {
          metaPrevObj = JSON.parse(metaPrevRaw);
          const sigMat = String((metaPrevObj && metaPrevObj.assinadoPorMatricula) || '').replace(/\\D+/g, '').trim();
          const sigNome = normStrEd((metaPrevObj && metaPrevObj.assinadoPor) || '');
          ehSignatario = Boolean((autorMat && sigMat && autorMat === sigMat) || (reqNomeSemMat && sigNome && reqNomeSemMat === sigNome));
        } catch (eMetaEd) {}
      }

      const ehCriador =
        (autorMat && origMat && autorMat === origMat) ||
        (reqNomeSemMat && origNomeSemMat && reqNomeSemMat === origNomeSemMat);
      const ehAdminEd = normTipo(sessaoEd.nivel) === 'ADMIN';

      if (!ehCriador && !ehSignatario && !ehAdminEd) {
        throw new Error('Acesso negado: apenas o criador original do documento (' + autorOriginalRaw + '), o signatário ou o Administrador pode editá-lo após o salvamento.');
      }

      const edicoesAnteriores = parseInt(data[targetRowIdx][idxTotalEdicoes], 10) || 0;

      // Trava Otimista de Concorrência: impede que duas abas/servidores sobrescrevam o trabalho um do outro
      if (req.expectedTotalEdicoes !== undefined && req.expectedTotalEdicoes !== null && req.expectedTotalEdicoes !== '') {
        const expectedEd = parseInt(req.expectedTotalEdicoes, 10);
        if (!isNaN(expectedEd) && expectedEd !== edicoesAnteriores) {
          return createJsonResponse({
            success: false,
            conflitoVersao: true,
            revisaoAtualNuvem: edicoesAnteriores,
            error: 'Conflito de edição detectado: este documento já foi salvo em uma versão mais recente (Edição #' + edicoesAnteriores + '). Atualize o livro/documento antes de salvar novamente para não perder alterações.'
          });
        }
      }

      const destAnterior = String(data[targetRowIdx][colDest] || '').trim();
      const seiAnterior = idxProcessoSei !== -1 ? String(data[targetRowIdx][idxProcessoSei] || '').trim() : '';
      const mapaPartesEd = carregarMapaPartes(ss);
      const conteudoAnterior = idxConteudo !== -1 ? remontarTextoComPartes(ss, data[targetRowIdx][idxConteudo], mapaPartesEd) : '';
      const metaPrevRemontado = remontarTextoComPartes(ss, metaPrevRaw, mapaPartesEd);
      const novoTotalEdicoes = edicoesAnteriores + 1;
      const dataEdicaoIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const tipoDocAtualEd = String(data[targetRowIdx][colTipo] || req.tipoDocumento || '').trim().toUpperCase();
      const secDocAtualEd = String(data[targetRowIdx][colSec] || req.secretaria || '').trim();

      // Backup Imutável na Nuvem ANTES de sobrescrever (nenhum texto anterior é perdido — com particionamento > 49.900 chars)
      registrarSnapshotVersaoAnterior(ss, {
        dataSnapshot: dataEdicaoIso,
        tipoDocumento: tipoDocAtualEd,
        numero: alvoNum,
        secretaria: secDocAtualEd,
        departamento: String(data[targetRowIdx][colDepto] || '').trim(),
        revisaoAnterior: edicoesAnteriores,
        autorOriginal: autorOriginalRaw,
        editadoPor: autorIdent,
        motivoEdicao: motivoEdicao,
        assuntoAnterior: assuntoAnterior,
        destinatarioAnterior: destAnterior,
        processoSeiAnterior: seiAnterior,
        conteudoAnterior: conteudoAnterior,
        metadadosAnterior: metaPrevRemontado
      });

      // Preserva campos imutáveis de autoria original dentro de MetadadosJSON
      let novoMetadados = novoMetadadosRaw;
      try {
        const nextMetaObj = novoMetadadosRaw ? JSON.parse(novoMetadadosRaw) : {};
        if (nextMetaObj && typeof nextMetaObj === 'object') {
          let metaPrevParsed = metaPrevObj;
          if (!metaPrevParsed && metaPrevRemontado) {
            try { metaPrevParsed = JSON.parse(metaPrevRemontado); } catch (eMP) {}
          }
          if (metaPrevParsed && typeof metaPrevParsed === 'object') {
            if (metaPrevParsed._elaboradoPorOriginal || metaPrevParsed.elaboradoPor) {
              nextMetaObj.elaboradoPor = metaPrevParsed._elaboradoPorOriginal || metaPrevParsed.elaboradoPor;
              nextMetaObj._elaboradoPorOriginal = metaPrevParsed._elaboradoPorOriginal || metaPrevParsed.elaboradoPor;
            }
            if (metaPrevParsed._elaboradoPorMatriculaOriginal || metaPrevParsed.elaboradoPorMatricula) {
              nextMetaObj.elaboradoPorMatricula = metaPrevParsed._elaboradoPorMatriculaOriginal || metaPrevParsed.elaboradoPorMatricula;
              nextMetaObj._elaboradoPorMatriculaOriginal = metaPrevParsed._elaboradoPorMatriculaOriginal || metaPrevParsed.elaboradoPorMatricula;
            }
            if (metaPrevParsed._clientRequestId) nextMetaObj._clientRequestId = metaPrevParsed._clientRequestId;
            if (metaPrevParsed._criadoEmOriginal) nextMetaObj._criadoEmOriginal = metaPrevParsed._criadoEmOriginal;
          } else if (autorOriginalRaw) {
            nextMetaObj.elaboradoPor = autorOriginalRaw.replace(/\\s*\\([^)]*\\)\\s*$/, '').trim();
            if (origMat) nextMetaObj.elaboradoPorMatricula = origMat;
          }
          nextMetaObj.ultimaEdicaoPor = autorIdent;
          nextMetaObj.ultimaEdicaoEm = dataEdicaoIso;
          novoMetadados = JSON.stringify(nextMetaObj);
        }
      } catch (eMetaMerge) {}

      const chavePartesEd = gerarChaveDocPartes(tipoDocAtualEd, alvoNum, secDocAtualEd);

      // Gravação segura em texto puro ('@') + particionamento automático (49.900 chars)
      gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, colAssunto + 1, novoAssunto);
      gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, colDest + 1, novoDestinatario);
      if (novoDepartamento && colDepto >= 0) {
        gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, colDepto + 1, novoDepartamento);
      }
      gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, idxProcessoSei + 1, novoProcessoSei);
      if (novoConteudo) {
        const conteudoCelEd = prepararTextoComPartes(ss, chavePartesEd, 'CONTEUDO', novoConteudo);
        gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, idxConteudo + 1, conteudoCelEd);
      }
      if (novoMetadados && idxMetadados !== -1) {
        const metadadosCelEd = prepararTextoComPartes(ss, chavePartesEd, 'METADADOS', novoMetadados);
        gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, idxMetadados + 1, metadadosCelEd);
      }
      gravarCelulaTextoSeguro(sheetNum, targetRowIdx + 1, idxUltimaEdicao + 1, dataEdicaoIso);
      sheetNum.getRange(targetRowIdx + 1, idxTotalEdicoes + 1).setNumberFormat('0').setValue(novoTotalEdicoes);
      SpreadsheetApp.flush();

      // Libera trava de presença ao concluir o salvamento
      try { CacheService.getScriptCache().remove('doc_edit_lock_' + chavePartesEd); } catch (eUnl) {}

      const papelEditor = ehCriador ? 'criador' : (ehSignatario ? 'signatário' : 'administrador');
      const diffAuto = resumoAlteracoes || (
        (assuntoAnterior !== novoAssunto ? 'Assunto: "' + assuntoAnterior + '" -> "' + novoAssunto + '"; ' : '') +
        (destAnterior !== novoDestinatario ? 'Destinatário: "' + destAnterior + '" -> "' + novoDestinatario + '"; ' : '') +
        (novoConteudo ? 'Conteúdo atualizado (' + novoConteudo.length + ' caracteres)' : 'Metadados atualizados')
      );
      const detalhesLog = 'Editou ' + (alvoTipo || 'DOCUMENTO') + ' nº ' + alvoNum + ' (Edição #' + novoTotalEdicoes + ' pelo ' + papelEditor + ') | Motivo: ' + motivoEdicao + ' | Alterações: ' + diffAuto;
      registrarLog(autorIdent, 'EDITAR_DOCUMENTO', alvoNum, detalhesLog);

      return createJsonResponse({
        success: true,
        numero: alvoNum,
        tipoDocumento: String(data[targetRowIdx][colTipo] || req.tipoDocumento || '').trim().toUpperCase(),
        assunto: novoAssunto,
        destinatario: novoDestinatario,
        departamento: novoDepartamento || String(data[targetRowIdx][colDepto] || '').trim(),
        processoSei: novoProcessoSei,
        conteudo: novoConteudo,
        conteudoGravado: Boolean(novoConteudo),
        conteudoLength: novoConteudo.length,
        metadadosJson: novoMetadados,
        ultimaEdicaoEm: dataEdicaoIso,
        ultimaEdicaoPor: autorIdent,
        totalEdicoes: novoTotalEdicoes,
        backupVersaoGravado: true,
        logDetalhes: detalhesLog
      });
    }

    // 8. AÇÃO: ALTERAR_SENHA (Sessão obrigatória + senha atual obrigatória para não-Admin)
    if (action === 'ALTERAR_SENHA') {
      const sessaoSen = exigirSessao(req);
      const ehAdminSen = normTipo(sessaoSen.nivel) === 'ADMIN';
      const sheet = ss.getSheetByName('Usuarios');
      if (!sheet) throw new Error("Aba 'Usuarios' não configurada na planilha.");

      const matricula = ehAdminSen && req.matricula ? String(req.matricula).trim() : String(sessaoSen.matricula).trim();
      const senhaAtual = String(req.senhaAtual || '').trim();
      const novaSenha = String(req.novaSenha || '').trim();
      const novoNome = String(req.novoNome || '').trim();

      if (!matricula || (!novaSenha && !novoNome)) throw new Error('Matrícula e alteração de senha ou nome são obrigatórias.');
      if (novaSenha && novaSenha.length < 4) throw new Error('A nova senha deve possuir pelo menos 4 caracteres.');
      if (!ehAdminSen && norm(sessaoSen.matricula) !== norm(matricula)) {
        throw new Error('Acesso negado: você só pode alterar sua própria senha ou perfil.');
      }

      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(function(h) { return String(h).trim(); });
      const idxMatricula = findColumnIndex(headers, ['matricula', 'mat', 'login']);
      const idxSenha = findColumnIndex(headers, ['senha', 'password', 'pass']);
      const idxNome = findColumnIndex(headers, ['nome', 'servidor', 'funcionario']);

      if (idxMatricula === -1 || idxSenha === -1) {
        throw new Error("Colunas 'Matrícula' ou 'Senha' não encontradas na aba Usuarios.");
      }

      let encontrado = false;
      for (let i = 1; i < data.length; i++) {
        let matSheet = String(data[i][idxMatricula] !== undefined ? data[i][idxMatricula] : '').trim();
        if (matSheet.endsWith('.0')) matSheet = matSheet.slice(0, -2);

        let matComp = matricula.endsWith('.0') ? matricula.slice(0, -2) : matricula;

        if (norm(matSheet) === norm(matComp)) {
          encontrado = true;
          const rawSen = data[i][idxSenha];

          if (novaSenha && (!ehAdminSen || norm(sessaoSen.matricula) === norm(matComp))) {
            if (!senhaAtual || !confereSenha(rawSen, senhaAtual)) {
              throw new Error('A senha atual informada está incorreta.');
            }
          }

          if (novaSenha) {
            const novaSenhaHash = hashSenha(novaSenha);
            sheet.getRange(i + 1, idxSenha + 1).setNumberFormat('@').setValue(novaSenhaHash);
          }
          if (novoNome && idxNome !== -1) {
            sheet.getRange(i + 1, idxNome + 1).setNumberFormat('@').setValue(novoNome);
          }

          const nomeUsuario = novoNome || ((idxNome !== -1 && data[i][idxNome]) ? data[i][idxNome] : matricula);
          registrarLog(sessaoSen.nome + ' (' + sessaoSen.matricula + ')', novaSenha ? 'ALTERAR_SENHA' : 'ALTERAR_PERFIL', matricula, 'Atualização de perfil/senha autenticada.');

          return createJsonResponse({
            success: true,
            message: 'Dados atualizados com sucesso!'
          });
        }
      }

      if (!encontrado) {
        throw new Error('Servidor com matrícula ' + matricula + ' não encontrado na base de dados.');
      }
    }

    // 9. AÇÃO: SALVAR_MINUTA (Pasta da Chefia em Nuvem — Criação/Atualização com Validação de Sessão)
    if (action === 'SALVAR_MINUTA') {
      const sessaoMin = req.token ? validarSessao(req.token) : null;
      if (!sessaoMin) {
        throw new Error('Sessão inválida ou expirada. Faça login novamente para enviar minutas à Pasta da Chefia.');
      }

      const m = req.minuta || req;
      const minutaId = String(m.minutaId || ('MIN-' + Date.now())).trim();
      const headersMin = [
        'MinutaID', 'DataHora', 'StatusFluxo', 'TipoDocumento', 'Assunto', 'Destinatario',
        'Secretaria', 'Departamento', 'ElaboradoPor', 'ElaboradoPorMatricula',
        'AssinadoPor', 'AssinadoPorCargo', 'AssinadoPorMatricula', 'ProcessoSEI',
        'Conteudo', 'MetadadosJSON', 'NotaAssessoria', 'ObservacaoChefia',
        'DevolvidoEm', 'DevolvidoPor', 'AtualizadoEm'
      ];

      let sheetMin = ss.getSheetByName('MinutasChefia');
      if (!sheetMin) {
        sheetMin = ss.insertSheet('MinutasChefia');
        sheetMin.appendRow(headersMin);
        sheetMin.getRange(1, 1, 1, headersMin.length).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const agoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const agoraBr = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm');
      const dataMin = sheetMin.getDataRange().getValues();
      let rowIdxMin = -1;
      for (let i = 1; i < dataMin.length; i++) {
        if (String(dataMin[i][0] || '').trim() === minutaId) {
          rowIdxMin = i + 1;
          break;
        }
      }

      const isAdminMin = normTipo(sessaoMin.nivel) === 'ADMIN';
      const matCaller = String(sessaoMin.matricula || '').replace(/\\D+/g, '').trim();
      const nomeCaller = norm(sessaoMin.nome || '');

      if (rowIdxMin !== -1 && !isAdminMin) {
        const prevElab = norm(dataMin[rowIdxMin - 1][8] || '');
        const prevElabMat = String(dataMin[rowIdxMin - 1][9] || '').replace(/\\D+/g, '').trim();
        const prevAss = norm(dataMin[rowIdxMin - 1][10] || '');
        const prevAssMat = String(dataMin[rowIdxMin - 1][12] || '').replace(/\\D+/g, '').trim();
        const podeEditar =
          (matCaller && (matCaller === prevElabMat || matCaller === prevAssMat)) ||
          (nomeCaller && nomeCaller.length >= 3 && (prevElab.indexOf(nomeCaller) !== -1 || prevAss.indexOf(nomeCaller) !== -1));
        if (!podeEditar) {
          throw new Error('Acesso negado: apenas o elaborador, a autoridade signatária ou o Administrador pode atualizar esta minuta.');
        }
      }

      const metaMinStr = m.metadadosJson
        ? (typeof m.metadadosJson === 'string' ? m.metadadosJson : JSON.stringify(m.metadadosJson)).slice(0, 25000)
        : '';
      const linhaMin = [
        minutaId,
        String(m.dataHora || agoraBr).trim(),
        String(m.statusFluxo || 'AGUARDANDO_ASSINATURA').trim().toUpperCase(),
        String(m.tipoDocumento || 'OFICIO').trim().toUpperCase(),
        String(m.assunto || 'Sem assunto informado').trim().slice(0, 500),
        String(m.destinatario || 'Não informado').trim().slice(0, 300),
        String(m.secretaria || sessaoMin.secretaria || '').trim(),
        String(m.departamento || sessaoMin.departamento || '').trim(),
        String(m.elaboradoPor || sessaoMin.nome || '').trim(),
        String(m.elaboradoPorMatricula || sessaoMin.matricula || '').replace(/\\D+/g, '').trim(),
        String(m.assinadoPor || '').trim(),
        String(m.assinadoPorCargo || '').trim(),
        String(m.assinadoPorMatricula || '').replace(/\\D+/g, '').trim(),
        String(m.processoSei || '').trim().toUpperCase(),
        String(m.conteudo || '').slice(0, 45000),
        metaMinStr,
        String(m.notaAssessoria || '').trim().slice(0, 1000),
        String(m.observacaoChefia || '').trim().slice(0, 1000),
        String(m.devolvidoEm || '').trim(),
        String(m.devolvidoPor || '').trim(),
        agoraIso
      ];

      if (rowIdxMin !== -1) {
        sheetMin.getRange(rowIdxMin, 1, 1, linhaMin.length).setValues([linhaMin]);
      } else {
        sheetMin.appendRow(linhaMin);
      }

      registrarLog(
        sessaoMin.nome + ' (' + sessaoMin.matricula + ')',
        'SALVAR_MINUTA',
        minutaId,
        'Minuta (' + linhaMin[3] + ') enviada/atualizada para ' + (linhaMin[10] || 'Chefia') + ' | Assunto: ' + linhaMin[4]
      );

      return createJsonResponse({
        success: true,
        minutaId: minutaId,
        statusFluxo: linhaMin[2],
        atualizadoEm: agoraIso
      });
    }

    // 10. AÇÃO: ATUALIZAR_STATUS_MINUTA (Devolução para Ajuste ou Encerramento de Minuta)
    if (action === 'ATUALIZAR_STATUS_MINUTA') {
      const sessaoMin = req.token ? validarSessao(req.token) : null;
      if (!sessaoMin) {
        throw new Error('Sessão inválida ou expirada. Faça login novamente.');
      }

      const minutaId = String(req.minutaId || '').trim();
      if (!minutaId) throw new Error('Identificador da minuta (minutaId) é obrigatório.');

      const sheetMin = ss.getSheetByName('MinutasChefia');
      if (!sheetMin || sheetMin.getLastRow() <= 1) {
        return createJsonResponse({ success: true, notFound: true, message: 'Minuta não encontrada na planilha.' });
      }

      const dataMin = sheetMin.getDataRange().getValues();
      let rowIdxMin = -1;
      for (let i = 1; i < dataMin.length; i++) {
        if (String(dataMin[i][0] || '').trim() === minutaId) {
          rowIdxMin = i + 1;
          break;
        }
      }
      if (rowIdxMin === -1) {
        return createJsonResponse({ success: true, notFound: true, message: 'Minuta não encontrada na planilha.' });
      }

      const isAdminMin = normTipo(sessaoMin.nivel) === 'ADMIN';
      const matCaller = String(sessaoMin.matricula || '').replace(/\\D+/g, '').trim();
      const nomeCaller = norm(sessaoMin.nome || '');
      const prevElab = norm(dataMin[rowIdxMin - 1][8] || '');
      const prevElabMat = String(dataMin[rowIdxMin - 1][9] || '').replace(/\\D+/g, '').trim();
      const prevAss = norm(dataMin[rowIdxMin - 1][10] || '');
      const prevAssMat = String(dataMin[rowIdxMin - 1][12] || '').replace(/\\D+/g, '').trim();

      const podeAlterar = isAdminMin ||
        (matCaller && (matCaller === prevElabMat || matCaller === prevAssMat)) ||
        (nomeCaller && nomeCaller.length >= 3 && (prevElab.indexOf(nomeCaller) !== -1 || prevAss.indexOf(nomeCaller) !== -1));
      if (!podeAlterar) {
        throw new Error('Acesso negado: você não possui permissão para alterar o status desta minuta.');
      }

      const novoStatus = String(req.statusFluxo || 'DEVOLVIDO').trim().toUpperCase();
      const agoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const agoraBr = Utilities.formatDate(new Date(), TZ, 'dd/MM/yyyy HH:mm');

      sheetMin.getRange(rowIdxMin, 3).setValue(novoStatus);
      if (req.observacaoChefia !== undefined) {
        sheetMin.getRange(rowIdxMin, 18).setValue(String(req.observacaoChefia || '').trim().slice(0, 1000));
      }
      if (novoStatus === 'DEVOLVIDO') {
        sheetMin.getRange(rowIdxMin, 19).setValue(String(req.devolvidoEm || agoraBr));
        sheetMin.getRange(rowIdxMin, 20).setValue(String(req.devolvidoPor || sessaoMin.nome || 'Chefia'));
      }
      if (req.conteudo !== undefined) {
        sheetMin.getRange(rowIdxMin, 15).setValue(String(req.conteudo || '').slice(0, 45000));
      }
      sheetMin.getRange(rowIdxMin, 21).setValue(agoraIso);

      registrarLog(
        sessaoMin.nome + ' (' + sessaoMin.matricula + ')',
        'STATUS_MINUTA',
        minutaId,
        'Status alterado para ' + novoStatus + (req.observacaoChefia ? ' | Obs: ' + String(req.observacaoChefia).slice(0, 200) : '')
      );

      return createJsonResponse({
        success: true,
        minutaId: minutaId,
        statusFluxo: novoStatus,
        atualizadoEm: agoraIso
      });
    }

    // 11. AÇÃO: EXCLUIR_MINUTA (Remove minuta cancelada ou já aprovada/numerada da Pasta da Chefia)
    if (action === 'EXCLUIR_MINUTA') {
      const sessaoMin = req.token ? validarSessao(req.token) : null;
      if (!sessaoMin) {
        throw new Error('Sessão inválida ou expirada. Faça login novamente.');
      }

      const minutaId = String(req.minutaId || '').trim();
      if (!minutaId) throw new Error('Identificador da minuta (minutaId) é obrigatório.');

      const sheetMin = ss.getSheetByName('MinutasChefia');
      if (!sheetMin || sheetMin.getLastRow() <= 1) {
        return createJsonResponse({ success: true, removida: false });
      }

      const dataMin = sheetMin.getDataRange().getValues();
      let rowIdxMin = -1;
      for (let i = 1; i < dataMin.length; i++) {
        if (String(dataMin[i][0] || '').trim() === minutaId) {
          rowIdxMin = i + 1;
          break;
        }
      }
      if (rowIdxMin === -1) {
        return createJsonResponse({ success: true, removida: false });
      }

      const isAdminMin = normTipo(sessaoMin.nivel) === 'ADMIN';
      const matCaller = String(sessaoMin.matricula || '').replace(/\\D+/g, '').trim();
      const nomeCaller = norm(sessaoMin.nome || '');
      const prevElab = norm(dataMin[rowIdxMin - 1][8] || '');
      const prevElabMat = String(dataMin[rowIdxMin - 1][9] || '').replace(/\\D+/g, '').trim();
      const prevAss = norm(dataMin[rowIdxMin - 1][10] || '');
      const prevAssMat = String(dataMin[rowIdxMin - 1][12] || '').replace(/\\D+/g, '').trim();

      const podeExcluir = isAdminMin ||
        (matCaller && (matCaller === prevElabMat || matCaller === prevAssMat)) ||
        (nomeCaller && nomeCaller.length >= 3 && (prevElab.indexOf(nomeCaller) !== -1 || prevAss.indexOf(nomeCaller) !== -1));
      if (!podeExcluir) {
        throw new Error('Acesso negado: apenas o elaborador, a autoridade signatária ou o Administrador pode excluir esta minuta.');
      }

      const motivoEx = String(req.motivo || 'Removida da Pasta da Chefia').trim().slice(0, 200);
      sheetMin.deleteRow(rowIdxMin);

      registrarLog(
        sessaoMin.nome + ' (' + sessaoMin.matricula + ')',
        'EXCLUIR_MINUTA',
        minutaId,
        motivoEx
      );

      return createJsonResponse({ success: true, removida: true, minutaId: minutaId });
    }

    // 12. AÇÃO: SALVAR_PREFERENCIAS_USUARIO (Salva Meu Padrão / Modelos Pessoais estritamente na linha do próprio servidor)
    if (action === 'SALVAR_PREFERENCIAS_USUARIO') {
      const sessaoPref = req.token ? validarSessao(req.token) : null;
      if (!sessaoPref || !sessaoPref.matricula) {
        throw new Error('Sessão inválida ou expirada. Faça login novamente para salvar suas preferências.');
      }

      const sheet = ss.getSheetByName('Usuarios');
      if (!sheet) throw new Error("Aba 'Usuarios' não encontrada na planilha.");

      const prefStr = typeof req.preferenciasJson === 'string'
        ? req.preferenciasJson
        : JSON.stringify(req.preferenciasJson || {});
      if (prefStr.length > 48000) {
        throw new Error('Tamanho das preferências excede o limite permitido pela célula (48 KB).');
      }

      let headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 8)).getValues()[0].map(function(h) { return String(h).trim(); });
      const idxMat = findColumnIndex(headers, ['matricula', 'mat', 'login']);
      let idxPref = findColumnIndex(headers, ['preferenciasjson', 'preferencias', 'meupadrao']);
      if (idxMat === -1) throw new Error("Coluna 'Matricula' não encontrada na aba Usuarios.");

      if (idxPref === -1) {
        const nextCol = sheet.getLastColumn() + 1;
        sheet.getRange(1, nextCol).setValue('PreferenciasJSON').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        idxPref = nextCol - 1;
      }

      const data = sheet.getDataRange().getValues();
      const targetMat = norm(String(sessaoPref.matricula).replace(/\\.0$/, ''));
      let savedRow = -1;
      for (let i = 1; i < data.length; i++) {
        let cellMat = String(data[i][idxMat] == null ? '' : data[i][idxMat]).trim();
        if (cellMat.endsWith('.0')) cellMat = cellMat.slice(0, -2);
        if (norm(cellMat) === targetMat) {
          sheet.getRange(i + 1, idxPref + 1).setNumberFormat('@').setValue(prefStr);
          savedRow = i + 1;
          break;
        }
      }

      if (savedRow === -1) {
        throw new Error('Matrícula da sessão não localizada na aba Usuarios.');
      }

      return createJsonResponse({
        success: true,
        message: 'Preferências pessoais sincronizadas na nuvem com sucesso.'
      });
    }

    // 13. AÇÃO: SALVAR_CONFIG_SISTEMA (Com particionamento > 49.900 chars e merge seguro por ID em DOSSIES_PROCESSOS)
    if (action === 'SALVAR_CONFIG_SISTEMA') {
      const sessaoCfg = exigirSessao(req);

      const chave = String(req.chave || '').trim().toUpperCase();
      const chavesPermitidas = ['QUADRO_FUNCOES_OFICIAIS', 'QUADRO_CARGOS_EFETIVOS', 'COMISSOES_SALVAS', 'DOSSIES_PROCESSOS'];
      if (chavesPermitidas.indexOf(chave) === -1) {
        throw new Error('Chave de configuração institucional não permitida: ' + chave);
      }

      if ((chave === 'QUADRO_FUNCOES_OFICIAIS' || chave === 'QUADRO_CARGOS_EFETIVOS') && normTipo(sessaoCfg.nivel) !== 'ADMIN') {
        throw new Error('Acesso negado: apenas Administradores podem alterar o Quadro Oficial de Cargos e Funções.');
      }

      let sheetCfg = ss.getSheetByName('ConfigSistema');
      if (!sheetCfg) {
        sheetCfg = ss.insertSheet('ConfigSistema');
        sheetCfg.appendRow(['Chave', 'ValorJSON', 'AtualizadoEm', 'AtualizadoPor']);
        sheetCfg.getRange('A1:D1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const dataCfg = sheetCfg.getDataRange().getValues();
      let rowIdxCfg = -1;
      for (let i = 1; i < dataCfg.length; i++) {
        if (String(dataCfg[i][0] || '').trim().toUpperCase() === chave) {
          rowIdxCfg = i + 1;
          break;
        }
      }

      let valorParaGravar = typeof req.valorJson === 'string'
        ? req.valorJson
        : JSON.stringify(req.valor !== undefined ? req.valor : (req.valorJson || []));

      // Para DOSSIES_PROCESSOS (Sindicância / PAD / CAC-TAC), faz merge inteligente por ID no servidor
      // para que duas servidoras de setores diferentes nunca sobrescrevam os processos uma da outra!
      if (chave === 'DOSSIES_PROCESSOS') {
        try {
          const incomingList = Array.isArray(req.valor)
            ? req.valor
            : (typeof req.valorJson === 'string' ? JSON.parse(req.valorJson) : []);
          const deletedIdsSet = {};
          if (Array.isArray(req.deletedIds)) {
            req.deletedIds.forEach(function(did) { deletedIdsSet[String(did)] = true; });
          }

          let existingList = [];
          if (rowIdxCfg !== -1) {
            const rawAtual = remontarTextoComPartes(ss, dataCfg[rowIdxCfg - 1][1], null);
            if (rawAtual) {
              const parsedAtual = JSON.parse(rawAtual);
              if (Array.isArray(parsedAtual)) existingList = parsedAtual;
            }
          }

          const mergedMap = {};
          existingList.forEach(function(item) {
            if (item && item.id && !deletedIdsSet[String(item.id)]) {
              mergedMap[String(item.id)] = item;
            }
          });
          if (Array.isArray(incomingList)) {
            incomingList.forEach(function(item) {
              if (!item || !item.id || deletedIdsSet[String(item.id)]) return;
              const prevItem = mergedMap[String(item.id)];
              const prevTs = prevItem && prevItem.atualizadoEm ? new Date(prevItem.atualizadoEm).getTime() : 0;
              const nextTs = item.atualizadoEm ? new Date(item.atualizadoEm).getTime() : Date.now();
              if (!prevItem || nextTs >= prevTs) {
                mergedMap[String(item.id)] = item;
              }
            });
          }

          const mergedArr = Object.keys(mergedMap).map(function(k) { return mergedMap[k]; });
          valorParaGravar = JSON.stringify(mergedArr);
        } catch (eMergeDos) {
          Logger.log('Aviso no merge de DOSSIES_PROCESSOS: ' + eMergeDos);
        }
      }

      const valorCelulaCfg = prepararTextoComPartes(ss, 'CONFIG_' + chave, 'CONFIG_JSON', valorParaGravar);
      const agoraIso = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const autorCfg = sessaoCfg.nome + ' (' + sessaoCfg.matricula + ')';

      if (rowIdxCfg !== -1) {
        const rngCfg = sheetCfg.getRange(rowIdxCfg, 2, 1, 3);
        rngCfg.setNumberFormat('@');
        rngCfg.setValues([[valorCelulaCfg, agoraIso, autorCfg]]);
      } else {
        const nextRowCfg = sheetCfg.getLastRow() + 1;
        const rngCfgNew = sheetCfg.getRange(nextRowCfg, 1, 1, 4);
        rngCfgNew.setNumberFormat('@');
        rngCfgNew.setValues([[chave, valorCelulaCfg, agoraIso, autorCfg]]);
      }
      SpreadsheetApp.flush();

      registrarLog(autorCfg, 'CONFIG_SISTEMA', chave, 'Atualização de configuração institucional (' + valorParaGravar.length + ' bytes' + (valorParaGravar.length > LIMITE_PARTE_CELULA ? ', particionado' : '') + ')');

      return createJsonResponse({
        success: true,
        chave: chave,
        bytesGravados: valorParaGravar.length,
        particionado: valorParaGravar.length > LIMITE_PARTE_CELULA,
        atualizadoEm: agoraIso
      });
    }

    // 13B. AÇÃO: SALVAR_CONFIG_DRIVE_DOSSIES (Admin configura o mesmo SERVER_DOSSIERS_FOLDER_ID do SGEP)
    if (action === 'SALVAR_CONFIG_DRIVE_DOSSIES') {
      const sessaoDrv = exigirAdmin(req, 'Acesso negado: apenas Administradores podem configurar a pasta de Dossiês no Google Drive.');
      const folderId = String(req.folderId || '').trim();
      if (!folderId || folderId.length < 10) {
        throw new Error('Informe um ID de pasta válido do Google Drive.');
      }
      const pastaVerificada = DriveApp.getFolderById(folderId);
      PropertiesService.getScriptProperties().setProperty(PROP_DRIVE_DOSSIES, folderId);
      registrarLog(sessaoDrv.nome + ' (' + sessaoDrv.matricula + ')', 'CONFIG_DRIVE_DOSSIES', folderId, 'Pasta raiz de Dossiês configurada: ' + pastaVerificada.getName());
      return createJsonResponse({
        success: true,
        folderId: folderId,
        folderName: pastaVerificada.getName(),
        folderUrl: pastaVerificada.getUrl()
      });
    }

    // 13C. AÇÃO: ARQUIVAR_PDF_DOSSIE_DRIVE (Compacta PDF em .ZIP e salva na pasta 'Nome - Matrícula' do Servidor no Google Drive — padrão SGEP)
    if (action === 'ARQUIVAR_PDF_DOSSIE_DRIVE') {
      const sessaoArq = req.token ? validarSessao(req.token) : null;
      const expectedIntKeyArq = String(PropertiesService.getScriptProperties().getProperty('INTEGRACAO_API_KEY') || '').trim();
      const providedIntKeyArq = String(req.integrationKey || '').trim();
      let chaveArqValida = false;
      if (expectedIntKeyArq && providedIntKeyArq && expectedIntKeyArq.length === providedIntKeyArq.length) {
        let diffArq = 0;
        for (let k = 0; k < expectedIntKeyArq.length; k++) {
          diffArq |= expectedIntKeyArq.charCodeAt(k) ^ providedIntKeyArq.charCodeAt(k);
        }
        chaveArqValida = diffArq === 0;
      }
      if (!sessaoArq && !chaveArqValida) {
        throw new Error('Acesso negado: faça login ou informe chave de integração válida.');
      }

      const srvNomeArq = String(req.serverName || '').trim();
      const srvMatArq = String(req.serverMatricula || '').trim();
      const pdfB64 = String(req.pdfBase64 || '').replace(/^data:application\\/pdf;base64,/i, '').trim();
      const sistemaArq = String(req.sistemaOrigem || 'SGEP').trim().toUpperCase();
      if (!srvNomeArq || !srvMatArq || !pdfB64) {
        throw new Error('Nome do servidor, matrícula e arquivo PDF (base64) são obrigatórios para arquivar no dossiê.');
      }

      const pdfBytes = Utilities.base64Decode(pdfB64);
      const originalBytes = pdfBytes.length;
      const baseName = String(req.fileName || (sistemaArq + '_' + srvMatArq + '_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd_HHmm') + '.pdf'))
        .replace(/[^A-Za-z0-9._-]/g, '_');
      const finalPdfName = baseName.toLowerCase().endsWith('.pdf') ? baseName : (baseName + '.pdf');
      const pdfBlob = Utilities.newBlob(pdfBytes, 'application/pdf', finalPdfName);

      // Compacta em .ZIP para economizar espaço no Google Drive da Prefeitura
      const zipName = finalPdfName.replace(/\\.pdf$/i, '') + '.zip';
      const zipBlob = Utilities.zip([pdfBlob], zipName);
      const compressedBytes = zipBlob.getBytes().length;
      const savingsPercent = originalBytes > 0 ? Math.max(0, Math.round((1 - (compressedBytes / originalBytes)) * 100)) : 0;

      const targetFolder = getDossieServidorDriveFolder(srvNomeArq, srvMatArq, sistemaArq);
      const savedZip = targetFolder.createFile(zipBlob);
      const fileId = savedZip.getId();
      const fileUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
      const folderId = targetFolder.getId();
      const folderUrl = targetFolder.getUrl();

      const autorArq = sessaoArq ? (sessaoArq.nome + ' (' + sessaoArq.matricula + ')') : ('Integração ' + sistemaArq);
      registrarLog(autorArq, 'ARQUIVAR_PDF_DOSSIE_DRIVE', String(req.protocolo || fileId), 'PDF compactado (' + zipName + ', economia ' + savingsPercent + '%) salvo em Dossiê: ' + srvNomeArq + ' - ' + srvMatArq);

      return createJsonResponse({
        success: true,
        fileId: fileId,
        fileUrl: fileUrl,
        folderId: folderId,
        folderUrl: folderUrl,
        zipFileName: zipName,
        originalBytes: originalBytes,
        compressedBytes: compressedBytes,
        savingsPercent: savingsPercent
      });
    }

    // 14. AÇÃO: RECEBER_DOCUMENTO_EXTERNO (Central de Integrações SGEP & SGRH — Protocolo PMRC-BRIDGE v1)
    if (action === 'RECEBER_DOCUMENTO_EXTERNO') {
      const sessaoInt = req.token ? validarSessao(req.token) : null;
      const expectedIntKey = String(PropertiesService.getScriptProperties().getProperty('INTEGRACAO_API_KEY') || '').trim();
      const providedIntKey = String(req.integrationKey || '').trim();
      let chaveIntValida = false;
      if (expectedIntKey && providedIntKey && expectedIntKey.length === providedIntKey.length) {
        let diff = 0;
        for (let k = 0; k < expectedIntKey.length; k++) {
          diff |= expectedIntKey.charCodeAt(k) ^ providedIntKey.charCodeAt(k);
        }
        chaveIntValida = diff === 0;
      }

      if (!sessaoInt && !chaveIntValida) {
        throw new Error('Acesso negado: informe token de sessão válido ou chave de integração (INTEGRACAO_API_KEY).');
      }

      const sistemaOrigem = String(req.sistemaOrigem || '').trim().toUpperCase();
      if (sistemaOrigem !== 'SGEP' && sistemaOrigem !== 'SGRH') {
        throw new Error('Sistema de origem inválido. Use SGEP ou SGRH.');
      }

      const protocolo = String(req.protocolo || ('INT-' + sistemaOrigem + '-' + new Date().getTime())).trim().slice(0, 80);
      const categoriaOrigem = String(req.categoriaOrigem || '').trim().slice(0, 120);
      const titulo = String(req.titulo || '').trim().slice(0, 220);
      const assunto = String(req.assunto || titulo || ('Documento recebido do ' + sistemaOrigem)).trim().slice(0, 260);
      const servidorAlvo = String(req.servidorAlvoNome || req.servidorAlvo || '').trim().slice(0, 160);
      const secretaria = String(req.secretaria || (sessaoInt ? sessaoInt.secretaria : '') || '').trim().slice(0, 160);
      const processoSei = String(req.processoSei || '').trim().slice(0, 60);
      const statusRecep = String(req.status || 'RECEBIDO').trim().toUpperCase();
      const statusPermitidos = ['RECEBIDO', 'CATALOGADO', 'RECRIADO', 'ARQUIVADO'];
      const statusFinal = statusPermitidos.indexOf(statusRecep) !== -1 ? statusRecep : 'RECEBIDO';
      const hashSha256 = String(req.hashSha256 || '').trim().slice(0, 96);
      const agoraIsoInt = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss");
      const recebidoEmFinal = String(req.recebidoEm || agoraIsoInt).trim();

      let metadadosStr = '';
      if (typeof req.metadadosJson === 'string') {
        metadadosStr = req.metadadosJson;
      } else {
        metadadosStr = JSON.stringify({
          id: String(req.id || protocolo),
          categoriaOrigem: categoriaOrigem,
          tipoDocumentoSugerido: String(req.tipoDocumentoSugerido || 'OFICIO').trim().slice(0, 40),
          numeroExterno: String(req.numeroExterno || req.numeroOrigem || '').trim().slice(0, 80),
          idExterno: String(req.idExterno || '').trim().slice(0, 80),
          dataDocumento: String(req.dataDocumento || req.dataDocumentoOrigem || '').trim().slice(0, 40),
          departamento: String(req.departamento || '').trim().slice(0, 140),
          servidorAlvoMatricula: String(req.servidorAlvoMatricula || req.matriculaAlvo || '').trim().slice(0, 40),
          servidorAlvoCargo: String(req.servidorAlvoCargo || req.cargoAlvo || '').trim().slice(0, 140),
          emissorOrigem: String(req.emissorOrigem || req.enviadoPor || (sessaoInt ? (sessaoInt.nome + ' (' + sessaoInt.matricula + ')') : sistemaOrigem)).trim().slice(0, 140),
          conteudoTexto: String(req.conteudoTexto || req.textoExtraido || '').slice(0, 35000),
          dadosEstruturados: (req.dadosEstruturados && typeof req.dadosEstruturados === 'object') ? req.dadosEstruturados : {},
          pdfNomeArquivo: String(req.pdfNomeArquivo || req.arquivoNome || (protocolo + '.pdf')).trim().slice(0, 180),
          pdfTamanhoBytes: Number(req.pdfTamanhoBytes || req.arquivoTamanhoBytes || 0),
          temPdfOriginal: Boolean(req.temPdfOriginal || req.possuiPdf),
          numeroDocsPmrc: String(req.numeroDocsPmrc || req.numeroCatalogadoLivro || '').trim().slice(0, 80),
          dossieId: String(req.dossieId || req.dossieVinculadoId || '').trim().slice(0, 80),
          origemEnvio: String(req.origemEnvio || 'GAS_NUVEM').trim().slice(0, 40)
        });
      }
      if (metadadosStr.length > 48000) {
        metadadosStr = metadadosStr.slice(0, 48000);
      }

      let sheetInt = ss.getSheetByName('Integracao_Sistemas');
      if (!sheetInt) {
        sheetInt = ss.insertSheet('Integracao_Sistemas');
        const headersInt = [
          'ProtocoloID', 'RecebidoEm', 'SistemaOrigem', 'CategoriaOrigem', 'Titulo', 'Assunto',
          'ServidorAlvo', 'Secretaria', 'ProcessoSEI', 'Status', 'HashSHA256', 'MetadadosJSON'
        ];
        sheetInt.appendRow(headersInt);
        sheetInt.getRange(1, 1, 1, headersInt.length).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
      }

      const dataInt = sheetInt.getDataRange().getValues();
      let rowIdxInt = -1;
      for (let i = 1; i < dataInt.length; i++) {
        if (String(dataInt[i][0] || '').trim() === protocolo) {
          rowIdxInt = i + 1;
          break;
        }
      }

      const novaLinhaInt = [
        protocolo, recebidoEmFinal, sistemaOrigem, categoriaOrigem, titulo || assunto, assunto,
        servidorAlvo, secretaria, processoSei, statusFinal, hashSha256, metadadosStr
      ];

      if (rowIdxInt !== -1) {
        sheetInt.getRange(rowIdxInt, 1, 1, novaLinhaInt.length).setValues([novaLinhaInt]);
      } else {
        sheetInt.appendRow(novaLinhaInt);
      }

      const autorInt = sessaoInt
        ? (sessaoInt.nome + ' (' + sessaoInt.matricula + ')')
        : ('Integração ' + sistemaOrigem);
      registrarLog(autorInt, 'INTEGRACAO_EXTERNA', protocolo, sistemaOrigem + ' • ' + (titulo || assunto) + ' • Status: ' + statusFinal);

      return createJsonResponse({
        success: true,
        protocolo: protocolo,
        atualizadoExistente: rowIdxInt !== -1,
        recebidoEm: recebidoEmFinal,
        status: statusFinal
      });
    }

    throw new Error("Ação '" + (action || 'desconhecida') + "' não reconhecida pelo backend.");

  } catch (error) {
    return createJsonResponse({ success: false, error: error.message || error.toString() });
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

// =================================================================
// FUNÇÕES ADMINISTRATIVAS DE MANUTENÇÃO (EXECUÇÃO MANUAL NO APPS SCRIPT)
// =================================================================

/**
 * Corrige registros legados na aba 'Numeração':
 * - Restaura números que foram convertidos em Data pelo Sheets (ex: 01/01/2026 -> 001/2026)
 * - Aplica formatação '@' (texto puro) na coluna de número
 */
function corrigirDadosLegados() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
  if (!sheetNum || sheetNum.getLastRow() <= 1) {
    Logger.log('Aba Numeração vazia ou não encontrada.');
    return;
  }

  const data = sheetNum.getDataRange().getValues();
  const idxNum = findColumnIndex(data[0], ['numero', 'num', 'numeracao']);
  const colNum = idxNum !== -1 ? idxNum + 1 : 3;

  let corrigidos = 0;
  for (let i = 1; i < data.length; i++) {
    const val = data[i][colNum - 1];
    if (val instanceof Date) {
      const diaOuMes = val.getDate() === 1 ? val.getMonth() + 1 : val.getDate();
      const numTxt = pad3(diaOuMes) + '/' + val.getFullYear();
      sheetNum.getRange(i + 1, colNum).setNumberFormat('@').setValue(numTxt);
      corrigidos++;
    }
  }

  Logger.log('Manutenção concluída: ' + corrigidos + ' números corrigidos de Data para Texto puro.');
}

/**
 * Converte todas as senhas em texto puro na aba 'Usuarios' para o padrão hash SHA-256 + salt dinâmico
 */
function migrarSenhasParaHash() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Usuarios');
  if (!sheet || sheet.getLastRow() <= 1) return;

  const data = sheet.getDataRange().getValues();
  const idxSenha = findColumnIndex(data[0], ['senha', 'password', 'pass']);
  if (idxSenha === -1) return;

  let migradas = 0;
  for (let i = 1; i < data.length; i++) {
    let senha = String(data[i][idxSenha] || '').trim();
    if (senha.endsWith('.0')) senha = senha.slice(0, -2);
    if (senha && (senha.indexOf('sha256$') !== 0 || senha.split('$').length < 3)) {
      sheet.getRange(i + 1, idxSenha + 1).setNumberFormat('@').setValue(hashSenha(senha));
      migradas++;
    }
  }
  Logger.log('Senhas migradas com sucesso para SHA-256 + Salt: ' + migradas);
}

/**
 * FUNÇÃO DE INSTALAÇÃO / ATUALIZAÇÃO EM 1 CLIQUE (GAS v4.9)
 * Selecione 'garantirEstruturaV49' na barra superior do editor do Apps Script e clique em 'Executar'.
 * Cria imediatamente todas as colunas novas da aba 'Numeração' (I a M), colunas estendidas de 'Usuarios'
 * e as abas 'MinutasChefia', 'ConfigSistema', 'Integracao_Sistemas' (SGEP/SGRH) e 'Logs_Auditoria', sem apagar nenhum dado existente.
 */
function garantirEstruturaV49() {
  return garantirEstruturaV47();
}

function garantirEstruturaV48() {
  return garantirEstruturaV49();
}

function garantirEstruturaV47() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Aba Numeração (Colunas A até M)
  let sheetNum = ss.getSheetByName('Numeração') || ss.getSheetByName('Numeracao');
  if (!sheetNum) {
    sheetNum = ss.insertSheet('Numeração');
  }
  const colsNum = garantirColunasNumeracao(sheetNum);
  Logger.log('Aba Numeração verificada. Colunas ativas (' + colsNum.headers.length + '): ' + colsNum.headers.join(', '));

  // 2. Aba MinutasChefia (Pasta da Chefia em Nuvem)
  if (!ss.getSheetByName('MinutasChefia')) {
    const sheetMin = ss.insertSheet('MinutasChefia');
    const headersMin = [
      'MinutaID', 'DataHora', 'StatusFluxo', 'TipoDocumento', 'Assunto', 'Destinatario',
      'Secretaria', 'Departamento', 'ElaboradoPor', 'ElaboradoPorMatricula',
      'AssinadoPor', 'AssinadoPorCargo', 'AssinadoPorMatricula', 'ProcessoSEI',
      'Conteudo', 'MetadadosJSON', 'NotaAssessoria', 'ObservacaoChefia',
      'DevolvidoEm', 'DevolvidoPor', 'AtualizadoEm'
    ];
    sheetMin.appendRow(headersMin);
    sheetMin.getRange(1, 1, 1, headersMin.length).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    Logger.log('Aba MinutasChefia criada com sucesso.');
  }

  // 3. Aba ConfigSistema (Configurações Compartilhadas em Nuvem)
  if (!ss.getSheetByName('ConfigSistema')) {
    const sheetCfg = ss.insertSheet('ConfigSistema');
    sheetCfg.appendRow(['Chave', 'ValorJSON', 'AtualizadoEm', 'AtualizadoPor']);
    sheetCfg.getRange('A1:D1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    Logger.log('Aba ConfigSistema criada com sucesso.');
  }

  // 4. Aba Logs_Auditoria
  if (!ss.getSheetByName('Logs_Auditoria')) {
    const sheetLogs = ss.insertSheet('Logs_Auditoria');
    sheetLogs.appendRow(['DataHora', 'Usuario', 'Acao', 'Referencia', 'Detalhes']);
    sheetLogs.getRange('A1:E1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    Logger.log('Aba Logs_Auditoria criada com sucesso.');
  }

  // 5. Aba Integracao_Sistemas (Central de Integrações SGEP & SGRH — PMRC-BRIDGE v1)
  if (!ss.getSheetByName('Integracao_Sistemas')) {
    const sheetInt = ss.insertSheet('Integracao_Sistemas');
    const headersInt = [
      'ProtocoloID', 'RecebidoEm', 'SistemaOrigem', 'CategoriaOrigem', 'Titulo', 'Assunto',
      'ServidorAlvo', 'Secretaria', 'ProcessoSEI', 'Status', 'HashSHA256', 'MetadadosJSON'
    ];
    sheetInt.appendRow(headersInt);
    sheetInt.getRange(1, 1, 1, headersInt.length).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    Logger.log('Aba Integracao_Sistemas criada com sucesso.');
  }

  // 6. Aba Usuarios (colunas estendidas de delegações e preferências)
  const sheetUsr = ss.getSheetByName('Usuarios');
  if (sheetUsr && sheetUsr.getLastRow() >= 1) {
    const uCols = Math.max(sheetUsr.getLastColumn(), 1);
    let uHeaders = sheetUsr.getRange(1, 1, 1, uCols).getValues()[0].map(function(h) { return String(h).trim(); });
    let lastUCol = 0;
    for (let i = 0; i < uHeaders.length; i++) {
      if (uHeaders[i]) lastUCol = i + 1;
    }
    [
      { nome: 'AcessibilidadeDocs', aliases: ['acessibilidadedocs', 'acessibilidade'] },
      { nome: 'DelegacoesAutoridades', aliases: ['delegacoesautoridades', 'delegacoes'] },
      { nome: 'PreferenciasJSON', aliases: ['preferenciasjson', 'preferencias', 'meupadrao'] }
    ].forEach(function(def) {
      if (findColumnIndex(uHeaders, def.aliases) === -1) {
        lastUCol += 1;
        sheetUsr.getRange(1, lastUCol).setValue(def.nome).setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
        uHeaders.push(def.nome);
      }
    });
    Logger.log('Aba Usuarios verificada com colunas de delegações e preferências.');
  }

  // 7. Aba Documento_Partes (Particionamento automático 49.900 chars) e Historico_Versoes (Backup versionado)
  garantirAbaPartes(ss);
  if (!ss.getSheetByName('Historico_Versoes')) {
    const sheetHistInit = ss.insertSheet('Historico_Versoes');
    sheetHistInit.appendRow([
      'DataSnapshot', 'TipoDocumento', 'Numero', 'Secretaria', 'Departamento',
      'RevisaoAnterior', 'AutorOriginal', 'EditadoPor', 'MotivoEdicao',
      'AssuntoAnterior', 'DestinatarioAnterior', 'ProcessoSEIAnterior',
      'ConteudoAnterior', 'MetadadosAnterior'
    ]);
    sheetHistInit.getRange('A1:N1').setFontWeight('bold').setBackground('#002b82').setFontColor('#ffffff');
    Logger.log('Aba Historico_Versoes criada com sucesso.');
  }

  Logger.log('Estrutura GAS v' + VERSAO + ' garantida com sucesso em ' + ss.getName() + '!');
}`;

export const PLANILHA_ESTRUTURA = [
  {
    aba: "Modelos",
    descricao: "Contém todos os 86 modelos documentais catalogados de despachos, pareceres, memorandos, ofícios e circulares.",
    colunas: [
      { nome: "A", campo: "ID", tipo: "Texto", exemplo: "MOD-001", desc: "Identificador único do modelo documental" },
      { nome: "B", campo: "TipoDocumento", tipo: "Texto", exemplo: "DESPACHO", desc: "Tipo do ato (DESPACHO, OFICIO, MEMORANDO, etc.)" },
      { nome: "C", campo: "Categoria", tipo: "Texto", exemplo: "1. Geral", desc: "Grupo temático para navegação e filtro" },
      { nome: "D", campo: "Titulo", tipo: "Texto", exemplo: "Aprovação de Férias Regulamentares", desc: "Título descritivo da minuta" },
      { nome: "E", campo: "Texto", tipo: "Texto Longo", exemplo: "DEFIRO o requerimento...", desc: "Minuta padronizada contendo variáveis entre colchetes [NOME]" },
      { nome: "F", campo: "PalavrasChave", tipo: "Texto", exemplo: "férias, deferimento, rh", desc: "Tags para busca instantânea" },
      { nome: "G", campo: "BaseLegal", tipo: "Texto", exemplo: "Lei Complementar nº 01/1990", desc: "Fundamentação jurídica municipal" },
      { nome: "H", campo: "Ativo", tipo: "Booleano", exemplo: "TRUE", desc: "Define se o modelo aparece ativo no sistema" },
      { nome: "I", campo: "UsoFrequente", tipo: "Número", exemplo: "15", desc: "Contador de emissões para ordenar modelos populares" },
      { nome: "J", campo: "Versao", tipo: "Texto", exemplo: "1.0", desc: "Versão da minuta revisada" }
    ]
  },
  {
    aba: "Numeração",
    descricao: "Livro oficial de registro e controle sequencial anual de todos os expedientes e atos administrativos emitidos na prefeitura.",
    colunas: [
      { nome: "A", campo: "DataHora", tipo: "Data/Hora ISO", exemplo: "2026-11-01T10:15:00", desc: "Carimbo de data e hora em que o número foi reservado" },
      { nome: "B", campo: "TipoDocumento", tipo: "Texto", exemplo: "MEMORANDO", desc: "Tipo do expediente oficial (MEMORANDO, OFÍCIO, DESPACHO, CIRCULAR)" },
      { nome: "C", campo: "Numero", tipo: "Texto Puro (@)", exemplo: "001/2026 - SMA", desc: "Numeração sequencial formatada como texto para não virar data" },
      { nome: "D", campo: "Assunto", tipo: "Texto", exemplo: "Quantitativo de Servidores", desc: "Ementa ou resumo do documento emitido" },
      { nome: "E", campo: "Servidor", tipo: "Texto", exemplo: "Augusto Junior (20851)", desc: "Nome oficial e matrícula do servidor responsável pela emissão" },
      { nome: "F", campo: "Destinatario", tipo: "Texto", exemplo: "Secretaria de Saúde", desc: "Setor, autoridade ou órgão destinatário" },
      { nome: "G", campo: "Secretaria", tipo: "Texto", exemplo: "Secretaria Municipal de Administração", desc: "Secretaria proprietária / emissora do documento" },
      { nome: "H", campo: "Departamento", tipo: "Texto", exemplo: "Departamento de Recursos Humanos", desc: "Divisão, departamento ou setor interno emissor" },
      { nome: "I", campo: "ProcessoSEI", tipo: "Texto", exemplo: "PRC-1234/2026", desc: "Número do processo SEI ou protocolo vinculado (criada automaticamente)" },
      { nome: "J", campo: "Conteudo", tipo: "Texto Longo", exemplo: "Corpo integral do expediente...", desc: "Teor completo salvo para reimpressão fiel em qualquer computador" },
      { nome: "K", campo: "UltimaEdicao", tipo: "Data/Hora ISO", exemplo: "2026-12-04T15:20:00", desc: "Data da última edição autorizada do documento" },
      { nome: "L", campo: "TotalEdicoes", tipo: "Número", exemplo: "1", desc: "Quantidade de edições registradas com auditoria" },
      { nome: "M", campo: "MetadadosJSON", tipo: "JSON", exemplo: "{\"vocativo\":\"Prezado...\",\"assinadoPor\":\"...\"}", desc: "Vocativo, fecho, signatário, estilo e referência para fidelidade na reimpressão" }
    ]
  },
  {
    aba: "MinutasChefia",
    descricao: "Pasta da Chefia em nuvem: sincroniza minutas enviadas para revisão/assinatura e devoluções entre computadores (criada automaticamente na v4.6).",
    colunas: [
      { nome: "A", campo: "MinutaID", tipo: "Texto", exemplo: "MIN-1733340000000", desc: "Identificador único da minuta em tramitação" },
      { nome: "B", campo: "DataHora", tipo: "Data/Hora", exemplo: "04/12/2026 14:30", desc: "Momento de envio para a Pasta da Chefia" },
      { nome: "C", campo: "StatusFluxo", tipo: "Texto", exemplo: "AGUARDANDO_ASSINATURA", desc: "AGUARDANDO_ASSINATURA ou DEVOLVIDO" },
      { nome: "D–H", campo: "Tipo / Assunto / Dest / Sec / Depto", tipo: "Texto", exemplo: "OFICIO | Encaminhamento...", desc: "Cabeçalho institucional da minuta" },
      { nome: "I–M", campo: "Elaborador e Autoridade Signatária", tipo: "Texto", exemplo: "Assessor -> Secretário", desc: "Nomes, cargos e matrículas para controle de acesso" },
      { nome: "N–U", campo: "ProcessoSEI / Conteudo / MetadadosJSON / Notas", tipo: "Texto / JSON", exemplo: "Teor completo + nota de assessoria", desc: "Conteúdo integral e observações de devolução" }
    ]
  },
  {
    aba: "Usuarios",
    descricao: "Base cadastral de servidores municipais autorizados, perfis de acesso, delegações e preferências pessoais.",
    colunas: [
      { nome: "A", campo: "ID", tipo: "Texto", exemplo: "USR-001", desc: "Código identificador do usuário" },
      { nome: "B", campo: "Nome", tipo: "Texto", exemplo: "Augusto Lourenço da Silva Júnior", desc: "Nome completo do servidor público" },
      { nome: "C", campo: "Matricula", tipo: "Texto/Número", exemplo: "20851", desc: "Matrícula funcional utilizada para o login" },
      { nome: "D", campo: "Senha", tipo: "Texto / Hash", exemplo: "sha256$...", desc: "Senha criptografada com SHA-256 + salt dinâmico" },
      { nome: "E", campo: "NivelAcesso", tipo: "Texto", exemplo: "ADMIN", desc: "Permissão no sistema: ADMIN, EDITOR ou PADRAO" },
      { nome: "F", campo: "Secretaria", tipo: "Texto", exemplo: "SMA", desc: "Secretaria ou departamento de lotação oficial" },
      { nome: "G", campo: "Ativo", tipo: "Booleano", exemplo: "TRUE", desc: "Indica se o acesso funcional está liberado ou suspenso" },
      { nome: "H+", campo: "Cargo / FuncaoGratificada / AcessibilidadeDocs / DelegacoesAutoridades / PreferenciasJSON", tipo: "Texto / JSON", exemplo: "Criadas automaticamente", desc: "Colunas estendidas auto-geradas na v4.6 para delegações e Meu Padrão em nuvem" }
    ]
  },
  {
    aba: "ConfigSistema",
    descricao: "Armazena o Quadro Oficial de Cargos/Funções (Admin) e Comissões Salvas sincronizados entre todos os computadores (criada automaticamente na v4.6).",
    colunas: [
      { nome: "A", campo: "Chave", tipo: "Texto", exemplo: "QUADRO_FUNCOES_OFICIAIS", desc: "Identificador do bloco de configuração institucional" },
      { nome: "B", campo: "ValorJSON", tipo: "JSON", exemplo: "[{...}]", desc: "Estrutura JSON dos cargos, funções ou comissões salvas" },
      { nome: "C", campo: "AtualizadoEm", tipo: "Data/Hora ISO", exemplo: "2026-12-04T16:40:00", desc: "Momento da última alteração" },
      { nome: "D", campo: "AtualizadoPor", tipo: "Texto", exemplo: "Administrador (20851)", desc: "Responsável pela última atualização" }
    ]
  },
  {
    aba: "Logs_Auditoria",
    descricao: "Registro contínuo e irreversível de auditoria de autenticações, alterações cadastrais, minutas e emissões.",
    colunas: [
      { nome: "A", campo: "DataHora", tipo: "Data/Hora ISO", exemplo: "2026-10-31T14:30:12", desc: "Registro temporal exato da operação" },
      { nome: "B", campo: "Usuario", tipo: "Texto", exemplo: "Augusto Lourenço", desc: "Identificação do autor da ação" },
      { nome: "C", campo: "Acao", tipo: "Texto", exemplo: "GERAR_NUMERO", desc: "Operação executada (LOGIN, GERAR_NUMERO, EDITAR_DOCUMENTO, SALVAR_MINUTA, etc.)" },
      { nome: "D", campo: "DocID_Numero", tipo: "Texto", exemplo: "710/2026", desc: "Número do documento ou ID do registro afetado" },
      { nome: "E", campo: "Detalhes", tipo: "Texto", exemplo: "Emitiu MEMORANDO nº 710/2026", desc: "Informações adicionais para auditoria" }
    ]
  }
];
