export function aiFailureCode(error:unknown){
 const value=error as {code?:unknown;message?:unknown;name?:unknown};
 const candidate=typeof value?.code==='string'?value.code:typeof value?.message==='string'?value.message:'';
 if(/^AI_HTTP_\d{3}$/.test(candidate)||['AI_NOT_CONFIGURED','AI_EMPTY_RESPONSE','AI_UNAVAILABLE','AI_MEDIA_WAIT','AI_MEDIA_CANCELLED'].includes(candidate))return candidate;
 if(value?.name==='TimeoutError'||value?.name==='AbortError')return 'AI_TIMEOUT';
 return 'AI_UNAVAILABLE';
}
export function aiFailureMessage(code:string){
 if(code==='AI_MEDIA_WAIT')return 'O anexo está sendo preparado para leitura. O atendimento continua automaticamente quando ele estiver disponível.';
 if(code==='AI_MEDIA_CANCELLED')return 'A análise foi interrompida porque o atendimento ou o canal mudou.';
 if(code==='AI_TIMEOUT')return 'O provedor demorou para responder. Sua mensagem está salva e uma nova tentativa será feita automaticamente.';
 if(['AI_HTTP_401','AI_HTTP_403'].includes(code))return 'A chave do provedor de IA foi recusada. Atualize a API Key nas configurações da IA.';
 if(code==='AI_HTTP_402')return 'O provedor de IA recusou a solicitação por saldo ou faturamento. Verifique a conta do provedor.';
 if(code==='AI_HTTP_429')return 'O provedor de IA atingiu o limite de uso. O sistema tentará novamente automaticamente.';
 if(['AI_HTTP_400','AI_HTTP_404','AI_NOT_CONFIGURED'].includes(code))return 'Verifique o provedor e o modelo selecionados nas configurações da IA.';
 return 'A IA está temporariamente indisponível. O sistema tentará novamente automaticamente.';
}
