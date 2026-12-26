import {headers} from 'next/headers';
import type {Metadata} from 'next';
import './style.css';
export const metadata:Metadata={title:'Madame Tulipa · Gestão comercial',description:'CRM, atendimento e conversas em um só lugar.'};
export default async function Layout({children}:{children:React.ReactNode}){await headers();return <html lang="pt-BR"><body>{children}</body></html>;}
