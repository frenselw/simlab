import {nightShader,nightUniforms} from './night-light.js';
import * as THREE from './vendor/three-0.185.1/three.module.min.js';

const R=6371000,radial=new THREE.Vector3(),east=new THREE.Vector3(),north=new THREE.Vector3(),sample=new THREE.Vector3();
export function terrainNormal(point,out){
 const S=window.RocketSurface;radial.copy(point).normalize();
 if(S.waterAt(radial.x,radial.y,radial.z))return out.copy(radial);
 east.set(0,1,0).cross(radial);if(east.lengthSq()<.001)east.set(1,0,0).cross(radial);east.normalize();north.crossVectors(radial,east).normalize();
 const extent=radial.y>0?Math.max(Math.abs(radial.x),Math.abs(radial.z))*R:Infinity,step=THREE.MathUtils.lerp(450,16000,THREE.MathUtils.smoothstep(extent,120000,240000));
 const height=(axis,sign)=>{sample.copy(radial).addScaledVector(axis,sign*step/R).normalize();return S.heightAt(sample.x,sample.y,sample.z);};
 const dx=(height(east,1)-height(east,-1))/(2*step),dz=(height(north,1)-height(north,-1))/(2*step);
 return out.copy(radial).addScaledVector(east,-dx).addScaledVector(north,-dz).normalize();
}
export const yieldTerrainTask=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));
export function setTerrainNormals(geometry,origin,landOnly=false,first=0,last=geometry.attributes.position.count){
 const started=performance.now(),p=geometry.attributes.position,n=geometry.attributes.normal||new THREE.BufferAttribute(new Float32Array(p.count*3),3),water=geometry.attributes.surfaceWater||new THREE.BufferAttribute(new Float32Array(p.count),1),point=new THREE.Vector3(),normal=new THREE.Vector3();
 for(let i=first;i<last;i++){point.fromBufferAttribute(p,i).add(origin);terrainNormal(point,normal);n.setXYZ(i,normal.x,normal.y,normal.z);sample.copy(point).normalize();water.setX(i,!landOnly&&window.RocketSurface.waterAt(sample.x,sample.y,sample.z)?1:0);}geometry.setAttribute('normal',n);geometry.setAttribute('surfaceWater',water);n.needsUpdate=water.needsUpdate=true;return performance.now()-started;
}
export const terrainSlopeDetail={value:1};
// One periodic texture supplies both water normals and quiet land variation without another render pass.
const surfacePixels=new Uint8Array(128*128*4);
let landSeed=9127;
// Periodic value noise in the existing blue channel. Independent octaves
// break up crop-row artefacts without another texture or per-frame noise.
function patch(x,y,period,seed=0){
 const scale=128/period;
 const corner=(i,j)=>{
   let n=Math.imul((i%period)+173*(j%period)+period*599+seed,0x45d9f3b);
   n=Math.imul(n^(n>>>16),0x45d9f3b);
   return ((n^(n>>>16))>>>0)/4294967296-.5;
 };
 const i=Math.floor(x/scale),j=Math.floor(y/scale);
 const ease=t=>t*t*(3-2*t),u=ease(x/scale-i),v=ease(y/scale-j);
 return ((1-u)*corner(i,j)+u*corner(i+1,j))*(1-v)+((1-u)*corner(i,j+1)+u*corner(i+1,j+1))*v;
}
// Independent roughness on each axis avoids coherent rows of specular peaks.
function ripple(x,y,seed){
 return Math.round(127.5+108*patch(x,y,9,seed)+85*patch(x,y,23,seed)+60*patch(x,y,51,seed));
}
for(let y=0;y<128;y++)for(let x=0;x<128;x++){
 landSeed=(Math.imul(landSeed,1664525)+1013904223)>>>0;
 const i=(y*128+x)*4;
 surfacePixels[i]=ripple(x,y,45893);surfacePixels[i+1]=ripple(x,y,76141);
 surfacePixels[i+2]=Math.round(127.5+108*patch(x,y,5)+70*patch(x,y,11)+45*patch(x,y,23)+30*patch(x,y,54));surfacePixels[i+3]=landSeed>>>24;
}
const surfaceTexture=new THREE.DataTexture(surfacePixels,128,128);surfaceTexture.wrapS=surfaceTexture.wrapT=THREE.RepeatWrapping;surfaceTexture.magFilter=THREE.LinearFilter;surfaceTexture.minFilter=THREE.LinearMipmapLinearFilter;surfaceTexture.generateMipmaps=true;surfaceTexture.needsUpdate=true;
export const surfaceTextureBytes=128*128*4*4/3;
export const regionalSurfaceTexture={value:null};
export const worldSurfaceTexture={value:null};
export async function createRegionalSurfaceTexture(signal){
 const size=2049,extent=240000,surface=window.RocketSurface,pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++){
  const n=(y/(size-1)*2-1)*extent/R;
  for(let x=0;x<size;x++){
   const e=(x/(size-1)*2-1)*extent/R,u=Math.sqrt(1-e*e-n*n);
   const height=surface.heightAt(e,u,n),h=Math.round(height*10),i=(y*size+x)*4;
   pixels[i]=h>>>8;pixels[i+1]=h&255;
   pixels[i+2]=Math.round(255*surface.forestAt(e,u,n,height));
   // Pack an approximate distance from dry ground into the spare alpha
   // channel. The gradient is a colour cue, never a water-depth reading.
   pixels[i+3]=h>0?0:Math.min(255,
     x?pixels[i-1]+10:255,y?pixels[i-4*size+3]+10:255,
     x&&y?pixels[i-4*size-1]+14:255,y&&x<size-1?pixels[i-4*size+7]+14:255);
  }
  if(y%8===7){
   await yieldTerrainTask();
   if(signal.aborted)return null;
  }
 }
 for(let y=size-1;y>=0;y--){
  for(let x=size-1;x>=0;x--){
   const i=(y*size+x)*4+3;
   if(pixels[i])pixels[i]=Math.min(pixels[i],x<size-1?pixels[i+4]+10:255,
     y<size-1?pixels[i+4*size]+10:255,y<size-1&&x?pixels[i+4*size-4]+14:255,
     y<size-1&&x<size-1?pixels[i+4*size+4]+14:255);
  }
  if(y%128===0){await yieldTerrainTask();if(signal.aborted)return null;}
 }
 const texture=new THREE.DataTexture(pixels,size,size);
 texture.minFilter=texture.magFilter=THREE.LinearFilter;
 texture.needsUpdate=true;
 return texture;
}
export function createWorldSurfaceTexture(){
 const grid=window.RocketSurface.surfaceGrid(),width=(grid.width-1)/4,height=(grid.height+3)/4,pixels=new Uint8Array(width*height*2);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const h=grid.data[(grid.height-1-y*4)*grid.width+x*4]&32767,i=(y*width+x)*2;pixels[i]=h>>>8;pixels[i+1]=h&255;}
 // Coarse orbital fallback leaves memory for six view-streamed kilometre-scale normal tiles.
 const texture=new THREE.DataTexture(pixels,width,height,THREE.RGFormat);texture.wrapS=THREE.RepeatWrapping;texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.generateMipmaps=false;texture.needsUpdate=true;worldSurfaceTexture.value=texture;return texture;
}
// Scale and fractional origin of each wave layer. The follow camera uses
// kilometres relative to the craft, so the shader only needs small offsets.
const waveLayers=[[7160,3820],[1470,1470],[384,227],[68,26],[19,7.5]]
 .map(([x,y])=>new THREE.Vector4(1/x,1/y,0,0));
function anchorWaves(direction){
 // Measure distance along the flight path. Projecting the entire sphere to
 // its xz plane would squash waves to lines a quarter orbit from the pad.
 const theta=Math.atan2(direction.x,direction.y),turn=theta/(2*Math.PI);
 const blend=THREE.MathUtils.smoothstep(Math.abs(theta),.04,.08);
 const local=R*direction.x*(1-blend),north=R*direction.z;
 for(const layer of waveLayers){
  // Match the launch chart near shore, then use whole tile counts per
  // revolution to join across ±π. Reduce in double precision before upload.
  layer.z=((.96*local-.28*north)*layer.x+blend*turn*Math.round(2*Math.PI*R*.96*layer.x))%1;
  layer.w=((.28*local+.96*north)*layer.y+blend*turn*Math.round(2*Math.PI*R*.28*layer.y))%1;
 }
}
export function orientGroundSphere(geometry,direction){
 anchorWaves(direction);
 const data=geometry.userData;if(data.groundAnchor&&data.groundAnchor.distanceTo(direction)*R<5000)return false;
 data.groundBase ||= geometry.attributes.position.array.slice();data.groundAnchor=direction.clone();
 const target=direction.clone().applyAxisAngle(new THREE.Vector3(0,1,0),-.7),rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),target),p=new THREE.Vector3(),positions=geometry.attributes.position,normals=geometry.attributes.normal;
 for(let i=0;i<positions.count;i++){p.fromArray(data.groundBase,i*3).applyQuaternion(rotation);positions.setXYZ(i,p.x,p.y,p.z);normals.setXYZ(i,p.x,p.y,p.z);}positions.needsUpdate=normals.needsUpdate=true;geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1);return true;
}
export const launchFacilities=[['assembly',650,200,130,42,90],['logistics',850,260,90,18,60],['control',580,-480,80,22,50],['utility',720,420,42,12,30]];
export const launchRoads=[[[15,5],[50,12],[200,60],[320,60]],[[320,60],[460,60],[489,69],[554,183],[583,200]],[[320,273],[715,273],[850,292]],[[320,-450],[450,-450],[580,-453]],[[320,420],[650,420],[720,437]],[[320,-950],[800,-950],[1025,-950]],[[320,-1800],[320,2400]]];
const glNumber=n=>n.toFixed(3);
const roadSegments=launchRoads.flatMap((points,index)=>{
 let travelled=0;
 return points.slice(1).map(([x,z],i)=>{
  const [a,b]=points[i],length=Math.hypot(x-a,z-b),width=index===launchRoads.length-1?9:6;
  const segment=`roadSegment(p,vec2(${glNumber(a)},${glNumber(b)}),vec2(${glNumber((x-a)/length)},${glNumber((z-b)/length)}),${glNumber(length)},${glNumber(width)},${glNumber(travelled)},aa,nearest);`;
  travelled+=length;
  return segment;
 });
}).join('\n');
const siteShadows=launchFacilities.map(([, ...shape])=>shape);
export const launchSiteShader=`
void roadSegment(vec2 p,vec2 a,vec2 tangent,float span,float width,float start,float aa,inout vec3 nearest){
 vec2 offset=p-a;
 float along=clamp(dot(offset,tangent),0.0,span);
 vec2 delta=offset-tangent*along;
 float reach=width+2.0+aa;
 if(dot(delta,delta)>reach*reach)return;
 float distanceToLine=length(delta);
 if(distanceToLine-width<nearest.x-nearest.y)nearest=vec3(distanceToLine,width,start+along);
}
vec3 siteRoadColor(vec3 base,vec2 p,float aa){
 if(p.x< -17.0||p.x>1050.0||p.y< -1820.0||p.y>2420.0||aa>=5.0)return base;
 vec3 nearest=vec3(1e6,0.0,0.0);
 ${roadSegments}
 float edge=nearest.x-nearest.y;
 bool yardArea=p.x<43.&&abs(p.y)<34.;
 if(edge>2.+aa&&!yardArea)return base;
 // Warm gravel verge, shaded kerb and softer worn paths in the asphalt.
 float shoulder=1.-smoothstep(1.3-aa,2.+aa,edge);
 float asphalt=1.-smoothstep(-aa,aa,edge);
 float kerb=1.-smoothstep(.22-aa,.22+aa,abs(edge-.38));
 float side=1.-smoothstep(.20-aa,.20+aa,abs(edge+.8));
 float stripe=1.-smoothstep(.32-aa,.32+aa,nearest.x);
 float dash=1.-smoothstep(4.8-aa,4.8+aa,abs(mod(nearest.z,21.)-10.5));
 float marks=1.-smoothstep(.45,1.8,aa);
 float lane=1.-smoothstep(0.,1.6+aa,abs(nearest.x-nearest.y*.45));
 vec3 road=mix(vec3(.071,.108,.116),vec3(.14,.185,.188),.37*lane+.24*base.g);
 vec3 surface=mix(base,vec3(.39,.33,.21)+base*.16,shoulder*.88);
 surface=mix(surface,vec3(.66,.61,.44),kerb*marks);
 // Leave the crossroad clear instead of crossing two dashed centre lines.
 float junction=min(min(abs(p.y-60.),abs(p.y-273.)),min(abs(p.y-420.),min(abs(p.y+450.),abs(p.y+950.))));
 float openRoad=smoothstep(13.-aa,14.+aa,max(abs(p.x-320.),junction));
 road=mix(road,vec3(.80,.79,.58),side*.86*marks);
 road=mix(road,vec3(.94,.59,.14),stripe*dash*marks*openRoad);
 surface=mix(surface,road,asphalt);
 if(yardArea){
  // A paved service yard joins the deck to the access road and pump house.
  vec2 yard=abs(p-vec2(27.,13.5))-vec2(12.,16.8);
  float rim=min(length(p)-10.8,min(max(yard.x,yard.y),max(abs(p.x-13.)-5.,abs(p.y-4.)-6.)));
  float paving=1.-smoothstep(-aa,aa,rim);
  float paint=1.-smoothstep(.14-aa,.14+aa,abs(rim+.53));
  vec3 stone=mix(vec3(.34,.40,.37)+base*.065,vec3(.96,.68,.19),paint*marks);
  surface=mix(surface,stone,paving*(1.-asphalt));
 }
 return mix(surface,base,smoothstep(2.5,5.0,aa));
}
float buildingShadow(vec2 point,vec2 center,vec2 size,float height,vec2 direction){
 vec2 projected=direction*height;
 vec2 edge=abs(point-center-projected*.5)-(size+abs(projected))*.5;
 return 1.0-smoothstep(-.45,2.2,max(edge.x,edge.y));
}
float siteShadow(vec2 p,vec3 localSun){
 if(p.x< -100.0||p.x>1020.0||p.y< -670.0||p.y>600.0)return 1.0;
 vec2 direction=clamp(-localSun.xz/max(.28,localSun.y),vec2(-2.4),vec2(2.4));
 float shadow=0.0;
 ${siteShadows.map(([x,z,w,h,d])=>`shadow=max(shadow,buildingShadow(p,vec2(${glNumber(x)},${glNumber(z)}),vec2(${glNumber(w)},${glNumber(d)}),${glNumber(h)},direction));`).join('\n')}
 return 1.0-.29*shadow*smoothstep(.02,.22,localSun.y);
}
`;
export const surfaceUniforms={...nightUniforms,uWorldSurface:worldSurfaceTexture,uDetailEnabled:{value:0},uDetailAtlas:{value:null},uDetailLookup:{value:null},uRegionalSurface:regionalSurfaceTexture,uRegionalSurfaceReady:{value:0},uSurfaceMap:{value:surfaceTexture},uSurfaceTime:{value:0},uSurfaceDetail:{value:1},uSurfaceRotation:{value:new THREE.Matrix3()},uSurfaceStrength:{value:1},uOrbitalMap:{value:null},uOrbitalBlend:{value:0},uAerialDensity:{value:0}};
surfaceUniforms.uGroveShade={value:null};
surfaceUniforms.uLowMist={value:0};
surfaceUniforms.uWaveLayers={value:waveLayers};
// Shore colour and breaking waves have different viewing ranges.
surfaceUniforms.uShoreWeights={value:new THREE.Vector2(1,1)};
// Contact point in scene kilometres, age in seconds, impact strength.
surfaceUniforms.uSplashdown={value:[new THREE.Vector4(),new THREE.Vector4()]};
export const geographicGLSL=`
vec3 geographicDirection(vec3 p){
 float lat=.605629,lon=-2.101376;
 vec3 up=vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon)),east=vec3(-sin(lon),0.0,cos(lon)),north=vec3(-sin(lat)*cos(lon),cos(lat),-sin(lat)*sin(lon));
 return east*p.x+up*p.y+north*p.z;
}
vec2 geographicUv(vec3 geo){return vec2(atan(geo.z,geo.x)/6.283185307+.5,asin(clamp(geo.y,-1.0,1.0))/3.141592654+.5);}
`;
export const groundLight=nightShader+`
uniform float uLowMist;
uniform vec4 uWaveLayers[5];
uniform vec2 uShoreWeights;
uniform vec4 uSplashdown[2];
#ifdef LAUNCH_LIGHTING
uniform sampler2D uGroveShade;
#endif
uniform float uSlopeDetail,uSurfaceTime,uSurfaceDetail,uSurfaceStrength,uAerialDensity;
uniform sampler2D uSurfaceMap,uRegionalSurface,uWorldSurface,uDetailAtlas,uDetailLookup;
uniform float uDetailEnabled,uRegionalSurfaceReady;uniform mat3 uSurfaceRotation;
vec3 surfaceLight(vec3 normal,vec3 radial,vec3 sun,vec4 moon);
vec3 terrainIrradiance(vec3 normal,vec3 radial,vec3 sun){
 return surfaceLight(normal,radial,sun,lunarRay(radial));
}
float groundSunVisibility=1.0,siteShadowWeight=1.0;
${launchSiteShader}
${geographicGLSL}
float regionalHeight(vec2 uv){return dot(texture2D(uRegionalSurface,(uv*2048.0+.5)/2049.0).rg,vec2(65280.0,255.0))*.1;}
float worldHeight(vec2 uv){uv.x=fract(uv.x);uv.y=clamp(uv.y,0.0,1.0);return dot(texture2D(uWorldSurface,(uv*vec2(2048.0,1024.0)+.5)/vec2(2048.0,1025.0)).rg,vec2(65280.0,255.0));}
vec4 detailEntry(vec2 cell){
 cell=vec2(mod(cell.x,144.0),clamp(cell.y,0.0,71.0));
 return texture2D(uDetailLookup,(cell+.5)/vec2(144.0,72.0));
}
vec4 detailedNormal(vec2 uv){
 if(uDetailEnabled<.5)return vec4(0.0);uv.x=fract(uv.x);uv.y=clamp(uv.y,0.0,.9999999);vec2 cell=floor(uv*vec2(144.0,72.0));vec4 entry=detailEntry(cell);float slot=floor(entry.r*255.0+.5)-1.0;if(slot<0.0)return vec4(0.0);
 vec2 local=uv*vec2(144.0,72.0)-cell,atlas=(vec2(mod(slot,4.0),floor(slot/4.0))*259.0+1.5+local*256.0)/vec2(1036.0,777.0);
 // Use the same opacity on each side of a shared edge, including a tile still loading.
 vec2 blend=smoothstep(vec2(0.0),vec2(4.0/256.0),min(local,1.0-local));
 vec2 adjacent=step(vec2(.5),local)*2.0-1.0;
 float x=entry.g,y=entry.g,corner=entry.g;
 if(blend.x<1.0)x=min(x,detailEntry(cell+vec2(adjacent.x,0.0)).g);
 if(blend.y<1.0)y=min(y,detailEntry(cell+vec2(0.0,adjacent.y)).g);
 if(blend.x<1.0&&blend.y<1.0)corner=min(min(x,y),detailEntry(cell+adjacent).g);
 float opacity=mix(mix(corner,y,blend.x),mix(x,entry.g,blend.x),blend.y);
 return vec4(normalize((texture2D(uDetailAtlas,atlas).rgb*255.0-128.0)/127.0),opacity);
}
vec3 surfaceLight(vec3 normal,vec3 radial,vec3 sun,vec4 moon){
 normal=normalize(mix(radial,normal,uSlopeDetail));
 float elevation=dot(radial,sun),day=smoothstep(-.12,.18,elevation);
 float sky=clamp(dot(normal,radial),0.0,1.0);
 vec3 nightAmbient=mix(vec3(.004,.008,.016),vec3(.0115,.0195,.033),uAerialDensity);
 nightAmbient*=1.+starFill(normal);
 nightAmbient+=moonDiffuse(moon,normal)*.019;
 vec3 ambient=mix(nightAmbient,vec3(.20,.27,.35),day)*mix(.56,1.0,sky*sky);
 float lowSun=1.0-smoothstep(-.04,.35,elevation);
 vec3 sunColor=vec3(1.0,.96-.16*lowSun,.86-.27*lowSun);
 float incidence=dot(normal,sun);
 float slope=incidence-elevation;
 // Use the same soft-edged sun and shadow planes from contact mesh to globe.
 float direct=max(0.0,incidence+.55*slope);
 float planes=.30*smoothstep(.01,.10,direct)+.39*smoothstep(.30,.39,direct)+.32*smoothstep(.65,.74,direct);
 direct=mix(direct,planes,.55);
 ambient*=mix(vec3(.68,.89,1.15),vec3(1.04,1.03,.94),smoothstep(-.12,.06,slope));
 return ambient+sunColor*min(direct,1.1)*.94*smoothstep(-.03,.02,elevation)*groundSunVisibility;
}
vec3 aerialColor(vec3 color,vec3 radial,vec3 sun,float distanceKm){
 if(uLowMist>.001){
  float mist=1.0-exp(-max(0.0,distanceKm-.095)*1.7);
  vec3 ridges=mix(vec3(.035,.24,.24),vec3(.43,.76,.86),smoothstep(.35,8.0,distanceKm));
  color=mix(color,ridges,uLowMist*mist*.89*smoothstep(-.12,.18,dot(radial,sun)));
 }
 if(uAerialDensity<=0.0||distanceKm<=1.0)return color;
 float day=smoothstep(-.12,.18,dot(radial,sun));
 float haze=uAerialDensity*.33*(1.0-exp(-(distanceKm-1.0)/38.0));
 return mix(color,vec3(.29,.48,.62),haze*day);
}
// Measure on the sphere before projecting to a texture chart. The chart
// collapses along some sightlines, particularly near the limb of the globe.
float groundPixel(vec3 p){
 return 6371000.*max(length(dFdx(p)),length(dFdy(p)));
}
vec3 landSurfaceTint(vec3 point,float footprint){
 vec3 metres=normalize(point)*6371000.0;
 vec2 chart=vec2(metres.x+.37*metres.y,metres.z-.63*metres.y);
 vec2 dx=dFdx(chart),dy=dFdy(chart);
 if(footprint>=220.0||uSurfaceStrength<=0.0)return vec3(1.0);
 float broad=textureGrad(uSurfaceMap,chart/38000.0,dx/38000.0,dy/38000.0).a-.5;
 float tint=broad*.32*(1.0-smoothstep(50.0,220.0,footprint));
 if(footprint<65.0){
  mat2 rotation=mat2(.8,.6,-.6,.8);
  vec2 fineUv=rotation*chart/8900.0+vec2(.018,-.024)*broad;
  float fine=textureGrad(uSurfaceMap,fineUv,rotation*dx/8900.0,rotation*dy/8900.0).a-.5;
  tint+=fine*.20*(1.0-smoothstep(12.0,65.0,footprint));
 }
 return vec3(1.0)+tint*vec3(1.0,.85,.66)*uSurfaceStrength;
}
vec3 shadeSurface(vec3 base,vec3 normal,vec3 radial,vec3 point,vec3 world,vec3 sun,float water){
 vec3 p=normalize(point);vec2 metres=p.xz*6371000.0;
 float footprint=groundPixel(p);
 vec3 landTint=landSurfaceTint(p,footprint);
 vec2 atlas=vec2(metres.x+.51*p.y*6371000.,metres.y-.29*p.y*6371000.);
 // Retire each local pigment layer before the same tile spans many
 // regions on screen. At planet scale the geographic map owns the colour.
 vec2 ax=dFdx(atlas),ay=dFdy(atlas);
 float broad=.5,wash=.5;
 if(footprint<900.){
  vec3 bank=textureGrad(uSurfaceMap,atlas/295000.,ax/295000.,ay/295000.).rgb;
  broad+=(bank.b-.5)*(1.-smoothstep(120.,900.,footprint));
  if(footprint<140.){
   mat2 turn=mat2(.86,-.50,.50,.86);
   vec2 pigment=turn*atlas/38000.+(bank.rg-.5)*.57;
   wash+=(textureGrad(uSurfaceMap,pigment,turn*ax/38000.,turn*ay/38000.).b-.5)*(1.-smoothstep(18.,140.,footprint));
  }
 }
 float valley=smoothstep(.36,.58,broad*.46+wash*.54);
 if(water<.5){
  vec3 geo=normalize(geographicDirection(p));
  vec2 uv=geographicUv(geo),delta=vec2(1.0/2048.0,1.0/1024.0);
  vec3 east=normalize(cross(p,vec3(0.0,sin(.605629),cos(.605629)))+vec3(.0000001,0.0,0.0)),north=cross(east,p);vec4 fine=detailedNormal(uv);
  if(fine.a<1.0){float dx=(worldHeight(uv+vec2(delta.x,0.0))-worldHeight(uv-vec2(delta.x,0.0)))/(39091.966*max(.03,sqrt(max(0.0,1.0-geo.y*geo.y)))),dz=(worldHeight(uv+vec2(0.0,delta.y))-worldHeight(uv-vec2(0.0,delta.y)))/39091.966;normal=normalize(mix(normal,uSurfaceRotation*normalize(p-east*dx-north*dz),.55));}
  if(fine.a>0.0)normal=normalize(mix(normal,uSurfaceRotation*(east*fine.x+north*fine.y+p*fine.z),fine.a));
 }
 if(uRegionalSurfaceReady>.5&&water<.5&&p.y>.99&&max(abs(metres.x),abs(metres.y))<239000.0){
  vec2 uv=metres/480000.0+.5,stepUv=vec2(1.0/2048.0,0.0);
  float dx=(regionalHeight(uv+stepUv)-regionalHeight(uv-stepUv))/468.75,dz=(regionalHeight(uv+stepUv.yx)-regionalHeight(uv-stepUv.yx))/468.75;
  vec3 gradient=vec3(dx,0.0,dz);vec3 detailed=normalize(p-gradient+p*dot(p,gradient));
  float footprint=239000.0*pow(pow(abs(metres.x)/239000.0,8.0)+pow(abs(metres.y)/239000.0,8.0),.125);float weight=1.0-smoothstep(175000.0,239000.0,footprint);
  normal=normalize(mix(normal,uSurfaceRotation*detailed,weight));
  float trees=texture2D(uRegionalSurface,(uv*2048.0+.5)/2049.0).b,h=regionalHeight(uv),dry=1.0-smoothstep(.15,.45,trees),rock=smoothstep(1100.0,2500.0,h)*.65;
  vec3 biome=mix(vec3(.24,.37,.22),vec3(.075,.19,.12),trees*.6);biome=mix(biome,vec3(.43,.37,.25),dry*.4);biome=mix(biome,vec3(.34,.32,.26),rock);base=mix(base,biome,weight);
 }
 vec2 dx=dFdx(metres),dy=dFdy(metres);
 vec2 localSea=world.xz*1000.,seaDx=dFdx(localSea),seaDy=dFdy(localSea);
 float detail=(1.0-smoothstep(12.0,110.0,footprint))*uSurfaceDetail;
 if(water<.5){
  // Broad colour masses survive minification and the lowest quality setting.
  float lush=smoothstep(-.04,.09,base.g-base.r)*(1.-smoothstep(.35,.69,base.b));
  float tone=dot(base,vec3(.27,.60,.13));
  vec3 forest=mix(vec3(.017,.104,.082),vec3(.043,.245,.105),smoothstep(.11,.19,tone));
  vec3 meadow=mix(forest,vec3(.28,.50,.095),smoothstep(.22,.34,tone));
  vec3 rock=mix(vec3(.23,.165,.14),vec3(.65,.48,.245),smoothstep(.18,.46,tone));
  rock=mix(rock,vec3(.83,.88,.92),smoothstep(.35,.67,base.b));
  base=mix(base,mix(rock,meadow,lush),.68);
  float canopy=valley*lush*(1.-smoothstep(.27,.47,tone));
  base=mix(base,vec3(.016,.135,.086),canopy*.73);
  base*=.8+.29*smoothstep(.34,.49,wash)+.09*smoothstep(.55,.63,wash);
  if(footprint<210.0){
  // Reuse the filtered ground texture for broad patches and short brush marks.
  // Explicit gradients keep mip selection defined at shorelines and LOD edges.
  vec2 field=vec2(.0013,.0024),stroke=vec2(.003,.007),fine=vec2(.016,.014);
  vec2 brushPoint=metres+vec2(wash,broad)*620.;
  vec3 fieldMap=textureGrad(uSurfaceMap,brushPoint*field*.28,dx*field*.28,dy*field*.28).rgb;
  float cloud=fieldMap.b;
  float clump=textureGrad(uSurfaceMap,brushPoint*field+(fieldMap.rg-.5)*.48,dx*field,dy*field).b;
  float grain=textureGrad(uSurfaceMap,metres*stroke,dx*stroke,dy*stroke).a;
  float blade=textureGrad(uSurfaceMap,metres*fine,dx*fine,dy*fine).a;
  float value=clump*.46+cloud*.28+grain*.18+blade*.08;
  vec3 grass=mix(vec3(.012,.169,.079),vec3(.09,.365,.052),smoothstep(.29,.49,value));
  grass=mix(grass,vec3(.42,.64,.068),smoothstep(.50,.71,value));
  grass*=.78+blade*.42;
  #ifdef LAUNCH_LIGHTING
  if(p.y>.99&&uSurfaceDetail>.0)grass*=1.0-.86*textureGrad(uGroveShade,metres/1600.0+.5,dx/1600.0,dy/1600.0).a;
  #endif
  float grove=p.y>.99?1.-smoothstep(520.,3500.,length(metres)):0.;
  float brush=1.-smoothstep(1.5,15.,footprint);
  base=mix(base,grass,brush*mix(.36*lush*(1.-canopy*.84),1.,grove));
  base*=1.+brush*(smoothstep(.41,.57,value)-.5)*.24*(1.-grove);
  }
 }else{
  float shelf=smoothstep(.15,.28,base.g+.078*(.5-broad)+.036*(.5-wash));
  base=mix(base,mix(vec3(.005,.061,.181),vec3(.004,.257,.304),shelf),.85);
 }
 if(water<.5&&p.y>.99&&footprint<10.0){
  vec2 sitePoint=point.xz*6371000.0;
  base=siteRoadColor(base,sitePoint,max(.035,.55*footprint));
  base*=mix(1.0,siteShadow(sitePoint,transpose(uSurfaceRotation)*sun),siteShadowWeight*(1.0-smoothstep(5.0,10.0,footprint)));
 }
 vec4 moon=lunarRay(radial);
 vec3 color=base*surfaceLight(normal,radial,sun,moon);
 #ifdef LAUNCH_LIGHTING
   vec3 launchLight=base*localIllumination(world,normal,1.0);
 #else
   vec3 launchLight=vec3(0.0);
 #endif
 vec3 toEye=cameraPosition-world;
 if(uSurfaceStrength>0.0&&water>.5){
  vec3 eye=isOrthographic?vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z):normalize(toEye);
  float elevation=dot(radial,sun),day=smoothstep(-.12,.18,elevation);
  float nearWater=1.-smoothstep(48.,420.,footprint);
  float coast=0.;
  float breakers=0.;
  if(nearWater>0.&&p.y>.99&&uRegionalSurfaceReady>.5){
    vec2 uv=metres/480000.+.5;
    float edge=1.-smoothstep(198000.,235000.,max(abs(metres.x),abs(metres.y)));
    float shore=texture2D(uRegionalSurface,(uv*2048.+.5)/2049.).a;
    float shallow=max(0.,shore+(.5-wash)*.19+(.5-broad)*.26);
    coast=edge*(1.-smoothstep(.0,.89,shallow))*uShoreWeights.x;
    // Retire foam earlier at grazing angles or low pixel density. It must
    // also vanish before nearWater reaches zero and skips this branch.
    float surf=uShoreWeights.y*(1.-smoothstep(8.,60.,footprint));
    breakers=edge*(1.-smoothstep(.01,.071,shallow))*smoothstep(.33,.62,wash)*surf;
  }
  // Broad pools of colour remain at medium altitude and on economy mode.
  float pool=smoothstep(.18,.82,broad*.67+wash*.33);
  vec3 deep=mix(vec3(.003,.059,.174),vec3(.006,.191,.283),pool);
  vec3 lagoon=mix(vec3(.008,.36,.37),vec3(.086,.59,.51),pool);
  vec3 pigment=mix(deep,lagoon,coast);
  vec3 tint=mix(base,pigment,nearWater);
  vec3 waterColor=tint*surfaceLight(radial,radial,sun,moon);
  float facing=clamp(dot(radial,eye),0.,1.);
  float fresnel=pow(1.-facing,4.);
  vec3 sky=mix(vec3(.49,.79,.91),vec3(.033,.28,.63),smoothstep(.03,.66,facing));
  sky=mix(vec3(.95,.66,.36),sky,smoothstep(-.06,.29,elevation));
  waterColor=mix(waterColor,sky*day,(.025+.54*fresnel)*mix(.43,1.,nearWater));

  // Advect long swells and short wind ripples separately. Filter each
  // before its painted edges become smaller than a screen pixel.
  float chop=1.-smoothstep(.9,5.,footprint);
  float small=1.-smoothstep(.08,.65,footprint);
  float sparkle=0.;
  mat2 wind=mat2(.96,.28,-.28,.96);
  vec2 sea=wind*localSea,sx=wind*seaDx,sy=wind*seaDy;
  if(footprint<56.){
    vec2 bankScale=uWaveLayers[0].xy;
    vec3 bank=textureGrad(uSurfaceMap,sea*bankScale+uWaveLayers[0].zw+vec2(broad,wash)*.64,
        sx*bankScale,sy*bankScale).rgb;
    float depth=(1.-smoothstep(7.,56.,footprint))*(1.-.85*chop);
    float patchLight=smoothstep(.39,.65,bank.g*.67+bank.b*.33);
    float line=smoothstep(.62,.72,bank.r)*smoothstep(.43,.64,bank.b);
    waterColor=mix(waterColor,waterColor*(.83+.29*patchLight)+day*
          (vec3(.001,.031,.038)*patchLight+vec3(.066,.12,.14)*line),depth);
  }
  if(chop>0.){
    float t=uSurfaceTime;
    vec2 driftScale=uWaveLayers[1].xy;
    vec3 drift=textureGrad(uSurfaceMap,sea*driftScale+uWaveLayers[1].zw,sx*driftScale,sy*driftScale).rgb-.5;
    vec2 scale=uWaveLayers[2].xy;
    vec3 swell=textureGrad(uSurfaceMap,sea*scale+uWaveLayers[2].zw+drift.rg*.57+vec2(.001,-.006)*t,sx*scale,sy*scale).rgb-.5;
    float body=swell.b*2.4+swell.r*.55+drift.b*.86;
    float plane=smoothstep(-.13,.03,body)*.56+smoothstep(.16,.32,body)*.44;
    float crest=smoothstep(.42,.60,body);
    float silver=0.;
    if(small>0.){
      vec2 rippleScale=uWaveLayers[3].xy;
      vec2 uv=sea*rippleScale+uWaveLayers[3].zw+vec2(.009,-.024)*t+drift.gr*.75+swell.rg*.21;
      vec3 ripple=textureGrad(uSurfaceMap,uv,sx*rippleScale,sy*rippleScale).rgb-.5;
      float wave=ripple.r*1.74+ripple.b*.85+swell.g*.55;
      float filterWidth=mix(.24,.095,small);
      float lightEdge=smoothstep(.27-filterWidth,.27+filterWidth,wave);
      float fleck=lightEdge*(1.-smoothstep(.36,.69,wave))*smoothstep(.01,.24,ripple.g+swell.b*.44);
      silver=fleck*small;
      plane+=small*(.28*smoothstep(-.11,.16,wave)-.14);
      crest+=lightEdge*small*.32;
      if(uSurfaceDetail>.0&&footprint<.18){
        vec2 fineScale=uWaveLayers[4].xy;
        vec2 streak=textureGrad(uSurfaceMap,sea*fineScale+uWaveLayers[4].zw+vec2(-.007,.045)*t+ripple.gr*.23+drift.rg*.77,sx*fineScale,sy*fineScale).rg-.5;
        float edge=smoothstep(.17,.29,streak.x)*smoothstep(-.015,.15,streak.y+ripple.r*.67);
        silver+=edge*uSurfaceDetail*(1.-smoothstep(.018,.18,footprint));
      }
    }
    float illumination=day*(.42+.58*groundSunVisibility);
    waterColor*=1.+chop*(plane-.5)*.42;
    waterColor+=chop*illumination*(vec3(.002,.035,.055)*plane+
          vec3(.005,.047,.064)*crest+vec3(.115,.28,.27)*silver);
    sparkle=chop*(.145*crest+.8*silver);
  }
  vec3 halfVector=normalize(sun+eye+vec3(.000001));
  float alignment=clamp(dot(radial,halfVector),0.,1.);
  float path=pow(alignment,38.);
  float glint=(.043*path+sparkle*(.012+.82*path))*smoothstep(-.03,.09,elevation)*groundSunVisibility;
  waterColor+=vec3(1.,.94,.75)*glint;
  if(moon.w>0. && day<1. && facing>0.){
    vec3 bisector=eye+moon.xyz;
    float spec=clamp(dot(radial,bisector)*inversesqrt(max(1e-6,dot(bisector,bisector))),0.,1.);
    float footprintLight=mix(.010,.012,nearWater)+.083*min(1.,sparkle);
    float gate=smoothstep(.0,.1,dot(radial,moon.xyz))*smoothstep(.0,.08,facing);
    waterColor+=vec3(.50,.78,1.)*moon.w*(1.-day)*gate*footprintLight*pow(spec,mix(95.,48.,nearWater));
  }
  waterColor=mix(waterColor,vec3(.58,.94,.92),breakers*day*.53);
  // Paint the wake in the water itself so the capsule occludes its far
  // edge. The bow washes out first, leaving a broken collar of foam.
  for(int i=0;i<2;i++){
    vec4 wakeSource=uSplashdown[i];
    if(wakeSource.w<=0.||footprint>=.65)continue;
    vec2 offset=(world.xz-wakeSource.xy)*1000.;
    float radius=length(offset);
    if(radius<19.){
      float age=wakeSource.z;
      vec2 wake=textureGrad(uSurfaceMap,offset/18.+vec2(.014,-.011)*age,seaDx/18.,seaDy/18.).rg-.5;
      float r=radius+dot(wake,vec2(.78,.42));
      float front=1.32+3.85*log(1.+age*1.5);
      float band=abs(r-front);
      float arc=1.-smoothstep(.045,.28+age*.05,band);
      float trail=1.-smoothstep(.0,.34,abs(r-(front*.72+.18)));
      float bubbles=smoothstep(-.15,.17,wake.x+wake.y);
      float foam=(arc*(.24+.76*bubbles)+trail*bubbles*.56)*exp(-age*.59)*wakeSource.w;
      foam+=bubbles*(1.-smoothstep(1.35,2.23,r))*(.34+.76*exp(-age));
      waterColor*=1.-.56*(1.-smoothstep(1.27,2.4,radius));
      waterColor=mix(waterColor,vec3(.86,1.14,1.18)*(.02+.98*day),min(1.,foam));
    }
  }
  color=mix(color,waterColor,uSurfaceStrength);
 }else if(uSurfaceStrength>0.0){
  float regional=p.y>0.0?1.0-smoothstep(175000.0,239000.0,length(metres)):0.0;
  float variation=textureGrad(uSurfaceMap,metres/2800.0+vec2(wash,broad),dx/2800.,dy/2800.).b-.5;
  vec3 regionalTint=vec3(1.0)+variation*vec3(.18,.035,-.10)*detail*uSurfaceStrength;
  color*=mix(landTint,regionalTint,regional);
 }
 return aerialColor(color+launchLight,radial,sun,length(toEye));
}
`;
export const terrainLighting='diffuseColor.rgb=shadeSurface(diffuseColor.rgb,normalize(vSlope),normalize(vRadial),vGroundPoint,vGroundWorld,uSun,vSurfaceWater);';
export const orbitalLighting=`
uniform sampler2D uOrbitalMap;
uniform float uOrbitalBlend;
const vec3 oceanAlbedo=vec3(.035,.19,.25);
vec3 shadeOrbitalSurface(vec3 radial,vec3 point,vec3 world,vec3 sun){
 vec2 uv=geographicUv(normalize(geographicDirection(normalize(point))));
 // Wrap longitude derivatives as well as coordinates so the date line selects the same mip level.
 vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=round(dx.x);dy.x-=round(dy.x);
 vec4 land=textureGrad(uOrbitalMap,uv,dx,dy);
 float width=max(.008,.5*fwidth(land.a)),cover=smoothstep(.5-width,.5+width,land.a);
 return shadeSurface(mix(oceanAlbedo,land.rgb,cover),radial,radial,point,world,sun,1.0-step(.5,cover));
}
`;

export async function createTerrain(buffer,sun){
 const length=new DataView(buffer).getUint32(0,true),header=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length))),start=4+Math.ceil(length/4)*4,group=new THREE.Group();
 if(header.version!==2||header.extent!==240000||header.chunks.length!==16)throw Error('Invalid regional mesh');
 const material=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:true});
 material.onBeforeCompile=shader=>{Object.assign(shader.uniforms,surfaceUniforms);shader.uniforms.uSun={value:sun};shader.uniforms.uSlopeDetail=terrainSlopeDetail;shader.vertexShader='attribute float surfaceWater;varying float vSurfaceWater;varying vec3 vGroundWorld;\nattribute float landFade;varying float vLandFade;varying vec3 vRadial,vSlope,vGroundPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvLandFade=landFade;vSurfaceWater=surfaceWater;vGroundWorld=(modelMatrix*vec4(position,1.0)).xyz;vGroundPoint=(position+vec3(0.0,6371000.0,0.0))/6371000.0;vSlope=normalize(mat3(modelMatrix)*normal);vRadial=normalize(mat3(modelMatrix)*normalize(position+vec3(0.0,6371000.0,0.0)));');shader.fragmentShader=groundLight+'varying float vSurfaceWater;varying vec3 vGroundWorld;\nuniform vec3 uSun;varying vec3 vRadial,vSlope,vGroundPoint;varying float vLandFade;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vLandFade;'+terrainLighting);};
 // Opaque inner tiles draw before the globe so covered ground is shaded once.
 const solid=material.clone();solid.transparent=false;solid.onBeforeCompile=material.onBeforeCompile;
 const chunks=[];
 for(const chunk of header.chunks){
  const inner=chunk.box.every(v=>Math.abs(v)<header.extent*.88);
  // Fading ground also precedes clouds (-1), which still precede flames and smoke (0).
  const levels=chunk.levels.map(level=>{
   const {vertices,indices}=level,offset=start+level.offset;
   if(![offset,vertices,indices].every(Number.isInteger)||offset<start||offset%4||vertices<0||vertices>=32768||
    indices<0||indices%3||offset+vertices*8+indices*2>buffer.byteLength)throw Error('Invalid regional mesh block');
   const chart=new Float32Array(buffer,offset,vertices*2),deltas=new Int16Array(buffer,offset+vertices*8,indices);
   const values=new Float32Array(vertices*10),index=new Uint32Array(indices),surface=window.RocketSurface;
   for(let i=0;i<vertices;i++){
    const x=chart[i],z=chart[i+vertices],e=x/R,n=z/R,u=Math.sqrt(1-e*e-n*n);
    if(!Number.isFinite(x+z)||Math.max(Math.abs(x),Math.abs(z))>header.extent)throw Error('Invalid regional mesh position');
    const height=surface.heightAt(e,u,n),curve=(u-1)*R*THREE.MathUtils.smoothstep(Math.hypot(x,z),1500,5000);
    const fade=1-THREE.MathUtils.smoothstep(Math.max(Math.abs(x),Math.abs(z)),header.extent*.88,header.extent-500);
    values.set([x,curve+height-.78,z,0,1,0,...surface.colorAt(e,u,n),fade],i*10);
   }
   for(let i=0,vertex=0;i<indices;i++){
    vertex+=deltas[i];
    if(vertex<0||vertex>=vertices)throw Error('Invalid regional mesh index');
    index[i]=vertex;
   }
   const attributes=new THREE.InterleavedBuffer(values,10),g=new THREE.BufferGeometry();
   for(const [name,size,offset] of [['position',3,0],['normal',3,3],['color',3,6],['landFade',1,9]])g.setAttribute(name,new THREE.InterleavedBufferAttribute(attributes,size,offset));
   g.setIndex(new THREE.BufferAttribute(index,1));setTerrainNormals(g,new THREE.Vector3(0,R,0),true);g.computeBoundingSphere();
   const mesh=new THREE.Mesh(g,inner?solid:material);
   mesh.renderOrder=inner?-3:-2;mesh.visible=false;group.add(mesh);return mesh;
  });
  chunks.push({levels,level:2,center:new THREE.Vector3((chunk.box[0]+chunk.box[1])/2,0,(chunk.box[2]+chunk.box[3])/2),size:chunk.box[1]-chunk.box[0]});
  await yieldTerrainTask();
 }
 const townCandidates=[],transform=new THREE.Object3D();for(const chunk of chunks){const geometry=chunk.levels[0].geometry,positions=geometry.attributes.position;for(let i=0;i<positions.count;i+=7){const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i),height=y-(Math.sqrt(R**2-x*x-z*z)-R);if(x>10000&&x<80000&&Math.abs(z)<80000&&height>40&&height<300&&geometry.attributes.normal.getY(i)>.995)townCandidates.push([x,z]);}}
 const smooth=(a,b,x)=>THREE.MathUtils.smoothstep(x,a,b),position=new THREE.Vector3(),normal=new THREE.Vector3(),towardCamera=new THREE.Vector3();

 // A small spatial index also lets the contact skirt meet the actual simplified triangles.
 const bins=new Map(),binSize=8000;
 for(const chunk of chunks){
  for(let level=0;level<3;level++){const g=chunk.levels[level].geometry,p=g.attributes.position,ix=g.index;
   for(let k=0;k<ix.count;k+=3){const ids=[ix.getX(k),ix.getX(k+1),ix.getX(k+2)],v=ids.map(i=>[p.getX(i),p.getY(i),p.getZ(i)]),xs=v.map(p=>p[0]),zs=v.map(p=>p[2]);for(let z=Math.floor(Math.min(...zs)/binSize);z<=Math.floor(Math.max(...zs)/binSize);z++)for(let x=Math.floor(Math.min(...xs)/binSize);x<=Math.floor(Math.max(...xs)/binSize);x++){const key=x+':'+z;if(!bins.has(key))bins.set(key,[]);bins.get(key).push({v,chunk,level});}}
  }
  await yieldTerrainTask();
 }
 group.meshHeight=(x,z,visible=false)=>{let best=-Infinity;for(const record of bins.get(Math.floor(x/binSize)+':'+Math.floor(z/binSize))||[]){if(record.level!==(visible?record.chunk.level:0))continue;const [a,b,c]=record.v;const d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);if(Math.abs(d)<1e-6)continue;const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d,v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d;if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)best=Math.max(best,u*a[1]+v*b[1]+(1-u-v)*c[1]);}return best;};
 group.groundHeight=(x,z,visible=false)=>{const h=group.meshHeight(x,z,visible);return Number.isFinite(h)?h-(Math.sqrt(R*R-x*x-z*z)-R)+.78:window.RocketSurface.heightAt(x/R,Math.sqrt(1-(x*x+z*z)/(R*R)),z/R);};

 const towns=[],centers=[];for(const [x,z]of townCandidates){if(centers.length===6)break;if(centers.some(p=>Math.hypot(x-p[0],z-p[1])<14000))continue;centers.push([x,z]);for(let i=0;i<6;i++)towns.push([x+(i%3-1)*280,z+(Math.floor(i/3)-.5)*340]);}
 const settlement=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshLambertMaterial({color:'#ffffff'}),towns.length);for(let i=0;i<towns.length;i++){const [x,z]=towns[i],h=35+i%4*14;transform.position.set(x,Math.sqrt(6371000**2-x*x-z*z)-6371000+group.groundHeight(x,z)-.78+h/2-1,z);transform.scale.set(100+i%3*24,h,80+i%2*30);transform.rotation.y=i%3*.15;transform.updateMatrix();settlement.setMatrixAt(i,transform.matrix);settlement.setColorAt(i,new THREE.Color(['#b8bba7','#b0c0b9','#bfb39d'][i%3]));}settlement.computeBoundingSphere();group.add(settlement);
 group.updateDetail=(camera,pixels,quality,enabled)=>{
  group.updateMatrixWorld(true);const scale=group.scale.x,distance=camera.position.distanceTo(position.setFromMatrixPosition(group.matrixWorld)),extentPixels=header.extent*2*scale*pixels/Math.max(camera.near,distance),opacity=(1-smooth(90,180,extentPixels));
  normal.set(0,1,0).transformDirection(group.matrixWorld);towardCamera.copy(camera.position).sub(position.setFromMatrixPosition(group.matrixWorld));
  group.visible=Boolean(enabled&&extentPixels>90&&normal.dot(towardCamera)>-header.extent*.04*scale);material.opacity=1-opacity;material.depthWrite=material.opacity>.98;solid.opacity=material.opacity;const transparent=solid.opacity<1;if(solid.transparent!==transparent){solid.transparent=transparent;solid.needsUpdate=true;}
  for(const chunk of chunks){position.copy(chunk.center).applyMatrix4(group.matrixWorld);const distance=Math.max(camera.near,camera.position.distanceTo(position)),screen=chunk.size*scale*pixels/distance,old=chunk.level,threshold=old===0?135:180;
   chunk.level=quality>=2?2:screen>threshold?0:screen>(old===1?55:75)?1:2;if(quality===1)chunk.level=Math.max(1,chunk.level);
   for(let i=0;i<3;i++)chunk.levels[i].visible=i===chunk.level;
  }
 settlement.visible=Boolean(quality<2&&extentPixels>1800);
  group.userData.levels=chunks.map(c=>c.level);group.userData.opacity=material.opacity;
 };
 group.userData={chunks:chunks.length,extent:header.extent,canopies:0,settlements:centers.length,levels:chunks.map(c=>c.level)};return group;
}
