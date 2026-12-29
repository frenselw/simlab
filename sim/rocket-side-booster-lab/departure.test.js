'use strict';
const assert=require('node:assert/strict');
const C=require('./celestial'),L=require('./lunar-flight'),{Controller,advanceFrame}=require('./ui-runtime');
const bytes=require('node:zlib').gunzipSync(require('node:fs').readFileSync(__dirname+'/assets/lunar-ephemeris.bin.gz'));
const table=C.ephemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
function enter(departure=true){
  const c=new Controller();
  c.lunarTable=table;
  assert(c.command({type:'lunar-orbit-start',departure}));
  return c;
}
const action=(c,type,key,value)=>assert(c.command({type,key,value}),type);
function gate(c,stage){
  const f=c.state.flight,t=f.t,fuel=f.capsule.fuel;
  assert(!c.running);
  assert.equal(f.departure.stage,stage);
  advanceFrame(c,3,50000);
  assert.equal(f.t,t);assert.equal(f.capsule.fuel,fuel);
}
function aim(c){
  action(c,'control','angle',90);
  action(c,'control','throttle',1);
}
function wait(c){
  action(c,'departure-wait');
  c.play();c.tick(6000,3000);gate(c,'window');
}
{
  const c=enter(),f=c.state.flight;
  wait(c);
  c.play();c.tick(30,100);
  action(c,'moon-takeover');gate(c,'free');
  assert(f.t-f.departure.start>5220);
  c.play();c.tick(40,100);
  assert(c.running&&f.capsule.fuel===260);
}
// Same starting orbit, thrust, angle and turn duration, but no waiting orbit.
{
  const c=enter(),f=c.state.flight;
  action(c,'moon-takeover');aim(c);c.play();c.tick(20,1000);
  action(c,'ignite');c.tick(300,5000);gate(c,'cutoff');
  action(c,'departure-coast');c.play();c.tick(16000000,400000);gate(c,'near');
  action(c,'departure-coast');c.play();c.tick(16000000,400000);gate(c,'arrived');
  assert(Math.abs(f.departure.minimum/149597870700-.89346)<.0001);
}
const original=enter(false);
assert(!original.state.flight.departure);
assert(!original.command({type:'departure-wait'}));
original.play();original.tick(5300,5000);
assert(original.running);
assert.equal(original.state.flight.capsule.fuel,260);
for(const fps of [30,60,120,1]){
  const c=enter(),f=c.state.flight,d=f.departure;
  gate(c,'start');
  function play(stage,warp,limit){
    c.play();
    for(let i=0;i<limit&&c.running;i++)advanceFrame(c,1/fps,warp);
    gate(c,stage);
  }
  action(c,'departure-wait');
  assert.equal(L.departureRate(f,1),1000);
  // At 1 fps the 2 ms CPU deadline still applies. Give the solver at least
  // the original 60 frames even when the requested wall rate is higher.
  play('window',10000,Math.max(60,15*fps));
  assert(Math.abs(f.t-d.start-5200)<.01);
  action(c,'moon-takeover');
  gate(c,'turn');aim(c);
  assert.equal(L.departureRate(f,1),5);
  play('ignite',10000,Math.max(25,10*fps));
  assert(Math.abs(f.t-d.start-5220)<.01);
  assert.equal(f.capsule.fuel,260);
  action(c,'ignite');
  play('cutoff',20,20*fps+100);
  assert.equal(f.capsule.fuel,0);assert(!f.controls.lit);
  action(c,'departure-coast');
  c.play();c.tick(200000,20000);
  assert.equal(L.warpLimit(f),200000);
  if(fps===30){
    c.tick(14000000,300000);gate(c,'near');
    assert(Math.abs(d.rate+500)<.001);
    action(c,'departure-coast');c.play();c.tick(1500000,40000);gate(c,'arrived');
    assert(Math.abs(d.rate)<.001);
    const au=d.minimum/149597870700;
    assert(Math.abs(au-.64365)<.0001);
    console.log('First perihelion',au,(d.closest-d.ignition)/86400);
  }else if(fps===60){
    action(c,'control','angle',270);
    gate(c,'cutoff');
    assert(L.warpLimit(f)<=50000);
  }else{
    const q=f.eci.slice();action(c,'departure-cancel');
    assert(!c.running&&!f.departure);assert.deepEqual(f.eci,q);
    assert(L.warpLimit(f)<=50000);
  }
}
{
  const c=enter(),f=c.state.flight;
  c.play();c.tick(900,1000);action(c,'moon-takeover');gate(c,'free');
  aim(c);action(c,'ignite');c.play();c.tick(1,30);action(c,'stop');
  assert(f.capsule.fuel<260&&f.capsule.fuel>250);
  assert(!c.command({type:'departure-coast'}));
  c.tick(5000,200000);assert(c.running);
}
{
  const c=enter();
  wait(c);action(c,'moon-auto-land');
  assert(!c.state.flight.departure);
  c.play();c.tick(10000,200000);
  assert.equal(c.state.flight.lunar.outcome,'moon-landed');
}
{
  const c=enter(),f=c.state.flight;
  wait(c);action(c,'moon-takeover');aim(c);
  action(c,'ignite');c.play();c.tick(21,5000);
  assert(c.running&&f.controls.lit&&f.departure.stage==='burn');
}
console.log('Departure stops, interruption, unchanged direct orbit and automatic landing passed.');
