import {normalized,requestedSizes,type CatalogProduct} from './commercial-context.js';
export type BarrelPlan={region:string;liters:number;requestedLiters:number;total:number;consultant:string;phone:string;items:{id:string;name:string;liters:number;quantity:number;unitPrice:number}[]};
export const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function planBarrels(catalog:CatalogProduct[],region:string,liters:number):BarrelPlan|null{
 if(!Number.isInteger(liters)||liters<1||liters>2000)return null;
 const groups=new Map<string,CatalogProduct[]>();
 for(const p of catalog){const size=requestedSizes(p.name)[0],phone=(p.consultant_phone||'').replace(/\D/g,'');if(p.region!==region||!p.id||!size||!/^\d{10,15}$/.test(phone)||!p.consultant_name||Number(p.price)<=0)continue;const family=normalized(p.name).replace(/\b\d+\s*(litros?|l)\b/g,'').trim();const key=phone+'|'+family;groups.set(key,[...(groups.get(key)||[]),p]);}
 const candidates:BarrelPlan[]=[];
 for(const unsorted of groups.values()){
  const products=[...unsorted].sort((a,b)=>a.id!.localeCompare(b.id!));
  const max=Math.min(4000,liters+Math.max(...products.map(p=>requestedSizes(p.name)[0]))),dp:({cost:number;counts:number[]}|null)[]=Array(max+1).fill(null);dp[0]={cost:0,counts:products.map(()=>0)};
  for(let n=1;n<=max;n++)for(let i=0;i<products.length;i++){const p=products[i],size=requestedSizes(p.name)[0],prev=dp[n-size];if(!prev)continue;const cost=prev.cost+Math.round(Number(p.price)*100),count=prev.counts.reduce((a,b)=>a+b,0)+1;if(count>40)continue;if(!dp[n]||cost<dp[n]!.cost){const counts=[...prev.counts];counts[i]++;dp[n]={cost,counts};}}
  const target=dp.findIndex((v,n)=>n>=liters&&!!v);if(target<0)continue;const solution=dp[target]!;
  candidates.push({region,requestedLiters:liters,liters:target,total:solution.cost/100,consultant:products[0].consultant_name!,phone:products[0].consultant_phone!.replace(/\D/g,''),items:products.flatMap((p,i)=>solution.counts[i]?[{id:p.id!,name:p.name,liters:requestedSizes(p.name)[0],quantity:solution.counts[i],unitPrice:Number(p.price)}]:[])});
 }
 candidates.sort((a,b)=>a.liters-b.liters||a.total-b.total);return candidates[0]||null;
}
export function planSummary(plan:BarrelPlan){return plan.items.map(p=>p.quantity+' × '+p.name+' ('+money(p.unitPrice)+' cada)').join(' + ')+' — '+plan.liters+' L, total '+money(plan.total)+' em '+plan.region;}
export function samePlan(a:BarrelPlan|undefined,b:BarrelPlan){return !!a&&a.region===b.region&&a.phone===b.phone&&a.consultant===b.consultant&&a.liters===b.liters&&a.requestedLiters===b.requestedLiters&&a.total===b.total&&a.items.length===b.items.length&&a.items.every(x=>b.items.some(y=>x.id===y.id&&x.name===y.name&&x.quantity===y.quantity&&x.unitPrice===y.unitPrice&&x.liters===y.liters));}
export function validPlan(plan:BarrelPlan,catalog:CatalogProduct[]){
 if(!plan.items.length||new Set(plan.items.map(i=>i.id)).size!==plan.items.length||!/^\d{10,15}$/.test(plan.phone))return false;
 let liters=0,cents=0;const families=new Set<string>();
 for(const item of plan.items){const p=catalog.find(p=>p.id===item.id&&p.region===plan.region);if(!p||p.name!==item.name||Number(p.price)!==item.unitPrice||p.consultant_name!==plan.consultant||(p.consultant_phone||'').replace(/\D/g,'')!==plan.phone||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>40||requestedSizes(p.name)[0]!==item.liters)return false;families.add(normalized(p.name).replace(/\b\d+\s*(litros?|l)\b/g,'').trim());liters+=item.liters*item.quantity;cents+=Math.round(item.unitPrice*100)*item.quantity;}
 return families.size===1&&liters===plan.liters&&liters>=plan.requestedLiters&&Math.round(plan.total*100)===cents;
}
