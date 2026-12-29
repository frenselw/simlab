'use strict';
const assert=require('node:assert/strict');
const cases=['solar-departure','solar-probe'];
async function flyProbe({call,click,shot,wait,label,resize}){
  const act=code=>call('{const p=app.controller.probe,f=p?.state;'+code+'}');
  const picture=s=>shot(label+'-solar-probe-'+s);
  const ready=async()=>{
    await click('#probeMission');
    await wait(()=>act('return !!p&&!!document.querySelector("#pNext")'),'probe ready');
    await act('return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  };
  const design=await act('return JSON.stringify(app.controller.state.craft)');
  await click('#practiceMenu');
  await wait(()=>act('return !document.getElementById("moreMissions").hidden'),'mission menu');
  assert(await act(`const menu=document.getElementById('moreMissions');
    return ['lunarOrbitStart','lunarLandingLaunch','lunarSetup','lunarReturn','padPreview','practiceStages',
      'practiceOrbit','deepMission','departureMission','probeMission'].every(id=>menu.contains(document.getElementById(id)))&&
      !document.querySelector('#controlPanel .mission-heading');`));
  await picture('missions');
  if(resize){
    for(const [w,h] of [[320,568],[568,320],[667,320],[844,390]]){
      await resize(w,h);
      await picture('missions-'+w);
      const clipped=await act(`const menu=document.getElementById('moreMissions'),panel=menu.getBoundingClientRect();
        return [...menu.querySelectorAll('section button,summary')].filter(b=>{
          const r=b.getBoundingClientRect();
          return r.top<panel.top||r.bottom>panel.bottom+.5||r.height<44||b.scrollWidth>b.clientWidth+1||
            !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }).map(b=>b.id||b.textContent);`);
      assert.deepEqual(clipped,[],'All missions and flyby settings reachable at '+w);
    }
    await resize(390,844);
  }
  assert(await act("return !performance.getEntriesByType('resource').some(r=>/probe-(ui|scene|controls)|solar-(thermal|probe)/.test(r.name))"));
  await click('#missionBackdrop');
  assert(await act('return document.getElementById("moreMissions").hidden&&JSON.stringify(app.controller.state.craft)==='+JSON.stringify(design)));
  await click('#practiceMenu');
  // Hold the ephemeris request until after the player has cancelled. A late
  // response must not launch, reopen the menu or interfere with a retry.
  await act(`const fetchAsset=window.fetch;
    window.fetch=(url,options)=>String(url).endsWith('/lunar-ephemeris.bin.gz')?
      new Promise((resolve,reject)=>{window.heldMission={signal:options?.signal,reject}}):fetchAsset(url,options);
    window.restoreMissionFetch=()=>{window.fetch=fetchAsset;delete window.heldMission;delete window.restoreMissionFetch};`);
  try{
    for(const [task,cancel] of [['#lunarLandingLaunch','#cancelMission'],['#probeMission','#practiceMenu']]){
      await click(task);
      await wait(()=>act('return !!window.heldMission'),'pending mission');
      await click(cancel);
      assert(await act(`const held=window.heldMission;delete window.heldMission;held.reject(new Error('cancelled test'));
        return held.signal?.aborted&&!document.getElementById('probeMission').disabled;`));
      assert(await act('return !p&&!app.controller.state.flight&&document.getElementById("quickStatus").hidden'));
    }
  }finally{await act('window.restoreMissionFetch()');}
  await ready();
  assert(await act('return app.getScene().renderer.info.render.calls<=4'));
  await picture('ready');
  assert(await act(`const renderer=app.getScene().renderer,render=renderer.render;
    const surface=document.getElementById('pSurface'),poses=[];
    renderer.render=function(world,camera){
      poses.push(camera.quaternion.clone());
      return render.call(this,world,camera);
    };
    const turn=n=>{
      for(let i=0;i<n;i++)surface.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp'}));
      p.tick(performance.now(),false);
    };
    try{
      turn(12);turn(1);turn(12);turn(24);
      return poses.length===4&&Math.abs(poses[0].angleTo(poses[1])-.128)<1e-5&&
        poses[2].w*poses[2].w<.01&&poses[3].w*poses[3].w>.99;
    }finally{renderer.render=render;}`),'probe pitch crosses zenith without rolling');
  await click('#pCenter');
  assert(await act("return f.warp===50000&&!document.querySelector('#probe select')"));
  if(resize){
    for(const [w,h] of [[1467,836],[1100,720],[844,390],[568,320],[390,844],[320,500]]){
      await resize(w,h);
      await picture('layout-'+w);
      const layout=await act(`const rect=id=>document.getElementById(id).getBoundingClientRect();
        const left=rect('pMap'),right=rect('pFocus'),hud=rect('pHud'),field=rect('pField');
        return {gap:field.y,top:hud.y,left:hud.x-left.right,right:right.x-hud.right,
          clipped:[...document.querySelectorAll('#pHud b,#pHud small')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent),
          width:document.getElementById('probe').scrollWidth};`);
      assert(layout.width<=w&&layout.clipped.length===0&&
        (w>=1100?layout.top===0&&layout.left>=0&&layout.right>=0&&layout.gap<=49:layout.top>=44),JSON.stringify({w,layout}));
    }
    for(const [w,h] of [[320,500],[568,320],[667,320]]){
      await resize(w,h);
      await click('#pWarp');
      assert(await act(`const menu=document.getElementById('pWarpMenu'),r=menu.getBoundingClientRect();
        return r.width>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&menu.scrollHeight<=menu.clientHeight+1`));
      await picture('rates-'+w);
      await click('#pWarp');
    }
    await resize(390,844);
  }
  await click('#pWarp');
  assert(await act("return !document.getElementById('pWarpMenu').hidden&&document.querySelectorAll('[data-probe-rate]').length===15"));
  await picture('menu');
  await click('[data-probe-rate="200000"]');
  assert(await act("return f.warp===200000&&document.getElementById('pWarpMenu').hidden"));
  await click('#pNext');
  assert(await act('return f.auto&&f.run&&!f.lit'));
  if(resize){
    const start=Date.now();
    await wait(()=>act('return !f.run'),'real-time probe perihelion',60000);
    console.log('Probe time to perihelion at 200000× (ms)',Date.now()-start);
  }else await act('p.advance(2000000)');
  assert(await act('return !f.run&&f.passed>13*86400&&f.shield<1330&&f.fuel===260'));
  await picture('peri');
  await click('#pMap');
  await wait(()=>act('return p.diagnostics().points>1'),'probe worker');
  await picture('map');
  await click('#pHud');await picture('data');await click('#pClose');
  await click('#pMap');
  assert(await act('return !p.diagnostics().worker'));
  if(resize){
    for(let i=0;i<20;i++){
      await click('#pMap');
      await wait(()=>act('return p.diagnostics().worker'),'map opened');
      await click('#pMap');
      assert(await act('return !p.diagnostics().worker&&document.querySelector("#pPlot").width===1'));
    }
  }
  await click('#pFocus');await click('#pMode');
  assert(await act('return !f.auto&&!document.getElementById("pDock").hidden&&document.getElementById("pFocus").getAttribute("aria-pressed")==="false"'));
  assert(await act("p.act('throttle',0);return document.getElementById('pIgnite').disabled&&!f.lit"));
  await act("p.act('throttle',1)");
  await click('[data-axis="power"][data-step="-1"]');
  await click('[data-axis="tilt"][data-step="-1"]');
  assert(await act('return f.throttle===.99&&f.target===-1'));
  await click('[data-axis="power"][data-step="1"]');
  await click('[data-axis="tilt"][data-step="1"]');
  assert(await act('return f.throttle===1&&f.target===0'));
  await click('#pNext');
  await act('p.advance(20)');
  assert(await act('return !f.run&&f.guide&&Math.abs(f.offset+90)<.001'));
  await click('#pTape');
  await wait(()=>act('return document.getElementById("pExact").open'),'edit target angle');
  await click('#pDismiss');
  assert(await act('return f.guide&&f.target===-90&&!f.run'));
  await click('#pPlay');await act('p.advance(100)');
  assert(await act('return !f.run&&f.busHot&&!f.ended'));
  await click('#pFocus');await click('#pMap');
  assert(await act('return document.querySelector("#pRescue").getBoundingClientRect().height>=44'));
  await click('#pMap');await click('#pFocus');
  await picture('danger');
  if(resize){
    for(const [w,h] of [[320,500],[480,320],[568,320],[599,320],[600,320],[667,320],[844,390],[768,1024],[1280,800],[390,844]]){
      await resize(w,h);
      if(w<900)await picture('warning-'+w);
      assert(await act("return document.getElementById('pField').clientHeight>=110"),'View remains visible during a heat alert at '+w);
      const clipped=await act(`return [...document.querySelectorAll('#probe button,#probe select')].filter(e=>{
        const r=e.getBoundingClientRect();
        return r.width>0&&(r.left<-.5||r.right>innerWidth+.5||r.height<43.9||r.width<43.9||r.bottom>innerHeight+.5||!e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)));
      }).map(e=>e.id||e.textContent)`);
      assert.deepEqual(clipped,[],'probe '+w+' '+clipped);
    }
  }
  await click('#pRescue');
  assert(await act("return f.auto&&!f.run&&f.warp===1&&document.getElementById('pRescue').textContent==='開始回盾'"));
  await click('#pRescue');await act('p.advance(30)');
  assert(await act('return f.auto&&!f.ended&&Math.abs(f.offset)<.001'));
  await click('#pBack');
  assert(await act('return !p&&JSON.stringify(app.controller.state.craft)==='+JSON.stringify(design)));
  await ready();await click('#pMode');await click('#pNext');await act('p.advance(20)');
  await click('#pIgnite');await act('p.advance(200)');
  assert(await act('return !f.run&&f.lit&&Math.abs(f.dv-1200)<.001'));
  await picture('burn');
  await click('#pFocus');
  assert(await act("return document.getElementById('pNext').textContent==='關機'&&!document.getElementById('pFooter').hidden"));
  await click('#pMode');await click('#pNext');
  assert(await act('return f.auto&&f.run&&!f.lit&&f.warp===1'),'Shield rotation must not enable fast-forward');
  await act('p.advance(2000000)');
  assert(await act('return !f.run&&f.passed&&f.warm&&f.shield<1390'));
  await picture('retro');
  await click('#pNext');await act('p.advance(2000000)');
  assert(await act("return f.ended==='觀察期結束'&&!f.run"));
  await click('#pBack');
  await ready();await click('#pMode');await click('#pNext');await act('p.advance(20)');
  await click('#pIgnite');await act('p.advance(200)');
  await click('#pPlay');await act('p.advance(200)');
  assert(await act('return !f.fuel&&!f.lit&&!f.run'));
  await click('#pMode');await click('#pPlay');await act('p.advance(2000000)');
  assert(await act("return f.stop==='盾溫過高'&&!f.ended"));
  await click('#pPlay');await act('p.advance(20000)');
  await click('#pPlay');await act('p.advance(20000)');
  assert(await act("return f.ended==='盾體失效'&&!f.run&&!f.lit"));
  await picture('failure');await click('#pBack');
  assert(await act("return performance.getEntriesByType('resource').filter(r=>r.name.endsWith('lunar-ephemeris.bin.gz')).length===1"));
  await click('#lunarOrbitStart');
  await wait(()=>act('return app.controller.state.flight?.lunar?.handoff==="ready"'),'original direct orbit');
  assert(await act('return app.controller.running&&!app.controller.state.flight.departure'));
}
async function run(name,{call,click,shot,wait,label,resize}){
  if(name==='solar-probe')return flyProbe({call,click,shot,wait,label,resize});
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
  assert(await act("return document.getElementById('timeWarp').value==='1000'"));
  await click('#departureWait');
  await until("d.stage==='wait'&&c.running",'wait start');
  if(resize){
    const start=Date.now();
    await wait(()=>act("return d.stage==='window'&&!c.running"),'timed departure window',60000);
    console.log('Wait for 5200 simulated seconds (ms)',Date.now()-start);
  }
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
  await click('#timeWarp');
  await click('[data-time-warp="200000"]');
  assert(await act("return d.manualWarp&&document.getElementById('timeWarp').value==='200000'"));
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
