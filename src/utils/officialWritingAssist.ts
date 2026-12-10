import { stripParagraphDirectives } from './paragraphFormatting';

export type WritingIssueKind = 'ortografia' | 'gramatica' | 'pontuacao' | 'estilo_oficial' | 'ia';

export interface WritingIssue {
  id: string;
  tipo: WritingIssueKind;
  original: string;
  sugestao: string;
  explicacao: string;
  origem: 'local' | 'ia';
}

export interface ContextSuggestion {
  id: string;
  label: string;
  /** Texto que será inserido no cursor */
  insertText: string;
  /** Quantos caracteres imediatamente antes do cursor substituir (ex.: prefixo parcial da palavra) */
  replacePrefixLen: number;
  kind: 'palavra' | 'expressao' | 'ia';
  detail?: string;
}

/**
 * Dicionário enxuto e de alta precisão de erros ortográficos, falta de acentuação e
 * grafias incorretas mais recorrentes na redação oficial brasileira.
 * Chaves sempre em minúsculas; a capitalização original é preservada na correção.
 */
const ORTOGRAFIA_CORRECOES: Record<string, { sugestao: string; explicacao: string }> = {
  // Acentuação institucional e administrativa
  oficio: { sugestao: 'ofício', explicacao: 'Acento agudo em paroxítona terminada em ditongo.' },
  oficios: { sugestao: 'ofícios', explicacao: 'Acento agudo em paroxítona terminada em ditongo.' },
  orgao: { sugestao: 'órgão', explicacao: 'Acentuação oficial: órgão.' },
  orgaos: { sugestao: 'órgãos', explicacao: 'Acentuação oficial: órgãos.' },
  administracao: { sugestao: 'administração', explicacao: 'Grafia oficial com cedilha e til.' },
  municipio: { sugestao: 'município', explicacao: 'Acento agudo em município.' },
  municipios: { sugestao: 'municípios', explicacao: 'Acento agudo em municípios.' },
  publico: { sugestao: 'público', explicacao: 'Proparoxítona: sempre acentuada.' },
  publica: { sugestao: 'pública', explicacao: 'Proparoxítona: sempre acentuada.' },
  publicos: { sugestao: 'públicos', explicacao: 'Proparoxítona: sempre acentuada.' },
  publicas: { sugestao: 'públicas', explicacao: 'Proparoxítona: sempre acentuada.' },
  juridico: { sugestao: 'jurídico', explicacao: 'Proparoxítona: sempre acentuada.' },
  juridica: { sugestao: 'jurídica', explicacao: 'Proparoxítona: sempre acentuada.' },
  juridicos: { sugestao: 'jurídicos', explicacao: 'Proparoxítona: sempre acentuada.' },
  juridicas: { sugestao: 'jurídicas', explicacao: 'Proparoxítona: sempre acentuada.' },
  tecnico: { sugestao: 'técnico', explicacao: 'Proparoxítona: sempre acentuada.' },
  tecnica: { sugestao: 'técnica', explicacao: 'Proparoxítona: sempre acentuada.' },
  tecnicos: { sugestao: 'técnicos', explicacao: 'Proparoxítona: sempre acentuada.' },
  tecnicas: { sugestao: 'técnicas', explicacao: 'Proparoxítona: sempre acentuada.' },
  resolucao: { sugestao: 'resolução', explicacao: 'Grafia oficial com cedilha e til.' },
  sindicancia: { sugestao: 'sindicância', explicacao: 'Acento circunflexo em sindicância.' },
  estagio: { sugestao: 'estágio', explicacao: 'Acento agudo em estágio.' },
  probatorio: { sugestao: 'probatório', explicacao: 'Acento agudo em probatório.' },
  declaracao: { sugestao: 'declaração', explicacao: 'Grafia oficial: declaração.' },
  certidao: { sugestao: 'certidão', explicacao: 'Grafia oficial com til: certidão.' },
  notificacao: { sugestao: 'notificação', explicacao: 'Grafia oficial: notificação.' },
  intimacao: { sugestao: 'intimação', explicacao: 'Grafia oficial: intimação.' },
  citacao: { sugestao: 'citação', explicacao: 'Grafia oficial: citação.' },
  decisao: { sugestao: 'decisão', explicacao: 'Grafia oficial com til: decisão.' },
  decisoes: { sugestao: 'decisões', explicacao: 'Grafia oficial: decisões.' },
  revisao: { sugestao: 'revisão', explicacao: 'Grafia oficial com til: revisão.' },
  avaliacao: { sugestao: 'avaliação', explicacao: 'Grafia oficial: avaliação.' },
  avaliacoes: { sugestao: 'avaliações', explicacao: 'Grafia oficial: avaliações.' },
  comissao: { sugestao: 'comissão', explicacao: 'Grafia oficial com til: comissão.' },
  comissoes: { sugestao: 'comissões', explicacao: 'Grafia oficial: comissões.' },
  exoneracao: { sugestao: 'exoneração', explicacao: 'Grafia oficial: exoneração.' },
  nomeacao: { sugestao: 'nomeação', explicacao: 'Grafia oficial: nomeação.' },
  ferias: { sugestao: 'férias', explicacao: 'Acento agudo em férias.' },
  licenca: { sugestao: 'licença', explicacao: 'Grafia oficial com cedilha: licença.' },
  matricula: { sugestao: 'matrícula', explicacao: 'Proparoxítona: matrícula.' },
  matriculas: { sugestao: 'matrículas', explicacao: 'Proparoxítona: matrículas.' },
  paragrafo: { sugestao: 'parágrafo', explicacao: 'Proparoxítona: parágrafo.' },
  paragrafos: { sugestao: 'parágrafos', explicacao: 'Proparoxítona: parágrafos.' },
  numero: { sugestao: 'número', explicacao: 'Proparoxítona: número.' },
  numeros: { sugestao: 'números', explicacao: 'Proparoxítona: números.' },
  horario: { sugestao: 'horário', explicacao: 'Acento agudo em horário.' },
  horarios: { sugestao: 'horários', explicacao: 'Acento agudo em horários.' },
  salario: { sugestao: 'salário', explicacao: 'Acento agudo em salário.' },
  salarios: { sugestao: 'salários', explicacao: 'Acento agudo em salários.' },
  relatorio: { sugestao: 'relatório', explicacao: 'Acento agudo em relatório.' },
  relatorios: { sugestao: 'relatórios', explicacao: 'Acento agudo em relatórios.' },
  responsavel: { sugestao: 'responsável', explicacao: 'Paroxítona terminada em "l".' },
  responsaveis: { sugestao: 'responsáveis', explicacao: 'Paroxítona terminada em ditongo.' },
  disponivel: { sugestao: 'disponível', explicacao: 'Paroxítona terminada em "l".' },
  disponiveis: { sugestao: 'disponíveis', explicacao: 'Paroxítona terminada em ditongo.' },
  necessario: { sugestao: 'necessário', explicacao: 'Acento agudo em necessário.' },
  necessaria: { sugestao: 'necessária', explicacao: 'Acento agudo em necessária.' },
  necessarios: { sugestao: 'necessários', explicacao: 'Acento agudo em necessários.' },
  necessarias: { sugestao: 'necessárias', explicacao: 'Acento agudo em necessárias.' },
  previo: { sugestao: 'prévio', explicacao: 'Acento agudo em prévio.' },
  previa: { sugestao: 'prévia', explicacao: 'Acento agudo em prévia.' },
  unico: { sugestao: 'único', explicacao: 'Proparoxítona: único.' },
  unica: { sugestao: 'única', explicacao: 'Proparoxítona: única.' },
  codigo: { sugestao: 'código', explicacao: 'Proparoxítona: código.' },
  tambem: { sugestao: 'também', explicacao: 'Oxítona terminada em "em".' },
  nao: { sugestao: 'não', explicacao: 'Acentuação gráfica: não.' },
  ate: { sugestao: 'até', explicacao: 'Oxítona terminada em "e".' },
  apos: { sugestao: 'após', explicacao: 'Oxítona terminada em "os".' },
  atraves: { sugestao: 'através', explicacao: 'Oxítona terminada em "es".' },
  alem: { sugestao: 'além', explicacao: 'Oxítona terminada em "em".' },
  porem: { sugestao: 'porém', explicacao: 'Oxítona terminada em "em".' },
  entao: { sugestao: 'então', explicacao: 'Grafia oficial com til: então.' },
  voce: { sugestao: 'você', explicacao: 'Oxítona terminada em "e".' },
  sera: { sugestao: 'será', explicacao: 'Oxítona terminada em "a": será.' },
  serao: { sugestao: 'serão', explicacao: 'Grafia oficial com til: serão.' },
  estao: { sugestao: 'estão', explicacao: 'Grafia oficial com til: estão.' },
  sao: { sugestao: 'são', explicacao: 'Grafia oficial com til: são.' },
  informacao: { sugestao: 'informação', explicacao: 'Grafia oficial: informação.' },
  informacoes: { sugestao: 'informações', explicacao: 'Grafia oficial: informações.' },
  providencia: { sugestao: 'providência', explicacao: 'Acento circunflexo em providência.' },
  providencias: { sugestao: 'providências', explicacao: 'Acento circunflexo em providências.' },
  solicitacao: { sugestao: 'solicitação', explicacao: 'Grafia oficial: solicitação.' },
  solicitacoes: { sugestao: 'solicitações', explicacao: 'Grafia oficial: solicitações.' },
  autorizacao: { sugestao: 'autorização', explicacao: 'Grafia oficial: autorização.' },
  aprovacao: { sugestao: 'aprovação', explicacao: 'Grafia oficial: aprovação.' },
  comunicacao: { sugestao: 'comunicação', explicacao: 'Grafia oficial: comunicação.' },
  verificacao: { sugestao: 'verificação', explicacao: 'Grafia oficial: verificação.' },
  analise: { sugestao: 'análise', explicacao: 'Proparoxítona: análise.' },
  analises: { sugestao: 'análises', explicacao: 'Proparoxítona: análises.' },
  ciencia: { sugestao: 'ciência', explicacao: 'Acento circunflexo em ciência.' },
  competencia: { sugestao: 'competência', explicacao: 'Acento circunflexo em competência.' },
  exigencia: { sugestao: 'exigência', explicacao: 'Acento circunflexo em exigência.' },
  vigencia: { sugestao: 'vigência', explicacao: 'Acento circunflexo em vigência.' },
  referencia: { sugestao: 'referência', explicacao: 'Acento circunflexo em referência.' },
  urgencia: { sugestao: 'urgência', explicacao: 'Acento circunflexo em urgência.' },
  excelencia: { sugestao: 'excelência', explicacao: 'Acento circunflexo em excelência.' },
  disposicao: { sugestao: 'disposição', explicacao: 'Grafia oficial: disposição.' },
  aquisicao: { sugestao: 'aquisição', explicacao: 'Grafia oficial: aquisição.' },
  licitacao: { sugestao: 'licitação', explicacao: 'Grafia oficial: licitação.' },
  contratacao: { sugestao: 'contratação', explicacao: 'Grafia oficial: contratação.' },
  fiscalizacao: { sugestao: 'fiscalização', explicacao: 'Grafia oficial: fiscalização.' },
  execucao: { sugestao: 'execução', explicacao: 'Grafia oficial: execução.' },
  prestacao: { sugestao: 'prestação', explicacao: 'Grafia oficial: prestação.' },
  retificacao: { sugestao: 'retificação', explicacao: 'Grafia oficial: retificação.' },
  publicacao: { sugestao: 'publicação', explicacao: 'Grafia oficial: publicação.' },
  instauracao: { sugestao: 'instauração', explicacao: 'Grafia oficial: instauração.' },
  apuracao: { sugestao: 'apuração', explicacao: 'Grafia oficial: apuração.' },
  advertencia: { sugestao: 'advertência', explicacao: 'Acento circunflexo em advertência.' },
  suspensao: { sugestao: 'suspensão', explicacao: 'Grafia oficial: suspensão.' },
  demissao: { sugestao: 'demissão', explicacao: 'Grafia oficial: demissão.' },
  documentacao: { sugestao: 'documentação', explicacao: 'Grafia oficial: documentação.' },
  legislacao: { sugestao: 'legislação', explicacao: 'Grafia oficial: legislação.' },
  deliberacao: { sugestao: 'deliberação', explicacao: 'Grafia oficial: deliberação.' },
  manifestacao: { sugestao: 'manifestação', explicacao: 'Grafia oficial: manifestação.' },
  fundamentacao: { sugestao: 'fundamentação', explicacao: 'Grafia oficial: fundamentação.' },
  justificativa: { sugestao: 'justificativa', explicacao: '' },
  justificacao: { sugestao: 'justificação', explicacao: 'Grafia oficial: justificação.' },
  homologacao: { sugestao: 'homologação', explicacao: 'Grafia oficial: homologação.' },
  ratificacao: { sugestao: 'ratificação', explicacao: 'Grafia oficial: ratificação.' },
  tramitacao: { sugestao: 'tramitação', explicacao: 'Grafia oficial: tramitação.' },
  designacao: { sugestao: 'designação', explicacao: 'Grafia oficial: designação.' },
  gratificacao: { sugestao: 'gratificação', explicacao: 'Grafia oficial: gratificação.' },
  orcamentaria: { sugestao: 'orçamentária', explicacao: 'Grafia oficial: orçamentária.' },
  orcamentario: { sugestao: 'orçamentário', explicacao: 'Grafia oficial: orçamentário.' },
  orcamento: { sugestao: 'orçamento', explicacao: 'Grafia oficial com cedilha: orçamento.' },
  dotacao: { sugestao: 'dotação', explicacao: 'Grafia oficial: dotação.' },
  funcao: { sugestao: 'função', explicacao: 'Grafia oficial: função.' },
  funcoes: { sugestao: 'funções', explicacao: 'Grafia oficial: funções.' },
  atribuicao: { sugestao: 'atribuição', explicacao: 'Grafia oficial: atribuição.' },
  atribuicoes: { sugestao: 'atribuições', explicacao: 'Grafia oficial: atribuições.' },
  constituicao: { sugestao: 'constituição', explicacao: 'Grafia oficial: constituição.' },
  situacao: { sugestao: 'situação', explicacao: 'Grafia oficial: situação.' },
  condicao: { sugestao: 'condição', explicacao: 'Grafia oficial: condição.' },
  condicoes: { sugestao: 'condições', explicacao: 'Grafia oficial: condições.' },
  conclusao: { sugestao: 'conclusão', explicacao: 'Grafia oficial: conclusão.' },
  questao: { sugestao: 'questão', explicacao: 'Grafia oficial: questão.' },
  questoes: { sugestao: 'questões', explicacao: 'Grafia oficial: questões.' },
  razao: { sugestao: 'razão', explicacao: 'Grafia oficial: razão.' },
  razoes: { sugestao: 'razões', explicacao: 'Grafia oficial: razões.' },
  atencao: { sugestao: 'atenção', explicacao: 'Grafia oficial: atenção.' },
  instrucao: { sugestao: 'instrução', explicacao: 'Grafia oficial: instrução.' },
  instrucoes: { sugestao: 'instruções', explicacao: 'Grafia oficial: instruções.' },
  obrigacao: { sugestao: 'obrigação', explicacao: 'Grafia oficial: obrigação.' },
  obrigacoes: { sugestao: 'obrigações', explicacao: 'Grafia oficial: obrigações.' },
  sancao: { sugestao: 'sanção', explicacao: 'Grafia oficial: sanção.' },
  sancoes: { sugestao: 'sanções', explicacao: 'Grafia oficial: sanções.' },
  prorrogacao: { sugestao: 'prorrogação', explicacao: 'Grafia oficial: prorrogação.' },
  regularizacao: { sugestao: 'regularização', explicacao: 'Grafia oficial: regularização.' },
  orientacao: { sugestao: 'orientação', explicacao: 'Grafia oficial: orientação.' },
  orientacoes: { sugestao: 'orientações', explicacao: 'Grafia oficial: orientações.' },
  relacao: { sugestao: 'relação', explicacao: 'Grafia oficial: relação.' },
  periodo: { sugestao: 'período', explicacao: 'Acento agudo em período.' },
  periodos: { sugestao: 'períodos', explicacao: 'Acento agudo em períodos.' },
  proprio: { sugestao: 'próprio', explicacao: 'Acento agudo em próprio.' },
  propria: { sugestao: 'própria', explicacao: 'Acento agudo em própria.' },
  proximos: { sugestao: 'próximos', explicacao: 'Proparoxítona: próximos.' },
  proximo: { sugestao: 'próximo', explicacao: 'Proparoxítona: próximo.' },
  proxima: { sugestao: 'próxima', explicacao: 'Proparoxítona: próxima.' },
  ultimo: { sugestao: 'último', explicacao: 'Proparoxítona: último.' },
  ultima: { sugestao: 'última', explicacao: 'Proparoxítona: última.' },
  ambito: { sugestao: 'âmbito', explicacao: 'Proparoxítona: âmbito.' },
  merito: { sugestao: 'mérito', explicacao: 'Proparoxítona: mérito.' },
  exercicio: { sugestao: 'exercício', explicacao: 'Acento agudo em exercício.' },
  servico: { sugestao: 'serviço', explicacao: 'Grafia oficial com cedilha: serviço.' },
  servicos: { sugestao: 'serviços', explicacao: 'Grafia oficial com cedilha: serviços.' },
  endereco: { sugestao: 'endereço', explicacao: 'Grafia oficial com cedilha: endereço.' },
  justica: { sugestao: 'justiça', explicacao: 'Grafia oficial com cedilha: justiça.' },
  cabivel: { sugestao: 'cabível', explicacao: 'Paroxítona terminada em "l".' },
  cabiveis: { sugestao: 'cabíveis', explicacao: 'Paroxítona terminada em ditongo.' },
  possivel: { sugestao: 'possível', explicacao: 'Paroxítona terminada em "l".' },
  possiveis: { sugestao: 'possíveis', explicacao: 'Paroxítona terminada em ditongo.' },
  imprescindivel: { sugestao: 'imprescindível', explicacao: 'Paroxítona terminada em "l".' },
  improrrogavel: { sugestao: 'improrrogável', explicacao: 'Paroxítona terminada em "l".' },
  favoravel: { sugestao: 'favorável', explicacao: 'Paroxítona terminada em "l".' },
  incompativel: { sugestao: 'incompatível', explicacao: 'Paroxítona terminada em "l".' },
  compativel: { sugestao: 'compatível', explicacao: 'Paroxítona terminada em "l".' },
  util: { sugestao: 'útil', explicacao: 'Paroxítona terminada em "l".' },
  uteis: { sugestao: 'úteis', explicacao: 'Paroxítona terminada em ditongo.' },
  orgaoes: { sugestao: 'órgãos', explicacao: 'Plural correto: órgãos.' },

  // Erros ortográficos clássicos
  excessao: { sugestao: 'exceção', explicacao: 'Grafia correta: exceção (com "c" e "ç").' },
  excessão: { sugestao: 'exceção', explicacao: 'Grafia correta: exceção (com "c" e "ç").' },
  excecao: { sugestao: 'exceção', explicacao: 'Grafia correta: exceção.' },
  previlegio: { sugestao: 'privilégio', explicacao: 'Grafia correta: privilégio (com "i").' },
  previlégio: { sugestao: 'privilégio', explicacao: 'Grafia correta: privilégio (com "i").' },
  beneficiente: { sugestao: 'beneficente', explicacao: 'Grafia correta: beneficente (sem "i" após o "c").' },
  paralizacao: { sugestao: 'paralisação', explicacao: 'Grafia correta: paralisação (com "s").' },
  paralisacao: { sugestao: 'paralisação', explicacao: 'Grafia correta: paralisação.' },
  paralisacão: { sugestao: 'paralisação', explicacao: 'Grafia correta: paralisação.' },
  analizar: { sugestao: 'analisar', explicacao: 'Verbo derivado de análise: grafado com "s".' },
  pesquizar: { sugestao: 'pesquisar', explicacao: 'Verbo derivado de pesquisa: grafado com "s".' },
  atraz: { sugestao: 'atrás', explicacao: 'Grafia correta: atrás (com "s" e acento).' },
  atrazado: { sugestao: 'atrasado', explicacao: 'Grafia correta: atrasado (com "s").' },
  poblema: { sugestao: 'problema', explicacao: 'Grafia correta: problema.' },
  seje: { sugestao: 'seja', explicacao: 'Presente do subjuntivo correto: seja.' },
  esteje: { sugestao: 'esteja', explicacao: 'Presente do subjuntivo correto: esteja.' },
  menas: { sugestao: 'menos', explicacao: '"Menos" é invariável (nunca "menas").' },
  indentificar: { sugestao: 'identificar', explicacao: 'Grafia correta: identificar.' },
  indentificacao: { sugestao: 'identificação', explicacao: 'Grafia correta: identificação.' },
  reinvindicar: { sugestao: 'reivindicar', explicacao: 'Grafia correta: reivindicar (sem "n" após "i").' },
  reinvindicacao: { sugestao: 'reivindicação', explicacao: 'Grafia correta: reivindicação.' },
  reinvindicação: { sugestao: 'reivindicação', explicacao: 'Grafia correta: reivindicação.' },
  concerteza: { sugestao: 'com certeza', explicacao: 'Locução separada: com certeza.' },
  derrepente: { sugestao: 'de repente', explicacao: 'Locução separada: de repente.' },
  apartir: { sugestao: 'a partir', explicacao: 'Locução separada: a partir.' },
  atravez: { sugestao: 'através', explicacao: 'Grafia correta: através.' },
  consselho: { sugestao: 'conselho', explicacao: 'Grafia correta: conselho.' },
  conçelho: { sugestao: 'conselho', explicacao: 'Grafia correta: conselho.' },
  impedimento: { sugestao: 'impedimento', explicacao: '' },
  empedimento: { sugestao: 'impedimento', explicacao: 'Grafia correta: impedimento.' },
  prejuizo: { sugestao: 'prejuízo', explicacao: 'Hiato com "i" tônico: prejuízo.' },
  juizo: { sugestao: 'juízo', explicacao: 'Hiato com "i" tônico: juízo.' },
  gratuito: { sugestao: 'gratuito', explicacao: '' },
  gratuíto: { sugestao: 'gratuito', explicacao: 'Ditongo "ui": gratuito não leva acento.' },
  rubrica: { sugestao: 'rubrica', explicacao: '' },
  rúbrica: { sugestao: 'rubrica', explicacao: 'Paroxítona (ru-BRI-ca): não leva acento.' },
  memorandos: { sugestao: 'memorandos', explicacao: '' },
  adiministracao: { sugestao: 'administração', explicacao: 'Grafia correta: administração.' },
  adiministrativo: { sugestao: 'administrativo', explicacao: 'Grafia correta: administrativo.' },
  adiministrativa: { sugestao: 'administrativa', explicacao: 'Grafia correta: administrativa.' },
  prossesso: { sugestao: 'processo', explicacao: 'Grafia correta: processo.' },
  documeto: { sugestao: 'documento', explicacao: 'Grafia correta: documento.' },
  documetacao: { sugestao: 'documentação', explicacao: 'Grafia correta: documentação.' },
  complentar: { sugestao: 'complementar', explicacao: 'Grafia correta: complementar.' },
  esclarecimento: { sugestao: 'esclarecimento', explicacao: '' },
  esclarecimetos: { sugestao: 'esclarecimentos', explicacao: 'Grafia correta: esclarecimentos.' },
};

// Regras de redação oficial, gramática e estilo (Manual de Redação da Presidência da República)
const ESTILO_E_GRAMATICA_REGRAS: Array<{
  regex: RegExp;
  tipo: WritingIssueKind;
  sugestao: (m: RegExpExecArray) => string;
  explicacao: string;
}> = [
  {
    regex: /\bvenho\s+atrav[eé]s\s+deste\b/gi,
    tipo: 'estilo_oficial',
    sugestao: (m) => matchCase(m[0], 'sirvo-me do presente'),
    explicacao: 'Padrão de Redação Oficial: prefira "sirvo-me do presente" ou "venho, por meio deste," em vez de "através deste".',
  },
  {
    regex: /\batrav[eé]s\s+do\s+presente\b/gi,
    tipo: 'estilo_oficial',
    sugestao: (m) => matchCase(m[0], 'por meio do presente'),
    explicacao: 'Redação Oficial: "por meio de" indica instrumento/meio; "através de" indica travessia física.',
  },
  {
    regex: /\ba\s+n[ií]vel\s+de\b/gi,
    tipo: 'estilo_oficial',
    sugestao: (m) => matchCase(m[0], 'no âmbito de'),
    explicacao: 'Redação Oficial: substitua "a nível de" por "no âmbito de" ou "em termos de".',
  },
  {
    regex: /\bsegue\s+em\s+anexo\b/gi,
    tipo: 'estilo_oficial',
    sugestao: (m) => matchCase(m[0], 'segue anexo'),
    explicacao: 'Redação Oficial: prefira "segue anexo" (ou "seguem anexos", concordando com o substantivo).',
  },
  {
    regex: /\bdiante\s+do\s+exposto\s+acima\b/gi,
    tipo: 'estilo_oficial',
    sugestao: (m) => matchCase(m[0], 'diante do exposto'),
    explicacao: 'Evite redundância: "diante do exposto" já se refere ao que foi apresentado acima.',
  },
  {
    regex: /\bh[áa]\s+(\d+|um|dois|tr[êe]s|v[áa]rios|muitos)\s+(anos?|meses?|m[êe]s|dias?)\s+atr[áa]s\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `há ${m[1]} ${m[2]}`),
    explicacao: 'Pleonasmo temporal: use apenas "há ..." ou "... atrás", nunca ambos juntos.',
  },
  {
    regex: /\bhouveram\s+(muitos|v[áa]rios|diversos|problemas|altera[çc][õo]es|erros|casos|mudan[çc]as|pend[êe]ncias|irregularidades)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `houve ${m[1]}`),
    explicacao: 'O verbo "haver" no sentido de existir é impessoal e permanece no singular ("houve").',
  },
  {
    regex: /\bfazem\s+(\d+|dois|tr[êe]s|v[áa]rios|muitos)\s+(dias|meses|anos|semanas)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `faz ${m[1]} ${m[2]}`),
    explicacao: 'O verbo "fazer" indicando tempo decorrido é impessoal e fica no singular ("faz").',
  },
  {
    regex: /\bpara\s+mim\s+(fazer|analisar|encaminhar|elaborar|verificar|assinar|responder|emitir|enviar|entregar)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `para eu ${m[1]}`),
    explicacao: 'Antes de verbo no infinitivo, utilize o pronome sujeito "eu" ("para eu ...").',
  },
  {
    regex: /\bdevido\s+a\s+falta\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], 'devido à falta'),
    explicacao: 'Crase obrigatória antes de substantivo feminino determinado ("devido à falta").',
  },
  {
    regex: /\bquanto\s+a\s+(solicita[çc][ãa]o|quest[ãa]o|mat[ée]ria|demanda|an[áa]lise|situa[çc][ãa]o|regulariza[çc][ãa]o)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `quanto à ${m[1]}`),
    explicacao: 'Crase obrigatória em "quanto à" diante de substantivo feminino.',
  },
  {
    regex: /\bvisando\s+a\s+(garantia|continuidade|melhoria|regularidade|celeridade|efici[êe]ncia|transpar[êe]ncia)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `visando à ${m[1]}`),
    explicacao: 'O verbo "visar" no sentido de objetivar rege preposição "a" + artigo "a" = "à".',
  },
  {
    regex: /\ba\s+disposi[çc][ãa]o\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], 'à disposição'),
    explicacao: 'Locução adverbial feminina: exige crase ("à disposição").',
  },
  {
    regex: /\ba\s+luz\s+d([ao]s?)\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], `à luz d${m[1]}`),
    explicacao: 'Locução prepositiva feminina: exige crase ("à luz de").',
  },
  {
    regex: /\ba\s+medida\s+que\b/gi,
    tipo: 'gramatica',
    sugestao: (m) => matchCase(m[0], 'à medida que'),
    explicacao: 'Locução conjuntiva proporcional feminina: exige crase ("à medida que").',
  },
  {
    regex: /\bnao\s+obstante\b/gi,
    tipo: 'ortografia',
    sugestao: (m) => matchCase(m[0], 'não obstante'),
    explicacao: 'Acentuação correta: não obstante.',
  },
];

function matchCase(source: string, target: string): string {
  if (!source) return target;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return target.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

function stripProtectedSpans(text: string): string {
  // Mascara diretivas {{p:...}} e [CAMPOS] com espaços do mesmo tamanho para não gerar falsos positivos
  return text
    .replace(/\{\{p:[a-z0-9.=,\-\s]+\}\}/gi, (m) => ' '.repeat(m.length))
    .replace(/\[[A-ZÀ-Ú0-9_\-/\s]{3,}\]/g, (m) => ' '.repeat(m.length));
}

/**
 * Executa verificação instantânea local de ortografia, pontuação, palavras repetidas
 * e vícios de Redação Oficial no texto do documento.
 */
export function runLocalProofread(rawText: string, ignoredIds?: ReadonlySet<string>): WritingIssue[] {
  if (!rawText || !rawText.trim()) return [];

  const cleanText = stripProtectedSpans(rawText);
  const issues: WritingIssue[] = [];
  const seenKeys = new Set<string>();

  const pushIssue = (
    tipo: WritingIssueKind,
    original: string,
    sugestao: string,
    explicacao: string
  ) => {
    if (!original || !sugestao || original === sugestao) return;
    const key = `${tipo}::${original.toLowerCase()}::${sugestao.toLowerCase()}`;
    if (seenKeys.has(key)) return;
    if (ignoredIds && ignoredIds.has(key)) return;
    seenKeys.add(key);
    issues.push({
      id: key,
      tipo,
      original,
      sugestao,
      explicacao,
      origem: 'local',
    });
  };

  // 1. Palavras duplicadas consecutivas (ex.: "de de", "o o", "para para")
  const dupRegex = /\b([A-Za-zÀ-ÿ]{2,})\s+\1\b/gi;
  let dupMatch: RegExpExecArray | null;
  while ((dupMatch = dupRegex.exec(cleanText)) !== null) {
    const word = dupMatch[1];
    // Ignora números ou siglas intencionais curtas que às vezes se repetem? Não, palavras repetidas sempre merecem revisão.
    pushIssue(
      'gramatica',
      dupMatch[0],
      word,
      `Palavra repetida em sequência ("${word}").`
    );
  }

  // 2. Espaços antes de pontuação (ex.: "texto , " ou "texto .")
  const spaceBeforePunct = /([A-Za-zÀ-ÿ0-9)])[ ]+([,.;:!?])/g;
  let spMatch: RegExpExecArray | null;
  while ((spMatch = spaceBeforePunct.exec(cleanText)) !== null) {
    pushIssue(
      'pontuacao',
      spMatch[0],
      `${spMatch[1]}${spMatch[2]}`,
      'Remova o espaço antes do sinal de pontuação.'
    );
  }

  // 3. Regras de Redação Oficial e Gramática Contextual
  for (const regra of ESTILO_E_GRAMATICA_REGRAS) {
    regra.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regra.regex.exec(cleanText)) !== null) {
      const sug = regra.sugestao(m);
      if (sug.toLowerCase() !== m[0].toLowerCase() || sug !== m[0]) {
        pushIssue(regra.tipo, m[0], sug, regra.explicacao);
      }
    }
  }

  // 4. Ortografia & Acentuação palavra por palavra
  const wordRegex = /\b([A-Za-zÀ-ÿ]{3,})\b/g;
  let wm: RegExpExecArray | null;
  while ((wm = wordRegex.exec(cleanText)) !== null) {
    const word = wm[1];
    const lower = word.toLowerCase();
    const entry = ORTOGRAFIA_CORRECOES[lower];
    if (entry && entry.explicacao && entry.sugestao !== lower) {
      const corrected = matchCase(word, entry.sugestao);
      pushIssue('ortografia', word, corrected, entry.explicacao);
    }
  }

  // 5. Espaços duplos no meio de frases
  const doubleSpaceMatch = cleanText.match(/[A-Za-zÀ-ÿ0-9,;][ ]{2,}[A-Za-zÀ-ÿ0-9]/);
  if (doubleSpaceMatch) {
    const orig = doubleSpaceMatch[0];
    pushIssue(
      'pontuacao',
      orig,
      orig.replace(/[ ]{2,}/g, ' '),
      'Espaço duplo detectado entre palavras.'
    );
  }

  return issues.slice(0, 20);
}

/**
 * Aplica a correção de um erro no texto canônico do editor sem corromper diretivas {{p:...}} ou [CAMPOS].
 */
export function applyWritingIssueFix(fullText: string, issue: WritingIssue): string {
  if (!fullText || !issue.original || issue.original === issue.sugestao) return fullText;
  const escaped = issue.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isWord = /^[A-Za-zÀ-ÿ]+$/.test(issue.original);
  const regex = isWord
    ? new RegExp(`(?<![A-Za-zÀ-ÿ])${escaped}(?![A-Za-zÀ-ÿ])`)
    : new RegExp(escaped);
  return fullText.replace(regex, issue.sugestao);
}

// ============================================================================
// MOTOR DE SUGESTÕES CONTEXTUAIS PARA COMPLETAR PALAVRAS E FRASES (INSTANTÂNEO)
// ============================================================================

const VOCABULARIO_OFICIAL: ReadonlyArray<string> = [
  'administração', 'administrativo', 'administrativa', 'administrativos', 'adotar', 'alegações',
  'âmbito', 'análise', 'anexo', 'apresentação', 'aprovação', 'apuração', 'arquivamento',
  'atenciosamente', 'atendimento', 'atribuições', 'autoridade', 'autorização', 'avaliação',
  'cabíveis', 'celeridade', 'certidão', 'certifico', 'ciência', 'citação', 'cláusula',
  'comissão', 'comissionado', 'compatível', 'competência', 'complementar', 'comprovação',
  'comunicação', 'conclusão', 'condições', 'conformidade', 'considerando', 'constitucional',
  'contratação', 'controladoria', 'conveniência', 'cordialmente', 'cumprimento', 'decisão',
  'declaração', 'decreto', 'defesa', 'deferimento', 'deliberação', 'demissão', 'departamento',
  'depoimento', 'despacho', 'designação', 'destinatário', 'determinação', 'devidos',
  'diligência', 'diretrizes', 'disciplinar', 'disponibilidade', 'disposição', 'documentação',
  'documento', 'dotação', 'eficiência', 'encaminhamento', 'encaminhamos', 'encaminho',
  'esclarecimentos', 'estágio', 'excelência', 'execução', 'exercício', 'exigência',
  'exoneração', 'expediente', 'exposto', 'favorável', 'férias', 'fiscalização',
  'formalização', 'fundamentação', 'gabinete', 'gratificação', 'homologação', 'horário',
  'identificação', 'impedimento', 'imprescindível', 'improrrogável', 'indeferimento',
  'informação', 'informações', 'informamos', 'informo', 'instauração', 'institucional',
  'instrução', 'interessado', 'intimação', 'irregularidade', 'julgamento', 'jurídica',
  'jurídico', 'jurisprudência', 'justificativa', 'legalidade', 'legislação', 'licença',
  'licitação', 'manifestação', 'matrícula', 'memorando', 'mérito', 'municipal',
  'municipalidade', 'município', 'necessárias', 'necessário', 'nomeação', 'normativo',
  'notificação', 'notificado', 'notificante', 'obrigações', 'ofício', 'oitiva',
  'orçamentária', 'orçamento', 'órgão', 'orientação', 'parágrafo', 'parecer', 'penalidade',
  'pendência', 'período', 'petição', 'portaria', 'prazo', 'prefeitura', 'prejuízo',
  'prestação', 'prévia', 'princípios', 'probatório', 'procedimento', 'processante',
  'processo', 'procuradoria', 'prorrogação', 'providência', 'providências', 'pública',
  'publicação', 'público', 'ratificação', 'recomendação', 'referência', 'regularidade',
  'regularização', 'reivindicação', 'relatório', 'requerimento', 'resolução', 'respeitosamente',
  'responsável', 'retificação', 'revisão', 'salário', 'sanções', 'secretaria', 'senhoria',
  'serviço', 'servidor', 'servidora', 'sindicância', 'situação', 'solicitação', 'solicitamos',
  'solicito', 'submetemos', 'suspensão', 'técnica', 'técnico', 'termo', 'testemunha',
  'tramitação', 'transparência', 'urgência', 'verificação', 'vigência', 'vigente',
];

const CONTINUACOES_POR_CONTEXTO: Array<{
  pattern: RegExp;
  sugestoes: Array<{ label: string; insert: string; detail?: string }>;
}> = [
  {
    pattern: /\bsirvo-me\s*$/i,
    sugestoes: [
      { label: 'do presente para', insert: 'do presente para ' },
      { label: 'do presente expediente para', insert: 'do presente expediente para ' },
      { label: 'deste expediente para informar que', insert: 'deste expediente para informar que ' },
    ],
  },
  {
    pattern: /\b(cumprimentando-o|cumprimentando-a|cumprimentando)\s*$/i,
    sugestoes: [
      { label: 'cordialmente, sirvo-me do presente para', insert: 'cordialmente, sirvo-me do presente para ' },
      { label: 'cordialmente, encaminho', insert: 'cordialmente, encaminho ' },
      { label: 'respeitosamente, venho solicitar', insert: 'respeitosamente, venho solicitar ' },
    ],
  },
  {
    pattern: /\b(encaminho|encaminhamos|encaminhe-se)\s*$/i,
    sugestoes: [
      { label: 'os presentes autos para análise e providências.', insert: 'os presentes autos para análise e providências.' },
      { label: 'anexo a documentação solicitada para ciência.', insert: 'anexo a documentação solicitada para ciência.' },
      { label: 'para conhecimento e manifestação técnica.', insert: 'para conhecimento e manifestação técnica.' },
    ],
  },
  {
    pattern: /\b(solicito|solicitamos|solicita-se)\s*$/i,
    sugestoes: [
      { label: 'a Vossa Senhoria', insert: 'a Vossa Senhoria ' },
      { label: 'as providências cabíveis no âmbito de sua competência.', insert: 'as providências cabíveis no âmbito de sua competência.' },
      { label: 'a análise e manifestação acerca do assunto em epígrafe.', insert: 'a análise e manifestação acerca do assunto em epígrafe.' },
      { label: 'o encaminhamento das informações no prazo de', insert: 'o encaminhamento das informações no prazo de ' },
    ],
  },
  {
    pattern: /\b(informo|informamos|informa-se)\s*$/i,
    sugestoes: [
      { label: 'que foram adotadas as providências administrativas cabíveis.', insert: 'que foram adotadas as providências administrativas cabíveis.' },
      { label: 'para os devidos fins que', insert: 'para os devidos fins que ' },
      { label: 'em atenção ao expediente em referência que', insert: 'em atenção ao expediente em referência que ' },
    ],
  },
  {
    pattern: /\bnos\s+termos\s*$/i,
    sugestoes: [
      { label: 'da legislação municipal vigente,', insert: 'da legislação municipal vigente, ' },
      { label: 'do disposto no art.', insert: 'do disposto no art. ' },
      { label: 'da Lei Federal nº 14.133/2021,', insert: 'da Lei Federal nº 14.133/2021, ' },
      { label: 'da Lei Orgânica do Município de Rio Claro,', insert: 'da Lei Orgânica do Município de Rio Claro, ' },
    ],
  },
  {
    pattern: /\bdiante\s+do\s*$/i,
    sugestoes: [
      { label: 'exposto, solicita-se', insert: 'exposto, solicita-se ' },
      { label: 'exposto, encaminham-se os presentes autos para', insert: 'exposto, encaminham-se os presentes autos para ' },
      { label: 'exposto, submeto à superior apreciação de Vossa Senhoria.', insert: 'exposto, submeto à superior apreciação de Vossa Senhoria.' },
    ],
  },
  {
    pattern: /\bconsiderando\s*$/i,
    sugestoes: [
      { label: 'o interesse público e a conveniência administrativa;', insert: 'o interesse público e a conveniência administrativa;' },
      { label: 'o disposto na legislação municipal vigente;', insert: 'o disposto na legislação municipal vigente;' },
      { label: 'os elementos constantes nos presentes autos;', insert: 'os elementos constantes nos presentes autos;' },
    ],
  },
  {
    pattern: /\bvossa\s*$/i,
    sugestoes: [
      { label: 'Senhoria', insert: 'Senhoria ' },
      { label: 'Excelência', insert: 'Excelência ' },
    ],
  },
  {
    pattern: /\bpara\s+os\s*$/i,
    sugestoes: [
      { label: 'devidos fins de direito,', insert: 'devidos fins de direito, ' },
      { label: 'fins de análise e deliberação.', insert: 'fins de análise e deliberação.' },
      { label: 'devidos fins administrativos.', insert: 'devidos fins administrativos.' },
    ],
  },
  {
    pattern: /\bem\s+conformidade\s*$/i,
    sugestoes: [
      { label: 'com a legislação vigente,', insert: 'com a legislação vigente, ' },
      { label: 'com o disposto no art.', insert: 'com o disposto no art. ' },
      { label: 'com as diretrizes desta Administração Municipal,', insert: 'com as diretrizes desta Administração Municipal, ' },
    ],
  },
  {
    pattern: /\bno\s+prazo\s*$/i,
    sugestoes: [
      { label: 'de 05 (cinco) dias úteis,', insert: 'de 05 (cinco) dias úteis, ' },
      { label: 'improrrogável de 10 (dez) dias úteis,', insert: 'improrrogável de 10 (dez) dias úteis, ' },
      { label: 'estabelecido na legislação vigente,', insert: 'estabelecido na legislação vigente, ' },
    ],
  },
  {
    pattern: /\bem\s+(aten[çc][ãa]o|resposta)\s*$/i,
    sugestoes: [
      { label: 'ao Memorando nº', insert: 'ao Memorando nº ' },
      { label: 'ao Ofício nº', insert: 'ao Ofício nº ' },
      { label: 'ao expediente em referência,', insert: 'ao expediente em referência, ' },
    ],
  },
  {
    pattern: /\bcomiss[ãa]o\s*$/i,
    sugestoes: [
      { label: 'Processante', insert: 'Processante ' },
      { label: 'de Sindicância', insert: 'de Sindicância ' },
      { label: 'Especial de Avaliação', insert: 'Especial de Avaliação ' },
    ],
  },
  {
    pattern: /\best[áa]gio\s*$/i,
    sugestoes: [
      { label: 'probatório', insert: 'probatório ' },
      { label: 'probatório do(a) servidor(a)', insert: 'probatório do(a) servidor(a) ' },
    ],
  },
  {
    pattern: /\bfica\s*$/i,
    sugestoes: [
      { label: 'designado(a) o(a) servidor(a)', insert: 'designado(a) o(a) servidor(a) ' },
      { label: 'instaurado o procedimento administrativo', insert: 'instaurado o procedimento administrativo ' },
      { label: 'estabelecido o prazo de', insert: 'estabelecido o prazo de ' },
    ],
  },
  {
    pattern: /\bprefeitura\s*$/i,
    sugestoes: [
      { label: 'Municipal de Rio Claro – RJ', insert: 'Municipal de Rio Claro – RJ' },
    ],
  },
  {
    pattern: /\bsecretaria\s*$/i,
    sugestoes: [
      { label: 'Municipal de Administração', insert: 'Municipal de Administração' },
      { label: 'Municipal de Finanças', insert: 'Municipal de Finanças' },
      { label: 'Municipal de Saúde', insert: 'Municipal de Saúde' },
      { label: 'Municipal de Educação', insert: 'Municipal de Educação' },
    ],
  },
  {
    pattern: /\bprocesso\s*$/i,
    sugestoes: [
      { label: 'Administrativo nº', insert: 'Administrativo nº ' },
      { label: 'Administrativo Disciplinar (PAD)', insert: 'Administrativo Disciplinar (PAD) ' },
    ],
  },
  {
    pattern: /\bno\s+[âa]mbito\s*$/i,
    sugestoes: [
      { label: 'desta Secretaria Municipal,', insert: 'desta Secretaria Municipal, ' },
      { label: 'da Administração Pública Municipal,', insert: 'da Administração Pública Municipal, ' },
      { label: 'da Prefeitura Municipal de Rio Claro – RJ,', insert: 'da Prefeitura Municipal de Rio Claro – RJ, ' },
    ],
  },
  {
    pattern: /\bpelo\s+presente\s*$/i,
    sugestoes: [
      { label: 'expediente, solicitamos', insert: 'expediente, solicitamos ' },
      { label: 'instrumento, comunicamos que', insert: 'instrumento, comunicamos que ' },
    ],
  },
  {
    pattern: /\bpermanecemos\s*$/i,
    sugestoes: [
      { label: 'à disposição para eventuais esclarecimentos.', insert: 'à disposição para eventuais esclarecimentos.' },
    ],
  },
];

function getStartersForDocumentType(tipoDocumento?: string): Array<{ label: string; insert: string }> {
  const tipo = (tipoDocumento || '').toUpperCase();
  if (tipo === 'DESPACHO') {
    return [
      { label: 'Diante dos elementos constantes nos autos,', insert: 'Diante dos elementos constantes nos autos, ' },
      { label: 'Encaminho os presentes autos a', insert: 'Encaminho os presentes autos a ' },
      { label: 'Defiro o pedido, nos termos da manifestação técnica.', insert: 'Defiro o pedido, nos termos da manifestação técnica.' },
    ];
  }
  if (tipo === 'PORTARIA' || tipo === 'DECRETO' || tipo === 'RESOLUCAO') {
    return [
      { label: 'Art. 1º Fica', insert: 'Art. 1º Fica ' },
      { label: 'CONSIDERANDO o disposto na legislação vigente;', insert: 'CONSIDERANDO o disposto na legislação vigente;' },
      { label: 'Esta Portaria entra em vigor na data de sua publicação.', insert: 'Esta Portaria entra em vigor na data de sua publicação.' },
    ];
  }
  if (tipo === 'PARECER' || tipo === 'NOTA_TECNICA') {
    return [
      { label: 'Trata-se de consulta encaminhada acerca de', insert: 'Trata-se de consulta encaminhada acerca de ' },
      { label: 'À luz da legislação vigente, verifica-se que', insert: 'À luz da legislação vigente, verifica-se que ' },
      { label: 'Diante do exposto, opina-se favoravelmente', insert: 'Diante do exposto, opina-se favoravelmente ' },
    ];
  }
  if (tipo === 'NOTIFICACAO') {
    return [
      { label: 'Fica Vossa Senhoria formalmente notificada para,', insert: 'Fica Vossa Senhoria formalmente notificada para, ' },
      { label: 'No prazo improrrogável de', insert: 'No prazo improrrogável de ' },
    ];
  }
  if (tipo === 'CERTIDAO' || tipo === 'DECLARACAO') {
    return [
      { label: 'CERTIFICO, para os devidos fins de direito, que', insert: 'CERTIFICO, para os devidos fins de direito, que ' },
      { label: 'DECLARO, para os devidos fins administrativos, que', insert: 'DECLARO, para os devidos fins administrativos, que ' },
    ];
  }
  return [
    { label: 'Cumprimentando-o cordialmente, sirvo-me do presente para', insert: 'Cumprimentando-o cordialmente, sirvo-me do presente para ' },
    { label: 'Encaminho, para análise e providências,', insert: 'Encaminho, para análise e providências, ' },
    { label: 'Diante do exposto, solicitamos', insert: 'Diante do exposto, solicitamos ' },
  ];
}

function normalizeAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Gera sugestões instantâneas de palavras ou expressões de contexto com base
 * no texto imediatamente anterior ao cursor e no tipo de documento.
 */
export function getLocalContextSuggestions(
  textBeforeCursor: string,
  tipoDocumento?: string
): ContextSuggestion[] {
  const cleanBefore = stripParagraphDirectives(textBeforeCursor || '');
  const results: ContextSuggestion[] = [];
  const seen = new Set<string>();

  const add = (item: ContextSuggestion) => {
    const key = item.insertText.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  // 1. Se o cursor está vazio ou logo após fim de frase (., ;, :, nova linha), sugerir aberturas/conectores oficiais
  const trimmedEnd = cleanBefore.trimEnd();
  if (!trimmedEnd || /[.!?;:]\s*$/.test(cleanBefore) || /\n\s*$/.test(cleanBefore)) {
    const needsLeadingSpace = trimmedEnd.length > 0 && !/\s$/.test(cleanBefore);
    for (const s of getStartersForDocumentType(tipoDocumento)) {
      add({
        id: `starter-${s.label}`,
        label: s.label,
        insertText: `${needsLeadingSpace ? ' ' : ''}${s.insert}`,
        replacePrefixLen: 0,
        kind: 'expressao',
      });
    }
    return results.slice(0, 4);
  }

  // 2. Se o usuário acabou de digitar um espaço após uma palavra-chave, sugerir continuações contextuais
  const endedWithSpace = /\s$/.test(cleanBefore);
  const windowStr = cleanBefore.slice(-80);
  if (endedWithSpace) {
    for (const rule of CONTINUACOES_POR_CONTEXTO) {
      if (rule.pattern.test(windowStr.trimEnd())) {
        for (const s of rule.sugestoes) {
          add({
            id: `ctx-${s.label}`,
            label: s.label,
            insertText: s.insert,
            replacePrefixLen: 0,
            kind: 'expressao',
            detail: s.detail,
          });
        }
      }
    }
    if (results.length > 0) return results.slice(0, 4);

    // Conectores contextuais genéricos pós-vírgula ou fim de oração
    if (/,\s*$/.test(cleanBefore)) {
      [
        { label: 'nos termos da legislação vigente,', insert: 'nos termos da legislação vigente, ' },
        { label: 'no âmbito desta Secretaria,', insert: 'no âmbito desta Secretaria, ' },
        { label: 'para análise e providências.', insert: 'para análise e providências.' },
        { label: 'para os devidos fins.', insert: 'para os devidos fins.' },
      ].forEach((s) =>
        add({
          id: `comma-${s.label}`,
          label: s.label,
          insertText: s.insert,
          replacePrefixLen: 0,
          kind: 'expressao',
        })
      );
      return results.slice(0, 4);
    }
    return [];
  }

  // 3. O usuário está digitando uma palavra: autocompletar prefixo + verificar se a palavra inteira já dispara uma expressão!
  const wordMatch = cleanBefore.match(/([A-Za-zÀ-ÿ-]{2,})$/);
  if (wordMatch) {
    const partial = wordMatch[1];
    const partialNorm = normalizeAccents(partial);

    // Primeiro verifica se a palavra já digitada tem continuação de frase (ex.: "encaminho" sem espaço ainda)
    for (const rule of CONTINUACOES_POR_CONTEXTO) {
      if (rule.pattern.test(windowStr)) {
        for (const s of rule.sugestoes.slice(0, 2)) {
          add({
            id: `ctx-nosp-${s.label}`,
            label: `${partial} ${s.label}`,
            insertText: ` ${s.insert}`,
            replacePrefixLen: 0,
            kind: 'expressao',
          });
        }
      }
    }

    // Completa a palavra em andamento pelo vocabulário oficial
    const wordMatches = VOCABULARIO_OFICIAL.filter((w) => {
      const wn = normalizeAccents(w);
      return wn.startsWith(partialNorm) && wn !== partialNorm;
    }).slice(0, 5);

    for (const w of wordMatches) {
      const cased = matchCase(partial, w);
      add({
        id: `word-${w}`,
        label: cased,
        insertText: `${cased} `,
        replacePrefixLen: partial.length,
        kind: 'palavra',
      });
    }
  }

  return results.slice(0, 5);
}
