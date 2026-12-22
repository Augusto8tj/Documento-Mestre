import React, { useEffect, useState } from 'react';
import { 
  HelpCircle, 
  X, 
  FileText, 
  Hash, 
  BookOpen, 
  Key, 
  Download, 
  Shield, 
  Printer, 
  CheckCircle2, 
  AlertTriangle, 
  Sparkles,
  ExternalLink,
  ChevronDown,
  RefreshCw,
  Search,
  Send,
  Building2,
  UserPlus,
  Scale,
  FileCheck2,
  ShieldCheck,
  Upload,
  Bot,
  Palette,
  Users,
  Landmark,
  Briefcase
} from 'lucide-react';
import { BRASAO_RIO_CLARO } from '../brasaoBase64';
import { AjudaAssistenteIA } from './AjudaAssistenteIA';
import { printGuiaAjudaOficial } from '../utils/guiaAjudaPrint';
import { APP_VERSION_FULL } from '../config/appVersion';

export type GuiaAbaId =
  | 'ia'
  | 'escrever'
  | 'chefia'
  | 'sei'
  | 'ler_responder'
  | 'estilos'
  | 'importar'
  | 'numero'
  | 'livro'
  | 'senha'
  | 'comissoes'
  | 'app'
  | 'admin'
  | 'glossario'
  | 'faq';

interface GuiaAjudaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReiniciarDicas?: () => void;
  isLoggedIn?: boolean;
  userRole?: string;
  activeSecretaria?: string;
  userName?: string;
  initialTab?: GuiaAbaId;
  initialIaQuestion?: string;
}

export const GuiaAjudaModal: React.FC<GuiaAjudaModalProps> = ({
  isOpen,
  onClose,
  onReiniciarDicas,
  isLoggedIn = false,
  userRole = 'EDITOR',
  activeSecretaria = '',
  userName = '',
  initialTab,
  initialIaQuestion,
}) => {
  const [activeTab, setActiveTab] = useState<GuiaAbaId>(initialTab || 'ia');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);
  const [dicasReiniciadas, setDicasReiniciadas] = useState(false);
  const [buscaGuia, setBuscaGuia] = useState('');
  const [iaQuestionSeed, setIaQuestionSeed] = useState(initialIaQuestion || '');

  useEffect(() => {
    if (!isOpen) return;
    if (initialTab) {
      setActiveTab(initialTab);
    }
    if (initialIaQuestion) {
      setIaQuestionSeed(initialIaQuestion);
    }
  }, [isOpen, initialTab, initialIaQuestion]);

  if (!isOpen) return null;

  const handlePrint = () => {
    printGuiaAjudaOficial({
      faqs,
      userName,
      activeSecretaria,
      userRole,
    });
  };

  const handleReverDicas = () => {
    if (typeof (window as any).reiniciarDicas === 'function') {
      (window as any).reiniciarDicas();
    } else if (onReiniciarDicas) {
      onReiniciarDicas();
    }
    setDicasReiniciadas(true);
    setTimeout(() => setDicasReiniciadas(false), 4000);
  };

  const faqs = [
    {
      q: 'Não consigo entrar no sistema. O que fazer?',
      a: 'Verifique se você digitou apenas os números de sua matrícula, sem pontos nem traços. Confira se o Caps Lock (tecla de maiúsculas) está desligado ao digitar a senha. Após 5 tentativas incorretas consecutivas, o sistema bloqueia temporariamente por 15 minutos para proteger sua conta.'
    },
    {
      q: 'Esqueci minha senha ou é meu primeiro acesso. Como faço?',
      a: 'Na tela de entrada, clique no botão "Primeiro acesso / Esqueci minha senha". Se você já possui cadastro, envie o pedido direto ao Administrador para redefinição. Se for servidor novo, preencha seus dados cadastrais e aguarde a liberação pelo Administrador (DRH/SMA • Ramal 407).'
    },
    {
      q: 'Fiz meu cadastro de primeiro acesso, mas aparece "Aguardando autorização". É normal?',
      a: 'Sim! Por segurança institucional, todo novo cadastro passa pela conferência do Administrador do sistema na aba "Autorizações & Senhas". Assim que aprovado, você já pode acessar com a matrícula e senha escolhidas. Em caso de urgência, contate o DRH/SMA pelo Ramal 407.'
    },
    {
      q: 'Apareceu a mensagem "Sessão expirada". O que aconteceu?',
      a: 'Por segurança e conformidade com a LGPD, o acesso expira após algumas horas de inatividade. Basta entrar novamente com sua matrícula e senha. Documentos emitidos continuam no Livro e textos não emitidos no Redator ficam protegidos pelo Rascunho Automático.'
    },
    {
      q: 'O número que gerei não aparece no Livro de Numeração?',
      a: 'Clique no botão de sincronização (🔄) no topo da tela para atualizar a visualização em nuvem. Verifique também os filtros rápidos (Todos, Hoje, Este mês, Meus documentos) ou clique em "Todos" para limpar filtros ativos.'
    },
    {
      q: 'Gerei um número de documento por engano ou fiz um teste. O que fazer?',
      a: 'Se o documento já foi protocolado ou circulou, o Administrador deve usar a opção "Anular / Cancelar Número (Protocolo)" na planilha Numeração: o número permanece reservado na sequência e recebe a marcação [ANULADO - motivo] com auditoria em Logs. Já para lançamentos de teste ou duplicidades antes de uso oficial, o Administrador pode utilizar a ferramenta de "Higienização (Excluir)" individualmente ou em lote, com justificativa registrada nos Logs.'
    },
    {
      q: 'A IA assistente do Redator é gratuita? Tem algum custo para os servidores? É segura pela LGPD?',
      a: 'Sim, é 100% gratuita para todos os servidores e secretarias — ninguém precisa cadastrar cartão nem chave de API pessoal. O sistema utiliza um motor híbrido no servidor (NVIDIA NIM Nemotron 3.5 Bolt como motor principal, com contingência automática para Gemini e motor local). Antes de qualquer envio externo, um filtro de conformidade LGPD mascara automaticamente CPFs e e-mails detectados no texto.'
    },
    {
      q: 'O que significam os asteriscos (*) e (**) nos cargos efetivos? E por que minha Função Gratificada/Comissão aparece na assinatura?',
      a: 'Na relação oficial de cargos efetivos da Prefeitura de Rio Claro – RJ, "*" indica Cargo em Extinção (extinto na vacância) e "**" indica Cargo Extinto. Já os cargos de Subsídio (SS), Comissão (CC-01 a CC-08 — Anexo I) e Funções Gratificadas (FG — Anexo II) ficam no campo específico do cadastro e são priorizados automaticamente na linha de assinatura do Redator Oficial, preservando o cargo efetivo para portarias e comissões.'
    },
    {
      q: 'A tela ficou travada ou o layout parece desconfigurado?',
      a: 'Recarregue a página limpando o cache temporário do navegador pressionando simultaneamente as teclas Ctrl + F5 (ou Cmd + Shift + R no Mac). No celular, você também pode abrir o seletor de "Tema e Cores" e escolher o estilo de formulário "Celular / Toque Ampliado".'
    },
    {
      q: 'Quais formatos de documento posso importar com OCR? E se o arquivo tiver assinatura digital?',
      a: 'Clique em "Importar / OCR" na barra superior ou na Central de Início. O sistema aceita envio individual ou em lote de PDF (digital, escaneado ou apresentação até 10 MB), fotos (.jpg/.png/.webp até 10 MB), LibreOffice (.odt), Word atual e antigo (.docx e .doc binário), .rtf, planilhas .csv (Excel Brasil com ; ou ,) e .txt/.html (até 5 MB), incluindo OCR em imagens embutidas. Quando há assinatura digital (ICP-Brasil, Gov.br, PAdES, XMLDSig), o arquivo é lido em modo somente-leitura, o hash SHA-256 é calculado sem alterar o original e o sistema protege a validade jurídica orientando a indexação no Livro sem reexportar o arquivo assinado.'
    },
    {
      q: 'Como clonar o estilo visual de um PDF, DOCX ou ODT do meu setor?',
      a: 'Clique em "Clonar PDF/DOCX" dentro do Redator Oficial (ou abra "Importar / OCR" no topo). Envie um documento modelo do seu setor (ex.: Gabinete do Prefeito, PGM, Controladoria ou Finanças). O sistema analisa automaticamente fonte, tamanho, margens, cabeçalho, cor, ementa, rodapé e assinatura e exibe o botão "Salvar p/ Setor". Depois basta selecionar esse estilo no combo "Modelo Visual" dentro do Redator.'
    },
    {
      q: 'Posso personalizar o endereço da minha secretaria, mudar o setor acima/abaixo da secretaria, escolher os campos da assinatura e salvar só para o meu usuário?',
      a: 'Sim! No topo do Redator Oficial, clique em "Personalizar Timbrado & Assinatura". Você pode: (1) posicionar o Setor de Trabalho acima da Secretaria, abaixo da Secretaria ou oculto; (2) ligar ou desligar Brasão Oficial (útil para papel pré-timbrado), Estado, Prefeitura, Secretaria, Linha Divisória e "Prefeitura no Destinatário" (útil para Ofícios externos); (3) escolher onde exibir o Endereço (Cabeçalho, Rodapé, Ambos ou Oculto), digitar o endereço próprio da sua Secretaria/Setor, ligar/desligar CNPJ e incluir telefone/e-mail de contato; (4) escolher alinhamento (Esquerda, Centro, Direita) e quais campos aparecem na Assinatura (Linha, Cargo, Matrícula nº, Setor/Departamento, Secretaria e Prefeitura). Ao final, clique em "Salvar Meu Padrão" (carrega automaticamente sempre que você logar, isolado pela sua matrícula) ou "Salvar Modelo Pessoal" (cria sua lista exclusiva em "★ Meus Modelos").'
    },
    {
      q: 'Como colocar assinatura dupla (Prefeito + Secretário / Procurador-Geral) em Decretos e Projetos de Lei?',
      a: 'Na seção "Assinatura & Órgão Emissor" do Redator Oficial (disponível mesmo no Modo Simples), clique no botão "Dupla / Referendo". Preencha ou escolha no combo a 2ª autoridade (Secretário ou Procurador-Geral). As duas assinaturas aparecerão perfeitamente alinhadas lado a lado na prévia, na impressão timbrada, no PDF, no Word (.doc) e no arquivo .txt.'
    },
    {
      q: 'Onde encontro modelos prontos da Procuradoria (PGM), Gabinete do Prefeito, Controladoria, Finanças e Licitações (Lei 14.133/21)?',
      a: 'No Banco de Modelos (ou pelos botões de grupo no topo do Redator), você encontra categorias completas e prontas: 10 modelos do Gabinete do Prefeito (Decretos, Mensagens de Lei/Veto, Posse, Portarias), peças jurídicas e judiciais da PGM (Parecer, Nota Técnica, Petição, Contrato, Notificação, CDA, Procuração), Controladoria-Geral (Auditoria, Recomendação, Diligência), Fazenda/Finanças (LRF, CDO, Impacto Orçamentário) e Licitações Lei 14.133/2021 (DFD, ETP, TR, Dispensa/Inexigibilidade, Aditivo).'
    },
    {
      q: 'Quando o sistema sincroniza em segundo plano, eu perco a tela ou o documento em que estou trabalhando?',
      a: 'Não! A sincronização automática em nuvem atualiza os dados silenciosamente em segundo plano sem recarregar a página nem voltar para a tela inicial. Além disso, o Redator mantém auto-save constante do rascunho no seu navegador.'
    },
    {
      q: 'Como aprovar ou recusar cadastros pendentes / servidores inativos na fila de liberação?',
      a: 'Administradores podem acessar "Gestão" > aba "Autorizações & Senhas". Na seção "Servidores Inativos / Aguardando Liberação na Planilha", cada linha possui botões dedicados para "Aprovar / Liberar Acesso" ou "Recusar" (removendo o pedido indevido com confirmação segura e registro em auditoria).'
    },
    {
      q: 'Como usar o Docs PMRC integrado ao SEI-RJ (Estado do Rio de Janeiro)?',
      a: 'No Redator Oficial, ative o interruptor "Modo SEI-RJ (Minuta p/ SEI)". Ele permite informar o "Nº Processo SEI-RJ" (padrão SEI-XXXXXX/XXXXXX/AAAA), indica automaticamente a Série equivalente no SEI (Documento Interno ou Externo) e delega a numeração ao SEI-RJ para evitar duplicidade. Depois basta clicar em "Copiar p/ SEI-RJ" e dar Ctrl+V direto no Editor Interno do SEI — o sistema envia HTML limpo preservando parágrafos, negritos, listas e citações, sem duplicar brasão nem assinatura. A arquitetura do servidor também já está preparada para a Fase 2 (API WebServices PRODERJ).'
    },
    {
      q: 'Como funciona o módulo "Ler, Entender & Responder com IA" e como ele protege dados sigilosos pela LGPD?',
      a: 'Disponível na Central de Início, na Busca Global (Ctrl+K), no topo do Redator Oficial e no pop-up "Ajuda IA", o módulo lê textos colados ou arquivos digitais (PDF digital, DOCX, ODT, DOC, RTF, TXT) 100% localmente sem OCR em nuvem. Antes de qualquer consulta à IA externa, o Escudo LGPD Interativo mascara 11 categorias de dados pessoais (CPF, CNPJ, RG, CNS/SUS, PIS/NIS, telefones, e-mails, banco/PIX, endereços, CEP e termos sigilosos manuais) e permite revisar o texto anonimizado. Se detectar Segredo de Justiça, saúde/CID, menores (ECA), PAD ou sigilo fiscal, recomenda o "Modo 100% Local (Sem Nuvem)", que estrutura o plano de ação e a minuta integralmente no servidor sem enviar nada à nuvem.'
    },
    {
      q: 'Como secretárias e assessores produzem documentos para o Prefeito ou Chefes assinarem sem queimar número oficial?',
      a: 'O Administrador vincula no cadastro do assessor (Gestão > Servidores > "Vínculo de Assessoria") para quais autoridades ele pode redigir (ex.: Prefeito Municipal, Secretários, Diretores). No Redator Oficial, aparece a barra de 1 clique "Elaborando para:": ao escolher a chefia, o sistema preenche automaticamente nome, cargo e matrícula do signatário e separa na auditoria quem elaborou de quem assina (com opção de rodapé discreto "Elaborado por: iniciais — Mat."). Ao finalizar, o assessor pode "Emitir em Nome da Chefia" (quando já autorizado) ou "Enviar p/ Chefia (Sem Numerar)" — o documento vai para a "Pasta da Chefia" com status AGUARDANDO CHEFIA sem consumir número oficial. Quando a autoridade aprova, o número definitivo é gerado na hora; se precisar de ajustes, pode devolver com observação para o assessor corrigir e reenviar.'
    },
    {
      q: 'Como enviar um memorando ou ofício de mesmo teor para duas ou mais secretarias (Múltiplos Destinatários)?',
      a: 'No campo Destinatário do Redator Oficial, clique em "+ Múltiplos Destinatários" (ou no botão "+" ao lado do campo) e adicione quantas secretarias ou setores precisar — inclusive usando o atalho "+ Todas as Secretarias". Com 2 ou mais destinatários selecionados, escolha o modo oficial desejado: (1) "Mesmo Nº (Conjunto / Circular)" — gera 1 único número oficial listando todos os destinatários no timbrado (com atalhos de 1 clique para trocar a espécie para Circular e ajustar o vocativo para o plural); ou (2) "1 Nº por Destinatário (Lote)" — gera 1 número oficial sequencial independente para cada secretaria (ou 1 minuta por secretaria na Pasta da Chefia), registra tudo no Livro e libera o botão "Imprimir / PDF do Lote (N vias)" para imprimir ou baixar todas as vias juntas (1 por página A4).'
    },
    {
      q: 'Posso editar um documento que já foi salvo e numerado no Livro de Numeração?',
      a: 'Sim! O criador/elaborador do documento (assim como a autoridade signatária ou um Administrador) pode clicar no botão "Editar" no Livro de Numeração para corrigir o conteúdo ou detalhes do expediente mantendo o mesmo número oficial já expedido. Por transparência e segurança jurídica, toda edição pós-salvamento registra obrigatoriamente nos Logs de Auditoria o usuário, data/hora, justificativa e resumo das alterações realizadas.'
    },
    {
      q: 'Quais ferramentas profissionais existem no Modo Avançado do Redator Oficial? E como edito o chamamento (vocativo) e a matrícula na assinatura?',
      a: 'No Redator Oficial, você já pode escolher ou editar livremente o chamamento inicial (vocativo) e conferir/editar o campo "Matrícula nº" nas assinaturas (Individual ou Dupla/Referendo), que sai impresso abaixo do cargo na prévia, PDF A4, Word e .txt. Ativando o "Modo Avançado", você libera: personalização individual de parágrafos (recuo 1ª linha, esquerda e tabulação), espaçamento entre linhas (1,0 a 2,0), visualização de caracteres não imprimíveis (¶, espaços · e alertas de espaços duplos), fontes (Arial, Times New Roman ou Calibri) e tamanhos independentes por item do documento ("Aa Itens": cabeçalho, dados/assunto, vocativo, corpo, fecho e assinatura — ou 1 fonte/tamanho para todos de uma vez, salvos no seu modelo pessoal), Localizar e Substituir (Ctrl+H), Conversor de Caixa (Aa), Tabelas Oficiais em Markdown com modelos prontos, Símbolos Jurídicos (§, º, ª) e Data por Extenso, Pincel de Formatação, sobrescrito/subscrito, métricas A4 em tempo real, salto rápido entre [CAMPOS] e Modo Foco.'
    },
    {
      q: 'Para que serve o botão flutuante "Ajuda IA"? Posso movimentar o botão e o chat pela tela?',
      a: 'É o guia passo a passo e suporte em tempo real do servidor: funciona em qualquer tela, acende balões piscando sobre os botões certos da interface e tanto o botão "Ajuda IA" quanto a janela "Suporte IA • Docs PMRC" podem ser arrastados livremente (mouse ou toque). Para economizar requisições com centenas de servidores simultâneos, opera em Modo Econômico Sob Demanda (leitura da tela pausada por padrão — ativada apenas ao clicar em "Diagnosticar" ou ligar "Lendo tela", sempre com Escudo LGPD) e traz atalhos diretos para "Triagem Autos", "Ler & Responder", "Modo SEI-RJ" e o Manual A4.'
    },
    {
      q: 'Como funciona a Central Inteligente Unificada (Leitura, Triagem & Encaminhamento) e o Radar Automático de Dossiês?',
      a: 'Clique em "Abrir Central Inteligente" na Central de Início (ou pressione Ctrl+K e digite "triar"). Você pode subir 1 ou vários PDFs multipáginas (OCR 100% local), imagens/prints via Ctrl+V, arquivos Word/ODT/TXT ou colar texto direto. No Modo Automático, o sistema identifica o tipo de expediente (Sindicância, PAD, CAC/TAC, Processo Adm. Lei 14.133/21, RH ou Ofício/Demanda), cruza automaticamente com seus Processos & Dossiês (permitindo atualizar um dossiê existente ou criar um novo pré-preenchido em 1 clique), monta a Sequência Sugerida de Encaminhamento, permite "Perguntar aos Autos" e abre a minuta pronta no Redator Oficial.'
    },
    {
      q: 'Como funciona o Editor Visual de Revisão LGPD para PDFs e imagens (com destruição irreversível de pixels)?',
      a: 'Em qualquer PDF ou print (PNG/JPG/WebP, inclusive via Ctrl+V) carregado na Central Inteligente (botão "Tarjar LGPD") ou no atalho "Editor Visual LGPD", o OCR 100% local detecta automaticamente dados pessoais sensíveis (CPF, CNPJ, RG, CNS, PIS, e-mail, telefone, CEP, matrícula, dados bancários, senhas e blocos à direita de rótulos como "Interessado:", "Paciente:", "Assinado por"), preservando leis e decretos públicos (ex.: 13.709/2018, 12.527/2011). Você conta com Pincel (P/M/G), Retângulo, Ajustar/Mover/Redimensionar, margem fina, Ctrl+Z e modo Tarja Preta ("LGPD") ou Mosaico — destruindo irreversivelmente os pixels reais no canvas (sem EXIF) após sua confirmação obrigatória.'
    },
    {
      q: 'O que há de novo em Processos & Dossiês (Linha do Tempo das 4 Fases, Termo de Remessa e Radar de Prazos)?',
      a: 'No módulo "Processos & Dossiês" (Sindicância, PAD, CAC/TAC e Coleções), cada processo exibe uma Linha do Tempo Visual das 4 Fases (com contagem ok/total de peças concluídas nos 22 modelos oficiais MOD-087 a MOD-108) e o botão 1-clique "Termo de Remessa", que gera automaticamente um Despacho de Remessa e Índice Cronológico dos Autos listando todas as peças vinculadas e folhas triadas, abrindo pronto no Redator Oficial. Na Central de Início, o Radar Proativo de Prazos avisa automaticamente (sem consumir IA) quando algum processo está vencido ou vencendo em até 7 dias, com botão imediato para "Pedir Prorrogação (MOD-104)".'
    },
    {
      q: 'Como alternar entre Modo Simples e Modo Completo na Central de Início e usar a Paleta de Comandos (Ctrl+K)?',
      a: 'Na Central de Início, clique no seletor "Modo Simples / Modo Completo" acima da grade de módulos: o Modo Simples mantém a tela ultra enxuta com os módulos essenciais do dia a dia (salvando sua preferência no navegador), enquanto o Modo Completo exibe também Processos & Dossiês, Integrações e Importar/OCR. Já pressionando Ctrl+K (ou clicando em Buscar), você acessa a Paleta de Comandos: basta digitar ações como "novo ofício", "memorando", "triar pdf", "dossiê", "pasta da chefia", "modo simples" ou "manual a4" e pressionar Enter para executar na hora.'
    },
    {
      q: 'Como configurar modelos gratuitos NVIDIA NIM e o servidor Ollama local no Roteador de IA (Central Técnica)?',
      a: 'Administradores clicam em "Central Técnica" no topo da tela para abrir o "Roteador de IA Custo Zero & Modo Econômico Sob Demanda". O painel lista automaticamente todos os modelos instalados no seu servidor Ollama local (com tamanho, quantização e status "Na VRAM") ao lado de modelos gratuitos NVIDIA NIM (como nemotron-3.5-super-vl-120b-a12b, qwen4-35b-a3b e deepseek-v4.1-flash) e OpenRouter Free. Ao clicar em "Rodar Ranking Agora", o sistema mede e desconta o tempo de carregamento/aquecimento na VRAM (load_duration) para classificar os modelos pela velocidade real de resposta aquecida e garantir fallback automático sem custos.'
    },
    {
      q: 'Como desativo ou mostro novamente os balões de dicas flutuantes?',
      a: 'Em qualquer balão de dica que aparecer, você pode clicar em "Parar dicas" para ocultá-las. Além disso, os ícones de interrogação (?) ao lado dos campos podem ser clicados ou sobrepostos com o mouse a qualquer momento. Para reativar todas as dicas flutuantes automáticas, clique no botão "Mostrar as dicas de novo" logo abaixo.'
    }
  ];

  const buscaNormalizada = buscaGuia.trim().toLowerCase();
  const faqsFiltradas = buscaNormalizada
    ? faqs.filter(f => f.q.toLowerCase().includes(buscaNormalizada) || f.a.toLowerCase().includes(buscaNormalizada))
    : faqs;

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div 
        id="modal-guia-ajuda"
        className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full sm:w-[95vw] sm:max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[95dvh] sm:max-h-[92dvh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Top Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 flex-shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400 flex items-center justify-center border border-sky-300 dark:border-sky-800 shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm sm:text-base text-slate-800 dark:text-slate-100 tracking-tight">
                  Guia de Orientações & Ajuda ao Servidor
                </h3>
                <span className="px-2 py-0.5 text-[10px] font-black bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 rounded border border-emerald-300 dark:border-emerald-700">
                  {APP_VERSION_FULL}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Prefeitura Municipal de Rio Claro – RJ • Assistente IA de dúvidas, passo a passo ilustrado e respostas rápidas
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              title="Imprimir ou Salvar em PDF o Manual Oficial de Capacitação A4 Timbrado (15 seções + Roteiro Prático de Curso + FAQ)"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Imprimir Manual (A4)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Fechar Guia"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Barra de Busca Rápida no Guia / Encaminhamento para IA */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-shrink-0">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={buscaGuia}
              onChange={e => {
                setBuscaGuia(e.target.value);
                if (e.target.value.trim() && activeTab !== 'faq' && activeTab !== 'ia') {
                  setActiveTab('faq');
                }
              }}
              placeholder="Buscar no Guia (ex.: Pasta da Chefia, Assessoria, Modo Avançado, Matrícula, Editar salvo, SEI-RJ, LGPD)..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
          {buscaGuia.trim() && (
            <button
              type="button"
              onClick={() => {
                setIaQuestionSeed(buscaGuia.trim());
                setActiveTab('ia');
              }}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Perguntar à IA</span>
            </button>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/50 flex-shrink-0 scrollbar-none text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('ia')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'ia'
                ? 'bg-violet-600 text-white shadow-xs font-bold'
                : 'text-violet-700 dark:text-violet-300 bg-violet-50/80 dark:bg-violet-950/50 hover:bg-violet-100 dark:hover:bg-violet-900/60 border border-violet-200 dark:border-violet-800'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Perguntar à IA</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('escrever')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'escrever'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Escrever Documento</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('chefia')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'chefia'
                ? 'bg-amber-600 text-white shadow-xs font-bold'
                : 'text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 border border-amber-200/80 dark:border-amber-800/80'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Assessoria &amp; Chefia</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sei')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'sei'
                ? 'bg-teal-600 text-white shadow-xs font-bold'
                : 'text-teal-700 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-950/70 border border-teal-200/80 dark:border-teal-800/80'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Integração SEI-RJ</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ler_responder')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'ler_responder'
                ? 'bg-emerald-600 text-white shadow-xs font-bold'
                : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/80'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Ler &amp; Responder + LGPD</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('estilos')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'estilos'
                ? 'bg-indigo-600 text-white shadow-xs font-bold'
                : 'text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/60'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Estilos, Setores &amp; PGM</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('importar')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'importar'
                ? 'bg-emerald-600 text-white shadow-xs font-bold'
                : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar &amp; OCR</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('numero')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'numero'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Pegar Número</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('livro')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'livro'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Consultar Livro</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('senha')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'senha'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>Senha & Acesso</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('comissoes')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'comissoes'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Comissões & PAD/CAC</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('app')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'app'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Instalar no PC/Celular</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'admin'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Administradores</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('glossario')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'glossario'
                ? 'bg-sky-600 text-white shadow-xs font-bold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Glossário</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('faq')}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'faq'
                ? 'bg-amber-600 text-white shadow-xs font-bold'
                : 'text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/60'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Algo deu errado? (FAQ)</span>
          </button>
        </div>

        {/* Content Area */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6 text-sm text-slate-700 dark:text-slate-300">
          
          {/* Box de 3 Passos Essenciais (Aparece no topo) */}
          <div className="bg-gradient-to-r from-sky-50 to-blue-50 dark:from-slate-800/70 dark:to-sky-950/40 p-4 rounded-xl border border-sky-200 dark:border-sky-800/60">
            <h4 className="font-bold text-xs uppercase tracking-wider text-sky-800 dark:text-sky-300 mb-2 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-sky-500" />
              Os 3 Primeiros Passos no Banco Mestre
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-white/80 dark:bg-slate-900/80 p-3 rounded-lg border border-sky-100 dark:border-slate-700">
                <span className="font-black text-sky-600 dark:text-sky-400 text-sm block mb-1">1. Central de Início e Pasta</span>
                Após o login, a <b>Central de Início</b> mostra sua <b>Secretaria Ativa</b>, rascunhos pendentes, atos recentes e atalhos diretos para cada módulo.
              </div>
              <div className="bg-white/80 dark:bg-slate-900/80 p-3 rounded-lg border border-sky-100 dark:border-slate-700">
                <span className="font-black text-sky-600 dark:text-sky-400 text-sm block mb-1">2. Escolha a Tarefa</span>
                Acesse direto o <b>Redator Oficial</b>, <b>Despachos</b>, <b>Livro de Numeração</b>, <b>Importar PDF/DOCX</b> ou alterne entre <b>Início</b> e <b>Modelos</b> no topo.
              </div>
              <div className="bg-white/80 dark:bg-slate-900/80 p-3 rounded-lg border border-sky-100 dark:border-slate-700">
                <span className="font-black text-sky-600 dark:text-sky-400 text-sm block mb-1">3. Gere o Número e Exporte</span>
                Clique em <b>Gerar Número Oficial</b>, revise na visualização flutuante e baixe direto em <b>PDF A4 Timbrado</b> ou <b>Word (.doc)</b>.
              </div>
            </div>
          </div>

          {/* TAB: PERGUNTAR À IA */}
          {activeTab === 'ia' && (
            <AjudaAssistenteIA
              key={iaQuestionSeed || 'guia-ia'}
              variant="guia"
              userRole={userRole}
              activeSecretaria={activeSecretaria}
              userName={userName}
              initialQuestion={iaQuestionSeed}
              onIrParaAbaGuia={aba => setActiveTab(aba)}
            />
          )}

          {/* TAB: ESCREVER DOCUMENTO */}
          {activeTab === 'escrever' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-sky-500" />
                  Como Escrever e Emitir Documentos no Redator Oficial
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Organizado em 4 blocos temáticos recolhíveis, com modo focado Por Etapa, conferência automática pré-emissão, cláusulas oficiais em 1 clique e histórico de versões.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Workspace em 4 Blocos Temáticos + Modos "Ver Tudo", "Por Etapa" e "Simples / Avançado"</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Para manter a tela limpa mesmo com dezenas de ferramentas, o Redator é organizado em <b>4 blocos temáticos recolhíveis</b> com barra de navegação rápida no topo: <b>01. Identificação, Destino e Numeração</b> (espécie, destinatários, assessorias e prévia do número), <b>02. Redação Oficial</b> (assunto, vocativo, editor visual, cláusulas rápidas e Assistente IA), <b>03. Assinatura e Fecho</b> (fecho, assinatura individual/dupla/comissões e matrícula) e <b>04. Timbrado, Aparência e SEI-RJ</b> (recolhido por padrão com resumo ao vivo do estilo, fonte e margens). Alterne no topo entre <b>Ver Tudo</b> (todos os blocos na página) ou <b>Por Etapa</b> (um bloco focado por vez com botões <i>Anterior / Próximo</i>), além de <b>Simples</b> vs. <b>Avançado</b> para exibir ou ocultar a suíte editorial avançada.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Tipo, Múltiplos Destinatários (Mesmo Teor), Assunto &amp; Vocativo Editável</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      No <b>Bloco 01</b>, selecione entre <b>Memorando</b>, <b>Ofício</b>, <b>Despacho</b>, <b>Circular</b>, <b>Portaria</b>, <b>E-mail</b> (ou <b>Decreto / Ato PAD / Termo TAC / Peças PGM</b> no Modo Avançado). Quando precisar enviar um documento de <b>mesmo teor para 2 ou mais secretarias</b>, clique em <b>"+ Múltiplos Destinatários"</b> (ou em <b>"+ Todas as Secretarias"</b>) e escolha entre <b>Mesmo Nº (Conjunto / Circular)</b> — 1 único número com todos os destinatários listados — ou <b>1 Nº por Destinatário (Lote)</b>, que gera vias sequenciais independentes com impressão/PDF em lote (1 via por página A4) e também funciona com a <b>Pasta da Chefia</b>. No <b>Bloco 02</b>, personalize o <b>Chamamento Inicial (Vocativo)</b> com pronomes padronizados ou texto livre.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Editor Visual (WYSIWYG), Cláusulas Rápidas, Parágrafos, <code>¶</code> &amp; <code>Aa Itens</code></h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Formate em tempo real com <b>Negrito</b>, <i>Itálico</i>, sublinhado, listas, citações e recuos, ou clique em <b>Cláusulas Rápidas</b> no cabeçalho do editor para inserir em 1 clique frases oficiais de <b>Abertura</b>, <b>Instrução e Prazo</b>, <b>Fundamentação Legal</b> (Lei 14.133/2021, LGPD, Estatuto) e <b>Encerramento</b>. No <b>Modo Avançado</b>, ajuste as 4 margens da página A4 (padrão PMRC: <b>Esq. 3,0 cm</b>, <b>Dir. 2,0 cm</b>, <b>Sup. 2,5 cm</b>, <b>Inf. 2,0 cm</b>), personalize <b>individualmente recuos e tabulações de cada parágrafo</b> (<code>Tab</code> / <code>Shift+Tab</code>), altere o <b>Espaçamento entre linhas</b> (1,0 / 1,15 / 1,5 / 2,0), ative <b>Mostrar caracteres não imprimíveis (<code>¶</code>)</b> e use <b><code>Aa Itens</code></b> (<b>Fontes e Tamanhos por Item</b>) para escolher a <b>fonte</b> (<i>Arial</i>, <i>Times New Roman</i> ou <i>Calibri</i>) e o <b>tamanho</b> de cada item individualmente ou para <b>todos os itens</b> de uma vez.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">4</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Conferência Pré-Emissão, Versões da Sessão &amp; Produtividade Editorial</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Conferência Pré-Emissão &amp; Zoom da Prévia A4</b>
                        <span className="text-slate-600 dark:text-slate-400">Faixa ao vivo acima da folha A4 confere destinatário, assunto, texto, <code>[CAMPOS]</code> pendentes e signatário — clique em qualquer alerta para saltar direto ao bloco certo, e ajuste o zoom em <b>85% / 100% / 115%</b>.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Histórico de Versões da Sessão &amp; Botão "Novo"</b>
                        <span className="text-slate-600 dark:text-slate-400">Salve pontos de restauração pelo botão <b>Versões</b> na barra superior e volte para qualquer texto anterior com segurança. Ao clicar em <b>Novo</b>, o sistema guarda um backup automático antes de limpar.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Localizar/Substituir (<code>Ctrl+H</code>), Caixa &amp; Tabelas Editáveis</b>
                        <span className="text-slate-600 dark:text-slate-400">Busque e substitua em lote, converta caixa (<code>Aa▾</code>), insira <b>Tabelas Oficiais</b> (com barra automática para <b>+ Linha, Excluir Linha, + Coluna, Excluir Coluna e Excluir Tabela</b>), <b>Símbolos (<code>§</code>)</b> e <b>Data por Extenso</b>.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                        <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Pincel, Sobrescrito, Métricas A4 &amp; Salto <code>[CAMPOS]</code></b>
                        <span className="text-slate-600 dark:text-slate-400">Copie estilos com o Pincel, aplique <code>x²</code>/<code>x₂</code>, acompanhe palavras e páginas A4 estimadas ao vivo e salte direto para o próximo <code>[CAMPO]</code> pendente.</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-violet-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">5</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Assistente de IA Híbrido (Gratuito + Proteção LGPD)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Clique em <b>"Assistente IA"</b> dentro do Bloco 02 para redigir minutas do zero, revisar gramática, formalizar a linguagem administrativa ou resumir ofícios. O motor híbrido (<b>NVIDIA NIM Nemotron 3.5 Bolt</b> + contingência automática <b>Gemini</b> e motor local) é <b>100% gratuito para os servidores</b> e aplica <b>mascaramento automático de CPFs e e-mails (LGPD)</b> antes do envio externo.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">6</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Assinatura com Matrícula nº, Prévia Flutuante em Folha A4, Numeração &amp; Rodapé Limpo</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Expanda em <b>"Tela Toda"</b> ou ative a <b>"Prévia Flutuante"</b> — dentro dela, clique em <b>"Folha A4"</b> para visualizar a proporção exata de impressão em <b>A4, Ofício, Carta ou A5</b> (<b>Retrato/Paisagem</b>, escala proporcional <b>Ajustar / 50% / 75% / 100%</b>, margens reais em cm e linhas tracejadas de <b>quebra de página</b>). No <b>Bloco 03</b>, o sistema prioriza automaticamente seu <b>Cargo em Comissão (Anexo I)</b> ou <b>Função Gratificada (Anexo II)</b> e preenche o campo editável <b>Matrícula nº</b> (Individual e <b>Dupla / Referendo</b>). No rodapé de ações, os botões essenciais ficam sempre em 1 clique — <b>Word (.doc)</b>, <b>PDF</b>, <b>Imprimir</b>, <b>Copiar p/ SEI</b> e a ação principal <b>Emitir e Registrar na Numeração</b> (ou <b>Enviar p/ Chefia</b>) — enquanto opções secundárias (<b>Copiar Texto</b>, <b>.txt</b>, <b>Abrir E-mail</b> e <b>API SEI-RJ</b>) ficam organizadas no menu <b>Mais</b>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-amber-50 dark:bg-amber-950/40 p-3 rounded-lg border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <b>Rascunho Automático (Auto-save) + Versões da Sessão:</b> Enquanto você digita, o Redator salva seu rascunho automaticamente a cada instante (exibindo <i>"Salvo HH:mm"</i> no topo). Se fechar sem querer ou a energia cair, ao reabrir basta clicar em <b>"Restaurar rascunho"</b>. Use ainda <b>Versões</b> para guardar marcos antes de grandes alterações.
                </div>
              </div>
            </div>
          )}

          {/* TAB: ASSESSORIA DOCUMENTAL & PASTA DA CHEFIA */}
          {activeTab === 'chefia' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Briefcase className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    Assessoria Documental, Delegação de Redação &amp; Pasta da Chefia
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Fluxo completo para secretárias, assessores e gabinetes que elaboram documentos para Prefeito, Secretários ou Diretores assinarem — com rastreabilidade e sem queimar numeração oficial.
                  </p>
                </div>
                <span className="self-start sm:self-auto px-2 py-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 rounded border border-amber-200 dark:border-amber-800">
                  Gabinete &amp; Secretarias
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Vínculo de Assessoria no Cadastro (Configurado pelo Administrador)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Em <b>Gestão &gt; Servidores</b>, o Administrador marca no cadastro do assessor/secretária o campo <b>"Vínculo de Assessoria (Redigir em Nome de...)"</b>, selecionando o <b>Prefeito Municipal</b> e/ou quaisquer Secretários, Procurador-Geral ou Diretores que esse servidor assessora.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Barra de 1 Clique "Elaborando para:" no Redator Oficial</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Sempre que um assessor vinculado abre o Redator Oficial, aparece no topo a barra <b>"Elaborando para:"</b>. Com 1 clique, ele escolhe se o expediente é de <b>sua própria assinatura</b> ou em nome da <b>autoridade vinculada</b> — preenchendo automaticamente nome, cargo, matrícula e secretaria do signatário.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Separação Elaborador × Signatário &amp; Rodapé Discreto de Gabinete</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      O sistema mantém <b>rastreabilidade jurídica separada</b>: na folha timbrada consta a assinatura da autoridade, enquanto os <b>Logs e o Livro de Numeração</b> registram exatamente quem <i>elaborou</i> e quem <i>assina</i>. Se desejar, ative a opção <b>"Rodapé discreto de gabinete"</b> para imprimir uma linha sutil no rodapé A4 (ex.: <i>Elaborado por: M.S. — Mat. 001234</i>).
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">4</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Fluxo Duplo de Finalização (Modo Direto vs. Modo Conferência)</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                        <b className="text-emerald-900 dark:text-emerald-200 block mb-0.5">Emitir em Nome da Chefia (Direto)</b>
                        <span className="text-emerald-800 dark:text-emerald-300">Para atos já despachados/autorizados pela chefia: gera e reserva o número oficial imediatamente com selo <code>ASSESSORIA</code> e auditoria completa.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
                        <b className="text-amber-900 dark:text-amber-200 block mb-0.5">Enviar p/ Chefia (Sem Numerar)</b>
                        <span className="text-amber-800 dark:text-amber-300">Envia a minuta pronta para a <b>Pasta da Chefia</b> com status <code>AGUARDANDO CHEFIA</code> <b>sem queimar número oficial</b> antes da aprovação.</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">5</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Pasta da Chefia: Conferir, Aprovar e Numerar ou Devolver com Observação</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Pelo botão <b>"Pasta da Chefia"</b> no topo (com contador de pendências) ou pelos alertas da <b>Central de Início</b>, chefes e assessores acompanham 3 abas:
                      {' '}<b>Para Conferência</b> (abrir a minuta no Redator, <b>Aprovar e Numerar</b> em 1 clique gerando o número definitivo, ou <b>Devolver c/ Observação</b>),
                      {' '}<b>Devolvidos</b> (o assessor lê o recado da chefia, ajusta o texto no Redator e reenvia) e
                      {' '}<b>Enviados / Aprovados</b>. No <b>Livro de Numeração</b>, os selos <code>AGUARDANDO CHEFIA</code>, <code>DEVOLVIDO</code>, <code>ASSESSORIA</code> e <code>APROVADO CHEFIA</code> permitem filtrar tudo com 1 clique.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <b>Zero desperdício de numeração:</b> Enquanto um expediente estiver em conferência ou devolvido para ajustes, nenhum número oficial é consumido. O número sequencial só é gerado no momento exato em que a chefia aprova ou o assessor emite em modo direto autorizado.
                </div>
              </div>
            </div>
          )}

          {/* TAB: INTEGRAÇÃO SEI-RJ */}
          {activeTab === 'sei' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ExternalLink className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                    Integração com o SEI-RJ (Estado do Rio de Janeiro)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Use o Docs PMRC como estação de redação inteligente pré-SEI sem duplicar numeração nem quebrar a formatação do Editor SEI.
                  </p>
                </div>
                <span className="self-start sm:self-auto px-2 py-0.5 text-[10px] font-bold bg-teal-100 dark:bg-teal-950/80 text-teal-800 dark:text-teal-300 rounded border border-teal-200 dark:border-teal-800">
                  Fase 1 Ativa • Fase 2 Pronta
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Ative o interruptor "Modo SEI-RJ (Minuta p/ SEI)" no Redator</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Ao ligar o <b>Modo SEI-RJ</b>, o Docs PMRC oculta a geração de numeração local e delega o número oficial ao próprio SEI-RJ — evitando dois números conflitantes para o mesmo documento. Sua escolha fica salva automaticamente no navegador.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Informe o Nº do Processo SEI-RJ e confira a Série equivalente</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Digite o número no campo <b>Nº Processo SEI-RJ</b> — o sistema aplica máscara e validação automática no padrão fluminense (<code>SEI-XXXXXX/XXXXXX/AAAA</code>) e mostra qual <b>Série SEI</b> abrir no portal estadual (indicando se deve ser <b>Documento Interno</b> no editor ou <b>Documento Externo</b> em PDF).
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Use "Copiar p/ SEI-RJ" (HTML Limpo para o Editor Interno)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Redija com os modelos setoriais e o Assistente de IA do Docs PMRC. Quando finalizar, clique em <b>"Copiar p/ SEI-RJ"</b> e pressione <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[10px] font-mono">Ctrl+V</kbd> no Editor Interno (CKEditor) do SEI-RJ. O texto vai em <b>HTML limpo</b> preservando parágrafos, recuos, negrito, itálico, listas e citações — <b>sem duplicar brasão, cabeçalho nem bloco de assinatura</b> (que o SEI gera automaticamente).
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-teal-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">4</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Documento Externo em PDF e Rastreabilidade no Livro / Ctrl+K</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Para atos com layout timbrado completo (como Decretos, Portarias ou anexos assinados fora), clique em <b>"PDF p/ Doc. Externo SEI"</b>. Quando o número do processo SEI é vinculado a registros no Livro de Numeração, um selo clicável (<code>SEI-...</code>) aparece nos cartões, na tabela e na <b>Busca Global (<kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[10px] font-mono">Ctrl+K</kbd>)</b>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-indigo-50 dark:bg-indigo-950/40 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800/60 text-xs text-indigo-900 dark:text-indigo-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Fase 2 (Integração Direta via API WebServices PRODERJ — Prevista para Dezembro)</span>
                </p>
                <p className="leading-relaxed text-indigo-800 dark:text-indigo-300">
                  A arquitetura do servidor já está preparada para comunicação direta com a API do SEI-RJ. Assim que as credenciais institucionais (URL do WebService, Sigla do Sistema e Chave de Serviço) forem ativadas pela Prefeitura/PRODERJ, o botão <b>"Enviar ao SEI-RJ (API)"</b> aparecerá automaticamente no Redator para criar minutas diretamente dentro do processo SEI.
                </p>
              </div>
            </div>
          )}

          {/* TAB: LER, ENTENDER & RESPONDER + ESCUDO LGPD + POP-UP SUPORTE IA */}
          {activeTab === 'ler_responder' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    Central Inteligente (Leitura, Triagem &amp; Encaminhamento) + Tarja Visual LGPD
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Ferramenta unificada v4.5: leia PDFs (OCR local), prints (Ctrl+V), Word/ODT ou texto colado, tarje dados sensíveis no canvas, cruze com Processos &amp; Dossiês e pergunte aos autos com proteção LGPD rígida.
                  </p>
                </div>
                <span className="self-start sm:self-auto px-2 py-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 rounded border border-emerald-200 dark:border-emerald-800">
                  LGPD Lei 13.709/2018
                </span>
              </div>

              <div className="space-y-3">
                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Envie PDFs, prints (Ctrl+V), Word/ODT ou cole texto (Modo Automático + OCR 100% Local)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Clique em <b>"Abrir Central Inteligente"</b> na Central de Início (ou use <code>Ctrl+K</code> → <em>"triar"</em>). Suba 1 ou vários PDFs multipáginas, fotos/prints via <code>Ctrl+V</code>, <code>.docx</code>, <code>.odt</code>, <code>.txt</code> ou clique em <b>"Colar texto direto"</b>. O navegador executa leitura nativa + OCR local <code>tesseract.js</code> apenas nas páginas escaneadas, detecta o tipo de expediente automaticamente e libera o botão <b>"Tarjar LGPD"</b> (Tarja Preta ou Mosaico irreversível no canvas).
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Escudo LGPD Interativo: Anonimização Reversível &amp; Termos Sigilosos</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Em tempo real no seu navegador, o sistema detecta e substitui por marcadores seguros (como <code>[CPF_1]</code>, <code>[EMAIL_1]</code>, <code>[SUS_1]</code>, <code>[CONTA_1]</code>) até <b>11 categorias de dados pessoais</b>: CPF, CNPJ, RG, Cartão SUS (CNS), PIS/NIS, telefones, e-mails, dados bancários/PIX, endereços, CEP e <b>termos sigilosos que você adicionar manualmente</b> (como nomes de partes, menores ou servidores). Você pode clicar em <b>"Ver texto anonimizado"</b> para conferir exatamente o que sairá para a IA.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-rose-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Segredo de Justiça &amp; Modo 100% Local (Sem Nuvem)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Ao detectar gatilhos legais sensíveis (<b>Segredo de Justiça — CPC art. 189</b>, <b>Dados de Saúde/CID — LGPD art. 5º, II</b>, <b>Criança/Adolescente — ECA / LGPD art. 14</b>, <b>PAD/Sindicância</b> ou <b>Sigilo Fiscal/Bancário</b>), o Escudo acende um alerta imediato e destaca o botão <b>"Modo 100% Local (Sem Nuvem)"</b>. Nesse modo, nenhum dado é enviado a provedores externos — o plano de ação e a minuta estruturada são montados localmente.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-sky-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">4</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Antecipação Inteligente por Órgão &amp; Abertura Direta no Redator</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      O sistema identifica prazos, número CNJ/SEI, urgência e sugere de <b>2 a 4 providências sob medida</b> para a sua secretaria ativa (ex.: na <b>PGM</b>, antecipa tanto o <i>Memorando de Cumprimento</i> à secretaria competente quanto a <i>Petição/Ofício ao Juízo</i>; no <b>Gabinete</b>, <i>Despacho Decisório</i> ou <i>Ofício de Gabinete</i>; no <b>RH/SMA</b>, <i>Memorando Funcional</i>; na <b>SMF</b>, <i>Manifestação Orçamentária/LRF</i>; na <b>CGM</b>, <i>Diligência/Recomendação</i>). Escolha a opção, digite sua diretriz de mérito em 1 linha (ex.: <i>"deferir", "pedir dilação de 15 dias"</i>) e clique em <b>"Gerar e Abrir no Redator"</b>.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-violet-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">5</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Pop-up Flutuante e Arrastável "Suporte IA • Docs PMRC" com Visão da Tela (LGPD)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Em qualquer tela, o botão flutuante de alta visibilidade <b>"Ajuda IA"</b> (compatível inclusive com computadores antigos) é <b>livremente arrastável</b> pelo mouse ou toque para não atrapalhar sua leitura — e a janela do chat também pode ser arrastada pela barra superior (clique no ícone de restaurar ou dê duplo clique no cabeçalho para voltar ao canto padrão). Com a barra de <b>Visão Contextual da Tela</b> (<b>Lendo tela / Pausado</b> + botão <b>Diagnosticar</b>), a IA entende o estado atual da sua rotina mantendo o <b>Escudo LGPD</b> ativo (mascarando dados pessoais e bloqueando a leitura de rascunhos sob sigilo), com atalhos diretos ao <b>Modo SEI-RJ</b>, <b>Ler &amp; Responder</b> e <b>Guia A4</b>.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <b>Revisão Humana Obrigatória:</b> Toda minuta aberta no Redator exibe um painel de checklist destacando prazos e trechos <code>[COMPLETAR: ...]</code> para conferência. A IA antecipa o rascunho técnico e a estrutura, mas a validação final e a assinatura pertencem sempre ao servidor responsável.
                </div>
              </div>
            </div>
          )}

          {/* TAB: ESTILOS VISUAIS, SETORES & PROCURADORIA (PGM) */}
          {activeTab === 'estilos' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Palette className="w-5 h-5 text-indigo-500" />
                  Perfis Visuais por Setor, Clonador de PDF, Assinatura Dupla &amp; Modelos Setoriais
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Padronize o timbrado de cada órgão da Prefeitura, clone estilos de arquivos existentes e use minutas prontas para todos os setores.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 space-y-1.5">
                  <h5 className="font-bold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                    <Palette className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    1. Perfis Oficiais + Clonador de PDF/DOCX/ODT
                  </h5>
                  <p className="text-indigo-900 dark:text-indigo-300 leading-relaxed">
                    No topo do Redator, escolha o <b>Modelo Visual</b> (<i>Meus Modelos Pessoais</i>, <i>PMRC/SMA</i>, <i>Gabinete Solene</i>, <i>PGM Jurídico</i>, <i>Controladoria CGM</i>, <i>Finanças SMF</i> ou <i>Secretarias</i>). Quer copiar exatamente o padrão de um arquivo real do setor? Clique em <b>"Clonar PDF/DOCX"</b>, suba o modelo e salve para reutilizar em 1 clique.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/60 space-y-1.5">
                  <h5 className="font-bold text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                    2. Assinatura Dupla / Referendo (Prefeito + Secretário)
                  </h5>
                  <p className="text-purple-900 dark:text-purple-300 leading-relaxed">
                    Na área de assinaturas do Redator (mesmo no Modo Simples), alterne para <b>"Dupla / Referendo"</b> e escolha a 2ª autoridade no combo. As assinaturas saem lado a lado na prévia, impressão timbrada, PDF, Word (<code>.doc</code>) e <code>.txt</code> — ativada automaticamente em Decretos, Projetos de Lei e Termos de Posse.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 space-y-2 text-xs">
                <h5 className="font-bold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Personalização Avançada do Timbrado, Endereço, Setor, Assinatura &amp; Salvamento Individual por Usuário
                </h5>
                <p className="text-emerald-900 dark:text-emerald-300 leading-relaxed">
                  Clique em <b>"Personalizar Timbrado &amp; Assinatura"</b> na barra de Modelo Visual para ajustar tudo com <b>prévia A4 ao vivo</b> (refletido na impressão, PDF, Word <code>.doc</code> e <code>.txt</code>):
                </p>
                <ul className="list-disc pl-5 space-y-1 text-emerald-900 dark:text-emerald-300">
                  <li><b>Posição do Setor no Cabeçalho:</b> exiba o Setor/Departamento <b>Abaixo da Secretaria</b>, <b>Acima da Secretaria</b> (em destaque) ou <b>Oculto</b>.</li>
                  <li><b>O que exibir no Cabeçalho e Destinatário:</b> ligue ou desligue <i>Brasão Oficial</i> (ideal para papel pré-timbrado da gráfica), <i>Estado do RJ</i>, <i>Prefeitura</i>, <i>Secretaria</i>, <i>Linha Divisória</i> e <i>"Prefeitura no Destinatário"</i> (útil em Ofícios para órgãos externos).</li>
                  <li><b>Endereço Próprio da Secretaria, CNPJ &amp; Contato:</b> escolha onde o endereço aparece (<b>Cabeçalho</b>, <b>Rodapé</b>, <b>Ambos</b> ou <b>Oculto</b>), marque <b>"Usar endereço próprio desta Secretaria / Setor"</b> para unidades fora da sede, ligue/desligue o CNPJ e adicione telefone/e-mail institucional.</li>
                  <li><b>Campos e Alinhamento da Assinatura:</b> alinhe a assinatura à <b>Esquerda</b>, <b>Centro</b> ou <b>Direita</b> e escolha livremente quais linhas mostrar (<i>Linha de Assinatura</i>, <i>Cargo/Função</i>, <i>Matrícula nº</i>, <i>Setor/Departamento</i>, <i>Secretaria/Órgão</i> e <i>Prefeitura Municipal</i>).</li>
                  <li><b>Modelos Individuais por Usuário (isolados por matrícula):</b> clique em <b>"Salvar Meu Padrão"</b> para que seu estilo carregue automaticamente sempre que você logar (sem interferir em colegas no mesmo computador), em <b>"Salvar Modelo Pessoal"</b> para criar múltiplos modelos próprios em <b>"★ Meus Modelos"</b>, ou em <b>"Padrão PMRC"</b> para restaurar.</li>
                </ul>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                <h5 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  3. Biblioteca Ampliada por Setor Municipal (Pronta para Uso)
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Gabinete do Prefeito (GP)</b>
                    <span className="text-slate-600 dark:text-slate-400">Decretos (Normativo, Ponto Facultativo, Crédito Suplementar, Nomeação/Exoneração), Projetos de Lei, Veto, Portarias, Ofício de Gabinete, Despacho Decisório e Termo de Posse.</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Procuradoria-Geral (PGM)</b>
                    <span className="text-slate-600 dark:text-slate-400">Parecer Jurídico, Nota Técnica/Cota, Petição Judicial (CPC/Fazenda Pública), Notificação Extrajudicial, Recomendação, Contrato/Aditivo, Decisão, CDA, Procuração e Checklist.</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Controladoria-Geral (CGM)</b>
                    <span className="text-slate-600 dark:text-slate-400">Relatório de Auditoria Interna, Recomendação de Controle Interno, Nota Técnica Preventiva e Diligência/Prestação de Contas.</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Fazenda e Finanças (SMF)</b>
                    <span className="text-slate-600 dark:text-slate-400">Declaração de Adequação Orçamentária (LRF arts. 16 e 17), Certidão de Disponibilidade (CDO), Parecer de Impacto e Notificação Fiscal.</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Licitações — Lei 14.133/21</b>
                    <span className="text-slate-600 dark:text-slate-400">DFD, Estudo Técnico Preliminar (ETP), Termo de Referência (TR), Justificativa de Dispensa/Inexigibilidade e Termo de Aditivo/Apostilamento.</span>
                  </div>
                  <div className="p-2.5 bg-white dark:bg-slate-900/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Secretarias Finalísticas</b>
                    <span className="text-slate-600 dark:text-slate-400">Saúde (SMS), Educação (SME), Obras/Medição (SMOSP), Assistência Social (SMAS), Posturas/Meio Ambiente e Previdência (IPRC).</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: IMPORTAR E CATALOGAR DOCUMENTOS & OCR */}
          {activeTab === 'importar' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-emerald-500" />
                  Importar, OCR Multi-Formato &amp; Proteção de Assinatura Digital
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Envie ofícios, memorandos, portarias, planilhas ou documentos digitalizados em diversos formatos para reconhecimento automático e catalogação segura.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Formatos Aceitos (Individual ou em Lote)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Clique em <b>"Importar / OCR"</b> no topo ou na barra inferior do celular e envie <b>1 ou vários arquivos</b>:
                      {' '}<code>.pdf</code> (pesquisável, escaneado ou apresentação) e fotos <code>.jpg / .png / .webp</code> até <b>10 MB</b>;
                      {' '}<code>.odt</code> (LibreOffice Writer), <code>.docx</code> e <code>.doc</code> (Word atual e legado 97–2003), <code>.rtf</code>, <code>.csv</code> (com detecção automática de <code>;</code> ou <code>,</code> e acentos do Excel Brasil), <code>.txt</code> e <code>.html</code> até <b>5 MB</b>.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Extração Híbrida + OCR em Imagens Embutidas</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Textos digitais são extraídos instantaneamente; já PDFs escaneados, fotos ou arquivos <code>.docx/.odt/.rtf</code> que contenham imagens coladas de documentos passam automaticamente por <b>OCR</b>. O sistema identifica <b>Tipo</b>, <b>Categoria</b>, <b>Título</b>, <b>Assunto</b>, <b>Destinatário</b>, <b>Secretaria</b>, <b>Número/Data</b>, <b>Base Legal</b> e <b>Palavras-Chave</b> sem gravar arquivos pesados no Drive.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Preservação de Documentos com Assinatura Digital (ICP-Brasil / Gov.br / XMLDSig)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Ao detectar assinatura criptográfica em <b>PDF (PAdES/ByteRange)</b>, <b>ODT (META-INF XMLDSig)</b>, <b>DOCX (_xmlsignatures)</b>, <b>DOC</b> ou carimbos <b>Gov.br / ICP-Brasil / SEI</b>, o sistema ativa o <b>Modo Preservação</b>: lê o arquivo apenas em modo leitura, calcula o <b>hash SHA-256 original</b>, protege o texto contra edição acidental e permite indexar o ato no Livro com o hash e o link do arquivo original intacto — evitando que a validade jurídica da assinatura seja perdida.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">4</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Escolha o Destino (Individual ou em Lote)</h5>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                        <b className="text-emerald-900 dark:text-emerald-200 block mb-0.5">Livro de Numeração</b>
                        <span className="text-emerald-800 dark:text-emerald-300">Cataloga no histórico mantendo o número original, registrando o hash SHA-256 e o link do arquivo assinado intacto.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60">
                        <b className="text-indigo-900 dark:text-indigo-200 block mb-0.5">Banco de Modelos</b>
                        <span className="text-indigo-800 dark:text-indigo-300">Deriva minutas parametrizadas com <code>[CAMPOS]</code> (sem dados pessoais ou assinaturas) para reutilização pela equipe.</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60">
                        <b className="text-sky-900 dark:text-sky-200 block mb-0.5">Redator Oficial</b>
                        <span className="text-sky-800 dark:text-sky-300">Abre o texto (ou uma cópia derivada editável, mantendo o original assinado à parte) no Timbrado A4 oficial.</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-violet-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">5</div>
                  <div>
                    <h5 className="font-semibold text-slate-800 dark:text-slate-200">Abastecimento Inteligente do Sistema via OCR (com Validação Humana)</h5>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      Ao importar Portarias de Nomeação/Exoneração, Designações de FG/CC, Ofícios ou Memorandos, o OCR também extrai <b>Servidores e Matrículas</b>, <b>Departamentos/Divisões</b>, <b>Cargos novos</b>, <b>Destinatários frequentes</b> e <b>Numeração mais recente (Marco Zero)</b>. Nada é alterado automaticamente: um painel dedicado exibe cada achado para o servidor ou <b>ADMIN</b> confirmar com 1 clique e abastecer os combos e cadastros oficiais com registro em auditoria.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-sky-50 dark:bg-sky-950/40 p-3 rounded-lg border border-sky-200 dark:border-sky-800/50 text-xs text-sky-900 dark:text-sky-300 flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <b>Atalho Rápido no Redator e em Novo Modelo:</b> Todos esses formatos (<code>.pdf</code>, <code>.odt</code>, <code>.docx</code>, <code>.doc</code>, <code>.rtf</code>, <code>.csv</code>, <code>.txt</code> e fotos) também podem ser enviados diretamente pelo botão de upload dentro do <b>Redator Oficial</b> (Modo Avançado) ou do formulário de <b>Novo Modelo</b>.
                </div>
              </div>
            </div>
          )}

          {/* TAB: PEGAR NÚMERO */}
          {activeTab === 'numero' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Hash className="w-5 h-5 text-sky-500" />
                  Como Funciona a Numeração Oficial Sequencial
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Garantia de unicidade e validade jurídica para os atos da Prefeitura de Rio Claro.
                </p>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                <p>
                  A numeração de documentos é <b>sequencial, anual e exclusiva por Secretaria Municipal</b>. Isso significa que o Memorando nº 001/2026 da Secretaria Municipal de Administração (SMA) não se confunde com o Memorando nº 001/2026 da Secretaria Municipal de Educação (SME).
                </p>

                <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <h5 className="font-bold text-slate-800 dark:text-slate-200">Regras de Ouro da Numeração:</h5>
                  <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-400">
                    <li><b>Gere o número somente quando o documento for definitivo:</b> Não gere números para simples testes ou rascunhos descartáveis.</li>
                    <li><b>Identificação permanente:</b> Cada número gerado armazena o nome e a matrícula do servidor emissor, a data, hora exata e o destinatário.</li>
                    <li><b>Numeração sem saltos:</b> O sistema calcula o próximo número consultando a base mestre no Google Apps Script / Nuvem, evitando duplicações mesmo com múltiplos servidores emitindo simultaneamente.</li>
                    <li><b>Sequência Global Municipal (Decretos e Portarias):</b> Atos normativos municipais (como <code>DECRETO</code> e <code>PORTARIA</code>) seguem uma sequência única para toda a Prefeitura, independentemente da secretaria emissora.</li>
                  </ul>
                </div>

                <div className="bg-indigo-50 dark:bg-indigo-950/40 p-3 rounded-lg border border-indigo-200 dark:border-indigo-800/50 text-indigo-900 dark:text-indigo-200">
                  <b>Marco Zero de Implantação:</b> Secretarias que passam a usar o sistema no meio do ano (com numeração já em andamento em livro físico ou planilha anterior) podem registrar o <b>Marco Zero</b> no Painel Administrativo (aba <i>Numeração &amp; Marco Zero</i>). A partir daí, o sistema continua automaticamente do número seguinte (ex: Marco Zero em <code>412/2026</code> → próximo gerado será <code>413/2026</code>).
                </div>

                <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300">
                  <b>Incluir Sigla da Secretaria:</b> Você pode marcar a caixa "Incluir Sigla" (ex: <i>Memo nº 042/2026 - SMA</i>) para facilitar a tramitação entre secretarias e identificação rápida nos gabinetes.
                </div>
              </div>
            </div>
          )}

          {/* TAB: CONSULTAR LIVRO */}
          {activeTab === 'livro' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-sky-500" />
                  Livro de Numeração & Consulta Rápida de Atos
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Acesse o histórico de expedição, filtre por pastas e responda documentos de forma cruzada.
                </p>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                <p>
                  O <b>Livro de Numeração</b> é o cartório eletrônico de todos os atos emitidos no município. Nele você pode:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-sky-500" />
                      Filtros Rápidos, Status de Chefia &amp; Ordenação
                    </h5>
                    <p className="text-slate-600 dark:text-slate-400">
                      Use os filtros de 1 clique (<b>Todos</b>, <b>Meus documentos</b>, <b>Hoje</b>, <b>Este mês</b>, <b>Ofícios</b>, <b>Memorandos</b> e filtros de <b>Pasta da Chefia / Assessoria</b>) com selos <code>AGUARDANDO CHEFIA</code>, <code>DEVOLVIDO</code>, <code>ASSESSORIA</code> e <code>APROVADO CHEFIA</code>, além da ordenação por Data/Hora.
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-1.5">
                      <FileCheck2 className="w-3.5 h-3.5 text-amber-600" />
                      Edição Auditada de Documentos Salvos
                    </h5>
                    <p className="text-slate-600 dark:text-slate-400">
                      O <b>criador/elaborador</b> do documento (ou a chefia signatária / Admin) pode clicar em <b>"Editar"</b> em um documento já salvo para corrigir o texto ou metadados <b>mantendo o mesmo número oficial</b>. Toda alteração exige motivo e fica gravada automaticamente nos <b>Logs de Auditoria</b>.
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-500" />
                      Reaproveitar ("Usar como base") &amp; Resposta Cruzada
                    </h5>
                    <p className="text-slate-600 dark:text-slate-400">
                      Clique em <b>"Usar como base"</b> para copiar tipo, destinatário e assunto para um novo número sequencial, ou clique em <b>"Responder"</b> (no Livro ou na barra <b>Atos Recentes</b>) para abrir o Redator já citando o expediente respondido.
                    </p>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-emerald-500" />
                      Cartões Mobile &amp; Privacidade por Escopo
                    </h5>
                    <p className="text-slate-600 dark:text-slate-400">
                      Alterne entre visualização em <b>Cartões</b> (ideal no celular) ou <b>Tabela</b>. A listagem respeita automaticamente o nível de acessibilidade configurado para sua matrícula (Secretaria, Departamento ou Próprios) e distingue Elaborador × Signatário.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: SENHA & ACESSO */}
          {activeTab === 'senha' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Key className="w-5 h-5 text-amber-500" />
                  Acesso, Verificação de Matrícula, Autoatendimento e Aprovação
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Fluxo simplificado na tela de login com 2 ações diretas, alteração do próprio nome/senha e controle administrativo.
                </p>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                {/* 1. Verificação Instantânea */}
                <div className="bg-emerald-50 dark:bg-emerald-950/40 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
                  <h5 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    1. Verificação Instantânea de Matrícula na Tela de Login
                  </h5>
                  <p className="text-emerald-800 dark:text-emerald-300">
                    Ao digitar sua matrícula funcional na tela inicial, o sistema informa o status na hora:
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-emerald-900 dark:text-emerald-300 pl-1">
                    <li><b>Cadastrado e ativo:</b> exibe o selo verde <code>✓ Cadastrado</code> com seu <b>Nome</b>, <b>Secretaria</b> e <b>Cargo</b>.</li>
                    <li><b>Aguardando autorização:</b> exibe aviso informando que seu cadastro já foi enviado e aguarda liberação do Administrador (<b>DRH/SMA • Ramal 407</b>).</li>
                    <li><b>Não cadastrado:</b> exibe o selo âmbar <code>Não cadastrado</code> e o botão imediato <b>"Cadastrar Agora"</b>.</li>
                  </ul>
                </div>

                {/* 2. Recuperação de Senha */}
                <div className="bg-sky-50 dark:bg-sky-950/40 p-3.5 rounded-xl border border-sky-200 dark:border-sky-800/60 space-y-1.5">
                  <h5 className="font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                    <Key className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    2. Primeiro Acesso ou Senha Esquecida
                  </h5>
                  <ol className="list-decimal list-inside space-y-1 text-sky-900 dark:text-sky-300 pl-1">
                    <li>Clique no botão <b>"Primeiro acesso / Esqueci minha senha"</b> logo abaixo de "Entrar no Sistema".</li>
                    <li>Se você já tem cadastro, informe seu ramal/WhatsApp e envie o pedido de redefinição ao Administrador.</li>
                    <li>O Administrador visualiza a solicitação na aba <b>"Autorizações & Senhas"</b> e libera com 1 clique.</li>
                  </ol>
                </div>

                {/* 3. Primeiro Acesso / Novo Cadastro */}
                <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/60 space-y-1.5">
                  <h5 className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    3. Cadastro de Novo Servidor (Sujeito à Autorização do Administrador)
                  </h5>
                  <ul className="list-disc list-inside space-y-1 text-amber-900 dark:text-amber-300 pl-1">
                    <li>Preencha seu <b>Nome Completo</b>, <b>Secretaria de Lotação</b>, <b>Cargo</b> e a senha desejada.</li>
                    <li>Ao clicar em <b>"Cadastrar Servidor e Solicitar Acesso"</b>, o pedido vai imediatamente para a fila <b>"Autorizações & Senhas"</b> do Administrador do sistema.</li>
                    <li>Por segurança, o acesso permanece <b>aguardando liberação</b> até que o Administrador autorize sua conta (urgência: <b>Ramal 407 • DRH/SMA</b>).</li>
                  </ul>
                </div>

                {/* 4. Autoatendimento: Alterar Nome e Senha Logado */}
                <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1">4. Como Alterar seu Nome ou Senha Estando Logado:</h5>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-400">
                    <li>No cabeçalho do sistema, clique no ícone da <b>Chave (🔑)</b> próximo ao seu perfil.</li>
                    <li>Você pode corrigir/atualizar seu <b>Nome Completo</b> (que passa a sair nas assinaturas e documentos) e/ou definir uma <b>Nova Senha</b> informando a senha atual.</li>
                    <li>Clique em <b>Salvar Alterações</b>. A atualização sincroniza instantaneamente com a planilha da Prefeitura.</li>
                  </ol>
                </div>

                <div className="bg-rose-50 dark:bg-rose-950/40 p-3 rounded-lg border border-rose-200 dark:border-rose-900/40 text-rose-800 dark:text-rose-300">
                  <b>Segurança Institucional:</b> Nunca compartilhe sua senha com terceiros. Todos os atos, despachos e documentos gerados no sistema ficam juridicamente vinculados à matrícula do titular da conta.
                </div>
              </div>
            </div>
          )}

          {/* TAB: COMISSÕES & PROCESSOS (PAD / CAC) */}
          {activeTab === 'comissoes' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Scale className="w-5 h-5 text-indigo-500" />
                    Processos &amp; Dossiês — Comissões, Sindicância, PAD, 4 Fases &amp; Termo de Remessa
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    22 modelos disciplinares oficiais (MOD-087 a MOD-108), Linha do Tempo visual das 4 Fases, Radar Proativo de Prazos e Termo de Remessa em 1 clique.
                  </p>
                </div>
                <span className="self-start sm:self-auto px-2 py-0.5 text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 rounded border border-indigo-200 dark:border-indigo-800">
                  22 Modelos • GAS v5.2
                </span>
              </div>

              {/* Fundamentação Legal e Garantias */}
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800/60 text-xs space-y-2">
                <h5 className="font-bold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Garantias Constitucionais, Linha do Tempo &amp; Termo de Remessa (v4.5)
                </h5>
                <p className="text-indigo-900 dark:text-indigo-300 leading-relaxed">
                  Todos os modelos seguem o <b>Devido Processo Legal</b>, <b>Contraditório e Ampla Defesa</b> (CF/88, art. 5º, LV), o <b>Estatuto dos Servidores de Rio Claro/RJ</b> e a <b>LINDB (arts. 20, 21 e 26)</b>. No módulo <b>Processos &amp; Dossiês</b>, acompanhe o avanço na <b>Linha do Tempo das 4 Fases</b>, suba PDFs na aba <b>Triagem de Autos (PDF/OCR)</b> e gere o <b>Despacho de Remessa &amp; Índice Cronológico</b> em 1 clique pelo botão <b>"Termo de Remessa"</b> (com opção de arquivamento no Google Drive).
                </p>
              </div>

              {/* Grid 2 Colunas: Atos da Comissão vs. Ajuste de Conduta */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                
                {/* Coluna 1: Atos em Espécie da Comissão */}
                <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <FileCheck2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <h5 className="font-bold text-slate-900 dark:text-slate-100">
                      1. Fluxo de Atos da Comissão (PAD / Sindicância)
                    </h5>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Acompanhe o rito sequencial obrigatório desde a denúncia inicial até o julgamento final pela autoridade:
                  </p>
                  
                  <ul className="space-y-1.5 text-slate-700 dark:text-slate-300">
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-087 & 088:</b> Registro de Ocorrência e Representação Funcional para formalizar a notitia criminis/disciplinar.
                    </li>
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-089 & 090:</b> Portaria de Instauração e Ata de Instalação dos trabalhos (abertura formal dos prazos).
                    </li>
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-091:</b> Mandado de Citação e Notificação Inicial com entrega de contrafé dos autos.
                    </li>
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-092 & 093:</b> Notificação de Testemunha e Termo de Depoimento e Inquirição com perguntas da defesa.
                    </li>
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-094:</b> Termo de Indiciação Formal (especificação das condutas e capitulação legal exata para a Defesa Prévia).
                    </li>
                    <li className="p-1.5 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b>MOD-095, 096 & 097:</b> Relatório Final Circunstanciado, Julgamento/Decisão da Autoridade e Termo de Juntada.
                    </li>
                  </ul>
                </div>

                {/* Coluna 2: Ajuste de Conduta (CAC / TAC) */}
                <div className="bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h5 className="font-bold text-slate-900 dark:text-slate-100">
                      2. Ajustamento de Conduta (CAC / TAC - MOD-098)
                    </h5>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    Instrumento consensual e pragmático de resolução de conflitos no serviço público (art. 26 da LINDB):
                  </p>

                  <div className="space-y-2 text-slate-700 dark:text-slate-300">
                    <div className="p-2 bg-emerald-50/70 dark:bg-emerald-950/30 rounded border border-emerald-200 dark:border-emerald-800/50">
                      <b className="text-emerald-900 dark:text-emerald-200 block mb-0.5">Quando é cabível:</b>
                      Faltas funcionais puníveis com advertência ou suspensão até 30 dias, ausência de má-fé dolosa, primariedade e inexistência de lesão irreversível aos cofres públicos.
                    </div>

                    <div className="p-2 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Efeitos do Acordo:</b>
                      O processo disciplinar fica suspenso durante o prazo de cumprimento das obrigações (6 a 24 meses). Cumpridas as metas, a punibilidade é declarada extinta sem registro desabonador na ficha funcional.
                    </div>

                    <div className="p-2 bg-slate-50 dark:bg-slate-800/40 rounded border border-slate-100 dark:border-slate-800">
                      <b className="text-slate-900 dark:text-slate-100 block mb-0.5">Ressarcimento e Compromissos:</b>
                      Inclui ressarcimento parcelado de eventual prejuízo, frequência em capacitação técnica e relatório bimestral de assiduidade.
                    </div>
                  </div>
                </div>
              </div>

              {/* Como Utilizar no Redator e Gestão de Comissões */}
              <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <h5 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sky-500" />
                  Como Configurar as Comissões de PAD e Sindicância no Redator
                </h5>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>No Redator Oficial, role até a seção de assinaturas e selecione o modo desejado: <b>[Comissão PAD / Sindicância (Trio)]</b>, <b>[Comissão + Notificado/Defensor]</b> ou <b>[TAC/CAC]</b>.</li>
                  <li>No menu de comissões, você pode escolher uma comissão institucional pré-cadastrada (ex: <i>Comissão Permanente de PAD - Portaria SMA 042/2026</i>) ou editar livremente os membros.</li>
                  <li>Para cada membro, selecione o servidor na base municipal ou informe <b>Função</b> (Presidente, Secretária, Vogal), <b>Nome</b>, <b>Matrícula</b> e <b>Cargo Efetivo</b>.</li>
                  <li>Clique em <b>"🔄 Sincronizar no Texto"</b>: o sistema substitui automaticamente todas as tags como <code>[PRESIDENTE]</code>, <code>[SECRETÁRIO]</code>, <code>[VOGAL]</code> e <code>[COMPROMISSADO]</code> no teor do documento com os nomes e matrículas cadastrados!</li>
                  <li>Clique em <b>"💾 Salvar Comissão"</b> para guardar o trio ou grupo com nome personalizado e reutilizar em futuras minutas sem redigitar nada.</li>
                  <li>Na visualização, no PDF e no Word (.doc), as assinaturas são organizadas em colunas perfeitamente alinhadas lado a lado com linhas de firma individuais e cargos.</li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB: INSTALAR APP (PWA) */}
          {activeTab === 'app' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Download className="w-5 h-5 text-sky-500" />
                  Instalar como Aplicativo Oficial (Desktop e Celular)
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tenha o Banco Mestre na Área de Trabalho com abertura instantânea e suporte offline.
                </p>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                <p>
                  O Banco Mestre é um <b>PWA (Progressive Web App)</b> de última geração. Ele pode ser instalado diretamente no seu computador (Windows, Linux, Mac) ou no celular institucional sem precisar passar pela loja de aplicativos.
                </p>

                <div className="flex items-center gap-3.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <img
                    src="/docs-pmrc-192.png"
                    alt="Ícone oficial Docs PMRC Rio Claro"
                    className="w-14 h-14 rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs shrink-0 object-cover"
                  />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      Ícone Oficial na Tela Inicial: Docs PMRC
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Ao instalar no computador (Windows, Mac, Linux) ou celular (Android e iPhone), este ícone oficial aparece diretamente na Área de Trabalho e na Tela de Início.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1">No Computador (Chrome / Edge):</h5>
                    <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-400">
                      <li>Clique no botão <b>"Instalar Aplicativo"</b> no topo ou lateral da tela.</li>
                      <li>Ou clique no ícone de monitor com setinha na barra de endereços do navegador.</li>
                      <li>Confirme em <b>"Instalar"</b>. Um atalho com o ícone oficial <b>Docs PMRC</b> será criado na sua Área de Trabalho.</li>
                    </ol>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200 mb-1">No Celular (Android / iOS):</h5>
                    <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-400">
                      <li>No Chrome (Android), toque nos 3 pontinhos ⋮ e escolha <b>"Instalar aplicativo"</b>.</li>
                      <li>No Safari (iPhone), toque no ícone de compartilhar e selecione <b>"Adicionar à Tela de Início"</b>.</li>
                    </ol>
                  </div>
                </div>

                {/* Personalização de Tema, Cores e Formulários para Celular */}
                <div className="bg-sky-50 dark:bg-sky-950/40 p-3.5 rounded-xl border border-sky-200 dark:border-sky-800/60 space-y-1.5">
                  <h5 className="font-bold text-sky-900 dark:text-sky-200">Tema, Paleta de Cores e Formulários para Celular</h5>
                  <p className="text-sky-800 dark:text-sky-300">
                    Clique no botão de <b>Tema e Cores</b> (ícone de Sol/Lua/Monitor no topo ou na tela de login) para personalizar sua experiência:
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-sky-900 dark:text-sky-300 pl-1">
                    <li><b>Aparência:</b> escolha entre <b>Claro</b>, <b>Escuro</b> ou <b>Automático</b> (acompanha o tema do seu celular ou Windows).</li>
                    <li><b>6 Paletas de Cores:</b> Azul Institucional, Esmeralda, Índigo, Grafite, Âmbar ou <b>Rosa Romântico</b> — preservando sempre o papel timbrado A4 em branco puro para impressão.</li>
                    <li><b>Estilo dos Formulários:</b> escolha <b>Padrão</b>, <b>Celular / Toque Ampliado</b> (botões e campos maiores com fonte 16px que evita zoom automático no celular) ou <b>Alto Contraste</b> (bordas reforçadas para leitura).</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB: ADMINISTRADORES */}
          {activeTab === 'admin' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Shield className="w-5 h-5 text-indigo-500" />
                    Painel de Gestão & Administração Municipal
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Instruções exclusivas para chefias de departamento e administradores credenciados.
                  </p>
                </div>

                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <h5 className="font-bold text-slate-800 dark:text-slate-200">Principais Rotinas Administrativas:</h5>
                    <ul className="space-y-2.5 text-slate-600 dark:text-slate-400">
                      <li>
                        <b>Autorizações de Novos Servidores & Pedidos de Senha:</b> Quando houver solicitações pendentes, um <b>indicador vermelho pulsante</b> aparece no botão <b>"Gestão"</b> do cabeçalho. Abra a aba <b>"Autorizações & Senhas"</b> para aprovar cadastros, redefinir senhas ou rejeitar solicitações.
                      </li>
                      <li>
                        <b>Cadastro Inteligente de Servidores (Combo de Departamentos + Anexos I e II):</b> O campo <b>Departamento / Divisão</b> oferece lista combo filtrada pelas secretarias marcadas (com opção <i>"Outro departamento"</i> para novos setores), além de seleção separada de <b>Cargo Efetivo</b> e <b>Cargo em Comissão / Função Gratificada</b>.
                      </li>
                      <li>
                        <b>Quadro Oficial de Cargos e Funções Editável (Aba "Quadro de Vagas"):</b> Acompanhe vagas previstas em Lei × ocupadas × disponíveis para <b>Anexo I (SS / CC-01..CC-08)</b>, <b>Anexo II (FG)</b> e <b>Quadro Efetivo (* Em Extinção / ** Extintos)</b>. Utilize o botão <b>"Editar"</b> em qualquer linha para corrigir grafia, simbologia, vagas ou situação legal, clique em <b>"+ Novo Cargo / FG"</b> para novas leis municipais ou <b>"Exportar CSV"</b> para relatórios do DRH.
                      </li>
                      <li>
                        <b>Higienização &amp; Anulação na Planilha <code>Numeração</code>:</b> Na aba <b>Numeração</b> da Planilha Google Sheets, administradores contam com seleção múltipla e botões dedicados para:
                        <div className="mt-1 pl-2 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                          <p>• <b>Excluir Definitivamente (Higienização):</b> remove linhas de teste ou duplicidades (individualmente ou em lote) na tela e no Google Sheets, registrando a justificativa nos Logs.</p>
                          <p>• <b>Anular / Cancelar Número (Protocolo):</b> preserva o número na sequência oficial e marca o assunto com <code>[ANULADO - motivo]</code>, mantendo plena rastreabilidade legal.</p>
                        </div>
                      </li>
                      <li>
                        <b>Numeração &amp; Marco Zero (Implantação em Novas Secretarias):</b> Configure o último número do livro físico/planilha anterior de cada pasta (ex: Gabinete do Prefeito, PGM, Finanças) e defina quais espécies seguem <b>Sequência Global Municipal</b> (ex: <code>DECRETO</code> e <code>PORTARIA</code>).
                      </li>
                      <li>
                        <b>Vínculo de Assessoria (Redigir em Nome de...):</b> No cadastro de cada servidor (secretárias, chefes de gabinete e assessores), marque quais autoridades ele está autorizado a assessorar (incluindo o <b>Prefeito Municipal</b> e titulares de secretarias), liberando a barra <b>"Elaborando para:"</b> no Redator e o fluxo de aprovação da <b>Pasta da Chefia</b>.
                      </li>
                      <li>
                        <b>Filtro de Acessibilidade Documental, Catalogação em Nuvem &amp; Remontagem 100% Fiel (GAS v4.6):</b> Defina por servidor o escopo de leitura no Livro (<i>Toda a Secretaria</i>, <i>Apenas o Departamento</i>, <i>Apenas Próprios</i>) e vínculos de assessoria (<code>DelegacoesAutoridades</code>). Na versão <b>GAS v4.6</b>, o sistema sincroniza em nuvem entre todos os dispositivos a <b>Pasta da Chefia</b> (<code>MinutasChefia</code>), o <b>Teor Integral + Retrato Visual/Assinaturas/Comissões</b> de cada documento (<code>Conteudo</code> + <code>MetadadosJSON</code>), <b>documentos importados/OCR mesmo mantendo o número original</b> (<code>CATALOGAR_DOCUMENTO</code> com hash SHA-256), os <b>Logs de Auditoria</b>, o <b>Quadro de Vagas / Comissões</b> (<code>ConfigSistema</code>) e as preferências <b>Meu Padrão</b> — bloqueando números locais sem confirmação da planilha.
                      </li>
                    </ul>
                  </div>
                </div>
            </div>
          )}

          {/* TAB: GLOSSÁRIO */}
          {activeTab === 'glossario' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-sky-500" />
                  Glossário de Termos Administrativos
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Definições das expressões e conceitos utilizados na rotina do sistema.
                </p>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Modelo Documental</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Minuta jurídica ou administrativa pré-estruturada para adaptação rápida, evitando a criação de textos do zero.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Secretaria / Pasta Ativa</dt>
                  <dd className="text-slate-600 dark:text-slate-400">A pasta municipal em nome da qual o servidor está operando no momento. Ela define o livro e o prefixo sequencial.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Marco Zero &amp; Sequência Global</dt>
                  <dd className="text-slate-600 dark:text-slate-400"><b>Marco Zero</b> registra o último número do livro anterior ao implantar uma secretaria. <b>Sequência Global</b> unifica a numeração de Decretos e Portarias em toda a Prefeitura.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Higienização vs. Anulação</dt>
                  <dd className="text-slate-600 dark:text-slate-400"><b>Higienização (Excluir)</b> limpa registros de teste ou duplicidades. <b>Anulação</b> mantém o número ocupado no protocolo com a justificativa <code>[ANULADO]</code>.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Anexo I (SS / CC) e Anexo II (FG)</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Cargos em <b>Subsídio (SS)</b>, <b>Comissão (CC-01 a CC-08)</b> e <b>Funções Gratificadas (FG)</b> previstos na estrutura legal de Rio Claro – RJ.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Cargos Efetivos: * e **</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Marcações legais do quadro permanente: <b>*</b> indica <b>Cargo em Extinção</b> (extinto na vacância) e <b>**</b> indica <b>Cargo Extinto</b>.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Memorando vs. Ofício</dt>
                  <dd className="text-slate-600 dark:text-slate-400"><b>Memorando</b> tramita internamente entre órgãos da própria Prefeitura. <b>Ofício</b> é destinado a órgãos externos, entidades ou cidadãos.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Folha Timbrada Oficial &amp; PII Masking</dt>
                  <dd className="text-slate-600 dark:text-slate-400"><b>Timbrado</b> traz o brasão oficial de Rio Claro em A4. <b>PII Masking</b> mascara CPFs e e-mails antes de consultar a IA (conformidade LGPD).</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">SEI-RJ (Modo SEI &amp; HTML Limpo)</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Modo do Redator que vincula processos <code>SEI-XXXXXX/XXXXXX/AAAA</code>, delega a numeração ao SEI-RJ e copia o texto limpo para o Editor Interno do SEI.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Busca Global Instantânea (Ctrl+K)</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Barra única no topo que pesquisa simultaneamente documentos do Livro (inclusive Nº SEI), modelos setoriais, servidores/matrículas e tópicos do Guia.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Escudo LGPD &amp; Modo 100% Local</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Camada de privacidade que mascara 11 categorias de dados pessoais localmente antes da IA e bloqueia envio à nuvem em casos de Segredo de Justiça, saúde, ECA ou PAD.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Ler &amp; Responder + Pop-up Ajuda IA Arrastável</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Triagem inteligente que lê expedientes recebidos e sugere respostas sob medida, somada ao chat flutuante arrastável com <b>Visão Contextual da Tela (Escudo LGPD)</b>.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Assessoria Documental &amp; Pasta da Chefia</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Fluxo em que secretárias/assessores redigem em nome de uma autoridade (Elaborador × Signatário) podendo emitir direto ou enviar para conferência <b>sem queimar número oficial</b>.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Edição Auditada Pós-Emissão</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Permite ao criador/elaborador (ou chefia/Admin) corrigir um documento já salvo mantendo o mesmo número oficial, com justificativa e resumo gravados nos Logs.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Caracteres Não Imprimíveis (<code>¶</code>) &amp; <code>Aa Itens</code></dt>
                  <dd className="text-slate-600 dark:text-slate-400">Recursos do Modo Avançado que revelam espaços/quebras durante a revisão (sem sair no PDF) e permitem escolher a fonte (Arial, Times ou Calibri) e o tamanho para cada item do documento ou para todos de uma vez.</dd>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
                  <dt className="font-bold text-slate-900 dark:text-slate-100 mb-1">Matrícula nº na Assinatura &amp; Vocativo Editável</dt>
                  <dd className="text-slate-600 dark:text-slate-400">Identificação funcional da matrícula impressa sob o cargo do signatário (Individual ou Dupla) e escolha/edição livre do chamamento inicial do documento.</dd>
                </div>
              </dl>
            </div>
          )}

          {/* TAB: ALGO DEU ERRADO (FAQ) */}
          {activeTab === 'faq' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-base font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                    <HelpCircle className="w-5 h-5 text-amber-500" />
                    Perguntas Frequentes & Resolução de Problemas
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Soluções diretas para as situações mais comuns no uso diário.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {faqsFiltradas.length === 0 ? (
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center space-y-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Nenhuma pergunta fixa encontrada para <b>"{buscaGuia}"</b>.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIaQuestionSeed(buscaGuia.trim());
                        setActiveTab('ia');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Perguntar isso à IA agora</span>
                    </button>
                  </div>
                ) : (
                  faqsFiltradas.map((faq, idx) => (
                    <div 
                      key={idx}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-800/40"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIndex(openFaqIndex === idx ? null : idx)}
                        className="w-full text-left p-3.5 flex items-center justify-between font-semibold text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                      >
                        <span>{faq.q}</span>
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${openFaqIndex === idx ? 'rotate-180 text-sky-500' : ''}`} />
                      </button>
                      {openFaqIndex === idx && (
                        <div className="p-3.5 pt-0 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/30 leading-relaxed">
                          {faq.a}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Botão de Restaurar Dicas Flutuantes */}
              <div className="p-4 bg-sky-50 dark:bg-sky-950/40 rounded-xl border border-sky-200 dark:border-sky-800/60 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div>
                  <h5 className="font-bold text-xs text-sky-900 dark:text-sky-300">
                    Deseja rever os balões de dicas flutuantes na tela?
                  </h5>
                  <p className="text-[11px] text-sky-700 dark:text-sky-400">
                    Se você clicou em "Parar dicas" ou já as visualizou, pode reativá-las para que acompanhem sua navegação novamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleReverDicas}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dicasReiniciadas ? 'animate-spin' : ''}`} />
                  <span>{dicasReiniciadas ? 'Dicas Reativadas!' : 'Mostrar as dicas de novo'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Seção Fixa: Combinados que ajudam todo mundo */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h5 className="font-bold text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Combinados que Ajudam Todo Mundo
            </h5>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">Senha é pessoal</span>
                Tudo o que é emitido fica registrado no seu nome e matrícula.
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">Confira a pasta</span>
                Secretaria e destinatário certos evitam retificação no Livro.
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">Revise a IA</span>
                O assistente gera minutas úteis, mas a responsabilidade técnica é sua.
              </div>
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">Saia ao terminar</span>
                Sempre encerre a sessão caso utilize computadores compartilhados.
              </div>
            </div>
          </div>

          {/* Rodapé Institucional com Contato de Suporte */}
          <div className="p-3 bg-slate-100 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-600 dark:text-slate-400 gap-2">
            <div>
              <span className="font-bold text-slate-800 dark:text-slate-200">Suporte Técnico & Gestão do Sistema:</span>
              <span className="ml-1">Secretaria Municipal de Administração (SMA) • DRH</span>
            </div>
            <div className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
              Ramal 407 • DRH/SMA • rh@rioclaro.rj.gov.br
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="p-3.5 sm:p-4 pb-safe border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Banco Mestre de Atos & Documentos • Prefeitura de Rio Claro – RJ</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-xs"
          >
            Fechar Guia
          </button>
        </div>
      </div>
    </div>
  );
};
