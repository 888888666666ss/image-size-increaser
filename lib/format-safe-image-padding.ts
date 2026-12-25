/** Preserve encoded pixel data; grow via valid container records, never trailing filler. */
export const MAX_OUTPUT_BYTES = 100_000_000;
export class PaddingConstraintError extends Error {}
const crcTable = Uint32Array.from({length:256},(_,n)=>{
 let c=n; for(let i=0;i<8;i++) c=(c&1)?0xedb88320^(c>>>1):c>>>1; return c>>>0;
});
function crc32(bytes:Uint8Array):number {
 let c=0xffffffff;
 for(const b of bytes) c=crcTable[(c^b)&255]^(c>>>8);
 return (c^0xffffffff)>>>0;
}
const fail=(message:string):never=>{throw new PaddingConstraintError(message)};
const starts=(b:Uint8Array, values:number[], at=0)=>values.every((v,i)=>b[at+i]===v);
const pngSig=[137,80,78,71,13,10,26,10], pngEnd=[0,0,0,0,73,69,78,68,174,66,96,130];
const encoder=new TextEncoder();
function validateContainer(source:Uint8Array,mime:string) {
 const n=source.length;
 if(mime==="image/jpeg") {
   if(n<4||!starts(source,[255,216])||!starts(source,[255,217],n-2)) fail("The JPEG is not a complete image container. Try an original JPEG without trailing data.");
 } else if(mime==="image/png") {
   if(n<45||!starts(source,pngSig)||!starts(source,[0,0,0,13,73,72,68,82],8)||!starts(source,pngEnd,n-12)) fail("The PNG is not a complete image container. Try an original PNG without trailing data.");
 } else if(mime==="image/webp") {
   if(n<20||!starts(source,[82,73,70,70])||!starts(source,[87,69,66,80],8)) fail("The WebP container is invalid.");
   const dv=new DataView(source.buffer,source.byteOffset,n);
   if(n%2!==0||dv.getUint32(4,true)+8!==n) fail("The WebP RIFF length does not match the file. Try an original WebP.");
   let pos=12;
   while(pos<n) {
     if(pos+8>n) fail("The WebP chunk header is incomplete.");
     const len=dv.getUint32(pos+4,true), next=pos+8+len+(len%2);
     if(next>n) fail("The WebP chunk length is invalid.");
     pos=next;
   }
 } else fail("Unsupported image format.");
}
export function choosePaddingTarget(sourceBytes:number,mime:string,low:number,high:number):number {
 if(!Number.isSafeInteger(low)||!Number.isSafeInteger(high)||low<1||high<low||high>MAX_OUTPUT_BYTES) fail("Choose a valid target or range up to 100 MB.");
 if(sourceBytes>high) fail("The source exceeds the requested maximum. Choose a smaller image or use a compressor.");
 if(sourceBytes>=low) return sourceBytes;
 const minGap=mime==="image/jpeg"?4:mime==="image/png"?12:8;
 let target=Math.max(low,sourceBytes+minGap);
 if(mime==="image/webp" && target%2) target++;
 if(target>high) fail("This exact byte count cannot be represented by an intact image container. Choose a slightly larger target or a wider range.");
 return target;
}
function jpegInsertOffset(source:Uint8Array) {
 // Keep JFIF/Exif application headers directly after SOI; add comments before
 // the first non-APP segment. A decoder skips comments and sees original scan.
 let pos=2;
 while(pos+4<=source.length && source[pos]===255 && source[pos+1]>=224 && source[pos+1]<=239) {
   const len=(source[pos+2]<<8)|source[pos+3];
   if(len<2||pos+2+len>source.length-2) fail("The JPEG application segment is invalid.");
   pos+=2+len;
 }
 return pos;
}
export function padImageBytes(source:Uint8Array,mime:string,low:number,high=low):Uint8Array<ArrayBuffer> {
 validateContainer(source,mime);
 const target=choosePaddingTarget(source.length,mime,low,high);
 const gap=target-source.length, out=new Uint8Array(target);
 if(!gap){out.set(source); return out;}
 if(mime==="image/jpeg"){
   const at=jpegInsertOffset(source);out.set(source.subarray(0,at));
   let pos=at, remaining=gap;
   while(remaining){
     let size=Math.min(65537,remaining);
     if(remaining-size>0&&remaining-size<4) size-=4-(remaining-size);
     out.set([255,254,(size-2)>>>8,(size-2)&255],pos);
     out.fill(32,pos+4,pos+size);
     pos+=size;remaining-=size;
   }
   out.set(source.subarray(at),pos);
 } else if(mime==="image/png"){
   // A private, ancillary, safe-to-copy PNG chunk with a valid CRC.
   const at=source.length-12, payload=gap-12;
   out.set(source.subarray(0,at));
   const view=new DataView(out.buffer);
   view.setUint32(at,payload);
   out.set(encoder.encode("paDd"),at+4);
   view.setUint32(at+8+payload,crc32(out.subarray(at+4,at+8+payload)));
   out.set(source.subarray(at),at+gap);
 } else {
   // RIFF chunks require an even boundary. Append an unknown JUNK chunk
   // whose declared even payload exactly fills the increase.
   out.set(source);
   const view=new DataView(out.buffer);view.setUint32(4,target-8,true);
   out.set(encoder.encode("JUNK"),source.length);
   view.setUint32(source.length+4,gap-8,true);
 }
 return out;
}
