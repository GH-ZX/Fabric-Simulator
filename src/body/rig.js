// MIT © 2027 AiDeNier and contributors
// Named joint angles → one rotation per joint. The rules come from human-muscle-rig
// (viewer/src/engine/rig.ts, MIT © 2026 Robin Neubauer): raised arms carry the shoulder
// girdle, in-between joints soften the bend, and riders keep crossing muscles straight.
function makeRig(meta){
 const T=Body3D,V=a=>new T.Vector3(...a),rad=Math.PI/180;
 const index=new Map(meta.joints.map((j,i)=>[j.name,i]));
 const joints=meta.joints.map(j=>({
  name:j.name,parent:j.parent===null?-1:index.get(j.parent),position:V(j.position),
  dof:Object.entries(j.dof).map(([k,a])=>[k,V(a).normalize()]),limits:j.limits||{},
  ease:j.ease&&{of:index.get(j.ease.of),share:j.ease.share},keeps:j.keeps===undefined?-1:index.get(j.keeps)
 }));
 const tmp=new T.Quaternion(),still=new T.Quaternion();
 const rhythm=meta.drivers.shoulder_rhythm;
 const arms=['_r','_l'].map(side=>{
  const arm=index.get('upper_arm'+side);
  return {arm,bone:joints[index.get('forearm'+side)].position.clone().sub(joints[arm].position).normalize(),
   girdle:['girdle','shoulder','acromion','scapula'].map(n=>index.get(n+side)),
   turns:Object.entries(rhythm.split).map(([k,part])=>{const [n,d]=k.split('.');return {joint:index.get(n+side),d,part}})};
 });
 function compose(i,angles,out=new T.Quaternion()){
  out.identity();
  for(const [k,axis] of joints[i].dof){
   let a=angles?.[k];if(!a)continue;
   const lim=joints[i].limits[k]?.limit;if(lim)a=Math.min(lim[1],Math.max(lim[0],a));
   out.multiply(tmp.setFromAxisAngle(axis,a*rad));
  }
  return out;
 }
 const step=(x)=>Math.min(rhythm.limit,Math.max(0,(x-rhythm.from)*rhythm.share));
 function between(q,a,b){
  const out=new T.Quaternion(),down=[];
  while(a!==b){if(a>b){out.multiply(tmp.copy(q[a]).invert());a=joints[a].parent}else{down.push(b);b=joints[b].parent}}
  for(const j of down.reverse())out.multiply(q[j]);
  return out;
 }
 function solve(angles){
  const q=joints.map((j,i)=>compose(i,angles[j.name]));
  for(const {arm,bone,girdle,turns} of arms){
   const d=bone.clone().applyQuaternion(q[arm]);
   const lift=Math.acos(Math.min(1,Math.max(-1,bone.dot(d))))/rad,back=Math.asin(Math.min(1,Math.max(0,-d.z)))/rad;
   const turn=step(lift)-2*step(back);
   for(const {joint,d:k,part} of turns)compose(joint,{...angles[joints[joint].name],[k]:turn*part},q[joint]);
   const carried=girdle.reduce((c,j)=>c.multiply(q[j]),new T.Quaternion());
   q[arm].premultiply(carried.invert());
  }
  for(const f of meta.drivers.follow)for(const [side,flip] of [['_r',1],['_l',-1]]){
   const joint=index.get(f.joint+side),point=new T.Vector3(f.point[0]*flip,f.point[1],f.point[2]),moved=point.clone();
   for(let j=index.get(f.of+side);j!==joints[joint].parent;j=joints[j].parent)moved.sub(joints[j].position).applyQuaternion(q[j]).add(joints[j].position);
   const o=joints[joint].position;
   q[joint].setFromUnitVectors(point.sub(o).normalize(),moved.sub(o).normalize());
  }
  joints.forEach((j,i)=>{if(j.ease)q[i].slerpQuaternions(still,q[j.ease.of],j.ease.share)});
  joints.forEach((j,i)=>{if(j.keeps>=0)q[i].copy(between(q,j.parent,j.keeps))});
  return q;
 }
 return {joints,index,solve};
}
