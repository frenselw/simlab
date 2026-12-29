import * as T from './vendor/three-0.185.1/three.module.min.js';

import {eclipse} from './night-light.js';
export const moonLighting=`
  uniform float uEclipse;
  const float moonGray=.22;
  vec3 shadeMoon(float reflectance,float sunlight){
    float plane=.34*smoothstep(.0,.08,sunlight)+.40*smoothstep(.20,.27,sunlight)+.39*smoothstep(.54,.64,sunlight);
    vec3 tint=mix(vec3(.59,.64,.91),vec3(1.08,1.00,.88),smoothstep(.015,.29,sunlight));
    // A cool night-side fill keeps the silhouette readable against space.
    vec3 fill=mix(vec3(.083,.105,.165),vec3(.008,.010,.019),smoothstep(-.08,.16,sunlight));
    return max(.065,reflectance)*(fill+uEclipse*tint*mix(1.15*pow(max(0.,sunlight),.72),plane,.58));
  }
`;

export function lunarImpactSize(impact){
  return window.RocketModel.impactRadius(impact.mass,impact.speed,true);
}

export function createLunarEffects(){
  const C=window.RocketCelestial,radius=C.MOON_RADIUS;
  const count=256,positions=new Float32Array(count*3),styles=new Float32Array(count*3),flow=new Float32Array(count*3);
  const particles=Array.from({length:count},()=>({age:0,life:0,point:new T.Vector3(),up:new T.Vector3(),velocity:new T.Vector3()}));
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('style',new T.BufferAttribute(styles,3));
  geometry.setAttribute('flow',new T.BufferAttribute(flow,3));
  const focal={value:1};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{focal},
    vertexShader:`attribute vec3 style,flow;
      uniform float focal;
      varying vec3 particleStyle;
      varying vec2 along;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){
        particleStyle=style;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        vec3 v=mat3(modelViewMatrix)*flow;
        vec2 d=v.xy+eye.xy*v.z/max(.0001,-eye.z);
        along=length(d)>.001?normalize(d):vec2(1.,0.);
        // Particle diameters in metres, scene units in kilometres.
        gl_PointSize=clamp(abs(style.y)*.001*focal/max(.0001,-eye.z),1.,76.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`varying vec3 particleStyle;
      varying vec2 along;
      #include <logdepthbuf_pars_fragment>
      void main(){
        #include <logdepthbuf_fragment>
        vec2 uv=(gl_PointCoord-.5)*vec2(2.,-2.);
        vec2 p=vec2(dot(uv,along),dot(uv,vec2(-along.y,along.x)));
        bool debris=particleStyle.y<0.;
        float fine=particleStyle.z;
        p.y*=debris?1.:mix(2.35,5.,fine);
        float opacity=1.-smoothstep(.0,1.,length(p));
        vec3 gray=debris?vec3(.50,.49,.63):mix(vec3(.80,.775,.72),vec3(.96,.90,.78),fine);
        gl_FragColor=vec4(gray,opacity*particleStyle.x);
      }`
  });
  const effect=new T.Group(),dust=new T.Points(geometry,material);
  dust.name='lunar-dust-and-ejecta';
  dust.frustumCulled=false;
  const buffer=new T.Vector2();
  dust.onBeforeRender=(renderer,scene,camera)=>{
    focal.value=.5*renderer.getDrawingBufferSize(buffer).y*camera.projectionMatrix.elements[5];
  };
  const glow=document.createElement('canvas');
  glow.width=glow.height=64;
  const ctx=glow.getContext('2d'),gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#fff7d9');
  gradient.addColorStop(.18,'#ffba68');
  gradient.addColorStop(.45,'rgba(255,135,54,.48)');
  gradient.addColorStop(1,'rgba(255,99,24,0)');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,64,64);
  const flash=new T.Sprite(new T.SpriteMaterial({
    map:new T.CanvasTexture(glow),transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
  }));
  flash.name='lunar-impact-flash';
  effect.add(dust,flash);
  let impact=null,age=0,lastFlight=null,source=null,remainder=0,cursor=0,reduced=false,quality=0;
  const position=new T.Vector3(),world=new T.Vector3();
  const elevation=point=>C.moonTerrain(...C.moonMap([point.x,point.y,point.z]));
  function worldPoint(point,basis,center){
    world.copy(center);
    basis.forEach((axis,i)=>world.addScaledVector(axis,point.getComponent(i)*.001));
    return world;
  }
  function emit(point,ejecta=false){
    const p=particles[cursor++%count],up=p.up.copy(point).normalize();
    const tangent=new T.Vector3(-up.z,0,up.x);
    if(tangent.lengthSq()<1e-9)tangent.set(1,0,0);
    tangent.normalize();
    const angle=cursor*2.399963,spread=(cursor*.41421356)%1;
    const lift=(cursor*.75487767)%1;
    p.fine=cursor%3===0;
    const speed=ejecta?(1+spread)*lunarImpactSize(impact)*1.7:3+spread*(p.fine?14:8);
    p.velocity.copy(tangent).multiplyScalar(Math.cos(angle)*speed)
      .addScaledVector(new T.Vector3().crossVectors(up,tangent),Math.sin(angle)*speed)
      .addScaledVector(up,ejecta?1.6+spread*4:.28+lift*.49);
    p.point.copy(point);
    // Scatter the source across the exhaust footprint, then follow a low
    // ballistic arc. Fine grains outrun the wider, softer dust streaks.
    if(!ejecta)p.point.addScaledVector(p.velocity,(.24+spread*.52)/speed);
    p.age=0;
    p.life=ejecta?.65+spread*1.15:.52+lift*.48;
    p.ejecta=ejecta;
  }
  effect.update=(f,basis,center,craft,motion,level)=>{
    reduced=motion;quality=level;
    if(f!==lastFlight){
      lastFlight=f;impact=null;remainder=cursor=0;
      for(const p of particles)p.life=0;
    }
    effect.visible=Boolean(basis);
    source=null;
    if(!basis)return;
    const event=f.lunar.impact||f.lunar.serviceImpact;
    if(event&&event!==impact&&(!event.time||f.t-event.time<3)){
      impact=event;age=0;
      const up=new T.Vector3(...impact.point);
      const point=up.clone().multiplyScalar(radius+elevation(up)+.35);
      for(let i=0;i<(reduced?9:quality?38:66);i++)emit(point,true);
    }
    if(f.status==='flying'&&f.controls.lit&&f.controls.throttle>0&&f.moon.surface?.height<34){
      const axis=new T.Vector3(0,1,0).applyQuaternion(craft.quaternion);
      const nozzle=craft.position.clone().sub(center).addScaledVector(axis,-.0002);
      const fixed=new T.Vector3(...basis.map(vector=>1000*vector.dot(nozzle)));
      const exhaust=new T.Vector3(...basis.map(vector=>-vector.dot(axis)));
      if(exhaust.dot(fixed.clone().normalize())<-.24){
        let low=0,high=42;
        const gap=distance=>{
          position.copy(fixed).addScaledVector(exhaust,distance);
          return position.length()-radius-elevation(position.normalize());
        };
        if(gap(high)<=0){
          for(let i=0;i<8;i++){
            const mid=(low+high)*.5;
            if(gap(mid)>0)low=mid;else high=mid;
          }
          const point=fixed.addScaledVector(exhaust,high).normalize();
          source={point:point.clone().multiplyScalar(radius+elevation(point)+.09),
            strength:f.controls.throttle*(1-T.MathUtils.smoothstep(high,5,42))};
        }
      }
    }
    let visible=0;
    for(const p of particles){
      if(p.age>=p.life)continue;
      const a=p.age;
      position.copy(p.point).addScaledVector(p.velocity,a).addScaledVector(p.up,-.81*a*a);
      const ground=radius+elevation(world.copy(position).normalize());
      if(position.length()<ground)continue;
      worldPoint(position,basis,center).toArray(positions,visible*3);
      world.set(0,0,0);
      for(let i=0;i<3;i++)world.addScaledVector(basis[i],p.velocity.getComponent(i)-1.62*a*p.up.getComponent(i));
      world.toArray(flow,visible*3);
      const t=a/p.life;
      styles[visible*3]=p.ejecta?.9*(1-t):(.4+.6*T.MathUtils.smoothstep(t,0,.12))*(1-t*t)*(p.fine?.72:.32);
      styles[visible*3+1]=p.ejecta?-.10:p.fine?.17+.34*t:.66+1.65*t;
      styles[visible*3+2]=Number(p.fine);
      visible++;
    }
    geometry.setDrawRange(0,visible);
    for(const attribute of Object.values(geometry.attributes))attribute.needsUpdate=true;
    flash.visible=Boolean(impact&&age<.36&&!reduced);
    if(flash.visible){
      const up=new T.Vector3(...impact.point);
      flash.position.copy(worldPoint(up.clone().multiplyScalar(radius+elevation(up)+1.2),basis,center));
      flash.scale.setScalar(.002*lunarImpactSize(impact)*(.55+age*4));
      flash.material.opacity=.95*(1-age/.36);
    }
    effect.userData={particles:visible,strength:source?.strength??0,impactAge:impact?age:null};
  };
  effect.advance=(dt,running)=>{
    if(!effect.visible||!running&&!impact)return false;
    const active=particles.some(p=>p.age<p.life)||Boolean(impact&&age<.36);
    age+=dt;
    for(const p of particles)if(p.age<p.life)p.age+=dt;
    if(source&&running){
      remainder+=dt*Math.sqrt(source.strength)*(reduced?35:quality?180:320);
      while(remainder>=1){emit(source.point);remainder--;}
    }
    return active||Boolean(source&&running);
  };
  return effect;
}
const maxDetailAltitude=80000000,minDetailPixels=64,fadeMilliseconds=500;
const mapWidth=2048,mapHeight=1024,heightWidth=1024,heightHeight=512;

function createLunarRelief(image){
  const canvas=document.createElement('canvas');
  canvas.width=heightWidth;canvas.height=heightHeight;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.drawImage(image,0,0,heightWidth,heightHeight,0,0,heightWidth,heightHeight);
  const heights=context.getImageData(0,0,heightWidth,heightHeight).data;
  // The alpha channel carries the measured elevations in 140 m steps.
  const elevation=(x,y)=>heights[4*(y*heightWidth+(x+heightWidth)%heightWidth)+3]*140-23500;
  const sample=(x,y)=>{
    y=T.MathUtils.clamp(y,0,heightHeight-1);
    const left=Math.floor(x),top=Math.floor(y),bottom=Math.min(top+1,heightHeight-1);
    const a=T.MathUtils.lerp(elevation(left,top),elevation(left+1,top),x-left);
    const b=T.MathUtils.lerp(elevation(left,bottom),elevation(left+1,bottom),x-left);
    return T.MathUtils.lerp(a,b,y-top);
  };
  const radius=RocketCelestial.MOON_RADIUS,spacing=2*Math.PI*radius/heightWidth;
  const geometry=new T.SphereGeometry(1,512,256);
  const {position,uv}=geometry.attributes,terrain=new Float32Array(position.count*4);
  const radial=new T.Vector3(),east=new T.Vector3(),north=new T.Vector3(),normal=new T.Vector3();
  for(let i=0;i<position.count;i++){
    const x=uv.getX(i)*heightWidth-.5,y=(1-uv.getY(i))*heightHeight-.5;
    radial.fromBufferAttribute(position,i);
    east.set(radial.z,0,-radial.x);
    const cosLatitude=east.length();
    normal.copy(radial);
    if(cosLatitude>.01){
      east.multiplyScalar(1/cosLatitude);
      north.crossVectors(radial,east);
      // Use the measured slope at map resolution, including relief between mesh vertices.
      normal.addScaledVector(east,(sample(x-1,y)-sample(x+1,y))/(2*spacing*cosLatitude));
      normal.addScaledVector(north,(sample(x,y+1)-sample(x,y-1))/(2*spacing)).normalize();
    }
    terrain.set([normal.x,normal.y,normal.z,sample(x,y)/radius],4*i);
  }
  geometry.setAttribute('terrain',new T.BufferAttribute(terrain,4));
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),1.007);
  return geometry;
}

// One unpacked, mip-filtered relief field for the intermediate scales. Its
// craters are shading only. Collision and foot placement use moonTerrain().
let rockMap;
function regolithMap(){
  if(rockMap)return rockMap;
  const size=512,mask=size-1,data=new Uint8Array(size*size*4);
  const heights=new Float32Array(size*size),tints=new Float32Array(size*size);
  let seed=1972;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const at=(x,y)=>(y&mask)*size+(x&mask);
  // Soft, irregular material variations without a regular line spectrum.
  const fields=[7,19,49,131].map(n=>({n,v:Float32Array.from({length:n*n},random)}));
  function noise(x,y,{n,v}){
    const u=x*n/size,w=y*n/size,i=Math.floor(u),j=Math.floor(w);
    const a=T.MathUtils.smoothstep(u-i,0,1),b=T.MathUtils.smoothstep(w-j,0,1);
    const row=k=>T.MathUtils.lerp(v[k*n+i],v[k*n+(i+1)%n],a);
    return T.MathUtils.lerp(row(j),row((j+1)%n),b)-.5;
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=at(x,y);
    const rock=noise(x,y,fields[0])*.44+noise(x,y,fields[1])*.31+
      noise(x,y,fields[2])*.22+noise(x,y,fields[3])*.18;
    heights[i]=rock*.95;
    data[4*i+3]=Math.round(T.MathUtils.clamp(128+rock*270+(random()-.5)*43,0,255));
  }
  for(let i=0;i<440;i++){
    const cx=random()*size,cy=random()*size,r=2.4+Math.pow(random(),5)*25;
    const strength=.48+.52*random(),phase=random()*6.28;
    for(let y=Math.floor(cy-r*1.6);y<=cy+r*1.6;y++)for(let x=Math.floor(cx-r*1.6);x<=cx+r*1.6;x++){
      const dx=(x-cx)/r,dy=(y-cy)/r,d=Math.sqrt(dx*dx+dy*dy);
      if(d>1.5)continue;
      const a=Math.atan2(dy,dx);
      const q=d*(1+.055*Math.cos(3*a+phase)+.032*Math.sin(7*a+phase));
      const bowl=1-T.MathUtils.smoothstep(q,.16,.94);
      const rim=1-T.MathUtils.smoothstep(Math.abs(q-.96),.015,.35);
      const idx=at(x,y);
      heights[idx]+=strength*r*(.044*rim-.16*bowl);
      tints[idx]+=strength*(.13*rim-.16*bowl);
    }
  }
  const encode=n=>Math.round(255*T.MathUtils.clamp(.5+n,0,1));
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=at(x,y);
    data[4*i]=encode((heights[at(x-1,y)]-heights[at(x+1,y)])*.5);
    data[4*i+1]=encode((heights[at(x,y-1)]-heights[at(x,y+1)])*.5);
    data[4*i+2]=encode(tints[i]);
  }
  rockMap=new T.DataTexture(data,size,size);
  rockMap.wrapS=rockMap.wrapT=T.RepeatWrapping;
  rockMap.generateMipmaps=true;
  rockMap.minFilter=T.LinearMipmapLinearFilter;
  rockMap.magFilter=T.LinearFilter;
  rockMap.needsUpdate=true;
  return rockMap;
}

// Use the same Moon-fixed chart for both meshes. One revolution in longitude
// spans an integer number of tiles. Each octave retires before it can tile
// across the view. All sampling stays in linear space until the final pass.
const lunarSurface=`
  uniform sampler2D albedo,uRegolith;
  uniform float detailBlend;
  uniform vec3 uFixedSun;
  // Map U runs westward. The landing mesh uses east-positive metres.
  vec2 tangentSun(vec2 chart){
    vec2 angle=chart*6.283185307;
    vec3 east=vec3(sin(angle.x),0.,cos(angle.x));
    vec3 north=vec3(-cos(angle.x)*sin(angle.y),cos(angle.y),sin(angle.x)*sin(angle.y));
    return vec2(dot(east,uFixedSun),dot(north,uFixedSun));
  }
  vec3 paintedMoon(vec2 chart, float incidence){
    vec2 dx=dFdx(chart),dy=dFdy(chart);
    float span=max(length(dx),length(dy));
    vec2 uv=chart*vec2(1.,2.)+vec2(.5);
    float surface=textureGrad(albedo,uv,dx*vec2(1.,2.),dy*vec2(1.,2.)).r;
    float maria=mix(surface,.35+.31*smoothstep(.36,.58,surface),.43);
    float gray=moonGray+(maria-.52)*.44*detailBlend;
    float close=1.-smoothstep(.00009,.0004,span);
    if(close>0.){
      vec4 wide=textureGrad(uRegolith,chart*26.,dx*26.,dy*26.)-.5;
      vec4 middle=textureGrad(uRegolith,chart.yx*207.+vec2(.37,.61),dx.yx*207.,dy.yx*207.)-.5;
      vec4 fine=textureGrad(uRegolith,chart*1531.+vec2(.63,.43),dx*1531.,dy*1531.)-.5;
      float a=1.-smoothstep(.000010,.000079,span);
      float b=1.-smoothstep(.0000015,.0000075,span);
      vec4 rock=wide*(.87-.50*a)+middle.yxzw*(.77*a-.36*b)+fine*.68*b;
      vec2 sunlight=tangentSun(chart)*vec2(-1.,1.);
      float weight=close*detailBlend;
      gray*=1.+weight*(rock.b+rock.a*.68);
      incidence+=weight*dot(rock.rg,sunlight)*smoothstep(-.04,.25,incidence)*.72;
    }
    return shadeMoon(gray,incidence);
  }
`;

// Nested squares keep the two sides of every terrain cell comparable.
// Weld adjacent rings, collapsing odd outer vertices onto the coarser edge.
function landingGrid(){
  const half=28,points=[],index=[],known=new Map();
  for(let step=.5;step<=4096;step*=2){
    const vertex=(i,j)=>{
      if(step<4096){
        if(Math.abs(i)===half&&j%2)j--;
        if(Math.abs(j)===half&&i%2)i--;
      }
      const x=i*step,z=j*step,key=(x*2+250000)*500000+z*2;
      if(known.has(key))return known.get(key);
      const id=points.length;
      points.push([x,z]);known.set(key,id);return id;
    };
    const face=(i,j,k)=>{if(i!==j&&i!==k&&k!==j)index.push(i,j,k);};
    for(let j=-half;j<half;j++)for(let i=-half;i<half;i++){
      if(step>.5&&Math.max(Math.abs(i+.5),Math.abs(j+.5))<half/2)continue;
      const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
      // The last cell has two collapsed neighbours. Its other diagonal
      // would pass through the inner vertex and leave a zero-area face.
      if(((i+j)&1)||(i===half-1&&j===half-1)){face(a,c,d);face(a,d,b);}
      else{face(a,c,b);face(b,c,d);}
    }
  }
  return {points,index};
}

export function createLunarGround(globe){
  const C=window.RocketCelestial,radius=C.MOON_RADIUS;
  const {points,index}=landingGrid(),count=points.length;
  const positions=new Float32Array(count*3),colors=new Float32Array(count*3);
  const uv=new Float32Array(count*2),chart=new Float32Array(count*2);
  const geometry=new T.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
  geometry.setAttribute('chart',new T.BufferAttribute(chart,2));
  const ground=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true}));
  ground.name='moon-plains-and-impact-craters';
  ground.frustumCulled=false;
  // World coordinates are in kilometres. Project a soft contact shadow onto
  // the real, sloping terrain, even with the mobile shadow map disabled.
  const foot=ground.userData.contact={value:new T.Vector4()};
  const localBlend=ground.userData.localBlend={value:0};
  const {albedo,uRegolith,detailBlend,uFixedSun}=globe.material.uniforms;
  // A grazing-angle highlight belongs on the vehicle, not the horizon.
  ground.material.userData.noRimLight=true;
  ground.material.customProgramCacheKey=()=>'lunar-regolith-v4';
  ground.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{uEclipse:eclipse,albedo,uRegolith,detailBlend,uFixedSun,uFoot:foot,uLocalBlend:localBlend});
    const vary='varying vec2 vChart,vMetres;varying vec3 vUp;\n';
    shader.vertexShader=vary+'attribute vec2 chart;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vChart=chart;vMetres=uv;
      vUp=mat3(modelMatrix)*(position+vec3(0.,${(radius/1000).toFixed(3)},0.));`);
    shader.fragmentShader=vary+moonLighting+lunarSurface+
      'uniform vec4 uFoot;uniform float uLocalBlend;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        // Local metre coordinates retain sub-metre precision. Warp the dust
        // by larger, rotated fields and integrate away unresolved grains.
        float pixel=max(length(dFdx(vMetres)),length(dFdy(vMetres)));
        mat2 turn=mat2(.8,.6,-.6,.8);
        vec4 stone=texture2D(uRegolith,vMetres/1536.);
        vec2 mixed=turn*vMetres/192.+vec2(.011,.018)*stone.a;
        vec4 chips=texture2D(uRegolith,mixed);
        float sand=texture2D(uRegolith,vMetres/24.+chips.ag*.028).a;
        float chipWeight=1.-smoothstep(.48,1.75,pixel);
        float mottling=(stone.a-.5)*.41+(stone.b-.5)*.68;
        mottling+=((chips.a-.5)*.60+(chips.b-.5)*.68)*chipWeight;
        mottling+=(sand-.5)*.68*(1.-smoothstep(.08,.45,pixel));
        diffuseColor.rgb*=.92*(1.+mottling);
      `).replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      vec3 towardFoot=(uFoot.xyz-vShadowWorld)*1000.;
      float r=length(towardFoot.xz-uShadowSun.xz*max(0.,towardFoot.y)*.78);
      float shade=(1.-smoothstep(.49,2.3,r))*uFoot.w;
      float facet=smoothstep(.13,.28,dot(worldNormal,uShadowSun));
      // The key light and Lambert pass already warm the sunlit planes.
      vec3 local=gl_FragColor.rgb*mix(vec3(.75,.85,1.20),vec3(.92,1.,1.18),facet)*(1.-shade*.66);
      vec3 distant=paintedMoon(vChart,dot(normalize(vUp),uShadowSun));
      float blend=uLocalBlend*(1.-smoothstep(300.,3000.,length(towardFoot.xz)));
      // Only filter unresolved detail. Approaching a crater must not
      // attenuate its slopes as the pixel footprint gets smaller.
      vec2 sun=tangentSun(vChart);
      float basin=dot(stone.rg-.5,sun)*(1.-smoothstep(2.,5.,pixel));
      float gravel=dot(chips.rg-.5,turn*sun)*(1.-smoothstep(.23,.8,pixel));
      float relief=(.85*basin+.68*gravel)*(.48+.52*facet)*smoothstep(.0,.35,blend);
      gl_FragColor.rgb=mix(distant,local,blend)*(1.+clamp(1.25*relief,-.29,.32));`);
  };
  let anchor,east,north,previousImpact;
  const relative=new T.Vector3(),direction=new T.Vector3(),appearance={shade:0};
  const rotate=(axis,basis)=>new T.Vector3().addScaledVector(basis[0],axis.x)
    .addScaledVector(basis[1],axis.y).addScaledVector(basis[2],axis.z);
  function rebuild(up,impact){
    anchor=up.clone();
    east=new T.Vector3(-anchor.z,0,anchor.x).normalize();
    if(east.lengthSq()<.5)east.set(0,0,1);
    north=new T.Vector3().crossVectors(east,anchor).normalize();
    const [tileEast,tileNorth]=C.moonMap(anchor.toArray());
    const circumference=2*Math.PI*radius;
    // Keep fine detail fixed to the Moon as the geometry recentres. Subtract
    // whole common periods before conversion to Float32 for sub-metre UVs.
    const originEast=tileEast-tileEast%7680,originNorth=tileNorth-tileNorth%7680;
    const crater=impact?lunarImpactSize(impact):0;

    let low=0,high=0;
    for(let i=0;i<count;i++){
      const [x,z]=points[i];
      direction.copy(anchor).addScaledVector(east,x/radius).addScaledVector(north,z/radius).normalize();
      const [longitude,latitude]=C.moonMap(direction.toArray());
      const wraps=Math.round((longitude-tileEast)/circumference);
      chart[2*i]=wraps-longitude/circumference;
      chart[2*i+1]=latitude/circumference;
      // Remove unresolved bumps from the distant rings, not from the
      // simulation or the terrain beneath the feet.
      const weight=1-T.MathUtils.smoothstep(Math.hypot(x,z),1100,3000);
      appearance.shade=.28;
      let elevation=weight?weight*C.moonTerrain(longitude,latitude,appearance):0;
      const range=crater?Math.hypot(x,z)/crater:Infinity;
      if(range<1.2){
        const bowl=1-T.MathUtils.smoothstep(range,.12,.84);
        const rim=1-T.MathUtils.smoothstep(Math.abs(range-.87),0,.28);
        elevation+=crater*(.14*rim-.34*bowl);
        appearance.shade*=1-.63*bowl+.32*rim;
      }
      relative.copy(direction).multiplyScalar(radius+elevation);
      positions.set([relative.dot(east)*.001,(relative.dot(anchor)-radius)*.001,relative.dot(north)*.001],3*i);
      const gray=.28+(appearance.shade-.28)*weight;
      const value=gray*.74+Math.round(gray*7)/7*.26;
      colors.set([value*1.04,value,value*.94],3*i);
      uv.set([longitude-wraps*circumference-originEast,latitude-originNorth],2*i);
      if(Math.hypot(x,z)<750){low=Math.min(low,elevation);high=Math.max(high,elevation);}
    }
    for(const attribute of Object.values(geometry.attributes))attribute.needsUpdate=true;
    geometry.computeVertexNormals();
    ground.userData.relief={low,high,vertices:count};
    ground.userData.impactCrater=crater||null;
  }
  ground.userData.update=(up,basis,center,altitude,impact)=>{
    localBlend.value=1-T.MathUtils.smoothstep(altitude,180,3800);
    if(impact)up=new T.Vector3(...impact.point);
    if(!anchor||impact!==previousImpact||anchor.distanceTo(up)*radius>Math.min(625,Math.max(35,altitude*.35))){
      rebuild(up,impact);
      previousImpact=impact;
    }
    const upWorld=rotate(anchor,basis);
    ground.position.copy(center).addScaledVector(upWorld,radius*.001);
    ground.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(rotate(east,basis),upWorld,rotate(north,basis)));
  };
  return ground;
}

export function createLunarGlobe(){
  const light={value:new T.Vector3()},albedo={value:null},detailBlend={value:0},reliefBlend={value:0};
  const terrainCut={value:new T.Vector4(0,0,0,2)};
  const uFixedSun={value:new T.Vector3()},inverse=new T.Quaternion();
  const material=new T.ShaderMaterial({
    uniforms:{uEclipse:eclipse,light,albedo,detailBlend,terrainCut,reliefBlend,uFixedSun,uRegolith:{value:regolithMap()}},
    vertexShader:`
      uniform float reliefBlend;
      attribute vec4 terrain;
      varying vec3 lunarNormal;
      varying vec2 lunarUv;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main(){
        lunarNormal=normalize(mat3(modelMatrix)*mix(normal,terrain.xyz,reliefBlend));
        lunarUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position*(1.0+terrain.w*reliefBlend),1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`
      uniform vec3 light;
      uniform vec4 terrainCut;
      varying vec3 lunarNormal;
      varying vec2 lunarUv;
      #include <logdepthbuf_pars_fragment>
      ${moonLighting}
      ${lunarSurface}
      void main(){
        #include <logdepthbuf_fragment>
        vec3 n=normalize(lunarNormal);
        if(dot(n,terrainCut.xyz)>terrainCut.w)discard;
        gl_FragColor=vec4(paintedMoon((lunarUv-.5)*vec2(1.,.5),dot(n,light)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sphere=new T.SphereGeometry(1,64,40);
  sphere.setAttribute('terrain',new T.BufferAttribute(new Float32Array(sphere.attributes.position.count*4),4));
  const globe=new T.Mesh(sphere,material);
  globe.visible=false;
  let requested=false,timer=null,loadedAt=0,relief;
  async function load(refresh){
    const response=await fetch(new URL('./assets/moon-surface.webp',import.meta.url));
    if(!response.ok)return;
    const bytes=await RocketSurfaceCodec.readBytes(response.body,500000);
    const uri=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));
    try{
      const image=await new T.ImageLoader().loadAsync(uri);
      if(image.width!==mapWidth||image.height!==mapHeight)return;
      relief=createLunarRelief(image);
      const texture=new T.Texture(image);
      texture.colorSpace=T.SRGBColorSpace;
      texture.wrapS=T.RepeatWrapping;
      texture.anisotropy=4;
      texture.needsUpdate=true;
      albedo.value=texture;
      loadedAt=performance.now();
      function fade(now){
        if(!globe.visible||document.hidden)return;
        refresh();
        if(now-loadedAt<fadeMilliseconds)requestAnimationFrame(fade);
      }
      requestAnimationFrame(fade);
    }finally{URL.revokeObjectURL(uri);}
  }
  function update({position,radius,earth,north,sun,camera,pixels,moonAltitude,refresh}){
    globe.position.copy(position);
    globe.scale.setScalar(radius);
    const x=earth.clone().sub(position).normalize();
    const z=x.clone().cross(north).normalize(),y=z.clone().cross(x);
    globe.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
    light.value.copy(sun).normalize();
    uFixedSun.value.copy(light.value).applyQuaternion(inverse.copy(globe.quaternion).invert());
    globe.visible=true;
    detailBlend.value=albedo.value?
      (1-T.MathUtils.smoothstep(moonAltitude,20000000,maxDetailAltitude))*
      T.MathUtils.smoothstep(pixels,minDetailPixels,160)*
      T.MathUtils.smoothstep(performance.now()-loadedAt,0,fadeMilliseconds):0;
    // The orbit map still shows the whole disk after touchdown. Only
    // transition to the landing mesh for a physical camera near the surface.
    const local=camera.isOrthographicCamera?1:T.MathUtils.smoothstep(moonAltitude,8000,50000);
    reliefBlend.value=detailBlend.value*local*
      (1-T.MathUtils.smoothstep(moonAltitude,850000,2500000));
    globe.geometry=relief&&(reliefBlend.value>0||moonAltitude<=8000)?relief:sphere;
    if(requested)return;
    if(moonAltitude>=maxDetailAltitude||pixels<minDetailPixels||!new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    ).intersectsSphere(new T.Sphere(position,radius))){
      clearTimeout(timer);timer=null;return;
    }
    if(timer===null)timer=setTimeout(()=>{
      timer=null;
      if(!globe.visible||document.hidden)return;
      requested=true;
      load(refresh).catch(()=>{});
    },250);
  }
  globe.userData.update=update;
  globe.userData.detailBlend=detailBlend;
  globe.userData.terrainCut=terrainCut;
  return globe;
}
