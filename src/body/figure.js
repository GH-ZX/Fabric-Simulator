// MIT © 2027 AiDeNier and contributors
// One person: the skin we fitted ourselves and the licensed muscles and bones, on one skeleton.
async function unpackBytes(key){
 const data=window.peopleData?.[key];
 if(!data)throw Error('Missing asset: '+key);
 delete window.peopleData[key];
 const raw=atob(data),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function addScript(src){
 return new Promise((ok,bad)=>{const s=document.createElement('script');s.src=src;s.onload=()=>{s.remove();ok()};s.onerror=()=>bad(Error('Could not load '+src));document.head.append(s)});
}
function readPack(buffer){
 const size=new DataView(buffer).getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)));
 const types={u1:Uint8Array,i1:Int8Array,u2:Uint16Array,i2:Int16Array,u4:Uint32Array};
 for(const [k,v] of Object.entries(head))if(typeof v?.type==='string')head[k]=new types[v.type](buffer,4+size+v.at,v.length);
 return head;
}
async function skinTexture(bytes,renderer){
 const T=Body3D,bitmap=await createImageBitmap(new Blob([bytes],{type:'image/webp'}),{imageOrientation:'flipY'});
 const t=new T.Texture(bitmap);t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;
 t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());t.needsUpdate=true;
 return t;
}

// Shared by every skin material, so switching person or view keeps the chosen look.
const skinUniforms={
 uTone:{value:.1},uTint:{value:null},uCloth:{value:null},uMode:{value:0},uLines:{value:0},uSection:{value:-9},uSplit:{value:-9},
 uTouch:{value:null},uPress:{value:0},uFlush:{value:0},uKey:{value:null},uGhost:{value:0},uDark:{value:null}
};

function skinMaterial(light,dark,ghost){
 const T=Body3D;
 const m=new T.MeshPhysicalMaterial({map:light,roughness:.5,sheen:.35,sheenRoughness:.45,sheenColor:new T.Color(.5,.32,.26),specularIntensity:.55,
  transparent:ghost,depthWrite:!ghost,side:T.FrontSide,shadowSide:T.DoubleSide});
 const own={...skinUniforms,uDark:{value:dark},uGhost:{value:ghost?1:0}};
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,own);
  s.vertexShader=`attribute vec3 rest;attribute float cloth,picked,bend,fine;
   uniform vec3 uTouch;uniform float uPress;
   varying vec3 vRest;varying float vCloth,vPicked,vBend,vFine;
  `+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vRest=rest;vCloth=cloth;vPicked=picked;vBend=bend;vFine=fine;
   float touch=distance(rest,uTouch);
   // A fingertip: a soft dent with a slight rise around it.
   transformed+=objectNormal*uPress*(-.0055*exp(-touch*touch/.00016)+.0016*exp(-pow(touch-.023,2.)/.00007));`);
  s.fragmentShader=`uniform sampler2D uDark;uniform vec3 uTint,uCloth,uTouch,uKey;
   uniform float uTone,uMode,uLines,uSection,uSplit,uPress,uFlush,uGhost;
   varying vec3 vRest;varying float vCloth,vPicked,vBend,vFine;
   float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
   float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
     mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
   float inkLine(float v,float slope,float w){return 1.-smoothstep(w-.7,w+.7,abs(v)/max(slope,1e-7));}
   float onCloth,pore,poreFade;
  `+s.fragmentShader
  .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\n if(vRest.x<uSplit)discard;')
  .replace('#include <map_fragment>',`
   vec3 pale=texture2D(map,vMapUv).rgb,deep=texture2D(uDark,vMapUv).rgb;
   vec3 flesh=mix(pale,deep,uTone)*uTint;
   float px=length(fwidth(vRest));
   poreFade=1.-smoothstep(.0004,.0016,px);
   pore=noise(vRest*1500.)*.6+noise(vRest*2900.)*.4;
   float mottle=noise(vRest*55.)*.6+noise(vRest*140.)*.4-.5;
   flesh*=1.+mottle*vec3(.07,.11,.11);
   flesh*=1.+(pore-.5)*.14*poreFade;
   float touch=distance(vRest,uTouch),spot=exp(-touch*touch/.00022);
   flesh=mix(flesh,flesh*vec3(1.12,1.16,1.1)+.03,spot*uPress*.8);
   flesh=mix(flesh,flesh*vec3(1.06,.72,.68),exp(-touch*touch/.0005)*uFlush*(1.-uPress));
   onCloth=smoothstep(-.5,.5,vCloth/max(fwidth(vCloth),1e-6));
   float knit=.5+.5*sin(vRest.y*2600.+1.5*sin(vRest.x*2600.));
   vec3 fabric=uCloth*(.94+.12*mix(.5,knit,1.-smoothstep(.0003,.0009,px)));
   float hem=smoothstep(.0085,.0095,vCloth)-smoothstep(.0100,.011,vCloth);
   fabric*=1.-.35*hem;
   flesh*=1.-.42*(1.-onCloth)*smoothstep(-.006,0.,vCloth);
   vec3 look=mix(flesh,fabric,onCloth);
   // Curves view: plain clay, tinted by how the surface bends right now.
   vec3 clay=vec3(.62,.60,.57);
   clay=mix(clay,vec3(.93,.42,.10),smoothstep(.06,.85,vBend)*(1.-.6*onCloth));
   clay=mix(clay,vec3(.07,.27,.72),smoothstep(.06,.75,-vBend)*(1.-.6*onCloth));
   clay*=1.-.34*onCloth-.3*hem;
   look=mix(look,clay,uMode);
   float slope=fwidth(vRest.y),lines=inkLine((fract(vRest.y/.035+.5)-.5)*.035,slope,.75)*.62*uLines;
   look=mix(look,vec3(.03,.05,.10),lines);
   look=mix(look,vec3(.05,.22,.85),inkLine(vRest.y-uSection,slope,2.2));
   float chosen=smoothstep(.42,.58,vPicked),rimmed=chosen*(1.-smoothstep(.58,.74,vPicked));
   look=mix(look,mix(look*vec3(.50,.74,1.18),vec3(.05,.13,.36),onCloth*.6),chosen*.8);
   look=mix(look,vec3(.10,.30,.95),rimmed*.7);
   diffuseColor.rgb=look;`)
  .replace('#include <roughnessmap_fragment>',`float roughnessFactor=mix(.47+.10*noise(vRest*90.)+.05*pore,.86,max(onCloth,uMode*.6));`)
  .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   {vec3 dpx=dFdx(vViewPosition),dpy=dFdy(vViewPosition);float h=pore*.00011*(1.-onCloth)*(1.-uMode)+onCloth*(1.-uMode)*knit*.00012;
    float hx=dFdx(h),hy=dFdy(h);vec3 r1=cross(dpy,normal),r2=cross(normal,dpx);float det=dot(dpx,r1);
    normal=normalize(abs(det)*normal+poreFade*sign(det)*(hx*r1+hy*r2));}`)
  .replace('#include <opaque_fragment>',`
   // Light bleeding through skin: a warm band just past the edge of the shadow.
   {float nl=dot(normal,uKey),wrap=clamp((nl+.42)/1.42,0.,1.)-clamp(nl,0.,1.);
    outgoingLight+=diffuseColor.rgb*wrap*vec3(.34,.09,.05)*(1.-onCloth)*(1.-uMode);}
   if(uGhost>.5){float rim=1.-abs(dot(normal,normalize(vViewPosition)));diffuseColor.a=.05+.62*pow(rim,2.6);outgoingLight=mix(vec3(.30,.38,.44),vec3(.75,.84,.90),rim)*(1.-.0*vFine);}
   #include <opaque_fragment>`);
 };
 m.customProgramCacheKey=()=>'skin'+(ghost?'-ghost':'');
 return m;
}

function eyeMaterial(){
 const T=Body3D,m=new T.MeshPhysicalMaterial({color:0xffffff,roughness:.12,clearcoat:1,clearcoatRoughness:.03,specularIntensity:.6});
 m.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 vEye;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvEye=normalize(position);');
  s.fragmentShader='varying vec3 vEye;\n'+s.fragmentShader.replace('#include <map_fragment>',`
   float a=acos(clamp(vEye.z,-1.,1.)),turn=atan(vEye.y,vEye.x);
   float fibre=.5+.5*sin(turn*46.+sin(turn*17.)*2.);
   vec3 iris=mix(vec3(.07,.032,.014),vec3(.17,.08,.032),fibre*smoothstep(.18,.40,a));
   iris*=1.-.75*smoothstep(.34,.45,a);
   vec3 white=vec3(.74,.70,.67)-.22*smoothstep(.6,1.3,a)*vec3(.3,1.,1.);
   vec3 e=mix(iris,white,smoothstep(.43,.48,a));
   e=mix(vec3(.004),e,smoothstep(.155,.185,a));
   // The upper lid shades the eye.
   e*=1.-.72*smoothstep(.02,.42,vEye.y);
   e*=1.-.35*smoothstep(.45,.95,abs(vEye.x));
   diffuseColor.rgb=e;`);
 };
 return m;
}

// Short hair as a stack of thin shells, each keeping fewer strands than the one below.
function hairMesh(pack,rest,normals,head,colour){
 const T=Body3D,length=pack.sex==='female'?.016:.0075,layers=14,W=pack.vertex,keep=new Map(),index=[];
 const id=v=>{if(!keep.has(v))keep.set(v,keep.size);return keep.get(v)};
 for(let t=0;t<pack.index.length;t+=3){
  const a=W[pack.index[t]],b=W[pack.index[t+1]],c=W[pack.index[t+2]];
  if(pack.hair[a]+pack.hair[b]+pack.hair[c]>12)index.push(id(a),id(b),id(c));
 }
 const n=keep.size,p=new Float32Array(n*3),d=new Float32Array(n*3),m=new Float32Array(n);
 for(const [v,i] of keep){const l=Math.hypot(normals[v*3],normals[v*3+1],normals[v*3+2])||1;m[i]=pack.hair[v]/255;
  for(let k=0;k<3;k++){p[i*3+k]=rest[v*3+k]-[head.x,head.y,head.z][k];d[i*3+k]=normals[v*3+k]/l}}
 const g=new T.InstancedBufferGeometry();g.instanceCount=layers;
 g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(d,3));g.setAttribute('hair',new T.BufferAttribute(m,1));g.setIndex(index);
 const mat=new T.MeshStandardMaterial({roughness:.78});
 mat.onBeforeCompile=s=>{
  s.uniforms.uHair=colour;s.uniforms.uCut=skinUniforms.uSplit;
  s.vertexShader=`attribute float hair;varying float vHair,vLayer;varying vec3 vRoot;
  `+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vLayer=float(gl_InstanceID+1)/${layers}.;vHair=hair;vRoot=position;
   float grow=${length}*smoothstep(.0,.9,hair);
   // Strands lie back and down, more towards the tip.
   vec3 back=vec3(0.,-.25,-1.);back=normalize(back-normal*dot(back,normal)+1e-5);
   transformed+=normal*grow*vLayer*.8+back*grow*vLayer*vLayer*.9;`);
  s.fragmentShader=`uniform vec3 uHair;uniform float uCut;varying float vHair,vLayer;varying vec3 vRoot;
   float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  `+s.fragmentShader.replace('#include <map_fragment>',`
   if(vRoot.x<uCut)discard;
   float px=length(fwidth(vRoot)),far=smoothstep(.0005,.0014,px);
   float seed=h3(floor(vRoot/mix(.00075,.0016,far))),strand=mix(seed,.45+.4*seed,far);
   // Fewer strands near the hairline, so it has no hard edge.
   if(seed>smoothstep(.02,.85,vHair)*1.15||vLayer>strand*(.35+.65*vHair)*1.1)discard;
   float lock=h3(floor(vRoot/vec3(.0017,.003,.03)));
   diffuseColor.rgb=uHair*(.35+.9*vLayer)*(.62+.7*lock);`);
 };
 const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.receiveShadow=true;
 return mesh;
}
const MUSCLE=[148,62,54],BONE=[218,207,181],TENDON=[166,147,134];
async function loadFigure(sex,renderer){
 const T=Body3D;
 await Promise.all(['skin','rig','anatomy'].map(k=>addScript(`assets/people/${sex}-${k}.js`)));
 const cap=sex;
 const [skinRaw,metaRaw,glb]=await Promise.all([cap+'Skin',cap+'Rig',cap+'Anatomy'].map(unpackBytes));
 const pack=readPack(skinRaw),meta=JSON.parse(new TextDecoder().decode(metaRaw)),rig=makeRig(meta);
 const loader=new T.GLTFLoader().setMeshoptDecoder(T.MeshoptDecoder);
 const gltf=await loader.parseAsync(glb,'');
 const [light,dark]=await Promise.all([skinTexture(pack.light,renderer),skinTexture(pack.dark,renderer)]);
 const root=new T.Group();root.add(gltf.scene);
 const bones={};gltf.scene.traverse(o=>{if(o.isBone)bones[o.name]=o});
 const inverse=pack.joints.map(n=>{const p=rig.joints[rig.index.get(n)].position;return new T.Matrix4().makeTranslation(-p.x,-p.y,-p.z)});
 const skeleton=new T.Skeleton(pack.joints.map(n=>bones[n]),inverse);

 // ---- skin ----
 const n=pack.points,count=pack.vertex.length,rest=new Float32Array(n*3);
 const shapes={slim:pack.to_slim,muscular:pack.to_muscular,fuller:pack.to_fuller},shape={slim:0,muscular:0,fuller:0};
 const g=new T.BufferGeometry(),attr=(k,a,s,norm)=>{const b=new T.BufferAttribute(a,s,!!norm);g.setAttribute(k,b);return b};
 const position=attr('position',new Float32Array(count*3),3),normal=attr('normal',new Float32Array(count*3),3);
 const at=(src,size,Type,scale=1)=>{const out=new Type(count*size);for(let i=0;i<count;i++)for(let k=0;k<size;k++)out[i*size+k]=src[pack.vertex[i]*size+k]*scale;return out};
 attr('uv',pack.uv,2,true);attr('skinIndex',at(pack.joint,4,Uint16Array),4);attr('skinWeight',at(pack.weight,4,Float32Array,1/255),4);
 attr('cloth',at(pack.cloth,1,Float32Array,1/4000),1);attr('fine',at(pack.fine,1,Float32Array,1/255),1);
 const fixed=new Float32Array(n*3);for(let i=0;i<n*3;i++)fixed[i]=pack.position[i]/pack.scale+(i%3===1?pack.lift:0);
 attr('rest',at(fixed,3,Float32Array),3);
 const picked=attr('picked',new Uint8Array(count),1,true),bend=attr('bend',new Int8Array(count),1,true);
 g.setIndex(new T.BufferAttribute(pack.index,1));
 const normals=new Float32Array(n*3);
 function reshape(next){
  Object.assign(shape,next);
  rest.set(fixed);
  for(const k in shapes){const w=shape[k]/pack.shapeScale,d=shapes[k];if(shape[k])for(let i=0;i<n*3;i++)rest[i]+=d[i]*w}
  normals.fill(0);const I=pack.index,W=pack.vertex,P=rest,N=normals;
  for(let t=0;t<I.length;t+=3){
   const a=3*W[I[t]],b=3*W[I[t+1]],c=3*W[I[t+2]];
   const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
   const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
   N[a]+=x;N[a+1]+=y;N[a+2]+=z;N[b]+=x;N[b+1]+=y;N[b+2]+=z;N[c]+=x;N[c+1]+=y;N[c+2]+=z;
  }
  for(let i=0;i<count;i++){
   const j=3*W[i],h=3*i,l=1/(Math.hypot(N[j],N[j+1],N[j+2])||1);
   position.array[h]=P[j];position.array[h+1]=P[j+1];position.array[h+2]=P[j+2];
   normal.array[h]=N[j]*l;normal.array[h+1]=N[j+1]*l;normal.array[h+2]=N[j+2]*l;
  }
  position.needsUpdate=normal.needsUpdate=true;
 }
 reshape({});
 const skin=new T.SkinnedMesh(g,skinMaterial(light,dark,false)),ghost=new T.SkinnedMesh(g,skinMaterial(light,dark,true));
 for(const m of [skin,ghost]){m.frustumCulled=false;root.add(m);m.bind(skeleton,new T.Matrix4())}
 skin.castShadow=skin.receiveShadow=true;ghost.renderOrder=3;ghost.visible=false;
 const eyes=new T.Group(),[ex,ey,ez,er]=pack.eye,hp=rig.joints[rig.index.get('head')].position,eyeMat=eyeMaterial();
 for(const s of [1,-1]){const e=new T.Mesh(new T.SphereGeometry(er*.985,40,28),eyeMat);e.position.set(ex*s-hp.x,ey-hp.y,ez-hp.z);eyes.add(e)}
 bones.head.add(eyes);
 const hairColour={value:new T.Color('#3a2418')},hair=hairMesh(pack,rest,normals,hp,hairColour);bones.head.add(hair);

 // ---- muscles and bones ----
 const {cells,cellPixels,rows,width,height}=meta.palette,data=new Uint8Array(width*height*4).fill(255);
 const palette=new T.DataTexture(data,width,height,T.RGBAFormat);
 palette.colorSpace=T.SRGBColorSpace;palette.minFilter=palette.magFilter=T.LinearFilter;palette.generateMipmaps=false;
 function paint(cell,[r,gr,b]){
  for(let row=0;row<rows;row++){const f=.34+.66*row/(rows-1);for(let p=0;p<cellPixels;p++){const i=(row*width+cell*cellPixels+p)*4;data[i]=r*f;data[i+1]=gr*f;data[i+2]=b*f}}
  palette.needsUpdate=true;
 }
 const byCell=new Map(meta.structures.map(s=>[s.cell,s]));
 // Patches are spots on one muscle where a deeper one could show. Here they simply belong to the muscle on top.
 const named=new Map(meta.structures.map(s=>[s.id,s])),patches=new Map();
 for(const p of meta.patches){const s=named.get(p.covering);if(s){byCell.set(p.cell,s);patches.set(s,[...(patches.get(s)||[]),p.cell])}}
 const colour=s=>{
  if(s.id.startsWith('eyeball'))return [236,232,226];if(s.id==='iris')return [92,58,34];if(s.id==='pupil')return [12,10,10];
  if(s.layer==='bones')return BONE;if(s.layer==='connective')return TENDON;
  // Neighbouring muscles get slightly different reds, so their edges stay readable.
  const k=([...s.id.replace(/_[rl]$/,'')].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7)%100)/100-.5;
  return [MUSCLE[0]+k*34,MUSCLE[1]+k*26,MUSCLE[2]+k*22];
 };
 const paintAll=(s,c)=>{for(const cell of [s.cell,...(patches.get(s)||[])])paint(cell,c)};
 for(const s of meta.structures)paintAll(s,colour(s));
 const anatomy=[],half={value:9};
 gltf.scene.traverse(o=>{
  if(!o.isSkinnedMesh)return;
  const layer=o.material.name;o.frustumCulled=false;o.castShadow=o.receiveShadow=true;
  const m=new T.MeshPhysicalMaterial({map:palette,roughness:layer==='bones'?.62:.44,sheen:layer==='muscles'?.25:0,sheenColor:new T.Color(.6,.3,.25),specularIntensity:layer==='bones'?.35:.6});
  m.name=layer;
  // The file stores points scaled; this row turns them back into metres across the body.
  const e=o.skeleton.boneInverses[0].elements,toRest=new T.Vector4(e[0],e[4],e[8],e[12]+rig.joints[rig.index.get(o.skeleton.bones[0].name)].position.x);
  m.onBeforeCompile=s=>{
   s.uniforms.uHalf=half;s.uniforms.uToRest={value:toRest};
   s.vertexShader='varying float vSide;uniform vec4 uToRest;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSide=dot(uToRest,vec4(position,1.));');
   s.fragmentShader='varying float vSide;uniform float uHalf;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(vSide>uHalf)discard;');
  };
  o.material=m;anatomy.push({mesh:o,layer});
 });

 // ---- reading the posed body on the CPU, for touch and for the live curves ----
 const M=skeleton.boneMatrices;
 function pose(points,joint,weight,out,total,unit=1/255){
  for(let i=0;i<total;i++){
   const a=i*3,b=i*4,x=points[a],y=points[a+1],z=points[a+2];let X=0,Y=0,Z=0;
   for(let k=0;k<4;k++){const w=weight[b+k]*unit;if(!w)continue;const m=joint[b+k]*16;
    X+=w*(M[m]*x+M[m+4]*y+M[m+8]*z+M[m+12]);Y+=w*(M[m+1]*x+M[m+5]*y+M[m+9]*z+M[m+13]);Z+=w*(M[m+2]*x+M[m+6]*y+M[m+10]*z+M[m+14])}
   out[a]=X;out[a+1]=Y;out[a+2]=Z;
  }
  return out;
 }
 let solid=null;
 function solids(){
  if(solid)return solid;
  const order=new Map(pack.joints.map((k,i)=>[k,i])),v=new T.Vector3();
  solid=anatomy.map(({mesh,layer})=>{
   const A=mesh.geometry.attributes,c=A.position.count,p=new Float32Array(c*3),j=new Uint16Array(c*4),w=new Float32Array(c*4),cell=new Uint16Array(c);
   const map=mesh.skeleton.bones.map(b=>order.get(b.name)),names=mesh.skeleton.bones.map(b=>rig.joints[rig.index.get(b.name)].position);
   for(let i=0;i<c;i++){
    // Undo the file's own storage scale: rest = joint + inverse bind · point.
    const b0=A.skinIndex.getX(i);v.fromBufferAttribute(A.position,i).applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[b0]).add(names[b0]);
    p[i*3]=v.x;p[i*3+1]=v.y;p[i*3+2]=v.z;cell[i]=Math.floor(A.uv.getX(i)*cells);
    for(let k=0;k<4;k++){j[i*4+k]=map[A.skinIndex.getComponent(i,k)];w[i*4+k]=A.skinWeight.getComponent(i,k)}
   }
   return {layer,p,j,w,cell,c,index:mesh.geometry.index.array,out:new Float32Array(c*3)};
  });
  return solid;
 }
 return {sex,root,bones,skeleton,rig,meta,gltf,skin,ghost,eyes,hair,hairColour,anatomy,half,pack,rest,pose,solids,reshape,shape,paint:paintAll,byCell,colour,picked,bend,position,fixed};
}
