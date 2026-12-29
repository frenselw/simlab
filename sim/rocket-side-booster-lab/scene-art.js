import * as THREE from './vendor/three-0.185.1/three.module.min.js';
import {createTerrain,geographicGLSL,groundLight,orbitalLighting,terrainSlopeDetail,surfaceUniforms,surfaceTextureBytes,regionalSurfaceTexture,createRegionalSurfaceTexture,createWorldSurfaceTexture,launchFacilities,launchRoads} from './terrain.js';
import {createGlobalTerrain} from './global-terrain.js';
import {createTerrainDetail} from './terrain-detail.js';
import {moonLighting} from './lunar-globe.js';
import {nightShader,nightUniforms,eclipse} from './night-light.js';
import {woodlandShape} from './forest.js';
import {createMeadow,paintCloudAtlas} from './meadow.js';
const P=window.RocketParts,cache=new Map(),canvasMaps=new Map(),lostCanvases=new Set();
export const artRecovery=new EventTarget();
export function artTexturesReady(){return lostCanvases.size===0&&[...canvasMaps.keys()].every(c=>!c.getContext('2d')?.isContextLost?.());}
export function restoreArtTextures(){for(const repaint of canvasMaps.values())repaint();for(const texture of cache.values())texture.needsUpdate=true;}
const compact=innerWidth<960||matchMedia('(pointer: coarse)').matches,loader=new THREE.TextureLoader();
async function asset(name,signal,cacheMode='default'){
 const response=await fetch(new URL('./assets/'+name,import.meta.url),{signal,cache:cacheMode});
 if(!response.ok)throw Error(name+' unavailable');
 return response;
}
async function artTexture(name,signal,cacheMode){
 const url=URL.createObjectURL(await (await asset(name,signal,cacheMode)).blob());
 try{return await loader.loadAsync(url);}finally{URL.revokeObjectURL(url);}
}
async function optionalStars(signal,cacheMode){
 // A stalled download or image decoder must not hold up the launch pad.
 const request=new AbortController(),cancel=()=>request.abort();
 signal.addEventListener('abort',cancel,{once:true});
 const deadline=setTimeout(cancel,6000);
 try{
  const stopped=new Promise((_,reject)=>request.signal.addEventListener('abort',()=>reject(request.signal.reason),{once:true}));
  const loaded=artTexture('starfield.webp',request.signal,cacheMode).then(texture=>{
   if(request.signal.aborted)texture.dispose();
   return texture;
  });
  return await Promise.race([loaded,stopped]);
 }catch(error){
  if(signal.aborted)throw error;
  // Keep the painted band and seeded stars without the photographic layer.
  const empty=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  empty.needsUpdate=true;
  return empty;
 }finally{clearTimeout(deadline);signal.removeEventListener('abort',cancel);}
}
async function compactAsset(name,signal,cacheMode,limit){
 const response=await asset(name,signal,cacheMode);
 const compressed=await RocketSurfaceCodec.readBytes(response.body,limit);
 return (await RocketSurfaceCodec.gunzip(compressed,limit)).slice().buffer;
}
let dayMap,weatherTexture,starMap,geography,terrainBuffer,globalBuffer,baseAttempted=false;
export async function loadFlightArt(){
 const cacheMode=baseAttempted?'reload':'default';
 baseAttempted=true;
 const abort=new AbortController(),{signal}=abort;
 const names=[compact?'earth-2k.webp':'earth-4k.webp','clouds.webp','starfield.webp'];
 try{
  const [textures,site,region,global]=await Promise.all([
   Promise.all(names.map(name=>name==='starfield.webp'?optionalStars(signal,cacheMode):artTexture(name,signal,cacheMode))),
   compactAsset('geography-v2.gz',signal,cacheMode,32768).then(b=>JSON.parse(new TextDecoder().decode(b))),
   compactAsset('region-mesh-v2.gz',signal,cacheMode,1200000),
   compactAsset('global/coarse.bin.gz',signal,cacheMode,2200000),
   window.RocketSurface.ready()
  ]);
  [dayMap,weatherTexture,starMap]=textures;geography=site;terrainBuffer=region;globalBuffer=global;
  textures.forEach((texture,i)=>{texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;cache.get(names[i])?.dispose();cache.set(names[i],texture);});
  surfaceUniforms.uOrbitalMap.value=dayMap;
  if(!cache.has('world-surface'))cache.set('world-surface',createWorldSurfaceTexture());
 }catch(error){abort.abort();throw error;}
}
export async function loadRegionalSurface(signal){
 const texture=await createRegionalSurfaceTexture(signal);
 if(!texture)return;
 if(signal.aborted){texture.dispose();return;}
 cache.set('regional-surface',texture);regionalSurfaceTexture.value=texture;surfaceUniforms.uRegionalSurfaceReady.value=1;
}
async function loadGlobalDetail(signal){
 const metadata=JSON.parse(new TextDecoder().decode(await compactAsset('global-detail/tiles.json.gz',signal,'default',200000)));
 if(signal.aborted)throw new DOMException('Cancelled','AbortError');
 const detail=createTerrainDetail(metadata),[atlas,lookup]=detail.textures;
 surfaceUniforms.uDetailAtlas.value=atlas;surfaceUniforms.uDetailLookup.value=lookup;surfaceUniforms.uDetailEnabled.value=1;
 cache.set('global-normal-atlas',atlas);cache.set('global-normal-lookup',lookup);
 return detail;
}
// Sky and ground have independent samplers of the same 128×128 grain.
export function textureBudget(){return 2*surfaceTextureBytes+[...cache.values()].reduce((bytes,t)=>bytes+t.image.width*t.image.height*(t.format===THREE.RGFormat?2:4)*(t.generateMipmaps?4/3:1),0);}

export function material(color,extra={}){const {roughness=.65,metalness=.12,...options}=extra;return new THREE.MeshPhongMaterial({color,shininess:Math.max(2,(1-roughness)*60),specular:new THREE.Color('#ffffff').multiplyScalar(.06+metalness*.25),...options});}
export function dispose(group){const geometries=new Set(),materials=new Set();group.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}
export function createParachute(){
 const group=new THREE.Group();group.position.y=3.2;group.userData.recoveryDecoration=true;group.landingAge=Infinity;
 const dome=new THREE.SphereGeometry(1,48,12,0,Math.PI*2,.08,Math.PI/2-.08),geometry=dome.toNonIndexed();dome.dispose();const colors=[],red=new THREE.Color('#f14e32'),white=new THREE.Color('#fff3d6'),uv=geometry.attributes.uv;
 for(let i=0;i<uv.count;i+=3){const u=(uv.getX(i)+uv.getX(i+1)+uv.getX(i+2))/3,t=1-(uv.getY(i)+uv.getY(i+1)+uv.getY(i+2))/3,sector=Math.floor(u*24),band=Math.floor(t*12),color=(band<4&&sector%2===0||band>=5&&band<9&&sector%2===1)?red:white;for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b);}
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));const cloth=new THREE.Mesh(geometry,material('#ffffff',{vertexColors:true,side:THREE.DoubleSide,roughness:.95,metalness:0}));cloth.name='parachute-cloth';
 const seamUV=[];for(let i=0;i<24;i++)for(let j=0;j<12;j++)seamUV.push([i*Math.PI/12,j/12],[i*Math.PI/12,(j+1)/12]);for(const t of [0,4/12,5/12,9/12,1])for(let i=0;i<96;i++)seamUV.push([i*Math.PI/48,t],[(i+1)*Math.PI/48,t]);
 const seamGeometry=new THREE.BufferGeometry(),ropeGeometry=new THREE.BufferGeometry();seamGeometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(seamUV.length*3),3));ropeGeometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(24*6*2*3),3));
 const seams=new THREE.LineSegments(seamGeometry,new THREE.LineBasicMaterial({color:'#b6b9b3',transparent:true,opacity:.65})),lines=new THREE.LineSegments(ropeGeometry,new THREE.LineBasicMaterial({color:'#eee9db',transparent:true,opacity:.85}));seams.name='parachute-seams';lines.name='parachute-lines';lines.userData.ropeCount=24;for(const mesh of [cloth,seams,lines]){mesh.frustumCulled=false;group.add(mesh);}
 const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);},v=new THREE.Vector3(),n=new THREE.Vector3(),end=new THREE.Vector3();let lastStatus,lastAir,landing;
 group.landingDuration=5.5;
 group.advance=dt=>{if(!Number.isFinite(dt)||dt<=0||group.landingAge>=group.landingDuration)return false;group.landingAge=Math.min(group.landingDuration,group.landingAge+dt);return true;};
 // shortcut: gusts deform cloth only; add a wind field before modelling lateral drift.
 group.update=(f,reducedMotion,live)=>{
  const c=f.capsule.chute,O=window.RocketOrbit,R=window.RocketRecovery,orbit=O.elements(f.state),air=window.RocketModel.atmosphere(orbit.height),landed=f.status==='landed';
  group.landingDuration=reducedMotion?.45:5.5;
  if(landed&&lastStatus!=='landed'){
   const continuing=live&&lastStatus==='flying'&&lastAir&&c.phase!=='stowed';group.landingAge=continuing?0:group.landingDuration;
   landing=continuing?{...lastAir,cloth:geometry.attributes.position.array.slice(),normals:geometry.attributes.normal.array.slice(),seams:seamGeometry.attributes.position.array.slice(),ropes:ropeGeometry.attributes.position.array.slice()}:null;
  }
  lastStatus=f.status;if(!landed){group.landingAge=Infinity;landing=null;}if(landed&&!live){group.landingAge=group.landingDuration;landing=null;}
  group.visible=c.phase!=='stowed'&&!['destroyed','impact'].includes(f.status);if(!group.visible)return;
  const age=Math.max(0,f.t-(c.since??f.t)),extraction=c.phase==='drogue-opening'?smooth(age/.55):1,main=c.phase==='main-opening'?.3+.25*smooth(age/1.3)+.45*smooth((age-1.5)/2.5):c.phase==='main'?1:.3,fill=c.phase==='drogue-opening'?smooth((age-.55)/1.45):1;
  let flow=air>1e-5?R.chuteLoad(f):0,wind=landed?(landing?.wind??lastAir?.wind??0):Math.atan2(Math.sin(f.attitude-Math.atan2(f.state[4],f.state[3])-Math.PI),Math.cos(f.attitude-Math.atan2(f.state[4],f.state[3])-Math.PI));
  const radius=(c.phase==='drogue-opening'?.045+.255*fill:main)*(.12+.88*flow),breath=reducedMotion?1:1+.012*Math.sin(f.t*2.2)*flow,fullLine=c.phase==='main-opening'?2.04+4.76*smooth(age/1.1):6.8*main;
  let rScale=radius*breath,height=3*radius*fill*flow+.7*(1-fill*flow),line=(.15+(fullLine-.15)*extraction)*(.55+.45*flow),lineY=line,offsetX=.65*(1-extraction)-.8*(1-flow)*Math.sign(wind||1);
  const sag=Math.max(-1.8,Math.min(1.8,wind));let tilt=sag+Math.atan2(Math.sin(wind-sag),Math.cos(wind-sag))*flow+(reducedMotion?0:(.035*Math.sin(f.t*.8)+.018*Math.sin(f.t*1.7))*flow),clock=f.t,slack=0,settle=0,collapse=0;
  if(landed){
   const origin=landing||lastAir||{rScale:main,height:3*main,line:fullLine,lineY:fullLine,offsetX:0,tilt:0,flow:1,time:f.t,wind:0},t=reducedMotion?5.5:group.landingAge/group.landingDuration*5.5,deflate=smooth((t-.15)/2.4),sink=smooth((t-.08)/3.4),side=Math.sign(origin.offsetX-Math.sin(origin.tilt)*origin.lineY)||-Math.sign(origin.wind)||1;
   slack=smooth(t/1.6);settle=smooth((t-2.6)/2.9);collapse=smooth(t/5.5);flow=origin.flow*(1-deflate);clock=origin.time+Math.min(group.landingAge,group.landingDuration);
   rScale=origin.rScale*(1-.12*deflate-.18*settle);height=origin.height*(1-deflate)+.08*deflate;line=origin.line*(1-.6*slack);lineY=origin.lineY*(1-sink)-3.235*sink;offsetX=origin.offsetX+side*(6.9*smooth(t/2)-1.1*settle);tilt=origin.tilt*(1-sink)+side*.42*Math.sin(Math.PI*sink)*(1-settle);
  }
  const cos=Math.cos(tilt),sin=Math.sin(tilt),ground=group.userData.ground,normal=ground?.normal||new THREE.Vector3(0,1,0),level=ground?.level??-.055;
  const contact=(out,lift,rest=0)=>{const distance=normal.x*out.x+normal.y*(out.y+group.position.y)+normal.z*out.z-level;if(distance<lift)out.addScaledVector(normal,lift-distance);else if(rest>0)out.addScaledVector(normal,(lift-distance)*rest);return out;};
  const point=(phi,t,out,offset=0)=>{
   const angle=.08+(Math.PI/2-.08)*t,wave=reducedMotion?0:Math.sin(phi*6+clock*4)*(.065+.09*slack)*t**4*(.25+.75*flow)*(1-settle),crumple=slack*(1-flow),fold=settle*(.04+.22*Math.sin(phi*7+t*11+(1-settle)*Math.sin(clock)*.3)**2+.1*Math.cos(phi*3+t*17)**2),r=6*Math.sin(angle)*rScale*(1+.008*Math.sin(phi*24)**2)*(1-.15*crumple*Math.sin(phi*3+t*4)**2-settle*(.12+.12*Math.sin(phi*3+.8)**2+.08*Math.sin(phi*7+t*8)**2)),x=-r*Math.cos(phi),y=lineY+height*Math.cos(angle)+wave+fold+(1-settle)*crumple*(.75*Math.sin(phi*3+t*8)+.3*Math.sin(phi*7+t*3))*t**1.2,z=r*Math.sin(phi);
   out.set(x*cos-y*sin+offsetX,x*sin+y*cos+offset,z);if(landed)contact(out,.012+offset+fold,settle);return out;
  };
  for(let i=0;i<uv.count;i++){const phi=uv.getX(i)*Math.PI*2,t=1-uv.getY(i),a=.08+(Math.PI/2-.08)*t;point(phi,t,v);geometry.attributes.position.setXYZ(i,v.x,v.y,v.z);n.set(-Math.cos(phi)*Math.sin(a)/Math.max(.03,6*rScale),Math.cos(a)/Math.max(.05,height),Math.sin(phi)*Math.sin(a)/Math.max(.03,6*rScale)).normalize();const nx=n.x;n.x=nx*cos-n.y*sin;n.y=nx*sin+n.y*cos;geometry.attributes.normal.setXYZ(i,n.x,n.y,n.z);}
  seamUV.forEach(([phi,t],i)=>{point(phi,t,v,.012);seamGeometry.attributes.position.setXYZ(i,v.x,v.y,v.z);});
  let k=0;for(let i=0;i<24;i++){const phi=i*Math.PI/12;point(phi,1,end);const x=-.15*Math.cos(phi),z=.15*Math.sin(phi);for(let j=0;j<6;j++)for(const u of [j/6,(j+1)/6]){
   v.set(x+(end.x-x)*u,end.y*u+((1-flow)*.8-slack*1.8)*Math.sin(Math.PI*u),z+(end.z-z)*u);
   if(landed){const distance=Math.max(.01,Math.hypot(end.x,end.z)),sx=1.65*end.x/distance,sz=1.65*end.z/distance,sy=Math.max(-.4,end.y*.35),a=Math.min(1,u/.35),b=Math.max(0,(u-.35)/.65),weight=smooth((group.landingAge/group.landingDuration*5.5-.6)/2.1);n.set(u<=.35?x+(sx-x)*a:sx+(end.x-sx)*b,u<=.35?sy*a+.2*Math.sin(Math.PI*a):sy+(end.y-sy)*b-slack*1.8*Math.sin(Math.PI*b),u<=.35?z+(sz-z)*a:sz+(end.z-sz)*b);v.lerp(n,weight);contact(v,.008,settle*Math.max(0,(u-.35)/.65));}
   ropeGeometry.attributes.position.setXYZ(k++,v.x,v.y,v.z);
  }}
  // Preserve the rendered airborne pose while pressure and rope tension start to release.
  const handoff=landing?(reducedMotion?(group.landingAge<group.landingDuration/2?0:1):smooth(group.landingAge/.45)):1;
  if(handoff<1)for(const [g,from]of [[geometry,landing.cloth],[seamGeometry,landing.seams],[ropeGeometry,landing.ropes]]){const positions=g.attributes.position.array;for(let i=0;i<positions.length;i++)positions[i]=from[i]+(positions[i]-from[i])*handoff;}
  if(landed){geometry.computeVertexNormals();if(handoff<1){const normals=geometry.attributes.normal;for(let i=0;i<normals.count;i++){n.fromBufferAttribute(normals,i).multiplyScalar(handoff).addScaledVector(v.fromArray(landing.normals,i*3),1-handoff).normalize();normals.setXYZ(i,n.x,n.y,n.z);}}}
  for(const g of [geometry,seamGeometry,ropeGeometry])g.attributes.position.needsUpdate=true;geometry.attributes.normal.needsUpdate=true;
  const fading=landed&&reducedMotion&&landing&&group.landingAge<group.landingDuration,opacity=fading?smooth(Math.abs(1-2*group.landingAge/group.landingDuration)):1;
  if(fading&&!cloth.material.transparent){cloth.material.transparent=true;cloth.material.needsUpdate=true;}cloth.material.opacity=opacity;seams.material.opacity=.65*opacity;lines.material.opacity=.85*opacity;cloth.material.depthWrite=opacity===1;
  group.motion={radiusScale:rScale,lineLength:line,fill,flow,collapse,slack,settle,tilt,extraction,landed,floorSlope:ground?.slope||0};
  if(!landed)lastAir={rScale,height,line,lineY,offsetX,tilt,flow,time:f.t,wind};
 };
 return group;
}
export function createReentryEffects(){
 const group=new THREE.Group();group.position.y=1.4;
 const time={value:0},level={value:0};
 const plasma=(profile,wake)=>{
   const mat=new THREE.MeshBasicMaterial({transparent:true,side:wake?THREE.DoubleSide:THREE.FrontSide,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
   mat.customProgramCacheKey=()=>wake?'entry-wake':'entry-shock';
   mat.onBeforeCompile=shader=>{
     shader.uniforms.uEntryTime=time;shader.uniforms.uEntryLevel=level;
     shader.vertexShader='varying vec2 vPlasma; varying float vFacing;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
       vPlasma=uv;
       vFacing=abs(dot(normalize(normalMatrix*normal),normalize(mvPosition.xyz)));`);
     shader.fragmentShader='uniform float uEntryTime,uEntryLevel; varying vec2 vPlasma; varying float vFacing;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
       float a=vPlasma.x*6.2831853, s=vPlasma.y;
       float wave=sin(a*7.0+s*12.0-uEntryTime)+.55*sin(a*13.0-s*18.0+uEntryTime*.7);
       float bands=.50*smoothstep(-.17,.09,wave)+.50*smoothstep(.79,1.06,wave);
       ${wake?`
       float fade=smoothstep(0.0,.17,s)*pow(1.0-s,1.9);
       diffuseColor.rgb=mix(vec3(.97,.046,.021),vec3(1.0,.55,.096),bands);
       diffuseColor.a*=uEntryLevel*fade*(.055+.24*bands)*(.65+.35*vFacing);
       `:`
       float fade=smoothstep(0.0,.18,s)*(1.0-smoothstep(.66,1.0,s));
       float rim=smoothstep(.025,.24,vFacing)*(1.0-smoothstep(.33,.94,vFacing));
       diffuseColor.rgb=mix(vec3(1.0,.083,.016),vec3(1.0,.77,.34),
         clamp((.30+.32*bands)*uEntryLevel,0.0,1.0));
       diffuseColor.a*=uEntryLevel*fade*(.045+.45*rim)*(.60+.40*bands);
       `}`);
   };
   return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),32),mat);
 };
 const glow=plasma([[0,-1.92],[.7,-1.88],[1.28,-1.73],[1.62,-1.52],[1.81,-1.22],[1.90,-.82],[1.97,-.35]],false);
 glow.name='reentry-bow';
 const flow={value:new THREE.Vector3(0,-1,0)},skinMaterial=new THREE.MeshBasicMaterial({color:'#ff8c42',transparent:true,opacity:0,depthWrite:false,blending:THREE.NormalBlending,toneMapped:false});
 skinMaterial.onBeforeCompile=shader=>{shader.uniforms.uEntryFlow=flow;shader.vertexShader='varying vec3 vEntryNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvEntryNormal=normal;');shader.fragmentShader='uniform vec3 uEntryFlow;varying vec3 vEntryNormal;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=pow(max(0.0,dot(normalize(vEntryNormal),uEntryFlow)),1.5);');};
 const skin=new THREE.Mesh(new THREE.CylinderGeometry(1.27,1.42,2.02,32,1,true),skinMaterial),nose=new THREE.Mesh(new THREE.SphereGeometry(1.27,32,16,0,Math.PI*2,0,Math.PI/2),skinMaterial);skin.position.y=-.4;nose.position.y=.6;skin.name='reentry-skin';nose.name='reentry-nose';
 const wakeFrame=new THREE.Group(),wake=plasma([[1.77,-1.25],[1.84,-.78],[1.72,-.05],[1.47,.9],[1.36,2.2],[1.45,4.1],[1.75,6],[2.1,8.5]],true);
 wake.name='reentry-wake';
 wakeFrame.add(glow,wake);group.add(skin,nose,wakeFrame);
 group.userData={recoveryDecoration:true,time,level,flow,skinMaterial,glow,wake,wakeFrame};
 return group;
}
export function fadeEnvironment(group,opacity){
 if(group.artOpacity===opacity)return;group.artOpacity=opacity;
 group.traverse(o=>{for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[]){const base=m.userData.environmentBase??={opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite},transparent=base.transparent||opacity<1;if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true;}m.opacity=base.opacity*opacity;m.depthWrite=base.depthWrite&&opacity===1;}});
}
function random(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function canvasMap(key,width,height,paint){
 if(cache.has(key))return cache.get(key);const c=document.createElement('canvas'),repaint=()=>{c.width=width;c.height=height;paint(c.getContext('2d'),width,height,random(731+key.length*97));};repaint();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=['metal','small','large','payload','separator'].includes(key)?2:1;cache.set(key,t);canvasMaps.set(c,repaint);
 c.addEventListener('contextlost',()=>{lostCanvases.add(c);artRecovery.dispatchEvent(new Event('lost'));});c.addEventListener('contextrestored',()=>{lostCanvases.delete(c);artRecovery.dispatchEvent(new Event('restored'));});return t;
}
function surface(key){return canvasMap(key,compact?256:512,compact?256:512,(x,w,h,rng)=>{
 x.scale(w/512,h/512);w=h=512;
 const metal=key==='metal',ground=key==='concrete'||key==='grass';x.fillStyle=metal?'#84939c':key==='grass'?'#d1d5bc':key==='concrete'?'#c2c7c5':'#e9eee9';x.fillRect(0,0,w,h);
 for(let i=0;i<(ground?5500:1800);i++){const shade=Math.floor(110+rng()*100);x.fillStyle=`rgba(${shade},${shade},${shade},${metal?.13:.07})`;x.fillRect(rng()*w,rng()*h,ground?1+rng()*3:w,metal?1:1+rng()*2);}
 if(key==='grass')return;
 if(key==='concrete'){x.strokeStyle='#7f91913b';x.lineWidth=2;for(let a=0;a<=w;a+=128){x.beginPath();x.moveTo(a,0);x.lineTo(a,h);x.moveTo(0,a);x.lineTo(w,a);x.stroke();}return;}
 if(metal){x.strokeStyle='#c8d2d34d';for(let y=0;y<h;y+=8){x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke();}return;}
 const sheen=x.createLinearGradient(0,0,w,0);sheen.addColorStop(0,'#d6e0da80');sheen.addColorStop(.35,'#ffffff70');sheen.addColorStop(.72,'#96b5b426');sheen.addColorStop(1,'#d6e0da80');x.fillStyle=sheen;x.fillRect(0,0,w,h);
 x.strokeStyle='#9daead';x.lineWidth=2;for(let i=0;i<2;i++){const a=i*w/2;x.beginPath();x.moveTo(a,0);x.lineTo(a,h);x.stroke();for(let y=12;y<h;y+=28){x.fillStyle='#798d90';x.beginPath();x.arc(a+5,y,1.7,0,Math.PI*2);x.fill();}}
 for(const y of [18,h-18]){x.fillStyle='#c1cdcd';x.fillRect(0,y-4,w,8);for(let a=10;a<w;a+=18){x.fillStyle='#667a7b';x.fillRect(a,y-1,3,2);}}
 if(key==='separator'){for(let a=10;a<w;a+=16){x.fillStyle='#b0bfbd';x.fillRect(a,45,3,h-90);}return;}
 if(key!=='payload'){x.fillStyle='#38565c';x.font='700 39px sans-serif';x.textAlign='center';for(const a of [128,384])x.fillText('SIMLAB',a,205,190);}
 if(key==='payload'){x.fillStyle='#baa86e';x.fillRect(0,h-80,w,52);x.strokeStyle='#e4d7ab';for(let y=h-78;y<h-28;y+=8){x.beginPath();x.moveTo(0,y);x.lineTo(w,y);x.stroke();}}
 });}
function instances(parent,geometry,mat,rows){const mesh=new THREE.InstancedMesh(geometry,mat,rows.length),o=new THREE.Object3D();rows.forEach((r,i)=>{o.position.set(r[0],r[1],r[2]);o.scale.set(r[3],r[4],r[5]);o.rotation.set(r[6]||0,r[7]||0,r[8]||0);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);if(r[9])mesh.setColorAt(i,new THREE.Color(r[9]));});mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;parent.add(mesh);return mesh;}

export function createRelief(sun){return createTerrain(terrainBuffer,sun);}
function coast(z){const rows=geography.coastRows;let i=0;while(i<rows.length-2&&rows[i+1].z<z)i++;const a=rows[i],b=rows[i+1],t=THREE.MathUtils.clamp((z-a.z)/(b.z-a.z),0,1);return THREE.MathUtils.lerp(a.x??-120000,b.x??-120000,t);}
export const skyDisc=`
float discOffset(vec3 ray, vec4 disc){
 return dot(ray,disc.xyz)>0.0 ? length(cross(ray,disc.xyz)) : 1.0;
}`;
export const skyCover=`
uniform mat3 uSurfaceRotation;
uniform sampler2D uWeather;
uniform vec3 uObserver;
uniform float uSpace;
${geographicGLSL}
float cloudCover(vec3 ray,out vec3 cloudUp){
 cloudUp=vec3(0.,1.,0.);
 float eyeRadius=length(uObserver);
 if(eyeRadius>=1.00225||ray.y<=-.08||uOrbitSky>.5)return 0.;
 float b=dot(ray,uObserver);
 float t=sqrt(max(0.,b*b+1.00225*1.00225-eyeRadius*eyeRadius))-b;
 cloudUp=normalize(uObserver+ray*t);
 vec3 p=transpose(uSurfaceRotation)*cloudUp;
 float cloud=textureLod(uWeather,geographicUv(geographicDirection(p)),0.).a;
 return smoothstep(.17,.75,cloud)*smoothstep(.00004,.00038,t)*smoothstep(-.08,.18,ray.y)
       *(1.-smoothstep(1.0018,1.00225,eyeRadius));
}
float starContrast(vec3 ray){
 if(uCelestial<.5)return 1.;
 float sun=discOffset(ray,uSunDisc),moon=discOffset(ray,uMoonDisc);
 float solar=dot(ray,uSunDisc.xyz)>0.0?smoothstep(uSunDisc.w,max(.11,uSunDisc.w+.01),sun):1.;
 float lunar=1.-(1.-smoothstep(uMoonDisc.w,.135,moon))*(1.-uSpace)*uMoonSource.w;
 return solar*lunar;
}
float starTransmission(vec3 ray){vec3 up;return (1.-cloudCover(ray,up))*starContrast(ray);}
`;
export function createSky(){
 const sky=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
  uniforms:{...nightUniforms,uEclipse:eclipse,uMap:{value:starMap},uSpace:{value:0},uOrbitSky:{value:0},uSkyTangent:{value:new THREE.Vector2()},uSkyBasis:{value:new THREE.Matrix3()},uDaylight:{value:1},uCelestial:{value:0},uSolarArt:{value:0},uSunDisc:{value:new THREE.Vector4()},uMoonDisc:{value:new THREE.Vector4()},uMoonLight:{value:new THREE.Vector3()},uObserver:{value:new THREE.Vector3()},uStarFrame:nightUniforms.uToStars},depthWrite:false,depthTest:false,
  vertexShader:`uniform mat3 uSkyBasis;uniform vec2 uSkyTangent;varying vec3 vDirection;void main(){vDirection=uSkyBasis*vec3(position.xy*uSkyTangent,-1.0);gl_Position=vec4(position.xy,1.0,1.0);}`,
  fragmentShader:`uniform sampler2D uMap,uDust;
uniform float uElevation;
uniform float uOrbitSky,uDaylight,uCelestial;
uniform float uSolarArt;
uniform vec4 uSunDisc,uMoonDisc;
uniform vec3 uMoonLight;
uniform mat3 uStarFrame;
varying vec3 vDirection;
${nightShader}
${skyDisc}
${skyCover}
${moonLighting}
void main(){
 vec3 ray=normalize(vDirection);
 // The star field, twilight ribbon and painted cirrus are all world aligned.
 float twilight=(1.-smoothstep(.01,.27,abs(uElevation)))*(1.-uSpace);
 float zenith=smoothstep(.0,.8,ray.y);
 vec3 day=mix(vec3(.96,.89,.65),vec3(.30,.75,.89),smoothstep(-.035,.18,ray.y));
 day=mix(day,vec3(.018,.26,.64),smoothstep(.14,.68,ray.y));
 day=mix(day,vec3(.017,.132,.42),.78*smoothstep(.46,.95,ray.y));
 float height=length(uObserver)-1.;
 vec3 air=mix(vec3(.40,.80,.88),vec3(.025,.215,.62),smoothstep(-.045,.56,ray.y));
 day=mix(day,air,smoothstep(.00022,.0017,height));
 float thin=smoothstep(.0012,.011,height);
 vec3 stratosphere=mix(vec3(.11,.42,.75),vec3(.004,.014,.074),smoothstep(-.15,.34,ray.y));
 day=mix(day,stratosphere,thin);
 day=mix(day,vec3(.97,.36,.15),twilight*(1.-zenith)*.67);
 vec3 stars=vec3(0.);
 if(uDaylight<1.||uSpace>.001){
 vec3 star=uStarFrame*ray;
 vec2 uv=vec2(atan(star.z,-star.x)/6.283185307+1.0,1.0-acos(clamp(star.y,-1.0,1.0))/3.141592654);
 // Wrap the gradients as well as the texture across the longitude seam.
 vec2 dx=dFdx(uv),dy=dFdy(uv);
 dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
 float lat=dot(star,galacticPole),x=star.x,z=dot(star,vec3(0.,.341743,.939793));
 float knot=sin(13.*x+4.*z+sin(23.*z))*.5+.5;
 float ridge=lat+.018*sin(z*8.+x*5.)+.008*sin(26.*x+lat*34.);
 float dust=1.-smoothstep(.005,.048,abs(ridge+.014*sin(14.*z+3.*x)));
 float veil=1.-smoothstep(.01,.16+.08*knot,abs(lat));
 float core=smoothstep(.2,.98,x);
 float band=veil*(.47+.26*x+.21*knot)*(1.-dust*(.38+.34*knot));
 vec3 atlas=textureGrad(uMap,uv,dx,dy).rgb;
 // Use the existing filtered grain, sampled in sky space so that the
 // fine structure stays put while rolling or crossing the UV seam.
 vec2 brush=vec2(z-.74*x,lat+.12*z*x)*vec2(2.7,4.9);
 vec2 bx=dFdx(brush),by=dFdy(brush);
 if(band>.001){
   vec4 wisps=textureGrad(uDust,brush,bx,by)-.5;
   float filament=textureGrad(uDust,brush.yx*2.3+wisps.rg*.28,bx.yx*2.3,by.yx*2.3).r-.5;
   band*=clamp(1.+wisps.b*1.4+filament*.97+wisps.a*.30,.38,1.75);
 }
 vec3 stardust=mix(vec3(.014,.017,.028),vec3(.029,.024,.030),core)*band;
 stars=atlas*vec3(.68,.76,.94)+stardust;
 }
 vec3 up;
 float cover=cloudCover(ray,up);
 vec3 night=vec3(.004,.007,.020)+stars*starContrast(ray);
 vec3 groundNight=vec3(.009,.018,.054)+night*.58+vec3(.31,.094,.066)*twilight*(1.-zenith);
 if(cover>0.){
   vec4 source=lunarRay(up*1.00225);
   vec3 haze=vec3(.021,.036,.076)*(1.+starFill(up))+.033*moonDiffuse(source,up);
   day=mix(day,vec3(.63,.81,.90),.26*cover);
   groundNight=mix(groundNight,haze,cover);
 }
 vec3 color=mix(mix(groundNight,day,uDaylight),night,uSpace);
 // The original day palette is display-referred. Never composite untonemapped stars over it.
 float paint=(1.-smoothstep(.0,.45,uSpace))*uDaylight;
 if(uCelestial>.5){
  float sun=discOffset(ray,uSunDisc),moon=discOffset(ray,uMoonDisc);
  paint*=smoothstep(.01,.032,sun)*smoothstep(uMoonDisc.w,uMoonDisc.w+.003,moon);
  float sunEdge=fwidth(sun)*.5,moonEdge=fwidth(moon)*.5;
  float along=-dot(uObserver,ray);
  bool blocked=uOrbitSky<.5 && along>0.0 && along*along>max(0.0,dot(uObserver,uObserver)-1.0);
  if(!blocked){
   if(uMoonDisc.w>0.0&&moon<uMoonDisc.w+moonEdge){
    vec3 offset=(ray-dot(ray,uMoonDisc.xyz)*uMoonDisc.xyz)/uMoonDisc.w;
    vec3 normal=offset-uMoonDisc.xyz*sqrt(max(0.0,1.0-dot(offset,offset)));
    vec3 lunar=shadeMoon(moonGray,dot(normal,uMoonLight));
    lunar=mix(lunar,color+lunar*.85,uDaylight*(1.0-uSpace));
    color=mix(color,lunar,1.0-smoothstep(uMoonDisc.w-moonEdge,uMoonDisc.w+moonEdge,moon));
   }
   float glow=max(.025,2.5*uSunDisc.w);
   if(dot(ray,uSunDisc.xyz)>0.0&&sun<glow){
    vec3 behind=color;
    color+=vec3(.42,.30,.15)*(1.0-smoothstep(uSunDisc.w,glow,sun));
    float r=sun/max(.00001,uSunDisc.w),edge=max(.000001,sunEdge);
    float diameter=uSunDisc.w/edge;
    vec3 disk=vec3(4.0,3.4,2.6);
    if(uSolarArt>.5&&r<1.2){
     float grain=smoothstep(13.,19.,diameter)*sin(8500.*ray.x)*sin(6100.*ray.y);
     disk=mix(disk,vec3(3.,2.1,1.12)*(1.-.43*r*r+.07*grain),smoothstep(1.7,2.3,diameter));
    }
    color=mix(color,disk,1.0-smoothstep(uSunDisc.w-edge,uSunDisc.w+edge,sun));
    if(uMoonDisc.w>0.)color=mix(behind,color,smoothstep(uMoonDisc.w-moonEdge,uMoonDisc.w+moonEdge,moon));
   }
  }
 }
 gl_FragColor=vec4(color,1.0);
#include <tonemapping_fragment>
 gl_FragColor.rgb=mix(gl_FragColor.rgb,day,paint);
#include <colorspace_fragment>}`
 }));
 sky.material.uniforms.uElevation={value:1};
 // Share the immutable seed pixels, not the mutable terrain sampler. Updating
 // the local surface must never repaint the Milky Way in an orbital view.
 const grain=surfaceUniforms.uSurfaceMap.value;
 const dust=new THREE.DataTexture(grain.image.data,grain.image.width,grain.image.height);
 dust.wrapS=dust.wrapT=THREE.RepeatWrapping;
 dust.magFilter=THREE.LinearFilter;dust.minFilter=THREE.LinearMipmapLinearFilter;
 dust.generateMipmaps=true;dust.needsUpdate=true;
 sky.material.uniforms.uDust={value:dust};
 sky.material.addEventListener('dispose',()=>dust.dispose());
 sky.material.uniforms.uSurfaceRotation=surfaceUniforms.uSurfaceRotation;
 sky.material.uniforms.uWeather={value:weatherTexture};
 sky.frustumCulled=false;
 return sky;
}
function planetGeometry(segments=compact?96:128){
 const rings=[0,.01,.1,1,10,100,300,800,2000,5000,12000,32000,60000,120000,240000,480000,960000,1280000].map(r=>r/P.R),edge=rings.at(-1);for(let i=1;i<=64;i++)rings.push(edge+(Math.PI-edge)*i/64);
 const g=new THREE.SphereGeometry(1,segments,rings.length-1),positions=g.attributes.position,normals=g.attributes.normal,uv=g.attributes.uv;
 // Dense rings near the launch pole keep one curved surface usable from metres to orbit.
 for(let i=0;i<positions.count;i++){const theta=rings[Math.floor(i/(segments+1))],phi=i%(segments+1)/segments*Math.PI*2,x=-Math.cos(phi)*Math.sin(theta),y=Math.cos(theta),z=Math.sin(phi)*Math.sin(theta);positions.setXYZ(i,x,y,z);normals.setXYZ(i,x,y,z);uv.setY(i,1-theta/Math.PI);}return g;
}
const planetVertex=`#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;varying vec3 vNormal;varying vec3 vWorld;varying vec3 vSurface;void main(){vUv=uv;vSurface=position;vec4 world=modelMatrix*vec4(position,1.0);vWorld=world.xyz;vNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
#include <logdepthbuf_vertex>
}`;
export async function createPlanet(){
 const sun=new THREE.Vector3(-.5,.3,1).normalize(),opacity={value:1};
 const shader=(map,cloud)=>new THREE.ShaderMaterial({uniforms:{...surfaceUniforms,uMap:{value:map},uSun:{value:sun},uSlopeDetail:terrainSlopeDetail,uCloud:{value:cloud?1:0},uOpacity:{value:1}},vertexShader:planetVertex,fragmentShader:groundLight+orbitalLighting+`
#include <logdepthbuf_pars_fragment>
uniform sampler2D uMap;
uniform vec3 uSun;
uniform float uCloud,uOpacity;
varying vec3 vNormal,vWorld,vSurface;
void main(){
 vec2 chart=mat2(.764842,-.644218,.644218,.764842)*vSurface.xz;
 vec3 point=vec3(chart.x,vSurface.y,chart.y),n=normalize(vNormal),eye=normalize(cameraPosition-vWorld);
 /* ground-contact-cut */
 float light=smoothstep(-.12,.7,dot(n,uSun)),alpha=1.0;
 vec3 color;
 if(uCloud>.5){
  vec4 tex=texture2D(uMap,geographicUv(normalize(geographicDirection(normalize(point)))));
  // Break the coarse weather map into soft-edged, sunlit shelves only
  // while individual banks resolve. The orbital map stays untouched.
  float footprint=groundPixel(normalize(point));
  float detail=1.-smoothstep(65.,530.,footprint);
  vec2 p=(point.xz+vec2(.39,-.51)*point.y)*6371000.;
  vec2 dx=dFdx(p),dy=dFdy(p);
  float cover=tex.a;
  if(detail>0.){
    vec3 bank=textureGrad(uSurfaceMap,p/226000.,dx/226000.,dy/226000.).rgb;
    mat2 turn=mat2(.8,.6,-.6,.8);
    float tuft=textureGrad(uSurfaceMap,turn*p/59000.+.31*(bank.rg-.5),turn*dx/59000.,turn*dy/59000.).b;
    float field=(bank.b-.5)*1.38+(tuft-.5)*1.14;
    // Scallop the perimeter without stamping the same outline across
    // the weather map. Fade the shortest strokes before they alias.
    float curl=textureGrad(uSurfaceMap,p/24700.+vec2(tuft,bank.b)*.28,dx/24700.,dy/24700.).r;
    field+=.72*(curl-.5)*(1.-smoothstep(95.,320.,footprint));
    float density=smoothstep(.26,.72,field+.48*tex.a);
    cover=mix(tex.a,tex.a*(.05+.76*density),detail);
  }
  vec3 cloud=mix(vec3(.35,.63,.82),vec3(1.34,1.31,1.21),smoothstep(.31,.51,cover));
  vec3 painted=mix(vec3(.31,.58,.76),vec3(1.04,1.22,1.27),smoothstep(.37,.48,cover));
  painted=mix(painted,vec3(1.55,1.49,1.30),smoothstep(.64,.73,cover));
  cloud=mix(cloud,painted,detail);
  tex.a=cover;
  vec4 source=lunarRay(n*1.0018);
  color=cloud*surfaceLight(n,n,uSun,source);
  // The soft side of a cloud can be lit just below the local horizontal.
  color+=cloud*moonTint*(.0035*source.w*(1.-light)*(1.-smoothstep(.0,.25,dot(n,source.xyz))));
  alpha=(.36*tex.a+.51*smoothstep(.15,.74,tex.a))*uOpacity;
 }else if(uOrbitalBlend>=1.0){
  color=shadeOrbitalSurface(n,point,vWorld,uSun);
 }else{
  color=shadeSurface(oceanAlbedo,n,n,point,vWorld,uSun,1.0);
  if(uOrbitalBlend>0.0)color=mix(color,shadeOrbitalSurface(n,point,vWorld,uSun),uOrbitalBlend);
 }
 float rim=pow(1.0-max(0.0,dot(n,eye)),4.0);
 color+=vec3(.037,.245,.50)*rim*light*(uCloud>.5?1.0:uOrbitalBlend);
 gl_FragColor=vec4(color,alpha);
#include <logdepthbuf_fragment>
#include <tonemapping_fragment>\n#include <colorspace_fragment>}`,transparent:cloud,depthWrite:!cloud});
 const earth=new THREE.Mesh(planetGeometry(),shader(dayMap,false)),clouds=new THREE.Mesh(new THREE.SphereGeometry(1,96,48),shader(weatherTexture,true));earth.rotation.z=0;clouds.renderOrder=-1;
 const halo=new THREE.Mesh(new THREE.SphereGeometry(1,64,32),new THREE.ShaderMaterial({uniforms:{uSun:{value:sun},uOpacity:{value:0}},vertexShader:planetVertex,fragmentShader:`#include <logdepthbuf_pars_fragment>
uniform vec3 uSun;uniform float uOpacity;varying vec3 vNormal;varying vec3 vWorld;void main(){vec3 n=normalize(vNormal);float angle=abs(dot(n,normalize(cameraPosition-vWorld)));float rim=smoothstep(.003,.152,angle)*(1.-smoothstep(.16,.42,angle));float sun=smoothstep(-.15,.15,dot(n,uSun))*(.25+.75*max(0.0,dot(n,uSun)));gl_FragColor=vec4(.10,.58,1.10,rim*sun*.92*uOpacity);\n#include <logdepthbuf_fragment>
#include <tonemapping_fragment>\n#include <colorspace_fragment>}`,side:THREE.BackSide,transparent:true,depthWrite:false}));
 // At the limb the sphere centre can be behind the camera. Sort the
 // atmosphere after clouds but before nearby transparent exhaust in every view.
 halo.renderOrder=-.25;
 earth.userData.farGeometry=earth.geometry;earth.userData.nearGeometry=compact?planetGeometry(48):earth.geometry;
 const globalTerrain=await createGlobalTerrain(globalBuffer,sun,loadGlobalDetail);
 earth.rotation.order='ZYX';return {earth,clouds,halo,sun,opacity,globalTerrain};
}
export function createPad(){
 const group=new THREE.Group(),add=(g,m,x,y,z)=>{const mesh=new THREE.Mesh(g,m);mesh.position.set(x,y,z);group.add(mesh);return mesh;},concrete=new THREE.MeshLambertMaterial({color:'#b8c6c5',map:surface('concrete')}),steel=material('#71848b',{map:surface('metal'),metalness:.7,roughness:.42});
 const apron=add(new THREE.CylinderGeometry(22,22,.16,64),concrete,0,-.7,0),side=add(new THREE.CylinderGeometry(8,8.3,.7,64,1,true),concrete,0,-.36,0);side.material=concrete;
 const markings=canvasMap('pad',1024,1024,(x,w,h,rng)=>{x.fillStyle='#c2cbca';x.fillRect(0,0,w,h);x.strokeStyle='#9aa9a6';x.lineWidth=2;for(const y of [180,840]){x.beginPath();x.moveTo(130,y);x.lineTo(894,y);x.stroke();}for(let i=0;i<1400;i++){x.fillStyle='#263f4212';x.fillRect(rng()*w,rng()*h,1+rng()*5,1+rng()*2);}x.translate(w/2,h/2);for(let i=0;i<72;i++){x.save();x.rotate(i*Math.PI/36);x.fillStyle=i%2?'#b8a46d':'#485963';x.fillRect(-9,-480,18,32);x.restore();}x.strokeStyle='#e4e8de';x.lineWidth=7;for(const r of [160,330]){x.beginPath();x.arc(0,0,r,0,Math.PI*2);x.stroke();}x.fillStyle='#42616a';x.font='700 110px sans-serif';x.textAlign='center';x.font='700 76px sans-serif';x.fillText('SIMLAB',0,290);});
 const deck=add(new THREE.RingGeometry(1.7,8,64),material('#ffffff',{map:markings,roughness:.85,side:THREE.DoubleSide}),0,.015,0);deck.rotation.x=-Math.PI/2;
 add(new THREE.CylinderGeometry(1.7,1.7,2.7,32,1,true),material('#566361',{side:THREE.DoubleSide}),0,-1.35,0);const throat=add(new THREE.CircleGeometry(1.7,32),material('#263a3d'),0,-2.7,0);throat.rotation.x=-Math.PI/2;
 const trench=new THREE.Group();group.add(trench);const channelMaterial=material('#78837b',{roughness:.95}),channelGeometry=new THREE.BufferGeometry();channelGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-1.8,-2.7,-1.5,1.8,-2.7,-1.5,-1.8,-2.7,-20,1.8,-2.7,-1.5,1.8,-2.7,-20,-1.8,-2.7,-20,-1.8,-2.7,-20,1.8,-2.7,-20,-1.8,-.1,-26,1.8,-2.7,-20,1.8,-.1,-26,-1.8,-.1,-26],3));channelGeometry.computeVertexNormals();trench.add(new THREE.Mesh(channelGeometry,material('#394b4d',{roughness:.95})));
 instances(trench,new THREE.BoxGeometry(1,1,1),channelMaterial,[[-1.95,-1.4,-14.2,.3,2.6,23.6],[1.95,-1.4,-14.2,.3,2.6,23.6],[0,-1.45,-26.15,4.2,2.7,.3],[0,-3.05,-13.7,4.2,.3,24.8]]);
 const deflector=new THREE.Mesh(new THREE.BoxGeometry(3.2,.25,3.5),material('#7a8580',{metalness:.35}));deflector.position.set(0,-1.65,-1.4);deflector.rotation.x=-.5;trench.add(deflector);
 const grates=instances(group,new THREE.BoxGeometry(1,1,1),steel,[-5.5,-23].flatMap(z=>Array.from({length:5},(_,i)=>[0,.22,z+i*.18,3.6,.1,.08])));
 const anchors=instances(group,new THREE.BoxGeometry(1,1,1),steel,Array.from({length:4},(_,i)=>{const a=i*Math.PI/2+Math.PI/4;return [4.2*Math.cos(a),.32,4.2*Math.sin(a),.7,.62,1.3,0,-a,0];}));
 instances(group,new THREE.CylinderGeometry(1,1,1,8),steel,Array.from({length:32},(_,i)=>{const a=i*Math.PI/16;return [6.5*Math.cos(a),.11,6.5*Math.sin(a),.09,.13,.09];}));
 const shadow=canvasMap('shadow',128,128,(x)=>{const g=x.createRadialGradient(64,64,8,64,64,60);g.addColorStop(0,'#19303866');g.addColorStop(1,'#19303800');x.fillStyle=g;x.fillRect(0,0,128,128);}),contact=add(new THREE.PlaneGeometry(7,7),new THREE.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}),0,.025,0);contact.rotation.x=-Math.PI/2;
 const fixtureMaterial=material('#ffffff',{roughness:.78,metalness:.18}),boxGeometry=new THREE.BoxGeometry(1,1,1),cylinderGeometry=new THREE.CylinderGeometry(1,1,1,12);
 const launch=new THREE.Group(),tower=new THREE.Group(),arms=new THREE.Group();group.add(launch);launch.add(tower);tower.add(arms);tower.position.set(-10,0,-6);
 const box=(rows,x,y,z,w,h,d,color='#657f87',rx=0,ry=0,rz=0)=>rows.push([x,y,z,w,h,d,rx,ry,rz,color]);
 const frame=[];for(const x of [-1.5,1.5])for(const z of [-1.5,1.5])box(frame,x,14.6,z,.3,29.2,.3);
 for(const y of [1,7,13,19,25,29]){box(frame,0,y,0,4,.22,4,'#6c9995');for(const z of [-1.8,1.8]){box(frame,0,y+1,z,3.8,.1,.1);for(const x of [-1.8,1.8])box(frame,x,y+.55,z,.1,1.1,.1);}}
 for(let y=4;y<28;y+=6)for(const z of [-1.5,1.5])box(frame,0,y,z,.14,Math.hypot(3,6),.14,'#7f999e',0,0,(y%12===4?1:-1)*Math.atan(.5));
 // Painted lift spine and ochre landing rails on the service gantry.
 box(frame,-1.28,14.7,0,1.12,29,2.56,'#356669');
 for(const y of [1,7,13,19,25]){
  box(frame,-1.28,y+2.8,0,1.23,3.9,2.66,'#88ad9e');
  box(frame,-1.28,y+4,0,1.28,.54,2.72,'#e9af51');
  box(frame,0,y-.27,0,4.12,.33,4.12,'#28535d');
  for(const z of [-1.82,1.82])box(frame,0,y+1.1,z,4,.14,.14,'#ffc258');
 }
 box(frame,0,.42,0,4.95,.84,4.95,'#335a60');
 box(frame,0,30.38,0,3.85,.5,3.85,'#458381');
 box(frame,-1.4,32,0,.16,3.5,.16,'#f2e6bd');
 box(frame,-1.4,33.83,0,.42,.58,.42,'#f39c46');
 box(frame,0,30,0,4.8,.35,4.8,'#c4d6cf');box(frame,0,29.7,2.2,4.5,.2,.25,'#d9b669');instances(tower,boxGeometry,fixtureMaterial,frame);
 const armRows=[];for(const y of [10,23]){box(armRows,4,y,1.6,8,.22,.6,'#d9b669',0,-.38);box(armRows,4,y+.7,1.6,8,.1,.12,'#c7d6d0',0,-.38);}instances(arms,boxGeometry,fixtureMaterial,armRows);
 const support=[],pipes=[];
 const teal='#367877',ivory='#faf0cd',ochre='#f3ad46',slate='#244956';
 box(support,28,.15,20,8.8,.3,6.8,'#84958d');
 box(support,28,2.05,20,8,3.5,6,'#c6d4c7');
 box(support,28,3.68,20,8.15,.25,6.2,'#77a7a0');
 box(support,28,3.98,20,9.1,.37,7.1,'#496c75');
 box(support,28,1.4,23.08,2.3,2.6,.18,'#38585f');
 box(support,28,2.95,23.38,3.5,.22,.95,'#d9ba78');
 for(const x of [25.45,30.55]){
  box(support,x,2.35,23.12,1.65,1.18,.24,'#486a71');
  box(support,x,2.38,23.27,1.35,.88,.08,'#92bbc3');
  box(support,x,2.38,23.32,.08,.92,.045,'#dee6d9');
 }
 // Road-facing ribbon windows, a deep projecting canopy and a folded teal roof.
 for(const side of [-1,1]){
  const x=28+side*4;
  box(support,x,2.21,20,.24,1.62,5.42,slate);
  for(const z of [18.3,20,21.7]){
   box(support,x+side*.14,2.22,z,.09,1.28,1.55,'#6ba4af');
   box(support,x+side*.2,2.64,z,.05,.31,1.54,'#b6e2d7');
  }
  box(support,x,1.38,20,.66,.17,5.66,ochre);
  box(support,x,3.47,20,1.56,.26,7.3,teal);
  box(support,28+side*2.24,4.62,20,4.73,.35,7.5,teal,0,0,-side*.22);
  box(support,28+side*4.54,4.07,20,.18,.21,7.55,ivory);
  for(const z of [17,23])box(support,x,.62+1.28,z,.43,3.8,.45,teal);
 }
 box(support,28,4.45,20,5.56,.86,6.82,slate);
 box(support,28,5.2,20,.43,.22,7.64,ochre);
 box(support,28,2.2,16.91,6.82,1.57,.28,slate);
 for(const x of [25.6,27.2,28.8,30.4])box(support,x,2.2,16.74,1.45,1.26,.12,'#82bfc0');
 box(support,28,3.23,16.74,8.86,.22,1.32,teal);
 box(support,28,3.16,16.1,8.86,.12,.17,ochre);
 for(const x of [32,38])for(const z of [23,29])box(support,x,6.8,z,.4,13.6,.4);
 for(const y of [4.4,9])for(const z of [23,29]){
  box(support,35,y,z,6.2,.26,.26,'#789598');
  box(support,35,y+1.7,z,.2,Math.hypot(6,3.4),.2,'#6a878d',0,0,(z===23?1:-1)*Math.atan2(6,3.4));
 }
 box(support,35,13.3,26,8,.35,8,'#6b8c91');pipes.push([35,16,26,4.3,5,4.3,0,0,0,'#d7e1d9']);pipes.push([35,18.8,26,4.6,.3,4.6,0,0,0,'#61948e']);
 for(const y of [14.07,17.98])pipes.push([35,y,26,4.39,.6,4.39,0,0,0,teal]);
 pipes.push([35,17.49,26,4.38,.22,4.38,0,0,0,ochre]);
 pipes.push([35,19.29,26,3.7,.76,3.7,0,0,0,teal]);
 pipes.push([35,19.81,26,1.42,.4,1.42,0,0,0,ivory]);
 for(const x of [31.94,38.06])for(const y of [4.4,9,13])box(support,x,y,26,.51,.42,6.5,teal);
 for(const z of [25.5,26.5])box(support,30.48,8.9,z,.13,17.8,.13,ochre);
 for(let i=1;i<16;i++)box(support,30.48,i*1.08,26,.12,.1,1.12,ivory);
 pipes.push([20,.4,14,.16,22,.16,Math.PI/2,0,Math.PI/2,'#5f9e9b']);pipes.push([31,.4,20,.16,12,.16,Math.PI/2,0,0,'#5f9e9b']);pipes.push([33,.4,26,.16,4,.16,Math.PI/2,0,Math.PI/2,'#5f9e9b']);pipes.push([35,7,26,.16,14,.16,0,0,0,'#5f9e9b']);
 box(support,0,.05,-27,5,.12,1,'#4c6268');
 instances(launch,boxGeometry,fixtureMaterial,support);instances(launch,cylinderGeometry,fixtureMaterial,pipes);
 const roadSites=[[17,-3.3,1],[41,18.8,-1]],posts=[],housings=[];
 for(const [x,z,side] of roadSites){
   box(posts,x,.46,z,.46,.92,.46,slate);
   box(posts,x,.97,z,.4,.23,.4,ochre);
   box(posts,x,2.7,z,.19,5.4,.19,'#769094');
   box(posts,x,5.4,z+side*.65,.22,.19,1.45,'#769094');
   box(housings,x,5.3,z+side*1.35,.7,.24,.56,'#3a5158');
 }
 instances(launch,boxGeometry,fixtureMaterial,posts.concat(housings));
 instances(tower,boxGeometry,fixtureMaterial,[[1.1,28.7,2.17,1.8,.81,.47,0,0,0,'#3a5158']]);
 const lampLens=(parent,name,color,x,y,z,w,h,d)=>{
   const lens=new THREE.Mesh(boxGeometry,material('#b9bcab',{emissive:color,emissiveIntensity:0}));
   lens.position.set(x,y,z);
   lens.name=name;lens.scale.set(w,h,d);parent.add(lens);return lens;
 };
 group.launchLamps=[
   lampLens(tower,'tower-floodlight','#cbe8ff',1.1,28.7,2.44,1.62,.64,.09),
   ...roadSites.map(([x,z,side])=>lampLens(launch,'road-lamp','#ffdb9a',x,5.16,z+side*1.35,.61,.08,.48))
 ];
 launch.traverse(mesh=>{if(mesh.isMesh)mesh.castShadow=mesh.receiveShadow=true;});
 for(const receiver of [apron,deck,side,grates])receiver.receiveShadow=true;
 group.launchFixtures=launch;group.launchTower=tower;group.serviceArms=arms;group.apron=apron;group.padDeck=deck;group.padAnchors=anchors;group.flameTrench=trench;group.trenchGrates=grates;
 group.nearDetails=group.children.filter(o=>o!==apron);group.userData={flameTrench:true,anchorCount:4,assemblyClearRadius:6,serviceTower:true,waterTower:true};return group;
}
export function createLaunchEffects(){
 const root=new THREE.Group(),size=56,geometry=new THREE.PlaneGeometry(1,1),alpha=new THREE.InstancedBufferAttribute(new Float32Array(size),1);geometry.setAttribute('aOpacity',alpha);
 const map=canvasMap('launch-vapour',128,128,(ctx,w,h,rng)=>{
   for(let i=0;i<24;i++){
     const angle=rng()*Math.PI*2,distance=rng()*.33,radius=w*(.13+rng()*.17);
     const x=w*(.5+Math.cos(angle)*distance),y=h*(.5+Math.sin(angle)*distance),shade=218+Math.round(34*rng());
     const cloud=ctx.createRadialGradient(x,y,0,x,y,radius);
     cloud.addColorStop(0,`rgba(${shade},${shade+3},${shade+5},.8)`);
     cloud.addColorStop(1,`rgba(${shade},${shade+3},${shade+5},0)`);
     ctx.fillStyle=cloud;ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
   }
   const edge=ctx.createRadialGradient(w/2,h/2,w*.35,w/2,h/2,w*.5);
   edge.addColorStop(0,'#fff');edge.addColorStop(1,'#fff0');
   ctx.globalCompositeOperation='destination-in';ctx.fillStyle=edge;ctx.fillRect(0,0,w,h);
 });
 const mat=new THREE.MeshLambertMaterial({map,transparent:true,depthWrite:false,alphaTest:.015,color:'#ffffff'});
 mat.userData.vapour=true;
 mat.onBeforeCompile=shader=>{
   shader.vertexShader='attribute float aOpacity; varying float vOpacity,vVapourHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
     vOpacity=aOpacity;
     vVapourHeight=(instanceMatrix*vec4(position,1.0)).y;`);
   shader.fragmentShader='varying float vOpacity,vVapourHeight;\n'+shader.fragmentShader.replace('#include <color_fragment>',
     '#include <color_fragment>\ndiffuseColor.a*=vOpacity*smoothstep(.16,1.55,vVapourHeight);');
 };
 const mesh=new THREE.InstancedMesh(geometry,mat,size),pose=new THREE.Object3D(),rotation=new THREE.Quaternion(),end=new THREE.Vector3(),inverse=new THREE.Matrix4(),axis=new THREE.Vector3(0,0,1);
 const particles=Array.from({length:size},()=>({age:-1,origin:new THREE.Vector3(),velocity:new THREE.Vector3()})),sources=new Map();
 mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;root.add(mesh);
 root.userData={active:0,ground:0,air:0,emitted:0};let carry=0,cursor=0,randomize;
 root.clear=()=>{
   for(const p of particles)p.age=-1;
   sources.clear();carry=cursor=0;randomize=random(83);root.emitting=0;
   Object.assign(root.userData,{active:0,ground:0,air:0,emitted:0});
   mesh.count=0;root.visible=false;
 };
 root.begin=air=>{
   for(const source of sources.values())source.active=false;
   if(air){root.updateWorldMatrix(true,false);inverse.copy(root.matrixWorld).invert();}
 };
 root.sample=(nozzle,strength,t,counter,reach)=>{
   let s=sources.get(nozzle);
   if(!s){
     s={point:new THREE.Vector3(),last:new THREE.Vector3(),direction:new THREE.Vector3(),previous:new THREE.Vector3(),time:-1,carry:0};
     sources.set(nozzle,s);
   }
   s.active=true;s.strength=strength;s.t=t;s.counter=counter;s.reach=reach;
   s.point.copy(nozzle.localToWorld(end.set(0,0,0))).applyMatrix4(inverse);
   s.direction.copy(nozzle.localToWorld(end.set(0,-1,0))).applyMatrix4(inverse).sub(s.point).normalize();
 };
 root.advance=(dt,quality,reduced)=>{
   if(!root.emitting&&!sources.size&&!root.userData.active)return false;
   const budget=[56,36,20][quality],rate=[1,.65,.42][quality];
   let changed=false;
   for(let i=0;i<particles.length;i++){
     const p=particles[i];
     if(p.age<0)continue;
     p.age+=dt;if(p.age>=p.life||i>=budget)p.age=-1;changed=true;
   }
   const spawn=(life,strength,ground)=>{
     const p=particles[cursor++%budget];p.age=0;p.life=life;p.strength=strength;p.ground=ground;
     p.angle=randomize()*Math.PI*2;p.spin=(randomize()-.5)*1.1*Number(!reduced);p.size=.8+randomize()*.45;
     root.userData.emitted++;changed=true;return p;
   };
   if(root.emitting>0){
     carry+=dt*(12+17*root.emitting)*rate;
     while(carry>=1){
       carry--;
       const p=spawn(2.7+randomize()*1.3,root.emitting,true),outlet=randomize()<.36,spread=randomize()*Math.PI*2;
       const scale=root.padScale,radial=7+randomize()*13;
       p.size*=scale*(outlet?.78:1);
       p.origin.set(Math.cos(spread)*3*scale,outlet?.6:2.8*scale,(outlet?-25.4:0)+Math.sin(spread)*4*scale);
       p.velocity.set(Math.cos(spread)*radial,outlet?1.8:5.5*scale,Math.sin(spread)*radial-(outlet?13:0));
     }
   }else carry=0;
   for(const [nozzle,s] of sources){
     if(!s.active){sources.delete(nozzle);continue;}
     if(s.t===s.time)continue;
     // shortcut: smoke samples 1× flight; use time-resolved exhaust history if higher warp needs trails.
     const continuous=s.time>=0&&s.t>s.time&&s.t-s.time<=Math.max(.05,dt*2)&&s.last.distanceToSquared(s.point)<90**2;
     if(continuous){
       const total=s.carry+dt*28*rate,number=Math.floor(total);
       for(let i=0;i<number;i++){
         const p=spawn(.55+randomize()*.35,s.strength,false);
         const u=(i+1-s.carry)/(total-s.carry);
         const dir=end.copy(s.previous).lerp(s.direction,u).normalize();
         p.origin.copy(s.last).lerp(s.point,u).addScaledVector(dir,Math.min(3,s.reach*.55));
         // The last resolved nozzle speed plus a mixed, slower exhaust stream.
         p.velocity.subVectors(s.point,s.last).multiplyScalar(1/(s.t-s.time)).addScaledVector(dir,(105+randomize()*30)*(1-.92*s.counter));
         if(s.counter>0){
           // Deflected gas spreads around the axis and loses momentum to air.
           const side=pose.position.set(0,Math.abs(dir.y)<.8?1:0,Math.abs(dir.y)<.8?0:1);
           side.cross(dir).normalize().applyAxisAngle(dir,p.angle);
           p.velocity.addScaledVector(side,52*s.counter);
           p.origin.addScaledVector(side,1.6*s.counter);
         }
         p.drag=5+10*s.counter;
       }
       s.carry=total-number;
     }else s.carry=0;
     s.last.copy(s.point);s.previous.copy(s.direction);s.time=s.t;
   }
   return changed;
 };
 root.update=camera=>{
   if(!root.userData.active&&!particles.some(p=>p.age>=0))return;
   root.getWorldQuaternion(rotation).invert().multiply(camera.quaternion);
   let count=0,ground=0;
   for(const p of particles)if(p.age>=0){
     const a=p.age,progress=a/p.life,advance=p.ground?Math.log1p(a*1.5)/1.5:-Math.expm1(-p.drag*a)/p.drag;
     pose.position.copy(p.origin).addScaledVector(p.velocity,advance);
     if(p.ground){ground++;pose.position.y+=a*a*1.05;}
     const width=p.size*(p.ground?17+a*11:2.8+a*8);
     pose.quaternion.copy(rotation);pose.rotateOnAxis(axis,p.angle+a*p.spin);
     pose.scale.set(width,width*(p.ground?.88:.95),1);pose.updateMatrix();
     mesh.setMatrixAt(count,pose.matrix);
     alpha.setX(count,Math.min(1,p.strength)*Math.pow(1-progress,1.35)*(p.ground?.94:.46));
     count++;
   }
   mesh.count=count;mesh.instanceMatrix.needsUpdate=alpha.needsUpdate=true;root.visible=count>0;
   Object.assign(root.userData,{active:count,ground,air:count-ground});
 };
 root.clear();return root;
}

function exhaustGeometry(){
 // One strip folds at its equator (the exit ring). The two halves draw
 // the hot core and entrained outer flow in one call, including clusters.
 const g=new THREE.CylinderGeometry(1,1,1,20,32,true);
 // Three indexes a cylinder by longitude. Draw the entire veil before the
 // core so the blend order cannot flip as the camera crosses a meridian.
 const indices=g.index.array,ring=g.attributes.position;
 const sorted=new Uint16Array(indices.length);
 let veil=0,core=indices.length/2;
 for(let i=0;i<indices.length;i+=3){
   const y=ring.getY(indices[i])+ring.getY(indices[i+1])+ring.getY(indices[i+2]);
   if(y<0){sorted.set(indices.subarray(i,i+3),veil);veil+=3;}
   else{sorted.set(indices.subarray(i,i+3),core);core+=3;}
 }
 indices.set(sorted);
 return g;
}
function exhaustMaterial(color,brightness=1.12){
 return new THREE.ShaderMaterial({
   transparent:true,depthWrite:false,premultipliedAlpha:true,toneMapped:false,side:THREE.DoubleSide,forceSinglePass:true,
   uniforms:{counter:{value:0},edge:{value:new THREE.Color(color)},brightness:{value:brightness},bend:{value:new THREE.Vector2()},jet:{value:new THREE.Vector4(1,5,0,0)}},
   vertexShader:`
     #include <common>
     #include <logdepthbuf_pars_vertex>
     uniform vec4 jet;
     uniform vec2 bend;
     uniform float counter;
     varying vec4 vExhaust;
     void main(){
       float t=abs(position.y)*2.;
       float outer=step(position.y,0.);
       float diffuse=jet.z*(1.-counter);
       float curl=smoothstep(.04,.68,counter);
       // Keep both roots on the bell. Core gases always leave forwards.
       // The mixing layer flares at low pressure or folds back in opposing flow.
       float core=(.86+.24*sin(t*5.6))*(1.-smoothstep(.22,1.,t));
       core+=diffuse*t*(2.7-.65*t);
       float skirt=.86+t*(1.45+4.8*diffuse+2.65*counter);
       skirt+=counter*.54*sin(t*3.14159);
       float radius=mix(core,skirt,outer);
       float along=mix(t,t*(4.8-6.95*t),outer*curl);
       along+=outer*curl*t*.06*sin(uv.x*18.84956+jet.w*.5);
       float ripple=sin(uv.x*31.41593+12.*t-jet.w);
       radius*=1.+step(.0001,jet.w)*t*(.035+.055*outer)*ripple;
       vec4 p=vec4(position.x*radius*jet.x,-along*jet.y,position.z*radius*jet.x,1.);
       p.xz+=bend*jet.y*t*t*(1.+outer);
       #ifdef USE_INSTANCING
         p=instanceMatrix*p;
       #endif
       vec4 view=modelViewMatrix*p;
       gl_Position=projectionMatrix*view;
       #include <logdepthbuf_vertex>
       // Fade the folded silhouette according to its local slope.
       float slope=mix(1.,4.8-13.9*t,curl);
       float spread=1.45+4.8*diffuse+counter*(2.65+1.7*cos(t*3.14159));
       vec3 skin=normal*(jet.y*slope)+vec3(0.,jet.x*spread,0.);
       vec3 n=normalize(normalMatrix*mix(normal,skin,outer));
       float facing=abs(dot(n,normalize(view.xyz)));
       vExhaust=vec4(t,uv.x,facing,position.y);
     }`,
   fragmentShader:`
     #include <common>
     #include <logdepthbuf_pars_fragment>
     uniform vec3 edge;
     uniform float brightness;
     uniform vec4 jet;
     uniform float counter;
     varying vec4 vExhaust;
     void main(){
       #include <logdepthbuf_fragment>
       float along=vExhaust.x, facing=vExhaust.z, outer=step(vExhaust.w,0.);
       if(outer<.5&&gl_FrontFacing)discard;
       float stream=.9+.1*sin(along*25.0+sin(vExhaust.y*37.699)*.8-jet.w);
       float remaining=clamp(1.0-along,0.0,1.0);
       float hot=pow(remaining,1.16)*(.38+.62*facing)*brightness;
       vec3 color=mix(edge,vec3(1.0,.98,.93),(.35*smoothstep(.22,.32,hot)+.65*smoothstep(.46,.68,hot))*(1.-.84*outer));
       float glow=pow(remaining,.9)*(.06+.94*facing*facing)*mix(stream,1.05,jet.z*.8)*brightness;
       glow=min(1.0,glow);
       float core=glow+.54*jet.z*glow*(1.-glow);
       float veil=(.16+.23*jet.z+.45*counter)*stream*facing*facing;
       veil*=smoothstep(0.,.25,along)*(1.-smoothstep(.29+.19*counter,1.,along));
       color=mix(color,vec3(.95,.98,1.),.43*counter*outer);
       gl_FragColor=vec4(color,mix(core,veil,outer));
       #include <colorspace_fragment>
       // Blend emission with partial attenuation in air. In vacuum prevent
       // a bright limb showing through the luminous core.
       gl_FragColor.rgb*=gl_FragColor.a;
       gl_FragColor.a*=mix(.58,1.,jet.z);
     }`
 });
}

function headlightMaterial(opacity,side=THREE.FrontSide){
 return new THREE.ShaderMaterial({
   side,forceSinglePass:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
   uniforms:{level:{value:0}},
   vertexShader:`
     #include <common>
     #include <logdepthbuf_pars_vertex>
     varying vec2 vLampUv;
     void main(){
       vLampUv=uv;
       gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
       #include <logdepthbuf_vertex>
     }`,
   fragmentShader:`
     #include <common>
     #include <logdepthbuf_pars_fragment>
     uniform float level;
     varying vec2 vLampUv;
     void main(){
       #include <logdepthbuf_fragment>
       gl_FragColor=vec4(1.0,.88,.64,level*(${opacity}));
       #include <colorspace_fragment>
     }`
 });
}

function createCapsuleHeadlights(group,lenses){
 const halo=instances(group,new THREE.PlaneGeometry(1,1),headlightMaterial(
   'exp(-10.0*dot(vLampUv-.5,vLampUv-.5)*4.0)*(1.0-smoothstep(.32,.5,length(vLampUv-.5)))'
 ),lenses.map(([x,y,z])=>[x,y,z+.105,1.05,1.05,1]));
 const beamLength=8;
 const beam=instances(group,new THREE.CylinderGeometry(.09,1.35,beamLength,16,1,true).rotateX(-Math.PI/2),
   headlightMaterial('.14*pow(vLampUv.y,2.5)',THREE.DoubleSide),
   lenses.map(([x,y,z])=>[x,y,z+beamLength/2,1,1,1]));
 halo.name='capsule-headlight-halos';beam.name='capsule-headlight-beams';
 halo.visible=beam.visible=false;
 return {halo,beam};
}

// A fixed band around the flight path. Replace columns only outside the
// visible radius, so ascent, descent and quality changes see the same banks.
function createWeather(){
 const atlas=canvasMap('cloud-banks',compact?1024:2048,compact?512:1024,paintCloudAtlas);
 const geometry=new THREE.BufferGeometry();
 // Two faces per bank: a vertical profile and a horizontal crown.
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(
   [0,0,0,1,0,0,1,1,0,0,1,0,0,0,1,1,0,1,1,1,1,0,1,1],3));
 geometry.setIndex([0,1,2,0,2,3,4,5,6,4,6,7]);
 const styles=new THREE.InstancedBufferAttribute(new Float32Array(90*4),4);
 geometry.setAttribute('profile',styles);
 const material=new THREE.ShaderMaterial({
   uniforms:{...nightUniforms,uBanks:{value:atlas},uLight:{value:1},uFade:{value:1}},
   side:THREE.DoubleSide,forceSinglePass:true,transparent:true,depthWrite:false,toneMapped:false,
   vertexShader:`
     #include <common>
     #include <logdepthbuf_pars_vertex>
     attribute vec4 profile;
     uniform float uFade;
     ${nightShader}
     varying vec3 vNight;
     varying vec2 vUv;
     varying vec3 vWeather;
     void main(){
       vec3 center=(modelMatrix*instanceMatrix[3]).xyz;
       vec3 offset=cameraPosition-center;
       float d=max(.001,length(offset));
       vec3 toward=offset/d,up=normalize(mat3(modelMatrix)*instanceMatrix[3].xyz);
       float slope=dot(toward,up),crown=smoothstep(.42,.86,abs(slope));
       vec4 moon=lunarRay(up*max(1.,length(instanceMatrix[3].xyz)/6371000.));
       float alpha=smoothstep(.7,4.,d)*(1.-smoothstep(47.,85.,d))*uFade;
       bool top=position.z>.5;
       alpha*=top?crown:1.-crown;
       vec2 uv=position.xy;
       if(profile.w<0.)uv.x=1.-uv.x;
       float tile=top?profile.y:profile.x;
       vUv=(vec2(mod(tile,4.),3.-floor(tile*.25))+uv)*.25;
       vWeather=vec3(alpha,smoothstep(12.,90.,d),slope);
       vec3 right=normalize(cross(up,toward)+vec3(.00001,0.,0.));
       vec3 east=normalize(cross(up,modelMatrix[2].xyz));
       vec3 axis=east*cos(profile.z)+cross(east,up)*sin(profile.z);
       vec3 horizontal=top?axis:right;
       vec3 vertical=top?cross(axis,up):cross(toward,right);
       vec3 bankNormal=normalize(up+horizontal*(position.x-.5)+vertical*(position.y-.5));
       vNight=vec3(.02,.035,.09)*(1.+starFill(up))+.045*moonDiffuse(moon,bankNormal)+moonTint*.003*moon.w;
       vec3 point=center+horizontal*((position.x-.5)*instanceMatrix[0].x*.001)
           +vertical*((position.y-(top?.5:.59))*(top?instanceMatrix[2].z:instanceMatrix[1].y)*.001);
       gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
       if(alpha<.001)gl_Position=vec4(2.,2.,2.,1.);
       #include <logdepthbuf_vertex>
     }`,
   fragmentShader:`
     #include <logdepthbuf_pars_fragment>
     uniform sampler2D uBanks;
     uniform float uLight;
     varying vec3 vNight;
     varying vec2 vUv;
     varying vec3 vWeather;
     void main(){
       #include <logdepthbuf_fragment>
       vec4 paint=texture2D(uBanks,vUv);
       float a=paint.a*vWeather.x;
       if(a<.006)discard;
       vec3 cloud=paint.rgb*mix(vec3(.69,.85,1.),vec3(1.12,1.08,1.06),smoothstep(-.65,.4,vWeather.z));
       cloud=mix(cloud,vec3(.62,.83,.93),vWeather.y*.65);
       cloud*=mix(vNight,vec3(1.),uLight);
       gl_FragColor=vec4(cloud,a*(1.-.52*vWeather.y));
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`
 });
 const mesh=new THREE.InstancedMesh(geometry,material,90);
 mesh.name='painted-cloud-banks';mesh.frustumCulled=false;
 const segments=1800,step=2*Math.PI/segments,spacing=step*P.R;
 const transform=new THREE.Matrix4();
 let column=null;
 function fill(next){
   column=next;
   for(let i=-5;i<5;i++)for(let j=-4;j<=4;j++){
     const cell=(column+i+segments)%segments,index=(cell%10)*9+j+4;
     const rng=random(Math.imul(cell+17,374761393)^Math.imul(j+91,668265263));
     const sector=cell>segments/2?cell-segments:cell;
     let x=(sector+.5+(rng()-.5)*.74)*spacing,z=(j+(rng()-.5)*.86)*spacing;
     let tile=Math.floor(rng()*12),width=(5900+8700*rng())*(tile%4===1?.78:1);
     // Keep open sky behind the rocket with taller banks to either side
     // of the launch corridor and flatter shelves along the coast.
     if(sector===0&&j===-1){x=10000;z=-20900;tile=9;width=8900;}
     if(sector===0&&j===-2){x=5100;z=-39100;tile=4;width=14800;}
     if(sector===-1&&j===0){x=-11700;z=-10400;tile=6;width=8900;}
     if(sector===-2&&j===-1){x=-23900;z=-29600;tile=0;width=13700;}
     const kind=tile%4,h=width*[.49,.67,.37,.25][kind]*(.82+rng()*.38);
     const altitude=2800+4200*rng()+(kind===3?1300:0);
     if(Math.hypot(x,z)<5200+width*.5)x=Math.sign(x)*(5200+width*.5);
     // Earth-fixed positions keep every shared bank exactly stationary at
     // a column change, including the wrap across the antimeridian.
     const radius=Math.sqrt((P.R+altitude)**2-z*z);
     transform.makeScale(width,h,width*(.4+.36*rng())).setPosition(radius*Math.sin(x/P.R),radius*Math.cos(x/P.R),z);
     mesh.setMatrixAt(index,transform);
     styles.setXYZW(index,tile,12+Math.floor(4*rng()),rng()*Math.PI,rng()-.5);
   }
   mesh.instanceMatrix.needsUpdate=styles.needsUpdate=true;
 }
 fill(0);
 mesh.update=(theta,earth,daylight,altitude)=>{
   const next=Math.round(theta/step);
   if(next!==column)fill(next);
   mesh.scale.setScalar(.001);
   mesh.quaternion.copy(earth.quaternion);
   mesh.position.copy(earth.position);
   material.uniforms.uLight.value=daylight;
   material.uniforms.uFade.value=1-THREE.MathUtils.smoothstep(altitude,17000,58000);
 };
 return mesh;
}
export function createLandscape(){
 const group=new THREE.Group(),groundY=(x,z)=>Math.sqrt(P.R*P.R-x*x-z*z)-P.R+window.RocketSurface.heightAt(x/P.R,Math.sqrt(1-(x*x+z*z)/(P.R*P.R)),z/P.R);
 group.meadow=createMeadow(random(3081));
 group.add(group.meadow);
 const plans=launchFacilities,links=launchRoads.slice(0,-1);
 const occupied=(x,z)=>Math.abs(x-320)<22&&z>=-1815&&z<=2415||plans.some(([,a,b,w,,d])=>Math.abs(x-a)<w/2+20&&Math.abs(z-b)<d/2+20)||Math.abs(x-1100)<90&&Math.abs(z+950)<75||links.some(path=>path.some((b,i)=>{if(!i)return false;const a=path[i-1],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<18;}));
 group.nearDetails=[];
 const anchors=[],transform=new THREE.Matrix4(),roots=[];
 function anchored(geometry,mat,rows,anchorAt){
  const mesh=instances(group,geometry,mat,rows);
  mesh.castShadow=mesh.receiveShadow=true;
  group.nearDetails.push(mesh);
  anchors.push({mesh,positions:rows.map((row,i)=>[row[1],anchorAt(row,i)])});
 }
 const addRoot=(x,z)=>{
  const y=groundY(x,z);
  roots.push({x,z,y,current:y});
  return roots.length-1;
 };
 const trunks=[],cones=[],leaves=[],copse=[],trunkRoots=[],coneRoots=[],leafRoots=[],copseRoots=[];
 let treeMin=Infinity,buildingMin=Infinity;
 const grove=random(282),canopy=random(842);
 const tints=['#fff6cb','#ceefcf','#e1f6ed','#ffdfa5','#eafcc1'];
 for(let i=0;i<436;i++){
  const clustered=i>=256,cluster=Math.floor((i-256)/9);
  const a=clustered?cluster*2.399+.17*grove():i*2.399;
  const r=clustered?305+cluster%4*62+95*grove():450+i%24*250;
  let x=Math.cos(a)*r,z=Math.sin(a)*r;
  if(x<coast(z)+300)x=coast(z)+500;
  if(occupied(x,z))continue;
  const root=addRoot(x,z),y=roots[root].y,t=clustered?.8+grove()*.85:.8+i%7*.12;
  treeMin=Math.min(treeMin,Math.hypot(x,z));
  trunks.push([x,y+3.5*t,z,.8*t,8*t,.8*t]);trunkRoots.push(root);
  const pine=canopy()<.43,width=t*(.8+.46*canopy());
  const row=[x,y,z,width,t*(.88+.24*canopy()),width*(.85+.3*canopy()),0,canopy()*Math.PI*2,0,tints[Math.floor(canopy()*tints.length)]];
  if(Math.hypot(x,z)>1250){copse.push(row);copseRoots.push(root);continue;}
  (pine?cones:leaves).push(row);
  (pine?coneRoots:leafRoots).push(root);
 }
 // Bake soft contact shade in site coordinates. No extra shadow pass for the groves.
 surfaceUniforms.uGroveShade.value=canvasMap('groves',256,256,(ctx,w,h)=>{
  ctx.translate(w/2,h/2);ctx.scale(w/1600,-h/1600);
  for(const [x,,z,t] of trunks){
   if(Math.max(Math.abs(x),Math.abs(z))>760)continue;
   const r=16*t,g=ctx.createRadialGradient(x,z,0,x,z,r);
   g.addColorStop(0,'#ffffffed');g.addColorStop(.55,'#ffffff99');g.addColorStop(1,'#ffffff00');
   ctx.fillStyle=g;ctx.fillRect(x-r,z-r,2*r,2*r);
  }
 });
 anchored(new THREE.CylinderGeometry(.58,1,1,3,1,true),new THREE.MeshLambertMaterial({color:'#79553d'}),trunks,(_,i)=>trunkRoots[i]);
 const foliage=new THREE.MeshLambertMaterial({vertexColors:true});
 anchored(woodlandShape('pine'),foliage,cones,(_,i)=>coneRoots[i]);
 anchored(woodlandShape('oak'),foliage,leaves,(_,i)=>leafRoots[i]);
 anchored(woodlandShape('copse'),foliage,copse,(_,i)=>copseRoots[i]);
 const walls=[],roofs=[],windows=[],windowRoots=[],foundations=[],details=[],facilities=[],buildingRoots=[],detailRoots=[];
 for(const [name,x,z,w,h,d]of plans){
  const root=addRoot(x,z),corners=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([a,b])=>[x+a*(w+4)/2,z+b*(d+4)/2]);
  const initial=corners.map(([px,pz])=>groundY(px,pz)),top=Math.max(...initial)+.3,bottom=Math.min(...initial)-.3;
  roots[root].corners=corners;roots[root].top=top;roots[root].bottom=bottom;
  buildingRoots.push(root);buildingMin=Math.min(buildingMin,Math.hypot(x,z));facilities.push({name,x,z,top,bottom,corners:initial});
  foundations.push([x,(top+bottom)/2,z,w+4,top-bottom,d+4]);
  walls.push([x,top+h/2,z,w,h,d,0,0,0,name==='control'?'#9abbb7':'#d3d6c7']);
  roofs.push([x,top+h+.75,z,w+4,1.5,d+4,0,0,0,name==='assembly'?'#506b78':'#618487']);
  const first=details.length;
  const trim=(x,y,z,w,h,d,color)=>details.push([x,y,z,w,h,d,0,0,0,color]);
  const glass=(x,y,z,w,h,d)=>{windows.push([x,y,z,w,h,d]);windowRoots.push(root);};
  trim(x,top+1,z,w+.6,2,d+.6,'#6b7e78');
  trim(x,top+h*.82,z,w+.7,1.2,d+.7,'#5d8885');
  trim(x,top+h*.28,z+d/2+.2,w*.35,h*.55,.4,'#344c58');
  for(let j=1;j<=4;j++)trim(x,top+h*.1+j*h*.09,z+d/2+.45,w*.34,.18,.14,'#688790');
  trim(x,top+h*.58,z+d/2+1.8,w*.42,.6,4,'#a9b9ad');
  for(const side of [-1,1]){
   for(let j=0;j<4;j++)glass(x+w*(j-1.5)*.21,top+h*.72,z+side*(d/2+.18),w*.14,Math.min(3,h*.14),.35);
   for(let j=0;j<3;j++)glass(x+side*(w/2+.18),top+h*.72,z+d*(j-1)*.25,.35,Math.min(3,h*.14),d*.17);
  }
  for(const side of [-1,1])trim(x+side*w*.47,top+h*.5,z,1.4,h,d+.3,'#b3c2b7');
  const jade='#337772',sun='#f6b44e',cream='#f8edcc',ink='#25485a';
  const ridge=top+h;
  if(name==='assembly'||name==='logistics'){
   // The long wall facing the pad is the loading elevation. Break up the
   // retaining wall as well as the facade so the hillside reads as a terrace.
   const gate=name==='assembly',face=x-w/2,span=gate?d*.44:d*.56;
   const rise=gate?9:5;
   for(const side of [-1,1]){
    details.push([x,ridge+1.8+rise*.5,z+side*(d+6)*.25,w+8,1.9,Math.hypot((d+6)*.5,rise),side*Math.atan2(rise,(d+6)*.5),0,0,jade]);
    trim(x,ridge+1.4,z+side*(d/2+3),w+9,1.4,1.6,sun);
    trim(x,ridge-.8,z+side*d/2,w+2,2,2,ink);
    trim(face-1.1,top+h*.4,z+side*span*.54,3.4,h*.8,2.6,jade);
    trim(face-2.9,top+h*.51,z+side*span*.54,.46,h*.46,1.15,sun);
    for(const offset of [.32,.43]){
     const az=z+side*d*offset;
     trim(face-1,top+h*.52,az,2,h*.94,gate?7:4,jade);
     glass(face-2.1,top+h*.59,az,.6,h*.52,gate?4:2.7);
     trim(face-2.2,top+h*.9,az,.8,2,gate?6:4,cream);
    }
   }
   trim(x,ridge+rise+2,z,w+9,1.8,3.4,cream);
   for(const offset of [-.3,0,.3])trim(x+offset*w,ridge+rise+3.5,z,w*.19,2.8,8,ink);
   // The hillside plinth can be taller than a storey. Continue the roller
   // door below the road grade so its sill stays buried at every terrain LOD.
   const high=top+h*.68,doorHeight=high-bottom+2;
   trim(face-1.3,high-doorHeight/2,z,3,doorHeight,span,ink);
   for(let i=0;i<8;i++)trim(face-2.9,high-doorHeight*(i+.5)/8,z,.45,doorHeight*.112,span*.92,i===1?'#91c6bc':'#50797e');
   for(const side of [-1,1])trim(face-2,high-doorHeight/2,z+side*span*.52,2.4,doorHeight,1.8,sun);
   trim(face-3,top+h*.7,z,9,1.8,span+7,sun);
   trim(face-1,top+h*.88,z,4.3,h*.19,span*.62,cream);
   trim(face-3.26,top+h*.88,z,.45,h*.109,span*.5,jade);
   // Buttresses follow the anchored foundation and disappear below grade.
   for(const at of [-.47,-.3,.3,.47])trim(face-2,(top+bottom)/2,z+d*at,3,top-bottom+1,2.4,'#718f83');
  }else if(name==='control'){
   trim(x,ridge+3,z,w*.66,6,d*.78,ink);
   glass(x,ridge+4,z,w*.69,4.5,d*.8);
   trim(x,ridge+7,z,w*.78,1.5,d*.93,jade);
   trim(x,ridge+8,z,w*.68,1,d*.84,sun);
   trim(x,ridge+16,z,.8,16,.8,cream);
   trim(x,ridge+22,z,7,1.3,1.4,jade);
   trim(x,ridge+24,z,1.5,1.5,1.5,sun);
  }else{
   for(const offset of [-.24,.24])trim(x+w*offset,ridge+2,z,w*.37,2.8,d*.48,jade);
  }
  for(let i=first;i<details.length;i++)detailRoots.push(root);
 }
 const box=new THREE.BoxGeometry(1,1,1);
 anchored(box,material('#acb5a7'),foundations,(_,i)=>buildingRoots[i]);
 const baseMesh=anchors[anchors.length-1].mesh;
 anchored(box,material('#ffffff',{roughness:.8}),walls.concat(roofs),(_,i)=>buildingRoots[i%buildingRoots.length]);
 anchored(box,material('#8fb6c2',{roughness:.26,metalness:.4,emissive:'#233f4b',emissiveIntensity:.14}),windows,(_,i)=>windowRoots[i]);
 anchored(box,material('#ffffff'),details,(_,i)=>detailRoots[i]);
 const storage=[],caps=[],tankRoot=addRoot(1100,-950);
 const tankCorners=[[-75,-60],[-75,60],[75,-60],[75,60]].map(([x,z])=>[1100+x,-950+z]);
 const tankBase=Math.max(...tankCorners.map(([x,z])=>groundY(x,z)))+.3;
 roots[tankRoot].corners=tankCorners;roots[tankRoot].top=tankBase;
 const bund=[[1100,tankBase-.15,-950,150,.3,120],[1100,tankBase+1,-1009,150,2,1],[1100,tankBase+1,-891,150,2,1],[1026,tankBase+1,-950,1,2,120],[1174,tankBase+1,-950,1,2,120]];
 anchored(box,material('#b8c2b5'),bund,()=>tankRoot);
 const tankFoundation=instances(group,box,material('#acb5a7'),[[1100,tankBase-.3,-950,150,.6,120]]);
 group.nearDetails.push(tankFoundation);
 for(let i=0;i<6;i++){const x=1050+i%3*50,z=-978+Math.floor(i/3)*56;storage.push([x,tankBase+13,z,14,26,14]);caps.push([x,tankBase+26,z,14,8,14]);}
 anchored(new THREE.CylinderGeometry(1,1,1,16),material('#d2dcdb',{metalness:.3}),storage,()=>tankRoot);
 anchored(new THREE.SphereGeometry(1,12,6,0,Math.PI*2,0,Math.PI/2),material('#a8c3bf'),caps,()=>tankRoot);
 let lastGround='';
 group.occupied=occupied;
 group.updateGround=(contact,relief)=>{
  const key=relief.userData.levels.join(',')+'|'+contact.userData.placementRevision;
  if(key===lastGround)return;
  lastGround=key;
  const visualY=(x,z)=>{
   const height=contact.groundHeightAt(x,z);
   return Number.isFinite(height)?height:groundY(x,z);
  };
  for(const root of roots){
   if(root.corners){
    const heights=root.corners.map(([x,z])=>visualY(x,z));
    root.current=Math.max(...heights,visualY(root.x,root.z))+.3;
    root.low=Math.min(...heights,visualY(root.x,root.z))-.3;
   }else{
    root.current=visualY(root.x,root.z);
    if(root!==roots[tankRoot]&&contact.userData.craters?.length){
     const x=root.x/6371000,z=root.z/6371000;
     if(contact.overCrater(x,Math.sqrt(1-x*x-z*z),z))root.current-=60;
    }
   }
  }
  for(const {mesh,positions}of anchors){
   for(const [i,[original,id]]of positions.entries()){
    const root=roots[id];mesh.getMatrixAt(i,transform);
    if(mesh===baseMesh){transform.elements[5]=root.current-root.low;transform.elements[13]=(root.current+root.low)/2;}
    else transform.elements[13]=original+root.current-(root.top??root.y);
    mesh.setMatrixAt(i,transform);
   }
   mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  }
  const tank=roots[tankRoot];
  tankFoundation.getMatrixAt(0,transform);transform.elements[5]=tank.current-tank.low;transform.elements[13]=(tank.current+tank.low)/2;
  tankFoundation.setMatrixAt(0,transform);tankFoundation.instanceMatrix.needsUpdate=true;tankFoundation.computeBoundingSphere();
 };
 group.weather=createWeather();
 group.userData={clearRadius:300,treeMin,buildingMin,trees:trunks.length,buildings:plans.length,facilities,accessRoads:links,serviceRoads:links.length,tankBase,mountains:geography.ridges,river:false,coast:true,cloudClearRadius:5000};return group;
}

const hullAzimuth=-Math.PI/32;
function rcsShell(top,bottom,height,rows,portRows,offset,crossJets){
  const shell=new THREE.CylinderGeometry(top,bottom,height,32,rows,false,hullAzimuth);
  const {position,normal,uv}=shell.attributes,index=shell.index.array;
  const skinIndices=[],skinPositions=Array.from(position.array),skinNormals=Array.from(normal.array),skinUvs=Array.from(uv.array);
  const vertices=[],colors=[],recessIndices=[],mouths=[];
  const rimColor=new THREE.Color('#85959b'),innerColor=new THREE.Color('#303b42'),floorColor=new THREE.Color('#17232b');
  const cuts=new Set();
  const segments=16,radius=.073,depth=.042;
  const columns=[[8-offset,false],[24+offset,false]];
  if(crossJets)columns.push([0,true],[16,true]);
  for(const [column,crossJet]of columns)for(const [row,station]of portRows){
    const start=6*(column*rows+row),ids=[0,1,4,2].map(i=>index[start+i]);
    const corners=ids.map(i=>new THREE.Vector3().fromBufferAttribute(position,i));
    cuts.add(start);
    const at=(u,v)=>corners[0].clone().lerp(corners[3],u).lerp(corners[1].clone().lerp(corners[2],u),v);
    const mouth=at(.5,.5),across=at(1,.5).sub(mouth),vertical=at(.5,1).sub(mouth);
    const outward=vertical.clone().cross(across).normalize(),base=vertices.length/3,skinBase=skinPositions.length/3;
    mouths.push({position:mouth,station,crossJet});
    const ring=[];
    // Match the rectangular panel's corners while keeping the actual opening circular.
    const halfWidth=across.length(),halfHeight=vertical.length(),cornerAngle=Math.atan2(halfHeight,halfWidth);
    const cornerAngles=[-cornerAngle,cornerAngle,Math.PI-cornerAngle,Math.PI+cornerAngle,2*Math.PI-cornerAngle];
    for(let quadrant=0;quadrant<4;quadrant++){
      const from=cornerAngles[quadrant],to=cornerAngles[quadrant+1];
      for(let j=0;j<segments/4;j++){
        const angle=from+(to-from)*j/(segments/4),u=Math.cos(angle)/(2*halfWidth),v=Math.sin(angle)/(2*halfHeight);
        const edge=.5/Math.max(Math.abs(u),Math.abs(v));
        ring.push([.5+u*edge,.5+v*edge,.5+u*radius,.5+v*radius]);
      }
    }
    const leftNormal=new THREE.Vector3().fromBufferAttribute(normal,ids[0]),rightNormal=new THREE.Vector3().fromBufferAttribute(normal,ids[3]);
    for(const [eu,ev,u,v]of ring)for(const [x,y]of [[eu,ev],[u,v]]){
      skinPositions.push(...at(x,y).toArray());
      const n=leftNormal.clone().lerp(rightNormal,x);
      skinNormals.push(...n.toArray());
      skinUvs.push(THREE.MathUtils.lerp(uv.getX(ids[0]),uv.getX(ids[3]),x),THREE.MathUtils.lerp(uv.getY(ids[0]),uv.getY(ids[1]),y));
    }
    for(const [scale,inset,color]of [[1,0,rimColor],[.68,depth,innerColor],[.68,depth,floorColor]])for(const [,,u,v]of ring){
      vertices.push(...at(.5+(u-.5)*scale,.5+(v-.5)*scale).addScaledVector(outward,-inset).toArray());
      colors.push(color.r,color.g,color.b);
    }
    for(let i=0;i<segments;i++){
      const next=(i+1)%segments,a=skinBase+i*2,b=skinBase+next*2;
      skinIndices.push(a,a+1,b,b,a+1,b+1);
      const r=base+i,s=base+next;
      recessIndices.push(r,r+segments,s,s,r+segments,s+segments);
      if(i>=1&&i<segments-1)recessIndices.push(base+2*segments,r+2*segments+1,r+2*segments);
    }
  }
  for(let i=0;i<index.length;i+=6)if(!cuts.has(i))skinIndices.push(...index.subarray(i,i+6));
  shell.setAttribute('position',new THREE.Float32BufferAttribute(skinPositions,3));
  shell.setAttribute('normal',new THREE.Float32BufferAttribute(skinNormals,3));
  shell.setAttribute('uv',new THREE.Float32BufferAttribute(skinUvs,2));
  shell.setIndex(skinIndices);shell.clearGroups();
  const recess=new THREE.BufferGeometry();recess.setIndex(recessIndices);
  recess.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  recess.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));recess.computeVertexNormals();
  return {shell,recess,mouths};
}

// Both bodies are already in local nozzle coordinates. While docked, carry
// the capsule above the module, including its lights, jets and closed gear.
function dockedVehicle(c,separated,lunar,lander,spec){
  const pod=buildRocket({...c,service:null},separated,true,lunar,lander);
  const module=buildRocket({...P.emptyCraft(0),service:c.service},separated,false,lunar,false,true);
  const cabin=pod.userData,tail=module.userData;
  const stowed=cabin.underbody;
  stowed.visible=false;
  const fill={value:1};
  for(const part of cabin.parts)part.traverse(o=>{
    if(o.material?.isMeshPhongMaterial)o.material.userData.serviceHull=fill;
  });
  const carry=pod.children.slice();
  for(const node of carry)node.position.y+=spec.height;
  tail.flame.position.y=0;
  pod.add(module);
  pod.deploy=module.deploy;
  const bounds=cabin.partBounds.clone().translate(new THREE.Vector3(0,spec.height,0));
  pod.userData={...cabin,flame:tail.flame,lunarLegs:null,heatShield:null,serviceBase:0,
    height:spec.height+cabin.height,bodyTop:spec.height,partBounds:bounds.union(tail.partBounds),
    parts:[...tail.parts,...cabin.parts]};
  pod.releaseModule=()=>{
    pod.remove(module);
    for(const node of carry)node.position.y-=spec.height;
    stowed.visible=true;
    pod.departingFill=fill;
    tail.flame.visible=false;
    // Keep effects created in flight (notably atmospheric reentry) reachable.
    Object.assign(pod.userData,cabin);
    delete pod.userData.serviceBase;
    delete pod.userData.lastWing;
    pod.hullPoints=null;
    delete pod.deploy;
    delete pod.releaseModule;
    return module;
  };
  return pod;
}
export function buildRocket(c,separated,capsuleOnly=false,lunar=false,lander=false,serviceOnly=false){
  const spec=P.serviceSpec(c.service);
  if(capsuleOnly&&spec&&!serviceOnly&&P.hasCapsule(c))return dockedVehicle(c,separated,lunar,lander,spec);
  const group=new THREE.Group(),white=material('#edf1eb',{roughness:.42}),skin=material('#ffffff',{map:surface('payload'),roughness:.5}),shell=material('#ffffff',{map:surface('separator'),roughness:.55,metalness:.25}),dark=material('#4b535c',{map:surface('metal'),metalness:.78,roughness:.36,side:THREE.DoubleSide}),metal=material('#a2b3b9',{map:surface('metal'),metalness:.7,roughness:.38}),mint=material('#318d84',{metalness:.3}),orange=material('#d59257',{metalness:.3}),slots=[],parts=[],ranges=[],capsulePorts=[];let y=0,partParent=group,separatorY=null;
  const mesh=(geometry,mat,x,yy,z,parent=partParent)=>{const m=new THREE.Mesh(geometry,mat);m.position.set(x,yy,z);parent.add(m);return m;};
  const rcsMouths=[],hasCapsule=P.hasCapsule(c),activeTanks=c.stages.flatMap((s,i)=>capsuleOnly||separated&&i===0?[]:P.tanks(s).map((_,j)=>[i,j]));
  const [firstStage,firstTank]=activeTanks[0]||[],[lastStage,lastTank]=activeTanks.at(-1)||[];
  const recessMaterial=material('#ffffff',{vertexColors:true,roughness:.7});
  const recessedShell=(top,bottom,height,rows,ports,offset,mat,center)=>{
    const {shell,recess,mouths}=rcsShell(top,bottom,height,rows,ports,offset,capsuleOnly&&lunar);
    mesh(shell,mat,0,center,0).name='rcs-hull';
    mesh(recess,recessMaterial,0,center,0).name='rcs-recesses';
    for(const mouth of mouths){mouth.position.y+=center;rcsMouths.push(mouth);}
  };
  const microDetails=[],bolts=new THREE.IcosahedronGeometry(1,0),pipe=new THREE.CylinderGeometry(1,1,1,8),band=new THREE.CylinderGeometry(1,1,1,32,1,false,hullAzimuth),tankMats=Object.fromEntries(['small','medium','large'].map(k=>[k,material('#ffffff',{map:surface(k),roughness:.55,metalness:.22})])),batch=(g,m,rows)=>{const mesh=instances(partParent,g,m,rows);if(g===bolts||g.type==='TorusGeometry')microDetails.push(mesh);return mesh;};
  c.stages.forEach((s,i)=>{
    if(serviceOnly||capsuleOnly||separated&&i===0)return;
    const accent=s.engine===0?orange:s.engine===2?material('#6488bd',{metalness:.3}):mint;const startPart=(part,ordinal=0,index=null)=>{partParent=new THREE.Group();partParent.userData.part={stage:i,part,ordinal,index};group.add(partParent);parts.push(partParent);};
    if(i===1&&c.separator&&!separated){startPart('separator');const cover=s.engine===null?.65:s.engine===1?2.32:2.15;separatorY=y+cover/2;mesh(new THREE.CylinderGeometry(1.47,1.47,cover,32,1,false,hullAzimuth),shell,0,separatorY,0);batch(band,orange,[.12,cover-.12].map(dy=>[0,y+dy,0,1.49,.18,1.49]));batch(bolts,metal,Array.from({length:12},(_,j)=>{const a=j*Math.PI/6;return [1.48*Math.sin(a),y+.14,1.48*Math.cos(a),.035,.035,.035];}));y+=.65;}
    const base=y;
    if(s.engine!==null){
      startPart('engine-'+s.engine);if(i===1&&!separated)partParent.userData.pickY=y+(s.engine===1?1.7:1.5);
      const clustered=s.engine===0,centers=clustered?[[-.61,-.61],[-.61,.61],[.61,-.61],[.61,.61]]:[[0,0]],throat=clustered?.25:.3,rim=clustered?.58:s.engine===2?.95:1.38,bellHeight=clustered?1.25:1.65,radius=h=>throat+(rim-throat)*Math.pow(Math.max(0,1-h/bellHeight),1.35),profile=Array.from({length:13},(_,j)=>new THREE.Vector2(radius(j*bellHeight/12),j*bellHeight/12));
      batch(new THREE.LatheGeometry(profile,24),dark,centers.map(([x,z])=>[x,y,z,1,1,1])).name='engine-bells';
      // The mount joins the bells to the full-width tank seat inside the engine slot.
      const mount=[[0,bellHeight-.04],[1.16,bellHeight-.04],[1.16,1.73],[1.4,1.93],[1.4,2],[0,2]].map(([r,h])=>new THREE.Vector2(r,h));
      mesh(new THREE.LatheGeometry(mount,32,hullAzimuth),metal,0,y,0).name='engine-mount';
      const ribs=[];for(const [x,z]of centers)for(let j=0;j<(clustered?5:8);j++){const h=.07+j*(clustered?.23:.2),r=radius(h)+.025;ribs.push([x,y+h,z,r,r,1,Math.PI/2]);}batch(new THREE.TorusGeometry(1,.022,4,20),accent,ribs);
      batch(bolts,metal,Array.from({length:16},(_,j)=>{const a=j*Math.PI/8;return [.97*Math.sin(a),y+1.8,.97*Math.cos(a),.055,.035,.055];}));batch(pipe,metal,[[-.72,y+1.25,.72,.055,.75,.055],[.72,y+1.25,.72,.055,.75,.055]]);batch(new THREE.BoxGeometry(1,1,1),metal,[[-.55,y+1.22,.68,.34,.38,.3],[.55,y+1.22,.68,.34,.38,.3]]);y+=2;
    }
    partParent=group;const tanks=P.tanks(s),joins=[y],ordinals={small:0,medium:0,large:0};
    tanks.forEach((part,j)=>{
      const h=part==='large'?4.1:part==='medium'?3.25:2.4;
      startPart(part,ordinals[part]++,j);
      const rows=Math.round(h/.22),ports=[];
      if(i===firstStage&&j===firstTank)ports.push([rows-3,'lower']);
      if(i===lastStage&&j===lastTank&&!hasCapsule)ports.push([2,'upper']);
      if(ports.length)recessedShell(1.4,1.4,h,rows,ports,c.boosters&&!separated?4:0,tankMats[part],y+h/2);
      else mesh(new THREE.CylinderGeometry(1.4,1.4,h,32,1,false,hullAzimuth),tankMats[part],0,y+h/2,0);
      const capsuleSeat=hasCapsule&&i===c.stages.length-1;
      const seams=[...(j===0?[s.engine===null?.2:.08]:[]),j<tanks.length-1||capsuleSeat?h:h-.2];
      batch(band,accent,seams.map(dy=>[0,y+dy,0,1.43,.23,1.43])).name='tank-collars';
      batch(pipe,metal,[[-.2,y+h/2,1.41,.04,h*.67,.04],[.2,y+h/2,1.41,.04,h*.67,.04],[0,y+h*.48,1.44,.115,.06,.115,Math.PI/2]]);
      batch(bolts,metal,seams.flatMap(dy=>Array.from({length:8},(_,j)=>{const a=j*Math.PI/4;return [1.44*Math.sin(a),y+dy,1.44*Math.cos(a),.04,.04,.04];})));y+=h;joins.push(y);
    });
    partParent=group;
    slots[i]=(base+y)/2;ranges[i]={base,engine:s.engine===null?0:2,large:s.large,medium:s.medium||0,small:s.small,joins};
  });
  const bodyTop=y,boosters=new THREE.Group(),boosterFlames=[];boosters.userData.part={stage:0,part:'boosters',ordinal:0,index:null};
  if(c.boosters&&!separated&&!capsuleOnly){for(const [i,[x,z]]of P.boosterMounts(c.boosters).entries()){
    const start=boosters.children.length;
    mesh(new THREE.CylinderGeometry(.65,.65,5.6,20),white,x*2.4,3.4,z*2.4,boosters);mesh(new THREE.ConeGeometry(.65,1,20),orange,x*2.4,6.7,z*2.4,boosters);mesh(new THREE.CylinderGeometry(.35,.5,.6,16),dark,x*2.4,.3,z*2.4,boosters);
    const braces=instances(boosters,new THREE.BoxGeometry(1.1,.15,.2),metal,[ranges[0].joins[0]+.2,Math.min(ranges[0].joins[1]-.2,5.9)].map(h=>[x*1.9,h,z*1.9,1,1,1,0,z?Math.PI/2:0,0]));braces.name='booster-brace';
    for(const child of boosters.children.slice(start))child.userData.booster=i;
    const flame=new THREE.Mesh(exhaustGeometry(),exhaustMaterial('#ff9436'));flame.position.set(x*2.4,0,z*2.4);flame.visible=false;flame.frustumCulled=false;flame.name='booster-flame';group.add(flame);boosterFlames.push(flame);
  }group.add(boosters);parts.push(boosters);}
  if(spec){
    const {root,unfold}=window.RocketServiceArt.build(spec,y,!capsuleOnly&&!serviceOnly);
    root.userData.part={stage:c.stages.length-1,part:'service',ordinal:0,index:null};
    group.userData.serviceBase=y;
    group.deploy=unfold;
    parts.push(root);group.add(root);y+=spec.height;
  }
  if(P.hasCapsule(c)){partParent=new THREE.Group();partParent.userData.part={stage:c.stages.length-1,part:'capsule',ordinal:0,index:null};group.add(partParent);parts.push(partParent);
  recessedShell(1.25,1.4,2,10,[[1,capsuleOnly?'upper':null],[8,capsuleOnly?'lower':'upper']],c.boosters&&!separated&&!capsuleOnly?4:0,skin,y+1);
  mesh(new THREE.SphereGeometry(1.25,32,20,hullAzimuth,Math.PI*2,0,Math.PI/2),white,0,y+2,0);const faceY=y+1.1;
   batch(new THREE.SphereGeometry(1,12,8),dark,[-1,1].map(side=>[side*.4,faceY,1.24,.16,.16,.16]));
   const eyeLight=material('#ffffff',{emissive:'#fff2d5',emissiveIntensity:0});
   const lenses=[-1,1].map(side=>[side*.4-.03,faceY+.05,1.37,.10,.10,.10]);
   batch(new THREE.SphereGeometry(1,12,8),eyeLight,lenses).name='capsule-eye-lights';
   group.userData.eyeLight=eyeLight;
   group.userData.eyeEffects=createCapsuleHeadlights(group,lenses);
  const smile=new THREE.TorusGeometry(.24,.035,6,14,Math.PI);const mouth=mesh(smile,dark,0,faceY-.25,1.32);mouth.rotation.z=Math.PI;
  mesh(new THREE.CylinderGeometry(.04,.04,1.1,8),metal,0,y+3.6,0);mesh(new THREE.SphereGeometry(.17,10,8),orange,0,y+4.15,0);
  for(const side of [-1,1]){const angle=side*20*Math.PI/180,pod=mesh(new THREE.SphereGeometry(.22,16,12),white,side*1.39,y+1.12,0);pod.scale.set(.85,1.5,1);pod.name='capsule-engine-pod';
    const nozzle=new THREE.Group();nozzle.position.set(side*1.5,y+.95,0);nozzle.rotation.z=angle;partParent.add(nozzle);const bell=mesh(new THREE.CylinderGeometry(.07,.13,.16,16,1,true),dark,0,0,0,nozzle);bell.name='capsule-return-engine';const rim=mesh(new THREE.TorusGeometry(.13,.012,6,20),metal,0,-.08,0,nozzle);rim.rotation.x=Math.PI/2;rim.name='capsule-engine-exit';capsulePorts.push([side*1.5+.08*Math.sin(angle),y+.95-.08*Math.cos(angle),0,angle]);}
  }
  partParent=group;
  if(capsuleOnly&&!spec){
    const underside=group.userData.underbody=new THREE.Group();
    parts.find(p=>p.userData.part.part==='capsule').add(underside);
    const shield=mesh(new THREE.CylinderGeometry(1.4,1.3,.25,48),material('#40382f',{roughness:.96,metalness:0,emissive:'#ff6622',emissiveIntensity:0}),0,.05,0,underside);
    shield.name='capsule-heat-shield';group.userData.heatShield=shield;
  }
  if(lander&&capsuleOnly&&!spec){
    const cabin=group.userData.underbody;
    const shoe=new THREE.CylinderGeometry(.35,.39,.13,16);
    const legs=group.userData.lunarLegs=[];
    const up=new THREE.Vector3(0,1,0);
    for(const x of [-1.85,1.85])for(const z of [-1.85,1.85]){
      const foot=mesh(shoe,metal,x,-.485,z,cabin);
      foot.name='lunar-landing-foot';
      const anchor=new THREE.Vector3(x*.44,.58,z*.44),end=new THREE.Vector3(x,-.43,z);
      const brace=mesh(new THREE.CylinderGeometry(.09,.12,1,8),metal,0,0,0,cabin);
      const direction=new THREE.Vector3();
      const compress=travel=>{
        foot.position.y=-.485+travel;
        end.y=-.43+travel;
        brace.position.copy(anchor).lerp(end,.5);
        direction.subVectors(anchor,end);
        brace.scale.y=direction.length();
        brace.quaternion.setFromUnitVectors(up,direction.normalize());
      };
      legs.push(compress);
      compress(0);
    }
  }
  const rcs=[new THREE.Group(),new THREE.Group()],crossRcs=capsuleOnly&&lunar?[new THREE.Group(),new THREE.Group()]:[];
  const translateRcs=lander&&capsuleOnly?Array.from({length:2},()=>Array.from({length:2},()=>new THREE.Group())):[];
  for(const {position,station,crossJet}of rcsMouths){
    if(!station)continue;
    const side=Math.sign(crossJet?-position.z:position.x),direction=station==='upper'?-side:side;
    const jets=(crossJet?crossRcs:rcs)[direction===1?1:0];
    const sideJets=translateRcs[crossJet?1:0]?.[(crossJet?side:-side)===1?1:0];
    for(const [radius,length,opacity,color]of [[.18,1.65,.45,'#7bc9ff'],[.085,1.05,.9,'#e1f6ff']]){
      const geometry=new THREE.LatheGeometry([[.037,0],[radius,length*.28],[radius*.5,length*.68],[0,length]].map(([r,h])=>new THREE.Vector2(r,h)),10).translate(0,-length/2,0);
      const plume=mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}),
        position.x+(crossJet?0:side*length/2),position.y,position.z-(crossJet?side*length/2:0),jets);
      plume.rotation[crossJet?'x':'z']=-side*Math.PI/2;plume.userData.baseOpacity=opacity;
      if(sideJets){
        const lateral=plume.clone();
        lateral.material=plume.material.clone();
        lateral.material.color.set(radius>.1?'#8be4ff':'#effdff');
        lateral.scale.setScalar(1.18);
        sideJets.add(lateral);
      }
    }
  }
  for(const jets of translateRcs.flat())jets.name='lunar-translation-rcs';
  for(const jets of [...rcs,...crossRcs,...translateRcs.flat()]){jets.visible=false;group.add(jets);}
  group.userData.crossRcs=crossRcs;
  group.userData.translateRcs=translateRcs;
  const flame=new THREE.Group(),clustered=capsuleOnly?!spec:c.stages[separated?1:0]?.engine===0,exits=capsuleOnly&&!spec?capsulePorts:clustered?[[-.61,-.61],[-.61,.61],[.61,-.61],[.61,.61]]:[[0,0]];flame.position.y=capsuleOnly?0:-.04;flame.userData.ports=capsuleOnly?capsulePorts:null;
  if(capsuleOnly&&!spec){
    for(const [x,y,z,angle] of capsulePorts){
      const port=new THREE.Mesh(exhaustGeometry(),exhaustMaterial('#6fcdff',1.28));
      port.position.set(x,y,z);port.rotation.z=angle;port.frustumCulled=false;
      flame.add(port);
    }
  }else{
    const edge=clustered?'#ff9a38':separated?'#74c2ff':'#73b8ed';
    const plume=instances(flame,exhaustGeometry(),exhaustMaterial(edge,separated?1.55:1.23),exits.map(([x,z])=>[x,0,z,1,1,1]));
    plume.frustumCulled=false;
    flame.userData.jet=plume.material.uniforms.jet.value;
    flame.userData.clustered=clustered;
  }
  for(const part of parts)part.traverse(mesh=>{
    if(spec&&(capsuleOnly||serviceOnly)&&mesh.isMesh&&mesh.material.isMeshPhongMaterial)mesh.material.userData.serviceHull={value:1};
    if(mesh.isMesh&&!microDetails.includes(mesh)&&(mesh.material.isMeshPhongMaterial||mesh.material.isMeshLambertMaterial))mesh.castShadow=mesh.receiveShadow=true;
  });
  flame.visible=false;group.add(flame);group.microDetails=microDetails;
  group.userData={...group.userData,slots,parts,ranges,separatorY,bodyTop:y,
    height:Math.max(y+(P.hasCapsule(c)?4.4:0),boosterFlames.length?7.2:0),flame,rcs,boosters,boosterFlames};
  group.updateMatrixWorld(true);
  const bounds=new THREE.Box3();
  for(const part of parts)bounds.union(new THREE.Box3().setFromObject(part));
  group.userData.partBounds=bounds;
  return group;
}
