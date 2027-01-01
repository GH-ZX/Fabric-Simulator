// MIT © 2027 AiDeNier and contributors
// The studio: light, camera, touch and the controls around the figure.
const el=id=>document.getElementById(id);
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
const tones=[['#f3d9cb',0,[1.06,1.12,1.20]],['#e8c2a8',0,[.97,1.0,1.05]],['#d9ab88',.10,[.94,.93,.90]],['#c89468',.22,[1,.93,.78]],['#a98056',.36,[.98,1.0,.80]],
 ['#96633f',.52,[1.03,.94,.80]],['#74482e',.72,[1.05,.98,.93]],['#50301f',.92,[1,.98,.98]],['#33211a',1,[.66,.68,.74]]];
const icons={skin:'M12 3a3 3 0 100 6 3 3 0 000-6zM6 21v-5c0-4 2-5 6-5s6 1 6 5v5',curves:'M3 7c4-4 6 3 10 0s5-2 8 0M3 13c4-4 6 3 10 0s5-2 8 0M3 19c4-4 6 3 10 0s5-2 8 0',
 muscles:'M4 15c0-6 2-10 6-11l2 3-2 2c1 2 3 2 4 2 4-1 6 2 6 5 0 4-4 5-8 5-5 0-8-2-8-6z',bones:'M7 9a2.6 2.6 0 11-2-4 2.6 2.6 0 114 2l8 8a2.6 2.6 0 112 4 2.6 2.6 0 11-4-2z',split:'M12 3v18M9 5c-4 1-5 4-5 7s1 6 5 7M15 5c4 1 5 4 5 7s-1 6-5 7'};

function bodyStudio(){
 const T=Body3D,canvas=el('stage'),room=el('room');
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
 renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(24,1,.05,30),orbit=new T.OrbitControls(camera,canvas);
 scene.environment=new T.PMREMGenerator(renderer).fromScene(new T.RoomEnvironment(),.04).texture;scene.environmentIntensity=.34;
 const key=new T.DirectionalLight(0xfff1e2,2.7),fill=new T.DirectionalLight(0xbfd6ea,.45),rim=new T.DirectionalLight(0xdcecff,1.5);
 key.position.set(-1.9,3.2,2.9);fill.position.set(3,1.4,2);rim.position.set(1.6,2.4,-3);
 key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.radius=3.5;key.shadow.bias=-.0004;key.shadow.normalBias=.012;
 Object.assign(key.shadow.camera,{left:-1.3,right:1.3,top:1.5,bottom:-1.3,near:.5,far:8});
 key.target.position.set(0,.85,0);scene.add(key,key.target,fill,rim);
 const floor=new T.Mesh(new T.CircleGeometry(4,48),new T.ShadowMaterial({opacity:.34}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
 const U=skinUniforms;U.uTint.value=new T.Color();U.uCloth.value=new T.Color('#26343b');U.uTouch.value=new T.Vector3(0,-9,0);U.uKey.value=new T.Vector3();

 const saved=JSON.parse(store.get('body-look')||'{}');
 const look={sex:'female',shape:'average',tone:1,mode:'skin',move:'stand',slice:.62,split:.5,spine:true,...saved};
 if(!tones[look.tone])look.tone=1;
 let lang=store.get('fabric.fitting.language')||((navigator.language||'').startsWith('ja')?'ja':'en');
 let W=bodyWords[lang]||bodyWords.en,figure,mover,curves,paused=false,pace=1,tab=null,chosen=null,busy=false;
 const people={};
 const remember=()=>store.set('body-look',JSON.stringify({sex:look.sex,shape:look.shape,tone:look.tone}));

 // ---- camera ----
 Object.assign(orbit,{enableDamping:true,dampingFactor:.09,minDistance:.45,maxDistance:9,maxPolarAngle:1.72,zoomToCursor:true});
 let flight=null,angle='front';
 const turns={front:0,quarter:-40,side:-90,back:180};
 const small=()=>innerWidth<=820||innerHeight<=520;
 function size(){
  const w=room.clientWidth,h=room.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2)*quality);renderer.setSize(w,h,false);
  camera.aspect=w/h;
  // Keep the figure in the clear part of the screen, above the phone controls.
  const low=small()?(innerHeight<=520?30:132):104,high=small()?54:34;
  camera.setViewOffset(w,h,0,(low-high)/2,w,h);camera.updateProjectionMatrix();
 }
 function place(name,instant){
  angle=name;const yaw=turns[name]*Math.PI/180,raised=bodyMoves.find(m=>m.id===look.move)?.high,tall=(figure?figure.rig.joints[figure.rig.index.get('head')].position.y+.33:1.7)+(raised?.38:0);
  const room_=small()&&innerHeight>520?.72:.8,d=Math.max(tall/room_,1.02/camera.aspect)/(2*Math.tan(camera.fov*Math.PI/360));
  const centre=new T.Vector3(0,tall*.5,0),to=new T.Vector3().setFromSphericalCoords(d,1.5,yaw);
  if(instant){flight=null;orbit.target.copy(centre);camera.position.copy(centre).add(to);orbit.update()}
  else flight={u:0,from:new T.Spherical().setFromVector3(camera.position.clone().sub(orbit.target)),to:new T.Spherical().setFromVector3(to),a:orbit.target.clone(),b:centre};
  draw();
 }
 function fly(dt){
  if(!flight)return;const f=flight;f.u=Math.min(1,f.u+dt/.7);const u=1-(1-f.u)**3;
  let turn=f.to.theta-f.from.theta;turn-=2*Math.PI*Math.round(turn/(2*Math.PI));
  orbit.target.lerpVectors(f.a,f.b,u);
  camera.position.setFromSphericalCoords(f.from.radius+(f.to.radius-f.from.radius)*u,f.from.phi+(f.to.phi-f.from.phi)*u,f.from.theta+turn*u).add(orbit.target);
  if(f.u===1)flight=null;
 }
 orbit.addEventListener('start',()=>{flight=null});
 orbit.addEventListener('change',()=>{if(down===null&&!flight&&fingers.size&&angle){angle=null;for(const b of el('panel').querySelectorAll('.angles [aria-pressed=true]'))b.setAttribute('aria-pressed','false')}});

 // ---- look ----
 function setTone(i){look.tone=i;const [,mix,tint]=tones[i];U.uTone.value=mix;U.uTint.value.setRGB(...tint);if(figure)figure.hairColour.value.set(mix>.5?'#1d1512':'#3d281b');remember()}
 let morph=null;
 function setShape(name,instant){
  look.shape=name;remember();
  const to={slim:0,muscular:0,fuller:0};if(name!=='average')to[name]=1;
  if(instant){figure.reshape(to);morph=null}else morph={u:0,from:{...figure.shape},to};
 }
 function setMode(mode){
  look.mode=mode;const f=figure,layer=(muscle,bone)=>{for(const {mesh,layer:l} of f.anatomy)mesh.visible=l==='bones'?bone:muscle&&l!=='shell'};
  const skin=mode==='skin'||mode==='curves'||mode==='split';
  f.skin.visible=skin;f.ghost.visible=mode==='bones';
  layer(mode==='muscles'||mode==='split',mode==='muscles'||mode==='split'||mode==='bones');
  f.eyes.visible=skin;f.hair.visible=mode==='skin'||mode==='split';
  U.uMode.value=U.uLines.value=mode==='curves'?1:0;
  if(mode==='curves')f.skin.material.sheen=0;else f.skin.material.sheen=.35;
  choose(null);applyTool();
 }
 function applyTool(){
  const f=figure,mode=look.mode,tall=f.rig.joints[f.rig.index.get('head')].position.y+.16;
  const span=mode==='split'?(look.split-.5)*.62:-9;
  U.uSplit.value=mode==='split'?span:-9;f.half.value=mode==='split'?span:9;
  // Each eye belongs to one half.
  f.eyes.children.forEach((e,i)=>e.visible=mode!=='split'||(i?-1:1)*f.pack.eye[0]>span);
  U.uSection.value=mode==='curves'?look.slice*tall-.03:-9;
  if(mode==='curves')curves.slice(U.uSection.value);
  curves.tube.visible=look.spine&&(mode==='curves'||mode==='bones');
 }

 // ---- people ----
 async function show(sex){
  if(busy)return;busy=true;look.sex=sex;
  try{
   if(!people[sex]){
    el('loading').classList.remove('done');
    const f=await loadFigure(sex,renderer);f.mover=makeMover(f);f.curves=makeCurves(f,scene);people[sex]=f;
   }
   const time=mover?.time;
   if(figure){figure.root.visible=false;figure.curves.tube.visible=false}
   figure=people[sex];mover=figure.mover;curves=figure.curves;figure.root.visible=true;scene.add(figure.root);
   setTone(look.tone);setShape(look.shape,true);mover.choose(look.move,true);if(time)mover.take(time);
   setMode(look.mode);remember();draw();
   el('loading').classList.add('done');
  }catch(e){
   console.error(e);el('loading').classList.remove('done');el('loading').querySelector('p').textContent=W.failed;
   const r=el('retry');r.hidden=false;r.textContent=W.reload;r.onclick=()=>location.reload();
  }
  busy=false;
 }

 // ---- touch ----
 const ray=new T.Raycaster(),mouse=new T.Vector2();
 function hit(points,index,keep){
  const o=ray.ray.origin,d=ray.ray.direction;let best=Infinity,face=-1;
  for(let t=0;t<index.length;t+=3){
   const a=index[t]*3,b=index[t+1]*3,c=index[t+2]*3;
   const e1x=points[b]-points[a],e1y=points[b+1]-points[a+1],e1z=points[b+2]-points[a+2],e2x=points[c]-points[a],e2y=points[c+1]-points[a+1],e2z=points[c+2]-points[a+2];
   const px=d.y*e2z-d.z*e2y,py=d.z*e2x-d.x*e2z,pz=d.x*e2y-d.y*e2x,det=e1x*px+e1y*py+e1z*pz;if(det<1e-12)continue;
   const tx=o.x-points[a],ty=o.y-points[a+1],tz=o.z-points[a+2],u=(tx*px+ty*py+tz*pz)/det;if(u<0||u>1)continue;
   const qx=ty*e1z-tz*e1y,qy=tz*e1x-tx*e1z,qz=tx*e1y-ty*e1x,v=(d.x*qx+d.y*qy+d.z*qz)/det;if(v<0||u+v>1)continue;
   const s=(e2x*qx+e2y*qy+e2z*qz)/det;if(s>0&&s<best&&(!keep||keep(index[t]))){best=s;face=t}
  }
  return face<0?null:{distance:best,face};
 }
 function aim(e){const r=canvas.getBoundingClientRect();mouse.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(mouse,camera)}
 let weld=null;
 function hitSkin(){
  const p=figure.pack,I=p.index,V=p.vertex;
  if(weld?.of!==p){weld=new Uint16Array(I.length);for(let i=0;i<I.length;i++)weld[i]=V[I[i]];weld.of=p}
  const cut=U.uSplit.value,h=hit(curves.read(true),weld,i=>figure.rest[i*3]>=cut);
  return h&&{...h,point:[0,1,2].map(k=>weld[h.face+k])};
 }
 // Everything the ray passes, front to back, until it meets bone.
 function hitAnatomy(after=0){
  const out=[];
  for(const s of figure.solids()){
   const mesh=figure.anatomy.find(a=>a.layer===s.layer).mesh;
   if(look.mode!=='skin'&&look.mode!=='curves'&&!mesh.visible)continue;if(s.layer==='shell')continue;
   figure.pose(s.p,s.j,s.w,s.out,s.c,1);const best=new Map();
   const cut=figure.half.value;
   hit(s.out,s.index,i=>{if(s.p[i*3]>cut)return false;const o=ray.ray.origin,d=Math.hypot(s.out[i*3]-o.x,s.out[i*3+1]-o.y,s.out[i*3+2]-o.z),c=s.cell[i];if(!best.has(c)||d<best.get(c))best.set(c,d);return false});
   for(const [c,d] of best){const info=figure.byCell.get(c);if(info)out.push({d,info})}
  }
  out.sort((a,b)=>a.d-b.d);
  const list=out.filter(h=>h.d>after-.03&&h.d<after+.14||!after),bone=list.findIndex(h=>h.info.layer==='bones');
  return bone<0?list:list.slice(0,bone+1);
 }
 let down=null,pressing=0,flush=0;const fingers=new Set();
 canvas.addEventListener('pointerdown',e=>{
  canvas.focus({preventScroll:true});fingers.add(e.pointerId);
  if(fingers.size>1||!figure||e.button){down=null;pressing=0;return}
  down={x:e.clientX,y:e.clientY,at:performance.now()};
  if(!figure.skin.visible)return;
  aim(e);const h=hitSkin();if(!h)return;
  down.skin=h;const i=h.point[0]*3;
  // Bare skin answers a fingertip. Cloth does not.
  if(h.point.every(p=>figure.pack.cloth[p]<0)&&look.mode!=='curves'){
   const at=new T.Vector3();for(const p of h.point)at.add(new T.Vector3().fromArray(figure.fixed,p*3));
   U.uTouch.value.copy(at.multiplyScalar(1/3));pressing=1;flush=0;
  }
 });
 addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>8){down=null;if(pressing){pressing=0;flush=.5}}});
 const lift=e=>{
  fingers.delete(e.pointerId);if(pressing){pressing=0;flush=1}
  const d=down;down=null;if(!d||e.type==='pointercancel'||performance.now()-d.at>1200)return;
  aim(e);
  if(d.skin){
   const r=figure.pack.region[d.skin.point.find(p=>p<figure.pack.base)??d.skin.point[0]];
   return choose({region:figure.pack.regions[r],under:hitAnatomy(d.skin.distance).map(h=>h.info),side:figure.rest[d.skin.point[0]*3]});
  }
  if(!figure.skin.visible||look.mode==='split'){const h=hitAnatomy()[0];return choose(h?{structure:h.info}:null)}
  choose(null);
 };
 addEventListener('pointerup',lift);addEventListener('pointercancel',lift);
 canvas.addEventListener('dblclick',()=>place('front'));
 const nameOf=s=>{const n=lang==='ja'?s.names.la:s.names.en;return n};
 function choose(what){
  const f=figure;if(!f)return;
  if(chosen?.structure){const s=chosen.structure;f.paint(s,f.colour(s))}
  chosen=what;const P=f.pack,out=f.picked.array,V=P.vertex;
  if(what?.region){
   const r=P.regions.indexOf(what.region),s=Math.sign(what.side)||1,paired=Math.abs(what.side)>.02&&!['head','neck','chest','abdomen','upper_back','lower_back','hip'].includes(what.region);
   const on=new Float32Array(P.points);
   for(let i=0;i<P.base;i++)on[i]=P.region[i]===r&&(!paired||f.rest[i*3]*s>-.005)?1:0;
   curves.soften(on,7);
   for(let i=0;i<V.length;i++)out[i]=on[V[i]]*255;
  }else out.fill(0);
  f.picked.needsUpdate=true;
  if(what?.structure)f.paint(what.structure,[64,132,255]);
  lesson();
 }

 // ---- words and controls ----
 const button=(text,on,press,attr='aria-pressed')=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute(attr,String(!!on));b.onclick=press;return b};
 function group(title,cls,items,id){const s=document.createElement('section'),h=document.createElement('h2'),d=document.createElement('div');h.textContent=title;d.className=cls;if(id)d.id=id;d.append(...items);s.append(h,d);return s}
 function lesson(){
  const box=el('lesson');box.textContent='';
  // On a phone the card sits low so the face stays in view, unless it would cover the chosen leg.
  const low=['thigh','hamstring','knee','shin','calf','foot'].includes(chosen?.region);box.className=chosen?(low?'high':'low'):'';
  if(!chosen){const p=document.createElement('p');p.className='hint';p.textContent=look.mode==='muscles'||look.mode==='bones'?W.hintMuscle:W.hint;return box.append(p)}
  const a=document.createElement('article'),h=document.createElement('h2'),p=document.createElement('p'),x=button('×',false,()=>choose(null));x.className='x';x.setAttribute('aria-label',W.close);x.removeAttribute('aria-pressed');
  if(chosen.region){
   const [name,note]=W.regions[chosen.region];h.textContent=name;p.textContent=note;a.append(h,p);
   if(chosen.under?.length){const s=document.createElement('small'),b=document.createElement('b'),names=[...new Set(chosen.under.map(nameOf))];
    const short=names.length>4?[...names.slice(0,3),names.at(-1)]:names;b.textContent=short.join(' › ');s.append(W.under+': ',b);a.append(s)}
  }else{
   const s=chosen.structure,g=figure.meta.groups.find(g=>g.structures?.includes(s.id));h.textContent=nameOf(s)+(W.sides[s.side]?` (${W.sides[s.side]})`:'');
   p.textContent=s.names[lang==='ja'?'en':'la']+(g&&lang!=='ja'?` · ${g.names.en}`:'');a.append(h,p);
   if(s.layer!=='bones'){const t=document.createElement('small');t.textContent=W.general;a.append(t)}
  }
  a.append(x);box.append(a);
 }
 function toolBox(){
  const box=el('tool');box.textContent='';box.hidden=!['curves','bones','split'].includes(look.mode);box.className=look.mode;if(box.hidden)return;
  const range=(label,value,set)=>{const l=document.createElement('label'),i=document.createElement('input');Object.assign(i,{type:'range',min:0,max:1,step:.005,value});i.oninput=()=>{set(+i.value);applyTool()};l.append(label,i);return l};
  const keyed=(c,t)=>{const s=document.createElement('span'),i=document.createElement('i');i.style.setProperty('--c',c);s.append(i,t);return s};
  const keys=document.createElement('div');keys.className='key';
  if(look.mode==='curves'){
   const c=document.createElement('canvas');c.id='cut';const s=document.createElement('div');s.className='sizes';s.id='sizes';
   keys.append(keyed('#ed6b1a',W.round),keyed('#2a5fc4',W.hollow));
   box.append(c,s,range(W.slice,look.slice,v=>look.slice=Math.min(.985,Math.max(.03,v))),keys);
  }else if(look.mode==='split')box.append(range(W.cut,look.split,v=>look.split=v));
  if(look.mode!=='split'){const k=keyed('#f3c515',W.spine);k.className='spineNote';keys.append(k);if(look.mode==='bones')box.append(keys)}
 }
 function cutDrawing(){
  const c=el('cut');if(!c)return;const o=curves.outline(),w=c.clientWidth,h=c.clientHeight,r=Math.min(2,devicePixelRatio||1);
  if(!w)return;if(c.width!==Math.round(w*r)){c.width=w*r;c.height=h*r}
  const g=c.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,h);if(!o)return;
  const k=Math.min((w-16)/Math.max(.40,o.maxX-o.minX),(h-22)/Math.max(.2,o.maxZ-o.minZ)),cx=(o.minX+o.maxX)/2,cz=(o.minZ+o.maxZ)/2;
  g.lineWidth=2.4;g.lineJoin='round';g.strokeStyle='#7da2ff';g.fillStyle='rgba(90,130,255,.20)';
  for(const line of o.lines){g.beginPath();line.forEach(([x,z],i)=>g[i?'lineTo':'moveTo'](w/2+(x-cx)*k,(h-12)/2+(z-cz)*k));g.closePath();g.fill();g.stroke()}
  g.fillStyle='#a9b8bb';g.font='11px system-ui';g.textAlign='center';g.fillText('▾ '+W.front,w/2,h-1);
  const cm=v=>Math.round(v*100)+' cm';
  el('sizes').innerHTML=`<span><b>${cm(o.girth)}</b>${W.around}</span><span><b>${cm(o.maxX-o.minX)}</b>${W.wide}</span><span class="deep"><b>${cm(o.maxZ-o.minZ)}</b>${W.deep}</span>`;
 }
 function draw(){
  document.documentElement.lang=lang;document.title=W.title;
  for(const n of document.querySelectorAll('[data-t]'))n.textContent=W[n.dataset.t];
  el('lang').textContent=W.lang;canvas.setAttribute('aria-label',W.title);
  const modes=el('modes');modes.textContent='';modes.setAttribute('aria-label',W.tabs.view);
  for(const m in W.modes){
   const b=button('',look.mode===m,()=>{setMode(m);draw()},'aria-checked');b.setAttribute('role','radio');
   b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[m]}"/></svg>`;b.append(W.modes[m]);modes.append(b);
  }
  const panel=el('panel'),top=panel.scrollTop;panel.textContent='';
  const who=group(W.figure,'pick',['female','male'].map(s=>button(W[s],look.sex===s,()=>show(s))));
  const shape=group(W.build,'pick four',Object.keys(W.shapes).map(s=>button(W.shapes[s],look.shape===s,()=>{setShape(s);draw()})));
  const tone=group(W.tone,'tones',tones.map(([c],i)=>{const b=button('',look.tone===i,()=>{setTone(i);draw()});b.style.setProperty('--c',c);b.title=W.tones[i];b.setAttribute('aria-label',W.tones[i]);return b}));
  const moves=group(W.movement,'pick',bodyMoves.map(m=>button(W.moves[m.id],look.move===m.id,()=>{const was=!!bodyMoves.find(x=>x.id===look.move)?.high;look.move=m.id;mover.choose(m.id);paused=false;if(was!==!!m.high&&angle)place(angle);draw()})),'moveList');
  const run=document.createElement('div');run.className='run';
  const stop=button(paused?W.play:W.pause,false,()=>{paused=!paused;draw()});stop.className='step';stop.removeAttribute('aria-pressed');
  const speed=document.createElement('input');Object.assign(speed,{type:'range',min:.15,max:1.5,step:.05,value:pace,title:W.speed});speed.setAttribute('aria-label',W.speed);speed.oninput=()=>{pace=+speed.value};
  run.append(stop,speed);const note=document.createElement('p');note.textContent=W.moveNotes[look.move];moves.append(run,note);
  const views=group(W.angle,'pick four angles',Object.keys(turns).map(a=>button(W.angles[a],angle===a,()=>place(a))));
  const of={body:[who,shape,tone],move:[moves],view:[views]};
  panel.append(who,shape,tone,moves,views);panel.scrollTop=top;
  for(const k in of)for(const s of of[k])s.classList.toggle('on',tab===k);
  panel.classList.toggle('open',!!tab);room.classList.toggle('sheet',!!tab);
  const tabs=el('tabs');tabs.textContent='';for(const k in W.tabs)tabs.append(button(W.tabs[k],tab===k,()=>{tab=tab===k?null:k;draw()},'aria-expanded'));
  toolBox();lesson();
 }
 el('lang').onclick=()=>{lang=lang==='ja'?'en':'ja';W=bodyWords[lang];store.set('fabric.fitting.language',lang);draw()};
 el('creditsBtn').onclick=()=>el('credits').showModal();
 addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||/INPUT/.test(e.target.tagName))return;
  const m=Object.keys(W.modes)[+e.key-1];if(m){setMode(m);draw()}
  if(e.key===' '&&e.target===canvas){e.preventDefault();paused=!paused;draw()}
  if(e.key==='0')place('front');
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){const v=camera.position.clone().sub(orbit.target).applyAxisAngle(new T.Vector3(0,1,0),e.key==='ArrowLeft'?-.14:.14);if(e.target===canvas){flight=null;camera.position.copy(orbit.target).add(v)}}
 });

 // ---- frame ----
 let quality=1,slow=0,last=0,tick=0;
 const view=new T.Matrix4();
 function frame(now){
  requestAnimationFrame(frame);
  const real=(now-last)/1000,dt=Math.min(.05,real||0);last=now;if(!figure||document.hidden)return;
  // Give up some sharpness before giving up smooth motion.
  slow=real>.03?slow+1:Math.max(0,slow-1);if(slow>50&&quality>.6){quality-=.15;slow=0;size()}
  step(dt);
 }
 function step(dt){
  fly(dt);orbit.update(dt);
  if(morph){morph.u=Math.min(1,morph.u+dt/.5);const u=morph.u*morph.u*(3-2*morph.u),s={};for(const k in morph.to)s[k]=morph.from[k]+(morph.to[k]-morph.from[k])*u;figure.reshape(s);if(morph.u===1){morph=null;if(look.mode==='curves')curves.slice(U.uSection.value)}}
  mover.update(paused?0:dt*pace);
  U.uPress.value+=(pressing-U.uPress.value)*Math.min(1,dt*(pressing?16:9));flush*=Math.exp(-dt*1.1);U.uFlush.value+=(flush-U.uFlush.value)*Math.min(1,dt*10);
  camera.updateMatrixWorld();U.uKey.value.copy(key.position).sub(key.target.position).normalize().transformDirection(view.copy(camera.matrixWorldInverse));
  if(curves.tube.visible)curves.spineLine();
  if(look.mode==='curves'){if(tick%5===0)curves.bendColours();if(tick%5===2){curves.read(false);cutDrawing()}}
  tick++;
  renderer.render(scene,camera);
 }
 new ResizeObserver(()=>{size();if(figure&&!flight)place(angle||'front',true)}).observe(room);
 setTone(look.tone);size();draw();
 show(look.sex).then(()=>{place('front',true);requestAnimationFrame(frame)});
 // Used by the page checks.
 return {look,setMode:m=>{setMode(m);draw()},setTone:i=>{setTone(i);draw()},setShape:s=>{setShape(s,true);draw()},show,place,step,get figure(){return figure},get mover(){return mover},get curves(){return curves},
  move(id,t){look.move=id;mover.choose(id,true);mover.take(t);paused=true;step(0);draw()},camera,orbit};
}
window.bodyApp=bodyStudio();
