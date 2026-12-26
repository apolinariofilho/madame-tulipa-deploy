export const AGENT_AVATAR_SIZE=256;
export const AGENT_AVATAR_MAX_BYTES=96*1024;
export const AGENT_AVATAR_DATA_URL_LIMIT=Math.ceil(AGENT_AVATAR_MAX_BYTES/3)*4+32;
export const AGENT_PHOTO_MAX_FILE_BYTES=5*1024*1024;
export function isAgentAvatar(value:string){
 return value===''||(value.length<=AGENT_AVATAR_DATA_URL_LIMIT&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value));
}
