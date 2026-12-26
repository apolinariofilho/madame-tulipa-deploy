import {representativeLanguage} from '../../packages/contracts/commercial-language.js';
import {normalized,requestedSizes,type CatalogProduct} from './commercial-context.js';
export type PriceToken={token:string;description:string;text:string;amount:number};
export function approvedPrices(catalog:CatalogProduct[]):PriceToken[]{
 const result:PriceToken[]=[];
 const add=(description:string,value:number)=>result.push({token:'{{PRECO_'+(result.length+1)+'}}',description,amount:Math.round(value*100)/100,text:value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})});
 for(const p of catalog.filter(p=>Number.isFinite(Number(p.price))&&Number(p.price)>0))for(let n=1;n<=10;n++)add(n+' × '+p.name+'; '+(requestedSizes(p.name)[0]||0)*n+' L; região '+p.region+'; representante '+p.consultant_name,Number(p.price)*n);
 for(let i=0;i<catalog.length;i++)for(let j=i+1;j<catalog.length;j++){const a=catalog[i],b=catalog[j];if(a.region!==b.region||a.consultant_phone!==b.consultant_phone||a.consultant_name!==b.consultant_name)continue;const family=(p:CatalogProduct)=>normalized(p.name).replace(/\b\d+\s*(litros?|l)\b/g,'');if(family(a)!==family(b))continue;add('1 × '+a.name+' + 1 × '+b.name+'; região '+a.region+'; representante '+a.consultant_name,Number(a.price)+Number(b.price));}
 return result;
}
export function priceInstructions(catalog:CatalogProduct[]){return '\nCOTAÇÕES CALCULADAS PELO SERVIDOR: '+JSON.stringify(approvedPrices(catalog).map(p=>({marcador:p.token,oferta:p.description,totalParaComparacao:p.amount})))+'. Para apresentar preço, use exatamente o marcador correspondente à oferta, sem escrever números monetários, símbolo de moeda ou valores por extenso. O servidor substitui o marcador pelo valor vigente. Informe a oferta e seu marcador juntos; não pergunte se o cliente quer saber o preço. Não misture marcadores de ofertas diferentes nem invente marcador. Se precisar de composição não listada, apresente os preços unitários disponíveis sem inventar total.';}
export function validatedAssistantReply(text:string,prices:PriceToken[]=[]){
 const reject=()=>({blocked:true,text:'[ENCAMINHAR_HUMANO]'});
 if(/R\s*\$|\b(?:BRL|USD|EUR)\b|\b(?:reais|d[oó]lares|euros)\b/i.test(text))return reject();
 let invalid=false;
 const rendered=text.replace(/\{\{PRECO_[^}]*\}\}/g,token=>{const price=prices.find(p=>p.token===token);if(!price){invalid=true;return token;}return price.text;});
 if(invalid||/\{\{PRECO|PRECO_\d/.test(rendered))return reject();
 return {blocked:false,text:representativeLanguage(rendered)};
}
