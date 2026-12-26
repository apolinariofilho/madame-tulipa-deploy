'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {UserAvatarFace} from './user-avatar-picker';
type Row=Record<string,any>;
type API=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Action='create'|'details'|'password'|'profile';
const roles:Row={admin:'Administrador',manager:'Gestor',agent:'Atendente'};
const titles:Record<Action,string>={create:'Novo usuário',details:'Editar dados',password:'Alterar senha',profile:'Alterar perfil'};
function ActionIcon({kind}:{kind:'details'|'password'|'profile'|'delete'}){
 const paths={details:'M16 3l5 5 M4 20l4-1L21 6a2.1 2.1 0 00-3-3L5 16z',password:'M15 7a4 4 0 110 8 4 4 0 010-8z M12 14l-8 7 M4 21v-4 M7 18h3',profile:'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M9 12l2 2 4-4',delete:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7'};
 return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]}/></svg>;
}
export default function Users({api,me}:{api:API;me:Row}){
 const [users,setUsers]=useState<Row[]>([]),[editing,setEditing]=useState<Row|null>(null),[action,setAction]=useState<Action>('details'),[deleting,setDeleting]=useState<Row|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true);
 const load=async()=>{setUsers(await api('/users'));};
 useEffect(()=>{load().catch(e=>setError(e.message)).finally(()=>setLoading(false));},[api]);
 function open(user:Row,next:Action){setError('');setNotice('');setAction(next);setEditing(user);}
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!editing||busy)return;
  const b=Object.fromEntries(new FormData(e.currentTarget));
  if((action==='password'||action==='create')&&b.password!==b.passwordConfirmation){setError('As senhas não coincidem.');return;}
  const body=action==='password'?{password:b.password}:action==='profile'?{role:b.role||editing.role}:action==='details'?{name:b.name,email:b.email,active:b.active===undefined?editing.active:b.active==='true'}:{name:b.name,email:b.email,password:b.password,role:b.role,regions:[]};
  setBusy(true);setError('');
  try{
   await api(action==='create'?'/users':'/users/'+editing.id,action==='create'?'POST':'PATCH',body);
   const ownAccessChanged=editing.id===me.id&&(action==='password'||(action==='details'&&b.email!==editing.email));
   setEditing(null);
   if(ownAccessChanged){await api('/me');return;}
   await load();setNotice(action==='password'?'Senha alterada.':action==='profile'?'Perfil atualizado.':'Usuário salvo.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function remove(){setBusy(true);setError('');try{await api('/users/'+deleting?.id,'DELETE');setDeleting(null);await load();setNotice('Usuário excluído. O histórico foi preservado.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const passwordFields=<><label>{action==='create'?'Senha inicial':'Nova senha'}<input name="password" type="password" autoComplete="new-password" required minLength={14} maxLength={128} placeholder="Mínimo de 14 caracteres"/></label><label>Confirmar senha<input name="passwordConfirmation" type="password" autoComplete="new-password" required minLength={14} maxLength={128} placeholder="Repita a senha"/></label></>;
 const profileField=<label>Perfil<select name="role" defaultValue={editing?.role||'agent'} required><option value="agent">Atendente</option><option value="manager">Gestor</option><option value="admin">Administrador</option></select></label>;
 return <>
  <div className="page-actions"><span className="muted resource-count">{users.length} {users.length===1?'usuário':'usuários'}</span>{me.role==='admin'&&me.permissions?.users.edit!==false&&<button className="primary" onClick={()=>open({role:'agent',active:true},'create')}>Novo usuário</button>}</div>
  {error&&!editing&&!deleting&&<div className="alert" role="alert">{error}</div>}
  {notice&&<div className="notice" role="status">{notice}<button aria-label="Fechar confirmação" onClick={()=>setNotice('')}>×</button></div>}
  <div className="table-card users-table"><table><thead><tr><th>Usuário</th><th>Perfil</th><th>Situação</th>{me.role==='admin'&&me.permissions?.users.edit!==false&&<th>Ações</th>}</tr></thead><tbody>{users.map(u=><tr key={u.id}>
   <td><div className="person"><UserAvatarFace name={u.name} avatar={u.avatar||''}/><div><strong>{u.name}</strong><small className="block">{u.email}</small></div></div></td>
   <td>{roles[u.role]}</td><td><span className={'badge '+(u.active===false?'closed':'')}>{u.active===false?'Bloqueado':'Ativo'}</span></td>
   {me.role==='admin'&&me.permissions?.users.edit!==false&&<td><div className="inline-actions"><button className="icon-button" title="Editar dados" aria-label={`Editar dados de ${u.name}`} onClick={()=>open(u,'details')}><ActionIcon kind="details"/></button><button className="icon-button" title="Alterar senha" aria-label={`Alterar senha de ${u.name}`} onClick={()=>open(u,'password')}><ActionIcon kind="password"/></button>{u.id!==me.id&&<><button className="icon-button" title="Alterar perfil" aria-label={`Alterar perfil de ${u.name}`} onClick={()=>open(u,'profile')}><ActionIcon kind="profile"/></button><button className="icon-button danger" title="Excluir usuário" aria-label={`Excluir ${u.name}`} onClick={()=>{setError('');setDeleting(u);}}><ActionIcon kind="delete"/></button></>}</div></td>}
  </tr>)}</tbody></table>{loading&&<div className="empty">Carregando usuários…</div>}</div>
  {editing&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="user-editor-title">
   <button className="modal-close" aria-label="Fechar" disabled={busy} onClick={()=>setEditing(null)}>×</button><h2 id="user-editor-title">{titles[action]}</h2>
   {action!=='create'&&<p className="muted">{editing.name}</p>}
   <form key={action+String(editing.id||'new')} onSubmit={submit}>
    {(action==='create'||action==='details')&&<><label>Nome<input name="name" defaultValue={editing.name||''} required minLength={2} maxLength={120}/></label><label>E-mail<input name="email" type="email" defaultValue={editing.email||''} required maxLength={200}/></label></>}
    {(action==='password'||action==='create')&&passwordFields}
    {action==='password'&&<p className="resource-note">As sessões abertas serão encerradas. Use a nova senha no próximo acesso.</p>}
    {(action==='profile'||action==='create')&&profileField}
    {action==='details'&&editing.id!==me.id&&<label>Situação<select name="active" defaultValue={String(editing.active)}><option value="true">Ativo</option><option value="false">Bloqueado</option></select></label>}
    {error&&<div className="alert" role="alert">{error}</div>}
    <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>Cancelar</button><button className="primary" disabled={busy}>{busy?'Salvando…':action==='password'?'Alterar senha':action==='profile'?'Salvar perfil':'Salvar usuário'}</button></div>
   </form>
  </section></div>}
  {deleting&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="user-delete-title"><h2 id="user-delete-title">Excluir usuário?</h2><p><strong>{deleting.name}</strong> perderá o acesso. Mensagens, vendas e auditoria continuarão com a autoria preservada.</p>{error&&<div className="alert" role="alert">{error}</div>}<div className="modal-actions"><button className="secondary" disabled={busy} onClick={()=>setDeleting(null)}>Cancelar</button><button className="danger-button" disabled={busy} onClick={remove}>{busy?'Excluindo…':'Excluir usuário'}</button></div></section></div>}
 </>;
}
