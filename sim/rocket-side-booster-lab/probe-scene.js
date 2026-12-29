import * as T from './vendor/three-0.185.1/three.module.min.js';
import {lost} from './solar-probe.js';
import {AU} from './solar-state.js';

// One sky draw. All disc tests use the sine of the angular radius, including
// near the limb. The photosphere texture lives in the Sun's frame.
const skyFragment=`
varying vec3 dir;
uniform float size,time,detail,flare;
uniform vec3 sun;
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
  vec3 ray=normalize(dir);
  float d=dot(ray,sun),s=length(cross(ray,sun)),r=s/size;
  float edge=max(.001,fwidth(r)*.65);
  vec3 color=mix(vec3(.016,.035,.094),vec3(.089,.117,.21),.5+.5*ray.y);
  vec2 star=vec2(atan(ray.x,ray.z),asin(clamp(ray.y,-1.,1.)))*130.;
  float seed=hash(floor(star));
  if(seed>.972)color+=vec3(.85,.91,1.)*(.25+seed*.5)*(1.-smoothstep(.0,.18,length(fract(star)-.5)))/(1.+size*24.);
  if(d>0.){
    color+=vec3(.55,.22,.057)*exp(-max(0.,r-1.)*.95)*smoothstep(.0,.25,d);
    color+=vec3(.29,.106,.043)*exp(-s*4.)*d;
    vec2 uv=vec2(ray.x,dot(ray,vec3(0.,-sun.z,sun.y)))/size;
    float a=atan(uv.y,uv.x);
    if(r>1.&&r<2.8){
      float streak=.75+.23*sin(a*19.+sin(a*7.))+.1*sin(a*43.);
      color+=vec3(.95,.5,.14)*streak*exp(-6.*(r-1.));
      if(flare>0.){
        float arc=abs(length(uv-vec2(.87,.38))-.265-.014*sin(17.*a+time));
        float arc2=abs(length(uv-vec2(-.92,-.16))-.17+.009*sin(28.*a-time));
        color+=vec3(1.,.43,.09)*flare*exp(-min(arc,arc2)*66.);
      }
    }
    if(r<1.+edge){
      float z=sqrt(max(0.,1.-r*r));
      vec3 surface=mix(vec3(1.,.48,.065),vec3(1.,.93,.62),sqrt(z));
      if(detail>.0){
        vec2 p=uv*4.+vec2(z*.7,sin(time)*.11);
        float field=noise(p)*.56+noise(p*2.6+noise(p)*1.4)*.3+noise(p*7.+cos(time)*.3)*.14;
        float island=smoothstep(.39,.42,field)+.6*smoothstep(.53,.55,field)+.4*smoothstep(.65,.675,field);
        surface+=detail*(island-1.25)*vec3(.0,.127,.24);
        float spot=min(length(uv-vec2(.48,.27)),min(length(uv-vec2(.41,.23))*1.45,length(uv+vec2(.65,.34))*.92));
        surface=mix(surface,vec3(.52,.17,.05),detail*.78*(1.-smoothstep(.016,.037,spot)));
      }
      color=mix(color,surface,1.-smoothstep(1.-edge,1.+edge,r));
    }
  }
  gl_FragColor=vec4(color,1.);
}`;

function craft(sun){
  // Single static vertex-colour batch for the shield, foil, optics and truss.
  const positions=[],colors=[],normals=[],zones=[];
  const dark=0x20424a,gold=0xe9a348,ivory=0xfff3ce,blue=0x4b94aa;
  function part(g,color,x,y,z,angle=0,zone=0){
    const flat=g.index?g.toNonIndexed():g;
    flat.rotateZ(angle);flat.translate(x,y,z);flat.computeVertexNormals();
    const c=new T.Color(color).convertLinearToSRGB();
    positions.push(...flat.attributes.position.array);normals.push(...flat.attributes.normal.array);
    for(let i=0;i<flat.attributes.position.count;i++){colors.push(c.r,c.g,c.b);zones.push(zone);}
    if(flat!==g)flat.dispose();g.dispose();
  }
  const ring=(a,b,h,y,c,n=24,zone=0)=>part(new T.CylinderGeometry(a,b,h,n),c,0,y,0,0,zone);
  const box=(w,h,l,c,x,y,z,a=0)=>part(new T.BoxGeometry(w,h,l),c,x,y,z,a);
  ring(1.13,1.22,.1,.92,ivory,48,1);ring(1.22,1.19,.09,.83,gold,48,1);
  ring(1.19,1.09,.06,.755,dark,48,1);ring(.69,.54,.15,.66,ivory);
  // Stiffening rings and a radial frame on the insulated back of the disc.
  for(const size of [.72,1.03,1.13]){
    const hoop=new T.TorusGeometry(size,.018,5,48);
    hoop.rotateX(Math.PI/2);part(hoop,size===1.13?gold:0x658582,0,.71,0);
  }
  for(let j=0;j<12;j++){
    const a=j*Math.PI/6;
    const brace=new T.BoxGeometry(.64,.036,.028);brace.rotateY(-a);
    part(brace,0x638081,.8*Math.cos(a),.692,.8*Math.sin(a));
    part(new T.SphereGeometry(.033,6,4),gold,1.03*Math.cos(a),.684,1.03*Math.sin(a));
  }
  ring(.49,.49,.88,.08,gold,10);ring(.53,.53,.07,.48,dark,10);
  ring(.51,.51,.12,-.32,ivory,10);ring(.36,.31,.13,-.44,dark);
  ring(.18,.31,.27,-.63,0x546076);ring(.32,.32,.05,-.77,gold);ring(.28,.28,.06,-.78,0x142434);
  for(const sign of [-1,1]){
    box(.055,.86,.055,ivory,sign*.71,.36,0,-sign*.56);
    box(.52,.055,.11,dark,sign*.68,.04,0);
    box(.34,.14,.88,gold,sign*.86,.03,0);
    for(let i=0;i<5;i++)box(.28,.16,.142,blue,sign*.86,.03,.16*(i-2));
    box(.08,.8,.12,ivory,sign*.4,.02,.25);
    box(.075,.57,.08,dark,sign*.4,-.54,.06,-sign*.17);
    part(new T.SphereGeometry(.069,10,8),gold,sign*.35,-.82,.06);
    for(let i=0;i<5;i++)box(.04,.08,.045,ivory,sign*.22,-.16+.11*i,.45);
  }
  box(.33,.26,.16,dark,0,.14,.48);box(.23,.13,.18,0x69e7dc,0,.14,.48);
  const g=new T.BufferGeometry();
  for(const [key,arr,n] of [['position',positions,3],['normal',normals,3],['tint',colors,3],['zone',zones,1]])
    g.setAttribute(key,new T.Float32BufferAttribute(arr,n));
  return new T.Mesh(g,new T.ShaderMaterial({
    uniforms:{sun:{value:sun},hot:{value:0},strength:{value:1}},
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 tint;attribute float zone;varying vec3 c,n,v;varying float shield;
      void main(){c=tint;shield=zone;n=mat3(modelMatrix)*normal;vec4 p=modelMatrix*vec4(position,1.);v=cameraPosition-p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      uniform vec3 sun;uniform float hot,strength;varying vec3 c,n,v;varying float shield;
      void main(){
        vec3 N=normalize(n);float diffuse=dot(N,sun);
        float rim=pow(1.-max(0.,dot(N,normalize(v))),3.);
        vec3 shade=c*(vec3(.56,.65,.76)+vec3(.56,.44,.22)*smoothstep(-.04,.1,diffuse)*strength);
        shade+=vec3(.93,.69,.31)*rim*.72+vec3(1.,.26,.04)*hot*shield*(.29+rim);
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(shade,1.);
      }`
  }));
}
export function probeScene(renderer){
  const world=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.05,100);
  const sun=new T.Vector3(0,.238,-1).normalize(),up=new T.Vector3(0,1,0);
  const uniforms={sun:{value:sun},size:{value:0},time:{value:0},detail:{value:0},flare:{value:0},tan:{value:new T.Vector2()},basis:{value:new T.Matrix3()}};
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,
    vertexShader:`uniform mat3 basis;uniform vec2 tan;varying vec3 dir;void main(){dir=basis*vec3((position.xy+vec2(0.,.31))*tan,-1.);gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:skyFragment,depthWrite:false,depthTest:false}));
  sky.frustumCulled=false;sky.renderOrder=-10;
  const body=craft(sun);
  const plume=new T.Mesh(new T.CylinderGeometry(.216,.58,1,24,1,true),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying float plumeHeight;
      void main(){
        plumeHeight=position.y+.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`
      #include <logdepthbuf_pars_fragment>
      varying float plumeHeight;
      void main(){
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(mix(vec3(.1,.5,1.),vec3(.95,1.,1.),plumeHeight*plumeHeight),plumeHeight*plumeHeight);
      }`
  }));
  const g=new T.BufferGeometry(),sparks=new T.Points(g,new T.PointsMaterial({color:0xff9843,size:.075,transparent:true}));
  const points=new T.Float32BufferAttribute(new Float32Array(72),3);
  g.setAttribute('position',points);sparks.frustumCulled=false;
  world.add(body,sky,plume,sparks);
  let width,height,dpr,death,last,detail=false,flare=false;
  function draw(f,w,h,view,now,reduced){
    if(!w||!h)return;
    if(w!==width||h!==height||dpr!==devicePixelRatio){
      width=w;height=h;
      dpr=devicePixelRatio;
      renderer.setDrawingBufferSize(w,h,Math.min(dpr,1.5,Math.sqrt(1700000/(w*h))));
    }
    const yaw=view.yaw,pitch=view.pitch;
    const distance=11*Math.max(1,h/w*.74)/view.zoom;
    camera.aspect=w/h;
    // Carry the camera up vector through zenith and nadir. A world-up
    // lookAt would reverse the entire image when crossing either pole.
    camera.rotation.set(-pitch,yaw,0,'YXZ');
    camera.position.set(0,0,distance).applyQuaternion(camera.quaternion);
    camera.setViewOffset(w,h,0,-.155*h,w,h);
    camera.updateMatrixWorld();
    const k=Math.tan(camera.fov*Math.PI/360),s=f.light.rho;
    uniforms.basis.value.setFromMatrix4(camera.matrixWorld);
    uniforms.tan.value.set(k*w/h,k);
    uniforms.size.value=Math.sin(s);
    uniforms.time.value=reduced?0:f.t/32000;
    const px=h*Math.tan(s)/k,dt=Math.min(1,(now-(last||now-250))/250);last=now;
    detail=px>(detail?54:64);flare=px>(flare?153:180);
    const cheap=px*px> w*h*.32||view.slow;
    for(const [u,on] of [[uniforms.detail,detail&&!cheap],[uniforms.flare,flare&&!cheap]]){
      u.value+=Math.sign(+on-u.value)*Math.min(dt,Math.abs(+on-u.value));
    }
    const angle=f.offset*Math.PI/180;
    const axis=sun.clone().multiplyScalar(Math.cos(angle));axis.x=Math.sin(angle);
    body.quaternion.setFromUnitVectors(up,axis);
    body.material.uniforms.hot.value=T.MathUtils.smoothstep(f.shield,1000,1410);
    body.material.uniforms.strength.value=1+.45*T.MathUtils.smoothstep(AU/f.o.r,3,24);
    body.visible=!lost(f);
    plume.visible=f.lit&&f.throttle>0;
    plume.quaternion.copy(body.quaternion);plume.scale.y=.3+f.throttle*1.2;
    plume.position.copy(axis).multiplyScalar(-.8-plume.scale.y*.5);
    if(!body.visible&&!death)death=now;
    const age=(now-death)/1000;
    sparks.visible=!!death&&!reduced&&age<1.4;
    if(sparks.visible){
      for(let i=0;i<24;i++)points.setXYZ(i,age*(2+Math.sin(i*7)*3),age*Math.cos(i*13)*2,age*Math.sin(i)*2);
      points.needsUpdate=true;sparks.material.opacity=1-age/1.4;
    }
    renderer.render(world,camera);
    return sparks.visible;
  }
  return {draw,dispose(){for(const m of world.children){m.geometry.dispose();m.material.dispose();}}};
}
