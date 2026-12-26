'use client';
import {useEffect,useState} from 'react';
import BrandLogo from './brand-logo';
export default function ContactAvatar({id,name,className='',channel}:{id?:string;name:string;className?:string;channel?:string}){
 const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[id]);
 const whatsapp=channel?.toLowerCase()==='whatsapp';
 return <span className={'avatar contact-avatar '+className+(whatsapp?' has-channel':'')} aria-label={name}>{name.slice(0,2).toUpperCase()}{id&&!failed&&<img className="contact-avatar-photo" src={'/api/contacts/'+encodeURIComponent(id)+'/avatar'} alt="" loading="lazy" onError={()=>setFailed(true)}/ >}{whatsapp&&<span className="contact-channel-badge" title="WhatsApp" aria-label="Canal: WhatsApp"><BrandLogo name="whatsapp" size={12}/></span>}</span>;
}
