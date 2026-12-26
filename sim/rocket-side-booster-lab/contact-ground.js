import * as THREE from './vendor/three-0.185.1/three.module.min.js';
import {terrainLighting,groundLight,setTerrainNormals,terrainSlopeDetail,surfaceUniforms} from './terrain.js';
const S=window.RocketSurface,R=6371000;
export const siteSurfaceShader=`uniform float uLaunchCut;
uniform vec4 uScars[8];
uniform int uScarCount;
bool craterOpening(vec3 p){
 for(int i=0;i<8;i++){
  if(i>=uScarCount)break;
  vec4 scar=uScars[i];vec3 d=p-scar.xyz;
  if(dot(d,d)<scar.w*scar.w)return true;
 }
 return false;
}
bool siteOpening(vec3 p){
 if(craterOpening(p))return true;
 if(uLaunchCut<.5||p.y<.99)return false;vec2 m=p.xz*6371000.0;return dot(m,m)<2.89||(abs(m.x)<1.8&&m.y< -1.5&&m.y> -26.0);}

`;
export function clipPadSurface(material,uniforms,flat=false){
 const compile=material.onBeforeCompile;material.onBeforeCompile=shader=>{compile(shader);Object.assign(shader.uniforms,uniforms);shader.vertexShader='varying vec2 vPadPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPadPoint='+(flat?'vec2(position.x,-position.y)':'position.xz')+';');shader.fragmentShader=siteSurfaceShader+'varying vec2 vPadPoint;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(siteOpening(vec3(vPadPoint.x/6371000.0,1.0,vPadPoint.y/6371000.0)))discard;');};material.customProgramCacheKey=()=>flat?'rocket-pad-deck-cut':'rocket-pad-apron-cut';
}
// Radii are in metres. Cut only the crater floor out of the underlying terrain.
function craterMesh(){
 const positions=[],colors=[],indices=[],segments=40;
 const rings=[[0,-.36,0x291e1c],[.34,-.31,0x392521],[.69,-.14,0x5b3930],
  [.87,.025,0x87604a],[.98,.14,0xb2865d],[1.12,.08,0x956c49],[1.46,-.04,0x58422f]];
 rings.forEach(([r,h,tint],j)=>{
  for(let i=0;i<segments;i++){
   const a=i*Math.PI*2/segments,noise=.5*Math.sin(7*a)+.3*Math.sin(11*a)+.2*Math.cos(17*a);
   const radius=r*(1+noise*(j>4?.09:.026));
   positions.push(radius*Math.sin(a),h+noise*r*.035,radius*Math.cos(a));
   colors.push(...new THREE.Color(tint).multiplyScalar(1+noise*r*.29).toArray());
   if(j){const b=j*segments+i,c=j*segments+(i+1)%segments;
    indices.push(b-segments,b,c,c,c-segments,b-segments);}
  }
 });
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geo.setIndex(indices);geo.computeVertexNormals();
 return new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
}
function installCraters(group,terrain,site,center){
 const scars=new Map(),up=new THREE.Vector3(0,1,0);
 let revision=-1;
 group.overCrater=(x,y,z)=>{
  for(const {dir,r} of scars.values()){
   if((x-dir.x)**2+(y-dir.y)**2+(z-dir.z)**2<(1.15*r/R)**2)return true;
  }
  return false;
 };
 group.clearCraters=()=>{
  if(scars.size)group.userData.placementRevision++;
  for(const {mesh} of scars.values()){
   group.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();
  }
  scars.clear();site.uScarCount.value=0;group.userData.craters=[];
 };
 group.recordCrater=(id,body,mass)=>{
  if(scars.has(id)||scars.size>=site.uScars.value.length||S.isWater(body.state,body.t))return;
  const r=window.RocketModel.impactRadius(mass,body.impactSpeed??Math.hypot(...body.state.slice(3,6)));
  if(!r)return;
  const dir=new THREE.Vector3(...S.direction(body.state,body.t)),mesh=craterMesh();
  mesh.scale.setScalar(r/R);mesh.visible=false;group.add(mesh);
  scars.set(id,{mesh,dir,r});group.userData.craters.push({id,r});group.userData.placementRevision++;
 };
 group.syncCraters=()=>{
  if(!scars.size||revision===group.userData.placementRevision)return;
  revision=group.userData.placementRevision;site.uScarCount.value=0;
  for(const {mesh,dir,r} of scars.values()){
   mesh.visible=false;
   if(!group.visible||dir.distanceTo(center)*R+2*r>group.userData.radius)continue;
   // Project onto the actual rendered triangle whenever the local ground grid moves.
   const ray=new THREE.Raycaster(dir.clone().multiplyScalar(1.004).applyMatrix4(group.matrixWorld),
    dir.clone().negate().transformDirection(group.matrixWorld));
   const hit=ray.intersectObject(terrain,false)[0];if(!hit)continue;
   mesh.position.copy(group.worldToLocal(hit.point));
   const normal=hit.face.normal;if(normal.dot(dir)<0)normal.negate();
   mesh.quaternion.setFromUnitVectors(up,normal);
   site.uScars.value[site.uScarCount.value++].set(dir.x,dir.y,dir.z,r*.99/R);
   mesh.visible=true;
  }
 };
}
export function createContactGround(sun,colorAt,site,relief,world,localLights){
 const group=new THREE.Group(),side=81,spacing=480000/4096,vertices=side*side,positions=new Float32Array(vertices*3),colors=new Float32Array(vertices*3),indices=[];
 for(let j=0;j<side-1;j++)for(let i=0;i<side-1;i++){const a=j*side+i,b=a+side;indices.push(a,b,b+1,a,b+1,a+1);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(vertices*3),3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3).setUsage(THREE.DynamicDrawUsage));
 const center=new THREE.Vector3(),origin=new THREE.Vector3(),east=new THREE.Vector3(),row=new THREE.Vector3(),n=new THREE.Vector3(),last=new THREE.Vector3(10,0,0),color=new THREE.Color();
 // The contact footprint and the cutout below it share one radius; the surrounding ground stays visible.
 const clipping={uContactCenter:{value:center},uContactRadius:{value:0},...site};
 const material=new THREE.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:true});
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,surfaceUniforms,clipping,localLights,{uSun:{value:sun},uSlopeDetail:terrainSlopeDetail,uGroundOrigin:{value:origin}});
  shader.vertexShader='attribute float surfaceWater;varying float vSurfaceWater;varying vec3 vGroundWorld;\nuniform vec3 uGroundOrigin;varying vec3 vRadial,vSlope,vGroundPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   vSurfaceWater=surfaceWater;
   vGroundWorld=(modelMatrix*vec4(position,1.0)).xyz;
   vGroundPoint=position+uGroundOrigin;
   vSlope=normalize(mat3(modelMatrix)*normal);
   vRadial=normalize(mat3(modelMatrix)*normalize(vGroundPoint));`);
  const launchLight=localLights?'#define LAUNCH_LIGHTING\n'+window.RocketLighting.localLightShader:'';
  shader.fragmentShader=siteSurfaceShader+launchLight+groundLight+'varying float vSurfaceWater;varying vec3 vGroundWorld;\nuniform vec3 uSun,uContactCenter;uniform float uContactRadius;varying vec3 vRadial,vSlope,vGroundPoint;\n'+shader.fragmentShader
   .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
   .replace('#include <color_fragment>',`#include <color_fragment>
    float coverage=1.0-smoothstep(uContactRadius,2.0*uContactRadius,distance(normalize(vGroundPoint),uContactCenter));
    if(coverage<=0.0||siteOpening(normalize(vGroundPoint)))discard;
    diffuseColor.a*=coverage;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
     vec2 edge=min(vDirectionalShadowCoord[0].xy,1.0-vDirectionalShadowCoord[0].xy);
     float mapCoverage=smoothstep(0.0,.055,min(edge.x,edge.y));
     groundSunVisibility=mix(1.0,getShadowMask(),mapCoverage);
     siteShadowWeight=1.0-mapCoverage;
    #endif
    ${terrainLighting}`)
   .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;','vec3 outgoingLight = diffuseColor.rgb;');
 };
 geometry.setIndex(indices);const mesh=new THREE.Mesh(geometry,material);mesh.renderOrder=-1;mesh.frustumCulled=false;mesh.receiveShadow=true;group.add(mesh);
 const rocks=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshLambertMaterial({color:'#9b9a85',flatShading:true,transparent:true}),81),transform=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);
 rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);rocks.frustumCulled=false;group.add(rocks);group.rocks=rocks;
 let lastLevels='',lastRadius=-100,grid;
 // Return the visible triangle height in metres in the launch site's local coordinates.
 group.groundHeightAt=(x,z)=>{
  if(!group.visible||!grid)return relief.meshHeight(x,z,true);
  const e=x/R,n=z/R,u=Math.sqrt(1-e*e-n*n);
  const distance=Math.hypot(e-center.x,u-center.y,n-center.z)*R;
  if(distance>=2*clipping.uContactRadius.value*R)return relief.meshHeight(x,z,true);
  const i=Math.floor(x/spacing-grid.x)+40,j=Math.floor(z/spacing-grid.z)+40;
  const px=e-origin.x,pz=n-origin.z;
  for(let row=Math.max(0,j-1);row<=Math.min(side-2,j+1);row++)for(let col=Math.max(0,i-1);col<=Math.min(side-2,i+1);col++){
   const a=(row*side+col)*3,b=a+side*3;
   for(const [v,w] of [[b,b+3],[b+3,a+3]]){
    const ax=positions[a],az=positions[a+2],vx=positions[v]-ax,vz=positions[v+2]-az,wx=positions[w]-ax,wz=positions[w+2]-az;
    const det=vx*wz-vz*wx,p=((px-ax)*wz-(pz-az)*wx)/det,q=(vx*(pz-az)-vz*(px-ax))/det;
    if(p>=-1e-8&&q>=-1e-8&&p+q<=1+1e-8){
     const height=(origin.y-1+positions[a+1]*(1-p-q)+positions[v+1]*p+positions[w+1]*q)*R;
     return distance<clipping.uContactRadius.value*R?height:Math.max(height,relief.meshHeight(x,z,true));
    }
   }
  }
  return relief.meshHeight(x,z,true);
 };
 const basis=[[1,0,0],[0,1,0],[0,0,1]].map(q=>{const [lon,lat]=S.geographic(...q).map(a=>a*Math.PI/180);return new THREE.Vector3(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon));}),point=new THREE.Vector3();
 group.clipping=clipping;group.update=(flight,enabled,quality=0)=>{
  const agl=flight?S.clearance(flight.state,flight.t):0,radius=enabled?2000*(1-THREE.MathUtils.smoothstep(agl,600,2400)):0;
  if(group.visible!==(radius>0))group.userData.placementRevision++;
  group.visible=radius>0;clipping.uContactRadius.value=radius/R;group.userData.radius=radius;if(!group.visible)return;
  const detailOpacity=1-THREE.MathUtils.smoothstep(S.clearance(flight.state,flight.t),1200,2000);rocks.visible=quality<2&&detailOpacity>0;rocks.material.opacity=detailOpacity;
  n.set(...S.direction(flight.state,flight.t));const levels=relief.userData.levels.join(',')+'|'+(world?.userData.active.join(',')||'');if(last.distanceToSquared(n)*R*R<10000&&levels===lastLevels&&Math.abs(radius-lastRadius)<20)return;lastLevels=levels;lastRadius=radius;group.userData.detailRadius=radius;last.copy(n);center.copy(n);origin.copy(center);for(const child of group.children)child.position.copy(origin);east.set(0,1,0).cross(center);if(east.lengthSq()<.001)east.set(1,0,0).cross(center);east.normalize();row.crossVectors(east,center).normalize();
  // Relative vertices preserve centimetre detail instead of rounding near the Earth's radius.
  const regional=center.y>.99&&Math.max(Math.abs(center.x),Math.abs(center.z))*R<230000,cxGrid=Math.round(center.x*R/spacing),czGrid=Math.round(center.z*R/spacing);
  grid=regional?{x:cxGrid,z:czGrid}:null;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
   const index=j*side+i,x=(cxGrid+i-40)*spacing,z=(czGrid+j-40)*spacing;
   if(regional)n.set(x/R,Math.sqrt(1-(x*x+z*z)/(R*R)),z/R);else n.copy(center).addScaledVector(east,(i-40)*spacing/R).addScaledVector(row,(j-40)*spacing/R).normalize();
   let height=S.heightAt(n.x,n.y,n.z);const water=S.waterAt(n.x,n.y,n.z),distance=n.distanceTo(center)*R;
   // The coarse terrain can lie below the ocean depth mesh, which still covers the contact cutout.
   if(!water&&distance>radius*.55){const base=regional?relief.groundHeight(x,z,true):world?.surfaceHeight(n),weight=THREE.MathUtils.smoothstep(distance,radius*.55,radius*.9);if(Number.isFinite(base))height+=(base-height)*weight;}
   if(water)color.setRGB(.035,.19,.25);else color.setRGB(...S.colorAt(n.x,n.y,n.z));positions.set([n.x-origin.x+n.x*height/R,n.y-origin.y+n.y*height/R,n.z-origin.z+n.z*height/R],index*3);colors.set([color.r,color.g,color.b],index*3);
  }

  setTerrainNormals(geometry,origin);geometry.attributes.position.needsUpdate=geometry.attributes.color.needsUpdate=true;
  const [lon,lat]=S.geographic(center.x,center.y,center.z),step=.0015,cx=Math.floor(lon/step),cy=Math.floor(lat/step);rocks.count=0;
  for(let y=cy-4;y<=cy+4;y++)for(let x=cx-4;x<=cx+4;x++){const seed=THREE.MathUtils.euclideanModulo(Math.sin(x*127.1+y*311.7)*43758.5453,1),a=(x+.2+seed*.6)*step*Math.PI/180,b=THREE.MathUtils.clamp((y+.2+seed*.6)*step,-89.999,89.999)*Math.PI/180;point.set(Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a));n.set(point.dot(basis[0]),point.dot(basis[1]),point.dot(basis[2]));if(S.waterAt(n.x,n.y,n.z)||n.distanceTo(center)*R<35)continue;if(seed<.86)continue;const size=2+seed*4,height=S.heightAt(n.x,n.y,n.z)+size*.3;transform.position.copy(n).multiplyScalar(1+height/R).sub(origin);transform.quaternion.setFromUnitVectors(up,n);transform.scale.set(size/R,size/R,size*.8/R);transform.updateMatrix();rocks.setMatrixAt(rocks.count++,transform.matrix);}
  rocks.instanceMatrix.needsUpdate=true;group.userData.props=rocks.count;group.userData.rebuilds++;group.userData.placementRevision++;
 };
 group.userData={triangles:indices.length/3,rebuilds:0,placementRevision:0,props:0,craters:[]};installCraters(group,mesh,site,center);return group;
}
export function clipContact(material,uniforms,surface='global'){
 const compile=material.onBeforeCompile;
 // The depth-only sea sphere must still hide submerged geometry outside the bowls.
 const cut=surface==='ocean'?'craterOpening(dir)':
  '(uContactRadius>0.0&&distance(dir,uContactCenter)<uContactRadius)||siteOpening(dir)';
 // Undo orientGroundSphere's longitude offset, as in the Earth colour pass.
 const point=surface==='local'?'position+vec3(0.0,6371000.0,0.0)':
  surface==='ocean'?'vec3(mat2(cos(.7),-sin(.7),sin(.7),cos(.7))*position.xz,position.y).xzy':'position';
 material.onBeforeCompile=shader=>{
  compile(shader);
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='varying vec3 vContactDirection;\n'+shader.vertexShader.replace(
   '#include <begin_vertex>','#include <begin_vertex>\nvContactDirection=normalize('+point+');');
  shader.fragmentShader=siteSurfaceShader+'uniform vec3 uContactCenter;uniform float uContactRadius;varying vec3 vContactDirection;\n'+
   shader.fragmentShader.replace('#include <clipping_planes_fragment>',
    '#include <clipping_planes_fragment>\n{vec3 dir=normalize(vContactDirection);if('+cut+')discard;}');
 };
 material.customProgramCacheKey=()=>'rocket-contact-'+surface+'-site';
}
