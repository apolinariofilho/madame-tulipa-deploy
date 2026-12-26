import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isUserAvatar,USER_AVATAR_PRESETS} from '../packages/contracts/user-avatar.js';
test('avatar aceita somente os presets publicados e as iniciais',()=>{assert.equal(isUserAvatar(''),true);for(const name of USER_AVATAR_PRESETS)assert.equal(isUserAvatar('preset:'+name),true);for(const name of ['preset:unknown','preset:../security','preset:CHAT','preset:<svg>'])assert.equal(isUserAvatar(name),false);});
test('avatar rejeita imagens remotas e formatos de conteúdo ativo',()=>{for(const value of ['https://example.com/a.png','javascript:alert(1)','data:image/svg+xml;base64,PHN2Zy8+','data:text/html;base64,PHNjcmlwdD4='])assert.equal(isUserAvatar(value),false);});
