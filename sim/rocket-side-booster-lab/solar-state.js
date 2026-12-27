// All state vectors use geometric ICRF axes, metres and seconds from the TDB epoch.
export const AU=149597870700,DAY=86400;
const obliquity=23.43929111*Math.PI/180,cos=Math.cos(obliquity),sin=Math.sin(obliquity);
export const plane=(x,y,z)=>[x/AU,(y*cos+z*sin)/AU];
export function relative(q,sun){return q.map((x,i)=>x-sun[i]);}
export function elements(q,mu){
  const [x,y,z,u,v,w]=q,r=Math.hypot(x,y,z),speed=Math.hypot(u,v,w);
  if(!(r>0&&mu>0&&Number.isFinite(r+speed+mu)))return null;
  const h=Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
  const radial=(x*u+y*v+z*w)/r,p=h*h/mu,energy=speed*speed/2-mu/r;
  const a=(speed*speed-mu/r)/mu,b=radial*r/mu;
  const e=Math.hypot(a*x-b*u,a*y-b*v,a*z-b*w);
  const result={r,speed,radial,peri:null,apo:null,period:null};
  if(p<1e-14*r)return result;
  result.peri=p/(1+e);
  if(energy*r/mu < -1e-8){
    const a=-mu/(2*energy);
    result.apo=a*(1+e);
    result.period=2*Math.PI*Math.sqrt(a*a*a/mu);
  }
  return result;
}
export function solarFrame(f,table,L,C){
  const t=L.epoch(f)+f.t,sun=table.body(t,1),ship=relative(f.eci,sun);
  return {t,ship,earth:sun.map(x=>-x),moon:relative(table.body(t,0),sun),orbit:elements(ship,C.SUN)};
}
export function snapshot(f,L){
  const burning=!!(f.controls.lit||f.lunar.braking);
  const deep=Math.hypot(...f.eci.slice(0,3))>2e7&&f.moon.height>8e7;
  const local=f.moon.bound&&f.moon.ha<5e5;
  const limit=L.flightLimit(f),horizon=burning?10800:local?Math.min(f.moon.period*1.02,10800):
    deep&&!f.lunar.maneuver&&!f.lunar.guided?90*DAY:10*DAY;
  return {q:f.eci.slice(),start:f.t,epoch:L.epoch(f),end:Math.min(limit,f.t+horizon),
    limit,deep,burning,flyby:!f.lunar.freeReturn&&!f.lunar.landingMission,met:!!(f.lunar.closest?.height<=8e7)};
}

// Each output sample contains mission time, position and velocity. Hermite
// interpolation lets the moving ship join a coast curve between output points.
export function joinIndex(data,t,ship,tolerance){
  if(!data?.length||t<data[0]||t>=data[data.length-7])return -1;
  let lo=0,hi=data.length/7-1;
  while(hi-lo>1){const mid=(hi+lo)>>1;if(data[mid*7]>t)hi=mid;else lo=mid;}
  const a=7*lo,b=7*hi,h=data[b]-data[a],u=(t-data[a])/h;
  let error=0;
  for(let i=1;i<=3;i++){
    const value=data[a+i]+u*u*(3-2*u)*(data[b+i]-data[a+i])+
      h*u*(1-u)*((1-u)*data[a+i+3]-u*data[b+i+3]);
    error+=(value-ship[i-1])**2;
  }
  return error<=tolerance*tolerance?b:-1;
}
