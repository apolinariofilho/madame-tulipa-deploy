# Fluxo comercial padrão

As regras ficam em `packages/contracts/sales-conversation.ts`. São incluídas no novo agente padrão e no contexto dos agentes comerciais existentes. Alterar provedor, modelo ou prompt de um agente não remove as validações do servidor.

1. Cidade/região e cobertura ativa.
2. Número de pessoas ou litragem. Número sem unidade é esclarecido. Pessoas não viram uma promessa de rendimento sem parâmetro comercial aprovado.
3. Opções e preços vigentes; confirmar se a litragem atende ao evento.
4. Nome completo e CPF.
5. Tipo de evento.
6. Endereço residencial.
7. Evento na residência ou endereço diferente.
8. Localização/mapa; pode ficar pendente para envio posterior.
9. Data e início do evento.
10. Horário para receber a instalação no dia do evento. Outra data é registrada se informada pelo cliente; não se repete a pergunta da data de entrega.
11. Pix, dinheiro ou cartão, sem presumir pagamento confirmado.
12. Se o próprio cliente acompanha instalação e retirada, reutilizar nome e WhatsApp. Caso contrário, pedir os dados do responsável no local. Equipe do representante permanece separada.
13. Resumo em blocos, OK para encaminhar e agradecimento após envio aceito.

A memória usa até 120 mensagens do ciclo e os campos persistidos em `crm.commercial_requests.data`. Os contadores de perguntas também são persistidos: uma informação ausente pode ser pedida novamente com outra redação; após duas tentativas, o atendimento passa para humano. Campos preenchidos não devem ser perguntados novamente.

Novo na chegada, Qualificação ao iniciar, Ganho após encaminhamento aceito e Perdido por falta de cobertura. Encaminhamento não representa pagamento ou reserva confirmados. Ao excluir o contato, os dados e contadores desse atendimento são apagados pelo fluxo de exclusão.
