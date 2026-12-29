import {nightShader,nightUniforms,orientNight,eclipse} from './night-light.js';
import {createHangar} from './hangar.js';
import {surfaceUniforms,surfaceTextureBytes,orientGroundSphere} from './terrain.js';
import * as THREE from './vendor/three-0.185.1/three.module.min.js';
import {material,dispose,fadeEnvironment,buildRocket,createPad,createLaunchEffects,createRelief,createLandscape,createPlanet,createSky,skyDisc,skyCover,createParachute,createReentryEffects,loadFlightArt,loadRegionalSurface,textureBudget,artRecovery,artTexturesReady,restoreArtTextures} from './scene-art.js';
import {createContactGround,clipContact,siteSurfaceShader,clipPadSurface} from './contact-ground.js';
import {createForest} from './forest.js';
import {createImpactEffects,hullPoints,hullMinimum,hullClearance} from './impact-effects.js';
import {createLunarGlobe,createLunarGround,createLunarEffects} from './lunar-globe.js';
const P=window.RocketParts,O=window.RocketOrbit,M=window.RocketModel,S=window.RocketSurface,L=window.RocketLighting,Sky=window.RocketSky;
const viewAxis=new THREE.Vector3(0,0,1),northAxis=new THREE.Vector3(...S.fromGeocentric(0,0,1));
const shadeBody=(group,uniforms,visibility)=>L.shade(group,uniforms,visibility,nightShader);
const vehicleReceivers=new WeakMap();
const upAxis=new THREE.Vector3(0,1,0);
const worldVector=q=>new THREE.Vector3(q[1],q[0],q[2]);
function lunarPose(rocket,body,rotation){
  const right=worldVector(body.rightSurface).applyQuaternion(rotation);
  const up=worldVector(body.axisSurface).applyQuaternion(rotation);
  const depth=new THREE.Vector3().crossVectors(right,up);
  rocket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,depth));
}
const isOrbitView=view=>view==='orbit'||view==='plane';
const rightAxis=new THREE.Vector3(1,0,0);
const orbitAttitude=(yaw,pitch,roll=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch,yaw,roll,'YXZ'));
const followPitchLimit=THREE.MathUtils.degToRad(89),followPitchEase=THREE.MathUtils.degToRad(12);
// For yaw then pitch the screen-right axis is horizontal even at the poles.
// Its heading and the signed up component retain the inverted half of a turn.
function followAngles(q){
  const right=rightAxis.clone().applyQuaternion(q);
  const upY=1-2*(q.x*q.x+q.z*q.z),eyeY=2*(q.y*q.z-q.w*q.x);
  // A body lock can hand us a tilted camera. Preserve its line of sight
  // and carry the residual roll into the first drag, then ease it out.
  if(Math.abs(right.y)>1e-8){
    const eye=viewAxis.clone().applyQuaternion(q),side=upY<0?-1:1;
    return {yaw:Math.atan2(side*eye.x,side*eye.z),pitch:Math.atan2(eyeY,side*Math.hypot(eye.x,eye.z)),
      roll:Math.atan2(side*right.y,side*upY)};
  }
  return {yaw:Math.atan2(-right.z,right.x),pitch:Math.atan2(eyeY,upY),roll:0};
}
function followDrag(orientation,turn,dy,freedom){
  let {yaw,pitch,roll}=followAngles(orientation);
  if(dy){
    const direction=Math.sign(dy),amount=Math.abs(dy)*.006,room=Math.max(0,followPitchLimit-direction*pitch);
    const direct=Math.min(amount,Math.max(0,room-followPitchEase));
    // Only slow movement towards the limit, so reversing the drag responds immediately.
    const limited=direct-(room-direct)*Math.expm1(-(amount-direct)/followPitchEase);
    pitch+=direction*THREE.MathUtils.lerp(limited,amount,freedom);
  }
  return orbitAttitude(yaw+turn,pitch,roll);
}
function vectorArrow(color){const group=new THREE.Group(),mat=new THREE.MeshBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}),shaft=new THREE.Mesh(new THREE.CylinderGeometry(.026,.026,.74,8),mat),head=new THREE.Mesh(new THREE.ConeGeometry(.09,.26,10),mat);shaft.position.y=.37;head.position.y=.87;shaft.renderOrder=head.renderOrder=10;group.add(shaft,head);return group;}
export class RocketScene{
  constructor(host,onFault){
    this.host=host;this.onFault=onFault;this.renderCount=0;this.quality=0;this.highQuality=false;this.frameSamples=[];this.sampleAfter=0;this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,logarithmicDepthBuffer:true});this.configureRenderer();host.append(this.renderer.domElement);
    this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(40,1,.01,50000);this.ambient=new THREE.HemisphereLight('#fafff3','#64818d',1.65);this.sunLight=new THREE.DirectionalLight('#fff5e5',2.4);this.sunLight.position.set(30,40,40);this.fillLight=new THREE.DirectionalLight('#a4cce7',.6);this.fillLight.position.set(-20,10,-30);this.scene.add(this.ambient,this.sunLight,this.fillLight);
    this.scene.add(this.sunLight.target);
    const shadow=this.sunLight.shadow;
    shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches?512:1024);
    shadow.bias=-.00015;shadow.normalBias=.00035;shadow.radius=1.1;
    this.perspectiveCamera=this.camera;this.orbitCamera=new THREE.OrthographicCamera();this.orbitFocus=null;
    this.studio=createPad();this.studio.visible=false;this.hangar=createHangar();this.scene.add(this.studio,this.hangar);
    this.localLights=Object.fromEntries(['uTowerLight','uRoadLightA','uRoadLightB','uExhaustLight'].map(name=>[name,{value:new THREE.Vector4(0,0,0,0)}]));
    this.padLights=[this.localLights.uTowerLight,this.localLights.uRoadLightA,this.localLights.uRoadLightB];
    this.shadowUniforms={...nightUniforms,...this.localLights,uNightSkyFill:{value:0},uShadowPlanetCenter:{value:new THREE.Vector3()},uShadowPlanetRadius:{value:1},uShadowSun:{value:new THREE.Vector3()},uShadowEnabled:{value:0}};
    this.lightPosition=new THREE.Vector3();
    this.siteSurface={uLaunchCut:{value:0},uScars:{value:Array.from({length:8},()=>new THREE.Vector4())},uScarCount:{value:0}};
    clipPadSurface(this.studio.padDeck.material,this.siteSurface,true);clipPadSurface(this.studio.apron.material,this.siteSurface);
    this.starPixelRatio={value:this.renderer.getPixelRatio()};
    this.velocityArrow=vectorArrow('#137b7e');this.thrustArrow=vectorArrow('#9c5e20');this.velocityArrow.visible=this.thrustArrow.visible=false;this.scene.add(this.velocityArrow,this.thrustArrow);this.lines={};this.data=null;this.cameraViews=new Map();this.view='factory';this.yaw=.045;this.pitch=.17;this.zoom=1;this.lost=false;this.webglLost=false;this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.webglLost=this.lost=true;onFault('lost');});this.renderer.domElement.addEventListener('webglcontextrestored',()=>{this.webglLost=false;this.restoreGraphics();});artRecovery.addEventListener('lost',()=>{this.lost=true;onFault('lost');});artRecovery.addEventListener('restored',()=>this.restoreGraphics());
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.resize();
  }
  async prepareFlight(){
    if(this.flightReady)return;
    await loadFlightArt();
    const planet=await createPlanet();this.relief=await createRelief(planet.sun);this.landscape=createLandscape();clipPadSurface(this.landscape.meadow.material,this.siteSurface);this.sky=createSky();this.sky.renderOrder=-10;
    this.earth=planet.earth;this.clouds=planet.clouds;this.halo=planet.halo;this.planetSun=planet.sun;this.planetOpacity=planet.opacity;this.earthMap=this.earth.material.uniforms.uMap.value;this.oceanDepth=new THREE.Mesh(this.earth.geometry,new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:true,depthTest:true}));this.oceanDepth.renderOrder=-.5;this.shadowUniforms.uShadowPlanetCenter.value=this.earth.position;this.shadowUniforms.uShadowSun.value=this.planetSun;this.globalTerrain=planet.globalTerrain;this.globalTerrain.onChange=()=>this.draw();this.contactGround=createContactGround(planet.sun,this.globalTerrain.colorAt,this.siteSurface,this.relief,this.globalTerrain,this.localLights);this.forest=createForest(this.relief,this.globalTerrain,this.contactGround,this.landscape.occupied);this.globalTerrain.add(this.forest);const materials=new Set();this.relief.traverse(o=>{if(o.material&&o.geometry?.attributes.landFade)materials.add(o.material);});for(const material of materials)clipContact(material,this.contactGround.clipping,'local');
    clipContact(this.globalTerrain.children[0].material,this.contactGround.clipping);
    clipContact(this.oceanDepth.material,this.contactGround.clipping,'ocean');
    Object.assign(this.earth.material.uniforms,this.contactGround.clipping);this.earth.material.fragmentShader=siteSurfaceShader+'uniform vec3 uContactCenter;uniform float uContactRadius;\n'+this.earth.material.fragmentShader.replace('/* ground-contact-cut */','if(siteOpening(point)||(uContactRadius>0.0&&distance(normalize(point),uContactCenter)<uContactRadius))discard;');
    this.launchArmAge=0;this.launchStarted=false;this.impacts=createImpactEffects();this.effectClock=0;
    const coords=[],starColors=[],sizes=[],rng=(()=>{let t=512;return()=>{t=(t*1664525+1013904223)>>>0;return t/4294967296;};})();
    for(let i=0;i<1050;i++){
      const a=rng()*Math.PI*2,band=i%4===0;
      const latitude=band?(rng()-.5)*(.22+.09*Math.cos(3*a))*1.5:Math.asin(2*rng()-1);
      const x=70*Math.cos(latitude)*Math.cos(a),z=70*Math.cos(latitude)*Math.sin(a),y=70*Math.sin(latitude);
      coords.push(x,.939793*y+.341743*z,.939793*z-.341743*y);
      const rank=rng(),level=rank<.75?0:rank<.95?1:rank<.995?2:3;
      const color=new THREE.Color(i%7===0?'#b7d1fb':i%11===0?'#ffe0b8':'#e4ecff');
      color.multiplyScalar([.27,.59,.83,1.08][level]*(.8+.2*rng()));
      starColors.push(color.r,color.g,color.b);sizes.push([1.34,1.62,2.12,2.55][level]);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(starColors,3));geo.setAttribute('aSize',new THREE.Float32BufferAttribute(sizes,1));this.stars=new THREE.Points(geo,new THREE.PointsMaterial({vertexColors:true,size:1,sizeAttenuation:false,transparent:true,depthWrite:false}));
    // Clip stars analytically to the globe, including cameras inside its atmosphere.
    const {uCelestial,uSunDisc,uMoonDisc,uSkyTangent,uOrbitSky}=this.sky.material.uniforms;
    this.stars.renderOrder=-2; // behind the transparent cloud shell
    const {uObserver,uWeather,uSurfaceRotation,uSpace}=this.sky.material.uniforms;
    this.starOcclusion={uMoonSource:nightUniforms.uMoonSource,uObserver,uWeather,uSurfaceRotation,uSpace,uPlanetCenter:{value:this.earth.position},uPlanetRadius:{value:0},uCelestial,uSunDisc,uMoonDisc,uSkyTangent,uOrbitSky};
    this.stars.material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.starOcclusion,{uPixelRatio:this.starPixelRatio});
      shader.vertexShader='attribute float aSize;uniform float uPixelRatio,uOrbitSky;uniform vec2 uSkyTangent;varying vec3 vStarWorld;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('gl_PointSize = size;','gl_PointSize = aSize * uPixelRatio;');
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvStarWorld=(modelMatrix*vec4(position,1.0)).xyz;');
      // The star shell is a direction field. Its drawing radius must not
      // put stars in front of distant lunar terrain (including log depth).
      shader.fragmentShader=shader.fragmentShader.replace('#include <logdepthbuf_fragment>','gl_FragDepth=1.0;');
      // Project orbital sky points in the same angular view as the background.
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nif(uOrbitSky>.5){vec3 ray=mat3(viewMatrix)*normalize(vStarWorld-cameraPosition);gl_Position=vec4(ray.xy/uSkyTangent,-ray.z,-ray.z);}');
      shader.fragmentShader='varying vec3 vStarWorld;uniform vec3 uPlanetCenter;uniform float uPlanetRadius,uCelestial,uOrbitSky;uniform vec4 uSunDisc,uMoonDisc;\n'+skyDisc+'\nuniform vec4 uMoonSource;\n'+skyCover+'\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>','diffuseColor.a *= (1.0-smoothstep(.12,.5,length(gl_PointCoord-.5)))*starTransmission(ray);\n#include <alphatest_fragment>');
      shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nvec3 center=uPlanetCenter-cameraPosition;vec3 ray=normalize(vStarWorld-cameraPosition);if(uCelestial>.5&&(discOffset(ray,uSunDisc)<uSunDisc.w||discOffset(ray,uMoonDisc)<uMoonDisc.w))discard;float along=dot(ray,center);float radius2=uPlanetRadius*uPlanetRadius;if(uOrbitSky<.5&&uPlanetRadius>0.0&&(dot(center,center)<radius2||(along>0.0&&dot(center,center)-along*along<radius2)))discard;');
    };
    this.stars.material.customProgramCacheKey=()=> 'rocket-painted-stars';
    this.scene.add(this.relief,this.landscape,this.landscape.weather,this.sky,this.earth,this.clouds,this.halo,this.oceanDepth,this.globalTerrain,this.contactGround,this.impacts,this.stars);
    this.flightReady=true;
  }
  configureRenderer(){this.renderer.setClearColor('#dbece2');this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.15;this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;}
  restoreGraphics(){
    if(this.webglLost||!artTexturesReady())return;
    try{restoreArtTextures();this.renderer.resetState();this.configureRenderer();this.lost=false;this.draw();if(!this.lost)this.onFault('restored');}
    catch(_){this.lost=true;this.onFault('restore-failed');}
  }
  resize(){
    const {width,height}=this.host.getBoundingClientRect();if(!width||!height)return;
    this.deviceRatio=devicePixelRatio;
    const compact=innerWidth<960||matchMedia('(pointer: coarse)').matches;
    const maxRatio=this.highQuality?2.5:(compact?[2,1.75,1.5]:[2,1.5,1.25])[this.quality];
    const ratio=Math.min(this.deviceRatio,maxRatio);
    if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
    this.starPixelRatio.value=ratio;this.renderer.setSize(width,height,false);
    this.perspectiveCamera.aspect=width/height;this.perspectiveCamera.updateProjectionMatrix();this.draw();
  }
  setHighQuality(enabled){
    this.highQuality=enabled;
    this.quality=0;
    this.resetFrameSample();
    this.resize();
  }
  observeFrame(milliseconds,now){
    if(this.highQuality)return;
    if(!this.sampleAfter){this.sampleAfter=now+2000;return;}
    if(now<this.sampleAfter||milliseconds<=0||milliseconds>250||this.quality>=2)return;
    this.frameSamples.push(milliseconds);if(this.frameSamples.length<120)return;
    this.frameSamples.sort((a,b)=>a-b);const slow=this.frameSamples[107]>40;this.frameSamples.length=0;
    if(slow){this.quality++;this.sampleAfter=now+5000;this.resize();}
  }
  resetFrameSample(){this.frameSamples.length=0;this.sampleAfter=0;}
  // Ease the existing camera in its own coordinate system. Flight and map
  // framing keep updating underneath, even when the simulation is paused.
  returnToDefault(){
    if(this.cameraReturn||this.view==='factory')return;
    const start=this.camera.quaternion.clone();
    const angles=followAngles(start);
    const map=this.orbitFrame;
    this.cameraReturn={
      start,angles,zoom:this.zoom,progress:0,elapsed:0,time:performance.now(),
      locked:this.cameraLock?this.lockedFrame:null,
      map:map&&{target:map.target.clone(),halfHeight:map.halfHeight,moonCenter:map.moonCenter?.clone()}
    };
    this.cameraLock=this.cameraLockUp=null;
    this.orbitOrientation=start.clone();
    this.orbitFocus=null;
    this.followManual=false;
    this.cameraDirty=true;
  }
  advanceCameraReturn(now){
    const reset=this.cameraReturn;
    if(!reset)return;
    // Limit per-frame travel after a stalled frame or a background tab.
    reset.elapsed+=THREE.MathUtils.clamp(now-reset.time,0,64);
    reset.time=now;
    const t=reset.progress=THREE.MathUtils.smootherstep(reset.elapsed,0,this.reducedMotion?160:620);
    this.zoom=Math.pow(reset.zoom,1-t);
    if(t===1){
      this.cameraReturn=null;
      this.orbitOrientation=null;
    }else if(isOrbitView(this.view)){
      this.orbitOrientation.slerpQuaternions(reset.start,orbitAttitude(this.yaw,this.pitch),t);
    }
    this.cameraDirty=true;
  }
  interruptReturn(){
    if(!this.cameraReturn)return;
    this.cameraReturn=null;
    if(this.view==='follow')this.followManual=true;
    else this.lockOrbitFrame();
  }
  easeFollow(delta){
    const q=this.orbitOrientation;
    if(this.view!=='follow'||!this.followManual||!q||this.cameraLock||this.cameraReturn||!delta)return false;
    if(Math.abs(2*(q.x*q.y+q.w*q.z))<=1e-8&&
       (!(this.followFreedom<1)||1-2*(q.x*q.x+q.z*q.z)>=Math.cos(followPitchLimit)))return false;
    // The admissible range shrinks continuously on descent. Limit the speed
    // in real time even when one simulation step crosses the entire band.
    const limit=THREE.MathUtils.lerp(followPitchLimit,Math.PI,this.followFreedom);
    const {yaw,pitch,roll}=followAngles(q);
    // When terrain blocks the shorter route, level over the top of the craft.
    const recoveryPitch=this.recoverOverhead&&pitch<-Math.PI/2?pitch+2*Math.PI:pitch;
    const excess=Math.max(0,Math.abs(recoveryPitch)-limit);
    if(excess<=1e-8&&!roll)return false;
    const step=amount=>Math.min(2*delta,amount<1e-5?amount:-amount*Math.expm1(-9*delta));
    q.copy(orbitAttitude(yaw,recoveryPitch-Math.sign(recoveryPitch)*step(excess),roll-Math.sign(roll)*step(Math.abs(roll))));
    return true;
  }
  returnMapFit(fit){
    const reset=this.cameraReturn;
    if(!reset?.map)return fit;
    const from=reset.map;
    if(from.moonCenter&&fit.moonCenter){
      from.target.sub(from.moonCenter).add(fit.moonCenter);
      from.moonCenter.copy(fit.moonCenter);
    }
    fit.target.lerp(from.target,1-reset.progress);
    fit.halfHeight=THREE.MathUtils.lerp(from.halfHeight,fit.halfHeight,reset.progress);
    return fit;
  }
  setView(view,reset=false,lock=null){
    if(view!=='factory')this.hangar.rig.finish();
    this.interruptReturn();
    if(view==='factory'&&reset)this.factoryHeight=13;
    if(view==='follow'&&reset)this.followManual=false;
    this.cameraViews.set(this.mapKey(this.view),{yaw:this.yaw,pitch:this.pitch,zoom:this.zoom,orbitFocus:this.orbitFocus,
      orbitOrientation:this.orbitOrientation,followManual:this.followManual});
    const saved=!reset&&this.cameraViews.get(this.mapKey(view));this.view=view;this.orbitFrame=null;
    this.cameraLock=view==='follow'?lock:null;this.cameraLockUp=null;
    Object.assign(this,saved||{yaw:view==='plane'?0:view==='orbit'?.45:view==='follow'?-.29:.045,pitch:view==='plane'?0:view==='orbit'?.32:view==='factory'?.17:.18,
      zoom:1,orbitFocus:null,orbitOrientation:null,followManual:false});
    this.draw();
  }
  setCameraLock(lock,takeover=false){
    if(lock===this.cameraLock)return;
    if(!lock&&!takeover&&this.view==='follow'&&this.followFreedom<1&&this.orbitOrientation&&
       Math.abs(followAngles(this.orbitOrientation).pitch)>THREE.MathUtils.lerp(followPitchLimit,Math.PI,this.followFreedom)){
      // The saved inverted pose may now be underground after a locked descent.
      this.returnToDefault();
      return;
    }
    this.interruptReturn();
    this.cameraLock=lock;this.cameraLockUp=null;this.cameraDirty=true;
  }
  placeLockedCamera(craft,body,distance,radius,rotation,skyFrame,lunarBasis){
    const frame=lunarBasis?new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(...lunarBasis.map(axis=>new THREE.Vector3(...axis)))):
      new THREE.Quaternion().setFromAxisAngle(northAxis,skyFrame?.angle??0);
    frame.premultiply(rotation);
    const inverse=frame.clone().invert(),axis=body.clone().sub(craft),range=axis.length();
    axis.normalize().applyQuaternion(inverse);
    // Carry the camera's roll between frames as the local horizon turns.
    const up=this.cameraLockUp??this.camera.up.clone().applyQuaternion(inverse);
    up.addScaledVector(axis,-up.dot(axis));
    if(up.lengthSq()<1e-6){
      up.copy(Math.abs(axis.z)<.9?viewAxis:upAxis);
      up.addScaledVector(axis,-up.dot(axis));
    }
    this.cameraLockUp=up.normalize();
    const tangent=Math.tan(THREE.MathUtils.degToRad(this.camera.fov)/2);
    const x=.45*tangent*this.camera.aspect,y=.38*tangent,offset=Math.hypot(x,y);
    const separation=Math.atan(offset);
    distance=Math.max(distance,radius/Math.sin(.85*separation));
    const offsetDirection=new THREE.Vector3().crossVectors(axis,up).multiplyScalar(x).addScaledVector(up,y).divideScalar(offset);
    // Compensate for the eye's distance behind the craft so the body projects to the chosen spot.
    const angle=separation+Math.asin(Math.min(1,distance*Math.sin(separation)/range));
    const forward=axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(offsetDirection,-Math.sin(angle));
    const tilt=new THREE.Quaternion().setFromUnitVectors(axis,forward);
    this.camera.position.copy(craft).addScaledVector(forward.applyQuaternion(frame),-distance);
    this.camera.up.copy(up).applyQuaternion(tilt).applyQuaternion(frame);
    return distance;
  }
  setZoom(value){
    if(Number.isFinite(value)){
      this.interruptReturn();
      const max=this.orbitFrame?Math.max(32,this.orbitFrame.halfHeight/.4):2.5;
      const next=THREE.MathUtils.clamp(value,this.orbitFrame ? .05 : .4,max);
      if(next!==this.zoom){
        this.lockOrbitFrame();
        if(this.orbitFocus)this.orbitFocus.rotationDepthSet=false;
        this.zoom=next;this.cameraDirty=true;
      }
    }
    return this.zoom;
  }
  lockOrbitFrame(){
    if(!this.orbitFocus&&this.orbitFrame){const {target,halfHeight,moonCenter}=this.orbitFrame;this.orbitFocus={target:target.clone(),halfHeight,moonCenter};}
  }
  transformOrbit(factor,from,to){
    if(!isOrbitView(this.view)||!this.orbitFrame)return false;
    this.interruptReturn();
    if(!Number.isFinite(from.x+from.y+to.x+to.y)){this.setZoom(this.zoom*factor);return true;}
    this.lockOrbitFrame();
    const canvas=this.host.getBoundingClientRect(),{halfHeight,target}=this.orbitFocus,{right,up}=this.orbitFrame;
    const x=canvas.left+canvas.width/2,y=canvas.top+canvas.height/2;
    const before=2*halfHeight/(canvas.height*this.zoom),after=2*halfHeight/(canvas.height*this.setZoom(this.zoom*factor));
    target.addScaledVector(right,(from.x-x)*before-(to.x-x)*after).addScaledVector(up,(to.y-y)*after-(from.y-y)*before);
    this.orbitFocus.rotationDepthSet=false;
    this.cameraDirty=true;return true;
  }
  rotate(dx,dy,draw=true,turn=dx*.008){
    if(this.cameraLock||!(dx||dy||turn))return false;
    this.interruptReturn();
    if(this.view==='factory'){
      this.yaw=O.wrap(this.yaw+dx*.008);
      this.pitch=THREE.MathUtils.clamp(this.pitch+dy*.006,-1.5,1.5);
    }else{
      const pitch=this.view==='follow'?this.followPitch??this.pitch:this.pitch;
      const orientation=this.orbitOrientation??=orbitAttitude(this.yaw,pitch);
      if(isOrbitView(this.view)&&this.orbitFrame){
        this.lockOrbitFrame();
        if(this.zoom>2&&!this.orbitFocus.moonCenter&&!this.orbitFocus.rotationDepthSet){
          // Set the rotation centre at the focused object's depth without shifting its screen position.
          const {target}=this.orbitFocus,{right,up}=this.orbitFrame;
          const depth=viewAxis.clone().applyQuaternion(orientation),offset=new THREE.Vector3();
          let nearest=Infinity,plane=0;
          for(const body of [this.rocket,this.moonGlobe,this.earth]){
            if(!body?.visible)continue;
            offset.copy(body.position).sub(target);
            const radius=body===this.rocket?0:body.scale.x;
            const gap=Math.max(0,Math.hypot(offset.dot(right),offset.dot(up))-radius);
            if(gap<nearest){nearest=gap;plane=offset.dot(depth);}
          }
          target.addScaledVector(depth,plane);
          this.orbitFocus.rotationDepthSet=true;
        }
        const sensitivity=Math.max(.35,1/Math.sqrt(Math.max(1,this.zoom)));
        dx*=sensitivity;dy*=sensitivity;
      }
      // Follow never accumulates roll. Maps keep their own screen-space axes.
      if(this.view==='follow'){
        this.followManual=true;
        orientation.copy(followDrag(orientation,turn,dy,this.followFreedom??0));
      }else orientation.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-dy*.006,dx*.008,0,'YXZ'))).normalize();
    }
    this.cameraDirty=true;if(draw)this.draw();
    return true;
  }
  drawSky(frame,space,rotation){
    const u=this.sky.material.uniforms;
    u.uOrbitSky.value=Number(space);
    const orbitTangent=Math.tan(Math.PI/6),projection=this.camera.projectionMatrix.elements;
    if(space)u.uSkyTangent.value.set(orbitTangent*this.perspectiveCamera.aspect,orbitTangent);
    else u.uSkyTangent.value.set(1/projection[0],1/projection[5]);
    u.uSkyBasis.value.setFromMatrix4(this.camera.matrixWorld);
    u.uCelestial.value=Number(Boolean(frame));
    orientNight(frame,this.data.flight,rotation,this.stars,northAxis);
    if(!frame){
      u.uMoonDisc.value.set(0,0,0,0);u.uSunDisc.value.set(0,0,0,0);
      u.uObserver.value.copy(this.camera.position).sub(this.earth.position).divideScalar(space?3:P.R/1000);
      return;
    }
    const observer=u.uObserver.value,flight=this.data.flight;
    if(space&&flight)observer.copy(this.rocket.position).multiplyScalar(P.R/3000);
    else observer.copy(this.camera.position).sub(this.earth.position);
    const result=Sky.observe(frame,observer.clone().applyQuaternion(rotation.clone().invert()).toArray());
    observer.divideScalar(P.R/1000);
    const vector=new THREE.Vector3();
    for(const [disc,direction,radius]of [[u.uSunDisc,result.sun,result.sunRadius],[u.uMoonDisc,result.moon,result.moonRadius]]){
      vector.fromArray(direction).applyQuaternion(rotation);
      disc.value.set(vector.x,vector.y,vector.z,radius);
    }
    if(this.moonGlobe?.visible)u.uMoonDisc.value.w=0;
    u.uMoonLight.value.fromArray(result.moonLight).applyQuaternion(rotation);
  }
  clearSeparation(){if(this.separation){this.scene.remove(this.separation.body);dispose(this.separation.body);this.separation=null;}}
  clearBoosterDrop(){if(this.boosterDrop){this.scene.remove(this.boosterDrop.body);dispose(this.boosterDrop.body);this.boosterDrop=null;}}
  trackLower(mission){
    const coast=mission?.lowerStage;
    this.lowerStage=coast?{coast,start:coast.start,attitude:coast.attitude,join:coast.join}:null;
    return this.lowerStage;
  }
  mapKey(view){return this.moonMap&&isOrbitView(view)?'moon-'+view:view;}
  setData(data){
    const previous=this.data?.flight,f=data.flight,craft=JSON.stringify(data.craft),key=JSON.stringify([data.craft,f?.service?.key,f?.serviceOnly,f?.separated,f?.capsule?.detached,Boolean(f?.lunar)]);
    const mission=data.mission||f,effectCraft=JSON.stringify(mission?.craft||data.craft);
    // The flight is updated in place. Remember which map the saved pan
    // belongs to even when we cross the boundary in another view.
    const moonMap=Boolean(f?.lunar?.landingMission&&f.moon.height<RocketLunar.MOON_MAP_HEIGHT);
    if(previous?.lunar!==f?.lunar||moonMap!==this.moonMap){
      if(previous?.lunar!==f?.lunar){
        for(const key of ['orbit','plane','moon-orbit','moon-plane'])this.cameraViews.delete(key);
      }else if(isOrbitView(this.view)){
        this.cameraViews.set(this.mapKey(this.view),{zoom:this.zoom,orbitFocus:this.orbitFocus,
          yaw:this.yaw,pitch:this.pitch,orbitOrientation:this.orbitOrientation});
      }
      this.moonMap=moonMap;this.orbitFrame=null;
      const saved=this.cameraViews.get(this.mapKey(this.view));
      this.orbitFocus=null;
      if(isOrbitView(this.view)){Object.assign(this,saved||{zoom:1});this.cameraReturn=null;}
    }
    const other=data.other,otherKey=other?JSON.stringify([other.craft,other.service?.key,other.capsule?.detached]):'',oldCapsule=previous?.capsule?.detached?previous:this.data?.other?.capsule?.detached?this.data.other:null,newCapsule=f?.capsule?.detached?f:other?.capsule?.detached?other:null;
    let carriedCanopy=null,carriedLanding=null;
    if((key!==this.craftKey||otherKey!==this.otherKey)&&data.live&&this.data?.live&&oldCapsule&&newCapsule&&newCapsule.t>=oldCapsule.t&&JSON.stringify(oldCapsule.craft)===JSON.stringify(newCapsule.craft)){
      const body=previous?.capsule?.detached?this.rocket:this.otherRocket;carriedLanding=body?.userData.landingMotion||null;carriedCanopy=body?.userData.parachute||null;if(carriedCanopy){carriedCanopy.removeFromParent();delete body.userData.parachute;}
    }
    const chute=f?.capsule?.detached?f.capsule.chute.phase:'stowed',sameFlight=data.live&&this.data?.live&&key===this.craftKey&&f&&f.t>=(this.lastFlightTime||0);
    if(sameFlight&&this.lastChutePhase==='stowed'&&chute!=='stowed')this.chuteFrameAge=0;else if(!sameFlight||chute==='stowed')this.chuteFrameAge=1.2;
    this.lastChutePhase=chute;
    if(!data.live||!this.data?.live||!data.mission?.separated||data.mission.t<this.separation?.start||data.mission.upperStage)this.clearSeparation();
    if(!data.live||!this.data?.live||!mission||mission.t<(this.lastMissionTime||0)||effectCraft!==this.effectCraft){this.launchEffects?.clear();this.launchStarted=Boolean(f&&(f.t>0||f.status!=='pad'));this.launchArmAge=this.launchStarted?1.1:0;this.impacts?.clear();this.contactGround?.clearCraters();this.pendingImpact=false;this.pendingBurnup=false;}
    if(data.live&&this.data?.live&&key===this.craftKey&&f?.status==='impact'&&!f.lunar&&this.lastFlightStatus==='flying')this.pendingImpact=true;
    if(data.live&&this.data?.live&&key===this.craftKey&&f?.status==='destroyed'&&this.lastFlightStatus==='flying')this.pendingBurnup=true;
    const drop=this.trackLower(data.mission);
    if(this.separation&&drop)Object.assign(this.separation,drop);
    if(data.watching!==this.data?.watching||mission?.controlled!==this.data?.mission?.controlled){
      this.followFrame=null;
      if(this.separation)this.separation.visualAge=.6;
    }
    const rig=this.hangar.rig;
    const initial=key!==this.craftKey&&this.assemblyCommand?rig.capture():null;
    if(key!==this.craftKey||!data.workshop&&rig.active)rig.finish();
    // Manual and automatic release both keep the same two GPU-resident bodies.
    // A cold restore or change of watched stage still uses the regular rebuild.
    if(key!==this.craftKey&&this.rocket?.releaseModule&&!this.serviceDrop&&
       f===mission&&f?.releasedService&&f.capsule?.detached&&!data.watching&&!this.data?.watching&&
       data.live&&this.data?.live&&effectCraft===this.effectCraft&&f.t>=this.lastFlightTime){
      this.serviceDrop=this.rocket.releaseModule();
      this.serviceDrop.key=f.releasedService.key;
      this.serviceDrop.deploy(f.releasedService.wing);
      this.scene.add(this.serviceDrop);
      this.podBlend=this.reducedMotion?1:0;
      this.rocket.departingFill.value=1-this.podBlend;
      this.craftKey=key;
    }
    if(key!==this.craftKey){
      const animate=data.workshop&&this.data?.workshop&&this.view==='factory'&&!this.reducedMotion&&this.assemblyCommand;
      let outgoing=null;
      if(this.rocket){
        // Only split the intact launch vehicle. Switching from a detached stage
        // to the capsule changes meshes too, but there is no joint to split.
        if(drop&&data.live&&this.data?.live&&f===mission&&f.separated&&!mission.upperStage&&
          previous===this.data.mission&&!previous?.separated&&this.rocket.userData.ranges[1]&&craft===this.effectCraft){
          this.clearSeparation();
          this.separation={body:this.rocket,...drop,visualAge:0,join:this.rocket.userData.ranges[1].base,height:this.rocket.userData.height};
          for(const child of this.rocket.children)child.visible=Boolean(child.userData.part&&child.userData.part.part!=='boosters'&&(child.userData.part.stage===0||child.userData.part.part==='separator'));
          this.rocket.hullPoints=null;
        }else{
          this.scene.remove(this.rocket);
          if(animate)outgoing=this.rocket;else dispose(this.rocket);
        }
      }
      if(f?.releasedService&&!this.serviceDrop&&!data.watching&&!this.reducedMotion)this.podBlend=0;
      this.canopy=null;this.rocket=buildRocket(f?.releasedService?{...data.craft,service:null}:data.craft,Boolean(f?.separated),Boolean(f?.capsule?.detached),Boolean(f?.lunar),Boolean(f?.lunar?.landingMission),f?.serviceOnly);this.scene.add(this.rocket);this.craftKey=key;
      if(outgoing&&!this.hangar.rig.prepare(animate.action,this.rocket,outgoing,data.craft,dispose,animate.chime,initial))dispose(outgoing);
    }
    if(this.boosterDrop&&(!data.live||!mission||mission.t<this.boosterDrop.start||effectCraft!==this.effectCraft))this.clearBoosterDrop();
    if(data.live&&this.data?.live&&mission?.boosters?.status==='jettisoned'&&['burning','spent'].includes(this.lastBoosterStatus)&&this.rocket?.userData.boosterFlames.length){
      this.clearBoosterDrop();const body=new THREE.Group(),pieces=[];
      const debris=mission.lunar?.drops.filter(item=>item.kind==='booster');
      for(const [i,mount]of P.boosterMounts(mission.craft.boosters).entries()){
        const source=debris?.[i];
        if(mission.lunar&&!source)continue;
        const piece=this.rocket.userData.boosters.clone(true);for(const child of [...piece.children])if(child.userData.booster!==i)piece.remove(child);
        const center=new THREE.Box3().setFromObject(piece).getCenter(new THREE.Vector3());
        const flame=this.rocket.userData.boosterFlames[i].clone();piece.add(flame);
        piece.traverse(o=>{if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();}});
        for(const child of piece.children)child.position.sub(center);
        const coast=source?RocketLunar.boosterSample(mission,source,mount):M.boosterFlight(mission,mount,center.toArray());
        body.add(piece);pieces.push({body:piece,coast,source,center,mount,side:mount[0],flame,impact:false});
      }
      this.scene.add(body);this.boosterDrop={body,pieces,start:debris?.[0]?.start??mission.t,attitude:mission.attitude};
    }
    this.lastBoosterStatus=mission?.boosters?.status;


    const discarded=mission?.releasedService;
    if(this.serviceDrop&&(!discarded||this.serviceDrop.key!==discarded.key)){
      this.scene.remove(this.serviceDrop);dispose(this.serviceDrop);this.serviceDrop=null;
    }
    if(discarded&&!this.serviceDrop){
      this.serviceDrop=buildRocket({stages:[P.emptyStage()],service:discarded.key,capsule:false},false,false,!!mission.lunar,false,true);
      this.serviceDrop.key=discarded.key;
      this.serviceDrop.deploy(discarded.wing);
      this.scene.add(this.serviceDrop);
    }
    if(otherKey!==this.otherKey){if(this.otherRocket){this.scene.remove(this.otherRocket);dispose(this.otherRocket);}this.otherRocket=other?buildRocket(other.releasedService?{...other.craft,service:null}:other.craft,Boolean(other.separated),Boolean(other.capsule?.detached),!!other.lunar,!!other.lunar?.landingMission):null;if(this.otherRocket)this.scene.add(this.otherRocket);this.otherKey=otherKey;this.lastOtherStatus=other?.status;}
    for(const [mesh,body] of [[this.rocket,f],[this.otherRocket,other]]){
      if(mesh?.deploy&&body?.service&&mesh.userData.lastWing!==body.service.wing){
        mesh.userData.lastWing=body.service.wing;
        mesh.deploy(body.service.wing);
        mesh.hullPoints=null;
      }
    }
    if(carriedCanopy){const body=f?.capsule?.detached?this.rocket:this.otherRocket;body.add(carriedCanopy);body.userData.parachute=carriedCanopy;if(carriedLanding)body.userData.landingMotion=carriedLanding;}
    this.data=data;this.effectCraft=effectCraft;this.lastMissionTime=mission?.t||0;this.lastFlightStatus=f?.status;this.lastFlightTime=f?.t||0;this.draw();
  }
  shadeVehicle(body,flight,visibility=-1){
    if(!flight)return shadeBody(body,this.shadowUniforms,visibility);
    // Orbit glyphs have a fixed pixel size. Use the actual vehicle centre
    // in Earth radii for illumination regardless of camera scale.
    let receiver=vehicleReceivers.get(body);
    if(!receiver){receiver=new THREE.Vector3();vehicleReceivers.set(body,receiver);}
    const q=flight.state;
    receiver.set(q[1],q[0],q[2]||0).applyQuaternion(this.worldRotation).multiplyScalar(1/P.R);
    L.shade(body,this.shadowUniforms,visibility,nightShader,receiver);
  }
  drawEffects(f,space,theta,worldSun){
    if(this.boosterDrop&&f){
      const drop=this.boosterDrop,angle=space?0:theta,units=space?3/P.R:.001,scale=space?this.rocket.scale.y:.001;
      for(const piece of drop.pieces){
        if(piece.impact)continue;
        let offset;
        if(piece.source){
          // Lunar debris already advances in the mission integrator. Only
          // transform its pose into the selected camera's rotating frame.
          const mission=this.data.mission||f;
          if(piece.coast.t!==mission.t)piece.coast=RocketLunar.boosterSample(mission,piece.source,piece.mount);
          offset=worldVector(piece.coast.state).sub(worldVector(f.state)).applyQuaternion(this.worldRotation);
          lunarPose(piece.body,piece.coast,this.worldRotation);
        }else{
          const started=performance.now();while(piece.coast.t<f.t-1e-8&&piece.coast.status==='flying'&&performance.now()-started<4){const t=piece.coast.t;M.stepBooster(piece.coast,Math.min(piece.coast.fuel>0||Math.hypot(...piece.coast.state.slice(0,3))-P.R<120000?.1:2,f.t-t));if(piece.coast.t<=t)break;}
          const dx=piece.coast.state[0]-f.state[0],dy=piece.coast.state[1]-f.state[1];
          offset=new THREE.Vector3(dy*Math.cos(angle)-dx*Math.sin(angle),dx*Math.cos(angle)+dy*Math.sin(angle),piece.coast.state[2]-f.state[2]);
          const age=piece.coast.t-drop.start,base=new THREE.Quaternion().setFromAxisAngle(viewAxis,angle-drop.attitude),tilt=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(piece.mount[1],0,-piece.mount[0]),M.boosterTilt(age));
          piece.body.quaternion.copy(base.multiply(tilt));
        }
        piece.body.position.copy(this.rocket.position).addScaledVector(offset,units);piece.body.scale.setScalar(scale);
        this.shadeVehicle(piece.body,piece.coast,L.solar(piece.coast.state,worldSun).sunlight);
        piece.flame.visible=piece.coast.fuel>0&&piece.coast.status==='flying';
        if(piece.flame.visible)this.drawBoosterJet(piece.flame,Math.hypot(piece.coast.state[0],piece.coast.state[1],piece.coast.state[2])-P.R,piece.coast.t,piece.coast);
        piece.body.visible=piece.coast.status==='flying';
        if(piece.coast.status==='impact'&&!piece.impact){
          piece.impact=true;
          this.contactGround.recordCrater("booster-"+drop.pieces.indexOf(piece),piece.coast,P.BOOSTER.dry+piece.coast.fuel);
          if(!piece.source||f.t-piece.coast.t<3.2)this.impacts.emit(piece.coast.state,piece.coast.t,Math.max(.006,scale*6.6));
        }
      }
    }

    this.drawRcs(this.rocket,f);
    const drop=this.separation;if(!drop||!f)return;
    if(f===this.data.mission?.lowerStage&&f.status==='impact'){this.clearSeparation();return;}
    drop.body.visible=!this.data.watching&&f!==this.data.mission?.lowerStage;
    if(!drop.body.visible)return;
    if(drop.coast.status==='impact'){this.impacts.emit(drop.coast.state,drop.coast.t,Math.max(.015,this.rocket.scale.y*this.rocket.userData.height*.6));this.clearSeparation();return;}
    const angle=space?0:theta,dx=drop.coast.state[0]-f.state[0],dy=drop.coast.state[1]-f.state[1],offset=new THREE.Vector3(dy*Math.cos(angle)-dx*Math.sin(angle),dx*Math.cos(angle)+dy*Math.sin(angle),0);
    // Follow-view geometry and separation displacement both use one metre per .001 world units.
    const units=space?3/P.R:.001,scale=space?this.rocket.scale.y:.001;
    drop.body.scale.setScalar(scale);drop.body.position.copy(this.rocket.position).addScaledVector(offset,units);drop.body.rotation.z=angle-drop.attitude;
    drop.body.updateMatrixWorld(true);
    this.shadeVehicle(drop.body,drop.coast,L.solar(drop.coast.state,worldSun).sunlight);
    this.drawEngine(drop.body,drop.coast);
  }
  line(name,points,color,dashed=false){
    const old=this.lines[name];if(old){this.scene.remove(old);old.geometry.dispose();old.material.dispose();delete this.lines[name];}if(points.length<2)return;
    const geometry=new THREE.BufferGeometry().setFromPoints(points.map(q=>new THREE.Vector3(q[1]*3/P.R,q[0]*3/P.R,q[2]*3/P.R)));
    geometry.computeBoundingSphere();
    const options={color,transparent:true,opacity:.95,depthWrite:false},mat=dashed?new THREE.LineDashedMaterial(options):new THREE.LineBasicMaterial(options),line=new THREE.Line(geometry,mat);
    if(dashed)line.computeLineDistances();this.scene.add(line);this.lines[name]=line;
  }
  plumeFlow(bend,f,length,air,booster=false,portAngle=0){
    bend.set(0,0);
    if(!f)return 0;
    // Local transverse velocity and rate of change of the thrust axis.
    // Translational speed alone cannot bend a jet in a vacuum.
    let vx=0,vz=0,axial=0,wx=f.angularVelocity||0,wz=0;
    if(f.eci&&f.axis&&f.bodyRight){
      const C=RocketCelestial,side=f.bodyRight,depth=C.cross(f.axis,side);
      const rate=C.cross(f.turnVelocity||[0,0,0],f.axis);
      wx=C.dot(rate,side);wz=C.dot(rate,depth);
      if(air&&f.lunar?.pole){
        const velocity=C.add(f.eci.slice(3),C.spin(f.lunar.pole,f.eci.slice(0,3)),-1);
        vx=C.dot(velocity,side);vz=C.dot(velocity,depth);axial=C.dot(velocity,f.axis);
      }
    }else if(f.out&&f.axis){
      const [x,y]=f.axis,mx=f.out[1]*x-f.out[0]*y,mz=f.out[2];
      const tilt=M.boosterTilt(f.t-f.start),omega=(.525-tilt)/1.5;
      const outward=f.out.reduce((v,n,i)=>v+n*f.state[3+i],0);
      const forward=f.state[3]*x+f.state[4]*y;
      axial=forward*Math.cos(tilt)+outward*Math.sin(tilt);
      const correction=(Math.cos(tilt)-1)*outward-Math.sin(tilt)*forward;
      vx=f.state[4]*x-f.state[3]*y+mx*correction;vz=f.state[5]+mz*correction;
      wx=omega*mx;wz=omega*mz;
    }else{
      vx=f.state[4]*Math.cos(f.attitude)-f.state[3]*Math.sin(f.attitude);
      vz=f.state[5];
      axial=f.state[3]*Math.cos(f.attitude)+f.state[4]*Math.sin(f.attitude);
    }
    if(portAngle){
      const c=Math.cos(portAngle),s=Math.sin(portAngle),side=vx;
      vx=c*side+s*axial;axial=c*axial-s*side;
    }
    // Exit-speed proxy from effective Isp. The slower mixing layer is
    // entrained by crossflow, bounded so the luminous core stays attached.
    const isp=f.lunar?RocketLunar.engineSpec(f,booster).isp:
      booster?P.BOOSTER.isp:P.feeding(f)?P.services[f.service.key].isp:f.capsule?.detached?300:P.ENGINES[f.craft.stages[f.active].engine].isp;
    const age=length/(isp*P.G0);
    const drift=air*.42/Math.hypot(160,vx,vz);
    bend.set(wx*age-vx*drift,wz*age-vz*drift);
    return axial;
  }
  drawJet(nozzle,jet,throttle,width,length,height,t,f){
    const density=M.atmosphere(height),air=Math.sqrt(density/1.225);
    const capsule=!!f?.capsule?.detached&&!f.service,booster=!!nozzle.material&&!capsule;
    const uniforms=(nozzle.material||nozzle.children[0].material).uniforms;
    const thrust=f?.lunar?RocketLunar.engineSpec(f,booster).thrust*throttle:
      booster?P.BOOSTER.thrust:f?M.coreThrust(f):0;
    const ports=capsule?2:nozzle.userData.clustered?4:1;
    // The model has no chamber/exit pressure. Use relative density for ambient
    // pressure and a bounded fourth-root response for the visible expansion.
    const expansion=1-Math.sqrt(air);
    const reach=length*(.28+.72*Math.sqrt(throttle))*(1+.56*expansion);
    const axial=this.plumeFlow(uniforms.bend.value,f,reach,air,booster,capsule?nozzle.rotation.z:0);
    // Only motion towards the exhaust opposes it. Compare dynamic pressure
    // against the available thrust per exit area, not the speed in isolation.
    const q=.5*density*Math.min(0,axial)**2;
    const momentum=thrust/(ports*Math.PI*width*width);
    const counter=q/(q+.45*momentum+1);
    const coflow=Math.max(0,axial)*air;
    const stretch=1+.14*coflow/(250+coflow);
    jet.set(width*(.78+.22*throttle),reach*(1-.68*counter)*stretch,expansion,this.reducedMotion?0:(t%1000)*18);
    uniforms.counter.value=counter;
    const smoke=this.airExhaust*air*throttle;
    if(!capsule&&smoke>.01)this.launchEffects?.sample(nozzle,smoke,t,counter,jet.y);
  }
  drawBoosterJet(flame,height,t,f){
    this.drawJet(flame,flame.material.uniforms.jet.value,1,.5,8.5,height,t,f);
  }
  updateLaunchLights(padVisible,padDaylight,thrust,agl){
    const night=1-padDaylight;
    this.studio.launchLamps.forEach((lens,index)=>{
      const level=padVisible?night:0;
      lens.material.emissiveIntensity=level*2;
      const light=this.padLights[index].value;
      light.w=0;
      if(level>0){
        const {x,y,z}=lens.getWorldPosition(this.lightPosition);
        light.set(x,y,z,level*(index===0?1.75:1.3));
      }
    });
    // One moving light represents the combined core and booster exhaust near the pad.
    const exhaust=this.localLights.uExhaustLight.value;
    exhaust.w=0;
    if(thrust>0){
      const {x,y,z}=this.rocket.localToWorld(this.lightPosition.set(0,-5,0));
      const power=Math.min(2.6,2.4*Math.sqrt(thrust/600000));
      exhaust.set(x,Math.max(y,this.studio.position.y+.0015),z,power*(.25+.75*night)*(1-THREE.MathUtils.smoothstep(agl,100,650)));
    }
  }
  drawEngine(rocket,f){
    const flame=rocket.userData.flame;
    flame.visible=Boolean(f&&M.coreThrust(f)>0);
    if(!flame.visible)return;
    const throttle=f.controls.throttle,{jet,clustered}=flame.userData;
    const height=Math.hypot(f.state[0],f.state[1],f.state[2])-P.R;
    if(jet){
      const upperScale=f.separated?1.2:1;
      const rim=P.feeding(f)?.81:clustered?.58:f.craft.stages[f.active].engine===1?1.38:.95;
      this.drawJet(flame,jet,throttle,rim,(P.feeding(f)?6:clustered?10:13)*upperScale,height,f.t,f);
    }else{
      for(const port of flame.children){
        this.drawJet(port,port.material.uniforms.jet.value,throttle,.13,.84,height,f.t,f);
      }
    }
  }
  drawRcs(rocket,f){
    if(!rocket)return;
    const direction=this.data.live?RocketRecovery.rcsDirection(f):0;
    if(rocket===this.rocket)this.rcsDirection=direction;
    const [x,z]=direction?(f.rcsAxes??[0,direction]):[0,0];
    const translation=this.data.live?f?.rcsTranslation:null;
    const [sideX,sideZ]=rocket.userData.translateRcs;
    for(const [groups,amount]of [[rocket.userData.rcs,z],[rocket.userData.crossRcs,x],[sideX,translation?.[0]??0],[sideZ,translation?.[1]??0]]){
      if(!groups)continue;
      for(const [i,jets]of groups.entries()){
        const strength=amount*(i?1:-1);
        jets.visible=strength>1e-4;
        if(jets.visible)for(const plume of jets.children)plume.material.opacity=plume.userData.baseOpacity*strength*(this.reducedMotion?1:.85+.15*Math.sin(f.t*70));
      }
    }
  }
  drawThermal(rocket,f){
    if(!rocket||!f?.capsule?.detached)return;
    const shield=rocket.userData.heatShield,e=f.lunar?f.lunar.thermal:window.RocketRecovery.reentry(f,M.atmosphere);
    if(!e)return;
    const flux=f.status==='flying'&&f.capsule.chute.phase==='stowed'?e.flux:0;
    // The heating proxy is nonzero at speeds that are too low for visible entry glow.
    const glowSpeed=THREE.MathUtils.smoothstep(f.lunar?.air?.speed??Math.hypot(f.state[3],f.state[4]),3000,5000);
    const level=glowSpeed*flux/(.004+flux);
    if(shield){
      const remaining=1-f.capsule.heat;
      shield.material.color.setRGB(.035+.045*remaining,.025+.025*remaining,.02+.015*remaining);
      shield.material.emissiveIntensity=level*.38*Math.max(0,Math.cos(e.shieldAngle*Math.PI/180));
    }
    if(level>.01&&!rocket.userData.reentryEffects){
      rocket.userData.reentryEffects=createReentryEffects();rocket.add(rocket.userData.reentryEffects);
    }
    const effects=rocket.userData.reentryEffects;
    if(!effects)return;
    effects.visible=level>.01;
    const art=effects.userData;
    if(f.lunar){
      art.flow.value.set(0,-1,0);
      art.wakeFrame.quaternion.identity();
    }else{
      art.wakeFrame.rotation.z=f.attitude-Math.atan2(f.state[4],f.state[3])-Math.PI;
      art.flow.value.set(Math.sin(art.wakeFrame.rotation.z),-Math.cos(art.wakeFrame.rotation.z),0);
    }
    // Shape the leading layer around the tilted shield while the trailing gas stays in the airflow.
    const crossflow=art.flow.value.x;
    art.glow.position.set(-.42*crossflow,-.24*Math.max(0,art.flow.value.y)-.18*Math.abs(crossflow),0);
    art.glow.rotation.z=-.48*crossflow;
    art.wake.position.x=-.20*crossflow;
    art.wakeFrame.scale.x=1+.20*Math.abs(art.flow.value.x);
    art.wake.visible=this.quality<2;
    art.level.value=level;
    art.time.value=this.reducedMotion?0:(f.t%1000)*7;
    art.skinMaterial.opacity=level*(.24+.14*Math.abs(crossflow));
  }
  drawLandingPose(rocket,f,space,primary=false){
    if(!rocket||!f?.capsule?.detached)return;if(f.status!=='landed'){delete rocket.userData.landingMotion;if(rocket.userData.landingRipple)rocket.userData.landingRipple.visible=false;return;}
    let motion=rocket.userData.landingMotion;if(!motion)motion=rocket.userData.landingMotion={age:0,water:S.isWater(f.state,f.t),hit:f.capsule.touchdown||RocketRecovery.contactVelocity(f.state,f.t),lastDraw:0};
    motion.appliedAngle=0;if(space)return;
    const pose=RocketRecovery.landingPose({...f,capsule:{touchdown:motion.hit}},motion.age,motion.water,this.reducedMotion),slope=motion.hit.slope||0,theta=Math.atan2(f.state[1],f.state[0]),frame=Math.atan2(this.data.flight.state[1],this.data.flight.state[0]),a=frame-theta+Math.atan(slope),normal=new THREE.Vector3(-Math.sin(a),Math.cos(a),0),points=hullPoints(rocket),base=rocket.rotation.z;
    const support=angle=>{const sn=Math.sin(angle),cs=Math.cos(angle);let min=Infinity;for(let i=0;i<points.length;i+=3)min=Math.min(min,normal.x*(cs*points[i]-sn*points[i+1])+normal.y*(sn*points[i]+cs*points[i+1]));return min;},before=support(base);
    if(!primary)rocket.position.addScaledVector(normal,-before*rocket.scale.y);
    const floor=rocket.position.clone().addScaledVector(normal,before*rocket.scale.y);motion.plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,floor);motion.pose=pose;motion.appliedAngle=pose.angle;
    rocket.rotation.z=base+pose.angle;rocket.position.addScaledVector(normal,(before-support(rocket.rotation.z)+pose.heave)*rocket.scale.y);rocket.updateMatrixWorld(true);
    if(motion.water){
      const point=motion.plane.projectPoint(rocket.position,new THREE.Vector3());
      const strength=THREE.MathUtils.clamp(Math.abs(motion.hit.normal)/5,.35,1.4);
      surfaceUniforms.uSplashdown.value[primary?0:1].set(point.x,point.z,this.reducedMotion?8:Math.min(8,motion.age),strength);
      return;
    }
    let ripple=rocket.userData.landingRipple;if(!ripple){ripple=new THREE.Mesh(new THREE.TorusGeometry(3,.06,8,48),new THREE.MeshBasicMaterial({color:'#b5a276',transparent:true,opacity:.35,depthWrite:false}));ripple.userData.recoveryDecoration=true;rocket.add(ripple);rocket.userData.landingRipple=ripple;}
    const point=motion.plane.projectPoint(rocket.position,new THREE.Vector3()).addScaledVector(normal,.02*rocket.scale.y);ripple.position.copy(rocket.worldToLocal(point));ripple.quaternion.copy(rocket.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),normal));ripple.material.opacity=.35*Math.exp(-motion.age*.7);ripple.visible=ripple.material.opacity>.015;
  }
  drawParachute(rocket,f,space){
    if(!rocket||!f?.capsule?.detached)return;let canopy=rocket.userData.parachute;if(!canopy){canopy=createParachute();rocket.userData.parachute=canopy;rocket.add(canopy);}if(rocket===this.rocket)this.canopy=canopy;const motion=rocket.userData.landingMotion;canopy.rotation.z=f.status==='landed'&&!space?-(motion?.appliedAngle||0):0;if(f.status==='landed'&&!space&&motion?.plane){rocket.updateMatrixWorld(true);const plane=motion.plane.clone().applyMatrix4(canopy.matrixWorld.clone().invert());canopy.userData.ground={normal:plane.normal,level:-plane.constant+plane.normal.y*canopy.position.y,slope:motion.hit.slope||0};}else if(f.status==='landed'){
      const theta=Math.atan2(f.state[1],f.state[0]),sample=d=>S.radius([f.state[0]-Math.sin(theta)*d,f.state[1]+Math.cos(theta)*d,0,0,0,0],f.t),slope=(sample(10)-sample(-10))/20,a=theta-f.attitude,s=Math.sin(a),c=Math.cos(a),normal=new THREE.Vector3(s-slope*c,c+slope*s,0).normalize(),points=hullPoints(rocket);let level=Infinity;
      for(let i=0;i<points.length;i+=3)level=Math.min(level,normal.x*points[i]+normal.y*points[i+1]+normal.z*points[i+2]);canopy.userData.ground={normal,level,slope};
    }else canopy.userData.ground=null;canopy.update(f,this.reducedMotion,this.data.live);
  }
  drawRecovery(space,f){
    if(!f)return;const other=this.data.other;if(this.data.live&&other?.status==='impact'&&this.lastOtherStatus==='flying')this.impacts.emit(other.state,other.t,.012);
    if(f.lunar){
      if(this.otherRocket&&other){
        const offset=worldVector(other.state).sub(worldVector(f.state)).applyQuaternion(this.worldRotation);
        this.otherRocket.position.copy(this.rocket.position).addScaledVector(offset,space?3/P.R:.001);
        this.otherRocket.scale.setScalar(space?16/(this.orbitFrame.pixelsPerUnit*this.otherRocket.userData.height):.001);
        lunarPose(this.otherRocket,other,this.worldRotation);
        this.otherRocket.visible=other.status==='flying';
        this.drawEngine(this.otherRocket,other);
      }
      this.lastOtherStatus=other?.status;
      if(f.lunar.entry){
        this.drawThermal(this.rocket,f);
        const air=f.lunar.air;
        if(air){
          const canopy=this.rocket.userData.parachute||createParachute();
          if(!this.rocket.userData.parachute){this.rocket.userData.parachute=canopy;this.rocket.add(canopy);}
          canopy.update({...f,attitude:0,state:[P.R+air.altitude,0,0,air.radial,0,0]},this.reducedMotion,this.data.live);
        }
        this.rocket.visible=!['destroyed','impact'].includes(f.status);
      }
      return;
    }
    if(this.otherRocket&&other?.status==='destroyed'&&this.lastOtherStatus==='flying'&&this.data.live)this.impacts.emit(other.state,other.t,this.otherRocket.scale.y*this.otherRocket.userData.height*.7,this.otherRocket);
    if(this.otherRocket&&other){const theta=space?0:Math.atan2(f.state[1],f.state[0]),dx=other.state[0]-f.state[0],dy=other.state[1]-f.state[1],unit=space?3/P.R:.001;this.otherRocket.position.copy(f.status==='landed'&&!space?this.flightOrigin:this.rocket.position).add(new THREE.Vector3(-Math.sin(theta)*dx+Math.cos(theta)*dy,Math.cos(theta)*dx+Math.sin(theta)*dy,0).multiplyScalar(unit));this.otherRocket.scale.setScalar(space?16/(this.orbitFrame.pixelsPerUnit*this.otherRocket.userData.height):.001);this.otherRocket.rotation.z=theta-other.attitude;this.drawLandingPose(this.otherRocket,other,space);this.otherRocket.visible=!['destroyed','impact'].includes(other.status);this.drawEngine(this.otherRocket,other);this.drawRcs(this.otherRocket,other);}
    this.lastOtherStatus=other?.status;if(f.status==='destroyed')this.rocket.visible=false;
    this.drawThermal(this.rocket,f);this.drawThermal(this.otherRocket,other);this.drawParachute(this.rocket,f,space);this.drawParachute(this.otherRocket,other,space);
    if(f.capsule?.detached){const c=f.capsule.chute;

      this.rocket.visible=!['destroyed','impact'].includes(f.status);
    }
  }
  setPrediction(predicted,forecast){
    this.line('predicted',predicted,forecast?.events?.contact?'#ff6b66':'#79ead4',true);
    this.forecastPoint=0;
    this.forecast=forecast;
  }
  lunarMarkers(){
    const line=this.lines.predicted,events=this.forecast?.events;
    if(!this.moonMap||!isOrbitView(this.view)||!line||!events||this.lost)return {};
    const result={},ship=this.project(this.rocket.position);
    for(const [key,event] of Object.entries(events)){
      const [p]=RocketLunar.trajectory(this.data.flight,[event.position]);
      const point=worldVector(p).multiplyScalar(3/P.R).add(line.position);
      const marker=this.project(point);
      const nearShip=Math.hypot(marker.x-ship.x,marker.y-ship.y)<24;
      result[key]={...event,...marker,nearShip};
    }
    return result;
  }
  setPaths(actual,predicted,planned,lunar,forecast,localMoon){
    this.line('actual',lunar&&actual.length?[...actual,actual.at(-1)]:actual,'#ee9674');
    if(!lunar||!forecast||this.forecast!==forecast){
      this.setPrediction(predicted,forecast);
    }
    this.line('planned',planned,'#f6ca74',true);
    if(lunar&&this.lines.actual)this.lines.actual.frustumCulled=false;
    this.actualLocalMoon=localMoon;
  }
  updateLunarPaths(f){
    const current=this.rocket.position,actual=this.lines.actual;
    const moonCenter=this.actualLocalMoon||this.forecast?.localMoon?
      new THREE.Vector3(...f.sky.moon).applyQuaternion(this.worldRotation).multiplyScalar(3000/P.R):null;
    if(actual){
      if(this.actualLocalMoon)actual.position.copy(moonCenter);
      const positions=actual.geometry.attributes.position,end=current.clone().sub(actual.position);
      positions.setXYZ(positions.count-1,end.x,end.y,end.z);positions.needsUpdate=true;
    }
    const predicted=this.lines.predicted,times=this.forecast?.times;
    if(!predicted||!times)return;
    if(this.forecast.localMoon)predicted.position.copy(moonCenter);
    const geometry=predicted.geometry;
    while(this.forecastPoint+1<times.length&&times[this.forecastPoint+1]<=f.t)this.forecastPoint++;
    const index=this.forecastPoint;
    geometry.setDrawRange(index,times.length-1-index?times.length-index:0);
    if(index===times.length-1)return;
    const positions=geometry.attributes.position,distances=geometry.attributes.lineDistance;
    const start=current.clone().sub(predicted.position);
    positions.setXYZ(index,start.x,start.y,start.z);
    const next=new THREE.Vector3().fromBufferAttribute(positions,index+1);
    distances.setX(index,distances.getX(index+1)-next.distanceTo(start));
    positions.needsUpdate=distances.needsUpdate=true;
  }
  reserveOrbitHeader(fit,up,span){
    if(this.orbitFocus||!this.data.orbitHeader)return;
    const height=Math.max(1,this.host.clientHeight);
    // Leave room for the 24px vehicle above its projected origin.
    const top=Math.min(.44,(this.data.orbitHeader+27)/height);
    const bottom=Math.min(.12,Math.max(.065,16/height));
    const half=Math.max(fit.halfHeight,span/(2*(1-top-bottom)));
    const shift=Math.max(0,span/2-half*(1-2*top));
    fit.halfHeight=half;
    fit.target.addScaledVector(up,shift);
  }
  frameOrbit(f,target){
    const {yaw,pitch}=this,aspect=this.perspectiveCamera.aspect;
    const orientation=this.orbitOrientation??orbitAttitude(yaw,pitch);
    const right=rightAxis.clone().applyQuaternion(orientation);
    const up=upAxis.clone().applyQuaternion(orientation),point=new THREE.Vector3();
    if(this.moonMap){
      const center=point.fromArray(f.sky.moon).applyQuaternion(this.worldRotation).multiplyScalar(3000/P.R);
      const radius=RocketLunar.MOON_RADIUS*3/P.R;
      const fit=this.orbitFocus||{target:center.clone(),halfHeight:1.26*radius/Math.min(1,aspect)};
      this.reserveOrbitHeader(fit,up,2.12*radius);
      // Preserve the user's offset relative to the moving Moon.
      if(fit.moonCenter)fit.target.sub(fit.moonCenter).add(center);
      fit.moonCenter=center;
      this.returnMapFit(fit);
      target.copy(fit.target);
      const height=fit.halfHeight/this.zoom;
      this.orbitFrame={...fit,right,up,pixelsPerUnit:this.host.clientHeight/(2*height)};
      Object.assign(this.orbitCamera,{left:-height*aspect,right:height*aspect,top:height,bottom:-height});
      return Math.max(8,4*height);
    }
    let left=-3.05,rightEdge=3.05,bottom=-3.05,top=3.05,range=Math.max(3.05,this.rocket.position.length());
    const include=point=>{const x=point.dot(right),y=point.dot(up);left=Math.min(left,x);rightEdge=Math.max(rightEdge,x);bottom=Math.min(bottom,y);top=Math.max(top,y);};
    include(this.rocket.position);
    if(f?.lunar){
      point.fromArray(f.sky.moon).applyQuaternion(this.worldRotation).multiplyScalar(3000/P.R);
      include(point);range=Math.max(range,point.length());
    }
    const other=this.data.other;
    if(!f?.lunar&&other?.status==='flying'){
      point.copy(worldVector(other.state)).applyQuaternion(this.worldRotation).multiplyScalar(3/P.R);include(point);range=Math.max(range,point.length());
    }
    if(f?.lunar&&!this.orbitFocus){
      const positions=this.lines.actual?.geometry.attributes.position;
      if(positions)for(let i=0;i<positions.count;i++)include(point.fromBufferAttribute(positions,i));
    }
    const prediction=this.lines.predicted?.geometry;
    if(prediction&&f&&!f.lunar&&O.elements(f.state).bound&&!this.orbitFocus){
      const positions=prediction.getAttribute('position');
      for(let i=0;i<positions.count;i++)include(point.fromBufferAttribute(positions,i));
    }
    for(const [name,{geometry}] of Object.entries(this.lines)){
      if(f?.lunar&&name==='predicted')continue;
      const sphere=geometry.boundingSphere;range=Math.max(range,sphere.center.length()+sphere.radius);
    }
    const fit=this.orbitFocus||{target:right.clone().multiplyScalar((left+rightEdge)/2).addScaledVector(up,(bottom+top)/2),halfHeight:1.2*Math.max((rightEdge-left)/(2*aspect),(top-bottom)/2)};
    this.reserveOrbitHeader(fit,up,top-bottom);
    this.returnMapFit(fit);
    target.copy(fit.target);
    const displayHeight=fit.halfHeight/this.zoom;
    this.orbitFrame={...fit,right,up,pixelsPerUnit:this.host.clientHeight/(2*displayHeight)};
    Object.assign(this.orbitCamera,{left:-displayHeight*aspect,right:displayHeight*aspect,top:displayHeight,bottom:-displayHeight});
    return Math.max(30,2*range+15,2*displayHeight*Math.hypot(1,aspect));
  }
  frameFactory(target,height){
    this.rocket.scale.setScalar(1);this.rocket.position.set(0,0,0);this.rocket.rotation.z=0;
    this.factoryHeight=this.factoryHeight||13;
    const framing=height+(P.hasCapsule(this.data.craft)?0:4.4);
    this.factoryHeight=this.hangar.rig.framing(this.data.craft.service?Math.max(13,framing):framing>13?Math.ceil(framing/5)*5:13);
    target.set(0,this.factoryHeight*.44,0);
    const normal=Math.max(24,this.factoryHeight*1.85);
    if(this.data.craft.service){
      const fit=Math.max(24,(height+1)*1.9,12/Math.max(.25,this.camera.aspect));
      return Math.max(fit,normal);
    }
    return normal;
  }
  styleWorkshop(){
    this.scene.background=null;
    shadeBody(this.rocket,this.shadowUniforms);
    shadeBody(this.assemblyPreview,this.shadowUniforms);shadeBody(this.dragGhost,this.shadowUniforms);
    this.renderer.toneMappingExposure=L.exposure(0,1);
  }
  drawFactory(){
    this.styleWorkshop();
    const target=new THREE.Vector3(),distance=this.frameFactory(target,this.rocket.userData.height);
    this.camera.zoom=this.zoom;
    const pitch=Math.max(this.pitch,Math.asin(Math.max(-1,(-.6-target.y)/distance)));
    this.camera.position.copy(target).add(new THREE.Vector3(Math.sin(this.yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(this.yaw)*Math.cos(pitch)).multiplyScalar(distance));
    this.camera.near=.1;this.camera.far=500;this.camera.lookAt(target);this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
    this.hangar.frame(this.data.craft.service?Math.max(24,this.rocket.userData.height*1.85):distance,this.camera,this.assemblyPreview?.visible?this.assemblyPreview:this.rocket);
    this.rocket.visible=!this.assemblyPreview?.visible;
    const pixelsPerUnit=this.host.clientHeight*this.camera.zoom/(2*Math.tan(Math.PI/9)*distance);
    for(const rocket of [this.rocket,this.assemblyPreview])for(const mesh of rocket?.microDetails||[])mesh.visible=pixelsPerUnit>18&&this.quality<2;
    this.renderFrame();
  }
  updateRegionalSurface(wanted){
    if(surfaceUniforms.uRegionalSurfaceReady.value===1)return;
    if(!wanted){
      this.regionalRequest?.abort();this.regionalRequest=null;
      return;
    }
    if(this.regionalRequest)return;
    const request=new AbortController();
    this.regionalRequest=request;
    loadRegionalSurface(request.signal).then(()=>{if(!request.signal.aborted)this.draw();},()=>{}).finally(()=>{
      if(this.regionalRequest===request)this.regionalRequest=null;
    });
  }
  updateSunShadow(agl,eligible){
    const smooth=THREE.MathUtils.smoothstep,sun=this.planetSun,shadow=this.sunLight.shadow;
    const strength=eligible ? .82*smooth(sun.y,.16,.29)*(1-smooth(agl,230,520)) : 0;
    this.sunLight.castShadow=strength>0;
    const target=this.sunLight.target.position;
    if(!this.sunLight.castShadow){target.set(0,0,0);return;}
    shadow.intensity=strength;
    target.copy(this.rocket.position);
    const camera=shadow.camera,extent=THREE.MathUtils.lerp(.085,.17,smooth(agl,10,280));
    camera.left=camera.bottom=-extent;camera.right=camera.top=extent;
    camera.near=.01;camera.far=.27+(Math.max(0,agl)/1000+.18)/Math.max(.16,sun.y);
    camera.updateProjectionMatrix();
    this.sunLight.position.copy(target).addScaledVector(sun,.24);
  }
  renderFrame(space,f){
    if(this.solarCovered)return;
    try{this.drawRecovery(space,f);this.renderer.render(this.scene,this.camera);this.renderCount++;}catch(_){this.lost=true;this.onFault('render');}
  }
  draw(){
    if(this.probeActive)return;
    if(this.solarCovered){this.cameraDirty=false;return;}
    if(!this.data||!this.rocket||this.lost)return;this.cameraDirty=false;if(!this.flightReady){this.drawFactory();return;}const {flight:f,workshop}=this.data,space=isOrbitView(this.view),factory=workshop&&this.view==='factory',height=Math.max(.1,this.rocket.userData.height,f?.capsule?.detached&&this.lastChutePhase!=='stowed'?THREE.MathUtils.lerp(this.rocket.userData.height,16,THREE.MathUtils.smoothstep(this.chuteFrameAge??1.2,0,this.reducedMotion?.25:1.2)):0);
    this.data.watching?.update(this.data.mission);
    this.camera=space?this.orbitCamera:this.perspectiveCamera;
    // Zoom the entire workshop through the lens, keeping the eye and gallery fit fixed.
    this.perspectiveCamera.zoom=factory?this.zoom:1;
    this.rocket.userData.boosters.visible=Boolean(this.data.craft.boosters&&(!f||P.attached(f)));if(f?.boosters?.status==='jettisoned'&&!this.rocket.boosterBoundsRemoved){this.rocket.updateMatrixWorld(true);const inverse=this.rocket.matrixWorld.clone().invert(),bounds=new THREE.Box3();for(const part of this.rocket.userData.parts)if(part!==this.rocket.userData.boosters)bounds.union(new THREE.Box3().setFromObject(part).applyMatrix4(inverse));this.rocket.userData.partBounds=bounds;this.rocket.hullPoints=null;this.rocket.boosterBoundsRemoved=true;}
    const lunar=f?.lunar,moonLocal=Boolean(!space&&(lunar?.impact||lunar?.landingMission&&(f.capsule?.detached||(f.serviceOnly||this.data.watching?.id==='upper')&&f.moon.height<20000000)));
    const agl=f?S.clearance(f.state,f.t):0,altitude=f?Math.max(0,(f.orbit||O.elements(f.state)).height):0;
    const theta=f?Math.atan2(f.state[1],f.state[0]):0;
    const siteDistance=f&&lunar?P.R*Math.atan2(Math.hypot(f.state[1],f.state[2]),f.state[0]):Math.abs(theta)*P.R;
    const worldRotation=this.worldRotation=new THREE.Quaternion().setFromAxisAngle(viewAxis,space?0:theta);
    if(lunar&&space){
      const axes=f.sky.mapBasis.map(axis=>new THREE.Vector3(...axis));
      worldRotation.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...axes).transpose());
    }else if(lunar){
      const radial=worldVector(f.state);
      if(moonLocal)radial.addScaledVector(new THREE.Vector3(...f.sky.moon),-1000);
      radial.normalize();
      worldRotation.setFromUnitVectors(radial,upAxis);
      if(altitude>120000){
        // Keep deep-space follow anchored to the flight plane as Earth rotates below it.
        const east=radial.clone().cross(new THREE.Vector3(...(moonLocal?f.sky.moonNorth:f.sky.mapBasis[2]))).normalize();
        const north=east.clone().cross(radial);
        const frame=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(east,radial,north).transpose());
        worldRotation.slerp(frame,THREE.MathUtils.smoothstep(altitude,120000,500000));
      }
    }
    if(f&&!space&&altitude<120000)orientGroundSphere(this.earth.userData.nearGeometry,new THREE.Vector3(...S.direction(f.state)));
    this.earth.geometry=f&&!space&&altitude<120000?this.earth.userData.nearGeometry:this.earth.userData.farGeometry;
    const craterRadius=f?.status!=='impact'?0:lunar?.impact?M.impactRadius(lunar.impact.mass,lunar.impact.speed,true):
      !moonLocal&&!S.isWater(f.state,f.t)?M.impactRadius(P.mass(f),f.impactSpeed):0;
    const separation=this.data.watching||f?.join?null:this.separation,blend=separation?THREE.MathUtils.smoothstep(separation.visualAge,0,.6):1,displayHeight=separation?THREE.MathUtils.lerp(separation.height,height,blend):height;
    const localOpacity=(1-THREE.MathUtils.smoothstep(altitude,20000,60000))*(1-THREE.MathUtils.smoothstep(siteDistance,300000,600000)),local=Boolean(f&&!space&&localOpacity>0);
    this.environmentOpacity=localOpacity;this.planetOpacity.value=space?1:1-localOpacity;
    if(factory||!f&&!space)this.styleWorkshop();else this.scene.background=null;
    this.hangar.visible=factory;this.studio.visible=local;this.landscape.visible=local;this.earth.visible=space||Boolean(f&&!factory);// The back faces of the 80 km shell cover the entire sky from inside.
    // Let the sky shader handle that region. Only fade in the external limb
    // once the eye has cleared the shell, independent of cloud/terrain fades.
    const limb=space?1:THREE.MathUtils.smoothstep(altitude,81000,155000);
    this.halo.material.uniforms.uOpacity.value=limb;
    this.halo.visible=this.earth.visible&&limb>0;
    Object.values(this.lines).forEach(l=>l.visible=space);
    fadeEnvironment(this.studio,factory||!f?1:localOpacity);fadeEnvironment(this.landscape,localOpacity);
    // The globe is the only ground surface; geography stays fixed while small nearby props fade with altitude.
    this.earth.renderOrder=-2;this.earth.material.depthWrite=false;
    const sky=space?1:THREE.MathUtils.smoothstep(altitude,0,120000);this.skyFraction=sky;
    this.sky.visible=!(factory||!f&&!space);this.sky.material.uniforms.uSpace.value=sky;
    const target=new THREE.Vector3();let distance,rocketRadius=0;
    if(space){
      this.earth.position.set(0,0,0);this.earth.scale.setScalar(3);this.halo.position.copy(this.earth.position);this.halo.scale.setScalar(3.045);
      this.rocket.position.set(f?f.state[1]*3/P.R:0,f?f.state[0]*3/P.R:3,lunar?f.state[2]*3/P.R:0).applyQuaternion(worldRotation);this.rocket.rotation.z=f?-f.attitude:0;
      if(lunar)this.updateLunarPaths(f);
      distance=this.frameOrbit(f,target);
      this.rocket.scale.setScalar(24/(Math.max(displayHeight,P.serviceSpec(f?.service?.key)?.span||0)*this.orbitFrame.pixelsPerUnit));
    }
    else if(factory||!f)distance=this.frameFactory(target,height);
    else{
      // Leave depth clearance for Float32 rounding at planetary scale.
      const r=Math.hypot(...f.state.slice(0,3));this.earth.position.set(0,-r/1000,0);this.earth.scale.setScalar((P.R-5)/1000);this.halo.position.copy(this.earth.position);this.halo.scale.setScalar((P.R+80000)/1000);
      if(moonLocal){
        this.earth.position.copy(worldVector(f.state)).applyQuaternion(worldRotation).multiplyScalar(-.001);
        this.halo.position.copy(this.earth.position);
      }
      const size=this.rocket.userData.partBounds.getSize(new THREE.Vector3()),width=Math.max(size.x,size.z,(P.feeding(f)||f.serviceOnly)?P.services[f.service.key].span:0,f.capsule?.detached&&this.lastChutePhase!=='stowed'?14:0);
      if(this.cameraLock)rocketRadius=Math.hypot(width,size.y,size.z)*.0005;
      // Leave room for the departing stage, then ease back to the active craft.
      const tail=this.autoFrame&&!this.cameraLock?Math.min(1,Math.max(0,((this.data.mission?.separationUntil||f.separationUntil||0)-f.t)/2)):0;
      const padFrame=!this.cameraLock&&!moonLocal&&!f.capsule?.detached&&siteDistance<80;
      const fill=padFrame?.36+.085*(1-THREE.MathUtils.smoothstep(agl,10,110)):.36;
      const framing=.001/(2*Math.tan(Math.PI/9)*fill);
      const goal=Math.max(.025,displayHeight*framing,width*framing/this.camera.aspect,
        craterRadius*.0048/Math.min(1,this.camera.aspect))*(1+tail*.7);
      if(!this.followFrame||this.followFrame.aspect!==this.camera.aspect)this.followFrame={distance:goal,goal,aspect:this.camera.aspect};
      if(craterRadius)this.followFrame.impactAge??=0;
      else delete this.followFrame.impactAge;
      this.followFrame.goal=goal;distance=this.followFrame.distance;
      if(f.service?.wing>0)distance=Math.max(distance,width*framing/this.camera.aspect*.86);
      this.rocket.scale.setScalar(.001);this.rocket.position.set(0,0,0);this.rocket.rotation.z=theta-f.attitude;
      for(const environment of [this.studio,this.landscape,this.relief]){environment.scale.setScalar(.001);environment.position.set(-P.R*Math.sin(theta)/1000,(P.R*Math.cos(theta)-r)/1000,0);environment.rotation.set(0,0,theta,'ZYX');}
      if(lunar){
        const pad=new THREE.Vector3(0,P.R/1000,0).applyQuaternion(worldRotation).add(this.earth.position);
        for(const environment of [this.studio,this.landscape,this.relief]){
          environment.position.copy(pad);
          environment.quaternion.copy(worldRotation);
        }
      }
    }
    if(lunar)lunarPose(this.rocket,f,worldRotation);
    else if(f)this.rocket.rotation.set(0,0,(space?0:theta)-f.attitude);
    if(space||factory||!f)this.followFrame=null;
    if(f&&!factory&&!space&&agl<500){const blend=1-THREE.MathUtils.smoothstep(agl,200,500),minimum=hullMinimum(this.rocket,this.rocket.rotation.z);let offset=-minimum*this.rocket.scale.y*blend+Math.max(0,-agl)/1000;if(agl<10&&!lunar){const key=[f.t,f.attitude,this.rocket.scale.y].join(',');if(this.rocket.contactKey!==key){this.rocket.contactKey=key;this.rocket.contactOffset=(Math.max(0,agl)-hullClearance(this.rocket,f,this.rocket.rotation.z))/1000;}offset=this.rocket.contactOffset;}this.rocket.position.y+=offset;}
    const landingTarget=f?.status==='landed'&&!space?this.rocket.userData.partBounds.getCenter(new THREE.Vector3()).multiplyScalar(this.rocket.scale.y).applyQuaternion(this.rocket.quaternion).add(this.rocket.position):null;
    for(const source of surfaceUniforms.uSplashdown.value)source.w=0;
    this.flightOrigin=this.rocket.position.clone();if(!lunar)this.drawLandingPose(this.rocket,f,space,true);
    const legs=this.rocket.userData.lunarLegs,contact=lunar?.touchdown;
    if(contact!==this.lunarContact){
      this.lunarContact=contact;
      this.lunarContactAge=0;
    }
    if(legs){
      const settling=contact?.feet&&!lunar.impact;
      let travel=0;
      if(settling&&moonLocal){
        const progress=Math.min(1,this.lunarContactAge/.55);
        const maximum=THREE.MathUtils.clamp(-contact.vertical*.16,.025,.55);
        const rest=lunar.outcome==='moon-hard-landing'?.23:.08;
        travel=maximum*(this.reducedMotion?rest:rest*progress+Math.sin(Math.PI*progress)**2*(1-rest));
        const suspensionAxis=upAxis.clone().applyQuaternion(this.rocket.quaternion);
        this.rocket.position.addScaledVector(suspensionAxis,-travel*.001);
      }
      const normalFactor=settling?Math.max(.5,Math.cos(contact.tilt*Math.PI/180)):1;
      legs.forEach((compress,i)=>compress(settling?Math.max(0,travel-Math.max(0,contact.feet[i])/normalFactor):0));
    }
    if(separation)this.rocket.position.addScaledVector(new THREE.Vector3(Math.sin(separation.attitude-(space?0:theta)),Math.cos(separation.attitude-(space?0:theta)),0),separation.join*(1-blend)*this.rocket.scale.y);
    if(f&&!factory&&!space){
      this.rocket.userData.partBounds.getCenter(target);
      if(f.releasedService&&this.podBlend<1)target.y-=(P.services[f.releasedService.key].height/2)*(1-THREE.MathUtils.smoothstep(this.podBlend,0,1));
      // Blend from the complete body centre without following the falling stage.
      if(!this.cameraLock&&separation&&blend<1){const initial=separation.body.userData.partBounds.getCenter(new THREE.Vector3());initial.y-=separation.join;target.lerp(initial,1-blend);}
      target.multiplyScalar(this.rocket.scale.y).applyQuaternion(this.rocket.quaternion).add(this.rocket.position);
      if(!this.cameraLock&&craterRadius)target.lerp(new THREE.Vector3(),THREE.MathUtils.smoothstep(this.followFrame.impactAge,0,.85));
      if(!this.cameraLock&&landingTarget)target.copy(landingTarget);
      if(this.view==='follow'&&!this.cameraLock&&!f.separated&&!f.capsule?.detached&&f.t<8&&siteDistance<80){
        // Reserve room above the rocket even when the player zooms in near the pad.
        const halfFrame=distance*Math.tan(Math.PI/9)/this.zoom;
        const headroom=Math.min(halfFrame*.4,halfFrame*.88-displayHeight*.00055);
        if(headroom>0){
          const release=THREE.MathUtils.smoothstep;
          const padWeight=(1-release(agl,7,52))*(1-release(f.t,6,8))*(1-release(siteDistance,45,80));
          target.y-=headroom*Math.tanh(Math.max(0,agl)*.001/headroom)*padWeight;
        }
      }
    }
    this.earth.rotation.set(0,.7,space?0:theta);if(lunar)this.earth.quaternion.copy(worldRotation).multiply(new THREE.Quaternion().setFromAxisAngle(upAxis,.7));
    this.clouds.position.copy(this.earth.position);this.clouds.scale.copy(this.earth.scale).multiplyScalar(1.0018);this.clouds.rotation.copy(this.earth.rotation);
    const {mission,skyStart,skyData}=this.data;
    this.skyUtc=mission?(lunar?RocketLunar.flightUtc(f):skyStart+mission.t*1000):null;
    const skyFrame=!factory&&f?(lunar?RocketLunar.skyFrame(f):Sky.at(skyData,this.skyUtc)):null;
    this.planetSun.fromArray(skyFrame?.sun||L.fixedSun).normalize();
    const worldSun=this.planetSun.toArray();
    this.planetSun.applyQuaternion(worldRotation);
    const moonSun=lunar?new THREE.Vector3(...skyFrame.sun).sub(new THREE.Vector3(...skyFrame.moon)).normalize():null;
    const moonRelative=moonLocal?[1,0,2].map((index,i)=>f.state[i]-skyFrame.moon[index]*1000):null;
    this.lighting=moonLocal?L.solar(moonRelative,moonSun.toArray(),RocketLunar.MOON_RADIUS):
      f?L.solar(f.state,worldSun):{daylight:1,sunlight:1,elevation:1};
    const daylight=factory||!f?1:this.lighting.daylight;this.sky.material.uniforms.uDaylight.value=daylight;this.sky.material.uniforms.uElevation.value=this.lighting.elevation;this.shadowUniforms.uShadowEnabled.value=Number(Boolean(f&&!factory));this.shadowUniforms.uShadowPlanetRadius.value=space?3:P.R/1000;shadeBody(this.studio,this.shadowUniforms);shadeBody(this.landscape,this.shadowUniforms);shadeBody(this.relief,this.shadowUniforms);shadeBody(this.contactGround.rocks,this.shadowUniforms);
    this.shadeVehicle(this.rocket,f,this.lighting.sunlight);
    if(this.serviceDrop)this.shadeVehicle(this.serviceDrop,mission.releasedService,this.lighting.sunlight);
    if(this.otherRocket&&this.data.other)this.shadeVehicle(this.otherRocket,this.data.other,L.solar(this.data.other.state,worldSun).sunlight);
    this.oceanDepth.geometry=this.earth.geometry;this.oceanDepth.position.copy(this.earth.position);this.oceanDepth.rotation.copy(this.earth.rotation);this.oceanDepth.scale.copy(this.earth.scale);this.oceanDepth.visible=this.earth.visible;
    this.sunLight.position.copy(factory||!f?new THREE.Vector3(30,40,40):this.planetSun);
    const atmosphere=1-THREE.MathUtils.smoothstep(altitude,0,65000);
    this.shadowUniforms.uNightSkyFill.value=f&&!factory&&!space?atmosphere:0;
    for(const [body,flight] of [[this.rocket,f],[this.otherRocket,this.data.other]]){
      if(!body?.userData.eyeLight)continue;
      const {eyeLight,eyeEffects:{halo,beam}}=body.userData;
      const light=flight&&body===this.otherRocket?L.solar(flight.state,worldSun):this.lighting;
      const level=flight&&!factory?1-Math.max(light.daylight,light.sunlight):0;
      const height=flight&&flight!==f?Math.hypot(...flight.state.slice(0,3))-P.R:altitude;
      const beamLevel=level*Math.sqrt(M.atmosphere(height)/1.225);
      eyeLight.emissiveIntensity=5.6*level;
      halo.material.uniforms.level.value=level;
      beam.material.uniforms.level.value=beamLevel;
      halo.visible=level>.01;
      beam.visible=beamLevel>.01;
    }
    const lowSun=f&&!factory?atmosphere*(1-THREE.MathUtils.smoothstep(this.lighting.elevation,-.04,.35)):0;
    this.sunLight.color.setRGB(1,.96-.16*lowSun,.86-.27*lowSun);
    this.sunLight.intensity=factory||!f?2.4:1.95;
    this.ambient.intensity=moonLocal?THREE.MathUtils.lerp(.16,.72,daylight):
      factory||!f?1.65:THREE.MathUtils.lerp(.72,THREE.MathUtils.lerp(.15,1.18,daylight),atmosphere);
    this.ambient.position.copy(space?this.rocket.position:new THREE.Vector3(0,1,0));
    this.fillLight.intensity=factory||!f ? .6 : lunar?.entry ? .32*(1-daylight) : 0;
    this.renderer.toneMappingExposure=L.exposure(altitude,daylight);
    const airLight=f&&!factory&&!space?atmosphere*daylight:0;
    surfaceUniforms.uLowMist.value=f&&!factory&&!space?
      .83*(1-THREE.MathUtils.smoothstep(agl,40,700))+.17*(1-THREE.MathUtils.smoothstep(agl,600,5200)):0;
    const blades=local?daylight*(1-THREE.MathUtils.smoothstep(Math.hypot(agl,siteDistance),50,185)):0;
    this.landscape.meadow.update(blades,this.quality,surfaceUniforms.uSurfaceTime.value);
    this.ambient.intensity+=airLight*.65;
    this.fillLight.intensity+=airLight*.72;
    this.sunLight.intensity+=airLight*.48;
    surfaceUniforms.uAerialDensity.value=f&&!space&&!factory?atmosphere:0;
    if(factory||!f){this.studio.scale.setScalar(1);this.studio.position.set(0,0,0);this.studio.quaternion.identity();}
    this.globalTerrain.position.copy(this.earth.position);this.globalTerrain.scale.copy(this.earth.scale);this.globalTerrain.rotation.copy(this.earth.rotation);this.globalTerrain.rotateY(-.7);this.globalTerrain.updateMatrixWorld(true);surfaceUniforms.uSurfaceRotation.value.setFromMatrix4(this.globalTerrain.matrixWorld).multiplyScalar(1/this.globalTerrain.scale.x);surfaceUniforms.uSurfaceDetail.value=[1,.55,0][this.quality];
    // Keep model scale and staging independent of the user camera distance.
    const cameraYaw=this.yaw;
    let cameraPitch=this.pitch;
    if(f&&this.view==='follow'&&!this.followManual){
      // Bring the horizon into the launch composition, easing back on ascent.
      if(!moonLocal&&this.pitch===.18)cameraPitch-=.255*(1-THREE.MathUtils.smoothstep(agl,12,680));
      const earthRadius=moonLocal?Math.asin(RocketLunar.MOON_RADIUS/(RocketLunar.MOON_RADIUS+Math.max(0,f.moon.height))):Math.asin(P.R/(P.R+altitude));
      // Frame the lunar horizon above the lander in low orbit, including
      // on the night side. Ease back to the landing angle near the surface.
      const limb=THREE.MathUtils.degToRad(moonLocal?7:-7);
      cameraPitch=Math.min(followPitchLimit,Math.max(cameraPitch,Math.PI/2-earthRadius+limb));
    }
    if(this.view==='follow'){
      // Track both surfaces throughout transfer. A change in the active map or
      // gravity reference must not switch the gesture at a particular height.
      const moonHeight=f?.moon?.surface?.height??f?.moon?.height??Infinity;
      this.followFreedom=Math.min(THREE.MathUtils.smootherstep(agl,25000,80000),
        THREE.MathUtils.smootherstep(moonHeight,5000,20000));
      if(craterRadius&&this.followFrame&&!this.followManual&&!this.cameraLock)
        cameraPitch=THREE.MathUtils.lerp(cameraPitch,Math.max(.59,cameraPitch),THREE.MathUtils.smoothstep(this.followFrame.impactAge,0,.85));
      this.followPitch=cameraPitch;
      const reset=this.cameraReturn;
      if(reset){
        const {start,angles,progress:t}=reset;
        if(reset.locked){
          this.orbitOrientation.slerpQuaternions(start,orbitAttitude(cameraYaw,cameraPitch),t);
          target.lerp(reset.locked.target,1-t);
          distance=THREE.MathUtils.lerp(reset.locked.distance*reset.zoom,distance,t);
        }else{
          // Independent pitch/yaw keeps the horizon level even on a half turn.
          const delta=cameraYaw-angles.yaw;
          const yaw=angles.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*t;
          // Choose the short route once, even if the default follows a moving horizon.
          reset.pitchTurns??=Math.round((angles.pitch-cameraPitch)/(2*Math.PI));
          this.orbitOrientation.copy(orbitAttitude(yaw,THREE.MathUtils.lerp(angles.pitch,cameraPitch+reset.pitchTurns*2*Math.PI,t),angles.roll*(1-t)));
        }
      }
    }
    if(!space&&!factory)distance/=this.zoom;
    const moonRadius=lunar?RocketLunar.MOON_RADIUS*(space?3/P.R:.001):0;
    this.moonTarget=skyFrame?new THREE.Vector3(...skyFrame.moon).applyQuaternion(worldRotation)
      .multiplyScalar(space?3000/P.R:1).add(this.earth.position):null;
    const moonPosition=lunar?this.moonTarget:null;
    let moonBasis=null;
    if(moonLocal&&f.moon.height<4000){
      const prime=this.earth.position.clone().sub(moonPosition).normalize();
      const north=new THREE.Vector3(...skyFrame.moonNorth).applyQuaternion(worldRotation);
      const east=prime.clone().cross(north).normalize();
      moonBasis=[prime,east.clone().cross(prime),east];
    }
    const landingSite=moonBasis&&lunar.handoff==='auto'&&f.status==='flying'?lunar.auto.site:null;
    if(landingSite){
      if(!this.lunarLandingMarker){
        const ring=new THREE.RingGeometry(.0048,.005,64).rotateX(-Math.PI/2);
        const material=new THREE.MeshBasicMaterial({color:'#81e9ed',transparent:true,opacity:.82,depthWrite:false,toneMapped:false});
        this.lunarLandingMarker=new THREE.Mesh(ring,material);
        this.lunarLandingMarker.name='lunar-landing-target';
        this.scene.add(this.lunarLandingMarker);
      }
      const marker=this.lunarLandingMarker,up=new THREE.Vector3();
      moonBasis.forEach((axis,i)=>up.addScaledVector(axis,landingSite.point[i]));
      marker.position.copy(moonPosition).addScaledVector(up,moonRadius+(landingSite.elevation+.12)*.001);
      marker.quaternion.setFromUnitVectors(upAxis,up);
      marker.material.opacity=.64*THREE.MathUtils.smoothstep(f.moon.surface.height,9,32);
      marker.visible=marker.material.opacity>0;
      if(!this.lunarSurveyLight){
        this.lunarSurveyLight=new THREE.SpotLight('#e9efff',.009,.15,.64,.8);
        this.scene.add(this.lunarSurveyLight,this.lunarSurveyLight.target);
      }
      const light=this.lunarSurveyLight;
      light.position.copy(this.rocket.position).addScaledVector(up,.002);
      light.target.position.copy(light.position).addScaledVector(up,-.1);
      light.intensity=.009*(1-daylight);
      light.visible=light.intensity>.00005;
    }else if(this.lunarLandingMarker){
      this.lunarLandingMarker.visible=false;
      this.lunarSurveyLight.visible=false;
    }
    const lockedBody=!f?null:this.cameraLock==='earth'?this.earth.position:this.cameraLock==='moon'?this.moonTarget:
      this.cameraLock==='sun'&&skyFrame?new THREE.Vector3(...skyFrame.sun).applyQuaternion(worldRotation).add(this.earth.position):null;
    const positionCamera=(pitch,yaw=cameraYaw)=>this.camera.position.copy(target).add(new THREE.Vector3(Math.sin(yaw)*Math.cos(pitch)*distance,Math.sin(pitch)*distance,Math.cos(yaw)*Math.cos(pitch)*distance));
    const orientation=this.orbitOrientation??orbitAttitude(cameraYaw,cameraPitch);
    this.camera.up.copy(upAxis).applyQuaternion(orientation);
    if(lockedBody)distance=this.placeLockedCamera(target,lockedBody,distance,rocketRadius,worldRotation,skyFrame,lunar?f.sky.mapBasis:null);
    else this.camera.position.copy(viewAxis).applyQuaternion(orientation).multiplyScalar(distance).add(target);
    let cameraClearance=Infinity;
    if(this.view!=='follow'||this.followFreedom>0||this.camera.up.y>=0)this.recoverOverhead=false;
    if(!space){
      const inverse=this.globalTerrain.matrixWorld.clone().invert(),point=new THREE.Vector3(),margin=factory||!f?.2:.002;
      const clearance=()=>{
        if(moonLocal&&moonPosition){
          point.copy(this.camera.position).sub(moonPosition);
          const h=moonBasis?RocketCelestial.moonTerrain(...RocketCelestial.moonMap(moonBasis.map(axis=>point.dot(axis))))*.001:0;
          return point.length()-moonRadius-h;
        }
        if(factory||!f)return this.camera.position.y+.8;
        point.copy(this.camera.position).applyMatrix4(inverse);
        const radius=point.length();point.divideScalar(radius);
        return (radius*(P.R-5)-P.R-S.heightAt(point.x,point.y,point.z))/1000;
      };
      cameraClearance=clearance();
      if(cameraClearance<margin){
        // Orbit around the same point on the craft. Translating the target with
        // the eye would push the entire rocket out of frame on an upward drag.
        const eye=this.camera.position.clone().sub(target);
        const yaw=Math.atan2(eye.x,eye.z);
        let low=Math.atan2(eye.y,Math.hypot(eye.x,eye.z)),high=Math.PI/2;
        for(let i=0;i<14;i++){
          const pitch=(low+high)/2;
          positionCamera(pitch,yaw);
          if(clearance()<margin)low=pitch;else high=pitch;
        }
        positionCamera(high,yaw);
        cameraClearance=clearance();
        if(!lockedBody&&this.view==='follow'&&this.followManual&&this.orbitOrientation){
          // Start the next gesture at the visible angle, including reversals.
          const {pitch,roll}=followAngles(this.orbitOrientation);
          this.recoverOverhead=Math.abs(pitch)>Math.PI/2;
          this.orbitOrientation.copy(this.recoverOverhead?
            orbitAttitude(yaw+Math.PI,Math.PI-high,roll):orbitAttitude(yaw,high,roll));
          this.camera.up.copy(upAxis).applyQuaternion(this.orbitOrientation);
        }
      }
    }
    this.camera.near=space?.05:factory||!f?.1:Math.max(.0001,Math.min(distance*.05,cameraClearance*.25));
    this.camera.far=space?Math.max(150,distance*4):factory||!f?500:Math.max(20000,this.camera.position.distanceTo(this.earth.position)+this.halo.scale.x);
    if(moonPosition)this.camera.far=Math.max(this.camera.far,this.camera.position.distanceTo(moonPosition)+moonRadius+1);
    this.camera.lookAt(target);
    if(lockedBody)this.lockedFrame={target:target.clone(),distance};
    // At metre-to-planet distances the Float32 perspective coefficient can
    // round past -1 and clip entire faces before logarithmic depth runs.
    // Project with a distant finite plane (rounds to -1 on the GPU). Keep
    // the real range for log depth, sky scale and scene distance checks.
    const far=this.camera.far;
    if(this.camera.isPerspectiveCamera&&far>this.camera.near*1e6){
      this.camera.far=Math.max(far,this.camera.near*2**26);
    }
    this.camera.updateProjectionMatrix();
    this.camera.far=far;
    this.camera.updateMatrixWorld();
    const tanHalfFov=Math.tan(THREE.MathUtils.degToRad(this.perspectiveCamera.fov)/2)/this.perspectiveCamera.zoom;
    if(moonPosition){
      if(!this.moonGlobe){this.moonGlobe=createLunarGlobe();this.scene.add(this.moonGlobe);}
      const moonDepth=Math.max(moonRadius,this.camera.position.distanceTo(moonPosition));
      this.moonGlobe.userData.update({position:moonPosition,radius:moonRadius,earth:this.earth.position,
        north:new THREE.Vector3(...skyFrame.moonNorth).applyQuaternion(worldRotation),
        sun:moonSun.applyQuaternion(worldRotation),
        camera:this.camera,pixels:space?2*moonRadius*this.orbitFrame.pixelsPerUnit:
        moonRadius*this.host.clientHeight/(tanHalfFov*moonDepth),moonAltitude:f.moon.height,refresh:()=>this.draw()});
    }else if(this.moonGlobe)this.moonGlobe.visible=false;
    // Cross the same layer as skyCover, using the camera height in both views.
    const eyeRadius=this.camera.position.distanceTo(this.earth.position)/(P.R/1000);
    const highClouds=space?1:THREE.MathUtils.smoothstep(eyeRadius,1.0018,1.00225);
    this.clouds.visible=this.earth.visible&&highClouds>0;
    this.clouds.material.uniforms.uOpacity.value=highClouds;
    if(moonBasis){
      if(!this.moonGround){
        this.moonGround=createLunarGround(this.moonGlobe);
        this.scene.add(this.moonGround);
      }
      const up=new THREE.Vector3(...moonBasis.map(axis=>-moonPosition.dot(axis))).normalize();
      const debris=lunar.serviceImpact;
      const nearCrater=debris&&new THREE.Vector3(...debris.point).distanceTo(up)*RocketLunar.MOON_RADIUS<35;
      this.moonGround.userData.update(up,moonBasis,moonPosition,Math.max(0,f.moon.height),lunar.impact||(nearCrater?debris:null));
      this.moonGround.visible=true;
      const foot=this.rocket.position;
      this.moonGround.userData.contact.value.set(foot.x,foot.y,foot.z,lunar.impact?0:1-THREE.MathUtils.smoothstep(f.moon.height,0,9));
      shadeBody(this.moonGround,this.shadowUniforms,this.lighting.sunlight);
      if(!this.lunarEffects){
        this.lunarEffects=createLunarEffects();
        this.scene.add(this.lunarEffects);
      }
      const radial=this.moonGround.position.clone().sub(moonPosition).normalize();
      this.moonGlobe.userData.terrainCut.value.set(radial.x,radial.y,radial.z,Math.cos(61000/RocketLunar.MOON_RADIUS));
      // Skip the 512×256 globe only when the entire view falls within the
      // landing patch. Leave a margin for curvature, relief and recentering.
      const eye=this.camera.position.clone().sub(this.moonGround.position);
      const normalHeight=eye.dot(radial);
      const slant=eye.addScaledVector(radial,-normalHeight).length();
      const tilt=this.camera.getWorldDirection(eye).angleTo(radial.negate());
      const cone=tilt+Math.atan(tanHalfFov*Math.hypot(1,this.camera.aspect));
      this.moonGlobe.material.visible=cone>=Math.PI/2||slant+(Math.abs(normalHeight)+1.2)*Math.tan(cone)>55;
      if(!this.moonGlobe.material.visible){
        // The landing patch also obscures the Earth in a downward view.
        this.earth.visible=this.clouds.visible=this.halo.visible=this.oceanDepth.visible=false;
      }
    }else{
      if(this.moonGround)this.moonGround.visible=false;
      if(this.moonGlobe){
        this.moonGlobe.userData.terrainCut.value.w=2;
        this.moonGlobe.material.visible=true;
      }
    }
    this.lunarEffects?.update(f,moonBasis,moonPosition,this.rocket,this.reducedMotion,this.quality);
    this.sky.material.uniforms.uSolarArt.value=lunar&&!this.reducedMotion?1:0;
    this.drawSky(skyFrame,space,worldRotation);
    if(moonLocal)this.sunLight.intensity*=eclipse.value;
    const pixelsPerUnit=space?this.orbitFrame.pixelsPerUnit:this.host.clientHeight/(2*tanHalfFov*distance);
    const detailPixels=pixelsPerUnit*(space?this.camera.position.distanceTo(this.earth.position):distance);
    if(space){
      for(const line of Object.values(this.lines))if(line.material.isLineDashedMaterial){line.material.dashSize=5/pixelsPerUnit;line.material.gapSize=3/pixelsPerUnit;}
    }
    const padDetails=Boolean(local&&!factory&&pixelsPerUnit*.001>.02),groundDetails=padDetails&&this.quality<2;
    if(factory)this.hangar.frame(this.data.craft.service?Math.max(24,this.rocket.userData.height*1.85):distance,this.camera,this.assemblyPreview?.visible?this.assemblyPreview:this.rocket);
    for(const mesh of this.studio.nearDetails)mesh.visible=factory||!f||padDetails;
    for(const mesh of this.landscape.nearDetails)mesh.visible=groundDetails;
    const weather=this.landscape.weather;
    weather.visible=Boolean(f&&!space&&!factory&&altitude<58000);
    if(weather.visible)weather.update(theta,this.globalTerrain,daylight,altitude);
    for(const rocket of [this.rocket,this.assemblyPreview])for(const mesh of rocket?.microDetails||[])mesh.visible=pixelsPerUnit*this.rocket.scale.y>18&&this.quality<2;
    this.studio.launchFixtures.visible=padDetails;this.studio.apron.visible=!factory;this.studio.flameTrench.visible=this.studio.trenchGrates.visible=padDetails;if(!f?.separated)this.studio.launchTower.scale.y=Math.max(.3,height/26);this.siteSurface.uLaunchCut.value=Number(padDetails&&localOpacity>=.999);
    const atPad=Boolean(f&&this.data.live&&!factory&&['pad','flying'].includes(f.status)&&siteDistance<80&&agl<70);
    const thrust=f?M.thrust(f):0,emitting=atPad?Math.min(1.65,thrust/600000)*(1-THREE.MathUtils.smoothstep(agl,16,70)):0;
    const exhaustNearPad=local&&siteDistance<2500&&agl<650?thrust:0;
    this.updateLaunchLights(padDetails,L.solar([P.R,0,0],worldSun).daylight,exhaustNearPad,agl);
    this.airExhaust=local&&this.data.live?THREE.MathUtils.smoothstep(agl,28,55)*(1-THREE.MathUtils.smoothstep(altitude,15000,32000)):0;
    if(!this.launchEffects&&(emitting||this.airExhaust&&(thrust>0||this.data.other&&M.coreThrust(this.data.other)>0))){
      this.launchEffects=createLaunchEffects();this.studio.add(this.launchEffects);shadeBody(this.launchEffects,this.shadowUniforms);
    }
    if(emitting&&!this.launchStarted){this.launchStarted=true;this.effectClock=performance.now();}
    if(this.launchEffects){
      this.launchEffects.emitting=emitting;
      this.launchEffects.padScale=THREE.MathUtils.clamp(height/30,.7,1.8);
      this.launchEffects.begin(this.airExhaust>0);
    }
    const arm=Math.min(1,this.launchArmAge/(this.reducedMotion?.25:1.1));this.studio.serviceArms.rotation.y=Math.PI/2*(1-(1-arm)**3);
    this.relief.updateDetail(this.camera,detailPixels,this.quality,Boolean(f&&!factory&&!space));
    const halfDiagonal=Math.atan(tanHalfFov*Math.hypot(1,this.perspectiveCamera.aspect));
    const groundInView=!lockedBody||this.camera.getWorldDirection(new THREE.Vector3()).y<Math.sin(halfDiagonal);
    this.updateRegionalSurface(Boolean(f&&!space&&this.relief.visible&&groundInView));
    // Flight uses the startup terrain so camera changes cannot fetch detail tiles.
    this.globalTerrain.updateDetail(this.camera,detailPixels,this.quality,this.earth.visible,this.relief.visible&&this.relief.userData.opacity>=.999,false);
    const primary=this.data.mission;
    const debris=primary?.releasedService;
    if(!primary?.lunar&&debris?.status==='impact'){
      this.contactGround.recordCrater('service',debris,debris.dry+debris.fuel);
      if(this.lastDropStatus==='flying')this.impacts.emit(debris.state,debris.t,.009);
    }
    this.lastDropStatus=debris?.status;
    for(const [id,body] of [['main',primary],['upper',primary?.upperStage],['lower',primary?.lowerStage]]){
      if(body?.status==='impact'&&(!body.lunar||body.lunar.outcome==='earth-impact'))
        this.contactGround.recordCrater(id,body,P.mass(body));
    }
    this.contactGround.position.copy(this.globalTerrain.position);this.contactGround.rotation.copy(this.globalTerrain.rotation);this.contactGround.scale.copy(this.globalTerrain.scale).multiplyScalar(space?1:P.R/(P.R-5));this.contactGround.update(f,Boolean(f&&!factory&&!space),this.quality);this.contactGround.updateMatrixWorld(true);if(groundDetails)this.landscape.updateGround(this.contactGround,this.relief);this.forest.update(f,this.camera,detailPixels,this.quality,Boolean(f&&!factory&&!space));shadeBody(this.forest,this.shadowUniforms);
    this.updateSunShadow(agl,Boolean(f&&this.contactGround.visible&&this.quality<2));
    this.starOcclusion.uPlanetRadius.value=this.earth.visible?this.earth.scale.x:0;
    const starWeight=THREE.MathUtils.lerp(.52*(1-daylight),1,sky);
    this.stars.visible=Boolean((f||space)&&!factory&&starWeight>.001);
    this.stars.material.opacity=starWeight;this.stars.material.depthWrite=false;this.stars.position.copy(this.camera.position);this.stars.scale.setScalar(this.camera.far/140);
    this.rocket.visible=(!space||Boolean(f))&&!this.assemblyPreview?.visible;
    if(this.assemblyPreview?.visible){this.assemblyPreview.position.copy(this.rocket.position);this.assemblyPreview.quaternion.copy(this.rocket.quaternion);this.assemblyPreview.scale.copy(this.rocket.scale);}
    for(const flame of this.rocket.userData.boosterFlames){
      flame.visible=Boolean(f&&P.burning(f));
      if(flame.visible)this.drawBoosterJet(flame,altitude,f.t,f);
    }
    this.drawEngine(this.rocket,f);
    this.drawEffects(f,space,theta,worldSun);
    if(this.serviceDrop){
      const obj=this.serviceDrop,body=this.data.mission?.releasedService;
      obj.visible=!!f&&body?.status==='flying'&&!f.serviceOnly;
      if(obj.visible){
        const offset=worldVector(body.state).sub(worldVector(f.state));
        if(f.lunar){offset.applyQuaternion(worldRotation);lunarPose(obj,body,worldRotation);}
        else{offset.applyAxisAngle(new THREE.Vector3(0,0,1),space?0:theta);obj.rotation.z=(space?0:theta)-body.attitude;}
        obj.position.copy(this.rocket.position).addScaledVector(offset,space?3/P.R:.001);
        obj.scale.setScalar(space?16/(P.services[body.key].span*this.orbitFrame.pixelsPerUnit):.001);
        if(space&&offset.length()*3/P.R*this.orbitFrame.pixelsPerUnit<20)obj.visible=false;
      }
    }
    this.contactGround.syncCraters();
    if(this.pendingImpact){this.impacts.emit(f.state,f.t,Math.max(.015,displayHeight*this.rocket.scale.y*.8));this.pendingImpact=false;this.effectClock=performance.now();}
    if(this.pendingBurnup){this.impacts.emit(f.state,f.t,this.rocket.scale.y*this.rocket.userData.height*.7,this.rocket);this.pendingBurnup=false;this.effectClock=performance.now();}
    this.impacts.update(this.contactGround.visible?this.contactGround:this.globalTerrain,this.reducedMotion);
    // An unrelated stage's explosion must never bring the destroyed craft back.
    if(f?.status==='impact'&&lunar?.outcome!=='moon-hard-landing')this.rocket.visible=false;
    const surfaceVelocity=moonLocal&&f.moon.surface?.velocity;
    const speed=surfaceVelocity?Math.hypot(...surfaceVelocity):f?(f.orbit?.speed??Math.hypot(f.state[3],f.state[4])):0;
    const force=f?M.thrust(f):0;
    this.velocityArrow.visible=Boolean(f?.status==='flying'&&speed>.1);
    this.thrustArrow.visible=force>0;
    if(f){
      const theta=space?0:Math.atan2(f.state[1],f.state[0]),o=f.orbit||O.elements(f.state),center=this.rocket.localToWorld(new THREE.Vector3(0,height*.5,0)),axis=new THREE.Vector3(0,1,0).applyQuaternion(this.rocket.quaternion),forward=this.camera.getWorldDirection(new THREE.Vector3()),depth=center.clone().sub(this.camera.position).dot(forward),pixelWorld=space?1/pixelsPerUnit:2*depth*tanHalfFov/this.host.clientHeight,reference=pixelWorld*Math.min(90,this.host.clientHeight*.18,this.host.clientWidth*.25)*(space?.5:1),halfHeight=height*this.rocket.scale.y*.5,radius=1.6*this.rocket.scale.x;
      const velocity=lunar?worldVector(surfaceVelocity||f.state.slice(3)).applyQuaternion(worldRotation):new THREE.Vector3(space?f.state[4]:o.tangential,space?f.state[3]:o.radial,0);
      const thrustDirection=lunar?axis.clone():new THREE.Vector3(Math.sin(f.attitude-theta),Math.cos(f.attitude-theta),0);
      // In follow view the lander instruments show Moon-relative m/s and a
      // 3 kN engine. Keep direction readable even at touchdown speeds.
      const speedScale=surfaceVelocity?speed/(speed+15):speed/8000;
      const thrustScale=force/(surfaceVelocity?(P.serviceSpec(f.service?.key)?.thrust??RocketLunar.LANDER.thrust):600000);
      for(const [arrow,direction,length,sign]of [[this.velocityArrow,velocity,reference*speedScale,-1],[this.thrustArrow,thrustDirection,reference*thrustScale,1]]){
        if(!arrow.visible)continue;direction.normalize();const side=forward.clone().cross(direction);if(side.lengthSq()<1e-8)side.set(1,0,0).applyQuaternion(this.camera.quaternion);side.normalize();const a=side.dot(axis),support=halfHeight*Math.abs(a)+radius*Math.sqrt(Math.max(0,1-a*a)),width=Math.min(pixelWorld*40,length*2);
        // Keep the whole vector outside the rotated rocket's enclosing cylinder.
        arrow.position.copy(center).addScaledVector(side,sign*(support+8*pixelWorld));arrow.scale.set(width,length,width);arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction);
      }
    }
    this.launchEffects?.update(this.camera);
    this.renderFrame(space,f);
  }
  animateEffects(now,redraw=true){
    const elapsed=this.effectClock?Math.max(0,(now-this.effectClock)/1000):0,delta=Math.min(.05,elapsed);
    this.effectClock=now;
    if(!this.flightReady||this.lost||document.hidden||!this.data?.live)return false;
    const {flight,running,other}=this.data;
    if((running||this.rocket?.userData.landingMotion?.water)&&!this.reducedMotion&&this.quality<2&&
        flight&&(flight.orbit||O.elements(flight.state)).height<20000){
      surfaceUniforms.uSurfaceTime.value=(surfaceUniforms.uSurfaceTime.value+delta)%1000;
    }
    let settling=this.globalTerrain.advanceDetail(now);
    if(this.easeFollow(delta))settling=true;
    const lunar=this.data.flight?.lunar;
    if(this.lunarContact&&!lunar?.impact&&this.lunarContactAge<.55){
      this.lunarContactAge=Math.min(.55,this.lunarContactAge+delta);
      settling=true;
    }
    if(this.lunarEffects?.advance(delta,this.data.running||Boolean(lunar?.outcome)))settling=true;
    const frame=this.followFrame;
    if(this.podBlend<1){
      this.podBlend=Math.min(1,this.podBlend+delta/.75);
      if(this.rocket?.departingFill)this.rocket.departingFill.value=1-THREE.MathUtils.smoothstep(this.podBlend,0,1);
      settling=true;
    }
    if(frame?.impactAge<.85){
      frame.impactAge=this.reducedMotion?.85:Math.min(.85,frame.impactAge+delta);
      settling=true;
    }
    if(frame&&frame.distance!==frame.goal){
      const difference=frame.goal-frame.distance;
      frame.distance=Math.abs(difference)<frame.goal*1e-5?frame.goal:frame.distance+difference*(1-Math.exp(-delta/(this.reducedMotion?.06:.25)));
      settling=true;
    }
    const chuteTime=this.reducedMotion?.25:1.2;
    if(this.lastChutePhase!=='stowed'&&this.chuteFrameAge<chuteTime){
      this.chuteFrameAge=Math.min(chuteTime,this.chuteFrameAge+delta);
      settling=true;
    }
    for(const rocket of [this.rocket,this.otherRocket]){
      if(rocket?.userData.parachute?.advance(delta))settling=true;
      const motion=rocket?.userData.landingMotion;
      if(!motion)continue;
      const limit=this.reducedMotion?.45:6,before=motion.age;
      motion.age=motion.water&&!this.reducedMotion?motion.age+delta:Math.min(limit,motion.age+delta);
      const floating=motion.water&&!this.reducedMotion&&rocket===this.rocket&&this.view==='follow';
      if(before<limit||floating&&now-motion.lastDraw>=1000/(this.quality?20:30)){
        settling=true;
        motion.lastDraw=now;
      }
    }
    const impacted=body=>body?.status==='impact'||body?.status==='destroyed';
    if(running!==false||impacted(flight)||impacted(other)){
      const transition=this.separation,separating=transition&&running!==false&&transition.visualAge<.6;
      if(separating)transition.visualAge=Math.min(.6,transition.visualAge+elapsed);
      const releasing=this.launchStarted&&this.launchArmAge<(this.reducedMotion?.25:1.1);
      if(releasing)this.launchArmAge+=delta;
      const vapour=this.launchEffects?.advance(delta,Math.max(this.quality,Number(this.reducedMotion)),this.reducedMotion);
      if(this.impacts.advance(delta)||separating||releasing||vapour)settling=true;
    }
    if(settling&&redraw)this.draw();
    return Boolean(settling);
  }
  driftArrow(drift){
    if(this.view!=='follow'||!this.worldRotation)return '';
    const v=worldVector(drift).applyQuaternion(this.worldRotation).applyQuaternion(this.camera.quaternion.clone().invert());
    // Do not invent a direction when looking directly along the drift.
    if(v.length()<.08||Math.hypot(v.x,v.y)<.25*v.length())return '';
    return '→↗↑↖←↙↓↘'[(Math.round(Math.atan2(v.y,v.x)*4/Math.PI)+8)%8];
  }
  project(position){const p=position.clone().project(this.camera);const r=this.host.getBoundingClientRect();return {x:(p.x+1)*r.width/2,y:(1-p.y)*r.height/2,visible:p.z>=-1&&p.z<=1&&Math.abs(p.x)<.98&&Math.abs(p.y)<.98};}
  mapMarkers(){
    const f=this.data?.flight;
    if(!f?.lunar||!isOrbitView(this.view)||!this.moonTarget||this.lost)return [];
    const moon=this.project(this.moonTarget),closest=this.forecast?.closest;
    if(!closest||closest.height>80000000||closest.t<=f.t)return [moon];
    const [position]=RocketLunar.trajectory(f,[closest.position]);
    const encounter=this.project(worldVector(position).multiplyScalar(3/P.R));
    if(moon.visible&&Math.hypot(moon.x-encounter.x,moon.y-encounter.y)<88)return [moon];
    return [moon,encounter];
  }
  slotPoints(part=null,source=null){
    if(!this.rocket)return [];this.rocket.updateMatrixWorld();const engine=part?.startsWith('engine-'),tank=['small','medium','large'].includes(part);
    const accepts=stage=>!part||source?.stage===stage||
      (P.canFit(this.data.craft,stage,part)&&(!source||!P.transferBlock(this.data.craft,source.stage,part,stage)));
    const point=(stage,y,at,gap=false)=>{const p=this.project(this.rocket.localToWorld(new THREE.Vector3(0,y,0))),bodyX=p.x,bodyY=p.y;if(part)p.x=Math.max(28,Math.min(this.host.clientWidth-28,p.x+(engine||gap?-1:1)*58));else p.x+=48;p.y=Math.max(28,Math.min(this.host.clientHeight-96,p.y));return {...p,bodyX,bodyY,localY:y,stage,at,gap,compatible:accepts(stage)};};
    if(part==='boosters')return [-1,1].map(side=>{const q=this.project(this.rocket.localToWorld(new THREE.Vector3(side*2.4,3.5,0)));return {...q,bodyX:q.x,bodyY:q.y,localY:3.5,stage:0,compatible:source?.part==='boosters'||P.canFit(this.data.craft,0,'boosters')};});
    if(part==='service'){
      const p=point(this.data.craft.stages.length-1,this.rocket.userData.serviceBase??this.rocket.userData.bodyTop);
      if(p.bodyY<0||p.bodyY>this.host.clientHeight)p.compatible=false;
      return [p];
    }
    if(part==='capsule')return [point(this.data.craft.stages.length-1,this.rocket.userData.bodyTop,undefined)];
    if(part==='separator')return [source?point(1,this.rocket.userData.separatorY,undefined):point(0,this.rocket.userData.ranges[0].joins.at(-1)+.325,undefined)];
    const points=this.rocket.userData.slots.map((middle,i)=>{const r=this.rocket.userData.ranges[i],at=tank?r.joins.length-1:undefined,y=!part?middle:engine?r.base+.85:at?r.joins[at]:r.base+r.engine+2.05;return point(i,y,at);});
    if(tank)for(const [i,r]of this.rocket.userData.ranges.entries())r.joins.slice(0,-1).forEach((y,at)=>points.push(point(i,y,at,true)));return points;
  }
  gripRect(){
    if(!this.rocket?.userData.parts.length)return null;this.rocket.updateMatrixWorld();const box=this.rocket.userData.partBounds.clone().applyMatrix4(this.rocket.matrixWorld);
    if(this.hangar.rig.active){
      for(const part of this.rocket.userData.parts)box.expandByObject(part);
    }
    const points=[];for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(this.project(new THREE.Vector3(x,y,z)));
    const left=Math.min(...points.map(p=>p.x))-5,right=Math.max(...points.map(p=>p.x))+5,top=Math.min(...points.map(p=>p.y))-5,bottom=Math.max(...points.map(p=>p.y))+5,width=Math.max(44,right-left),height=Math.max(44,bottom-top);return {left:(left+right-width)/2,top:(top+bottom-height)/2,width,height};
  }
  pickPart(x,y,touch=false){
    if(!this.rocket?.visible)return null;const rect=this.host.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x/rect.width*2-1,1-y/rect.height*2),this.camera);
    for(const hit of ray.intersectObjects(this.rocket.userData.parts,true)){let node=hit.object;while(node?.visible&&!node.userData.part)node=node.parent;if(node?.visible&&node.userData.part)return {...node.userData.part};}
    if(touch){let best=null,distance=24;for(const p of this.partPoints()){const d=Math.hypot(p.x-x,p.y-y);if(d<distance){distance=d;best={stage:p.stage,part:p.part,ordinal:p.ordinal,index:p.index};}}return best;}return null;
  }
  partPoints(){return this.rocket?.userData.parts.map(part=>({...part.userData.part,...this.project(part.userData.pickY===undefined?new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()):part.localToWorld(new THREE.Vector3(0,part.userData.pickY,0)))}))||[];}
  dragPart(part,x,y,snap,source,craft){
    if(!this.reducedMotion){
      const target=part&&snap!=null?this.slotPoints(part,source)[snap]:null;
      const h=target?.localY??this.rocket.userData.height;
      this.hangar.rig.aim(part?{part,shielded:this.data.craft.boosters&&h<7.25,snap:!!target,y:part==='boosters'?3.4:Math.max(1.32,h+.5)}:null);
    }
    const key=craft?JSON.stringify(craft):null;
    if(key!==this.assemblyPreviewKey){if(this.assemblyPreview){this.scene.remove(this.assemblyPreview);dispose(this.assemblyPreview);this.assemblyPreview=null;}this.assemblyPreviewKey=key;if(craft){this.assemblyPreview=buildRocket(craft,false);this.scene.add(this.assemblyPreview);}}
    if(this.assemblyPreview){this.assemblyPreview.visible=true;if(this.dragGhost)this.dragGhost.visible=false;this.draw();return;}
    if(!part){if(this.dragGhost)this.dragGhost.visible=false;for(const p of this.rocket?.userData.parts||[])p.visible=true;this.draw();return;}
    const variant=part==='service'?(source?this.data.craft.service:this.kitVariant||'standard'):'';
    const ghostKey=part+variant;
    if(this.ghostPart!==ghostKey){if(this.dragGhost){this.scene.remove(this.dragGhost);dispose(this.dragGhost);}const c=P.emptyCraft(0);if(part==='service')c.service=variant;else if(part==='capsule')delete c.capsule;else if(part==='boosters'){c.stages=[{engine:0,small:1,large:0}];c.boosters=2;}else if(part==='separator'){c.stages=[P.emptyStage(),{engine:0,small:1,large:0}];c.separator=true;}else if(part.startsWith('engine-'))c.stages[0].engine=Number(part.slice(-1));else c.stages[0][part]=1;const temporary=buildRocket(c,false),piece=temporary.userData.parts.find(p=>p.userData.part.part===part),center=new THREE.Box3().setFromObject(piece).getCenter(new THREE.Vector3());piece.traverse(o=>{if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.65;}});temporary.remove(piece);dispose(temporary);piece.position.sub(center);this.dragGhost=new THREE.Group();this.dragGhost.add(piece);this.scene.add(this.dragGhost);this.ghostPart=ghostKey;}
    for(const p of this.rocket.userData.parts)p.visible=!(source&&p.userData.part.stage===source.stage&&p.userData.part.part===source.part&&p.userData.part.ordinal===source.ordinal);
    this.dragGhost.visible=x>=0&&y>=0&&x<=this.host.clientWidth&&y<=this.host.clientHeight;
    if(snap!==null){const point=this.slotPoints(part,source)[snap];this.dragGhost.position.copy(this.rocket.localToWorld(new THREE.Vector3(0,point.localY,0)));}
    else{const ray=new THREE.Raycaster(),normal=this.camera.getWorldDirection(new THREE.Vector3()),center=new THREE.Vector3(0,this.rocket.userData.height/2,0);ray.setFromCamera(new THREE.Vector2(x/this.host.clientWidth*2-1,1-y/this.host.clientHeight*2),this.camera);ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,center),this.dragGhost.position);}
    this.draw();
  }
  nodePoint(angle){if(!this.data?.flight)return null;const o=O.elements(this.data.flight.state);if(!o.bound)return null;const q=O.atAngle(o,angle);return this.project(new THREE.Vector3(q[1]*3/P.R,q[0]*3/P.R,0));}
  angleAt(x,y){const rect=this.host.getBoundingClientRect(),pointer=new THREE.Vector2(x/rect.width*2-1,1-y/rect.height*2),ray=new THREE.Raycaster();ray.setFromCamera(pointer,this.camera);const p=new THREE.Vector3(),hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),p);return hit?O.wrap(Math.atan2(p.x,p.y)):null;}
  magnify(canvas,x,y){const source=this.renderer.domElement,rect=this.host.getBoundingClientRect(),ratio=source.width/rect.width,context=canvas.getContext('2d');context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(source,(x-45)*ratio,(y-30)*ratio,90*ratio,60*ratio,0,0,canvas.width,canvas.height);context.strokeStyle='#eeaf42';context.lineWidth=3;context.beginPath();context.arc(canvas.width/2,canvas.height/2,12,0,Math.PI*2);context.moveTo(canvas.width/2-18,canvas.height/2);context.lineTo(canvas.width/2+18,canvas.height/2);context.moveTo(canvas.width/2,canvas.height/2-18);context.lineTo(canvas.width/2,canvas.height/2+18);context.stroke();}
  diagnostics(){
    if(!this.flightReady)return {flightReady:false,renderCount:this.renderCount,lost:this.lost,parts:this.rocket?.userData.parts.length||0,ghostVisible:Boolean(this.dragGhost?.visible),assemblyPreviewVisible:Boolean(this.assemblyPreview?.visible),assemblyPreviewCraft:this.assemblyPreviewKey?JSON.parse(this.assemblyPreviewKey):null};
    return {flightReady:true,regionalSurfaceReady:surfaceUniforms.uRegionalSurfaceReady.value===1,lighting:this.lighting,oceanAnchor:this.earth.userData.nearGeometry.userData.groundAnchor?.toArray(),surface:{time:surfaceUniforms.uSurfaceTime.value,detail:surfaceUniforms.uSurfaceDetail.value,textureBytes:surfaceTextureBytes},renderCount:this.renderCount,quality:this.quality,textureBytes:textureBudget(),starCount:this.stars.geometry.attributes.position.count,webgl2:this.renderer.capabilities.isWebGL2!==false,drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures,programs:this.renderer.info.programs.length,earthAngle:this.earth.rotation.y,earthMapWidth:this.earthMap.image.width,earthSegments:this.earth.geometry.parameters.widthSegments,pixelRatio:this.renderer.getPixelRatio(),lost:this.lost,separatedStage:Boolean(this.separation),rcsDirection:this.rocket?.userData.rcs.some(j=>j.visible)?this.rcsDirection:0,skyFraction:this.skyFraction,landscapeVisible:this.landscape.visible,globalTerrain:this.globalTerrain.userData,contactGround:this.contactGround.visible,contact:this.contactGround.userData,forest:this.forest.userData,impacts:this.impacts.userData,terrainVisible:this.relief.visible,terrain:this.relief.userData,environmentOpacity:this.environmentOpacity,padVisible:this.studio.visible,padPosition:this.studio.position.toArray(),launchArea:this.landscape.userData,parts:this.rocket?.userData.parts.length||0,ghostVisible:Boolean(this.dragGhost?.visible),assemblyPreviewVisible:Boolean(this.assemblyPreview?.visible),assemblyPreviewCraft:this.assemblyPreviewKey?JSON.parse(this.assemblyPreviewKey):null};}
}
