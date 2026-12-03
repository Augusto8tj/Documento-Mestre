# Changelog — Docs PMRC (Gerador de Documentos)

**Prefeitura Municipal de Rio Claro – RJ**  
Secretaria Municipal de Administração (SMA) • Departamento de Recursos Humanos (DRH)

Todas as evoluções relevantes do **Docs PMRC — Gerador de Documentos** estão registradas cronologicamente neste documento, desde a primeira versão institucional até a **v3.5 Oficial**.

---

## [3.5.0] — v3.5 Oficial (Atual)

### Reestruturação Temática do Redator Oficial & Produtividade Editorial
- **Workspace em 4 Blocos Temáticos Recolhíveis + Barra de Navegação Rápida:**
  - Reorganização completa da tela do Redator Oficial em 4 blocos numerados com resumo ao vivo no cabeçalho de cada seção: **01. Identificação, Destino e Numeração**, **02. Redação Oficial**, **03. Assinatura e Fecho** e **04. Timbrado, Aparência e SEI-RJ** (recolhido por padrão para manter a tela limpa e focada).
  - **Modos "Ver Tudo" vs. "Por Etapa" (Foco):** alternância no topo do Redator entre visualizar todos os blocos empilhados ou trabalhar em um bloco temático por vez com botões *Anterior / Próximo*, sem perder o cursor nem o histórico de edição.
  - **Cláusulas e Frases Oficiais (Inserção em 1 Clique):** gaveta categorizada dentro do bloco de redação (*Abertura*, *Instrução e Prazo*, *Fundamentação Legal* — Lei 14.133/2021, LGPD, Estatuto — e *Encerramento*) para inserir redação administrativa padronizada instantaneamente.
  - **Histórico de Versões da Sessão (`Versões`) & Botão `Novo` Seguro:** salvamento de pontos de restauração nomeados durante a edição com restauração em 1 clique e backup automático antes de limpar os campos ao iniciar um novo documento.
  - **Conferência Pré-Emissão (Checklist ao Vivo) & Zoom da Prévia A4 (`85%` | `100%` | `115%`):** faixa de validação em tempo real acima da folha A4 (Destinatário, Assunto, Texto, marcadores `[CAMPOS]` pendentes e Signatário) com salto direto ao bloco correspondente ao clicar em qualquer pendência.
  - **Visualização Flutuante em Modo Folha Real (`Folha A4` / `Ofício` / `Carta` / `A5`):** botão no cabeçalho da janela flutuante que alterna instantaneamente para simulação fiel de impressão na proporção exata do papel escolhido (**A4 210×297 mm**, **Ofício 216×330 mm**, **Carta 216×279 mm** e **A5 148×210 mm**), com alternância **Retrato / Paisagem**, escala proporcional (**Ajustar**, **50%**, **75%** e **100%** real), tipografia e margens em centímetros idênticas à impressão/PDF, linhas tracejadas de **quebra de página** em tempo real e atalho direto **Imprimir**.
  - **Rodapé de Ações Reorganizado:** mantém os botões essenciais em 1 clique (*Word `.doc`*, *PDF*, *Imprimir*, *Copiar p/ SEI* e ação principal *Emitir e Registrar / Enviar p/ Chefia*), agrupando ações secundárias (*Copiar Texto*, *`.txt`*, *Abrir E-mail* e *API SEI-RJ*) no menu **Mais**.

### Tabelas Oficiais Interativas & Suíte Editorial Avançada
- **Edição Estrutural de Tabelas (Incluir e Excluir Linhas/Colunas):**
  - Barra contextual automática exibida ao clicar em qualquer célula no Modo Visual (e espelhada no painel *Inserir Tabela Oficial*) permitindo **+ Linha**, **− Excluir Linha**, **+ Coluna** (até 8 colunas), **− Excluir Coluna** e **Excluir Tabela**, preservando o cabeçalho e sincronizando em tempo real com Prévia A4, PDF, Word (`.doc`) e SEI-RJ.
- **Suíte Editorial Completa (Modo Avançado):**
  - Personalização individual de recuos e tabulações por parágrafo (`Tab` / `Shift+Tab`), controle de **Espaçamento entre Linhas** (`1,0` / `1,15` / `1,5` / `2,0`), visualizador de **Caracteres Não Imprimíveis (`¶`)** com alerta e limpeza de espaços duplos, **Localizar e Substituir (`Ctrl+H`)**, **Conversor de Caixa (`Aa▾`)**, **Símbolos Jurídicos (`§`) + Data por Extenso**, **Pincel de Formatação**, sobrescrito/subscrito (`x²` / `x₂`), métricas A4 em tempo real e salto rápido entre `[CAMPOS]`.
  - **Chamamento Inicial (Vocativo) Editável** e campo editável **Matrícula nº** nas assinaturas (Individual e Dupla/Referendo), com priorização automática de Cargo em Comissão (Anexo I) ou Função Gratificada (Anexo II).

### Personalização Granular por Usuário, Fontes por Item (`Aa Itens`) & Múltiplos Destinatários
- **Fontes e Tamanhos por Item do Documento (`Aa Itens`):**
  - Escolha independente da **fonte** (*Arial*, *Times New Roman* ou *Calibri*) e do **tamanho (pt)** para cada um dos 6 itens do documento (*Cabeçalho/Timbre*, *Dados/Assunto*, *Vocativo*, *Corpo do Texto*, *Fecho Oficial* e *Assinatura*), além de seletores rápidos **"Fonte p/ Todos"** e **"Tam. Todos"** para padronizar o documento inteiro em 1 clique.
- **Personalização Completa do Timbrado, Endereço, Setor e Assinatura:**
  - Posicionamento configurável do **Setor no Cabeçalho** (*Abaixo da Secretaria*, *Acima da Secretaria* ou *Oculto*).
  - **Endereço Próprio da Secretaria / Setor** com controle de exibição (*Cabeçalho*, *Rodapé*, *Ambos* ou *Oculto*), controle de **CNPJ** e **Contato Institucional**, além de liga/desliga individual de elementos do cabeçalho (inclusive ocultar Brasão para impressão em papel pré-timbrado).
  - Seleção individual dos **campos exibidos na Assinatura** (*Linha*, *Cargo/Função*, *Matrícula nº*, *Setor*, *Secretaria/Órgão* e *Prefeitura Municipal*) e alinhamento (*Esquerda*, *Centro* ou *Direita*).
  - **Salvamento Individual por Usuário (isolado por matrícula):** *"Salvar Meu Padrão"* e biblioteca pessoal *"★ Meus Modelos"* preservando todas as preferências visuais e tipográficas de cada servidor.
- **Múltiplos Destinatários (Documento de Mesmo Teor para 2+ Secretarias):**
  - Inclusão de múltiplos destinatários (com atalho *"+ Todas as Secretarias"*) e escolha entre **Mesmo Nº (Conjunto / Circular)** (1 número único listando todos os destinatários e atalhos para Circular/vocativo plural) ou **1 Nº por Destinatário (Lote Individual)** com vias sequenciais independentes, **Impressão / PDF do Lote** (1 via por página A4) e integração com a **Pasta da Chefia**.

### Assessoria Documental, Compatibilidade Legada & Documentação Integral
- **Vínculo de Assessoria & Pasta da Chefia:**
  - Delegação de redação (*"Elaborando para..."*) configurada pelo ADMIN por servidor, separação auditável **Elaborador × Signatário** com rodapé discreto opcional de gabinete, envio de minutas **sem consumir numeração oficial** (`AGUARDANDO CHEFIA`), conferência pela chefia com aprovação e numeração definitiva (`APROVADO CHEFIA`) ou devolução com observação (`DEVOLVIDO`).
- **Botão Flutuante "Ajuda IA" Livremente Arrastável & Compatibilidade Legada:**
  - O próprio botão flutuante **Ajuda IA** (assim como a janela do chat) agora pode ser **arrastado livremente** para qualquer ponto da tela pelo mouse ou toque, com memorização automática da posição (`localStorage`), proteção contra corte fora da tela ao redimensionar, ancoragem inteligente do chat e restauração em 1 clique para o canto padrão.
  - Reforço de contraste e fundos sólidos com *fallback* de cor explícita em botões críticos (incluindo o botão flutuante de Ajuda IA), eliminando transparência indevida em computadores legados.
- **Gestão Admin Responsiva para Celulares e Telas Pequenas:**
  - Reestruturação completa do **Painel de Administração Municipal** (*Gestão Admin*) para smartphones e telas estreitas: tela cheia em celulares com cabeçalho compacto, abas roláveis confortáveis ao toque (`44px`), métricas rápidas integradas ao fluxo de rolagem, **visualização em cards otimizados para celular** em todas as tabelas densas (*Servidores & Senhas*, *Mapa de Numeração / Marco Zero* e *Quadro de Vagas Anexos I, II e Efetivos*) e modais secundários adaptados em formato folha inferior (*bottom sheet*) sem cortes horizontais.
- **Ajuda, Manual A4 PDF, Busca Global e IA 100% Sincronizados:**
  - Atualização integral da **Central de Ajuda**, do **Manual do Servidor em PDF**, da **Busca Global (`Ctrl+K`)** e da base de conhecimento do **Assistente IA** com todo o conjunto de recursos da v3.5.

---

## [3.0.0] — v3.0 Oficial

### Inteligência Artificial Aplicada, Privacidade LGPD & Copiloto em Tempo Real
- **Módulo "Ler, Entender & Responder com IA" (Escudo LGPD Interativo):**
  - Fluxo inteligente para todos os órgãos municipais (**PGM, Gabinete do Executivo, SMA/DRH, SMF/Fazenda, CGM/Controladoria, Licitações e Secretarias Finalísticas**).
  - Leitura **100% local** de textos colados e arquivos digitais (`.pdf` digital via motor local `unpdf`, `.docx`, `.odt`, `.doc`, `.rtf`, `.txt`, `.html`, `.csv`), sem envio de arquivos brutos ou sigilosos para OCR em nuvem.
  - **Escudo LGPD Interativo (Anonimização Reversível em 11 categorias):** mascara localmente CPF, CNPJ, RG, Cartão SUS (CNS), PIS/NIS, telefones, e-mails, dados bancários/PIX, endereços, CEP e **termos sigilosos inseridos manualmente** pelo servidor, com prévia obrigatória do texto anonimizado antes do envio e restauração opcional apenas no navegador.
  - **Detector de Alto Sigilo & Modo 100% Local (Sem Nuvem):** identifica gatilhos de **Segredo de Justiça (CPC art. 189)**, **Saúde/CID (LGPD art. 5º, II)**, **Criança e Adolescente (ECA / LGPD art. 14)**, **PAD/Sindicância** e **Sigilo Fiscal/Bancário**, oferecendo processamento integralmente local com zero saída externa.
  - **Antecipação de Providências por Órgão:** identifica prazos, urgência, números CNJ e SEI-RJ e propõe de 2 a 4 respostas sob medida para a pasta ativa (incluindo desdobramento de decisões judiciais na PGM em *Memorando de Cumprimento* + *Petição/Ofício ao Juízo*), abrindo a minuta revisável direto no **Redator Oficial** com painel de checklist de revisão humana para campos `[COMPLETAR: ...]`.
- **Pop-up Flutuante "Ajuda IA" com Visão Contextual da Tela (Tempo Real):**
  - Assistente flutuante fixo no canto inferior direito disponível em todas as telas (oculto na impressão), mantendo histórico de conversa, cópia rápida e identificação transparente do motor de IA ativo.
  - **Visão Contextual da Tela (LGPD em 2 Camadas):** acompanha em tempo real o estado estrutural da tela ativa (espécie no Redator, Modo Simples/Avançado, Modo SEI-RJ, validade do Nº Processo SEI, campos vazios, contagem e lista de `[...]` pendentes, filtros do Livro, modelos e pendências administrativas).
  - **Botão `Diagnosticar` em 1 clique:** analisa o que está aberto na tela e aponta pendências exatas e o próximo passo recomendado.
  - **Leitura opcional do rascunho no Redator (opt-in):** anonimiza dados pessoais localmente (com dupla verificação no servidor) e bloqueia automaticamente o envio caso detecte alto sigilo LGPD.
  - **Ações diretas executáveis no pop-up:** botões contextuais para *Ativar Modo SEI-RJ*, *Copiar p/ SEI-RJ*, *Ler & Responder*, *Busca Ctrl+K* e *Guia A4*.
- **Guia de Orientações, IA Assistente e Manual A4 Timbrado (12 Seções):**
  - Nova aba dedicada **Ler & Responder + LGPD**, novas perguntas no FAQ, novos verbetes no Glossário e atualização completa da base de conhecimento da IA e da Busca Global (`Ctrl+K`).
  - Manual oficial impresso A4 atualizado para **12 seções** com capa/cabeçalho timbrado institucional.
- **Nova Paleta Visual "Rosa Romântico":**
  - Adicionada à lista de **Tema, Cores e Formulários** (totalizando 6 paletas), com tons rosados suaves e elegantes nos modos **Claro** e **Escuro**, mantendo a folha oficial A4 sempre branca para impressão.

---

## [2.2.0] — v2.2 (Integração SEI-RJ & Auditoria Técnica)

### Integração SEI-RJ (Estado do Rio de Janeiro)
- **Fase 1 Ativa (Redação Inteligente Pré-SEI):**
  - Seletor **Modo SEI-RJ (Minuta p/ SEI)** no Redator Oficial, delegando a numeração ao SEI-RJ para evitar duplicidade de números.
  - Campo **Nº Processo SEI-RJ** com máscara e validação automática no padrão fluminense (`SEI-XXXXXX/XXXXXX/AAAA`), salvo em rascunho, exibido em selo clicável no Livro de Numeração e pesquisável via `Ctrl+K`.
  - Botão **Copiar p/ SEI-RJ (HTML Limpo):** gera HTML higienizado compatível com o Editor Interno (CKEditor) do SEI-RJ, preservando parágrafos, negritos, listas e citações sem duplicar brasão nem bloco de assinatura.
  - Mapeamento automático de espécies do Docs PMRC para Séries SEI-RJ (Documento Interno vs. Documento Externo em PDF).
- **Fase 2 Preparada (API WebServices PRODERJ):**
  - Rotas de servidor preparadas (`/api/sei/status` e `/api/sei/enviar-minuta`) com validação de protocolo e codificação UTF-8 em Base64 prontas para ativação das credenciais institucionais.

### Busca Global & Pacote de Auditoria Técnica
- **Busca Global Instantânea (`Ctrl+K`):** barra única no cabeçalho para pesquisar simultaneamente documentos do Livro (inclusive Nº Processo SEI-RJ), modelos setoriais, servidores/matrículas e tópicos do Guia, com navegação por teclado e escalada direta à IA.
- **Pacote de Correções de Segurança, Performance e Padronização:**
  - Remoção de dados sensíveis (`senha`) ao persistir sessão no navegador e revisão de controles de escopo.
  - Otimização de carregamento com *code-splitting* (`React.lazy`) para modais pesados.
  - Padronização editorial completa do **Manual Impresso A4** (`Guia de Orientações & Ajuda ao Servidor`) via iframe isolado compatível com desktop, mobile e "Salvar como PDF".
  - Identidade visual e nomeação consolidadas como **Docs PMRC — Gerador de Documentos**, com atualização dos ícones PWA/favicon com *cache-busting*.

---

## [2.1.0] — v2.1 (Perfis Visuais por Setor, Clonador de PDF & Expansão Setorial)

### Padronização Visual Multi-Órgãos
- **6 Perfis Visuais Oficiais Nativos:** Padrão Prefeitura/SMA, Gabinete do Prefeito Solene (brasão centralizado, borda dupla, Times 12pt), Procuradoria-Geral (PGM), Controladoria-Geral (CGM), Fazenda e Finanças (SMF) e Secretarias Finalísticas.
- **Clonador de Estilo Visual (PDF / DOCX / ODT):** detecção automática de fonte, tamanho, margens, cabeçalho, cor institucional, ementa, rodapé e assinatura a partir de documentos reais do setor, com salvamento em 1 clique.
- **Editor de Personalização de Timbrado:** ajuste de layout (Lateral, Centralizado, Solene Borda Dupla), subtítulo, cor, ementa e rodapé.
- **Assinatura Dupla / Referendo (Prefeito + Secretário / Procurador-Geral):** alinhamento lado a lado na prévia, PDF, impressão, Word (`.doc`) e `.txt`, ativado automaticamente em Decretos, Projetos de Lei e Termos de Posse.
- **Biblioteca Ampliada de Modelos Setoriais (+29 minutas):** Gabinete do Prefeito (`GP-001` a `GP-010`), Procuradoria-Geral (peças judiciais, pareceres, contratos, CDA), Controladoria-Geral (`CGM-001` a `CGM-004`), Fazenda/LRF (`SMF-001` a `SMF-004`), Licitações Lei 14.133/2021 (`LIC-001` a `LIC-005`: DFD, ETP, TR, Dispensa/Inexigibilidade, Aditivo) e Secretarias Finalísticas (`SET-001` a `SET-006`).

---

## [2.0.0] — v2.0 (Central de Início, IA Híbrida & Importação OCR com Preservação Digital)

### Nova Experiência do Servidor & IA Institucional
- **Central de Início:** hub principal orientado a tarefas com confirmação da Secretaria Ativa, resumo em tempo real do Livro, rascunhos pendentes, fila de pendências administrativas, acesso direto aos 6 módulos e atos recentes (*Responder* / *Usar como base*).
- **Assistente IA Híbrido (100% Gratuito para Servidores):**
  - Motor primário **NVIDIA NIM (Nemotron 3.5 Bolt)** com contingência automática para **Gemini** e motor local, atendendo tanto o Redator Oficial (redigir, formalizar, revisar, resumir) quanto o tira-dúvidas do sistema.
  - Camada inicial de conformidade **LGPD (PII Masking)** protegendo CPFs e e-mails antes de chamadas externas.
- **Central de Importação Multi-Formato, OCR & Assinatura Digital:**
  - Suporte individual e em lote a `.pdf` (digital e escaneado), fotos (`.jpg`, `.png`, `.webp`), `.odt` (LibreOffice), `.docx`, `.doc` binário, `.rtf`, `.csv`, `.txt` e `.html`.
  - **Preservação de Assinatura Digital (ICP-Brasil / Gov.br / PAdES / XMLDSig):** leitura somente-leitura com cálculo de hash **SHA-256** preservando a integridade jurídica do arquivo original.
  - **Abastecimento Inteligente via OCR com Validação Humana:** extração assistida de servidores, matrículas, cargos, departamentos, destinatários e Marco Zero.

---

## [1.8.0] — v1.8 (Comissões PAD/TAC, Gestão Municipal & Quadro Legal de Cargos)

### Disciplinar, Controle Administrativo & PWA
- **Categoria 8 — Comissões de PAD, Sindicância e CAC/TAC (`MOD-087` a `MOD-098`):**
  - Fluxo completo de 12 modelos fundamentados na CF/88 (art. 5º, LV), Estatuto dos Servidores de Rio Claro – RJ e LINDB.
  - Assinaturas em trio (*Presidente, Secretário e Vogal*) com sincronização automática de tags `[PRESIDENTE]`, `[SECRETÁRIO]` e `[VOGAL]` e salvamento de comissões para reuso.
- **Painel de Gestão Administrativa (Perfil ADMIN):**
  - Fila de **Autorizações & Senhas** com aprovação, redefinição e botão **Recusar** para cadastros indevidos/inativos, com auditoria em Logs.
  - **Quadro Oficial de Cargos e Funções Editável:** gestão de vagas legais × ocupadas para **Anexo I (SS / CC-01 a CC-08)**, **Anexo II (FG)** e **Cargos Efetivos** (com sinalização legal `*` Em Extinção e `**` Extintos) e exportação CSV.
  - **Higienização vs. Anulação no Livro:** exclusão auditada (individual/lote) para testes/duplicidades e anulação preservando o protocolo `[ANULADO - motivo]`.
  - **Marco Zero & Sequência Global Municipal:** continuidade de numeração de livros físicos anteriores e sequência unificada para Decretos e Portarias.
- **PWA, Temas & Acessibilidade Mobile:**
  - Instalação como aplicativo nativo (PC, Android e iPhone) com suporte offline.
  - 5 paletas de cores, Modo Claro/Escuro/Automático (mantendo a folha A4 sempre branca para impressão) e modo **Celular / Toque Ampliado** e **Alto Contraste**.

---

## [1.4.0] — v1.4 (Redator Visual WYSIWYG, Prévia Flutuante & Auto-Save)

### Evolução do Redator Oficial
- **Modo Simples vs. Modo Avançado:** interface limpa para o uso diário, liberando controles avançados sob demanda (margens A4 padrão PMRC, régua de 1ª e 2ª linha, fontes, referência e comissões).
- **Editor Visual WYSIWYG em Tempo Real:** formatação direta (negrito, itálico, sublinhado, listas, recuos `Tab`/`Shift+Tab`) com limpeza automática de colagem.
- **Prévia Flutuante, Janela Redimensionável e Tela Toda:** acompanhamento ao vivo da folha A4 timbrada enquanto o servidor digita.
- **Rascunho Automático (Auto-Save):** proteção contínua no navegador contra perda de texto por queda de energia ou fechamento acidental.
- **Exportação Completa:** PDF A4 Timbrado, Word (`.doc`) com brasão embutido, Texto (`.txt`) e cópia rápida.

---

## [1.0.0] — v1.0 (Versão Inaugural — Banco Mestre de Atos & Documentos PMRC)

### Fundação Institucional
- **Autenticação por Matrícula Funcional & Controle de Perfis:** perfis `ADMIN`, `EDITOR` e `LEITOR`, bloqueio preventivo após 5 tentativas incorretas, expiração de sessão e fluxo de primeiro acesso/recuperação de senha.
- **Integração Google Sheets + Google Apps Script (Backend GAS):**
  - Estrutura canônica de 8 colunas na aba `Numeração` (*DataHora, TipoDocumento, Numero, Assunto, Servidor, Destinatario, Secretaria, Departamento*) com `LockService` para prevenção de duplicidade simultânea.
  - Isolamento e confidencialidade por Secretaria e Departamento, com registro de trilha de auditoria na aba `Logs`.
- **Banco Inicial de Modelos & Redator Timbrado A4:**
  - Modelos oficiais de Memorandos, Ofícios, Despachos, Portarias, Circulares e E-mails com brasão oficial da Prefeitura Municipal de Rio Claro – RJ.
  - Livro Eletrônico de Numeração com filtros rápidos, pesquisa, reutilização (*Usar como base*) e resposta oficial cruzada (*Responder*).
