# Validação da implementação

## Atualização de 26/12/2026

- `npm test`: 161 testes aprovados; `npm run typecheck`: sem erros.
- `npm run build`: compilação de produção aprovada em diretório isolado, sem interromper a versão local.
- `npm run test:integration`: 309 verificações aprovadas em PostgreSQL isolado, resultado `INTEGRATION_OK`. Inclui rotas, autenticação, carteira, localidades, conexões, agentes, permissões, relatórios e restauração.
- Imagens e áudios recebidos não transferem o atendimento automaticamente para humanos. A interpretação é incorporada ao contexto antes de consultar região, litragem e preços. Em atendimento humano, não é criada tarefa de interpretação por IA.
- Validados leitura real de imagem e áudio com a API configurada, reutilização de transcrições, retomada explícita da IA e respostas aceitas pela Evolution na conversa de validação. Aceite pela API não equivale a confirmação de leitura pelo destinatário.
- Configurações → Mídia e transcrição permite escolher API e modelo por modalidade. Vídeo depende de API Gemini cadastrada e de modelo compatível; não foi validado com vídeo real sem essa credencial.
- As chaves permanecem criptografadas no servidor e não são retornadas ao navegador. A permissão de mídia é independente, reservada por padrão ao administrador, e acompanha o backup protegido.
- O Git contém o código e as migrações. Cadastros de localidades e representantes, vínculos de canais, conversas e credenciais de operação permanecem no banco e no backup criptografado; publicar o Git não migra esses dados para outro servidor.

As verificações históricas abaixo descrevem a validação inicial e não substituem os resultados desta atualização.

Verificações executadas em 03/12/2026.

## Build e testes

- `npm test`: 11 testes aprovados. Domínio, carteira, constraints SQL, normalização Evolution, agregações e integridade criptográfica das cópias.
- `npm run typecheck`: checagem TypeScript do monorepositório.
- `npm run build`: compilação de produção Next.js.
- `npm run test:integration`: fluxo completo com PostgreSQL 17.7 isolado, incluindo autenticação, concorrência, CRM, ciclos, carteira, gráficos, usuários, conexões, backup e restauração.

## Conexões

- Testados com conector simulado: listagem sem exposição de chaves, criação sem apagar conexão anterior, seleção persistida, consulta de estado, bloqueio por perfil e bloqueio de troca durante conversa aberta.
- No servidor Evolution fornecido pelo usuário: listagem real e filtro de conexões ativas conferidos no navegador. A instância selecionada foi preservada. Não foi criada outra instância nem alterado o canal para testar a nova interface.
- A criação da instância inicial e o retorno real do QR já haviam sido verificados. Nenhuma mensagem real foi enviada.

## Usuários

- Criação, edição de nome/e-mail/perfil/regiões e exclusão testadas pela API.
- Verificadas a remoção da lista, a revogação de sessões, a preservação do registro histórico e as restrições contra exclusão da própria conta e por atendentes.
- Formulário de edição conferido no navegador. Não foram criados usuários fictícios na operação real.

## Backup e recuperação

- Backup criptografado criado e verificado; listagem e download autenticado testados.
- Chave baixada separadamente; arquivo não contém conteúdo em texto puro.
- Testes unitários rejeitam chave errada, adulteração e arquivo truncado.
- Recuperação executada em um PostgreSQL novo com dados fictícios. Conferidos contatos, sessões revogadas e modo humano pendente preservado. Segunda tentativa no mesmo banco recusada para evitar sobrescrita.
- Na operação local, a primeira cópia foi gerada pelo painel e seu download pelo navegador foi confirmado.
- Escopo da cópia: banco da aplicação. Não comprova recuperação de Drive, arquivos externos, sessão/database Evolution nem perda total da VPS.

## Interface e operação

- Design system aplicado; títulos superiores removidos; Dashboard, CRM, Contatos, Chat, Conexões e Usuários separados.
- Dashboard conferido com filtro de período e gráficos, sem overflow horizontal no celular. Agregações testadas com mais de 200 oportunidades e isolamento regional.
- Alternância Kanban/Linhas conferida. Persistência e conflito da mudança de etapa testados na API; carteira local vazia não recebeu dados fictícios para simular o arraste visual.
- Chat ocupa toda a área ao lado do menu: em viewport 1834 × 893, começa em y=0 e mede 1610 × 893. No celular, 390 × 772 úteis em viewport 390 × 844, reservando 72 px para navegação.
- Filtros Caixa de entrada, Pendente e Arquivado conferidos. Finalizados ficam somente no arquivo; pedido humano e manutenção de posse verificados no fluxo integrado.

As pendências de publicação HTTPS, integrações externas, carga e segurança integral estão descritas no README.

## Configurações e identidade visual
Grade comercial editável por linha: barril/produto, valor, região, consultor e telefone. PostgreSQL com migrations 005 e 006; referências usam o catálogo de preços das vendas. Testes de integração validaram criação, edição, telefone inválido, permissões e restauração. IA movida para Configurações com habilitação e saudação persistidas. Barra compacta marrom e detalhes sutis no painel. Typecheck, 11 testes unitários, integração e build aprovados.


## Dashboard, chat e conexões
Dashboard com faixa de quatro indicadores, gráfico alternável, funil e análises secundárias recolhidas. Chat com Pendente (IA/fila sem atendente), Atendimento (outros responsáveis), Meus e arquivo por ícone; contadores zerados ocultos. Posse humana cancela trabalhos e envios da IA. Evolution e backup dentro de Configurações, sem aba Conexões na navegação. Instâncias filtradas pelo registro de criação do próprio sistema; QR e seleção de instâncias externas recusados. Doze testes unitários e integração aprovados, incluindo isolamento e recuperação de backup.


## Recepção de WhatsApp no ambiente local
Adicionada consulta autenticada à Evolution com checkpoint persistente (migration 007), paginação, recuperação recente e deduplicação compartilhada com webhook. Identificadores LID são aceitos somente quando a Evolution fornece um telefone alternativo válido. Mensagem real confirmada no painel. Treze testes unitários e integração passaram, incluindo LID, ecos/grupos, reconsulta sem duplicação e isolamento. QR fecha automaticamente após detectar conexão, validado no canal conectado.


## Envio e foto dos clientes
Envio habilitado nesta instalação; fila processada sem repetir tentativas aceitas e confirmação DELIVERY_ACK consultada na Evolution. Foto de perfil exibida em Contatos, lista de conversas, cabeçalho e detalhes. Proxy autenticado com controle de carteira, cache temporário, HTTPS em CDN permitida, limite de tamanho e fallback por iniciais. Imagens reais carregadas no navegador. Testes unitários de validação da URL e integração de permissão/fallback.


## Anexos e barra de mensagem
Barra arredondada com +, emojis e microfone. Menu Documento, Fotos e vídeos, Câmera e Áudio; prévia, legenda, remoção e captura de foto/áudio. Testes: 15 testes unitários, integração com upload acima de 256 KB, idempotência, download autenticado e parcial, envio de documento à Evolution simulada sem duplicação e restauração dos bytes pelo backup. Build aprovado. Interface conferida sem envio de mensagens de teste a clientes; imagem enviada pelo usuário apareceu no histórico como aceita pelo conector. Câmera e microfone dependem de autorização no navegador.


## Correção de áudios enviados e recebidos
Áudio usa sendWhatsAppAudio com encoding=true, convertendo WebM para voz Ogg/Opus. Último áudio com MIME incorreto reenviado uma única vez com auditoria e confirmação DELIVERY_ACK verificada na Evolution. Mídias recebidas baixadas pelo endpoint autenticado da própria Evolution, gravadas no banco e exibidas pelo player; fila de recuperação com tentativas limitadas (migration 009). Áudio real recebido carregou duração de 4,3 segundos e reproduziu sem erro no navegador. Integração validou rota de voz, ausência de duplicação e download do áudio recebido sem usar a URL externa da mensagem. Typecheck aprovado.


## Cards do CRM e histórico de pedidos
Cards compactos com foto, nome, cidade/região, acesso ao histórico e link direto wa.me. Clique no cliente abre perfil com localização cadastrada ligada ao mapa, telefone, chat e pedidos paginados. Histórico inclui itens, quantidades, valores e cancelados; total de compras considera somente confirmados. Testes de integração aprovaram isolamento de carteira, itens, totais e paginação de mais de 20 pedidos sem repetição. Build aprovado; interface e destino do link WhatsApp verificados sem enviar mensagem. Cliente local sem região/pedidos exibe estado vazio sem dados fictícios.


## Localização editável
Campo de endereço/localização no perfil do cliente do CRM. Salva no PostgreSQL (migration 010), separado da região operacional; permite editar e abrir no mapa. Card e busca usam o endereço cadastrado. Permissão de cadastro restrita a gestor/administrador. Interface conferida com campo vazio; nenhum endereço real foi presumido ou inserido sem informação do usuário.


## Configuração da Evolution
Campos Server URL e API Key Global adicionados ao módulo Evolution. Validação autenticada antes de persistir; leitura não retorna o segredo. Escrita serializada e atômica no arquivo privado. Isolamento das instâncias inclui servidor de origem, preservando registros legados no servidor anterior. Typecheck e build aprovados. Verificação visual indisponível nesta sessão.


## Canais WhatsApp separados
Conexões na navegação com ícone de tomada e lista de canais, busca por nome, filtro Ativas, status e botão Novo canal. Nesta aba não há URL/chave nem backups. Configurações → Evolution API contém somente credenciais; backup segue seu módulo próprio. Isolamento de instâncias criadas pelo sistema preservado.


## URLs, status e ações de canais
Build e rotas /crm, /chat, /conexoes e /configuracoes verificados. Integração testa chave inválida, chave omitida, persistência criptografada, desconexão e reconexão. Ações de canais verificadas somente na Evolution simulada: canais externos negados, reiniciar, desconectar, exclusão com nome obrigatório. Nenhum canal real foi desconectado ou excluído. Credencial existente migrada para criptografia sem alterar o segredo.


## Validação consolidada — 20/12/2026

- 19 URLs verificadas por HTTP: abas, documentos públicos, parâmetros de configuração, páginas inexistentes e caminhos privados bloqueados.
- 85 rotas de API inventariadas. Todas as 82 rotas privadas exigiram sessão; caminhos públicos limitados a saúde, login e webhook autenticado por segredo.
- Testes unitários e de contrato, TypeScript e build de produção aprovados.
- Integração com PostgreSQL isolado: permissões, validação de entradas, controle de sessão/CSRF, anexos, CRM, preços, envio ao representante e pausa da IA.
- Backup, download, restauração em outro banco e instalação portátil, rejeição de restauração inválida e recuperação de interrupção validados.
- Falha encontrada e corrigida: URL inexistente retornava 200; agora retorna 404.

Limite: esses testes reduzem regressões, mas não garantem ausência de falhas futuras. A Evolution foi simulada nas operações de integração; nenhum canal real foi excluído ou reiniciado durante essa validação.
