# Recuperação completa — Madame Tulipa

Novos arquivos .mtbackup incluem o banco inteiro da aplicação, anexos, contatos, CRM, pedidos, usuários e senhas, permissões, agentes, prompts, conhecimentos, modelos habilitados, credenciais dos provedores de IA e servidor/instância/chave da Evolution. Os indicadores do dashboard são recalculados a partir dos dados recuperados.

O arquivo é criptografado. Guarde também a chave de recuperação, em outro local. Sem ela não é possível abrir o backup. Dados posteriores ao horário da cópia não estão no arquivo.

## Recuperar pelo painel, nesta instalação ou em outro servidor

1. Abra Configurações → Backup e recuperação → Restaurar backup.
2. Selecione o arquivo .mtbackup e a chave .key e clique em Validar backup.
3. Confira a data, a quantidade de contatos, conversas, anexos, usuários e agentes.
4. Digite RESTAURAR e confirme. Uma cópia de segurança dos dados atuais será criada antes da substituição.
5. Entre novamente com um usuário e senha do backup. Confira os dados e o WhatsApp e clique em Retomar envios.

A operação substitui os dados atuais, sem mesclar históricos de instalações diferentes. As configurações e credenciais de integrações são recuperadas; a URL pública, o banco, a porta e as credenciais de infraestrutura do destino são preservados. O backup e o destino precisam usar versões compatíveis do sistema.

O servidor precisa de LOCAL_CONFIG_PATH gravável e RESTORE_DATABASE_URL (ou BACKUP_DATABASE_URL) com permissão de administrar os schemas da aplicação no mesmo banco de DATABASE_URL. Em produção, publique o exemplo nginx atualizado, que permite upload de até 512 MB nesta rota. A operação é restrita a administradores com permissão de editar backups.

A restauração usa uma transação e schemas temporários; uma falha antes da confirmação mantém os dados atuais. Um registro de recuperação concilia arquivos de configuração e banco caso o processo seja interrompido. As sessões anteriores são encerradas. Os dados antigos e o backup de segurança ficam preservados para eventual recuperação.

## Recuperar em outra máquina ou pasta

1. Instale a mesma versão do sistema e suas dependências com `npm ci`. Não inicie o sistema nessa pasta.
2. Coloque o .mtbackup e a chave em caminhos acessíveis nessa máquina.
3. Na pasta nova do sistema, execute:

   `npm run restore:local -- "C:\copias\arquivo.mtbackup" "C:\chaves\madame-tulipa-recovery.key"`

4. Execute `npm run build` e depois `npm run local:production`.
5. Entre com o usuário e a senha que existiam no momento do backup. Revise as conexões e as últimas mensagens antes de retomar os envios.

A recuperação cria um PostgreSQL local persistente e novas credenciais do banco. Ela recusa uma pasta que já contém `.local`; a instalação original não é sobrescrita. Para outro diretório use a variável `RESTORE_LOCAL_DIRECTORY`. Para outra porta do banco use `RESTORE_LOCAL_PORT` (padrão 55440).

Os envios externos iniciam pausados. Depois da revisão, clique em Retomar envios no painel de Backup e recuperação. As mensagens ainda pendentes não são reenviadas automaticamente: confira o histórico antes de reenviar. Sessões de login antigas são encerradas; o usuário precisa entrar novamente.

## Servidor com PostgreSQL externo

Defina `RESTORE_DATABASE_URL` apontando para um banco novo e vazio e `RESTORE_CONFIG_PATH` apontando para um arquivo privado novo. Execute `npm run restore:database -- arquivo.mtbackup recovery.key`. Configure `DATABASE_URL`, `LOCAL_CONFIG_PATH` para o arquivo recuperado, as permissões do usuário do banco e a URL HTTPS da nova instalação. Os valores do banco de origem não são transportados para o destino.

## Limites externos

A sessão do WhatsApp pertence ao servidor Evolution. A configuração para acessá-la acompanha o backup. Se o mesmo servidor Evolution e a instância continuarem disponíveis, essa configuração pode ser reutilizada. Se a Evolution também for perdida ou a sessão expirar, é necessário recuperar a infraestrutura da Evolution ou conectar com um novo QR Code. O backup da aplicação não substitui o backup do servidor Evolution.

O código instalado e arquivos em serviços externos não são copiados dentro do .mtbackup. Arquivos enviados e recebidos já armazenados no sistema estão incluídos. Uma mídia que ainda não havia sido baixada depende da disponibilidade na origem.

Arquivos antigos marcados como “Somente banco” não incluem credenciais ou configurações privadas. O comando continua aceitando esse formato, mas as integrações precisarão ser configuradas novamente.
