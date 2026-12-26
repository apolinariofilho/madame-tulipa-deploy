export const permissionModules={dashboard:'Dashboard',chat:'Chat',crm:'CRM',pipeline:'Configurar etapas do CRM',contacts:'Contatos',agents:'Agentes',connections:'Conexões',users:'Usuários',references:'Preços, regiões e representantes',providers:'Provedores de IA',evolution:'Servidor Evolution API',backups:'Backup e recuperação',security:'Segurança',reports:'Relatórios e exportações',media:'Mídia e transcrição'} as const;
export type PermissionModule=keyof typeof permissionModules;
export type Access={view:boolean;edit:boolean};
export type Permissions=Record<PermissionModule,Access>;
export type PermissionPolicy=Record<'admin'|'manager'|'agent',Permissions>;
export function defaultPermissions(role:'admin'|'manager'|'agent'):Permissions{return Object.fromEntries(Object.keys(permissionModules).map(key=>[key,{view:['reports','media'].includes(key)?role==='admin':role==='admin'||role==='manager'&&key!=='security'||['dashboard','chat','crm','contacts'].includes(key),edit:!['dashboard','security','reports'].includes(key)&&(role==='admin'||role==='manager'&&['chat','crm','pipeline','contacts','references'].includes(key)||role==='agent'&&['chat','crm'].includes(key))}])) as Permissions;}
export const tabModules:Record<string,PermissionModule>={Dashboard:'dashboard',Chat:'chat',CRM:'crm',Contatos:'contacts',Agentes:'agents','Conexões':'connections','Usuários':'users'};
