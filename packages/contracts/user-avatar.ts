import {isAgentAvatar} from './agent-avatar';
export const USER_AVATAR_PRESETS=['ai','chat','contact','users','security','dashboard','coverage','postsales','settings','backup'] as const;
export function isUserAvatar(value:string){return isAgentAvatar(value)||(value.startsWith('preset:')&&USER_AVATAR_PRESETS.some(name=>'preset:'+name===value));}
