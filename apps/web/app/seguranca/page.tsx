import type {Metadata} from 'next';
import LegalDocument from '../legal-document';
export const metadata:Metadata={title:'Segurança · Madame Tulipa'};
export default function Security(){return <LegalDocument title="Segurança e acesso">
 <p>As proteções de acesso funcionam no servidor. Ocultar um botão não concede nem revoga permissão.</p>
 <h2>Proteção de contas</h2><p>Senhas são armazenadas como hashes, e não como texto recuperável. Sessões têm prazo de expiração, cookie inacessível ao JavaScript e proteção contra solicitações forjadas. Tentativas de login e requisições têm limites para reduzir abuso.</p>
 <h2>Dados e integrações</h2><p>As chaves das integrações ficam no servidor. O acesso às ações exige autenticação e permissões verificadas na API. A operação pública deve utilizar HTTPS; o acesso local no seu computador pode utilizar HTTP em localhost.</p>
 <h2>Ações de segurança</h2><p>Administradores podem consultar bloqueios no painel de segurança e encerrar suas outras sessões. Se suspeitar de acesso indevido, use esse recurso, altere sua senha em Usuários e avise o administrador.</p>
 <a className="primary legal-security-action" href="/configuracoes?modulo=security">Abrir painel de segurança ↗</a>
 <h2>Privacidade do dispositivo</h2><p>O sistema não ativa câmera ou microfone em segundo plano. O navegador solicita sua autorização quando você escolhe um recurso que depende deles.</p>
 </LegalDocument>;}
