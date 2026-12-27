import * as THREE from './vendor/three-0.185.1/three.module.min.js';

// Earth radii in the current world axes. Independent of the apparent sizes of
// both globes, and of whether the Moon is drawn as a disc or as terrain.
export const nightUniforms={
  uMoonSource:{value:new THREE.Vector4(0,0,0,0)},
  uToStars:{value:new THREE.Matrix3()},
  uStarlight:{value:0}
};
export const eclipse={value:1};

export const nightShader=`
uniform vec4 uMoonSource;
uniform mat3 uToStars;
uniform float uStarlight;
const vec3 moonTint=vec3(.73,.86,1.);
const vec3 galacticPole=vec3(0.,.939793,-.341743);

// Fitted to the unexposed band using 100k equal-area Fibonacci samples,
// with warm-core weight (1 + .54 * core). Omit moments below .001 and
// the mean already in the ambient floor. Cosine kernel l=1: 2/3, l=2: 1/4.
float starFill(vec3 normal){
  vec3 n=uToStars*normal;
  float h=dot(n,galacticPole);
  float z=dot(n,vec3(0.,.341743,.939793));
  return uStarlight*(.03127*n.x+.01413*(1.-3.*h*h)+.0041*(n.x*n.x-z*z));
}

// XYZ is the direction at the receiver. W is incident flux relative to a
// clear full Moon overhead, before the diffuse cosine or water reflection.
vec4 lunarRay(vec3 point){
  if(uMoonSource.w<=0.)return vec4(0.);
  vec3 offset=uMoonSource.xyz-point;
  float d2=max(1.,dot(offset,offset));
  vec3 l=offset*inversesqrt(d2);
  float r=max(1.,length(point));
  float h=dot(point/r,l);
  float limb=-sqrt(max(0.,1.-1./(r*r)));
  float disk=.2727*inversesqrt(d2);
  float visible=smoothstep(limb-disk,limb+disk,h);
  float air=1.-smoothstep(1.,1.003,r);
  float extinction=mix(1.,mix(.14,1.,smoothstep(-.03,.52,h)),air);
  return vec4(l,uMoonSource.w*(3640.42/d2)*visible*extinction);
}
vec3 moonDiffuse(vec4 ray,vec3 normal){
  return moonTint*(ray.w*max(0.,dot(normal,ray.xyz)));
}
`;

const axes=new THREE.Matrix4(),fixedToWorld=new THREE.Quaternion(),moon=new THREE.Vector3();
const base=[0,1,2].map(()=>new THREE.Vector3());
const referenceAxes=new WeakMap();
export function orientNight(frame,flight,rotation,stars,north){
  const {uMoonSource,uToStars,uStarlight}=nightUniforms;
  uMoonSource.value.set(0,0,0,0);
  stars.quaternion.identity();
  eclipse.value=1;
  uStarlight.value=frame?1:0;
  if(!frame){uToStars.value.identity();return;}
  const light=window.RocketSky.moonlight(frame);
  eclipse.value=light.visibility;
  moon.fromArray(frame.moon).applyQuaternion(rotation).multiplyScalar(1000/window.RocketParts.R);
  uMoonSource.value.set(moon.x,moon.y,moon.z,light.flux);

  if(flight.lunar){
    // Inertial map axes expressed in the current east/up/north frame.
    // Undo the mission-specific map orientation before applying the camera.
    const {mapAxes}=flight.lunar;
    const basis=flight.sky.mapBasis;
    const S=window.RocketSurface;
    let reference=referenceAxes.get(mapAxes);
    if(!reference){
      reference=mapAxes.map(v=>S.fromGeocentric(...v));
      referenceAxes.set(mapAxes,reference);
    }
    for(let j=0;j<3;j++){
      const axis=base[j].set(0,0,0);
      for(let i=0;i<3;i++)axis.addScaledVector(moon.fromArray(basis[i]),reference[i][j]);
    }
    fixedToWorld.setFromRotationMatrix(axes.makeBasis(...base)).normalize();
  }else fixedToWorld.setFromAxisAngle(north,frame.angle);
  stars.quaternion.copy(rotation).multiply(fixedToWorld);
  uToStars.value.setFromMatrix4(axes.makeRotationFromQuaternion(stars.quaternion)).transpose();
}
