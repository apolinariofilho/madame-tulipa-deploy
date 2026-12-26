'use client';
import {useEffect,useRef} from 'react';

/** Decorative motion only: no transforms on content, controls or dialogs. */
export default function InterfaceAtmosphere(){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointer=window.matchMedia('(pointer: fine)');
  let frame=0,x=0,y=0;
  const paint=()=>{frame=0;const node=root.current;if(!node)return;node.style.setProperty('--ambient-x',motion.matches?'0px':x+'px');node.style.setProperty('--ambient-y',motion.matches?'0px':(y+Math.min(window.scrollY*.025,24))+'px');};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint);};
  const move=(event:PointerEvent)=>{if(motion.matches||!pointer.matches)return;x=(event.clientX/window.innerWidth-.5)*16;y=(event.clientY/window.innerHeight-.5)*12;schedule();};
  const reset=()=>{x=0;y=0;schedule();};
  const scroll=()=>{if(!motion.matches)schedule();};
  window.addEventListener('pointermove',move,{passive:true});window.addEventListener('scroll',scroll,{passive:true});window.addEventListener('blur',reset);motion.addEventListener('change',reset);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);window.removeEventListener('scroll',scroll);window.removeEventListener('blur',reset);motion.removeEventListener('change',reset);};
 },[]);
 return <div className="interface-atmosphere" aria-hidden="true" ref={root}><span/><span/></div>;
}
