import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcileAgentChannels} from '../apps/api/agent-channels.js';

test('agente restaurado troca vínculo oculto antigo pelo canal selecionado desta instalação',()=>{
 assert.deepEqual(reconcileAgentChannels(['old-instance','madame'],['madame'],['old-instance']),['madame']);
 assert.deepEqual(reconcileAgentChannels(['madame','madame'],['madame'],['old-instance']),['madame']);
});
test('vínculo restaurado não autoriza adicionar canal de outro sistema',()=>{
 assert.throws(()=>reconcileAgentChannels(['old-instance','foreign','madame'],['madame'],['old-instance']),/Canal não pertence/);
 assert.throws(()=>reconcileAgentChannels(['foreign'],['madame']),/Canal não pertence/);
});
test('remoção de vínculo obsoleto não seleciona um canal automaticamente e preserva canais próprios',()=>{
 assert.deepEqual(reconcileAgentChannels(['old-instance'],['madame'],['old-instance']),[]);
 assert.deepEqual(reconcileAgentChannels(['first','second'],['first','second'],['first']),['first','second']);
});
