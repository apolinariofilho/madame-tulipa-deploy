import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {requestPermission} from '../apps/api/permissions.js';
test('todas as rotas registradas da API têm regra de acesso ou são explicitamente públicas',async()=>{
 const source=await readFile(new URL('../apps/api/main.ts',import.meta.url),'utf8');const routes=[...source.matchAll(/server\.(get|post|put|patch|delete)\('([^']+)'/g)];assert.ok(routes.length>50);
 const publicPaths=new Set(['/api/health','/api/auth/login','/api/webhooks/evolution']);
 for(const [,method,path]of routes){if(publicPaths.has(path))continue;const actual=path.replace(/^\/api/,'').replace(/:[a-zA-Z]+/g,'00000000-0000-4000-8000-000000000001');assert.doesNotThrow(()=>requestPermission(actual,method.toUpperCase()),method+' '+path);}
});
test('documentos públicos e abas têm páginas próprias; rotas desconhecidas ficam bloqueadas',async()=>{
 const page=await readFile(new URL('../apps/web/app/[section]/page.tsx',import.meta.url),'utf8');for(const path of ['dashboard','crm','contatos','chat','agentes','conexoes','usuarios','configuracoes'])assert.ok(page.includes("'"+path+"'"));
 for(const path of ['privacidade','termos','seguranca'])assert.ok((await readFile(new URL('../apps/web/app/'+path+'/page.tsx',import.meta.url),'utf8')).includes('export default'));
 assert.throws(()=>requestPermission('/unknown-private-endpoint','GET'));
});
