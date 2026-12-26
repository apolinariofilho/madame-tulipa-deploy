'use client';
import {useCallback} from 'react';
import {useReportWebVitals} from 'next/web-vitals';
export default function WebVitals({api}:{api:(path:string,method?:string,body?:unknown)=>Promise<any>}){const report=useCallback((metric:{name:string;value:number;rating:string})=>{if(!['LCP','INP','CLS','FCP','TTFB'].includes(metric.name))return;const path=window.location.pathname;void api('/telemetry/vitals','POST',{name:metric.name,value:metric.value,rating:metric.rating,path}).catch(()=>{});},[api]);useReportWebVitals(report);return null;}
