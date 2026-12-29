'use strict';
const assert=require('node:assert/strict');
const cases=['solar-departure'];
async function run(name,{call,click,shot,wait,label,resize}){
  const act=code=>call('{const c=app.controller,f=c.state.flight,d=f?.departure;'+code+'}');
  const until=(test,title)=>wait(()=>act('return '+test),title);
  const picture=part=>shot(label+'-'+name+'-'+part);
  async function checkSize(phase){
    if(!resize)return;
    for(const [w,h] of [[320,500],[844,390],[768,1024],[1280,800],[390,844]]){
      await resize(w,h);
      if(w===320||w===844)await picture(phase+'-'+w);
      const hidden=await act(`return [...document.querySelectorAll('#departureGuide button,#actionsDock button,#igniteButton')].filter(e=>{
        const r=e.getBoundingClientRect();
        return r.width>0&&(r.left<0||r.right>innerWidth+.5||r.height<43.9||r.bottom>innerHeight+.5||!e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)));
      }).map(e=>e.id)`);
      assert.deepEqual(hidden,[],phase+' '+w+' '+hidden);
    }
  }
  await click('#departureMission');
  await until("d?.stage==='start'",'departure ready');
  assert(await act("return !c.running&&f.capsule.fuel===260&&f.controls.throttle===0&&!f.service"));
  await picture('start');
  await click('#departureWait');
  await until("d.stage==='wait'&&c.running",'wait start');
  assert(await act("c.tick(5300,3000);return !c.running&&d.stage==='window'&&Math.abs(f.t-d.start-5200)<.01"));
  await click('#lunarTakeover');
  await until("d.stage==='turn'&&!c.running",'manual handoff');
  await picture('turn');
  await checkSize('turn');
  await click('#departureNext');
  assert(await act("return f.controls.angle===90&&f.controls.throttle===1&&!c.running"));
  await click('#departureNext');
  await until('c.running','turn begun');
  assert(await act("c.tick(23,1000);return !c.running&&d.stage==='ignite'&&Math.abs(f.t-d.start-5220)<.01"));
  await click('#igniteButton');
  await until("c.running&&f.controls.lit",'departure ignition');
  assert(await act("c.tick(300,5000);return !c.running&&!f.controls.lit&&d.stage==='cutoff'&&f.capsule.fuel===0"));
  await picture('cutoff');
  await click('#departureNext');
  await until("c.running&&d.stage==='cruise'",'solar coast');
  await picture('coast');
  assert(await act("c.tick(15000000,300000);return !c.running&&d.stage==='near'&&Math.abs(d.rate+500)<.001"));
  await click('#departureNext');
  await until("d.stage==='approach'&&c.running",'perihelion approach');
  const result=await act("c.tick(1000000,50000);return {stage:d.stage,r:d.minimum/149597870700,rate:d.rate,running:c.running}");
  assert(result.stage==='arrived'&&!result.running&&result.r<.67&&Math.abs(result.rate)<.001,JSON.stringify(result));
  await picture('result');
  await checkSize('result');
  await click('#departureCancel');
  assert(await act("return !f.departure&&!c.running&&f.capsule.fuel===0"));
}
module.exports={run,cases};
