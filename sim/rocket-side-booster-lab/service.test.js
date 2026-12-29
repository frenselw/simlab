'use strict';
const assert=require('node:assert/strict');
const C=require('./celestial'),L=require('./lunar-flight'),{Controller}=require('./ui-runtime'),M=require('./model'),P=require('./parts');
const bytes=require('node:zlib').gunzipSync(require('node:fs').readFileSync(__dirname+'/assets/lunar-ephemeris.bin.gz'));
const table=C.ephemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const R=require('./recovery');
function orbit(service,type='lunar-orbit-start'){
  const c=new Controller();
  c.lunarTable=table;
  assert(c.command({type,service}));
  return c;
}
function check(f){
  const job=L.preflight(f,table);
  let result;
  do{result=job.next();}while(!result.done);
  return result.value;
}
function advance(c,t){return L.advance(c.state,t,200000,table);}
for(const service of ['standard','deep']){
  const spec=P.services[service];
  for(const n of [1,2])for(const boosters of [0,2,4]){
    const craft={...P.emptyCraft(0),capsule:true,boosters,separator:n===2,
      stages:Array.from({length:n},()=>({engine:0,large:2,small:0}))};
    const base=M.flight(craft),f=M.flight({...craft,service});
    assert.equal(P.mass(f)-P.mass(base),spec.dry+spec.fuel);
    assert(P.twr(f.craft)<P.twr(craft));
    f.active=n-1;f.separated=n===2;
    if(boosters)f.boosters.status='jettisoned';
    f.status='flying';f.state=[P.R+300000,0,0,0,7700,0];
    const before=P.mass(f);
    assert(R.separate(f,M.flight));
    assert.equal(R.mass(f)+P.mass(f.upperStage),before);
    assert(!P.release(f));
    M.advance({flight:f,phase:'coast'},5.2,10000);
    assert.equal(f.service.wing,1);
    f.controls.lit=true;f.controls.throttle=1;
    M.advance({flight:f,phase:'ascent'},.2,1000);
    assert(f.service.fuel<spec.fuel);
    assert.equal(f.capsule.fuel,30);
    assert(!P.release(f));
    f.controls.lit=false;
    const p=f.state.slice(3).map(x=>x*R.mass(f));
    assert(P.release(f));
    const drop=f.releasedService;
    p.forEach((v,i)=>assert(Math.abs(v-f.state[i+3]*R.mass(f)-drop.state[i+3]*(drop.dry+drop.fuel))<1e-6));
    assert(!P.release(f));
    M.advance({flight:f,phase:'coast'},4,4000);
    assert(!R.contact(f,drop));
    assert.equal(drop.t,f.t);
    assert(P.clear(f));
  }
  {
    const c=orbit(service),f=c.state.flight;
    assert(c.command({type:'moon-takeover'}));
    f.capsule.fuel=249.99;
    assert(check(f));
    f.capsule.fuel=250;
    assert.equal(check(f),'');
    const task=L.preflight(f,table);
    task.next();
    c.command({type:'control',key:'angle',value:90});
    let result;
    do{result=task.next();}while(!result.done);
    assert(result.value);
    assert(!c.command({type:'service-land'}));
    assert(!c.running);
    advance(c,20);
    c.command({type:'control',key:'throttle',value:1});
    assert(c.command({type:'ignite'}));
    advance(c,400);
    assert.equal(f.service.fuel,0);
    assert.equal(f.capsule.fuel,250);
    assert(!c.command({type:'ignite'}));
    assert(advance(c,1).elapsed>.99);
  }
  for(const fps of [30,60,120]){
    const c=orbit(service),f=c.state.flight,t=f.t;
    assert(c.command({type:'moon-takeover'}));
    assert(c.command({type:'service-release'}));
    c.command({type:'control',key:'angle',value:86});
    for(let i=0;i<3*fps;i++)advance(c,1/fps);
    assert(f.t>t+2.99&&P.clear(f));
  }
  for(const wait of ['launch',0,600,1200,1800,2400,3000,3600,4200,4800,5200,5400,6000,6600,7100,12000,84000]){
    const c=orbit(service,wait==='launch'?'lunar-landing-launch':'lunar-orbit-start'),f=c.state.flight;
    if(wait)advance(c,wait==='launch'?438905:wait);
    assert.equal(f.lunar.handoff,'ready');
    assert.equal(f.capsule.fuel,260);
    assert.equal(f.service.fuel,spec.fuel);
    assert.equal(check(f),'',service+' '+wait);
    let draws=0;
    c.render=()=>{draws++;assert(c.running);};
    assert(c.command({type:'service-land'}));
    assert.equal(draws,1);
    assert(!c.command({type:'service-land'}));
    assert(!f.service&&f.releasedService);
    if(!wait){
      for(let i=0;i<180;i++)advance(c,1/60);
      assert.equal(f.lunar.handoff,'auto');
    }
    advance(c,10000);
    assert.equal(f.lunar.outcome,'moon-landed',service+' '+wait);
    console.log(service,wait,f.lunar.outcome,f.capsule.fuel.toFixed(2));
  }
}
