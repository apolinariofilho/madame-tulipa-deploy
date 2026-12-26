import {normalized} from './commercial-context.js';
export function isLoanRequest(text:string){return /\b(?:a\s*)?comodato\b/.test(normalized(text));}
export function loanLiters(text:string){const match=normalized(text).match(/\b(\d{1,3})\s*(?:l(?:itros?)?\s*)?(?:(?:a|em)\s*)?comodato\b/);return match&&Number(match[1])>0?Number(match[1]):undefined;}
