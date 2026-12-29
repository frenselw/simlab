import {AU,DAY,relative,elements} from './solar-state.js';
import {radius,heat,irradiance,visibility} from './solar-thermal.js';

export const ve=300*9.80665,epoch=50*DAY;
const dry=220,deg=Math.PI/180;
export const remainingDv=f=>ve*Math.log1p(f.fuel/dry);
export const signed=x=>((x%360+540)%360)-180;

let serial=0;
export function probe(table,C){
  const start=[.3*AU,0,0,0,29066.88293385184,0];
  const f={kind:'probe',epoch,id:++serial,t:0,end:Math.min(C.MAX_TIME-epoch,20*DAY),
    q:C.add(start,table.body(epoch,1)),shield:528,bus:257,maxShield:528,maxBus:257,
    sd:0,bd:0,offset:0,rate:0,target:0,auto:true,throttle:1,lit:false,fuel:260,dv:0,
    warp:DEFAULT_RATE,run:false,stage:'ready',events:[],trail:[],revision:0};
  update(f,table,C);
  return f;
}
function frame(table,C,q,t,previous){
  const ship=relative(q,table.body(epoch+t,1)),o=elements(ship,C.SUN);
  const axis=C.scale(ship.slice(0,3),-1/o.r);
  const tv=C.add(ship.slice(3),axis,o.radial),speed=C.norm(tv);
  const tangent=speed>.01?C.scale(tv,1/speed):C.unit(C.cross(C.cross(axis,previous||[0,1,0]),axis));
  // Leave the inner-system model before a terrestrial or lunar close encounter.
  const earth=C.norm(q.slice(0,3));
  const moon=earth<6e8?C.norm(relative(q,table.body(epoch+t,0)).slice(0,3)):Infinity;
  return {ship,o,axis,tangent,speed,uncertain:speed<=.01,earth,moon};
}
function light(frame,angle,q,t,table,C){
  const {axis,o}=frame;
  // Both occultors stay beyond the Sun for the inner orbit. Reject by
  // range before doing the more expensive finite-disc intersection test.
  const visible=C.norm(q.slice(0,3))>o.r+5e8?1:visibility(C,axis,o.r,[
    [C.scale(q.slice(0,3),-1),6371000],[relative(table.body(epoch+t,0),q).slice(0,3),C.MOON_RADIUS]]);
  return {...irradiance(o.r,angle,visible),visible};
}
export function update(f,table,C){
  Object.assign(f,frame(table,C,f.q,f.t,f.tangent));
  f.light=light(f,f.offset,f.q,f.t,table,C);
  f.minimum=Math.min(f.minimum??Infinity,f.o.r);
  if(!f.trail.length||f.t-f.trail.at(-1).t>=600)record(f);
}
function record(f){
  if(f.trail.at(-1)?.t===f.t)return;
  if(f.trail.length>=4096)f.trail=f.trail.filter((p,i)=>p.special||!(i%2));
  f.trail.push({t:f.t,x:f.ship[0],y:f.ship[1],z:f.ship[2]});
}
function log(f,name){
  if(f.events.length===128)f.events.shift();
  f.events.push({t:f.t,name});
}
export const DEFAULT_RATE=50000;
export const rates=Object.freeze([1,5,10,20,50,100,200,500,1000,5000,10000,20000,DEFAULT_RATE,100000,200000]);
export const turning=f=>Math.abs(signed(f.target-f.offset))>1e-6||Math.abs(f.rate)>1e-6;
export const lost=f=>['盾體失效','艙體失效','進入光球'].includes(f.ended);
export function command(f,type,value){
  if(f.ended)return false;
  if(type==='pause'){f.run=false;return true;}
  if(type==='play'){
    if(f.stage==='ready')f.stage='flight';
    f.run=true;f.stop='';return true;
  }
  if(type==='warp'&&rates.includes(value)){
    f.warp=value;return true;
  }
  if(type==='manual'||type==='shield'){
    if(type==='shield'&&f.lit){f.lit=false;log(f,'關機');}
    f.auto=type==='shield';f.warp=1;f.run=false;
    f.stage='flight';f.stop='';f.target=f.auto?0:f.offset;
    f.guide=false;f.align=false;f.revision++;
    log(f,f.auto?'回復向日':'手動操控');return true;
  }
  if(f.auto)return false;
  if(type==='angle'&&Number.isFinite(value)||type==='retro'&&!f.uncertain&&!f.lit){
    f.target=type==='retro'?-90:signed(value);
    f.guide=type==='retro';f.align=f.guide&&turning(f);if(f.align)f.warp=5;
    if(f.guide){f.throttle=1;f.run=turning(f);f.stop=f.run?'':'轉向完成';}
    else f.stop='';
    return true;
  }
  if(type==='throttle'&&Number.isFinite(value)&&value>=0&&value<=1){f.throttle=value;return true;}
  if(type==='ignite'&&!f.lit&&f.fuel>0&&!f.align){
    f.lit=true;f.run=true;f.dv=0;f.stop='';f.revision++;log(f,'點火');return true;
  }
  if(type==='cut'&&f.lit){
    f.lit=f.guide=f.run=false;f.warp=1;f.stop='已關機';f.revision++;log(f,'關機');return true;
  }
  return false;
}
export function limit(f){
  // These caps only affect wall time. Every integration step still checks events.
  if(turning(f))return 20;
  if(f.lit)return 200;
  if(f.shieldHot||f.busHot||f.damaging)return 1000;
  if(f.light.exposed>0)return f.o.r<.1*AU?500:10000;
  return rates.at(-1);
}
// Accelerate, coast, brake. Re-plan from the stopping position on a reversal.
function motion(f,h){
  if(!turning(f))return [f.target,0];
  const delta=signed(f.target-f.offset),v=f.rate,a=20;
  const sign=Math.sign(delta-v*Math.abs(v)/(2*a))||Math.sign(v)||1;
  const peak=Math.min(12,Math.sqrt(Math.max(0,a*delta*sign+v*v/2)));
  const accel=Math.max(0,(peak-sign*v)/a);
  const cruise=Math.max(0,(delta*sign-(2*peak*peak-v*v)/(2*a))/(peak||1));
  if(h>=accel+cruise+peak/a)return [f.target,0];
  const t=Math.min(h,accel),u=Math.min(h-t,cruise),b=h-t-u;
  return [signed(f.offset+v*t+sign*(a*t*t/2+peak*(u+b)-a*b*b/2)),v+sign*a*(t-b)];
}
function trial(f,h,table,C,force){
  const [offset,rate]=motion(f,h),angle=signed(f.offset+signed(offset-f.offset)*.5);
  const mass=dry+f.fuel,used=Math.min(f.fuel,force*h/ve);
  const q=C.rk4((time,state)=>{
    const a=C.gravity(table,epoch+time,state.slice(0,3));
    if(!force)return [...state.slice(3),...a];
    const {axis,tangent}=frame(table,C,state,time,f.tangent);
    const dir=C.add(C.scale(axis,Math.cos(angle*deg)),tangent,Math.sin(angle*deg));
    return [...state.slice(3),...C.add(a,dir,force/(mass-force*(time-f.t)/ve))];
  },f.t,f.q,h);
  const t=f.t+h,coords=frame(table,C,q,t,f.tangent);
  const endLight=light(coords,offset,q,t,table,C);
  const mid=irradiance((f.o.r+coords.o.r)/2,angle,(f.light.visible+endLight.visible)/2);
  const thermal=heat(f,mid,h);
  return {t,end:f.end,q,offset,rate,...coords,light:endLight,...thermal,fuel:f.fuel-used,
    dv:f.dv-ve*Math.log1p(-used/mass)};
}
function terminal(f){
  return f.o.r<=radius+.001?'進入光球':f.sd>=100?'盾體失效':f.bd>=25?'艙體失效':
    f.earth<=2e7?'接近地球，超出探測範圍':f.moon<=8e7?'接近月球，超出探測範圍':
    f.t>=f.end-1e-7?'觀察期結束':'';
}
function event(f,n){
  return terminal(n)||(!f.busHot&&n.bus>=335?'艙溫過高':
    !f.shieldHot&&n.shield>=1390?'盾溫過高':
    !f.damaging&&(n.shield>=1410||n.bus>=365)?'開始累積熱損傷':
    !f.passed&&n.o.r<.1*AU&&f.o.radial<0&&n.o.radial>=0?'近日點':
    f.guide&&f.lit&&n.dv>=1200-1e-8?'已推進 1.2 km/s':
    f.lit&&n.fuel<1e-9?'燃料用盡':f.align&&!turning({...n,target:f.target})?'轉向完成':'');
}
function step(f,dt,table,C){
  const force=f.lit?3000*f.throttle:0;
  const fine=force||turning(f)||f.damaging||f.shield>=1409||f.bus>=364;
  const local=Math.min(60,f.earth<6e8?1:60,.01*Math.sqrt(f.o.r**3/C.SUN),.03*f.o.r/Math.max(1,f.o.speed));
  let h=Math.min(dt,local,f.end-f.t,fine?.1:f.light.exposed||f.shield>1389||f.bus>334?1:60);
  if(force){
    h=Math.min(h,f.fuel*ve/force);
    if(f.guide)h=Math.min(h,(dry+f.fuel)*-Math.expm1((f.dv-1200)/ve)*ve/force);
  }
  if(!(h>0))throw Error('Invalid probe step');
  const at=duration=>trial(f,duration,table,C,force);
  let n=at(h);
  // A graze may enter and leave the photosphere inside one integration step.
  if(f.o.radial<0&&n.o.radial>=0&&f.o.r-radius<2*f.o.speed*h){
    let lo=0,hi=h;
    for(let j=0;j<30;j++){const m=(lo+hi)/2;if(at(m).o.radial<0)lo=m;else hi=m;}
    const closest=at(hi);
    if(closest.o.r<=radius+.001){h=hi;n=closest;}
  }
  if(h>1&&(n.shield>1390&&!f.shieldHot||n.bus>=335&&!f.busHot||n.shield>=1410||n.bus>=365||n.light.visible!==f.light.visible)){
    h=1;n=at(h);
  }
  let reason=event(f,n);
  if(reason){
    let lo=0,hi=h;
    for(let i=0;i<32;i++){
      const mid=(lo+hi)/2,p=at(mid);
      if(event(f,p)){hi=mid;n=p;}else lo=mid;
    }
    reason=event(f,n);
  }
  if(!Number.isFinite(n.o.r+n.o.speed+n.shield+n.bus+n.fuel)||n.fuel<0)throw Error('Invalid probe state');
  Object.assign(f,n);
  f.maxShield=Math.max(f.maxShield,f.shield);f.maxBus=Math.max(f.maxBus,f.bus);
  f.minimum=Math.min(f.minimum,f.o.r);
  f.warm=f.shield>=(f.warm?1310:1330);
  f.shieldHot=f.shield>=(f.shieldHot?1370:1390);
  f.busHot=f.bus>=(f.busHot?325:335);
  f.damaging=f.shield>=1410||f.bus>=365;
  if(reason){
    f.run=false;f.stop=reason;f.stops=(f.stops||0)+1;
    if(terminal(f)){f.ended=reason;f.lit=false;}
    if(reason==='近日點')f.passed=f.t;
    if(reason==='轉向完成'){f.align=false;f.warp=1;}
    if(reason==='已推進 1.2 km/s'){f.guide=false;f.warp=1;}
    if(reason==='燃料用盡'){f.lit=f.guide=false;f.fuel=0;f.warp=1;f.revision++;}
    if(f.busHot||f.shieldHot)f.warp=1;
    log(f,reason);
  }
  if(reason||f.t-f.trail.at(-1).t>=600)record(f);
  if(f.passed===f.t||f.ended)f.trail.at(-1).special=true;
}
export function advance(f,table,C,seconds,budget=800,deadline=Infinity,wall=false){
  const start=f.t;
  for(let i=0;f.run&&!f.ended&&seconds>1e-8&&i<budget;i++){
    if(i&&performance.now()>=deadline)break;
    const rate=wall?Math.min(f.warp,limit(f)):1,t=f.t;
    step(f,seconds*rate,table,C);
    seconds-=(f.t-t)/rate;
  }
  return f.t-start;
}
