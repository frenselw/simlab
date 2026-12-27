'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./celestial'),L=require('./lunar-flight'),{Controller}=require('./ui-runtime');
const bytes=require('node:zlib').gunzipSync(require('node:fs').readFileSync(require('node:path').join(__dirname,'assets/lunar-ephemeris.bin.gz')));
const table=C.ephemeris(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
test('A silent Worker cannot defer the deadline while burning, and a stopped path stays idle',async t=>{
  const {predictor}=await import('./solar-predictor.js'),{solarFrame}=await import('./solar-state.js');
  const c=start(),f=c.state.flight;
  c.lunarBytes=bytes;
  const saved={Worker:global.Worker,RocketCelestial:global.RocketCelestial,RocketLunar:global.RocketLunar};
  let worker,clock=10;
  t.after(()=>Object.assign(global,saved));
  global.RocketCelestial=C;global.RocketLunar=L;
  global.Worker=class{
    constructor(){worker=this}
    postMessage({id}){this.id=id}
    terminate(){this.terminated=true}
  };
  t.mock.method(performance,'now',()=>clock);
  const q=predictor(c),tick=()=>q.update(f,solarFrame(f,table,L,C),350);
  assert(c.command({type:'ignite'}));tick();
  for(let i=0;i<21;i++){
    L.advance(c.state,.1,100,table);clock+=100;
    worker.onmessage({data:{id:worker.id,progress:true}});tick();
  }
  assert(worker.terminated&&q.diagnostics().failed);
  assert(q.diagnostics().requests<=2);
  let arc;
  for(let i=0;i<50&&!arc?.curve;i++){clock+=30;arc=tick()}
  assert(arc.curve);
  q.stop();
  const m=table.body(L.epoch(f)+f.t,0);
  f.eci=m.slice();f.eci[0]+=C.MOON_RADIUS+2200;f.moon.height=2200;f.controls.lit=false;
  tick();assert.equal(tick().stop,'surface');
  const requests=q.diagnostics().requests;
  for(let i=0;i<10;i++){clock+=100;f.t+=.02;assert.equal(tick().stop,'surface')}
  assert.equal(q.diagnostics().requests,requests);
});
function start(){
  const c=new Controller();c.lunarTable=table;
  for(const type of ['lunar-orbit-start','moon-takeover'])assert(c.command({type}));
  return c;
}
test('Lunar coast, moving join and cutoff at the data window',async()=>{
  const {snapshot,solarFrame,joinIndex}=await import('./solar-state.js'),{coast}=await import('./solar-forecast.js');
  const f=start().state.flight,before=structuredClone(f.eci),job=snapshot(f,L);
  const frame=solarFrame(f,table,L,C),gen=coast(job,table,C);
  let arc;do{arc=gen.next()}while(!arc.done);
  assert.deepEqual(f.eci,before);assert.equal(arc.value.stop,'');
  assert.equal(joinIndex(arc.value.data,f.t,frame.ship,1),7);
  assert.equal(joinIndex(arc.value.data,f.t,frame.ship.map(v=>v+2),1),-1);
  assert.equal(joinIndex(arc.value.data,job.end,frame.ship,1),-1);
  const end=coast({...job,epoch:C.MAX_TIME-f.t-3,limit:f.t+3,end:f.t+3},table,C);
  let out;do{out=end.next()}while(!out.done);
  assert.equal(out.value.stop,'end');assert.equal(out.value.data.at(-7),f.t+3);
  for(const [r,stop] of [[[6491001,0,0],'air'],[table.body(frame.t,0).slice(0,3).map((x,i)=>x+(i?0:C.MOON_RADIUS+3001)),'surface']]){
    const hit=coast({...job,q:[...r,-3000,0,0]},table,C).next().value;
    assert.equal(hit.stop,stop);assert(hit.data.at(-7)-f.t<1);
  }
});
test('Manual escape and 90-day coast leave live dynamics untouched',async()=>{
  const {snapshot,solarFrame,DAY,AU}=await import('./solar-state.js'),{coast}=await import('./solar-forecast.js');
  const c=start(),f=c.state.flight;
  for(const [key,value] of [['angle',90],['throttle',1]])assert(c.command({type:'control',key,value}));
  const advance=s=>L.advance(c.state,s,200000,table);
  advance(20);assert(c.command({type:'ignite'}));advance(255);assert(!f.controls.lit);
  const t=f.t;
  let curve;
  for(const [day,distance] of [[10,.966605],[30,.932085],[76,.893463],[100,null],[120,.930450]]){
    advance(t+DAY*day-f.t);
    const frame=solarFrame(f,table,L,C);
    if(distance)assert(Math.abs(frame.orbit.r/AU-distance)<.00002,day+' d '+frame.orbit.r/AU);
    assert(L.solarTrail(f).length<=4096);
    if(day===10){
      const before=JSON.stringify(c.state),job=snapshot(f,L);
      assert.equal(job.end-job.start,90*DAY);
      const gen=coast(job,table,C);
      let batch;do{batch=gen.next()}while(!batch.done);
      curve=batch.value;assert.equal(JSON.stringify(c.state),before);
      assert(curve.data.length<=4096*7&&curve.turn?.peri);assert(curve.turn.t>t+70*DAY&&curve.turn.t<t+76*DAY);
    }
    if(day===100){
      assert(Math.abs(curve.data.at(-7)-f.t)<.01);
      const miss=Math.hypot(...frame.ship.slice(0,3).map((v,i)=>v-curve.data.at(-6+i)));
      assert(miss<100000,String(miss));console.log('90-day position difference (m)',miss);
    }
  }
});
