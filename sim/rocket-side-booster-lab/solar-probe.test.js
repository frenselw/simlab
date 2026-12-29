'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./celestial'),bytes=require('node:zlib').gunzipSync(require('node:fs').readFileSync(__dirname+'/assets/lunar-ephemeris.bin.gz'));
const table=C.ephemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const AU=149597870700;
let probe,command,advance,update,epoch,limit,heat,visibility,radius,irradiance,coast;
test.before(async()=>{
  ({probe,command,advance,update,epoch,limit}=await import('./solar-probe.js'));
  ({heat,visibility,radius,irradiance}=await import('./solar-thermal.js'));
  ({coast}=await import('./solar-forecast.js'));
});
function act(f,key,x){assert(command(f,key,x),key);}
function go(f,t=2e6){
  act(f,'play');
  advance(f,table,C,t,500000);
  assert(Number.isFinite(f.shield+f.bus+f.o.r));
}
const close=(x,y,tol)=>assert(Math.abs(x-y)<tol,x+' vs '+y);
test('Wall-time warp keeps perihelion, thermal and end stops with bounded frames',()=>{
  const f=probe(table,C);
  assert.equal(f.warp,50000);assert(!command(f,'warp',200001));
  assert.equal(limit({...f,light:{exposed:1}}),10000);
  act(f,'warp',200000);act(f,'play');
  advance(f,table,C,1,800,-1,true);assert(f.t<=60);
  let frames=0;
  while(f.run&&frames++<180)advance(f,table,C,1/30,800,Infinity,true);
  assert.equal(f.stop,'近日點');close(f.o.r/AU,.05,.00001);close(f.o.radial,0,.001);
  assert.equal(f.warp,200000);
  const hot=structuredClone(f);
  act(hot,'manual');act(hot,'warp',200000);act(hot,'angle',180);act(hot,'play');
  for(let i=0;hot.run&&i<60;i++)advance(hot,table,C,1/30,800,Infinity,true);
  assert.equal(hot.stop,'艙溫過高');close(hot.bus,335,.001);
  act(f,'play');
  for(let i=0;f.run&&i<90;i++)advance(f,table,C,1/30,800,Infinity,true);
  assert.equal(f.ended,'觀察期結束');
});
function burn(){
  const f=probe(table,C);
  act(f,'manual');act(f,'retro');go(f,25);
  close(f.t,8.1,.001);assert(!f.run&&!f.align&&f.guide);
  act(f,'retro');assert(!f.align);
  act(f,'ignite');go(f,300);
  assert(f.lit&&!f.run);close(f.dv,1200,.001);
  return f;
}
test('Unpowered: real ephemeris, perihelion, safe temperatures and 20-day stop',()=>{
  const f=probe(table,C);
  assert.equal(f.kind,'probe');assert(!command(f,'ignite'));assert(!command(f,'angle',90));
  close(f.o.r,.3*AU,.01);close(f.light.rho*360/Math.PI,1.776,.01);
  const start=f.q.slice();go(f);
  assert(!f.run&&f.passed&&f.auto&&!f.ended);close(f.t/86400,13.37,.001);
  close(f.o.r/AU,.05,.00001);close(f.o.radial,0,.001);close(f.o.speed,174400,20);
  close(f.light.rho*360/Math.PI,10.67,.01);
  close(f.shield,1296,.5);close(f.bus,299.47,.2);assert.equal(f.fuel,260);
  const gen=coast({kind:'probe',deep:true,q:start,epoch,start:0,end:f.end,limit:f.end},table,C);
  let out;do{out=gen.next();}while(!out.done);
  assert(out.value.turn.peri);close(out.value.turn.t,f.t,.001);
  assert(out.value.data.length<=7*4096);
  go(f);assert.equal(f.ended,'觀察期結束');close(f.t,20*86400,.001);
  assert(!command(f,'play'));assert(!command(f,'manual'));
});
test('Retrograde, rescue after 180° exposure and cumulative failure',()=>{
  const f=burn();
  const fuel=f.fuel;
  act(f,'shield');assert(!f.run&&!f.lit&&f.warp===1);
  go(f);close(f.o.r/AU,.045346,.000002);assert(f.warm&&!f.shieldHot);
  act(f,'manual');act(f,'angle',180);go(f,200);
  assert(!f.run&&f.busHot&&!f.ended);close(f.bus,335,.001);
  const damaged=structuredClone(f);
  act(f,'shield');go(f,40);assert(!f.ended&&f.maxBus<365&&f.fuel===fuel);
  go(damaged,80);assert.equal(damaged.stop,'開始累積熱損傷');
  go(damaged,80);assert.equal(damaged.ended,'艙體失效');close(damaged.bd,25,.001);
  assert(!command(damaged,'shield'));
});
test('Exhaustion, excessive heating even when aligned and no repeated failure',()=>{
  const f=burn();go(f,200);
  assert(!f.lit&&!f.fuel&&!f.run);
  act(f,'shield');go(f);assert.equal(f.stop,'盾溫過高');
  go(f);assert(f.damaging);go(f);assert.equal(f.ended,'盾體失效');
  const before=structuredClone(f);advance(f,table,C,100);assert.deepEqual(f,before);
});
test('Prograde raises perihelion and initial outward thrust cannot steal the inner stop',()=>{
  const f=probe(table,C);act(f,'manual');act(f,'angle',90);go(f,9);act(f,'ignite');go(f,157.665);
  act(f,'cut');act(f,'shield');go(f);close(f.o.r/AU,.054986,.000003);
  const g=probe(table,C);act(g,'manual');act(g,'angle',180);go(g,20);act(g,'ignite');go(g,4);
  assert(!g.passed&&g.run);assert.equal(limit(g),200);act(g,'shield');assert.equal(limit(g),20);
  go(g);assert(g.passed&&g.minimum<.1*AU);
});
test('Finite disc, occultation union, heat dose and grazing photosphere',()=>{
  const a=[1,0,0],r=.05*AU,block=[[r*.5,0,0],radius*.25];
  close(visibility(C,a,r,[block]),.75,.015);
  assert.equal(visibility(C,a,r,[block]),visibility(C,a,r,[block,block]));
  assert.equal(visibility(C,a,r,[[[r*2,0,0],radius]]),1);
  assert.equal(irradiance(r,8).exposed,0);assert.equal(irradiance(r,20).exposed,1);
  close(irradiance(r,14).exposed,.5,.0001);
  const cool=heat({shield:1000,bus:310,sd:4,bd:3},irradiance(.3*AU,0),60);
  assert(cool.shield<1000&&cool.sd===4&&cool.bd===3);
  const f=probe(table,C),sun=table.body(epoch,1);
  f.q=C.add(sun,[radius+500,0,0,-10000,0,0]);update(f,table,C);go(f,1);
  assert.equal(f.ended,'進入光球');close(f.o.r,radius,.01);
  const q=C.add(sun,[radius-10,-200000,0,0,700000,0]);
  const gen=coast({kind:'probe',deep:true,q,epoch,start:0,end:1,limit:1},table,C);
  let out;do{out=gen.next();}while(!out.done);
  assert.equal(out.value.stop,'sun');
});
