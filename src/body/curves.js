// MIT © 2027 AiDeNier and contributors
// What the curves are doing right now: how the surface bends, where a slice would cut, and the line of the spine.
function makeCurves(figure,scene){
 const T=Body3D,{pack}=figure,N=pack.base,Q=pack.quads;
 const posed=new Float32Array(pack.points*3),normal=new Float32Array(N*3),value=new Float32Array(pack.points),next=new Float32Array(N);
 // Neighbours of every point, once.
 const start=new Uint32Array(N+1),sets=Array.from({length:N},()=>new Set());
 for(let i=0;i<Q.length;i+=4)for(let k=0;k<4;k++){const a=Q[i+k],b=Q[i+(k+1)%4];sets[a].add(b);sets[b].add(a)}
 sets.forEach((s,i)=>start[i+1]=start[i]+s.size);
 const link=new Uint16Array(start[N]);sets.forEach((s,i)=>{let at=start[i];for(const j of s)link[at++]=j});
 const armRegion=new Set(['upper_arm','elbow','forearm','hand'].map(r=>pack.regions.indexOf(r)));
 const isArm=i=>armRegion.has(pack.region[i]);

 const covered=[];for(let i=0;i<N;i++)if(pack.cloth[i]>0)covered.push(i);
 function read(all){figure.pose(figure.rest,pack.joint,pack.weight,posed,all?pack.points:N);return posed}
 function bendColours(){
  const P=read(false);normal.fill(0);
  for(let i=0;i<Q.length;i+=4){
   const a=Q[i]*3,b=Q[i+1]*3,c=Q[i+2]*3,d=Q[i+3]*3;
   const ux=P[c]-P[a],uy=P[c+1]-P[a+1],uz=P[c+2]-P[a+2],vx=P[d]-P[b],vy=P[d+1]-P[b+1],vz=P[d+2]-P[b+2];
   const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
   for(const j of [a,b,c,d]){normal[j]+=x;normal[j+1]+=y;normal[j+2]+=z}
  }
  for(let i=0;i<N*3;i+=3){const l=1/(Math.hypot(normal[i],normal[i+1],normal[i+2])||1);normal[i]*=l;normal[i+1]*=l;normal[i+2]*=l}
  for(let i=0;i<N;i++){
   let sum=0;const a=i*3,e=start[i+1];
   for(let k=start[i];k<e;k++){
    const b=link[k]*3,x=P[b]-P[a],y=P[b+1]-P[a+1],z=P[b+2]-P[a+2];
    sum+=((normal[b]-normal[a])*x+(normal[b+1]-normal[a+1])*y+(normal[b+2]-normal[a+2])*z)/(x*x+y*y+z*z+1e-9);
   }
   value[i]=sum/Math.max(1,e-start[i]);
  }
  for(let r=0;r<10;r++){
   for(let i=0;i<N;i++){let s=0;const e=start[i+1];for(let k=start[i];k<e;k++)s+=value[link[k]];next[i]=.4*value[i]+.6*s/Math.max(1,e-start[i])}
   value.set(next);
  }
  // Cloth spans small bumps, so read only its broad shape.
  for(let r=0;r<26;r++){
   for(const i of covered){let s=0;const e=start[i+1];for(let k=start[i];k<e;k++)s+=value[link[k]];next[i]=.3*value[i]+.7*s/Math.max(1,e-start[i])}
   for(const i of covered)value[i]=next[i];
  }
  // A limb is round everywhere, so measure against a gentle roundness instead of against flat.
  for(let i=0;i<N;i++)value[i]=Math.tanh((value[i]-7)/13);
  const pa=pack.parents;
  for(let i=N,k=0;i<pack.points;i++,k+=4)value[i]=(value[pa[k]]+value[pa[k+1]]+value[pa[k+2]]+value[pa[k+3]])/4;
  const out=figure.bend.array,W=pack.vertex;
  for(let i=0;i<W.length;i++)out[i]=value[W[i]]*127;
  figure.bend.needsUpdate=true;
 }

 // ---- slice ----
 let loops=[],level=0;
 function slice(y){
  level=y;loops=[];
  const R=figure.rest,ends=new Map(),points=[];
  const point=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*65536+hi;let p=ends.get(key);
   if(p===undefined){p=points.length;ends.set(key,p);points.push([lo,hi,(y-R[lo*3+1])/(R[hi*3+1]-R[lo*3+1]),[]])}return p};
  for(let i=0;i<Q.length;i+=4){
   const cut=[];
   for(let k=0;k<4;k++){const a=Q[i+k],b=Q[i+(k+1)%4];if((R[a*3+1]>y)!==(R[b*3+1]>y))cut.push(point(a,b))}
   if(cut.length===2&&!isArm(Q[i])){points[cut[0]][3].push(cut[1]);points[cut[1]][3].push(cut[0])}
  }
  const seen=new Set();
  for(let i=0;i<points.length;i++){
   if(seen.has(i)||!points[i][3].length)continue;
   const loop=[];let at=i;
   while(at!==undefined&&!seen.has(at)){seen.add(at);loop.push(points[at]);at=points[at][3].find(j=>!seen.has(j))}
   if(loop.length>10)loops.push(loop);
  }
  loops.sort((a,b)=>b.length-a.length);loops=loops.slice(0,2);
 }
 const A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),O=new T.Vector3(),turn=new T.Quaternion();
 function outline(){
  if(!loops.length)return null;
  const counts={};for(const p of loops[0]){const j=pack.joint[p[0]*4];counts[j]=(counts[j]||0)+1}
  // Look along whatever joint carries this level, so the outline does not tumble with the pose.
  const spineNear=figure.rig.joints.filter(j=>/^(pelvis|spine|neck|head)/.test(j.name)).reduce((a,b)=>Math.abs(b.position.y-level)<Math.abs(a.position.y-level)?b:a);
  const lead=loops.length>1?'pelvis':spineNear.name;
  figure.bones[lead].getWorldQuaternion(turn);
  const ax=new T.Vector3(1,0,0).applyQuaternion(turn),az=new T.Vector3(0,0,1).applyQuaternion(turn);
  const P=posed,out=[];let girth=0;
  for(const loop of loops){
   const line=[];let total=0;
   for(const [a,b,t] of loop){
    C.set(P[a*3]+(P[b*3]-P[a*3])*t,P[a*3+1]+(P[b*3+1]-P[a*3+1])*t,P[a*3+2]+(P[b*3+2]-P[a*3+2])*t);
    if(line.length)total+=C.distanceTo(B);else A.copy(C);
    B.copy(C);line.push([C.dot(ax),C.dot(az)]);
   }
   total+=A.distanceTo(B);girth=Math.max(girth,total);out.push(line);
  }
  const all=out.flat(),xs=all.map(p=>p[0]),zs=all.map(p=>p[1]);
  return {lines:out,girth,minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
 }

 // ---- spine ----
 const names=['pelvis','spine_01','spine_02','spine_03','spine_04','spine_05','neck_01','neck_02','head'];
 const pts=names.map(()=>new T.Vector3()),path=new T.CatmullRomCurve3(pts),rings=48,sides=8;
 names.forEach((n,i)=>pts[i].set(0,i,0));
 const tube=new T.Mesh(new T.TubeGeometry(path,rings,.0045,sides),new T.MeshBasicMaterial({color:0xf3c515,depthTest:false,transparent:true,opacity:.95}));
 tube.renderOrder=9;tube.frustumCulled=false;tube.visible=false;scene.add(tube);
 function spineLine(){
  names.forEach((n,i)=>pts[i].setFromMatrixPosition(figure.bones[n].matrixWorld));
  // The neck of the femur sits below the sacrum; start a touch higher so the line begins inside it.
  pts[0].y+=.01;
  path.updateArcLengths();tube.geometry.dispose();tube.geometry=new T.TubeGeometry(path,rings,.0045,sides);
 }
 // Spread a yes/no choice of points a little, so a chosen region gets a smooth edge.
 function soften(on,rounds){
  for(let r=0;r<rounds;r++){
   for(let i=0;i<N;i++){let s=0;const e=start[i+1];for(let k=start[i];k<e;k++)s+=on[link[k]];next[i]=.4*on[i]+.6*s/Math.max(1,e-start[i])}
   for(let i=0;i<N;i++)on[i]=next[i];
  }
  const pa=pack.parents;
  for(let i=N,k=0;i<pack.points;i++,k+=4)on[i]=(on[pa[k]]+on[pa[k+1]]+on[pa[k+2]]+on[pa[k+3]])/4;
 }
 return {read,soften,posed,bendColours,slice,outline,spineLine,tube,isArm,dispose(){scene.remove(tube);tube.geometry.dispose()}};
}
