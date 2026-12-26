import Link from 'next/link';
export default function LegalDocument({title,children}:{title:string;children:React.ReactNode}){
 return <main className="legal-page"><header><Link href="/" aria-label="Voltar ao sistema"><img src="/madame-tulipa-logo.webp" alt="Madame Tulipa" width="116" height="36"/></Link><Link href="/">Voltar ao sistema ↗</Link></header><article><p className="legal-eyebrow">Madame Tulipa · Transparência</p><h1>{title}</h1><p className="legal-updated">Versão de 20 de dezembro de 2026</p>{children}</article><footer><Link href="/privacidade">Política de Privacidade</Link><Link href="/termos">Termos de Uso</Link><Link href="/seguranca">Segurança</Link></footer></main>;
}
