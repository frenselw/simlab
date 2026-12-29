(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./parts.js'):root.RocketParts);if(typeof module==='object'&&module.exports)module.exports=api;root.RocketLighting=api;})(typeof window==='undefined'?globalThis:window,function(P){
 'use strict';
 const norm=Math.hypot(-.5,.3,1),fixedSun=Object.freeze([-.5/norm,.3/norm,1/norm]),smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 function solar(q,sun=fixedSun,planetRadius=P.R){
  if(!Array.isArray(q)||q.length<2||!q.slice(0,3).every(Number.isFinite))throw Error('Invalid lighting position');
  const radius=Math.hypot(q[0],q[1],q[2]||0);if(radius<1)throw Error('Invalid lighting radius');
  const elevation=(sun[0]*q[1]+sun[1]*q[0]+sun[2]*(q[2]||0))/radius,horizon=-Math.sqrt(Math.max(0,1-(planetRadius/radius)**2));
  return {elevation,daylight:smooth(-.12,.18,elevation),sunlight:smooth(horizon-.005,horizon+.005,elevation),horizon};
 }
 function exposure(altitude,daylight){
  const space=smooth(8000,95000,altitude);
  return 1.15-.13*space+.10*(1-space)*(1-daylight);
 }
 const localLightShader=`
 uniform vec4 uTowerLight,uRoadLightA,uRoadLightB,uExhaustLight;
 vec3 lightPool(vec4 lamp,vec3 point,vec3 normal,float range,vec3 tint,float surface){
   if(lamp.w<=0.0)return vec3(0.0);
   vec3 offset=(lamp.xyz-point)*1000.0;
   float distanceMetres=length(offset);
   if(distanceMetres>=range)return vec3(0.0);
   float incidence=max(0.0,dot(offset,normal)/max(distanceMetres,0.1));
   float falloff=1.0-smoothstep(0.0,range,distanceMetres);
   return tint*(lamp.w*falloff*falloff*mix(1.0,.12+.88*incidence,surface));
 }
 vec3 localIllumination(vec3 point,vec3 normal,float surface){
   return lightPool(uTowerLight,point,normal,48.0,vec3(.73,.87,1.0),surface)
        + lightPool(uRoadLightA,point,normal,21.0,vec3(1.0,.79,.51),surface)
        + lightPool(uRoadLightB,point,normal,21.0,vec3(1.0,.79,.51),surface)
        + lightPool(uExhaustLight,point,normal,110.0,vec3(1.0,.48,.16),surface);
 }`;
 const shaded=new WeakMap(),groundPoint=new Float32Array(3);
 function shade(group,uniforms,bodyVisibility=-1,nightShader='',receiver=groundPoint){
  const seen=new Set();group?.traverse(object=>{for(const material of [].concat(object.material||[])){
   if(seen.has(material)||!(material.isMeshLambertMaterial||material.isMeshPhongMaterial))continue;seen.add(material);
   let visibility=shaded.get(material);
   if(!visibility){
    visibility={value:bodyVisibility,receiver:{value:receiver}};shaded.set(material,visibility);const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.onBeforeCompile=shader=>{compile.call(material,shader);
    if(material.userData?.serviceHull){
      shader.uniforms.uServiceFill=material.userData.serviceHull;
      shader.fragmentShader='uniform float uServiceFill;\n'+shader.fragmentShader;
    }
    Object.assign(shader.uniforms,uniforms,{uBodySunVisibility:visibility,uLightReceiver:visibility.receiver});shader.vertexShader='varying vec3 vShadowWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`vec4 shadowPoint=vec4(transformed,1.0);
 #ifdef USE_INSTANCING
 shadowPoint=instanceMatrix*shadowPoint;
 #endif
 vShadowWorld=(modelMatrix*shadowPoint).xyz;
 #include <project_vertex>`);shader.fragmentShader=nightShader+localLightShader+'varying vec3 vShadowWorld;uniform vec3 uShadowPlanetCenter,uShadowSun,uLightReceiver;uniform float uShadowPlanetRadius,uShadowEnabled,uBodySunVisibility,uNightSkyFill;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`float solarVisibility=1.0;
 if(uShadowEnabled>.5){solarVisibility=uBodySunVisibility;if(solarVisibility<0.0){vec3 point=vShadowWorld-uShadowPlanetCenter;float r=max(length(point),.000001);float horizon=-sqrt(max(0.0,1.0-pow(uShadowPlanetRadius/r,2.0)));solarVisibility=smoothstep(horizon-.005,horizon+.005,dot(point/r,uShadowSun));}}
 vec3 worldNormal=normalize(normal*mat3(viewMatrix));
 vec3 skyFill=vec3(.036,.056,.095)*uNightSkyFill*(.4+.6*max(0.0,worldNormal.y));
 // Quantise the lit planes without losing occlusion, instrument lights or decals.
 vec3 keyLight=uShadowEnabled>.5?uShadowSun:normalize(vec3(3.,4.,4.));
 float incidence=dot(worldNormal,keyLight);
 float plane=.82+.34*smoothstep(.035,.13,incidence)+.11*smoothstep(.65,.73,incidence);
 vec3 tint=mix(vec3(.83,.98,1.16),vec3(1.08,1.025,.94),smoothstep(.01,.16,incidence));
 float edge=1.-smoothstep(.045,.26,abs(dot(normal,normalize(vViewPosition))));
 outgoingLight=(outgoingLight-totalEmissiveRadiance)*tint*plane+totalEmissiveRadiance;
 ${material.userData?.noRimLight?'':'outgoingLight+=edge*vec3(.13,.21,.24)*smoothstep(-.42,.18,incidence);'}
 outgoingLight=mix(diffuseColor.rgb*(vec3(.020,.028,.045)+skyFill)+totalEmissiveRadiance,outgoingLight,solarVisibility);
 ${nightShader?`if(uShadowEnabled>.5 && dot(uMoonSource.xyz,uMoonSource.xyz)>1.){
   bool vehicle=dot(uLightReceiver,uLightReceiver)>.5;
   vec3 point=vehicle?uLightReceiver:(vShadowWorld-uShadowPlanetCenter)/uShadowPlanetRadius;
   // Preserve the silhouette of a coasting vehicle in Earth's shadow.
   if(vehicle)outgoingLight+=vec3(.012,.019,.029)*edge*edge*(1.-solarVisibility);
   float range=length(point)/max(1.,length(uMoonSource.xyz));
   if(range<.25){
     vec3 fill=(vec3(.020,.028,.045)+skyFill)*starFill(worldNormal);
     vec3 moon=moonDiffuse(lunarRay(point),worldNormal)*.052;
     outgoingLight+=diffuseColor.rgb*(moon+fill)*(1.-smoothstep(.1,.25,range))*(1.-solarVisibility*max(0.,incidence));
   }
 }`:''}
 ${material.userData?.serviceHull?`if(uShadowEnabled>.5 && uServiceFill>0.) {
    float bounce=.32+.38*max(0.,dot(normal,normalize(vec3(-.5,.7,.5))));
    outgoingLight+=uServiceFill*(diffuseColor.rgb*vec3(.44,.57,.68)*bounce*(1.-solarVisibility*max(0.,incidence))
        +vec3(.09,.16,.2)*edge*edge);
 }`:''}
 outgoingLight+=diffuseColor.rgb*localIllumination(vShadowWorld,worldNormal,${material.userData?.vapour?'0.0':'1.0'});
 #include <opaque_fragment>`);};material.customProgramCacheKey=()=>key+'-planet-shadow'+(material.userData?.serviceHull?'-service':'')+(material.userData?.noRimLight?'-terrain':'');material.needsUpdate=true;
   }
   visibility.value=bodyVisibility;
   visibility.receiver.value=receiver;
  }});
 }
 return Object.freeze({solar,exposure,shade,fixedSun,localLightShader});
});
