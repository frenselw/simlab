'use strict';
const assert=require('node:assert/strict'),P=require('./parts'),L=require('./lighting');
const q=(angle,height=0)=>[(P.R+height)*Math.cos(angle),(P.R+height)*Math.sin(angle),0];
assert.equal(L.solar(q(0)).daylight,1);assert.equal(L.solar(q(0)).sunlight,1);
assert.equal(L.solar(q(Math.PI)).daylight,0);assert.equal(L.solar(q(Math.PI)).sunlight,0);
assert.equal(L.solar(q(Math.PI,200000)).sunlight,0);assert.equal(L.solar(q(Math.PI,400000)).sunlight,1,'High spacecraft can see sunlight over a dark ground horizon');
let previous=1;for(let angle=0;angle<2;angle+=.001){const s=L.solar(q(angle));assert(s.daylight<=previous+1e-12&&s.daylight>=0&&s.daylight<=1);previous=s.daylight;}
for(const bad of [[],[NaN,1,0],[0,0,0],[Infinity,0,0]])assert.throws(()=>L.solar(bad));
const before=q(1.4,200000),snapshot=before.slice();L.solar(before);assert.deepEqual(before,snapshot);
assert.equal(L.exposure(0,1),1.15);
assert(L.exposure(0,0)>L.exposure(0,1));
assert.equal(L.exposure(100000,0),L.exposure(100000,1),'A dark planet must not change the spacecraft exposure in space');
let exposure=L.exposure(0,.5);
for(let altitude=1000;altitude<=120000;altitude+=1000){
 const next=L.exposure(altitude,.5);
 assert(next<=exposure&&exposure-next<.005);
 exposure=next;
}
const material={isMeshLambertMaterial:true,onBeforeCompile:s=>{s.fragmentShader+='\n/* original hook */';},customProgramCacheKey:()=> 'base'},root={traverse:visit=>visit({material})},uniforms={uShadowEnabled:{value:1}};
L.shade(root,uniforms,0);const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <opaque_fragment>'};material.onBeforeCompile(shader);assert(shader.fragmentShader.includes('original hook')&&shader.fragmentShader.includes('solarVisibility'));assert.equal(shader.uniforms.uBodySunVisibility.value,0);const hook=material.onBeforeCompile;L.shade(root,uniforms,1);assert.equal(material.onBeforeCompile,hook);assert.equal(shader.uniforms.uBodySunVisibility.value,1);assert.equal(material.customProgramCacheKey(),'base-planet-shadow');
const fill={value:1},serviceMaterial={isMeshPhongMaterial:true,userData:{serviceHull:fill},onBeforeCompile(){},customProgramCacheKey:()=> 'pod'};
L.shade({traverse:visit=>visit({material:serviceMaterial})},uniforms,1);
const attached={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <opaque_fragment>'};
serviceMaterial.onBeforeCompile(attached);
assert(attached.fragmentShader.includes('uniform float uServiceFill;'));
assert.equal(attached.uniforms.uServiceFill.value,1);
fill.value=0;
assert.equal(attached.uniforms.uServiceFill.value,0);
console.log('Unified daylight, continuous twilight, Earth-shadow sunlight at 200/400km, validation and no model mutation passed.');

async function checkNightFrame(){
  const Sky=require('./sky'),S=require('./surface'),data=require('./assets/sky-ephemeris.json');
  const T=await import('./vendor/three-0.185.1/three.module.min.js');
  const {orientNight,nightUniforms,eclipse}=await import('./night-light.js');
  const {uMoonSource,uToStars,uStarlight}=nightUniforms;
  const north=new T.Vector3(...S.fromGeocentric(0,0,1));
  const stars=new T.Object3D(),frame=Sky.at(data,Date.parse('2026-02-02T08:00Z'));
  const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),.67);
  global.window={RocketSurface:S,RocketSky:Sky,RocketParts:P};
  try{
    orientNight(frame,{},rotation,stars,north);
    const reference=uToStars.value.clone(),source=uMoonSource.value.clone();
    assert(source.w>.8&&uStarlight.value===1);
    assert(Math.abs(new T.Vector3().copy(source).length()*P.R/1000-Math.hypot(...frame.moon))<1e-7);
    // Express the same inertial sky through an arbitrary lunar map basis.
    const mapAxes=[[0,1,0],[1,0,0],[0,0,1]];
    const mapBasis=mapAxes.map(axis=>new T.Vector3(...S.fromGeocentric(...axis)).applyAxisAngle(north,frame.angle).toArray());
    const flight={lunar:{mapAxes},sky:{mapBasis}};
    orientNight({...frame,angle:0},flight,rotation,stars,north);
    assert.deepEqual(uMoonSource.value,source);
    for(const [i,v] of reference.elements.entries())assert(Math.abs(v-uToStars.value.elements[i])<1e-12);
    // The lunar frame includes precession, whereas normal flight uses
    // sidereal rotation alone. Bound the actual difference at launch.
    const C=require('./celestial'),Lunar=require('./lunar-flight');
    const atLaunch=Sky.at(data,C.utc(Lunar.LAUNCH)),axes=C.earthFrame(Lunar.LAUNCH);
    flight.sky.mapBasis=mapAxes.map(axis=>S.fromGeocentric(...C.toColumns(axes,axis)));
    orientNight(atLaunch,{},rotation,stars,north);
    const ordinary=stars.quaternion.clone();
    orientNight({...atLaunch,angle:0},flight,rotation,stars,north);
    assert(ordinary.angleTo(stars.quaternion)<.4*Math.PI/180);
    orientNight(null,null,rotation,stars,north);
    assert.equal(uStarlight.value,0);assert.equal(uMoonSource.value.length(),0);
    assert.equal(eclipse.value,1);assert(uToStars.value.equals(new T.Matrix3()));
  }finally{delete global.window;}
}
checkNightFrame().catch(error=>{console.error(error);process.exitCode=1;});
