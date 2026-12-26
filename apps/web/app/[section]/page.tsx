import Page from '../page';
import {notFound} from 'next/navigation';
const sections=['dashboard','agentes','crm','contatos','chat','conexoes','usuarios','configuracoes'];
export const dynamicParams=false;
export function generateStaticParams(){return ['dashboard','agentes','crm','contatos','chat','conexoes','usuarios','configuracoes'].map(section=>({section}));}
export default async function SectionPage({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!sections.includes(section))notFound();return <Page/>;}
