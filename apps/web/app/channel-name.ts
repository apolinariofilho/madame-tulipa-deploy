export const channelName=(name:string|null|undefined='')=>String(name??'').replace(/-[a-f0-9]{10,}$/i,'').replace(/[-_]+/g,' ').trim().replace(/(^|\s)\S/g,letter=>letter.toLocaleUpperCase('pt-BR'));
