// MIT © 2027 AiDeNier
// Optional tracks for the hosted demo. Missing, late or damaged data
// leaves the original solver in charge for that entire release.
const fallLibrary=(()=>{
 const assets={
 "tape0":[
  "fall-tape0-3229d29a07.bin",
  1902977,
  "3229d29a07beaedf0deea0ad6c3a50ccecb6be23a818be877df40bab7589319d",
  5614388
 ],
 "tape1":[
  "fall-tape1-392ead305c.bin",
  1920080,
  "392ead305c5b22d44c2eb7dbf2dbbd1a175e6f16134c557db6477da5c768067d",
  5545444
 ],
 "neck0":[
  "fall-neck0-22125ffc21.bin",
  1631422,
  "22125ffc212c6b053a664f4ccbc3700f90af8d0cfad161229a7d9041bc09b800",
  5236244
 ],
 "neck1":[
  "fall-neck1-9ddf657ce0.bin",
  1662055,
  "9ddf657ce0fd43e1f9c478a6aafe531926b3a176e4073ba315ba04fc663bfcc0",
  5103992
 ],
 "left0":[
  "fall-left0-bb578dd7b5.bin",
  837316,
  "bb578dd7b52503447063da11ae9ce239c0825c226bd71ae60686b8ca6ed81861",
  2610136
 ],
 "left1":[
  "fall-left1-5b9d0d0033.bin",
  841929,
  "5b9d0d0033ddd860640cb800f27f4d72642c24481e57a6e320fa6d6ecba36f59",
  2610632
 ],
 "right0":[
  "fall-right0-550ac977a2.bin",
  818865,
  "550ac977a238d3e53c4ef282c9d3a65e130477a72484c2f7f18bf88eafb543fd",
  2491824
 ],
 "right1":[
  "fall-right1-8e05273a88.bin",
  807285,
  "8e05273a88e5e418cd6544861a97eada09fc2aea7c57772ec15a4af43c0de1b4",
  2492344
 ]
};
 const opposite={neck:'tape',tape:'neck',left:'right',right:'left'};
 const ready=new Map(),requests=new Map();
 function decode(buffer){
  const [magic,frames,count,special,fabric,tape,lining,scale]=new Uint32Array(buffer,0,8);
  if(magic!==0x31534446||scale!==16384||frames<2||frames>240)throw Error('Track header');
  let offset=32;
  function read(Type,n){
   const a=new Type(buffer,offset,n);offset+=a.byteLength;return a
  }
  const points=read(Float32Array,count*3*frames);
  const axes=read(Float32Array,special*6*frames);
  const mask=read(Uint8Array,tape);
  // Reconstruct the signed 16-bit deltas in place. The two byte planes
  // are separate in the file to improve compression.
  function words(n){
   const lo=read(Uint8Array,n),hi=read(Uint8Array,n),out=new Int16Array(n);
   for(let i=0;i<n;i++)out[i]=lo[i]|hi[i]<<8;
   return out
  }
  const width=3*tape,cord=words(width*frames);
  for(let i=width;i<cord.length;i++)cord[i]+=cord[i-width];
  for(let i=0;i<cord.length;i+=width)for(let j=i+3;j<i+width;j++)cord[j]+=cord[j-3];
  function corrections(size){
   const list=[];
   for(let f=0;f<frames;f++){
    const n=read(Uint32Array,1)[0],data=words(n*4);
    let j=0;
    for(let i=0;i<n;i++){
     j+=data[i]&65535;
     if(j>=size)throw Error('Track vertex');
     data[i]=j
    }
    list.push(data)
   }
   return list
  }
  const contact=[corrections(fabric),null,corrections(lining)];
  if(offset!==buffer.byteLength)throw Error('Track length');
  return {frames,count,special,sizes:[fabric,tape,lining],scale,points:points.slice(),axes:axes.slice(),mask:mask.slice(),cord,contact}
 }
 async function load(key,signal){
  const [path,size,expected,rawSize]=assets[key];
  const res=await fetch('assets/'+path,{credentials:'omit',signal});
  if(!res.ok)throw Error('Unavailable track');
  const bytes=await res.arrayBuffer();
  if(bytes.byteLength!==size)throw Error('Incomplete track');
  if(globalThis.crypto?.subtle){
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
   if(Array.from(digest,q=>q.toString(16).padStart(2,'0')).join('')!==expected)throw Error('Invalid track')
  }
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data=await new Response(stream).arrayBuffer();
  if(signal.aborted||data.byteLength!==rawSize)throw Error('Incomplete track');
  return decode(data)
 }
 function discard(key){
  ready.delete(key);
  const old=requests.get(key);
  if(old){requests.delete(key);old.abort()}
 }
 function warm(tag){
  if(location.protocol==='file:')return;
  for(const hand of [0,1]){
   const key=tag+hand;
   if(!assets[key]||ready.has(key)||requests.has(key))continue;
   const job=new AbortController();requests.set(key,job);
   load(key,job.signal).then(track=>{
    if(!job.signal.aborted)ready.set(key,track)
   }).catch(()=>{}).finally(()=>{if(requests.get(key)===job)requests.delete(key)})
  }
 }
 function take(tag,hand){
  const track=ready.get(tag+hand);
  for(const k of [tag,opposite[tag]])for(const n of [0,1])discard(k+n);
  return track
 }
 function clear(){for(const k of Object.keys(assets))discard(k)}
 return {warm,take,opposite,clear}
})();
