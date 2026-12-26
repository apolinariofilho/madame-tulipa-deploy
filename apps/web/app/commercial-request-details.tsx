'use client';
import React from 'react';
type Row=Record<string,any>;
const money=(value:number|string)=>Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function Field({label,value}:{label:string;value?:string}){return <div className={'request-field'+(!value?' is-pending':'')}><dt>{label}</dt><dd>{value||'Não informado'}</dd></div>;}
export default function CommercialRequestDetails({request:r,phone}:{request:Row;phone:string}){
 const d=r.data||{},p=d.plan,review=d.review;
 const state:Record<string,string>={accepted:'Encaminhado ao representante',uncertain:'Envio em verificação',pending:'Aguardando envio',cancelled:'Encaminhamento cancelado'};
 const legacyDate=String(d.date||'').startsWith('Horário relatado:');
 const eventDate=legacyDate?'Dia a confirmar':d.date;
 const eventTime=legacyDate?String(d.date).match(/\d{1,2}:\d{2}/)?.[0]:undefined;
 const map=d.eventLocation&&!String(d.eventLocation).startsWith('Pendente')?String(d.eventLocation):'';
 const mapUrl=map?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(map):null;
 return <article className="request-detail"><header className="request-detail-heading"><div><strong>{review?'Avaliação de atendimento':p?p.liters+' L · '+money(p.total):'Solicitação comercial'}</strong><span>{p?.region||review?.location||'Região não informada'}</span></div><span className={'request-status '+(r.dispatch_state==='accepted'?'is-sent':'')}>{state[r.dispatch_state]||'Em negociação'}</span></header>
 <section className="request-detail-section"><h4>Cliente</h4><dl className="request-fields"><Field label="Nome completo" value={d.name}/><Field label="WhatsApp" value={phone}/><Field label="CPF" value={d.cpf}/><Field label="Endereço residencial" value={d.homeAddress}/></dl></section>
 <section className="request-detail-section"><h4>Evento</h4><dl className="request-fields"><Field label="Tipo de evento" value={d.eventType}/><Field label="Data e início do evento" value={eventDate}/>{eventTime&&<Field label="Horário relatado" value={eventTime}/>}<Field label="Endereço do evento" value={d.address}/><div className={'request-field'+(!map?' is-pending':'')}><dt>Localização no mapa</dt><dd>{mapUrl?<a href={mapUrl} target="_blank" rel="noreferrer">Ver localização ↗</a>:d.eventLocationDeferred||String(d.eventLocation||'').startsWith('Pendente')?'Cliente enviará depois':'Não informada'}</dd></div></dl></section>
 {p&&<section className="request-detail-section"><h4>Pedido</h4><div className="request-products">{p.items?.map((item:Row,index:number)=><div key={index}><span>{item.quantity} × {item.name}<small>{money(item.unitPrice)} por barril</small></span><strong>{money(item.quantity*item.unitPrice)}</strong></div>)}</div><dl className="request-fields"><Field label="Volume total" value={p.liters+' L'}/><Field label="Valor total" value={money(p.total)}/><Field label="Forma de pagamento preferida" value={d.paymentPreference}/><Field label="Situação do pagamento" value="Não confirmada"/></dl></section>}
 {d.loanRequest&&<section className="request-detail-section"><h4>Comodato solicitado</h4><dl className="request-fields"><Field label="Solicitação do cliente" value={d.loanRequest}/>{d.loanLiters&&<Field label="Volume extra em comodato" value={d.loanLiters+' L'}/>}</dl></section>}
 <section className="request-detail-section"><h4>Entrega e responsáveis</h4><dl className="request-fields"><Field label="Data da entrega" value={d.deliveryDate}/><Field label="Horário da entrega / instalação" value={d.deliveryTime}/><Field label="Contato do cliente no local" value={d.siteContactName}/><Field label="WhatsApp do contato no local" value={d.siteContactPhone}/><Field label="Representante" value={p?.consultant}/><Field label="WhatsApp do representante" value={p?.phone}/><Field label="Responsável pela instalação · equipe" value={d.installationResponsible||'A definir pelo representante'}/><Field label="Responsável pela retirada · equipe" value={d.removalResponsible||'A definir pelo representante'}/></dl></section>
 <footer className="request-detail-footer">{r.created_at&&<span>Registrado em {new Date(r.created_at).toLocaleString('pt-BR')}</span>}<span>Encaminhamento não confirma reserva, entrega ou pagamento.</span></footer></article>;
}

