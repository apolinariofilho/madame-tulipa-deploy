# Madame Tulipa

Implementação inicial executável baseada no escopo v5.0: Next.js, API NestJS, worker independente e PostgreSQL próprio. Os registros são persistidos no servidor. Não usa Supabase nem localStorage como banco.

## Interface revisada

O design segue a referência `DESIGN-cursor.md` fornecida pelo usuário: canvas quente, texto quase preto, marrom nas ações principais, superfícies creme, bordas leves e sombras sutis. Usa a família de sistema prevista no fallback da referência; a fonte licenciada CursorGothic não foi incluída.

O menu tem Dashboard, CRM, Agentes, Contatos, Chat, Conexões, Usuários e Configurações. A aba Atendimentos foi removida e suas filas ficam no Chat. Contatos contém busca, cadastro e atribuição da carteira. Os títulos e a faixa superior foram removidos. O Chat ocupa toda a altura e largura disponíveis ao lado do menu, com margens consistentes com as demais abas. No celular, a conversa aberta ocupa a área útil e o botão Conversas retorna à lista. O menu inferior é rolável e mantém a aba ativa visível.

O Dashboard oferece períodos de 7, 30 e 90 dias e todo o histórico; quatro indicadores centrais, gráfico de evolução, funil, faixa operacional e análises complementares recolhidas. Inclui novos contatos, etapas atuais do funil, oportunidades ganhas/perdidas, ciclos iniciados/concluídos, taxa de conclusão, receita, vendas, ticket médio, duração dos ciclos, mensagens, pós-venda, origem e região. As agregações são feitas na API sobre todos os registros autorizados, independentemente do limite das listas. No período Todo o histórico, as séries diárias mostram os últimos 90 dias e os totais consideram todo o histórico. Funil e situação das conversas são fotografias da posição atual. A taxa de conclusão usa somente a coorte de ciclos iniciados no período; o número de concluídos conta os ciclos encerrados no período, mesmo que iniciados antes.

No CRM, os controles Kanban e Linhas alternam as visualizações do mesmo funil. Os cartões podem ser arrastados entre as colunas no computador. Em Linhas, é possível alterar a etapa pelo seletor, inclusive em dispositivos de toque. Mover para Ganho abre a confirmação da venda: uma oportunidade nunca é marcada como ganha sem registrar itens e preços. Mudanças concorrentes retornam conflito em vez de sobrescrever a etapa silenciosamente.

No Chat, Caixa de entrada reúne conversas abertas; Pendente reúne conversas aguardando ou em atendimento humano; Arquivado reúne somente finalizados. Finalizar preserva o histórico e leva o ciclo ao arquivo. A próxima mensagem válida do cliente abre outro ciclo e devolve a conversa à entrada. Os controles de IA, assumir e finalizar continuam usando as regras do servidor.

## Abrir neste computador

Requer Node.js 22 e acesso ao npm na primeira instalação.

```powershell
npm ci
npm run local
```

Abra http://localhost:3000. Na primeira execução, o terminal informa o administrador e uma senha aleatória. O acesso também fica em `.local/acesso-local.txt`, fora do versionamento. O PostgreSQL local escuta apenas em 127.0.0.1:55440 e persiste em `.local/postgres`. Não apague essa pasta para atualizar o código. Ctrl+C encerra os processos.

O modo local é para desenvolvimento e avaliação. Não depende de Docker. Não exponha esse modo à internet. Para reiniciar no mesmo computador, execute `npm run local` novamente. Não execute duas instâncias simultâneas.

## O que funciona

- Login próprio com Argon2id, sessão opaca, hash do token no PostgreSQL, expiração de 8 horas e inatividade de 30 minutos, logout e CSRF.
- Seis áreas: Dashboard, CRM, Contatos, Chat, Conexões e Usuários.
- Contatos, definição de carteira/região, funil, catálogo/preço regional versionado, venda com preço calculado no servidor e cópia dos itens. Cancelamento invalida o pós-venda pendente.
- Ciclos IA / aguardando humano / humano / finalizado, motivo de fechamento e histórico. Finalizar não registra venda.
- Recepção autenticada de eventos normalizados, deduplicação, descarte de eco/histórico, pedido humano e reabertura no mesmo contato. Mensagens não devolvem automaticamente um atendimento humano à IA.
- Disputa de posse com versão e locks PostgreSQL; somente uma atualização concorrente vence. Mudanças de estado invalidam tarefas pendentes.
- Chat com notas internas, mensagens persistidas na outbox, estado pendente/aceito/incerto/cancelado. Envio incerto não é repetido automaticamente.
- Worker com lease/token e limite de tentativas de IA. A IA usa o contexto e as instruções do agente; cotações vêm do catálogo do servidor e valores monetários não aprovados são bloqueados. Sem IA configurada, encaminha para humano.
- Escopo de carteira/região reavaliado na API. Bloqueio de usuário revoga sessões. Auditoria de alterações e preços.
- Criação de uma nova instância Evolution pelo painel, exibição e renovação do QR Code, verificação do estado, visão de filas e configuração real. Logo fornecida pelo usuário aplicada ao login e à navegação. Nenhum backup ou pareamento é simulado como concluído.

Cadastros manuais ainda não têm conversa: o Chat nasce quando chega a primeira mensagem do canal. Contatos sem região precisam ser atribuídos por administrador/gestor para aparecerem aos representantes. No CRM, use **Definir carteira**. Configure produtos com a mesma região exata dos contatos antes de confirmar vendas.

## PostgreSQL independente / homologação

Copie `.env.example` para `.env` e substitua os exemplos por senhas próprias. O arquivo não deve ser versionado. Para subir somente o banco com Docker:

```powershell
docker compose --env-file .env -f infra/compose.yaml up -d
npm run migrate
$env:ADMIN_PASSWORD = "SUA-SENHA-FORTE-UNICA"
npm run admin -- admin@suaempresa.com.br "Administrador"
Remove-Item Env:ADMIN_PASSWORD
npm run dev
```

`MIGRATION_DATABASE_URL` usa o proprietário do schema; `DATABASE_URL` usa `tulipa_app`, sem superusuário ou DDL. Compose expõe apenas loopback. A API também escuta loopback. É necessário adicionar proxy HTTPS, rede privada, imagem por commit e configuração de produção para implantar. A imagem PostgreSQL está fixada em 17.7 para reproduzir a implementação; revise atualização de segurança antes de produção.

## Evolution e IA

Os segredos são variáveis de ambiente no servidor. O painel não recebe chaves. `ENABLE_EXTERNAL_SENDS=false` é o padrão de avaliação. No modo local, a opção enableExternalSends no arquivo privado .local/config.json controla os envios; a variável ENABLE_EXTERNAL_SENDS pode sobrescrever essa opção. Esta instalação foi habilitada a pedido do usuário.

O servidor consultado informou Evolution 2.3.7. **Conexões** mostra linhas independentes para Evolution API, Assistente de IA e Backup e recuperação. Ao abrir Evolution API, o administrador vê as instâncias existentes, filtra as ativas, cria novas conexões, exibe QR e seleciona qual canal será usado. Uma instância existente só é selecionada por ação explícita. Trocar o canal é bloqueado enquanto houver conversas abertas ou envios pendentes/incertos, para não trocar a origem de uma mensagem já enfileirada. A configuração global e a instância ficam somente no servidor, em `.local/config.json` no modo local. Esse arquivo contém segredos e não deve ser compartilhado.

O endpoint `POST /api/webhooks/evolution` recebe tanto o contrato **normalizado da aplicação** abaixo quanto eventos `messages.upsert` da Evolution 2.3.7. Exige cabeçalho `X-Webhook-Secret` e, para eventos nativos, a instância configurada. Eventos de grupos, status, identidades LID sem telefone alternativo informado pela Evolution e atualizações de entrega são ignorados. Configure o encaminhamento autenticado no servidor público; a instância cloud não consegue enviar eventos para localhost. No modo local, `npm run local` ativa EVOLUTION_RECEIVE_MODE=poll: o worker recebe mensagens por consulta autenticada, sem endpoint público. O início recupera os últimos 15 minutos; depois usa um checkpoint persistente por instância e sobreposição com deduplicação. Somente a instância selecionada e criada pelo sistema é consultada. Em produção, use webhook autenticado público ou habilite explicitamente o modo de consulta.

```json
{
  "eventId": "evento-unico",
  "messageId": "mensagem-unica",
  "phone": "5511999999999",
  "name": "Cliente",
  "text": "Olá",
  "timestamp": 1796338800000,
  "fromMe": false,
  "historical": false,
  "kind": "text"
}
```

`timestamp` é Unix em milissegundos. IDs devem identificar eventos e mensagens de forma estável no canal. O worker contém adaptador de saída `sendText` e consulta `connectionState`; os envios devem ser homologados com destinatário aprovado. Atualmente o conector é único. A criação de instância e o retorno do QR foram verificados contra o servidor fornecido, sem alterar as instâncias antigas.

`AI_URL` deve ser uma URL HTTPS confiável de Chat Completions compatível, com `AI_MODEL` e `AI_API_KEY`. Há limite de saída de 150 tokens, contexto de 12 mensagens e timeout. A classificação só permite saudação, cotação de um item autorizado ou encaminhamento humano. Cobertura geográfica é determinada pelo catálogo regional cadastrado. Não há transcrição ou interpretação de mídia; mídia segue para humano.

## Verificação

```powershell
npm test
npm run typecheck
npm run build
npm run test:integration
```

Os testes básicos usam PGlite para validar constraints SQL, além do domínio. A integração cria um cluster PostgreSQL 17.7 isolado e contas fictícias com senha aleatória, inicia a API e testa o fluxo completo, autorização, concorrência e CSRF. Não usa nem limpa o banco da operação. O primeiro download de binários pode levar alguns minutos.

## Usuários

Administradores podem criar usuários e editar nome, e-mail, perfil, regiões e situação. Excluir revoga as sessões, inutiliza a credencial, remove a pessoa da equipe e libera sua carteira comercial, preservando o registro necessário à autoria das mensagens, vendas e auditoria. Atendimentos humanos precisam ser transferidos antes do bloqueio ou exclusão. O administrador não pode excluir a própria conta nem remover seu próprio acesso administrativo. A alteração de e-mail ou permissões exige novo login.

## Backup e recuperação do banco

Em **Conexões → Backup e recuperação**, use Gerar backup, Baixar backup e Baixar chave de recuperação. O painel mostra data, tamanho, resultado e disponibilidade do arquivo. Uma cópia só aparece verificada após descriptografia, leitura integral e conferência das contagens. O download confere também o SHA-256 armazenado. A chave é entregue separadamente e precisa ser guardada fora do servidor.

O formato `.mtbackup` contém um snapshot consistente do banco da aplicação, obtido em transação PostgreSQL REPEATABLE READ / READ ONLY, comprimido e criptografado com AES-256-GCM. Inclui as tabelas da aplicação e um manifesto das migrations. Não é um arquivo pg_dump: a recuperação usa o utilitário deste repositório e a mesma versão do código. Não inclui arquivos externos, credenciais/configuração do servidor, o database Evolution, sua sessão WhatsApp ou Google Drive; portanto não substitui o conjunto completo de recuperação da VPS previsto no PDF.

No modo local, o armazenamento é `.local/backups` e a credencial é configurada automaticamente. Em outros ambientes, defina `BACKUP_DATABASE_URL` com uma role de leitura e `BACKUP_DIRECTORY` no servidor. Limite desta versão: uma execução por vez, arquivo criptografado de até 512 MB e cópias manuais. A rotina automática no Drive continua pendente.

Para recuperar, crie um database vazio, configure `RESTORE_DATABASE_URL` no ambiente e execute com os arquivos baixados:

```powershell
npm run restore:database -- arquivo.mtbackup madame-tulipa-recovery.key
```

O utilitário valida a integridade e a versão das migrations, recusa sobrescrever uma instalação existente, restaura os registros, confere as contagens, descarta sessões e cancela tarefas antigas. Envios pendentes ficam incertos para conciliação. Os modos de atendimento são preservados. Roles, permissões e configuração operacional precisam ser reconfigurados pelo operador antes de iniciar a aplicação. A integração automatizada realiza uma recuperação em um PostgreSQL novo e verifica contatos, sessões revogadas e modo de atendimento.

## Limites de entrega e pendências do PDF

Esta é uma primeira versão funcional para avaliação local, e não a homologação integral dos 24 capítulos do PDF. Ainda exigem implementação e validação antes de produção:

- MFA administrativo, convites/recuperação por SMTP, troca de senha pela interface e controle refinado de permissões em tabelas.
- Homologação de eventos externos em URL pública HTTPS, eventos de entrega/leitura, identidades LID, anexos em volume privado com antimalware e conciliação de envios incertos.
- Backup completo de banco Evolution, arquivos e configurações, rotina coordenada no Drive, retenção, monitoramento externo e ensaio de perda total da VPS. A cópia manual e a recuperação do banco da aplicação já foram implementadas e testadas.
- Execução automática do pós-venda, resposta vinculada e regra comercial de retomada. O agendamento é persistido e visível; o worker não envia pós-venda nesta versão.
- Gestão completa de pacotes, representantes, cobertura, prioridade/filtros avançados e paginação das listas além da consulta inicial.
- Injeção de falhas do provedor, carga, teste de segurança independente, proteção de abuso distribuída e separação final de credenciais API/worker/backup.

Não há publicação em Sites: o runtime dessa hospedagem não atende ao PostgreSQL privado e processos NestJS/worker exigidos pelo PDF. O código é entregue para execução própria. A instância nova foi criada no servidor Evolution fornecido pelo usuário. Pareamento, recepção externa e envios reais dependem da conclusão operacional. Conta Drive e servidor público da aplicação não foram configurados.

## Anexos no chat
O botão + permite anexar documentos, fotos, vídeos e áudios com até 10 MB. Há câmera e gravação pelo microfone, mediante a permissão do navegador. O arquivo fica em prévia até clicar em Enviar; nas notas internas ele não é enviado ao WhatsApp. Anexos são guardados no PostgreSQL (migration 008) e incluídos no backup criptografado. O worker envia a mídia em base64 para a Evolution; downloads exigem sessão e acesso à carteira. A barra também possui emojis.


## Credenciais da Evolution pelo painel
Em Configurações → Evolution API, administradores podem informar Server URL e API Key Global e usar Salvar e validar. A chave não volta nas respostas da API; o campo vazio mantém a chave atual. Persistência no arquivo privado definido por LOCAL_CONFIG_PATH. Mudança de servidor exige chave e ausência de atendimentos/envios pendentes; a seleção do canal é limpa e as conexões ficam isoladas por servidor. HTTPS obrigatório fora de localhost.


## Navegação e credenciais protegidas
Abas com URLs /dashboard, /crm, /contatos, /chat, /conexoes, /usuarios e /configuracoes. Integração Evolution exibe status e ações Editar/Desconectar. API Key Global criptografada em AES-256-GCM; chave de criptografia mantida no arquivo privado config.json.secrets.key ao lado da configuração, fora do pacote do código. Preserve esses arquivos na recuperação da instalação. Desconectar pausa o acesso à integração sem apagar os canais. Menu dos canais: QR, status, reiniciar, desconectar e excluir por confirmação do nome.



## Segurança e desempenho — revisão de 07/12/2026

Consulte [o relatório com os 27 itens de segurança e 31 de desempenho](RELATORIO-SEGURANCA-DESEMPENHO.html). Requer Node.js 22.19 ou superior. `npm run build` seguido de `npm run local:production` inicia o ambiente local sem debug, limitado a 127.0.0.1. Acesse `http://localhost:3000`.

Para servidor público, configure `DATABASE_URL`, `APP_ORIGIN=https://seu-dominio`, `COOKIE_SECURE=true` e execute `npm run build` e `npm run start:production`. Aplique as migrações antes de iniciar. O comando público não cria o banco nem emite certificados. O exemplo `infra/nginx.example.conf` mantém a aplicação na interface local e termina TLS no proxy. Depois de configurar um proxy que sobrescreve X-Forwarded-For, defina `TRUST_LOCAL_PROXY=true`. Não exponha as portas do banco e da API.

O módulo Configurações → Segurança acompanha alertas de bloqueio. O log de eventos é limitado por tipo e janela para evitar inundação; o contador representa alertas registrados, não todas as requisições bloqueadas. Logs de requisições lentas e Web Vitals não carregam nome, telefone, conteúdo de chat ou parâmetros de URL. Limites em memória atendem uma instância da API; múltiplas instâncias exigem coordenação compartilhada.

Contatos têm busca no servidor e páginas de 50; o chat carrega 100 mensagens por vez e permite abrir o histórico anterior. O CRM mantém o limite explícito de 200 oportunidades recentes. Pedidos usam páginas de 20. Rotação de chaves e revisão de Git anterior não foram executadas fora deste projeto.

## Versão local validada em 20/12/2026

- Funil com Novo, Qualificação, Ganho e Perdido. Ganho significa encaminhamento confirmado ao representante, sem criar receita ou pagamento fictícios.
- A IA utiliza preços e regiões cadastrados, aproveita data e horário informados juntos e encaminha solicitações de desconto sem aprová-las.
- Depois de encaminhar ao representante, a conversa fica em espera humana até reatribuição. Resumos separam dados preenchidos e pendências.
- Configurações → Pós-venda: padrão de três dias após a data do evento, às 09h de Brasília; mensagens, perguntas e agenda editáveis. Pesquisas antigas/sem data ou envios incertos exigem revisão.
- Política de Privacidade, Termos de Uso, painel de Segurança e ação para encerrar as próprias outras sessões. Páginas de erro e endereços inexistentes têm tratamento próprio.
- Login com imagem e paleta da marca. Chaves, senhas, banco e backups permanecem fora do código-fonte.

Validação: `npm test`, `npm run typecheck`, `npm run build`, `npm run test:integration` e `npm run test:restore`. A integração usa banco separado e Evolution simulada. Para compilar sem interferir no servidor de desenvolvimento, defina `NEXT_BUILD_DIR=.next-validation`.
