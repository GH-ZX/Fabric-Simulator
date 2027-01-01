// MIT © 2027 AiDeNier
// Optional tracks for the hosted demo. Missing, late or damaged data
// leaves the original solver in charge for that entire release.
const fallLibrary=(()=>{
 const assets={
 "tape0":[
  "fall-tape0-f4bcf4c6e6.bin",
  1891571,
  "f4bcf4c6e64c8475a1da4709cf74e6f5cd3db79adba2c2ae7e6a7d02e891893c",
  5543956
 ],
 "tape1":[
  "fall-tape1-3742335fd0.bin",
  1906287,
  "3742335fd06425f8b759e234ad1f07c9977dd540550fa3749a7ee9d752493386",
  5543396
 ],
 "neck0":[
  "fall-neck0-2fe1e43315.bin",
  1631211,
  "2fe1e4331573d2b3eda4a25cec850e43c83135984035391a76635813db802298",
  5235564
 ],
 "neck1":[
  "fall-neck1-1b5182378d.bin",
  1658025,
  "1b5182378db6214089949b5fe29ae35ca5fafcc59b526c6a0376016d3fc80bc1",
  5107280
 ],
 "left0":[
  "fall-left0-fdb97d4ca0.bin",
  833805,
  "fdb97d4ca07f55fddbea2f7db3592a83577b1969bdbf2765f5a022c5cf51e19b",
  2610136
 ],
 "left1":[
  "fall-left1-b456a06bf2.bin",
  838590,
  "b456a06bf2021804d90c2f1af7f487ac71d88ee8e97387519390feb0c0ead3ee",
  2610632
 ],
 "right0":[
  "fall-right0-e25d05b762.bin",
  817193,
  "e25d05b762d8a725e2b12b754281781dd6442e4615ad743b08f974e841bfc74a",
  2491824
 ],
 "right1":[
  "fall-right1-5d5fcc0f58.bin",
  804767,
  "5d5fcc0f588be058998b9589c8552461491fb21c79163f9b13099acf27b47355",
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
