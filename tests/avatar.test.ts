import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allowedPhotoURL} from '../apps/api/contact-avatar.js';
test('foto aceita apenas CDN HTTPS esperada e rejeita destinos locais ou disfarçados',()=>{assert.ok(allowedPhotoURL('https://pps.whatsapp.net/photo'));assert.ok(allowedPhotoURL('https://example.fbcdn.net/photo'));for(const url of ['http://pps.whatsapp.net/photo','https://localhost/photo','https://127.0.0.1/photo','https://pps.whatsapp.net.attacker.test/photo','https://user:secret@pps.whatsapp.net/photo','https://pps.whatsapp.net:444/photo'])assert.equal(allowedPhotoURL(url),null);});
