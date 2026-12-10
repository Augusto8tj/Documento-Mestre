import { APP_BRAND_NAME, APP_MUNICIPALITY, APP_VERSION } from '../config/appVersion';
import type { RedatorTipoDocumento } from '../documentTypes';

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

export interface CategoriaSistemaConfig {
  id: string;
  label: string;
  tipoDocsPmrc: RedatorTipoDocumento;
  modoAssinaturaSugerido: 'INDIVIDUAL' | 'DUPLA_REFERENDO' | 'COMISSAO_PAD';
  descricao: string;
  camposChave: string[];
}

export interface PerfilSistemaIntegrado {
  id: SistemaIntegradoOrigem;
  sigla: SistemaIntegradoOrigem;
  nomeCompleto: string;
  subtitulo: string;
  corBadge: string;
  corGradiente: string;
  departamentoPadrao: string;
  categorias: CategoriaSistemaConfig[];
}

export const PERFIS_SISTEMAS_INTEGRADOS: Record<SistemaIntegradoOrigem, PerfilSistemaIntegrado> = {
  SGEP: {
    id: 'SGEP',
    sigla: 'SGEP',
    nomeCompleto: 'Sistema de Gestão do Estágio Probatório',
    subtitulo: 'Avaliações periódicas, pareceres da Comissão, termos de ciência e declaração de estabilidade',
    corBadge: 'bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-700',
    corGradiente: 'from-violet-700 to-indigo-700',
    departamentoPadrao: 'Comissão de Avaliação do Estágio Probatório',
    categorias: [
      {
        id: 'AVALIACAO_PERIODICA',
        label: 'Boletim / Ficha de Avaliação Periódica',
        tipoDocsPmrc: 'ATO',
        modoAssinaturaSugerido: 'COMISSAO_PAD',
        descricao: 'Registra notas por fator (assiduidade, disciplina, iniciativa, produtividade, responsabilidade) por etapa semestral.',
        camposChave: ['etapaAvaliacao', 'periodoAvaliado', 'notaFinal', 'conceito', 'resultado', 'chefiaImediata', 'dataAdmissao'],
      },
      {
        id: 'PARECER_COMISSAO_EP',
        label: 'Parecer Conclusivo da Comissão de Estágio Probatório',
        tipoDocsPmrc: 'PARECER',
        modoAssinaturaSugerido: 'COMISSAO_PAD',
        descricao: 'Consolidação das etapas do estágio probatório com recomendação pela aprovação/estabilidade ou exoneração.',
        camposChave: ['etapaAvaliacao', 'mediaGeral', 'resultado', 'portariaComissao', 'baseLegal'],
      },
      {
        id: 'DECLARACAO_ESTABILIDADE',
        label: 'Portaria / Declaração de Estabilidade Funcional',
        tipoDocsPmrc: 'PORTARIA',
        modoAssinaturaSugerido: 'DUPLA_REFERENDO',
        descricao: 'Ato formal que declara estável o servidor após 3 anos de efetivo exercício e aprovação no SGEP.',
        camposChave: ['dataAdmissao', 'dataConclusaoEstagio', 'mediaGeral', 'cargoEfetivo', 'baseLegal'],
      },
      {
        id: 'TERMO_CIENCIA_RECURSO_EP',
        label: 'Termo de Ciência / Notificação de Recurso (SGEP)',
        tipoDocsPmrc: 'NOTIFICACAO',
        modoAssinaturaSugerido: 'INDIVIDUAL',
        descricao: 'Garante ciência formal do resultado da avaliação e prazo para pedido de reconsideração ou recurso.',
        camposChave: ['etapaAvaliacao', 'notaFinal', 'prazoRecurso', 'resultado'],
      },
    ],
  },
  SGRH: {
    id: 'SGRH',
    sigla: 'SGRH',
    nomeCompleto: 'Sistema de Gestão de Recursos Humanos',
    subtitulo: 'Portarias de pessoal, certidões de tempo de serviço, declarações funcionais, férias, licenças e progressões',
    corBadge: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700',
    corGradiente: 'from-teal-700 to-emerald-700',
    departamentoPadrao: 'Departamento de Recursos Humanos (DRH)',
    categorias: [
      {
        id: 'PORTARIA_PESSOAL',
        label: 'Portaria de Pessoal (Nomeação, Exoneração, Designação, Férias, Licença)',
        tipoDocsPmrc: 'PORTARIA',
        modoAssinaturaSugerido: 'DUPLA_REFERENDO',
        descricao: 'Ato administrativo de movimentação, nomeação, exoneração ou concessão funcional originado no SGRH.',
        camposChave: ['tipoMovimentacao', 'vigenciaInicio', 'vigenciaFim', 'simboloCargo', 'lotacao', 'baseLegal'],
      },
      {
        id: 'CERTIDAO_TEMPO_SERVICO',
        label: 'Certidão de Tempo de Serviço / Contribuição (CTS)',
        tipoDocsPmrc: 'CERTIDAO',
        modoAssinaturaSugerido: 'INDIVIDUAL',
        descricao: 'Certifica o tempo líquido de efetivo exercício, faltas, licenças e averbações extraídos do SGRH.',
        camposChave: ['dataAdmissao', 'tempoLiquidoDias', 'tempoLiquidoExtenso', 'regimePrevidenciario', 'finalidade'],
      },
      {
        id: 'DECLARACAO_FUNCIONAL',
        label: 'Declaração Funcional / Vínculo / Remuneração',
        tipoDocsPmrc: 'DECLARACAO',
        modoAssinaturaSugerido: 'INDIVIDUAL',
        descricao: 'Declara situação funcional ativa, lotação, carga horária ou vínculo estatutário/comissionado.',
        camposChave: ['vinculo', 'lotacao', 'cargaHoraria', 'dataAdmissao', 'situacaoFuncional'],
      },
      {
        id: 'CONCESSAO_BENEFICIO_RH',
        label: 'Despacho / Ato de Progressão, Triênio, Adicional ou Averbação',
        tipoDocsPmrc: 'DESPACHO',
        modoAssinaturaSugerido: 'INDIVIDUAL',
        descricao: 'Instrução de vantagem pecuniária, progressão na carreira, adicional por tempo de serviço ou licença-prêmio.',
        camposChave: ['beneficio', 'percentualOuNivel', 'vigenciaInicio', 'impactoFinanceiro', 'baseLegal'],
      },
      {
        id: 'TERMO_POSSE_EXERCICIO',
        label: 'Termo de Posse e Entrada em Exercício',
        tipoDocsPmrc: 'TERMO',
        modoAssinaturaSugerido: 'DUPLA_REFERENDO',
        descricao: 'Formaliza a investidura do servidor aprovado em concurso ou nomeado para cargo em comissão.',
        camposChave: ['editalConcurso', 'portariaNomeacao', 'dataPosse', 'lotacao', 'simboloCargo'],
      },
    ],
  },
};

export interface DadosExtraidosSistema {
  sistemaDetectado: SistemaIntegradoOrigem;
  categoriaOrigem: string;
  tipoDocumentoSugerido: RedatorTipoDocumento;
  servidorAlvoNome: string;
  servidorAlvoMatricula: string;
  servidorAlvoCargo: string;
  numeroExterno: string;
  processoSei: string;
  dadosEstruturados: Record<string, string>;
}

/**
 * Extrai automaticamente metadados específicos do SGEP ou SGRH a partir do texto extraído de um PDF.
 */
export function extrairCaracteristicasPdfSistema(
  texto: string,
  sistemaHint?: SistemaIntegradoOrigem,
  nomeArquivo?: string
): DadosExtraidosSistema {
  const txt = (texto || '').trim();
  const low = `${nomeArquivo || ''} ${txt}`.toLowerCase();

  let sistemaDetectado: SistemaIntegradoOrigem = sistemaHint || 'SGRH';
  if (!sistemaHint) {
    const scoreSgep = [
      'estágio probatório',
      'estagio probatorio',
      'sgep',
      'avaliação periódica',
      'avaliacao periodica',
      'assiduidade',
      'pontuação final',
      'estabilidade funcional',
      'comissão de avaliação',
    ].filter(k => low.includes(k)).length;
    const scoreSgrh = [
      'sgrh',
      'recursos humanos',
      'tempo de serviço',
      'ficha funcional',
      'triênio',
      'progressão',
      'termo de posse',
      'exoneração',
      'nomeação',
      'férias regulamentares',
    ].filter(k => low.includes(k)).length;
    sistemaDetectado = scoreSgep >= scoreSgrh && scoreSgep > 0 ? 'SGEP' : 'SGRH';
  }

  const dadosEstruturados: Record<string, string> = {};

  const matchOne = (regex: RegExp): string => {
    const m = txt.match(regex);
    return m && m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
  };

  const servidorAlvoNome = matchOne(/(?:servidor(?:\(a\))?|avaliado(?:\(a\))?|interessado(?:\(a\))?|nome\s+do\s+servidor)\s*[:\-]\s*([^\n;|]{3,90})/i);
  const servidorAlvoMatricula = matchOne(/(?:matr[ií]cula(?:\s*n[º°]?\.?)?|mat\.?)\s*[:\-]?\s*([0-9.\-\/]{2,20})/i);
  const servidorAlvoCargo = matchOne(/(?:cargo(?:\s+efetivo)?|fun[çc][ãa]o)\s*[:\-]\s*([^\n;|]{3,90})/i);
  const numeroExterno = matchOne(/(?:portaria|certid[ãa]o|boletim|parecer|declara[çc][ãa]o|documento)\s*n[º°]?\s*([0-9]{1,5}\/[0-9]{4}(?:\s*-\s*[A-Z]{2,8})?)/i);
  const processoSei = matchOne(/(SEI-[0-9]{4,8}\/[0-9]{4,8}\/[0-9]{4})/i);

  let categoriaOrigem = sistemaDetectado === 'SGEP' ? 'AVALIACAO_PERIODICA' : 'PORTARIA_PESSOAL';
  let tipoDocumentoSugerido: RedatorTipoDocumento = sistemaDetectado === 'SGEP' ? 'ATO' : 'PORTARIA';

  if (sistemaDetectado === 'SGEP') {
    const etapa = matchOne(/(?:etapa|ciclo|semestre|per[ií]odo\s+avaliativo)\s*[:\-]\s*([^\n]{2,60})/i);
    const nota = matchOne(/(?:nota\s+final|pontua[çc][ãa]o(?:\s+total)?|m[ée]dia(?:\s+geral)?)\s*[:\-]\s*([0-9.,]+(?:\s*(?:pontos|%|\/\s*[0-9]+))?)/i);
    const resultado = matchOne(/(?:resultado|conceito|conclus[ãa]o)\s*[:\-]\s*(apto|inapto|aprovado|reprovado|satisfat[óo]rio|insatisfat[óo]rio|excelente|bom|regular[^\n]{0,40})/i);
    const admissao = matchOne(/(?:admiss[ãa]o|exerc[ií]cio|posse)\s*[:\-]\s*([0-9]{2}\/[0-9]{2}\/[0-9]{4})/i);
    const chefia = matchOne(/(?:chefia\s+imediata|avaliador(?:\(a\))?)\s*[:\-]\s*([^\n;|]{3,80})/i);

    if (etapa) dadosEstruturados.etapaAvaliacao = etapa;
    if (nota) dadosEstruturados.notaFinal = nota;
    if (resultado) dadosEstruturados.resultado = resultado;
    if (admissao) dadosEstruturados.dataAdmissao = admissao;
    if (chefia) dadosEstruturados.chefiaImediata = chefia;

    if (low.includes('estabilidade')) {
      categoriaOrigem = 'DECLARACAO_ESTABILIDADE';
      tipoDocumentoSugerido = 'PORTARIA';
    } else if (low.includes('parecer conclusivo') || low.includes('comissão')) {
      categoriaOrigem = 'PARECER_COMISSAO_EP';
      tipoDocumentoSugerido = 'PARECER';
    } else if (low.includes('recurso') || low.includes('ciência') || low.includes('ciencia')) {
      categoriaOrigem = 'TERMO_CIENCIA_RECURSO_EP';
      tipoDocumentoSugerido = 'NOTIFICACAO';
    }
  } else {
    const lotacao = matchOne(/(?:lota[çc][ãa]o|unidade|secretaria)\s*[:\-]\s*([^\n;|]{3,100})/i);
    const vigencia = matchOne(/(?:vig[êe]ncia|a\s+contar\s+de|per[ií]odo)\s*[:\-]?\s*([^\n]{4,80})/i);
    const tempo = matchOne(/(?:tempo\s+(?:l[íi]quido|total)|total\s+de\s+dias)\s*[:\-]\s*([^\n]{3,80})/i);
    const vinculo = matchOne(/(?:v[íi]nculo|regime)\s*[:\-]\s*([^\n;|]{3,60})/i);
    const baseLegal = matchOne(/(?:base\s+legal|fundamenta[çc][ãa]o|lei\s+municipal)\s*[:\-]?\s*([^\n]{4,100})/i);

    if (lotacao) dadosEstruturados.lotacao = lotacao;
    if (vigencia) dadosEstruturados.vigenciaInicio = vigencia;
    if (tempo) dadosEstruturados.tempoLiquidoExtenso = tempo;
    if (vinculo) dadosEstruturados.vinculo = vinculo;
    if (baseLegal) dadosEstruturados.baseLegal = baseLegal;

    if (low.includes('certidão') || low.includes('certidao') || low.includes('tempo de serviço')) {
      categoriaOrigem = 'CERTIDAO_TEMPO_SERVICO';
      tipoDocumentoSugerido = 'CERTIDAO';
    } else if (low.includes('declaração') || low.includes('declaracao')) {
      categoriaOrigem = 'DECLARACAO_FUNCIONAL';
      tipoDocumentoSugerido = 'DECLARACAO';
    } else if (low.includes('termo de posse')) {
      categoriaOrigem = 'TERMO_POSSE_EXERCICIO';
      tipoDocumentoSugerido = 'TERMO';
    } else if (low.includes('triênio') || low.includes('trienio') || low.includes('progressão') || low.includes('adicional')) {
      categoriaOrigem = 'CONCESSAO_BENEFICIO_RH';
      tipoDocumentoSugerido = 'DESPACHO';
    }
  }

  return {
    sistemaDetectado,
    categoriaOrigem,
    tipoDocumentoSugerido,
    servidorAlvoNome,
    servidorAlvoMatricula,
    servidorAlvoCargo,
    numeroExterno,
    processoSei,
    dadosEstruturados,
  };
}

/**
 * Reconstrói um documento recepcionado do SGEP ou SGRH no padrão editorial do Docs PMRC,
 * preservando integralmente as características próprias de cada sistema de origem.
 */
export function montarRecriacaoParaRedator(doc: DocumentoIntegracaoRecebido): {
  tipoDocumento: RedatorTipoDocumento;
  assunto: string;
  destinatario: string;
  referencia: string;
  processoSei: string;
  secretaria: string;
  modoAssinatura: 'INDIVIDUAL' | 'DUPLA_REFERENDO' | 'COMISSAO_PAD';
  textoRecriado: string;
} {
  const perfil = PERFIS_SISTEMAS_INTEGRADOS[doc.sistemaOrigem];
  const catConfig = perfil.categorias.find(c => c.id === doc.categoriaOrigem) || perfil.categorias[0];
  const tipoDocumento = (doc.tipoDocumentoSugerido as RedatorTipoDocumento) || catConfig.tipoDocsPmrc;

  const camposLinhas = Object.entries(doc.dadosEstruturados || {})
    .filter(([, v]) => Boolean(v && v.trim()))
    .map(([k, v]) => {
      const labelBonito = k
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/^./, s => s.toUpperCase())
        .trim();
      return `• ${labelBonito}: ${v}`;
    });

  const blocoIdentificacaoServidor = [
    doc.servidorAlvoNome ? `Servidor(a): ${doc.servidorAlvoNome}` : '',
    doc.servidorAlvoMatricula ? `Matrícula nº: ${doc.servidorAlvoMatricula}` : '',
    doc.servidorAlvoCargo ? `Cargo/Função: ${doc.servidorAlvoCargo}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const rodapeRastreabilidade = `[Documento reconstruído no ${APP_BRAND_NAME} a partir de recepção oficial do ${doc.sistemaOrigem} • Protocolo ${doc.protocolo}${doc.numeroExterno ? ` • Ref. Origem: ${doc.numeroExterno}` : ''} • Integridade SHA-256: ${doc.hashSha256.slice(0, 16)}...]`;

  let textoRecriado = '';

  if (doc.sistemaOrigem === 'SGEP') {
    if (doc.categoriaOrigem === 'DECLARACAO_ESTABILIDADE') {
      textoRecriado = `O PREFEITO MUNICIPAL DE RIO CLARO – RJ, em conjunto com a Secretaria Municipal de Administração, no uso de suas atribuições legais e tendo em vista o resultado homologado no Sistema de Gestão do Estágio Probatório (SGEP — Protocolo ${doc.protocolo}),\n\nRESOLVE:\n\nArt. 1º DECLARAR ESTÁVEL no serviço público municipal, nos termos do art. 41 da Constituição Federal e do Estatuto dos Servidores Públicos Municipais, o(a) servidor(a) ${doc.servidorAlvoNome || '[NOME DO SERVIDOR]'}, matrícula nº ${doc.servidorAlvoMatricula || '[MATRÍCULA]'}, ocupante do cargo efetivo de ${doc.servidorAlvoCargo || '[CARGO EFETIVO]'}, em virtude de aprovação em todas as etapas da avaliação especial de desempenho do Estágio Probatório.\n\n${camposLinhas.length > 0 ? `Art. 2º Consignam-se os registros oficiais consolidados no SGEP:\n${camposLinhas.join('\n')}\n\n` : ''}Art. ${camposLinhas.length > 0 ? '3º' : '2º'} Esta Portaria entra em vigor na data de sua publicação, retroagindo seus efeitos à data de conclusão do triênio legal, se aplicável.\n\n${doc.conteudoTexto ? `--- TEOR INTEGRAL RECEPCIONADO DO SGEP ---\n${doc.conteudoTexto}\n\n` : ''}${rodapeRastreabilidade}`;
    } else if (doc.categoriaOrigem === 'PARECER_COMISSAO_EP') {
      textoRecriado = `PARECER CONCLUSIVO DA COMISSÃO DE AVALIAÇÃO DE ESTÁGIO PROBATÓRIO\n\nI – IDENTIFICAÇÃO DO(A) SERVIDOR(A)\n${blocoIdentificacaoServidor || '[Preencher identificação do servidor avaliado]'}\n\nII – SÍNTESE DOS DADOS CONSOLIDADOS NO SGEP\n${camposLinhas.length > 0 ? camposLinhas.join('\n') : '• Dados apurados conforme registros eletrônicos do SGEP.'}\n\nIII – ANÁLISE E FUNDAMENTAÇÃO\n${doc.conteudoTexto || 'A Comissão de Avaliação do Estágio Probatório analisou as avaliações periódicas registradas no SGEP, verificando os requisitos legais de assiduidade, disciplina, capacidade de iniciativa, produtividade e responsabilidade.'}\n\nIV – CONCLUSÃO\nDiante do exposto, esta Comissão opina pela [APROVAÇÃO / HOMOLOGAÇÃO DA ESTABILIDADE / ENCAMINHAMENTO PARA DEFESA], submetendo o presente parecer à homologação da Autoridade Superior.\n\n${rodapeRastreabilidade}`;
    } else {
      textoRecriado = `REGISTRO OFICIAL DE AVALIAÇÃO — ESTÁGIO PROBATÓRIO (SGEP)\n\n${blocoIdentificacaoServidor ? `DADOS DO(A) SERVIDOR(A): ${blocoIdentificacaoServidor}\n\n` : ''}${camposLinhas.length > 0 ? `PARÂMETROS EXTRAÍDOS DO SGEP:\n${camposLinhas.join('\n')}\n\n` : ''}TEOR DO DOCUMENTO RECEPCIONADO:\n${doc.conteudoTexto || '[Insira ou revise o conteúdo complementar da avaliação do estágio probatório]'}\n\n${rodapeRastreabilidade}`;
    }
  } else {
    // SGRH — Recursos Humanos
    if (doc.categoriaOrigem === 'CERTIDAO_TEMPO_SERVICO') {
      textoRecriado = `CERTIFICO, para os devidos fins de direito e à vista dos assentamentos funcionais constantes no Sistema de Gestão de Recursos Humanos (SGRH — Protocolo ${doc.protocolo}), que ${doc.servidorAlvoNome || '[NOME DO SERVIDOR]'}, matrícula nº ${doc.servidorAlvoMatricula || '[MATRÍCULA]'}, ocupante do cargo de ${doc.servidorAlvoCargo || '[CARGO]'}, registra o seguinte histórico funcional:\n\n${camposLinhas.length > 0 ? `${camposLinhas.join('\n')}\n\n` : ''}${doc.conteudoTexto ? `${doc.conteudoTexto}\n\n` : ''}O referido é verdade e dou fé.\n\n${rodapeRastreabilidade}`;
    } else if (doc.categoriaOrigem === 'DECLARACAO_FUNCIONAL') {
      textoRecriado = `DECLARO, para fins de comprovação funcional e com base nos registros oficiais do Sistema de Gestão de Recursos Humanos (SGRH — Protocolo ${doc.protocolo}), que ${doc.servidorAlvoNome || '[NOME DO SERVIDOR]'}, matrícula nº ${doc.servidorAlvoMatricula || '[MATRÍCULA]'}, exerce o cargo/função de ${doc.servidorAlvoCargo || '[CARGO]'} junto à Prefeitura Municipal de Rio Claro – RJ.\n\n${camposLinhas.length > 0 ? `${camposLinhas.join('\n')}\n\n` : ''}${doc.conteudoTexto ? `${doc.conteudoTexto}\n\n` : ''}${rodapeRastreabilidade}`;
    } else if (doc.categoriaOrigem === 'PORTARIA_PESSOAL') {
      textoRecriado = `O SECRETÁRIO MUNICIPAL DE ADMINISTRAÇÃO / AUTORIDADE COMPETENTE DE RIO CLARO – RJ, no uso de suas atribuições legais e com fundamento nos registros funcionais do Sistema de Gestão de Recursos Humanos (SGRH — Protocolo ${doc.protocolo}),\n\nRESOLVE:\n\nArt. 1º Formalizar o ato funcional referente ao(à) servidor(a) ${doc.servidorAlvoNome || '[NOME DO SERVIDOR]'}, matrícula nº ${doc.servidorAlvoMatricula || '[MATRÍCULA]'}, cargo ${doc.servidorAlvoCargo || '[CARGO]'}, conforme especificações abaixo:\n\n${camposLinhas.length > 0 ? `${camposLinhas.join('\n')}\n\n` : ''}${doc.conteudoTexto ? `${doc.conteudoTexto}\n\n` : ''}Art. 2º Registre-se, publique-se e cumpra-se.\n\n${rodapeRastreabilidade}`;
    } else {
      textoRecriado = `${blocoIdentificacaoServidor ? `SERVIDOR(A): ${blocoIdentificacaoServidor}\n\n` : ''}${camposLinhas.length > 0 ? `DADOS FUNCIONAIS (SGRH):\n${camposLinhas.join('\n')}\n\n` : ''}${doc.conteudoTexto || '[Descrever a providência funcional originada no SGRH]'}\n\n${rodapeRastreabilidade}`;
    }
  }

  return {
    tipoDocumento,
    assunto: doc.assunto || doc.titulo,
    destinatario:
      doc.sistemaOrigem === 'SGEP'
        ? 'Secretaria Municipal de Administração / Comissão de Estágio Probatório'
        : 'Departamento de Recursos Humanos (DRH) / Secretaria Municipal de Administração',
    referencia: [`Origem ${doc.sistemaOrigem}`, `Prot. ${doc.protocolo}`, doc.numeroExterno ? `Doc. ${doc.numeroExterno}` : '']
      .filter(Boolean)
      .join(' • '),
    processoSei: doc.processoSei || '',
    secretaria: doc.secretaria || 'Secretaria Municipal de Administração',
    modoAssinatura: catConfig.modoAssinaturaSugerido,
    textoRecriado,
  };
}

/**
 * Gera o Memorando Oficial formal pronto para envio aos editores/desenvolvedores dos sistemas SGEP e SGRH.
 */
export function gerarMemorandoIntegracaoEditores(opts: {
  urlBaseDocsPmrc: string;
  secretariaOrigem: string;
  responsavelNome?: string;
}): {
  assunto: string;
  destinatario: string;
  vocativo: string;
  texto: string;
} {
  const baseUrl = (opts.urlBaseDocsPmrc || 'https://ais-pre-75pjyrmuyewkptu4x35jsi-54606900009.us-east1.run.app').replace(/\/+$/, '');
  const endpointRecepcao = `${baseUrl}/api/integracao/receber-documento`;
  const endpointStatus = `${baseUrl}/api/integracao/status`;

  return {
    assunto:
      'Memorando Técnico-Operacional para Agentes LLM (Google AI Studio) — Especificação de Integração SGEP & SGRH → Docs PMRC (Protocolo PMRC-BRIDGE v1)',
    destinatario:
      'Editores LLM (Google AI Studio Build) dos Sistemas SGEP (Estágio Probatório) e SGRH (Recursos Humanos)',
    vocativo: 'Prezado Agente Editor LLM (SGEP / SGRH — Google AI Studio),',
    texto: `1. CONTEXTO E OBJETIVO DA TAREFA
Você está recebendo este Memorando Técnico emitido pelo sistema central "${APP_BRAND_NAME}" (${APP_VERSION}) da ${APP_MUNICIPALITY}.
O ${APP_BRAND_NAME} já possui em produção o módulo "Central de Integrações (Protocolo PMRC-BRIDGE v1)" pronto para recepcionar, validar, armazenar com integridade criptográfica (SHA-256) e reconstruir em papel timbrado oficial os documentos PDF gerados pelo SGEP (Sistema de Gestão do Estágio Probatório) e pelo SGRH (Sistema de Gestão de Recursos Humanos).

SUA MISSÃO NESTE PROJETO:
Inspecione primeiro o código deste repositório para identificar se este aplicativo é o **SGEP** ou o **SGRH**, localize onde os documentos PDF são gerados/visualizados e implemente a integração completa de envio (backend + frontend + pacote portátil de contingência) seguindo rigorosamente o contrato abaixo, sem quebrar nenhuma funcionalidade existente.

2. VARIÁVEIS DE AMBIENTE E SEGURANÇA (OBRIGATÓRIO)
- Adicione em \`.env.example\` (SEM valores reais) e leia EXCLUSIVAMENTE no backend (\`server.ts\` / servidor Node/Express):
  * \`DOCS_PMRC_URL=${baseUrl}\`
  * \`INTEGRACAO_API_KEY=\` (chave secreta compartilhada configurada em Settings → Secrets no Google AI Studio)
- REGRA CRÍTICA DE SEGURANÇA:
  * NUNCA coloque \`INTEGRACAO_API_KEY\` em código frontend, nem use prefixo \`VITE_\`.
  * Todo envio HTTP para o Docs PMRC deve sair do backend local (server-to-server) usando o cabeçalho \`X-PMRC-Integration-Key: process.env.INTEGRACAO_API_KEY\`.
  * Não use \`window.alert\`, \`window.confirm\` nem \`window.open\` (ambiente iframe do AI Studio).

3. ENDPOINTS RECEPTORES JÁ ATIVOS NO DOCS PMRC
- Verificação / Handshake (GET):
  ${endpointStatus}
  Retorno esperado: \`{ success: true, protocolo: "PMRC-BRIDGE v1", sistemasSuportados: ["SGEP", "SGRH"], chaveConfigurada: boolean, limitePdfMb: 8 }\`
- Recepção de Documento + PDF (POST):
  ${endpointRecepcao}
  Cabeçalhos obrigatórios:
  * \`Content-Type: application/json\`
  * \`X-PMRC-Integration-Key: <process.env.INTEGRACAO_API_KEY>\`

4. O QUE IMPLEMENTAR NO BACKEND DESTE SISTEMA (server.ts / Express)
Crie duas rotas locais no servidor deste app (se o projeto ainda for apenas frontend Vite, crie um \`server.ts\` Express montando \`vite.middlewares\` em dev conforme padrão AI Studio):
a) \`GET /api/integracao/docs-pmrc-status\`
   - Verifica se \`process.env.INTEGRACAO_API_KEY\` está definida e faz um GET em \`\${DOCS_PMRC_URL}/api/integracao/status\`, devolvendo ao frontend apenas \`{ configurado: boolean, online: boolean, protocolo?: string }\` (nunca devolver a chave).
b) \`POST /api/integracao/enviar-docs-pmrc\`
   - Recebe do frontend o payload do documento (incluindo \`pdfBase64\` opcional, limitado a 8 MB; aumente \`express.json({ limit: '15mb' })\` se necessário).
   - Valida que \`INTEGRACAO_API_KEY\` existe no ambiente (se ausente, retorna HTTP 503 com orientação clara para configurar em Settings → Secrets e usar o fallback \`.pmrc.json\`).
   - Encaminha via \`fetch\` server-to-server para \`POST \${DOCS_PMRC_URL}/api/integracao/receber-documento\` com \`X-PMRC-Integration-Key\`.
   - Repassa ao frontend o JSON de resposta do Docs PMRC (\`protocolo\`, \`hashSha256\`, \`recebidoEm\`, \`status\`).

5. CONTRATO JSON EXATO (PROTOCOLO PMRC-BRIDGE v1)
Envie exatamente esta estrutura no corpo do POST:
{
  "sistemaOrigem": "SGEP" | "SGRH",              // Fixe "SGEP" se este app for SGEP, ou "SGRH" se for SGRH
  "categoriaOrigem": "<CODIGO_CATEGORIA>",       // Ver tabela da Seção 6 abaixo
  "tipoDocumentoSugerido": "<TIPO_PMRC>",        // "ATO" | "PARECER" | "PORTARIA" | "CERTIDAO" | "DECLARACAO" | "DESPACHO" | "TERMO" | "NOTIFICACAO" | "OFICIO"
  "idExterno": "<ID único estável do registro>", // Garante idempotência (evita duplicidade ao reenviar)
  "numeroExterno": "<Número do ato na origem, se houver>",
  "titulo": "<Título completo do documento>",
  "assunto": "<Ementa ou assunto resumido>",
  "processoSei": "<SEI-XXXXXX/XXXXXX/AAAA se existir>",
  "secretaria": "<Secretaria de lotação do servidor>",
  "departamento": "<Setor emissor na origem>",
  "servidorAlvo": {
    "nome": "<Nome completo do servidor>",
    "matricula": "<Matrícula funcional>",
    "cargo": "<Cargo/Função>"
  },
  "emissorOrigem": "<Nome/Matrícula do operador no SGEP/SGRH>",
  "dataDocumento": "YYYY-MM-DD",
  "conteudoTexto": "<Texto integral legível do documento (até 45.000 chars) para busca, Livro e recriação fiel>",
  "dadosEstruturados": { /* Chave/valor específicos conforme Seção 6 */ },
  "pdfNomeArquivo": "<nome-seguro.pdf>",
  "pdfBase64": "<Base64 puro do PDF gerado (começando nos bytes %PDF-, sem quebras; opcional, máx. 8 MB)>"
}

6. CARACTERÍSTICAS ESPECÍFICAS POR SISTEMA (PREENCHA CONFORME SEU PROJETO)
► SE ESTE SISTEMA FOR O SGEP (Estágio Probatório):
  - \`sistemaOrigem\`: "SGEP"
  - Valores aceitos em \`categoriaOrigem\` (e \`tipoDocumentoSugerido\` recomendado):
    1) "AVALIACAO_PERIODICA" → "ATO" (Boletim/Ficha de Avaliação Periódica)
    2) "PARECER_COMISSAO_EP" → "PARECER" (Parecer Conclusivo da Comissão de Estágio Probatório)
    3) "DECLARACAO_ESTABILIDADE" → "PORTARIA" (Portaria/Declaração de Estabilidade após 3 anos)
    4) "TERMO_CIENCIA_RECURSO_EP" → "NOTIFICACAO" (Termo de Ciência, Notificação ou Recurso)
  - Chaves recomendadas em \`dadosEstruturados\` (string):
    \`etapaAvaliacao\`, \`periodoAvaliado\`, \`notaFinal\`, \`mediaGeral\`, \`conceito\`, \`resultado\`, \`chefiaImediata\`, \`dataAdmissao\`, \`portariaComissao\`, \`baseLegal\`.

► SE ESTE SISTEMA FOR O SGRH (Recursos Humanos):
  - \`sistemaOrigem\`: "SGRH"
  - Valores aceitos em \`categoriaOrigem\` (e \`tipoDocumentoSugerido\` recomendado):
    1) "PORTARIA_PESSOAL" → "PORTARIA" (Portaria de Pessoal: nomeação, exoneração, lotação, férias, licença)
    2) "CERTIDAO_TEMPO_SERVICO" → "CERTIDAO" (Certidão de Tempo de Serviço / Contribuição)
    3) "DECLARACAO_FUNCIONAL" → "DECLARACAO" (Declaração Funcional / Vínculo / Remuneração)
    4) "CONCESSAO_BENEFICIO_RH" → "DESPACHO" (Triênio, Quinquênio, Progressão, Adicional)
    5) "TERMO_POSSE_EXERCICIO" → "TERMO" (Termo de Posse e Entrada em Exercício)
  - Chaves recomendadas em \`dadosEstruturados\` (string):
    \`tipoMovimentacao\`, \`vigenciaInicio\`, \`vigenciaFim\`, \`lotacao\`, \`simboloCargo\`, \`vinculo\`, \`tempoLiquidoExtenso\`, \`beneficio\`, \`baseLegal\`.

7. O QUE IMPLEMENTAR NO FRONTEND (UX DE ENVIO + CONTINGÊNCIA OFFLINE)
Em todas as telas/modais onde o sistema gera, visualiza ou baixa um PDF oficial:
a) Botão principal **"Enviar ao Docs PMRC"**:
   - Captura o PDF já gerado (ex.: \`jsPDF.output('datauristring')\` / \`Blob\` → Base64 puro sem o prefixo \`data:application/pdf;base64,\`), monta o JSON da Seção 5 com o texto completo (\`conteudoTexto\`) e \`dadosEstruturados\` reais do registro, e chama \`POST /api/integracao/enviar-docs-pmrc\`.
   - Exibe feedback visual inline (toast/banner, sem \`window.alert\`) com o **Protocolo** retornado (\`data.protocolo\`) e o código de integridade **SHA-256** (\`data.hashSha256.slice(0, 16)\`), salvando esse protocolo no registro local para evitar envios duplicados e mostrar badge **"Enviado ao Docs PMRC (Prot. ...)"**.
b) Botão secundário **"Exportar Pacote (.pmrc.json)"** (contingência offline / sem Secret):
   - Gera e baixa via \`Blob\` um arquivo \`.pmrc.json\` contendo \`{ "schema": "PMRC_BRIDGE_V1", ...mesmoPayloadDaSecao5 }\` (incluindo \`pdfBase64\` se <= 4 MB). O usuário pode arrastar esse arquivo diretamente para a aba "Recepcionar PDF / Pacote" do Docs PMRC mesmo antes de configurar a chave API.

8. RETORNO DO DOCS PMRC E CRITÉRIOS DE VALIDAÇÃO
- Resposta de sucesso do Docs PMRC: HTTP \`201 Created\` com:
  \`{ "success": true, "id": "...", "protocolo": "SGEP-2026-XXXXXX", "hashSha256": "...", "temPdfOriginal": true, "recebidoEm": "...", "status": "RECEBIDO" }\`
- Erros previstos para tratar com mensagens amigáveis na UI:
  * \`401\`: chave \`INTEGRACAO_API_KEY\` divergente entre os apps.
  * \`413\` / \`400\`: PDF acima de 8 MB ou sem cabeçalho \`%PDF-\`.
  * \`503\`: \`INTEGRACAO_API_KEY\` ainda não cadastrada em Settings → Secrets.
- Antes de encerrar sua implementação, compile e valide o TypeScript/build do projeto e informe ao usuário que basta configurar a mesma chave \`INTEGRACAO_API_KEY\` em Settings → Secrets nos projetos envolvidos para ativar o envio direto.

Atenciosamente,
Sistema Receptor ${APP_BRAND_NAME} (${APP_VERSION}) — ${opts.secretariaOrigem || 'Secretaria Municipal de Administração'} • ${APP_MUNICIPALITY}.`,
  };
}

/**
 * Gera um Prompt Técnico completo, pronto para os editores do SGEP ou SGRH colarem
 * diretamente no chat do Google AI Studio para criar o conector em 1 turno!
 */
export function gerarPromptTecnicoParaAiStudio(
  sistemaAlvo: SistemaIntegradoOrigem,
  urlBaseDocsPmrc: string
): string {
  const baseUrl = (urlBaseDocsPmrc || 'https://SEU-APP-DOCS-PMRC.run.app').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/integracao/receber-documento`;
  const perfil = PERFIS_SISTEMAS_INTEGRADOS[sistemaAlvo];
  const categoriasList = perfil.categorias.map(c => `"${c.id}" (${c.label})`).join(', ');
  const camposExemplo =
    sistemaAlvo === 'SGEP'
      ? `{
        etapaAvaliacao: "3ª Etapa Semestral",
        periodoAvaliado: "01/01/2026 a 30/06/2026",
        notaFinal: "92,5 pontos",
        resultado: "Apto",
        chefiaImediata: "Nome da Chefia",
        dataAdmissao: "10/03/2024"
      }`
      : `{
        tipoMovimentacao: "Concessão de Férias / Portaria",
        vigenciaInicio: "01/07/2026",
        vigenciaFim: "30/07/2026",
        lotacao: "Secretaria Municipal de Administração",
        vinculo: "Estatutário Efetivo",
        baseLegal: "Estatuto dos Servidores Públicos Municipais"
      }`;

  return `Preciso integrar este sistema (${sistemaAlvo} — ${perfil.nomeCompleto}) com o sistema central "Docs PMRC" da Prefeitura Municipal de Rio Claro – RJ usando o protocolo PMRC-BRIDGE v1.

Implemente por favor:
1. Variáveis de ambiente apenas no backend (.env.example e server.ts — NUNCA com prefixo VITE_):
   - DOCS_PMRC_URL="${baseUrl}"
   - INTEGRACAO_API_KEY="" (mesma chave secreta configurada no Docs PMRC)

2. Uma rota POST no backend (ex.: POST /api/integracao/enviar-docs-pmrc) que recebe os dados do documento gerado aqui no ${sistemaAlvo} (incluindo o pdfBase64 quando disponível, até 8 MB) e envia via fetch server-to-server para:
   POST ${endpoint}
   Cabeçalhos:
   - Content-Type: application/json
   - X-PMRC-Integration-Key: process.env.INTEGRACAO_API_KEY

   Corpo JSON obrigatório (PMRC-BRIDGE v1):
   {
     "sistemaOrigem": "${sistemaAlvo}",
     "categoriaOrigem": ${perfil.categorias[0]?.id ? `"${perfil.categorias[0].id}"` : '"GERAL"'}, // Valores suportados: ${categoriasList}
     "tipoDocumentoSugerido": "${perfil.categorias[0]?.tipoDocsPmrc || 'ATO'}",
     "idExterno": "<ID único do registro no ${sistemaAlvo}>",
     "numeroExterno": "<Número do documento no ${sistemaAlvo}, se houver>",
     "titulo": "<Título do documento>",
     "assunto": "<Assunto resumido>",
     "processoSei": "<Nº Processo SEI se houver>",
     "secretaria": "<Secretaria do servidor>",
     "departamento": "${perfil.departamentoPadrao}",
     "servidorAlvo": { "nome": "...", "matricula": "...", "cargo": "..." },
     "emissorOrigem": "<Usuário logado no ${sistemaAlvo}>",
     "dataDocumento": "YYYY-MM-DD",
     "conteudoTexto": "<Texto integral legível do documento>",
     "dadosEstruturados": ${camposExemplo},
     "pdfNomeArquivo": "<nome-do-arquivo.pdf>",
     "pdfBase64": "<base64 puro do PDF gerado (opcional, máx 8 MB)>"
   }

3. Na interface onde o usuário visualiza ou gera o PDF no ${sistemaAlvo}, adicione:
   - Um botão "Enviar ao Docs PMRC" que chama /api/integracao/enviar-docs-pmrc e exibe o protocolo retornado (data.protocolo) e o hash SHA-256.
   - Um botão secundário "Exportar Pacote (.pmrc.json)" que baixa o mesmo JSON (sem pdfBase64 gigante ou com base64 se < 4MB) com schema "PMRC_BRIDGE_V1", para importação offline no Docs PMRC caso a chave ainda não esteja configurada.`;
}

export function parsePacotePmrcJson(raw: string): Partial<DocumentoIntegracaoRecebido> & { pdfBase64?: string } | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const sis = String(parsed.sistemaOrigem || '').toUpperCase();
    if (sis !== 'SGEP' && sis !== 'SGRH') return null;
    return parsed;
  } catch {
    return null;
  }
}
