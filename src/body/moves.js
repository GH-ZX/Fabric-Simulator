// MIT © 2027 AiDeNier and contributors
// Movements chosen to show how curves answer each other. Some come baked with the
// licensed rig; the slow standing ones are written here as joint angles.
const bothSides=(o)=>{const out={};for(const k in o)for(const s of ['_r','_l'])out[k+s]=o[k];return out};
const hang=(a=4)=>bothSides({shoulder:{elevation:-9},upper_arm:{abduction:-a+.01,flexion:2},forearm:{flexion:9},radius:{supination:-96},
 hand:{flexion:6},
 index_01:{flexion:16},middle_01:{flexion:21},ring_01:{flexion:25},little_01:{flexion:27},index_02:{flexion:20},middle_02:{flexion:25},ring_02:{flexion:28},little_02:{flexion:28},
 index_03:{flexion:10},middle_03:{flexion:12},ring_03:{flexion:14},little_03:{flexion:14}});
const spine=(name,total,share=[.2,.22,.22,.2,.16])=>Object.fromEntries(share.map((s,i)=>['spine_0'+(i+1),{[name]:total*s}]));
function merge(...list){const out={};for(const o of list)for(const j in o){out[j]={...out[j]};for(const k in o[j])out[j][k]=(out[j][k]||0)+o[j][k]}return out}
const wave=(t,period,phase=0)=>Math.sin(2*Math.PI*(t/period+phase));

const bodyMoves=[
 {id:'stand',period:4,angles:t=>{const b=.5+.5*wave(t,4);return merge(hang(),spine('flexion',-1.2*b),{neck_01:{flexion:.8*b}})}},
 {id:'contrapposto',plant:'foot_l',period:8,angles:t=>{
  const k=.86+.14*wave(t,8),h=10*k;
  return merge(hang(0),{pelvis:{side_bend:-h,rotation:-5*k},
   thigh_l:{abduction:-h+1,rotation:6,flexion:1},foot_l:{inversion:0},
   thigh_r:{abduction:h-1,flexion:24*k,rotation:16},shin_r:{flexion:42*k},foot_r:{dorsiflexion:14*k},
   neck_01:{side_bend:-3*k},neck_02:{side_bend:-3*k,rotation:5*k},head:{side_bend:-2*k,rotation:7*k},
   upper_arm_l:{flexion:-4}},spine('side_bend',21*k),spine('rotation',7*k))}},
 {id:'walk',period:1.15,free:true,angles:t=>{
  const leg=(p)=>{const s=wave(t,1.15,p),c=Math.cos(2*Math.PI*(t/1.15+p));
   const swing=Math.max(0,c);return {hip:5+21*s,knee:6+52*Math.pow(swing,1.6)+9*Math.max(0,-c)*Math.max(0,s),ankle:4*s-9*Math.max(0,-s)*Math.max(0,1-Math.abs(c)*.6)}};
  const r=leg(0),l=leg(.5),s=wave(t,1.15),c=Math.cos(2*Math.PI*t/1.15);
  return merge(hang(6),{pelvis:{rotation:6*s,side_bend:3.2*c,flexion:3},
   thigh_r:{flexion:r.hip,abduction:3.2*c},shin_r:{flexion:r.knee},foot_r:{dorsiflexion:r.ankle},
   thigh_l:{flexion:l.hip,abduction:-3.2*c},shin_l:{flexion:l.knee},foot_l:{dorsiflexion:l.ankle},
   upper_arm_r:{flexion:-20*s},upper_arm_l:{flexion:20*s},forearm_r:{flexion:10-7*s},forearm_l:{flexion:10+7*s}},
   spine('rotation',-11*s),spine('side_bend',-5*c),{neck_01:{rotation:2.5*s},head:{rotation:2.5*s}})}},
 {id:'roll',period:8,angles:t=>{const s=wave(t,8,-.05),f=s>0?52*s:22*s;
  return merge(hang(4),spine('flexion',f),{pelvis:{flexion:f*.22},neck_01:{flexion:f*.22},neck_02:{flexion:f*.2},
   ...bothSides({thigh:{flexion:f*.22}}),...bothSides({upper_arm:{flexion:Math.max(0,f)*.8}})})}},
 {id:'twist',period:7,angles:t=>{const s=wave(t,7);return merge(hang(-6),spine('rotation',30*s),{pelvis:{rotation:8*s},thigh_r:{rotation:8*s},thigh_l:{rotation:-8*s},
   neck_01:{rotation:10*s},neck_02:{rotation:10*s},head:{rotation:10*s},upper_arm_r:{flexion:-8*s},upper_arm_l:{flexion:8*s}})}},
 {id:'reach',high:true,period:7,angles:t=>{const u=.5-.5*Math.cos(2*Math.PI*t/7),e=u*u*(3-2*u);
  return merge(hang(6),{upper_arm_l:{abduction:168*e,rotation:52*e},forearm_l:{flexion:8*e},radius_l:{supination:45*e},shoulder_l:{elevation:10*e},
   pelvis:{side_bend:3*e},thigh_l:{abduction:3*e},thigh_r:{abduction:-3*e},neck_01:{side_bend:-3*e},head:{side_bend:-4*e}},spine('side_bend',(-14)*-1*e))}},
 {id:'side_bend',clip:'side_bend'},{id:'squat',clip:'squat'},{id:'jumping_jack',high:true,clip:'jumping_jack'}
];

function makeMover(figure){
 const T=Body3D,{rig,bones,gltf}=figure,joints=rig.joints;
 const list=joints.map(j=>bones[j.name]),root=bones.root,home=root.position.clone();
 const mixer=new T.AnimationMixer(gltf.scene),actions={};
 for(const c of gltf.animations)actions[c.name]=mixer.clipAction(c);
 // Under the heel, the ball and the toes: enough to keep the figure on the floor.
 const soles=['_r','_l'].flatMap(s=>{const f=joints[rig.index.get('foot'+s)].position,t=joints[rig.index.get('toes'+s)].position,y=sole;
  return [['foot'+s,new T.Vector3(f.x,y,f.z-.045)],['foot'+s,new T.Vector3(t.x,y,t.z)],['foot'+s,new T.Vector3(t.x*.7,y,t.z)],['toes'+s,new T.Vector3(t.x*.9,y,t.z+.05)]]
   .map(([n,p])=>({bone:bones[n],local:p.sub(joints[rig.index.get(n)].position)}))});
 const from=list.map(()=>new T.Quaternion()),fromRoot=new T.Vector3(),v=new T.Vector3(),plantRest=new T.Vector3();
 let move=bodyMoves[0],time=0,blend=1,playing=null,pace=1;
 function choose(id,instant){
  const next=bodyMoves.find(m=>m.id===id)||bodyMoves[0];
  list.forEach((b,i)=>from[i].copy(b.quaternion));fromRoot.copy(root.position);
  blend=instant?1:0;move=next;time=0;mixer.stopAllAction();playing=null;
  if(move.clip&&actions[move.clip]){playing=actions[move.clip];playing.reset().play()}
 }
 function update(dt){
  time+=dt*pace;
  if(playing)mixer.setTime(time%playing.getClip().duration);
  else{
   const q=rig.solve(move.angles(time));
   list.forEach((b,i)=>b.quaternion.copy(q[i]));
   root.position.copy(home);figure.root.updateMatrixWorld(true);
   let low=9;for(const s of soles)low=Math.min(low,v.copy(s.local).applyMatrix4(s.bone.matrixWorld).y);
   root.position.y-=low;
   if(move.plant){
    const b=bones[move.plant],p=joints[rig.index.get(move.plant)].position;
    v.setFromMatrixPosition(b.matrixWorld);root.position.x-=v.x-p.x*.45;root.position.z-=v.z-p.z;
   }
  }
  if(blend<1){
   blend=Math.min(1,blend+dt/.6);const u=blend*blend*(3-2*blend);
   list.forEach((b,i)=>{b.quaternion.slerpQuaternions(from[i],b.quaternion.clone(),u)});
   root.position.lerpVectors(fromRoot,root.position.clone(),u);
  }
  figure.root.updateMatrixWorld(true);
  figure.skeleton.update();
 }
 return {choose,update,get id(){return move.id},get time(){return time},set pace(p){pace=p},
  take(other){time=other;},has:id=>!bodyMoves.find(m=>m.id===id)?.clip||!!actions[bodyMoves.find(m=>m.id===id).clip]};
}
const sole=-.0739;
