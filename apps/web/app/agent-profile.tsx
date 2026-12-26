'use client';
import {useEffect,useRef,useState} from 'react';
import ModuleMark from './module-mark';
import {AGENT_AVATAR_MAX_BYTES,AGENT_AVATAR_SIZE,AGENT_PHOTO_MAX_FILE_BYTES,isAgentAvatar} from '../../../packages/contracts/agent-avatar';

export function CameraIcon(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/></svg>}
function Robot(){return <ModuleMark name="ai" size={30}/>;}
export function AgentAvatar({photo,name,large=false}:{photo?:string;name:string;large?:boolean}){
 const [broken,setBroken]=useState(false);
 useEffect(()=>setBroken(false),[photo]);
 const visible=photo&&isAgentAvatar(photo)&&!broken;
 return <span className={'agent-avatar'+(large?' large':'')}>{visible?<img src={photo} alt={'Foto de '+name} width={AGENT_AVATAR_SIZE} height={AGENT_AVATAR_SIZE} decoding="async" onError={()=>setBroken(true)}/>:<Robot/>}</span>;
}

export async function prepareAgentPhoto(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Escolha uma foto JPG, PNG ou WebP.');
 if(file.size>AGENT_PHOTO_MAX_FILE_BYTES)throw Error('Escolha uma foto de até 5 MB.');
 let image:ImageBitmap;
 try{image=await createImageBitmap(file);}catch{throw Error('Não foi possível abrir essa foto. Escolha outra imagem.');}
 try{
  if(!image.width||!image.height||image.width*image.height>32000000)throw Error('Essa foto é muito grande. Escolha uma imagem menor.');
  const canvas=document.createElement('canvas');canvas.width=canvas.height=AGENT_AVATAR_SIZE;
  const context=canvas.getContext('2d');if(!context)throw Error('Não foi possível preparar a foto neste navegador.');
  const side=Math.min(image.width,image.height);
  context.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,AGENT_AVATAR_SIZE,AGENT_AVATAR_SIZE);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.85));
  if(!blob||blob.size>AGENT_AVATAR_MAX_BYTES)throw Error('Não foi possível reduzir a foto. Escolha outra imagem.');
  return await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Não foi possível ler a foto.'));reader.readAsDataURL(blob);});
 }finally{image.close();}
}

export function AgentPhoto({name,photo,disabled,onPhoto,onRemove}:{name:string;photo?:string;disabled:boolean;onPhoto:(file:File)=>void;onRemove:()=>void}){
 const input=useRef<HTMLInputElement>(null);
 return <div className="agent-profile-photo agent-sidebar-avatar"><button type="button" className="agent-photo-button agent-sidebar-photo" title="Alterar foto da IA" aria-label="Alterar foto da IA" disabled={disabled} onClick={()=>input.current?.click()}><AgentAvatar photo={photo} name={name} large/><span className="agent-photo-camera"><CameraIcon/></span></button><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Escolher foto da IA" hidden disabled={disabled} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)onPhoto(file);}}/>{photo&&<div className="agent-photo-actions"><button type="button" className="icon-button" disabled={disabled} title="Remover foto" aria-label="Remover foto da IA" onClick={onRemove}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7"/></svg></button></div>}</div>;
}
export default function AgentProfile({name,disabled,onNameChange}:{name:string;disabled:boolean;onNameChange:(value:string)=>void}){
 return <div className="agent-profile-identity"><label className="agent-field">Nome da IA<input maxLength={80} minLength={2} disabled={disabled} value={name} placeholder="Como sua IA se chama?" onChange={event=>onNameChange(event.target.value)}/></label></div>;
}
