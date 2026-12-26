import {createReadStream,createWriteStream} from 'node:fs';
import {stat,unlink} from 'node:fs/promises';

type ZipEntry={name:string;path?:string;data?:Buffer};
type EntryInfo={name:Buffer;size:number;crc:number;offset:number;time:number;date:number};

const crcTable=Uint32Array.from({length:256},(_,value)=>{let c=value;for(let bit=0;bit<8;bit++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crcUpdate(crc:number,data:Buffer){for(const byte of data)crc=crcTable[(crc^byte)&0xff]^(crc>>>8);return crc>>>0;}
function dosDateTime(value:Date){const year=Math.max(1980,value.getFullYear()),date=((year-1980)<<9)|((value.getMonth()+1)<<5)|value.getDate(),time=(value.getHours()<<11)|(value.getMinutes()<<5)|(value.getSeconds()>>1);return {date,time};}
async function fileInfo(entry:ZipEntry){
 if(entry.data){let crc=crcUpdate(0xffffffff,entry.data);return {size:entry.data.length,crc:(crc^0xffffffff)>>>0,date:dosDateTime(new Date())};}
 if(!entry.path)throw new Error('ZIP_ENTRY_SOURCE_MISSING');const info=await stat(entry.path);let length=0,crc=0xffffffff;
 for await(const chunk of createReadStream(entry.path)){const data=Buffer.from(chunk);length+=data.length;crc=crcUpdate(crc,data);}
 if(length!==info.size||length>0xffffffff)throw new Error('ZIP_ENTRY_SIZE_INVALID');return {size:length,crc:(crc^0xffffffff)>>>0,date:dosDateTime(info.mtime)};
}
function localHeader(entry:EntryInfo){const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50,0);header.writeUInt16LE(20,4);header.writeUInt16LE(0x0800,6);header.writeUInt16LE(0,8);header.writeUInt16LE(entry.time,10);header.writeUInt16LE(entry.date,12);header.writeUInt32LE(entry.crc,14);header.writeUInt32LE(entry.size,18);header.writeUInt32LE(entry.size,22);header.writeUInt16LE(entry.name.length,26);header.writeUInt16LE(0,28);return Buffer.concat([header,entry.name]);}
function centralHeader(entry:EntryInfo){const header=Buffer.alloc(46);header.writeUInt32LE(0x02014b50,0);header.writeUInt16LE(20,4);header.writeUInt16LE(20,6);header.writeUInt16LE(0x0800,8);header.writeUInt16LE(0,10);header.writeUInt16LE(entry.time,12);header.writeUInt16LE(entry.date,14);header.writeUInt32LE(entry.crc,16);header.writeUInt32LE(entry.size,20);header.writeUInt32LE(entry.size,24);header.writeUInt16LE(entry.name.length,28);header.writeUInt16LE(0,30);header.writeUInt16LE(0,32);header.writeUInt16LE(0,34);header.writeUInt16LE(0,36);header.writeUInt32LE(0,38);header.writeUInt32LE(entry.offset,42);return Buffer.concat([header,entry.name]);}
function endRecord(count:number,size:number,offset:number){const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(0,4);end.writeUInt16LE(0,6);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);end.writeUInt16LE(0,20);return end;}
async function write(output:NodeJS.WritableStream,data:Buffer){await new Promise<void>((resolve,reject)=>output.write(data,(error?:Error|null)=>error?reject(error):resolve()));}

export async function createZipArchive(destination:string,entries:ZipEntry[]){
 const output=createWriteStream(destination,{flags:'wx',mode:0o600});let offset=0;const directory:Buffer[]=[];
 try{
  for(const item of entries){const info=await fileInfo(item),entry:EntryInfo={name:Buffer.from(item.name,'utf8'),size:info.size,crc:info.crc,offset,time:info.date.time,date:info.date.date};if(entry.name.length>0xffff)throw new Error('ZIP_ENTRY_NAME_INVALID');
   const local=localHeader(entry);await write(output,local);offset+=local.length;
   if(item.data){await write(output,item.data);offset+=item.data.length;}else if(item.path){let streamed=0,streamCrc=0xffffffff;for await(const chunk of createReadStream(item.path)){const data=Buffer.from(chunk);streamed+=data.length;streamCrc=crcUpdate(streamCrc,data);await write(output,data);offset+=data.length;}if(streamed!==entry.size||((streamCrc^0xffffffff)>>>0)!==entry.crc)throw new Error('ZIP_ENTRY_CHANGED');}
   directory.push(centralHeader(entry));
  }
  const directoryOffset=offset;for(const record of directory){await write(output,record);offset+=record.length;}const directorySize=offset-directoryOffset;await write(output,endRecord(directory.length,directorySize,directoryOffset));
  await new Promise<void>((resolve,reject)=>{output.once('error',reject);output.once('finish',resolve);output.end();});
 }catch(error){output.destroy();await unlink(destination).catch(()=>{});throw error;}
}
