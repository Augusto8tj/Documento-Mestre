import { MembroComissao, RegistroNumeracao } from '../mockData';
import { APP_BRAND_NAME, APP_MUNICIPALITY, APP_VERSION } from '../config/appVersion';

export type TipoProcessoDossie = 'SINDICANCIA' | 'PAD' | 'CAC_TAC' | 'PROCESSO_ADM';

export type StatusProcessoDossie =
  | 'INSTAURADO'
  | 'EM_INSTRUCAO'
  | 'DEFESA'
  | 'RELATORIO_FINAL'
  | 'JULGAMENTO'
  | 'ENCERRADO'
  | 'ARQUIVADO';

export type FaseRitoNumero = 1 | 2 | 3 | 4;

export interface EtapaRitoTemplate {
  id: string;
  fase: FaseRitoNumero;
  faseTitulo: string;
  ordem: number;
  titulo: string;
  descricao: string;
  modeloId?: string;
  tipoDocumento: string;
  obrigatoria: boolean;
  modoAssinaturaRecomendado: 'INDIVIDUAL' | 'COMISSAO_PAD' | 'TAC_CAC';
  baseLegal?: string;
  /** Palavras-chave para reconhecer automaticamente se uma peça do Livro cumpre esta etapa. */
  palavrasChaveMatch: string[];
}

export interface ProrrogacaoDossie {
  id: string;
  data: string; // YYYY-MM-DD
  diasAdicionados: number;
  portaria?: string;
  motivo?: string;
}

export interface DossieVariaveisDocumentos {
  // Parte / Servidor Investigado, Indiciado ou Compromissário
  investigadoNome: string;
  investigadoMatricula: string;
  investigadoCargo: string;
  investigadoLotacao: string;
  investigadoRg: string;
  investigadoCpf: string;
  investigadoEstadoCivil: string;
  investigadoEndereco: string;
  investigadoContato: string;
  // Defesa Técnica / Procurador (quando constituído)
  advogadoNome: string;
  advogadoOab: string;
  advogadoUf: string;
  // Autoridade Instauradora, Local & Dados Complementares da Comissão
  autoridadeNome: string;
  autoridadeCargo: string;
  localReuniao: string;
  documentoOrigem: string;
  dataInstalacao: string; // YYYY-MM-DD
  suplente1Nome: string;
  suplente2Nome: string;
  // Fatos, Enquadramento & Testemunhas (base p/ preenchimento e redação IA)
  dataFato: string;
  localFato: string;
  resumoFatos: string;
  enquadramentoLegal: string;
  testemunhasResumo: string;
  valorPrejuizo: string;
}

export const DEFAULT_DOSSIE_VARIAVEIS: DossieVariaveisDocumentos = {
  investigadoNome: '',
  investigadoMatricula: '',
  investigadoCargo: '',
  investigadoLotacao: '',
  investigadoRg: '',
  investigadoCpf: '',
  investigadoEstadoCivil: '',
  investigadoEndereco: '',
  investigadoContato: '',
  advogadoNome: '',
  advogadoOab: '',
  advogadoUf: 'RJ',
  autoridadeNome: '',
  autoridadeCargo: '',
  localReuniao: 'Sala de Reuniões da Sede Administrativa da Prefeitura Municipal de Rio Claro – RJ',
  documentoOrigem: '',
  dataInstalacao: '',
  suplente1Nome: '',
  suplente2Nome: '',
  dataFato: '',
  localFato: '',
  resumoFatos: '',
  enquadramentoLegal: '',
  testemunhasResumo: '',
  valorPrejuizo: '',
};

export type ModoTriagemAutos =
  | 'SINDICANCIA_PAD'
  | 'PROCESSO_ADM'
  | 'REQUERIMENTO_RH'
  | 'OFICIO_DEMANDA';

export interface TriagemAutosPeca {
  id: string;
  arquivo: string;
  folhas: string;
  tipoPeca: string;
  numeroDocumento?: string;
  dataDocumento?: string;
  etapaRitoId?: string;
  resumo: string;
  situacao: 'REGULAR' | 'ATENCAO' | 'PENDENTE' | 'VENCIDO';
}

export interface TriagemAutosPendencia {
  id: string;
  severidade: 'ALTA' | 'MEDIA' | 'BAIXA';
  categoria: 'NULIDADE' | 'PRAZO' | 'DOCUMENTO_FALTANTE' | 'CERTIDAO_VENCIDA' | 'PROVIDENCIA';
  titulo: string;
  descricao: string;
  etapaSugeridaId?: string;
  acaoRecomendada?: string;
}

export interface TriagemAutosArquivoDrive {
  nomeArquivo: string;
  fileUrl?: string;
  folderUrl?: string;
  arquivadoEm: string;
}

export interface TriagemProximoPasso {
  ordem: number;
  titulo: string;
  descricao: string;
  acaoTipo?:
    | 'CRIAR_DOSSIE'
    | 'ATUALIZAR_DOSSIE'
    | 'GERAR_PECA'
    | 'ABRIR_REDATOR'
    | 'ARQUIVAR_DRIVE'
    | 'PROVIDENCIA';
  etapaRitoId?: string;
}

export interface TriagemAutosSalva {
  ultimaTriagemEm: string;
  modo: ModoTriagemAutos;
  modoDetectadoAutomaticamente?: boolean;
  tipoDossieSugerido?: TipoProcessoDossie;
  tituloSugerido?: string;
  sigilosoSugerido?: boolean;
  prazoDiasSugerido?: number;
  urgencia?: 'ALTA' | 'MEDIA' | 'NORMAL';
  remetenteIdentificado?: string;
  modeloUtilizado: string;
  modoPrivacidade: 'OLLAMA_LOCAL' | 'LGPD_MASCARADO' | 'HEURISTICO_LOCAL';
  totalArquivosLidos: number;
  totalPaginasLidas: number;
  paginasViaOcr: number;
  faseAtualResumo: string;
  statusSugerido?: StatusProcessoDossie;
  nivelRiscoGeral: 'REGULAR' | 'ATENCAO' | 'CRITICO';
  resumoSituacao: string;
  analisePrazos: string;
  proximaEtapaId?: string;
  proximaAcaoSugerida: string;
  proximosPassosOrdenados?: TriagemProximoPasso[];
  pecasIdentificadas: TriagemAutosPeca[];
  pendencias: TriagemAutosPendencia[];
  checklistDocumentos?: Array<{
    item: string;
    presente: boolean;
    observacao?: string;
  }>;
  prorrogacoesDetectadas?: Array<{
    data: string;
    diasAdicionados: number;
    portaria?: string;
    motivo?: string;
  }>;
  dadosExtraidos?: {
    numeroProcesso?: string;
    portariaInstauracao?: string;
    dataInstauracao?: string;
    investigadoNome?: string;
    investigadoMatricula?: string;
    investigadoCargo?: string;
    investigadoLotacao?: string;
    autoridadeNome?: string;
    autoridadeCargo?: string;
    resumoFatos?: string;
    enquadramentoLegal?: string;
    comissaoMembros?: Array<{ funcao: string; nome: string; matricula?: string; cargo?: string }>;
  };
  minutaSugerida?: {
    tipoDocumento: string;
    destinatario: string;
    assunto: string;
    referencia: string;
    corpoSugerido: string;
  };
  arquivosDrive?: TriagemAutosArquivoDrive[];
}

export interface DossieProcesso {
  id: string;
  tipo: TipoProcessoDossie;
  status: StatusProcessoDossie;
  titulo: string;
  numeroProcesso: string; // Ex: SEI-200010/000123/2026 ou Proc. Adm. 042/2026
  portariaInstauracao: string; // Ex: Portaria nº 015/2026
  secretaria: string;
  dataInstauracao: string; // YYYY-MM-DD
  prazoDias: number; // 30 Sindicância, 60 PAD, 30 CAC/TAC, 30 Proc Adm
  prorrogacoes: ProrrogacaoDossie[];
  sigiloso: boolean;
  comissao: MembroComissao[]; // [Presidente, Secretário, Vogal]
  variaveisDocumentos?: Partial<DossieVariaveisDocumentos>;
  observacoes: string;
  documentosVinculadosKeys: string[]; // chaves estáveis de RegistroNumeracao
  etapasConcluidasManuais: string[]; // ids de EtapaRitoTemplate marcadas manualmente
  /** Índice estruturado e leve da última triagem inteligente de PDFs/autos (sem base64 pesado) */
  triagemAutos?: TriagemAutosSalva;
  criadoEm: string;
  criadoPor: string;
  atualizadoEm: string;
}

export interface SituacaoPrazoDossie {
  prazoTotalDias: number;
  diasDecorridos: number;
  diasRestantes: number;
  dataLimiteISO: string;
  dataLimiteFormatada: string;
  percentualConsumido: number;
  nivelAlerta: 'OK' | 'ATENCAO' | 'CRITICO' | 'VENCIDO' | 'ENCERRADO';
}

export interface AlertaRitoDossie {
  id: string;
  severidade: 'ALTA' | 'MEDIA' | 'INFO';
  titulo: string;
  descricao: string;
  etapaSugeridaId?: string;
  acaoLabel?: string;
}

export interface DossieContextoIA {
  tipo: TipoProcessoDossie;
  tipoLabel: string;
  status: StatusProcessoDossie;
  secretaria: string;
  sigiloso: boolean;
  temNumeroProcesso: boolean;
  temPortariaInstauracao: boolean;
  totalMembrosComissao: number;
  totalVariaveisPreenchidas?: number;
  prazoTotalDias: number;
  diasDecorridos: number;
  diasRestantes: number;
  nivelPrazo: SituacaoPrazoDossie['nivelAlerta'];
  totalDocumentosVinculados: number;
  faseAtualNumero: FaseRitoNumero;
  faseAtualTitulo: string;
  etapasConcluidas: Array<{ id: string; titulo: string; modeloId?: string; fase: number }>;
  proximasEtapasPendentes: Array<{
    id: string;
    titulo: string;
    modeloId?: string;
    fase: number;
    obrigatoria: boolean;
  }>;
  alertasRito: Array<{ severidade: string; titulo: string; descricao: string }>;
}

export const TIPO_PROCESSO_META: Record<
  TipoProcessoDossie,
  {
    label: string;
    sigla: string;
    prazoPadraoDias: number;
    corBadge: string;
    descricao: string;
  }
> = {
  SINDICANCIA: {
    label: 'Sindicância Administrativa',
    sigla: 'SIND',
    prazoPadraoDias: 30,
    corBadge: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    descricao: 'Apuração preliminar/sumária de irregularidades (prazo padrão 30 dias, prorrogável).',
  },
  PAD: {
    label: 'Processo Administrativo Disciplinar (PAD)',
    sigla: 'PAD',
    prazoPadraoDias: 60,
    corBadge: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    descricao: 'Rito ordinário completo com contraditório, ampla defesa e indiciação (prazo padrão 60 dias).',
  },
  CAC_TAC: {
    label: 'Compromisso de Ajustamento de Conduta (CAC/TAC)',
    sigla: 'TAC',
    prazoPadraoDias: 30,
    corBadge: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    descricao: 'Resolução consensual para infrações disciplinares de menor potencial ofensivo.',
  },
  PROCESSO_ADM: {
    label: 'Processo Administrativo / Dossiê Temático',
    sigla: 'PROC',
    prazoPadraoDias: 30,
    corBadge: 'bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
    descricao: 'Coleção cronológica de ofícios, memorandos, despachos e pareceres de um mesmo processo.',
  },
};

export const STATUS_PROCESSO_LABELS: Record<StatusProcessoDossie, string> = {
  INSTAURADO: 'Instaurado',
  EM_INSTRUCAO: 'Em Instrução / Oitivas',
  DEFESA: 'Indiciação / Ampla Defesa',
  RELATORIO_FINAL: 'Relatório Final',
  JULGAMENTO: 'Aguardando Julgamento',
  ENCERRADO: 'Encerrado',
  ARQUIVADO: 'Arquivado',
};

export const FASES_RITO_TITULOS: Record<FaseRitoNumero, string> = {
  1: '1. Instauração e Instalação',
  2: '2. Instrução, Provas e Oitivas',
  3: '3. Indiciação, Vista e Ampla Defesa',
  4: '4. Relatório Final, TAC e Julgamento',
};

export const TRILHA_SINDICANCIA: EtapaRitoTemplate[] = [
  {
    id: 'sind-denuncia',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 1,
    titulo: 'Registro de Ocorrência / Denúncia a Termo',
    descricao: 'Formaliza a notícia do fato irregular recebida verbalmente ou por relato inicial.',
    modeloId: 'MOD-087',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    baseLegal: 'Estatuto dos Servidores / Dever de Apuração',
    palavrasChaveMatch: ['ocorrência funcional', 'denúncia reduzida a termo', 'registro de ocorrência'],
  },
  {
    id: 'sind-representacao',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 2,
    titulo: 'Representação Disciplinar da Chefia',
    descricao: 'Encaminhamento formal da chefia à autoridade superior comunicando indícios de falta funcional.',
    modeloId: 'MOD-088',
    tipoDocumento: 'OFICIO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['representação disciplinar', 'falta funcional'],
  },
  {
    id: 'sind-portaria',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 3,
    titulo: 'Portaria de Instauração de Sindicância',
    descricao: 'Ato oficial da autoridade que instaura a Sindicância, designa a comissão e abre o prazo legal.',
    modeloId: 'MOD-099',
    tipoDocumento: 'PORTARIA',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    baseLegal: 'Princípio da Legalidade / Publicidade Oficial',
    palavrasChaveMatch: ['instauração de sindicância', 'portaria de sindicância', 'comissão de sindicância'],
  },
  {
    id: 'sind-ata-instalacao',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 4,
    titulo: 'Ata de Instalação e Deliberações da Comissão',
    descricao: 'Registra o início oficial dos trabalhos da Comissão de Sindicância, designa secretário e define diligências.',
    modeloId: 'MOD-100',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['ata de instalação', 'instalação e deliberações', 'início dos trabalhos'],
  },
  {
    id: 'sind-notificacao',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 5,
    titulo: 'Notificação Inicial do Servidor Investigado',
    descricao: 'Garante ciência formal da sindicância contraditória e direito de acompanhar provas e arrolar testemunhas.',
    modeloId: 'MOD-091',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    baseLegal: 'Art. 5º, LV da CF/88 (Contraditório e Ampla Defesa)',
    palavrasChaveMatch: ['citação inicial', 'notificação do servidor', 'mandado de citação'],
  },
  {
    id: 'sind-intimacao-testemunha',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 6,
    titulo: 'Intimação de Testemunha e Comunicação à Chefia',
    descricao: 'Convoca testemunha para depoimento e comunica previamente a chefia imediata se for servidor público.',
    modeloId: 'MOD-103',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['intimação de testemunha', 'comunicação à chefia'],
  },
  {
    id: 'sind-oitiva',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 7,
    titulo: 'Termo de Oitiva de Testemunha / Declarante',
    descricao: 'Reduz a termo os depoimentos colhidos durante a fase instrutória.',
    modeloId: 'MOD-093',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de oitiva', 'oitiva de testemunha', 'declarante'],
  },
  {
    id: 'sind-interrogatorio',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 8,
    titulo: 'Termo de Interrogatório do Investigado',
    descricao: 'Colhe a versão pessoal do(a) servidor(a) investigado(a) após as testemunhas e provas documentais.',
    modeloId: 'MOD-102',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de interrogatório', 'interrogatório do'],
  },
  {
    id: 'sind-inspecao',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 9,
    titulo: 'Relatório de Inspeção In Loco / Vistoria',
    descricao: 'Documenta constatações físicas, vistorias em unidades ou conferência de bens e registros.',
    modeloId: 'MOD-094',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['inspeção in loco', 'vistoria técnica'],
  },
  {
    id: 'sind-juntada',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 10,
    titulo: 'Termo de Juntada de Documentos',
    descricao: 'Formaliza a anexação de folhas de ponto, e-mails, notas fiscais, laudos ou ofícios aos autos.',
    modeloId: 'MOD-097',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de juntada', 'juntada de documentos'],
  },
  {
    id: 'sind-vista',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 11,
    titulo: 'Termo de Abertura de Vista e Cópias dos Autos',
    descricao: 'Comprova a disponibilização integral dos autos ao servidor ou advogado para manifestação.',
    modeloId: 'MOD-107',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    baseLegal: 'Súmula Vinculante nº 14 STF',
    palavrasChaveMatch: ['abertura de vista', 'entrega de cópias'],
  },
  {
    id: 'sind-oficio-prorrogacao',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 12,
    titulo: 'Ofício de Pedido de Prorrogação de Prazo',
    descricao: 'Solicita prorrogação tempestiva antes do término do prazo inicial para evitar nulidade por excesso de prazo.',
    modeloId: 'MOD-104',
    tipoDocumento: 'OFICIO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['solicitação de prorrogação', 'prorrogação de prazo'],
  },
  {
    id: 'sind-portaria-prorrogacao',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 13,
    titulo: 'Portaria de Prorrogação de Prazo',
    descricao: 'Ato da autoridade instauradora concedendo novo prazo à Comissão de Sindicância.',
    modeloId: 'MOD-105',
    tipoDocumento: 'PORTARIA',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['portaria de prorrogação', 'prorroga o prazo'],
  },
  {
    id: 'sind-relatorio-final',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 14,
    titulo: 'Relatório Final Conclusivo da Sindicância',
    descricao: 'Conclusão fundamentada sugerindo arquivamento, celebração de CAC/TAC, penalidade leve ou instauração de PAD.',
    modeloId: 'MOD-101',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['relatório final conclusivo de sindicância', 'relatório final de sindicância'],
  },
  {
    id: 'sind-decisao',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 15,
    titulo: 'Decisão / Julgamento da Autoridade Superior',
    descricao: 'Despacho decisório da autoridade competente acolhendo ou motivando divergência sobre o Relatório Final.',
    modeloId: 'MOD-096',
    tipoDocumento: 'DECISAO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['decisão da autoridade', 'julgamento do processo'],
  },
  {
    id: 'sind-tac',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 16,
    titulo: 'Compromisso de Ajustamento de Conduta (CAC/TAC)',
    descricao: 'Alternativa consensual para infrações leves sem dano grave ao erário.',
    modeloId: 'MOD-098',
    tipoDocumento: 'TERMO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'TAC_CAC',
    palavrasChaveMatch: ['ajustamento de conduta', 'cac / tac', 'termo de ajustamento'],
  },
];

export const TRILHA_PAD: EtapaRitoTemplate[] = [
  {
    id: 'pad-denuncia',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 1,
    titulo: 'Registro de Ocorrência / Representação Inicial',
    descricao: 'Documenta a denúncia ou representação disciplinar que deu origem à apuração.',
    modeloId: 'MOD-088',
    tipoDocumento: 'OFICIO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['representação disciplinar', 'ocorrência funcional'],
  },
  {
    id: 'pad-portaria',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 2,
    titulo: 'Portaria de Nomeação da Comissão de PAD',
    descricao: 'Instaura formalmente o PAD com indicação dos 3 servidores estáveis e número do processo.',
    modeloId: 'MOD-089',
    tipoDocumento: 'PORTARIA',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    baseLegal: 'Comissão composta por 3 servidores estáveis',
    palavrasChaveMatch: ['nomeação de comissão', 'processo administrativo disciplinar', 'portaria'],
  },
  {
    id: 'pad-ata-instalacao',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 3,
    titulo: 'Ata de Instalação e Início dos Trabalhos',
    descricao: 'Instala oficialmente a Comissão Processante, designa o secretário e delibera as primeiras diligências.',
    modeloId: 'MOD-090',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['ata de instalação', 'início dos trabalhos'],
  },
  {
    id: 'pad-citacao-inicial',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 4,
    titulo: 'Mandado de Citação Inicial / Notificação Prévia',
    descricao: 'Dá ciência inequívoca ao acusado desde o início da instrução para acompanhar oitivas e produzir provas.',
    modeloId: 'MOD-091',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    baseLegal: 'Art. 5º, LV da CF/88 — Prevenção de Nulidade Absoluta',
    palavrasChaveMatch: ['mandado de citação', 'citação inicial', 'notificação do servidor'],
  },
  {
    id: 'pad-intimacao-testemunha',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 5,
    titulo: 'Intimação de Testemunha e Aviso à Chefia',
    descricao: 'Intima testemunhas arroladas e comunica formalmente a chefia imediata do servidor convocado.',
    modeloId: 'MOD-103',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['intimação de testemunha', 'comunicação à chefia'],
  },
  {
    id: 'pad-oitiva',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 6,
    titulo: 'Termo de Oitiva de Testemunha / Declarante',
    descricao: 'Colhe e registra depoimentos testemunhais com oportunidade de reperguntas pela defesa.',
    modeloId: 'MOD-093',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de oitiva', 'oitiva de testemunha'],
  },
  {
    id: 'pad-inspecao',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 7,
    titulo: 'Relatório de Inspeção In Loco / Vistoria Técnica',
    descricao: 'Registra vistorias técnicas, diligências externas e provas materiais colhidas pela comissão.',
    modeloId: 'MOD-094',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['inspeção in loco', 'vistoria técnica'],
  },
  {
    id: 'pad-juntada',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 8,
    titulo: 'Termo de Juntada de Documentos aos Autos',
    descricao: 'Anexa provas documentais, perícias, prontuários ou respostas de ofícios com registro sequencial.',
    modeloId: 'MOD-097',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de juntada', 'juntada de documentos'],
  },
  {
    id: 'pad-interrogatorio',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 9,
    titulo: 'Termo de Interrogatório do(a) Acusado(a)',
    descricao: 'Realizado ao final da instrução probatória, antes da decisão sobre indiciação.',
    modeloId: 'MOD-102',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de interrogatório', 'interrogatório'],
  },
  {
    id: 'pad-indiciacao',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 10,
    titulo: 'Termo de Indiciação e Citação para Defesa Escrita',
    descricao: 'Especifica fatos, provas e enquadramento legal, abrindo prazo formal para defesa escrita.',
    modeloId: 'MOD-092',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    baseLegal: 'Especificação dos fatos e provas (requisito essencial de validade)',
    palavrasChaveMatch: ['termo de indiciação', 'indiciação de servidor'],
  },
  {
    id: 'pad-vista',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 11,
    titulo: 'Termo de Abertura de Vista e Entrega de Cópias',
    descricao: 'Documenta entrega de cópia integral dos autos ao indiciado ou ao seu procurador.',
    modeloId: 'MOD-107',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    baseLegal: 'Súmula Vinculante nº 14 STF',
    palavrasChaveMatch: ['abertura de vista', 'entrega de cópias'],
  },
  {
    id: 'pad-revelia',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 12,
    titulo: 'Termo de Revelia e Pedido de Defensor Dativo',
    descricao: 'Somente se o indiciado regularmente citado não apresentar defesa escrita no prazo legal.',
    modeloId: 'MOD-106',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['termo de revelia', 'defensor dativo'],
  },
  {
    id: 'pad-oficio-prorrogacao',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 13,
    titulo: 'Ofício de Solicitação de Prorrogação de Prazo',
    descricao: 'Requer à autoridade instauradora a prorrogação do prazo antes do vencimento.',
    modeloId: 'MOD-104',
    tipoDocumento: 'OFICIO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['solicitação de prorrogação', 'prorrogação de prazo'],
  },
  {
    id: 'pad-portaria-prorrogacao',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 14,
    titulo: 'Portaria de Prorrogação de Prazo do PAD',
    descricao: 'Ato da autoridade prorrogando os trabalhos da Comissão Processante.',
    modeloId: 'MOD-105',
    tipoDocumento: 'PORTARIA',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['portaria de prorrogação', 'prorrogação de prazo de comissão'],
  },
  {
    id: 'pad-relatorio-final',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 15,
    titulo: 'Relatório Final Conclusivo do PAD',
    descricao: 'Analisa minuciosamente todas as provas e teses da defesa e opina pela absolvição ou penalidade.',
    modeloId: 'MOD-095',
    tipoDocumento: 'ATO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'COMISSAO_PAD',
    palavrasChaveMatch: ['relatório final conclusivo do processo administrativo disciplinar', 'relatório final do pad'],
  },
  {
    id: 'pad-decisao',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 16,
    titulo: 'Decisão / Julgamento da Autoridade Superior',
    descricao: 'Julgamento motivado pela autoridade competente após parecer jurídico (se aplicável).',
    modeloId: 'MOD-096',
    tipoDocumento: 'DECISAO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['decisão da autoridade', 'julgamento do processo'],
  },
];

export const TRILHA_CAC_TAC: EtapaRitoTemplate[] = [
  {
    id: 'tac-ocorrencia',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 1,
    titulo: 'Registro de Ocorrência / Representação',
    descricao: 'Registra a conduta funcional de menor potencial ofensivo passível de ajustamento.',
    modeloId: 'MOD-087',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['ocorrência funcional', 'representação disciplinar'],
  },
  {
    id: 'tac-juntada',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 2,
    titulo: 'Termo de Juntada (Ficha Funcional e Requisitos)',
    descricao: 'Junta certidão de antecedentes funcionais e documentos que comprovam o cabimento do CAC/TAC.',
    modeloId: 'MOD-097',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['termo de juntada', 'juntada de documentos'],
  },
  {
    id: 'tac-termo',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 3,
    titulo: 'Termo de Compromisso de Ajustamento de Conduta (CAC/TAC)',
    descricao: 'Formaliza as obrigações assumidas pelo servidor, prazo de cumprimento e homologação pela autoridade.',
    modeloId: 'MOD-098',
    tipoDocumento: 'TERMO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'TAC_CAC',
    palavrasChaveMatch: ['ajustamento de conduta', 'cac / tac', 'compromisso de ajustamento'],
  },
  {
    id: 'tac-certidao-cumprimento',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 4,
    titulo: 'Certidão de Cumprimento Integral e Encerramento',
    descricao: 'Atesta o cumprimento das metas do TAC e declara extinta a punibilidade administrativa.',
    modeloId: 'MOD-108',
    tipoDocumento: 'TERMO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['certidão de cumprimento', 'encerramento de cac'],
  },
];

export const TRILHA_PROCESSO_ADM: EtapaRitoTemplate[] = [
  {
    id: 'proc-abertura',
    fase: 1,
    faseTitulo: FASES_RITO_TITULOS[1],
    ordem: 1,
    titulo: 'Ofício / Memorando de Abertura',
    descricao: 'Documento inaugural que expõe o objeto e solicita a autuação do processo administrativo.',
    tipoDocumento: 'MEMORANDO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['abertura', 'autuação', 'solicitação inicial'],
  },
  {
    id: 'proc-juntada',
    fase: 2,
    faseTitulo: FASES_RITO_TITULOS[2],
    ordem: 2,
    titulo: 'Termo de Juntada de Documentos',
    descricao: 'Anexação organizada de documentos técnicos, certidões, orçamentos ou informações setoriais.',
    modeloId: 'MOD-097',
    tipoDocumento: 'ATO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['termo de juntada', 'juntada de documentos'],
  },
  {
    id: 'proc-despacho',
    fase: 3,
    faseTitulo: FASES_RITO_TITULOS[3],
    ordem: 3,
    titulo: 'Despacho de Instrução / Encaminhamento',
    descricao: 'Impulsionamento do processo entre setores (PGM, Controle Interno, Fazenda, Administração).',
    tipoDocumento: 'DESPACHO',
    obrigatoria: false,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['despacho', 'encaminhamento'],
  },
  {
    id: 'proc-decisao',
    fase: 4,
    faseTitulo: FASES_RITO_TITULOS[4],
    ordem: 4,
    titulo: 'Decisão / Despacho Conclusivo',
    descricao: 'Ato final da autoridade competente deferindo, indeferindo ou encerrando o expediente.',
    modeloId: 'MOD-096',
    tipoDocumento: 'DECISAO',
    obrigatoria: true,
    modoAssinaturaRecomendado: 'INDIVIDUAL',
    palavrasChaveMatch: ['decisão', 'julgamento', 'conclusivo'],
  },
];

export function getTrilhaRitoPorTipo(tipo: TipoProcessoDossie): EtapaRitoTemplate[] {
  switch (tipo) {
    case 'SINDICANCIA':
      return TRILHA_SINDICANCIA;
    case 'PAD':
      return TRILHA_PAD;
    case 'CAC_TAC':
      return TRILHA_CAC_TAC;
    default:
      return TRILHA_PROCESSO_ADM;
  }
}

export function getRegistroChaveUnica(
  reg: Pick<RegistroNumeracao, 'tipoDocumento' | 'numero' | 'secretaria' | 'minutaId' | 'dataHora'>
): string {
  if (reg.minutaId && (!reg.numero || reg.numero.startsWith('MINUTA'))) {
    return `MINUTA|${reg.minutaId}`;
  }
  return `${(reg.tipoDocumento || '').toUpperCase().trim()}|${(reg.numero || '').toUpperCase().trim()}|${(reg.secretaria || '').toUpperCase().trim()}`;
}

export function normalizarNumeroProcesso(valor?: string): string {
  return (valor || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function calcularSituacaoPrazoDossie(dossie: DossieProcesso): SituacaoPrazoDossie {
  const diasExtra = (dossie.prorrogacoes || []).reduce((acc, p) => acc + (Number(p.diasAdicionados) || 0), 0);
  const prazoTotalDias = Math.max(1, (Number(dossie.prazoDias) || 30) + diasExtra);

  const baseDate = dossie.dataInstauracao ? new Date(`${dossie.dataInstauracao}T12:00:00`) : new Date();
  const inicioMs = Number.isNaN(baseDate.getTime()) ? Date.now() : baseDate.getTime();
  const limiteDate = new Date(inicioMs + prazoTotalDias * 24 * 60 * 60 * 1000);

  const hoje = new Date();
  const hojeMeioDia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 12, 0, 0).getTime();
  const diasDecorridos = Math.max(0, Math.floor((hojeMeioDia - inicioMs) / (24 * 60 * 60 * 1000)));
  const diasRestantes = prazoTotalDias - diasDecorridos;
  const percentualConsumido = Math.min(100, Math.max(0, Math.round((diasDecorridos / prazoTotalDias) * 100)));

  const yyyy = limiteDate.getFullYear();
  const mm = String(limiteDate.getMonth() + 1).padStart(2, '0');
  const dd = String(limiteDate.getDate()).padStart(2, '0');

  let nivelAlerta: SituacaoPrazoDossie['nivelAlerta'] = 'OK';
  if (dossie.status === 'ENCERRADO' || dossie.status === 'ARQUIVADO') {
    nivelAlerta = 'ENCERRADO';
  } else if (diasRestantes < 0) {
    nivelAlerta = 'VENCIDO';
  } else if (diasRestantes <= 7) {
    nivelAlerta = 'CRITICO';
  } else if (diasRestantes <= 15 || percentualConsumido >= 70) {
    nivelAlerta = 'ATENCAO';
  }

  return {
    prazoTotalDias,
    diasDecorridos,
    diasRestantes,
    dataLimiteISO: `${yyyy}-${mm}-${dd}`,
    dataLimiteFormatada: `${dd}/${mm}/${yyyy}`,
    percentualConsumido,
    nivelAlerta,
  };
}

/**
 * Localiza todos os documentos do Livro pertencentes ao dossiê:
 * 1) vínculo explícito por dossieId no documento;
 * 2) chave listada em dossie.documentosVinculadosKeys;
 * 3) correspondência automática pelo número do Processo SEI / Administrativo.
 */
export function matchDocumentosDoDossie(
  dossie: DossieProcesso,
  numeracoes: RegistroNumeracao[]
): RegistroNumeracao[] {
  const keysSet = new Set(dossie.documentosVinculadosKeys || []);
  const normProc = normalizarNumeroProcesso(dossie.numeroProcesso);

  const encontrados = numeracoes.filter(reg => {
    if ((reg.assunto || '').trim().toUpperCase().startsWith('[ANULADO')) return false;
    if (reg.dossieId && reg.dossieId === dossie.id) return true;
    const key = getRegistroChaveUnica(reg);
    if (keysSet.has(key)) return true;
    if (normProc.length >= 5) {
      const regProc = normalizarNumeroProcesso(reg.processoSei);
      if (regProc && regProc === normProc) return true;
    }
    return false;
  });

  // Ordem cronológica ascendente (peça 1 → peça N, igual aos autos físicos/SEI)
  return encontrados.sort((a, b) => {
    const da = new Date(a.dataHora || 0).getTime();
    const db = new Date(b.dataHora || 0).getTime();
    return da - db;
  });
}

/** Verifica se uma etapa da trilha foi concluída (via peça vinculada ou check manual). */
export function getDocumentosDaEtapa(
  _dossie: DossieProcesso,
  etapa: EtapaRitoTemplate,
  docsDossie: RegistroNumeracao[]
): RegistroNumeracao[] {
  return docsDossie.filter(doc => {
    if (doc.dossieEtapaId && doc.dossieEtapaId === etapa.id) return true;
    const haystack = `${doc.assunto || ''} ${doc.referenciaDoc || ''} ${doc.tipoDocumento || ''}`.toLowerCase();
    return etapa.palavrasChaveMatch.some(kw => haystack.includes(kw.toLowerCase()));
  });
}

export function isEtapaConcluidaNoDossie(
  dossie: DossieProcesso,
  etapa: EtapaRitoTemplate,
  docsDossie: RegistroNumeracao[]
): boolean {
  if ((dossie.etapasConcluidasManuais || []).includes(etapa.id)) return true;
  return getDocumentosDaEtapa(dossie, etapa, docsDossie).length > 0;
}

export function analisarAlertasRitoDossie(
  dossie: DossieProcesso,
  docsDossie: RegistroNumeracao[]
): AlertaRitoDossie[] {
  const alertas: AlertaRitoDossie[] = [];
  const prazo = calcularSituacaoPrazoDossie(dossie);
  const trilha = getTrilhaRitoPorTipo(dossie.tipo);
  const concluida = (id: string) => {
    const et = trilha.find(e => e.id === id);
    return et ? isEtapaConcluidaNoDossie(dossie, et, docsDossie) : false;
  };

  if (dossie.status !== 'ENCERRADO' && dossie.status !== 'ARQUIVADO') {
    if (prazo.nivelAlerta === 'VENCIDO') {
      alertas.push({
        id: 'prazo-vencido',
        severidade: 'ALTA',
        titulo: `Prazo legal excedido há ${Math.abs(prazo.diasRestantes)} dia(s)`,
        descricao:
          'Regularize imediatamente com Ofício de Prorrogação (MOD-104) / Portaria de Prorrogação ou recondução da comissão para evitar questionamento de validade dos atos.',
        etapaSugeridaId: dossie.tipo === 'PAD' ? 'pad-oficio-prorrogacao' : 'sind-oficio-prorrogacao',
        acaoLabel: 'Gerar Ofício de Prorrogação',
      });
    } else if (prazo.nivelAlerta === 'CRITICO') {
      alertas.push({
        id: 'prazo-critico',
        severidade: 'ALTA',
        titulo: `Faltam apenas ${prazo.diasRestantes} dia(s) para o prazo (${prazo.dataLimiteFormatada})`,
        descricao:
          'Se a instrução ou o Relatório Final não puder ser concluído até o vencimento, protocole o pedido de prorrogação antes do último dia.',
        etapaSugeridaId: dossie.tipo === 'PAD' ? 'pad-oficio-prorrogacao' : 'sind-oficio-prorrogacao',
        acaoLabel: 'Pedir Prorrogação (MOD-104)',
      });
    } else if (prazo.nivelAlerta === 'ATENCAO') {
      alertas.push({
        id: 'prazo-atencao',
        severidade: 'MEDIA',
        titulo: `${prazo.percentualConsumido}% do prazo consumido (${prazo.diasRestantes} dias restantes)`,
        descricao: 'Revise se restam oitivas, diligências ou abertura de prazo de defesa antes da fase de relatório.',
      });
    }
  }

  // Comissão obrigatória em Sindicância / PAD
  if ((dossie.tipo === 'PAD' || dossie.tipo === 'SINDICANCIA') && (dossie.comissao || []).filter(m => m.nome.trim()).length < 3) {
    alertas.push({
      id: 'comissao-incompleta',
      severidade: 'MEDIA',
      titulo: 'Comissão com menos de 3 membros cadastrados',
      descricao:
        'Cadastre Presidente, Secretário e Vogal na aba "Comissão & Prazos" para que todas as Atas, Termos e Relatórios já saiam com o bloco de assinatura pronto.',
    });
  }

  // Verificações anti-nulidade específicas do PAD
  if (dossie.tipo === 'PAD') {
    if (!concluida('pad-ata-instalacao') && docsDossie.length > 0 && concluida('pad-portaria')) {
      alertas.push({
        id: 'pad-sem-instalacao',
        severidade: 'MEDIA',
        titulo: 'Falta Ata de Instalação da Comissão (MOD-090)',
        descricao: 'Antes de iniciar oitivas e citações, lavre a Ata de Instalação registrando o início formal dos trabalhos.',
        etapaSugeridaId: 'pad-ata-instalacao',
        acaoLabel: 'Gerar Ata de Instalação',
      });
    }
    if (concluida('pad-indiciacao') && !concluida('pad-citacao-inicial')) {
      alertas.push({
        id: 'pad-nulidade-citacao',
        severidade: 'ALTA',
        titulo: 'Risco de Nulidade: Indiciação sem Citação/Notificação Inicial',
        descricao: 'Verifique se consta nos autos a ciência prévia do servidor (MOD-091) para acompanhar a instrução.',
        etapaSugeridaId: 'pad-citacao-inicial',
        acaoLabel: 'Gerar Notificação (MOD-091)',
      });
    }
    if (concluida('pad-relatorio-final') && !concluida('pad-indiciacao')) {
      alertas.push({
        id: 'pad-nulidade-indiciacao',
        severidade: 'ALTA',
        titulo: 'Atenção: Relatório Final sem Termo de Indiciação registrado',
        descricao: 'No PAD com proposta de penalidade, o Termo de Indiciação (MOD-092) com prazo para defesa escrita é requisito essencial.',
        etapaSugeridaId: 'pad-indiciacao',
        acaoLabel: 'Gerar Indiciação (MOD-092)',
      });
    }
  }

  if (dossie.tipo === 'SINDICANCIA' && concluida('sind-portaria') && !concluida('sind-ata-instalacao')) {
    alertas.push({
      id: 'sind-sem-instalacao',
      severidade: 'INFO',
      titulo: 'Próximo passo recomendado: Ata de Instalação (MOD-100)',
      descricao: 'A Portaria já consta no dossiê. Lavre a Ata de Instalação da Comissão de Sindicância para formalizar as diligências.',
      etapaSugeridaId: 'sind-ata-instalacao',
      acaoLabel: 'Gerar Ata de Instalação',
    });
  }

  return alertas;
}

/**
 * Monta um resumo 100% ANONIMIZADO do Dossiê para a Ajuda IA orientar o rito processual.
 * LGPD Estrito: NÃO inclui título livre, nome de investigado, CPF, nº de processo ou anotações sensíveis.
 */
export function buildDossieContextoAnonimizadoParaIA(
  dossie: DossieProcesso,
  docsDossie: RegistroNumeracao[]
): DossieContextoIA {
  const trilha = getTrilhaRitoPorTipo(dossie.tipo);
  const prazo = calcularSituacaoPrazoDossie(dossie);
  const alertas = analisarAlertasRitoDossie(dossie, docsDossie);

  const etapasConcluidas: DossieContextoIA['etapasConcluidas'] = [];
  const proximasEtapasPendentes: DossieContextoIA['proximasEtapasPendentes'] = [];

  for (const et of trilha) {
    if (isEtapaConcluidaNoDossie(dossie, et, docsDossie)) {
      etapasConcluidas.push({ id: et.id, titulo: et.titulo, modeloId: et.modeloId, fase: et.fase });
    } else {
      proximasEtapasPendentes.push({
        id: et.id,
        titulo: et.titulo,
        modeloId: et.modeloId,
        fase: et.fase,
        obrigatoria: et.obrigatoria,
      });
    }
  }

  const primeiraObrigatoriaPendente =
    proximasEtapasPendentes.find(e => e.obrigatoria) || proximasEtapasPendentes[0];
  const faseAtualNumero: FaseRitoNumero = (primeiraObrigatoriaPendente?.fase as FaseRitoNumero) || 4;

  return {
    tipo: dossie.tipo,
    tipoLabel: TIPO_PROCESSO_META[dossie.tipo].label,
    status: dossie.status,
    secretaria: dossie.secretaria,
    sigiloso: dossie.sigiloso,
    temNumeroProcesso: Boolean(dossie.numeroProcesso?.trim()),
    temPortariaInstauracao: Boolean(dossie.portariaInstauracao?.trim()),
    totalMembrosComissao: (dossie.comissao || []).filter(m => m.nome.trim()).length,
    totalVariaveisPreenchidas: contarVariaveisPreenchidasDossie(dossie).preenchidas,
    prazoTotalDias: prazo.prazoTotalDias,
    diasDecorridos: prazo.diasDecorridos,
    diasRestantes: prazo.diasRestantes,
    nivelPrazo: prazo.nivelAlerta,
    totalDocumentosVinculados: docsDossie.length,
    faseAtualNumero,
    faseAtualTitulo: FASES_RITO_TITULOS[faseAtualNumero],
    etapasConcluidas: etapasConcluidas.slice(0, 12),
    proximasEtapasPendentes: proximasEtapasPendentes.slice(0, 6),
    alertasRito: alertas.slice(0, 5).map(a => ({
      severidade: a.severidade,
      titulo: a.titulo,
      descricao: a.descricao,
    })),
  };
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatarDataPtBr(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR');
}

function formatarCorpoDocumentoHtml(conteudo?: string): string {
  const raw = (conteudo || '').trim();
  if (!raw) {
    return '<p style="color:#64748b;font-style:italic;">[Teor integral não armazenado neste registro — reabra o documento no Redator para sincronizar o texto completo.]</p>';
  }
  // Se já contém tags HTML de parágrafo/lista/tabela vindas do editor WYSIWYG
  if (/<(p|div|table|ul|ol|br|strong|em|h[1-6])\b/i.test(raw)) {
    // Higieniza scripts/eventos por segurança antes de embutir no HTML exportado
    return raw
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+="[^"]*"/gi, '')
      .replace(/\son\w+='[^']*'/gi, '');
  }
  return raw
    .split(/\n{2,}/)
    .map(par => `<p style="text-align:justify;text-indent:2cm;margin:0 0 10pt 0;">${escapeHtml(par).replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

/**
 * Gera um HTML autocontido, padrão A4, 100% compatível com:
 * - Impressão / Salvar como PDF (Chrome, Edge, Safari, Firefox)
 * - Microsoft Word / LibreOffice Writer / Google Docs / WPS Office (.doc)
 * - Navegadores de celular (Android / iOS) offline (.html)
 */
export function gerarHtmlCompletoDossie(
  dossie: DossieProcesso,
  docsDossie: RegistroNumeracao[],
  forWord = false
): string {
  const meta = TIPO_PROCESSO_META[dossie.tipo];
  const prazo = calcularSituacaoPrazoDossie(dossie);
  const trilha = getTrilhaRitoPorTipo(dossie.tipo);
  const agoraStr = new Date().toLocaleString('pt-BR');
  const membrosValidos = (dossie.comissao || []).filter(m => m.nome.trim());

  const indiceRows =
    docsDossie.length > 0
      ? docsDossie
          .map(
            (doc, idx) => `
          <tr>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:center;font-weight:bold;">${String(idx + 1).padStart(2, '0')}</td>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;white-space:nowrap;">${escapeHtml(doc.tipoDocumento)} nº ${escapeHtml(doc.numero || 'S/N')}</td>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(doc.assunto || 'Sem assunto')}</td>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;white-space:nowrap;">${formatarDataPtBr(doc.dataHora)}</td>
            <td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(doc.servidor || doc.usuario || '—')}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="5" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#64748b;">Nenhum documento vinculado ainda a este dossiê.</td></tr>`;

  const checklistRows = trilha
    .map(et => {
      const ok = isEtapaConcluidaNoDossie(dossie, et, docsDossie);
      return `
        <tr>
          <td style="border:1px solid #e2e8f0;padding:4px 8px;text-align:center;">${ok ? '&#9745;' : '&#9744;'}</td>
          <td style="border:1px solid #e2e8f0;padding:4px 8px;">Fase ${et.fase}</td>
          <td style="border:1px solid #e2e8f0;padding:4px 8px;">${escapeHtml(et.titulo)} ${et.modeloId ? `<span style="color:#475569;">(${escapeHtml(et.modeloId)})</span>` : ''}</td>
          <td style="border:1px solid #e2e8f0;padding:4px 8px;text-align:center;">${ok ? 'Concluída' : et.obrigatoria ? 'Pendente (Obrigatória)' : 'Opcional'}</td>
        </tr>`;
    })
    .join('');

  const pecasHtml = docsDossie
    .map(
      (doc, idx) => `
      <div class="peca-autos" style="page-break-before:always;break-before:page;padding-top:8pt;">
        <div style="border-bottom:2px solid #0f172a;padding-bottom:8pt;margin-bottom:14pt;">
          <div style="font-size:9pt;color:#475569;text-transform:uppercase;letter-spacing:0.5px;">
            ${escapeHtml(APP_MUNICIPALITY)} • ${escapeHtml(doc.secretaria || dossie.secretaria)}
          </div>
          <div style="font-size:13pt;font-weight:bold;color:#0f172a;margin-top:4pt;">
            PEÇA Nº ${String(idx + 1).padStart(2, '0')} — ${escapeHtml(doc.tipoDocumento)} Nº ${escapeHtml(doc.numero || 'S/N')}
          </div>
          <div style="font-size:10pt;color:#334155;margin-top:4pt;">
            <strong>Assunto:</strong> ${escapeHtml(doc.assunto || '—')}<br/>
            ${doc.processoSei ? `<strong>Processo / SEI:</strong> ${escapeHtml(doc.processoSei)} &nbsp;|&nbsp; ` : ''}
            <strong>Data:</strong> ${escapeHtml(doc.dataDocumentoExtenso || formatarDataPtBr(doc.dataHora))} &nbsp;|&nbsp;
            <strong>Destinatário:</strong> ${escapeHtml(doc.destinatario || '—')}
          </div>
        </div>

        ${doc.vocativo ? `<p style="margin:0 0 10pt 0;font-weight:bold;">${escapeHtml(doc.vocativo)}</p>` : ''}

        <div class="corpo-peca" style="font-size:11.5pt;line-height:1.55;color:#111827;">
          ${formatarCorpoDocumentoHtml(doc.conteudo)}
        </div>

        ${doc.fecho ? `<p style="margin-top:16pt;text-indent:2cm;">${escapeHtml(doc.fecho)}</p>` : ''}

        <div style="margin-top:26pt;text-align:center;font-size:10.5pt;">
          <div style="display:inline-block;border-top:1px solid #334155;padding-top:6pt;min-width:240pt;">
            <strong>${escapeHtml(doc.assinadoPor || doc.servidor || doc.usuario || 'Servidor Responsável')}</strong><br/>
            <span>${escapeHtml(doc.assinadoPorCargo || doc.secretaria || '')}</span>
            ${doc.assinadoPorMatricula || doc.elaboradoPorMatricula ? `<br/><span style="font-size:9.5pt;color:#475569;">Matrícula nº ${escapeHtml(doc.assinadoPorMatricula || doc.elaboradoPorMatricula || '')}</span>` : ''}
          </div>
        </div>
      </div>`
    )
    .join('\n');

  const htmlAttrs = forWord
    ? 'xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'
    : 'lang="pt-BR"';

  return `<!DOCTYPE html>
<html ${htmlAttrs}>
<head>
  <meta charset="UTF-8" />
  <title>Dossiê — ${escapeHtml(dossie.titulo)} (${escapeHtml(dossie.numeroProcesso || meta.sigla)})</title>
  <style>
    @page { size: A4; margin: 2.2cm 2cm 2cm 2.5cm; }
    body {
      font-family: "Times New Roman", Georgia, serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: ${forWord ? '0' : '24px'};
      line-height: 1.5;
      font-size: 11.5pt;
    }
    .container { max-width: 794px; margin: 0 auto; }
    .capa {
      border: 2px solid #1e293b;
      padding: 24px 28px;
      margin-bottom: 20px;
    }
    .selo-sigilo {
      display: inline-block;
      border: 1.5px solid #991b1b;
      color: #991b1b;
      background: #fef2f2;
      padding: 3px 10px;
      font-weight: bold;
      font-size: 9.5pt;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      margin-bottom: 10px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 10pt; margin-top: 8px; }
    th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    h1, h2, h3 { color: #0f172a; }
    .no-print {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1e3a8a;
      padding: 10px 14px;
      margin-bottom: 18px;
      font-family: Arial, sans-serif;
      font-size: 12px;
      border-radius: 6px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="container">
    ${
      forWord
        ? ''
        : `<div class="no-print">
            <strong>Dossiê Portátil Multiplataforma (${escapeHtml(APP_BRAND_NAME)} ${escapeHtml(APP_VERSION)}):</strong>
            Este arquivo abre offline em qualquer computador, tablet ou celular. Use <strong>Ctrl+P / Imprimir &rarr; Salvar como PDF</strong> para gerar o PDF oficial completo dos autos.
          </div>`
    }

    <div class="capa">
      <div style="text-align:center;border-bottom:1.5px solid #334155;padding-bottom:12px;margin-bottom:16px;">
        <div style="font-size:10pt;letter-spacing:1px;text-transform:uppercase;color:#334155;">${escapeHtml(APP_MUNICIPALITY)}</div>
        <div style="font-size:11pt;font-weight:bold;margin-top:2px;">${escapeHtml(dossie.secretaria)}</div>
        <h1 style="font-size:16pt;margin:12px 0 4px 0;text-transform:uppercase;">DOSSIÊ OFICIAL — ${escapeHtml(meta.label)}</h1>
        ${dossie.sigiloso ? '<div class="selo-sigilo">Acesso Restrito • Sigilo Disciplinar (LGPD)</div>' : ''}
      </div>

      <table>
        <tr><th style="width:32%;">Título / Objeto</th><td style="border:1px solid #cbd5e1;padding:6px 8px;"><strong>${escapeHtml(dossie.titulo)}</strong></td></tr>
        <tr><th>Nº do Processo / SEI-RJ</th><td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(dossie.numeroProcesso || 'Não informado')}</td></tr>
        <tr><th>Portaria de Instauração</th><td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(dossie.portariaInstauracao || 'Não informada')}</td></tr>
        <tr><th>Situação Atual</th><td style="border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(STATUS_PROCESSO_LABELS[dossie.status])}</td></tr>
        <tr><th>Data de Instauração / Prazo</th><td style="border:1px solid #cbd5e1;padding:6px 8px;">${formatarDataPtBr(dossie.dataInstauracao)} • Prazo total: ${prazo.prazoTotalDias} dias (Limite: ${prazo.dataLimiteFormatada})</td></tr>
        <tr><th>Total de Peças nos Autos</th><td style="border:1px solid #cbd5e1;padding:6px 8px;">${docsDossie.length} documento(s) autuado(s)</td></tr>
      </table>

      ${
        membrosValidos.length > 0
          ? `<h3 style="font-size:11pt;margin:16px 0 6px 0;text-transform:uppercase;">Comissão Processante / Sindicante</h3>
             <table>
               <thead><tr><th>Papel</th><th>Nome</th><th>Cargo</th><th>Matrícula</th></tr></thead>
               <tbody>
                 ${membrosValidos
                   .map(
                     m => `<tr>
                       <td style="border:1px solid #cbd5e1;padding:5px 8px;font-weight:bold;">${escapeHtml(m.funcao)}</td>
                       <td style="border:1px solid #cbd5e1;padding:5px 8px;">${escapeHtml(m.nome)}</td>
                       <td style="border:1px solid #cbd5e1;padding:5px 8px;">${escapeHtml(m.cargoEfetivo || '—')}</td>
                       <td style="border:1px solid #cbd5e1;padding:5px 8px;">${escapeHtml(m.matricula || '—')}</td>
                     </tr>`
                   )
                   .join('')}
               </tbody>
             </table>`
          : ''
      }

      ${
        dossie.observacoes?.trim()
          ? `<div style="margin-top:14px;padding:8px 10px;background:#f8fafc;border:1px solid #cbd5e1;font-size:10pt;">
               <strong>Anotações de Controle Interno:</strong><br/>
               ${escapeHtml(dossie.observacoes).replace(/\n/g, '<br/>')}
             </div>`
          : ''
      }

      <div style="margin-top:16px;font-size:9pt;color:#64748b;text-align:right;">
        Compilado via ${escapeHtml(APP_BRAND_NAME)} ${escapeHtml(APP_VERSION)} em ${escapeHtml(agoraStr)}
      </div>
    </div>

    <h2 style="font-size:12.5pt;border-bottom:1.5px solid #334155;padding-bottom:4px;margin-top:20px;">
      1. ÍNDICE CRONOLÓGICO DAS PEÇAS DOS AUTOS
    </h2>
    <table>
      <thead>
        <tr>
          <th style="width:7%;text-align:center;">Peça</th>
          <th style="width:20%;">Documento</th>
          <th>Assunto / Descrição</th>
          <th style="width:13%;">Data</th>
          <th style="width:18%;">Responsável</th>
        </tr>
      </thead>
      <tbody>${indiceRows}</tbody>
    </table>

    <h2 style="font-size:12.5pt;border-bottom:1.5px solid #334155;padding-bottom:4px;margin-top:22px;">
      2. CHECKLIST DO RITO LEGAL (${escapeHtml(meta.label.toUpperCase())})
    </h2>
    <table>
      <thead>
        <tr>
          <th style="width:7%;text-align:center;">OK</th>
          <th style="width:12%;">Fase</th>
          <th>Peça / Etapa do Rito</th>
          <th style="width:22%;text-align:center;">Situação</th>
        </tr>
      </thead>
      <tbody>${checklistRows}</tbody>
    </table>

    ${pecasHtml}
  </div>
</body>
</html>`;
}

function slugifyNomeArquivo(valor: string): string {
  return (valor || 'dossie')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'dossie';
}

function dispararDownloadBlob(conteudo: string, mimeType: string, filename: string): void {
  const blob = new Blob([conteudo], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Exporta o Dossiê inteiro em Word (.doc), abrível no MS Word, LibreOffice, Google Docs e WPS. */
export function exportarDossieWord(dossie: DossieProcesso, docsDossie: RegistroNumeracao[]): void {
  const html = gerarHtmlCompletoDossie(dossie, docsDossie, true);
  const slug = slugifyNomeArquivo(`${TIPO_PROCESSO_META[dossie.tipo].sigla}_${dossie.numeroProcesso || dossie.titulo}`);
  dispararDownloadBlob(`\ufeff${html}`, 'application/msword;charset=utf-8', `Dossie_${slug}.doc`);
}

/** Exporta o Dossiê inteiro em HTML portátil autocontido (abre offline em Windows, Mac, Linux, Android e iOS). */
export function exportarDossieHtmlPortatil(dossie: DossieProcesso, docsDossie: RegistroNumeracao[]): void {
  const html = gerarHtmlCompletoDossie(dossie, docsDossie, false);
  const slug = slugifyNomeArquivo(`${TIPO_PROCESSO_META[dossie.tipo].sigla}_${dossie.numeroProcesso || dossie.titulo}`);
  dispararDownloadBlob(html, 'text/html;charset=utf-8', `Dossie_${slug}.html`);
}

/** Imprime / Salva como PDF A4 via iframe oculto (sem window.open, compatível com iFrame). */
export function imprimirDossieCompleto(dossie: DossieProcesso, docsDossie: RegistroNumeracao[]): void {
  const html = gerarHtmlCompletoDossie(dossie, docsDossie, false);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 2000);
    }
  }, 350);
}

export interface DossieBackupPayload {
  schema: 'DOCS_PMRC_DOSSIE_V1';
  exportadoEm: string;
  dossie: DossieProcesso;
  documentos: RegistroNumeracao[];
}

/** Exporta backup estruturado (.json) para transferir um dossiê completo entre dispositivos ou contas. */
export function exportarDossieJsonBackup(dossie: DossieProcesso, docsDossie: RegistroNumeracao[]): void {
  const payload: DossieBackupPayload = {
    schema: 'DOCS_PMRC_DOSSIE_V1',
    exportadoEm: new Date().toISOString(),
    dossie,
    documentos: docsDossie,
  };
  const slug = slugifyNomeArquivo(`${TIPO_PROCESSO_META[dossie.tipo].sigla}_${dossie.numeroProcesso || dossie.titulo}`);
  dispararDownloadBlob(JSON.stringify(payload, null, 2), 'application/json;charset=utf-8', `Backup_Dossie_${slug}.json`);
}

export function parseDossieJsonBackup(rawText: string): DossieBackupPayload | null {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && parsed.schema === 'DOCS_PMRC_DOSSIE_V1' && parsed.dossie && parsed.dossie.id) {
      return parsed as DossieBackupPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function contarVariaveisPreenchidasDossie(dossie: DossieProcesso): {
  preenchidas: number;
  total: number;
  percentual: number;
} {
  const v = dossie.variaveisDocumentos || {};
  const membrosOk = (dossie.comissao || []).filter(m => m.nome.trim()).length;
  const checks = [
    Boolean(dossie.numeroProcesso?.trim()),
    Boolean(dossie.portariaInstauracao?.trim()),
    membrosOk >= 1,
    membrosOk >= 3,
    Boolean(v.investigadoNome?.trim()),
    Boolean(v.investigadoMatricula?.trim()),
    Boolean(v.investigadoCargo?.trim()),
    Boolean(v.investigadoLotacao?.trim()),
    Boolean(v.autoridadeNome?.trim()),
    Boolean(v.autoridadeCargo?.trim()),
    Boolean(v.localReuniao?.trim()),
    Boolean(v.documentoOrigem?.trim()),
    Boolean(v.dataFato?.trim()),
    Boolean(v.resumoFatos?.trim()),
    Boolean(v.enquadramentoLegal?.trim()),
    Boolean(v.testemunhasResumo?.trim()),
  ];
  const preenchidas = checks.filter(Boolean).length;
  const total = checks.length;
  return {
    preenchidas,
    total,
    percentual: Math.round((preenchidas / total) * 100),
  };
}

export interface ResultadoPreenchimentoDossie {
  textoPreenchido: string;
  totalSubstituicoes: number;
  camposPendentesRestantes: string[];
}

function formatarDataExtensoPtBr(date: Date): {
  dia: string;
  mes: string;
  ano: string;
  completa: string;
  curta: string;
} {
  const meses = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];
  const dia = String(date.getDate()).padStart(2, '0');
  const mes = meses[date.getMonth()] || 'janeiro';
  const ano = String(date.getFullYear());
  const mesNum = String(date.getMonth() + 1).padStart(2, '0');
  return {
    dia,
    mes,
    ano,
    completa: `${dia} de ${mes} de ${ano}`,
    curta: `${dia}/${mesNum}/${ano}`,
  };
}

function extrairNumeroEAno(valor?: string): { numero: string; ano: string } {
  const raw = (valor || '').trim();
  if (!raw) return { numero: '', ano: '' };
  const matchBarra = raw.match(/(\d+(?:[.\-/]\d+)*)\s*\/\s*(\d{4})/);
  if (matchBarra) {
    return { numero: matchBarra[1], ano: matchBarra[2] };
  }
  const matchNum = raw.match(/\d[\d.-]*/);
  return { numero: matchNum ? matchNum[0] : raw, ano: '' };
}

/**
 * Motor determinístico instantâneo que preenche automaticamente os marcadores [CAMPO]
 * dos 22 modelos disciplinares (MOD-087 a MOD-108) com os dados do Dossiê, da Comissão
 * e das Variáveis cadastradas, sem depender de rede.
 */
export function preencherModeloComVariaveisDossie(
  textoModelo: string,
  dossie: DossieProcesso,
  _etapa?: EtapaRitoTemplate
): ResultadoPreenchimentoDossie {
  let texto = textoModelo || '';
  let totalSubstituicoes = 0;

  const replaceCounted = (pattern: RegExp, replacement: string) => {
    const val = (replacement || '').trim();
    if (!val) return;
    texto = texto.replace(pattern, () => {
      totalSubstituicoes += 1;
      return val;
    });
  };

  const v = { ...DEFAULT_DOSSIE_VARIAVEIS, ...(dossie.variaveisDocumentos || {}) };
  const hoje = formatarDataExtensoPtBr(new Date());
  const prazo = calcularSituacaoPrazoDossie(dossie);

  const pres =
    dossie.comissao?.find(m => m.funcao.toLowerCase().includes('presidente')) || dossie.comissao?.[0];
  const secr =
    dossie.comissao?.find(m => m.funcao.toLowerCase().includes('secret')) || dossie.comissao?.[1];
  const vog =
    dossie.comissao?.find(
      m => m.funcao.toLowerCase().includes('vogal') || m.funcao.toLowerCase().includes('membro')
    ) || dossie.comissao?.[2];

  const isPad = dossie.tipo === 'PAD';
  const isSind = dossie.tipo === 'SINDICANCIA';
  const isTac = dossie.tipo === 'CAC_TAC';
  const procInfo = extrairNumeroEAno(dossie.numeroProcesso);
  const portInfo = extrairNumeroEAno(dossie.portariaInstauracao);

  // 1. Datas e horários atuais / prazos calculados
  replaceCounted(/\[DATA COMPLETA\]/gi, hoje.completa);
  replaceCounted(/\[DIA\]/g, hoje.dia);
  replaceCounted(/\[MÊS\]/g, hoje.mes);
  replaceCounted(/\[DATA DO VENCIMENTO\]/gi, prazo.dataLimiteFormatada);
  if (v.dataInstalacao) {
    replaceCounted(/\[DATA DA INSTALAÇÃO\]/gi, formatarDataPtBr(v.dataInstalacao));
  }

  // 2. Tipo de procedimento (PAD vs Sindicância) e prazos
  replaceCounted(
    /\[PAD \/ Sindicância\]/gi,
    isPad ? 'PAD' : isSind ? 'Sindicância' : isTac ? 'CAC/TAC' : 'Processo Administrativo'
  );
  replaceCounted(
    /\[SINDICÂNCIA \/ PAD\]/gi,
    isPad ? 'PAD' : isSind ? 'Sindicância' : 'Processo Administrativo'
  );
  replaceCounted(
    /\[Processo Administrativo Disciplinar \/ Sindicância Administrativa\]/gi,
    isPad ? 'Processo Administrativo Disciplinar' : 'Sindicância Administrativa'
  );
  replaceCounted(
    /\[de Processo Administrativo Disciplinar \/ Sindicante\]/gi,
    isPad ? 'de Processo Administrativo Disciplinar' : 'Sindicante'
  );
  const prazoExtenso =
    dossie.prazoDias === 60
      ? '60 (sessenta)'
      : dossie.prazoDias === 30
      ? '30 (trinta)'
      : `${dossie.prazoDias}`;
  replaceCounted(/\[30 \(TRINTA\) \/ 60 \(SESSENTA\)\]/gi, prazoExtenso);
  replaceCounted(/\[60 \(SESSENTA\)\]/gi, prazoExtenso);
  replaceCounted(/\[30 \(TRINTA\)\]/gi, prazoExtenso);

  // 3. Número do Processo, Portaria e Documento de Origem
  if (dossie.numeroProcesso?.trim()) {
    const numProcLimpo = dossie.numeroProcesso.trim();
    const numParaBarra = procInfo.numero || numProcLimpo;
    // Quando seguido por /[ANO], evita duplicar o ano (ex: 012/2026/2026)
    texto = texto.replace(
      /\[(?:NÚMERO DO PAD|NÚMERO DA SINDICÂNCIA|NÚMERO DO TAC|NÚMERO DO PROCESSO)\]\s*\/\s*\[ANO\]/gi,
      () => {
        totalSubstituicoes += 2;
        return procInfo.ano ? `${numParaBarra}/${procInfo.ano}` : numProcLimpo;
      }
    );
    replaceCounted(/\[NÚMERO DO PAD\]/gi, numProcLimpo);
    replaceCounted(/\[NÚMERO DA SINDICÂNCIA\]/gi, numProcLimpo);
    replaceCounted(/\[NÚMERO DO TAC\]/gi, numProcLimpo);
    replaceCounted(/\[NÚMERO DO PROCESSO\]/gi, numProcLimpo);
  }

  if (dossie.portariaInstauracao?.trim()) {
    const portLimpa = dossie.portariaInstauracao.trim();
    const portNumSemPrefixo = portInfo.numero || portLimpa.replace(/^portaria\s*(?:n[º°o.]*\s*)?/i, '');
    texto = texto.replace(
      /\[(?:NÚMERO DA PORTARIA|NÚMERO ORIGINAL)\]\s*\/\s*\[ANO\]/gi,
      () => {
        totalSubstituicoes += 2;
        return portInfo.ano ? `${portNumSemPrefixo}/${portInfo.ano}` : portNumSemPrefixo;
      }
    );
    replaceCounted(/\[NÚMERO DA PORTARIA\]/gi, portNumSemPrefixo);
    replaceCounted(/\[NÚMERO ORIGINAL\]/gi, portNumSemPrefixo);
  }

  // Substitui [ANO] restantes pelo ano corrente
  replaceCounted(/\[ANO\]/g, hoje.ano);

  if (v.documentoOrigem?.trim()) {
    replaceCounted(/\[DOCUMENTO BASE[^\]]*\]/gi, v.documentoOrigem);
    replaceCounted(/\[DOCUMENTO DE ORIGEM\]/gi, v.documentoOrigem);
    replaceCounted(/\[MEMORANDO \/ OFÍCIO \/ REGISTRO DE OCORRÊNCIA[^\]]*\]/gi, v.documentoOrigem);
  }

  // 4. Membros da Comissão (com captura contextual de [CARGO] e [MATRÍCULA] na mesma linha!)
  const formatarLinhaMembro = (
    regexNome: RegExp,
    membro?: MembroComissao
  ) => {
    if (!membro?.nome?.trim()) return;
    // Primeiro trata padrões "NOME ... [CARGO] ... [MATRÍCULA]" na mesma linha
    texto = texto.replace(
      new RegExp(`(${regexNome.source})([^\\n]{0,120})`, 'gi'),
      (_full, _tagNome, resto: string) => {
        totalSubstituicoes += 1;
        let outResto = resto;
        if (membro.cargoEfetivo?.trim()) {
          outResto = outResto.replace(/\[(?:CARGO|CARGO \/ FUNÇÃO|CARGO OU FUNÇÃO)\]/i, () => {
            totalSubstituicoes += 1;
            return membro.cargoEfetivo.trim();
          });
        }
        if (membro.matricula?.trim()) {
          outResto = outResto.replace(/\[MATRÍCULA\]/i, () => {
            totalSubstituicoes += 1;
            return membro.matricula.trim();
          });
        }
        return `${membro.nome.trim()}${outResto}`;
      }
    );
  };

  formatarLinhaMembro(
    /\[(?:NOME DO\(A\) )?PRESIDENTE(?: DA COMISSÃO)?(?: \/ RESPONSÁVEL PELO ACOMPANHAMENTO)?\]/,
    pres
  );
  formatarLinhaMembro(
    /\[(?:NOME DO\(A\) )?SECRETÁRI[OA](?: DA COMISSÃO| DESIGNADO| \/ RESPONSÁVEL PELA JUNTADA)?\]/,
    secr
  );
  formatarLinhaMembro(
    /\[(?:NOME DO )?(?:VOGAL 2 \/ SECRETÁRIO|VOGAL \/ SECRETÁRIO|REDATOR \/ SECRETÁRIO)\]/,
    secr
  );
  formatarLinhaMembro(
    /\[(?:NOME DO )?(?:PRIMEIRO VOGAL|VOGAL 1|VOGAL)\]/,
    vog
  );
  formatarLinhaMembro(
    /\[(?:NOME DO )?(?:SEGUNDO VOGAL|VOGAL 2)\]/,
    secr
  );

  if (v.suplente1Nome?.trim()) {
    replaceCounted(/\[NOME DO SUPLENTE 1\]/gi, v.suplente1Nome);
  }
  if (v.suplente2Nome?.trim()) {
    replaceCounted(/\[NOME DO SUPLENTE 2\]/gi, v.suplente2Nome);
  }

  // 5. Servidor Investigado / Indiciado / Compromissário (com captura contextual de [CARGO] e [MATRÍCULA])
  if (v.investigadoNome?.trim()) {
    texto = texto.replace(
      /\[(NOME DO SERVIDOR(?: INDICIADO| INVESTIGADO)?|NOME DO INVESTIGADO|NOME DO INDICIADO|NOME DO COMPROMISSÁRIO|NOME COMPLETO)\]([^\n]{0,160})/gi,
      (_full, _tag, resto: string) => {
        totalSubstituicoes += 1;
        let outResto = resto;
        if (v.investigadoMatricula?.trim()) {
          outResto = outResto.replace(/\[MATRÍCULA(?: DO INVESTIGADO)?\]/i, () => {
            totalSubstituicoes += 1;
            return v.investigadoMatricula.trim();
          });
        }
        if (v.investigadoCargo?.trim()) {
          outResto = outResto.replace(/\[(?:CARGO DO SERVIDOR|CARGO DO INVESTIGADO|CARGO \/ FUNÇÃO|CARGO OU FUNÇÃO|CARGO)\]/i, () => {
            totalSubstituicoes += 1;
            return v.investigadoCargo.trim();
          });
        }
        return `${v.investigadoNome.trim()}${outResto}`;
      }
    );
    replaceCounted(/\[Sr\.\(a\)\s*\[NOME DO SERVIDOR\]/gi, `Sr.(a) ${v.investigadoNome.trim()}`);
  }
  if (v.investigadoMatricula?.trim()) {
    replaceCounted(/\[MATRÍCULA DO INVESTIGADO\]/gi, v.investigadoMatricula);
  }
  if (v.investigadoCargo?.trim()) {
    replaceCounted(/\[CARGO DO SERVIDOR\]/gi, v.investigadoCargo);
    replaceCounted(/\[CARGO DO INVESTIGADO\]/gi, v.investigadoCargo);
  }
  if (v.investigadoLotacao?.trim()) {
    replaceCounted(/\[SECRETARIA DE LOTAÇÃO\]/gi, v.investigadoLotacao);
    replaceCounted(/\[SECRETARIA OU DEPARTAMENTO DE LOTAÇÃO\]/gi, v.investigadoLotacao);
    replaceCounted(/\[SECRETARIA OU DEPARTAMENTO DE EXERCÍCIO\]/gi, v.investigadoLotacao);
    replaceCounted(/\[SECRETARIA OU DIVISÃO DE LOTAÇÃO\]/gi, v.investigadoLotacao);
    replaceCounted(/\[SECRETARIA \/ UNIDADE DE TRABALHO\]/gi, v.investigadoLotacao);
  }
  if (v.investigadoRg?.trim()) {
    replaceCounted(/\[(?:NÚMERO )?RG\]/gi, v.investigadoRg);
  }
  if (v.investigadoCpf?.trim()) {
    replaceCounted(/\[(?:NÚMERO )?CPF\]/gi, v.investigadoCpf);
  }
  if (v.investigadoEstadoCivil?.trim()) {
    replaceCounted(/\[ESTADO CIVIL\]/gi, v.investigadoEstadoCivil);
  }
  if (v.investigadoEndereco?.trim()) {
    replaceCounted(/\[ENDEREÇO COMPLETO DO SERVIDOR\]/gi, v.investigadoEndereco);
    replaceCounted(/\[ENDEREÇO RESIDENCIAL COMPLETO\]/gi, v.investigadoEndereco);
    replaceCounted(/\[ENDEREÇO COMPLETO\]/gi, v.investigadoEndereco);
  }
  if (v.investigadoContato?.trim()) {
    replaceCounted(/\[TELEFONE\]/gi, v.investigadoContato);
    replaceCounted(/\[E-MAIL\]/gi, v.investigadoContato);
  }

  // 6. Defesa Técnica / Advogado
  if (v.advogadoNome?.trim()) {
    replaceCounted(/\[NOME DO ADVOGADO\]/gi, v.advogadoNome);
    replaceCounted(/\[NOME DO DEFENSOR \/ ADVOGADO\]/gi, v.advogadoNome);
  }
  if (v.advogadoOab?.trim()) {
    replaceCounted(/\[NÚMERO OAB\]/gi, v.advogadoOab);
  }
  if (v.advogadoUf?.trim()) {
    replaceCounted(/\[UF\]/g, v.advogadoUf.toUpperCase());
  }

  // 7. Autoridade Instauradora, Secretaria e Local de Reunião
  const secDossie = dossie.secretaria?.trim() || 'Secretaria Municipal de Administração';
  replaceCounted(/\[SECRETARIA MUNICIPAL EXPEDIDORA\]/gi, secDossie);
  replaceCounted(/\[SECRETARIA DE ORIGEM\]/gi, secDossie);
  replaceCounted(/\[SECRETARIA OU DEPARTAMENTO\]/gi, secDossie);
  replaceCounted(/\[SECRETARIA\/DEPARTAMENTO\]/gi, secDossie);
  replaceCounted(/\[INDICAR SECRETARIA OU DEPARTAMENTO\]/gi, secDossie);

  if (v.autoridadeNome?.trim()) {
    replaceCounted(/\[NOME DA AUTORIDADE INSTAURADORA\]/gi, v.autoridadeNome);
    replaceCounted(/\[NOME DO PREFEITO MUNICIPAL(?: \/ SECRETÁRIO)?\]/gi, v.autoridadeNome);
    replaceCounted(/\[NOME DA AUTORIDADE REPRESENTANTE\]/gi, v.autoridadeNome);
    replaceCounted(/\[NOME DO REPRESENTANTE DO MUNICÍPIO\]/gi, v.autoridadeNome);
    replaceCounted(/\[NOME DA AUTORIDADE, EX:[^\]]*\]/gi, v.autoridadeNome);
  }
  if (v.autoridadeCargo?.trim()) {
    const isPrefeito = /prefeit/i.test(v.autoridadeCargo);
    replaceCounted(/\[CARGO DA AUTORIDADE[^\]]*\]/gi, v.autoridadeCargo);
    replaceCounted(/\[AUTORIDADE INSTAURADORA\]/gi, v.autoridadeCargo);
    replaceCounted(/\[AUTORIDADE DESTINATÁRIA\]/gi, v.autoridadeCargo);
    replaceCounted(/\[AUTORIDADE ORIGINÁRIA\]/gi, v.autoridadeCargo);
    replaceCounted(/\[PREFEITO MUNICIPAL \/ SECRETÁRIO MUNICIPAL DE[^\]]*\]/gi, v.autoridadeCargo);
    replaceCounted(/\[Excelência \/ Senhoria\]/gi, isPrefeito ? 'Excelência' : 'Senhoria');
  }
  if (v.localReuniao?.trim()) {
    replaceCounted(/\[LOCAL\/SALA DA COMISSÃO\]/gi, v.localReuniao);
    replaceCounted(/\[LOCAL\/SALA DA REUNIÃO\]/gi, v.localReuniao);
    replaceCounted(/\[SECRETARIA(?: MUNICIPAL)? \/ SEDE ADMINISTRATIVA DA PREFEITURA DE RIO CLARO\]/gi, v.localReuniao);
  }

  // 8. Fatos, Enquadramento, Testemunhas e Valor do Prejuízo
  if (v.dataFato?.trim()) {
    replaceCounted(/\[DATA DO FATO\]/gi, v.dataFato);
    replaceCounted(/\[DATA DOS FATOS\]/gi, v.dataFato);
    replaceCounted(/\[DATA OU PERÍODO DO FATO\]/gi, v.dataFato);
  }
  if (v.localFato?.trim()) {
    replaceCounted(/\[LOCAL EXATO DO OCORRIDO\]/gi, v.localFato);
  }
  if (v.resumoFatos?.trim()) {
    replaceCounted(/\[RESUMO DOS FATOS APURADOS[^\]]*\]/gi, v.resumoFatos);
    replaceCounted(/\[SÍNTESE DOS FATOS INICIAIS\]/gi, v.resumoFatos);
    replaceCounted(/\[SÍNTESE DO OBJETO INVESTIGADO\]/gi, v.resumoFatos);
    replaceCounted(/\[DESCREVER RESUMIDAMENTE O FATO[^\]]*\]/gi, v.resumoFatos);
    replaceCounted(/\[DESCREVER OBJETIVAMENTE O FATO[^\]]*\]/gi, v.resumoFatos);
    replaceCounted(/\[DESCREVER DETALHADAMENTE A CONDUTA[^\]]*\]/gi, v.resumoFatos);
    replaceCounted(/\[RESUMO DA CONDUTA OU INFRAÇÃO[^\]]*\]/gi, v.resumoFatos);
  }
  if (v.enquadramentoLegal?.trim()) {
    replaceCounted(/\[(?:INDICAR )?ARTIGO E INCISO[^\]]*\]/gi, v.enquadramentoLegal);
  }
  if (v.testemunhasResumo?.trim()) {
    replaceCounted(/\[NOMES(?:, CARGOS, MATRÍCULAS E CONTATOS)? DAS TESTEMUNHAS\]/gi, v.testemunhasResumo);
    replaceCounted(/\[NOMES DOS DECLARANTES\/TESTEMUNHAS\]/gi, v.testemunhasResumo);
  }
  if (v.valorPrejuizo?.trim()) {
    replaceCounted(/\[VALOR DO PREJUÍZO[^\]]*\]/gi, v.valorPrejuizo);
    replaceCounted(/\[VALOR DO DANO\]/gi, v.valorPrejuizo);
  }

  // Coleta placeholders remanescentes para revisão humana
  const pendentesSet = new Set<string>();
  const matches = texto.match(/\[[^\]\n]{2,90}\]/g) || [];
  for (const m of matches) {
    pendentesSet.add(m);
  }

  return {
    textoPreenchido: texto,
    totalSubstituicoes,
    camposPendentesRestantes: Array.from(pendentesSet),
  };
}

/**
 * Mescla o resultado estruturado de uma Triagem Inteligente de Autos (PDF/OCR + IA)
 * em um Dossiê existente sem sobrescrever dados já preenchidos manualmente pela comissão.
 */
export function mesclarTriagemNoDossie(
  dossie: DossieProcesso,
  triagem: TriagemAutosSalva,
  options?: {
    atualizarStatus?: boolean;
    marcarEtapasEncontradas?: boolean;
    aplicarProrrogacoes?: boolean;
    preencherVariaveisVazias?: boolean;
  }
): {
  dossieAtualizado: DossieProcesso;
  etapasMarcadas: number;
  prorrogacoesAdicionadas: number;
  variaveisPreenchidas: number;
} {
  const opts = {
    atualizarStatus: options?.atualizarStatus ?? true,
    marcarEtapasEncontradas: options?.marcarEtapasEncontradas ?? true,
    aplicarProrrogacoes: options?.aplicarProrrogacoes ?? true,
    preencherVariaveisVazias: options?.preencherVariaveisVazias ?? true,
  };

  const trilhaIdsValidos = new Set(getTrilhaRitoPorTipo(dossie.tipo).map((e) => e.id));
  const etapasAtuais = new Set(dossie.etapasConcluidasManuais || []);
  let etapasMarcadas = 0;

  if (opts.marcarEtapasEncontradas) {
    for (const peca of triagem.pecasIdentificadas || []) {
      if (peca.etapaRitoId && trilhaIdsValidos.has(peca.etapaRitoId) && !etapasAtuais.has(peca.etapaRitoId)) {
        etapasAtuais.add(peca.etapaRitoId);
        etapasMarcadas += 1;
      }
    }
  }

  const prorrogacoes = [...(dossie.prorrogacoes || [])];
  let prorrogacoesAdicionadas = 0;
  if (opts.aplicarProrrogacoes && Array.isArray(triagem.prorrogacoesDetectadas)) {
    for (const p of triagem.prorrogacoesDetectadas) {
      const dias = Math.max(1, Math.min(180, Number(p.diasAdicionados) || 0));
      if (!dias) continue;
      const dataNorm = /^\d{4}-\d{2}-\d{2}$/.test(String(p.data || ''))
        ? String(p.data)
        : new Date().toISOString().slice(0, 10);
      const portariaNorm = String(p.portaria || '').trim();
      const jaExiste = prorrogacoes.some(
        (ex) =>
          (portariaNorm && (ex.portaria || '').trim().toLowerCase() === portariaNorm.toLowerCase()) ||
          (ex.data === dataNorm && ex.diasAdicionados === dias)
      );
      if (!jaExiste) {
        prorrogacoes.push({
          id: `pror-tri-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          data: dataNorm,
          diasAdicionados: dias,
          portaria: portariaNorm || undefined,
          motivo: String(p.motivo || 'Detectada automaticamente nos autos pela Triagem Inteligente').trim(),
        });
        prorrogacoesAdicionadas += 1;
      }
    }
  }

  const vars: DossieVariaveisDocumentos = {
    ...DEFAULT_DOSSIE_VARIAVEIS,
    ...(dossie.variaveisDocumentos || {}),
  };
  let variaveisPreenchidas = 0;
  const ex = triagem.dadosExtraidos || {};

  const setIfEmpty = (key: keyof DossieVariaveisDocumentos, val?: string) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    if (!String(vars[key] || '').trim()) {
      vars[key] = clean;
      variaveisPreenchidas += 1;
    }
  };

  if (opts.preencherVariaveisVazias) {
    setIfEmpty('investigadoNome', ex.investigadoNome);
    setIfEmpty('investigadoMatricula', ex.investigadoMatricula);
    setIfEmpty('investigadoCargo', ex.investigadoCargo);
    setIfEmpty('investigadoLotacao', ex.investigadoLotacao);
    setIfEmpty('autoridadeNome', ex.autoridadeNome);
    setIfEmpty('autoridadeCargo', ex.autoridadeCargo);
    setIfEmpty('resumoFatos', ex.resumoFatos);
    setIfEmpty('enquadramentoLegal', ex.enquadramentoLegal);
  }

  // Preenche membros vazios da comissão se extraídos da Portaria
  const comissaoAtual = (dossie.comissao || []).map((m) => ({ ...m }));
  if (opts.preencherVariaveisVazias && Array.isArray(ex.comissaoMembros) && ex.comissaoMembros.length > 0) {
    ex.comissaoMembros.forEach((mExtraido, idx) => {
      const nomeLimpo = String(mExtraido?.nome || '').trim();
      if (!nomeLimpo) return;
      const funcLower = String(mExtraido?.funcao || '').toLowerCase();
      let targetIdx = comissaoAtual.findIndex((cm) => {
        const f = cm.funcao.toLowerCase();
        return (
          (funcLower.includes('presid') && f.includes('presid')) ||
          (funcLower.includes('secret') && f.includes('secret')) ||
          ((funcLower.includes('vogal') || funcLower.includes('membro')) && (f.includes('vogal') || f.includes('membro')))
        );
      });
      if (targetIdx < 0) targetIdx = idx;
      if (comissaoAtual[targetIdx] && !comissaoAtual[targetIdx].nome.trim()) {
        comissaoAtual[targetIdx] = {
          ...comissaoAtual[targetIdx],
          nome: nomeLimpo,
          matricula: comissaoAtual[targetIdx].matricula || String(mExtraido.matricula || '').trim(),
          cargoEfetivo: comissaoAtual[targetIdx].cargoEfetivo || String(mExtraido.cargo || '').trim(),
        };
        variaveisPreenchidas += 1;
      }
    });
  }

  // Mantém histórico de links Drive arquivados sem duplicar
  const arquivosDriveMerged: TriagemAutosArquivoDrive[] = [...(dossie.triagemAutos?.arquivosDrive || [])];
  for (const arq of triagem.arquivosDrive || []) {
    if (!arquivosDriveMerged.some((a) => a.nomeArquivo === arq.nomeArquivo && a.fileUrl === arq.fileUrl)) {
      arquivosDriveMerged.push(arq);
    }
  }

  const validStatuses: StatusProcessoDossie[] = [
    'INSTAURADO',
    'EM_INSTRUCAO',
    'DEFESA',
    'RELATORIO_FINAL',
    'JULGAMENTO',
    'ENCERRADO',
    'ARQUIVADO',
  ];
  const nextStatus =
    opts.atualizarStatus && triagem.statusSugerido && validStatuses.includes(triagem.statusSugerido)
      ? triagem.statusSugerido
      : dossie.status;

  const dossieAtualizado: DossieProcesso = {
    ...dossie,
    status: nextStatus,
    numeroProcesso: dossie.numeroProcesso?.trim() || String(ex.numeroProcesso || '').trim() || dossie.numeroProcesso,
    portariaInstauracao:
      dossie.portariaInstauracao?.trim() || String(ex.portariaInstauracao || '').trim() || dossie.portariaInstauracao,
    dataInstauracao:
      dossie.dataInstauracao?.trim() ||
      (/^\d{4}-\d{2}-\d{2}$/.test(String(ex.dataInstauracao || '')) ? String(ex.dataInstauracao) : dossie.dataInstauracao),
    prorrogacoes,
    comissao: comissaoAtual,
    variaveisDocumentos: vars,
    etapasConcluidasManuais: Array.from(etapasAtuais),
    triagemAutos: {
      ...triagem,
      arquivosDrive: arquivosDriveMerged.length > 0 ? arquivosDriveMerged : undefined,
    },
    atualizadoEm: new Date().toISOString(),
  };

  return {
    dossieAtualizado,
    etapasMarcadas,
    prorrogacoesAdicionadas,
    variaveisPreenchidas,
  };
}

export interface DossieMatchCandidato {
  dossie: DossieProcesso;
  score: number;
  confianca: 'ALTA' | 'MEDIA' | 'BAIXA';
  motivos: string[];
}

function normalizarTextoComparacao(valor?: string): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairNumeroPortariaCurto(valor?: string): string {
  const m = String(valor || '').match(/(\d{1,5})\s*\/\s*(\d{2,4})/);
  if (!m) return '';
  return `${Number(m[1])}/${m[2].length === 2 ? `20${m[2]}` : m[2]}`;
}

/**
 * Cruza os metadados extraídos pela Central de Triagem com os Dossiês existentes
 * em "Processos & Dossiês — Sindicância, PAD e Coleções", ranqueando correspondências prováveis.
 */
export function localizarDossiesCorrespondentes(
  triagem: TriagemAutosSalva,
  dossies: DossieProcesso[]
): DossieMatchCandidato[] {
  if (!Array.isArray(dossies) || dossies.length === 0) return [];

  const ex = triagem.dadosExtraidos || {};
  const procNorm = normalizarNumeroProcesso(ex.numeroProcesso || triagem.minutaSugerida?.referencia);
  const portariaCurta = extrairNumeroPortariaCurto(ex.portariaInstauracao);
  const investigadoNorm = normalizarTextoComparacao(ex.investigadoNome);
  const tituloNorm = normalizarTextoComparacao(triagem.tituloSugerido || triagem.minutaSugerida?.assunto);
  const comissaoNomes = (ex.comissaoMembros || [])
    .map((m) => normalizarTextoComparacao(m.nome))
    .filter((n) => n.length >= 6);

  const candidatos: DossieMatchCandidato[] = [];

  for (const d of dossies) {
    let score = 0;
    const motivos: string[] = [];

    const dProcNorm = normalizarNumeroProcesso(d.numeroProcesso);
    if (procNorm.length >= 5 && dProcNorm.length >= 5) {
      if (procNorm === dProcNorm) {
        score += 70;
        motivos.push(`Mesmo nº de processo (${d.numeroProcesso})`);
      } else if (procNorm.includes(dProcNorm) || dProcNorm.includes(procNorm)) {
        score += 48;
        motivos.push(`Nº de processo compatível (${d.numeroProcesso})`);
      }
    }

    const dPortariaCurta = extrairNumeroPortariaCurto(d.portariaInstauracao);
    if (portariaCurta && dPortariaCurta && portariaCurta === dPortariaCurta) {
      score += 55;
      motivos.push(`Mesma Portaria (${d.portariaInstauracao})`);
    }

    const dInvestigadoNorm = normalizarTextoComparacao(d.variaveisDocumentos?.investigadoNome);
    if (investigadoNorm.length >= 6 && dInvestigadoNorm.length >= 6) {
      if (investigadoNorm === dInvestigadoNorm || dInvestigadoNorm.includes(investigadoNorm) || investigadoNorm.includes(dInvestigadoNorm)) {
        score += 35;
        motivos.push(`Mesmo servidor investigado/parte`);
      }
    }

    if (comissaoNomes.length > 0 && Array.isArray(d.comissao) && d.comissao.length > 0) {
      const dComissaoNomes = d.comissao.map((m) => normalizarTextoComparacao(m.nome)).filter((n) => n.length >= 6);
      const coincidencias = comissaoNomes.filter((cn) =>
        dComissaoNomes.some((dn) => dn === cn || dn.includes(cn) || cn.includes(dn))
      );
      if (coincidencias.length >= 2) {
        score += 25;
        motivos.push(`${coincidencias.length} membros da comissão coincidem`);
      }
    }

    if (tituloNorm.length >= 10) {
      const dTituloNorm = normalizarTextoComparacao(d.titulo);
      const tokensTri = tituloNorm.split(' ').filter((t) => t.length >= 4);
      const tokensDos = new Set(dTituloNorm.split(' ').filter((t) => t.length >= 4));
      const overlap = tokensTri.filter((t) => tokensDos.has(t)).length;
      if (overlap >= 3) {
        score += 20;
        motivos.push('Assunto/objeto similar ao dossiê');
      }
    }

    if (score > 0 && triagem.tipoDossieSugerido && d.tipo === triagem.tipoDossieSugerido) {
      score += 10;
    }

    if (score >= 30) {
      candidatos.push({
        dossie: d,
        score,
        confianca: score >= 65 ? 'ALTA' : score >= 45 ? 'MEDIA' : 'BAIXA',
        motivos,
      });
    }
  }

  return candidatos.sort((a, b) => b.score - a.score).slice(0, 4);
}

/**
 * Constrói um DossieProcesso pronto para lançamento no sistema a partir dos dados
 * extraídos na Central de Triagem Inteligente (com suporte a ajustes manuais antes de salvar).
 */
export function construirNovoDossieDaTriagem(
  triagem: TriagemAutosSalva,
  options: {
    secretaria: string;
    criadoPor: string;
    overrides?: {
      tipo?: TipoProcessoDossie;
      titulo?: string;
      numeroProcesso?: string;
      portariaInstauracao?: string;
      dataInstauracao?: string;
      prazoDias?: number;
      secretaria?: string;
      sigiloso?: boolean;
    };
  }
): DossieProcesso {
  const ex = triagem.dadosExtraidos || {};
  const tipoFinal: TipoProcessoDossie =
    options.overrides?.tipo ||
    triagem.tipoDossieSugerido ||
    (triagem.modo === 'SINDICANCIA_PAD' ? 'SINDICANCIA' : 'PROCESSO_ADM');

  const meta = TIPO_PROCESSO_META[tipoFinal];
  const hojeIso = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const dataInst =
    (options.overrides?.dataInstauracao && /^\d{4}-\d{2}-\d{2}$/.test(options.overrides.dataInstauracao)
      ? options.overrides.dataInstauracao
      : undefined) ||
    (ex.dataInstauracao && /^\d{4}-\d{2}-\d{2}$/.test(ex.dataInstauracao) ? ex.dataInstauracao : undefined) ||
    hojeIso;

  const numeroProc = (
    options.overrides?.numeroProcesso ??
    ex.numeroProcesso ??
    triagem.minutaSugerida?.referencia ??
    ''
  ).trim();
  const portaria = (options.overrides?.portariaInstauracao ?? ex.portariaInstauracao ?? '').trim();

  const tituloPadrao =
    options.overrides?.titulo?.trim() ||
    triagem.tituloSugerido?.trim() ||
    [
      meta.sigla,
      portaria || numeroProc || undefined,
      ex.investigadoNome ? `— ${ex.investigadoNome}` : undefined,
    ]
      .filter(Boolean)
      .join(' ') ||
    `${meta.label} (${dataInst})`;

  const comissaoBase: MembroComissao[] =
    tipoFinal === 'SINDICANCIA' || tipoFinal === 'PAD'
      ? [
          { id: `mc-pres-${Date.now()}`, funcao: 'Presidente', nome: '', matricula: '', cargoEfetivo: '' },
          { id: `mc-sec-${Date.now()}`, funcao: 'Secretário(a)', nome: '', matricula: '', cargoEfetivo: '' },
          { id: `mc-vog-${Date.now()}`, funcao: 'Vogal / Membro', nome: '', matricula: '', cargoEfetivo: '' },
        ]
      : [];

  if (comissaoBase.length > 0 && Array.isArray(ex.comissaoMembros)) {
    ex.comissaoMembros.forEach((m, idx) => {
      const nome = String(m?.nome || '').trim();
      if (!nome) return;
      const fl = String(m?.funcao || '').toLowerCase();
      let targetIdx = comissaoBase.findIndex((c) => {
        const cf = c.funcao.toLowerCase();
        return (
          (fl.includes('presid') && cf.includes('presid')) ||
          (fl.includes('secret') && cf.includes('secret')) ||
          ((fl.includes('vogal') || fl.includes('membro')) && (cf.includes('vogal') || cf.includes('membro')))
        );
      });
      if (targetIdx < 0) targetIdx = idx;
      if (comissaoBase[targetIdx] && !comissaoBase[targetIdx].nome) {
        comissaoBase[targetIdx] = {
          ...comissaoBase[targetIdx],
          nome,
          matricula: String(m.matricula || '').trim(),
          cargoEfetivo: String(m.cargo || '').trim(),
        };
      }
    });
  }

  const trilhaIdsValidos = new Set(getTrilhaRitoPorTipo(tipoFinal).map((e) => e.id));
  const etapasConcluidas = Array.from(
    new Set(
      (triagem.pecasIdentificadas || [])
        .map((p) => p.etapaRitoId)
        .filter((id): id is string => Boolean(id && trilhaIdsValidos.has(id)))
    )
  );

  const prorrogacoes: ProrrogacaoDossie[] = (triagem.prorrogacoesDetectadas || [])
    .filter((p) => Number(p.diasAdicionados) > 0)
    .map((p, idx) => ({
      id: `pror-init-${Date.now()}-${idx}`,
      data: /^\d{4}-\d{2}-\d{2}$/.test(String(p.data || '')) ? String(p.data) : hojeIso,
      diasAdicionados: Math.max(1, Math.min(180, Number(p.diasAdicionados) || 30)),
      portaria: p.portaria?.trim() || undefined,
      motivo: p.motivo?.trim() || 'Detectada automaticamente pela Central de Triagem',
    }));

  const validStatuses: StatusProcessoDossie[] = [
    'INSTAURADO',
    'EM_INSTRUCAO',
    'DEFESA',
    'RELATORIO_FINAL',
    'JULGAMENTO',
    'ENCERRADO',
    'ARQUIVADO',
  ];
  const statusInicial: StatusProcessoDossie =
    triagem.statusSugerido && validStatuses.includes(triagem.statusSugerido)
      ? triagem.statusSugerido
      : etapasConcluidas.length > 1
      ? 'EM_INSTRUCAO'
      : 'INSTAURADO';

  const sigilosoFinal =
    options.overrides?.sigiloso ??
    triagem.sigilosoSugerido ??
    (tipoFinal === 'SINDICANCIA' || tipoFinal === 'PAD' || tipoFinal === 'CAC_TAC');

  return {
    id: `dos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tipo: tipoFinal,
    status: statusInicial,
    titulo: tituloPadrao.slice(0, 160),
    numeroProcesso: numeroProc,
    portariaInstauracao: portaria,
    secretaria: (options.overrides?.secretaria || options.secretaria || 'Administração').trim(),
    dataInstauracao: dataInst,
    prazoDias: Math.max(
      1,
      Math.min(365, Number(options.overrides?.prazoDias || triagem.prazoDiasSugerido || meta.prazoPadraoDias))
    ),
    prorrogacoes,
    sigiloso: sigilosoFinal,
    comissao: comissaoBase,
    variaveisDocumentos: {
      ...DEFAULT_DOSSIE_VARIAVEIS,
      investigadoNome: ex.investigadoNome || '',
      investigadoMatricula: ex.investigadoMatricula || '',
      investigadoCargo: ex.investigadoCargo || '',
      investigadoLotacao: ex.investigadoLotacao || '',
      autoridadeNome: ex.autoridadeNome || '',
      autoridadeCargo: ex.autoridadeCargo || '',
      resumoFatos: ex.resumoFatos || '',
      enquadramentoLegal: ex.enquadramentoLegal || '',
    },
    observacoes: triagem.resumoSituacao
      ? `[Criado via Central de Triagem Inteligente em ${new Date().toLocaleDateString('pt-BR')}]\n${triagem.resumoSituacao}`
      : '',
    documentosVinculadosKeys: [],
    etapasConcluidasManuais: etapasConcluidas,
    triagemAutos: triagem,
    criadoEm: nowIso,
    criadoPor: options.criadoPor || 'Servidor',
    atualizadoEm: nowIso,
  };
}

export interface RadarPrazoDossieItem {
  dossie: DossieProcesso;
  prazo: SituacaoPrazoDossie;
  pendenciasCriticas: number;
  motivoPrincipal: string;
  severidade: 'CRITICO' | 'ATENCAO';
  podeProrrogar: boolean;
}

/**
 * Calcula localmente (0 requisições de IA) o radar proativo de prazos disciplinares
 * e pendências críticas para a Central de Início.
 */
export function calcularRadarPrazosDossies(dossies: DossieProcesso[]): RadarPrazoDossieItem[] {
  if (!Array.isArray(dossies) || dossies.length === 0) return [];

  const itens: RadarPrazoDossieItem[] = [];
  for (const dossie of dossies) {
    if (dossie.status === 'ENCERRADO' || dossie.status === 'ARQUIVADO') continue;

    const prazo = calcularSituacaoPrazoDossie(dossie);
    const pendenciasCriticas = (dossie.triagemAutos?.pendencias || []).filter(
      (p) => p.severidade === 'ALTA' && (p.categoria === 'NULIDADE' || p.categoria === 'PRAZO')
    ).length;

    const isVencido = prazo.nivelAlerta === 'VENCIDO';
    const isCritico = prazo.nivelAlerta === 'CRITICO';
    const isAtencao = prazo.nivelAlerta === 'ATENCAO';

    if (!isVencido && !isCritico && !isAtencao && pendenciasCriticas === 0) {
      continue;
    }

    let motivoPrincipal = '';
    if (isVencido) {
      motivoPrincipal = `Prazo vencido há ${Math.abs(prazo.diasRestantes)} dia(s) (limite ${prazo.dataLimiteFormatada})`;
    } else if (isCritico) {
      motivoPrincipal = `Vence em ${prazo.diasRestantes} dia(s) (${prazo.dataLimiteFormatada})`;
    } else if (pendenciasCriticas > 0) {
      motivoPrincipal = `${pendenciasCriticas} alerta(s) crítico(s) de rito/nulidade na última triagem`;
    } else {
      motivoPrincipal = `${prazo.diasRestantes} dia(s) restantes (${prazo.percentualConsumido}% do prazo)`;
    }

    itens.push({
      dossie,
      prazo,
      pendenciasCriticas,
      motivoPrincipal,
      severidade: isVencido || isCritico || pendenciasCriticas > 0 ? 'CRITICO' : 'ATENCAO',
      podeProrrogar: dossie.tipo === 'SINDICANCIA' || dossie.tipo === 'PAD',
    });
  }

  return itens.sort((a, b) => {
    const rank = (x: RadarPrazoDossieItem) =>
      x.prazo.nivelAlerta === 'VENCIDO'
        ? 0
        : x.prazo.nivelAlerta === 'CRITICO'
        ? 1
        : x.pendenciasCriticas > 0
        ? 2
        : 3;
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.prazo.diasRestantes - b.prazo.diasRestantes;
  });
}

/**
 * Gera uma minuta formal de Despacho de Remessa / Termo de Encerramento e Índice Cronológico
 * consolidando todas as peças produzidas no Livro e/ou identificadas na Triagem de Autos.
 */
export function gerarMinutaTermoRemessaDossie(
  dossie: DossieProcesso,
  docsDossie: RegistroNumeracao[]
): {
  tipoDocumento: string;
  destinatario: string;
  assunto: string;
  referencia: string;
  corpo: string;
  processoSei: string;
} {
  const meta = TIPO_PROCESSO_META[dossie.tipo];
  const prazo = calcularSituacaoPrazoDossie(dossie);
  const autoridade =
    [dossie.variaveisDocumentos?.autoridadeCargo, dossie.variaveisDocumentos?.autoridadeNome]
      .filter(Boolean)
      .join(' — ') || 'Autoridade Instauradora / Gabinete Superior';

  const linhasIndice: string[] = [];
  let seq = 1;

  for (const doc of docsDossie) {
    const dt = doc.dataHora ? new Date(doc.dataHora).toLocaleDateString('pt-BR') : 's/d';
    linhasIndice.push(
      `${String(seq++).padStart(2, '0')}. ${doc.tipoDocumento} nº ${doc.numero} (${dt}) — ${doc.assunto || 'Sem assunto'}`
    );
  }

  for (const peca of dossie.triagemAutos?.pecasIdentificadas || []) {
    linhasIndice.push(
      `${String(seq++).padStart(2, '0')}. [Autos Triados] ${peca.tipoPeca}${peca.numeroDocumento ? ` (${peca.numeroDocumento})` : ''} — ${peca.arquivo} (${peca.folhas}${peca.dataDocumento ? ` · ${peca.dataDocumento}` : ''})`
    );
  }

  const membros = (dossie.comissao || [])
    .filter((m) => m.nome?.trim())
    .map((m) => `- ${m.funcao}: ${m.nome}${m.matricula ? ` (Mat. ${m.matricula})` : ''}`)
    .join('\n');

  const corpo = [
    `TERMO DE REMESSA E ÍNDICE CRONOLÓGICO DOS AUTOS`,
    ``,
    `Referente a: ${meta.label} — ${dossie.titulo}`,
    `Processo / SEI: ${dossie.numeroProcesso || '[INFORMAR Nº DO PROCESSO]'}`,
    `Portaria de Instauração: ${dossie.portariaInstauracao || '[INFORMAR PORTARIA]'}`,
    `Situação Atual: ${STATUS_PROCESSO_LABELS[dossie.status]} · Prazo limite: ${prazo.dataLimiteFormatada} (${prazo.diasDecorridos}/${prazo.prazoTotalDias} dias decorridos)`,
    ``,
    `Encaminham-se os presentes autos devidamente instruídos para ciência, análise e deliberação superior, contendo o índice cronológico das peças juntadas até a presente data:`,
    ``,
    linhasIndice.length > 0
      ? linhasIndice.join('\n')
      : '01. [Listar as peças juntadas aos autos]',
    ...(membros
      ? [``, `Composição da Comissão:`, membros]
      : []),
    ``,
    `Certifica-se, para os devidos fins, a regularidade da juntada cronológica acima discriminada, submetendo-se o feito à superior consideração.`,
  ].join('\n');

  return {
    tipoDocumento: 'DESPACHO',
    destinatario: autoridade,
    assunto: `Remessa e Índice Cronológico dos Autos — ${dossie.titulo}`.slice(0, 180),
    referencia: dossie.portariaInstauracao || dossie.numeroProcesso || '',
    corpo,
    processoSei: dossie.numeroProcesso || '',
  };
}




