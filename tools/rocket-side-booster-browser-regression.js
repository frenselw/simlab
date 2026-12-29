#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),AdmZip=require('adm-zip'),H=require('./position-time-browser-regression'),Pack=require('./package-rocket-explorer'),M=require('../sim/rocket-side-booster-lab/model'),P=require('../sim/rocket-side-booster-lab/parts'),O=require('../sim/rocket-side-booster-lab/orbit'),T=require('../sim/rocket-side-booster-lab/test-support');
const Service=require('./rocket-service-browser-cases');
const Approach=require('./rocket-solar-approach-browser-cases');
const World=require('./rocket-world-browser-cases');
const Sky=require('./rocket-sky-browser-cases');
const lunarPilot=require('./rocket-lunar-landing-browser-cases');
const root=path.resolve(__dirname,'..'),slug='rocket-side-booster-lab',out=path.join(root,'output/playwright',slug),temp=fs.realpathSync(os.tmpdir()),caseNames=['layout','assembly','controls','flight','return','effects','parachute','cameras','warp','surface','landing','visual','readouts','terrain','sample','world','detail','sky','night','solar','preparation','events','local-transfer','pad-quality','site-ground','propulsion-art','launch-camera','distant-camera','lunar-flyby','lunar-transfer','lunar-return','lunar-ground-return','lunar-landing','lunar-manual',...Service.cases,...Approach.cases];
const report={kind:'standalone',flows:[],errors:[],loads:[],completed:false};let cdp,chrome,server,profile,extracted,touchId=1;
const call=code=>H.evaluate(cdp,`(()=>{const app=window.__rocketApp,d=document;${code}})()`);
async function wait(fn,label,timeout){return H.waitForCondition(fn,label,timeout);}
async function viewport(width,height){await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});}
async function resizeProbe(width,height){
  await viewport(width,height);
  await H.evaluate(cdp,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
}
async function open(base,state){await cdp.send('Page.navigate',{url:base+'/'+slug+'/index.html'});await wait(()=>call('return Boolean(app?.getScene()?.flightReady)&&d.readyState==="complete";'),'explorer startup');if(state)await call(`app.controller.state=${JSON.stringify(state)};app.controller.emit();app.view('follow');`);assert(await call('return window.__lmsReads===0&&window.__lmsWrites===0&&window.__storageReads===0&&window.__storageWrites===0;'));}
async function shot(name){const r=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
function effectPixels(scene,Three,effects){
  const {renderer,camera}=scene,width=360,height=240;
  const target=new Three.WebGLRenderTarget(width,height),previous=renderer.getRenderTarget();
  target.texture.colorSpace=Three.SRGBColorSpace;
  const render=()=>{
    const pixels=new Uint8Array(width*height*4);
    renderer.render(scene.scene,camera);
    renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    return pixels;
  };
  const visibility=effects.map(effect=>effect.visible);
  try{
    renderer.setRenderTarget(target);
    const lit=render();
    effects.forEach(effect=>{effect.visible=false;});
    const unlit=render();
    let changed=0,peak=0;
    for(let i=0;i<lit.length;i+=4){
      const gain=.2126*(lit[i]-unlit[i])+.7152*(lit[i+1]-unlit[i+1])+.0722*(lit[i+2]-unlit[i+2]);
      if(gain>8)changed++;
      peak=Math.max(peak,gain);
    }
    return {changed,peak};
  }finally{
    effects.forEach((effect,i)=>{effect.visible=visibility[i];});
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}
async function pointer(from,to=from,touch=true,cancel=false){if(touch){const id=touchId++,point=p=>({...p,id,radiusX:2,radiusY:2,force:1});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(from)]});if(to!==from)for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point({x:from.x+(to.x-from.x)*i/6,y:from.y+(to.y-from.y)*i/6})]});await H.delay(15);}await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});}else{await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...from});if(to!==from)await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,...to});await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...to});}await H.delay(40);}
async function click(selector,useTouch){
// Open the same disclosure a player uses before interacting with its contents.
  const parent=await call(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e||e.getClientRects().length)return '';
    if(e.closest('#moreMissions'))return '#practiceMenu';
    if(e.closest('#viewChoices')&&document.getElementById('viewButton').getClientRects().length&&!document.getElementById('viewChoices').classList.contains('open'))return '#viewButton';
    if(e.closest('#flightOptions')&&!document.getElementById('instruments').open)return '#flightMenuButton';
    if(e.closest('#instrumentBody')&&!document.getElementById('instruments').open)return '#dataButton';
    return '';`);
  if(parent)await click(parent,useTouch);
  const p=await call(`const e=d.querySelector(${JSON.stringify(selector)});if(!e||e.disabled||e.hidden)throw Error('Unavailable '+${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,touch:innerWidth<960};`);await pointer({x:p.x,y:p.y},undefined,useTouch??p.touch);if(selector==='#fullscreenButton')await H.evaluate(cdp,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');}
async function key(name){const event=name==='Enter'?{key:name,code:name,windowsVirtualKeyCode:13}:{key:name};await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',...event,...(name==='Enter'?{text:'\r'}:{})});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',...event});}
async function pitch(value){
  const p=await call(`const e=d.getElementById('pitchDial');e.scrollIntoView({block:'nearest'});
    const r=e.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),
      angle:Number(e.getAttribute('aria-valuenow')),touch:innerWidth<960};`);
  const delta=(value-p.angle+540)%360-180;
  const from={x:p.x,y:p.y};
  await pointer(from,delta?{x:p.x+delta,y:p.y}:from,p.touch);
}
async function throttle(value){
  const p=await call(`const e=d.getElementById('throttleSlider'),r=e.getBoundingClientRect(),x=v=>r.x+10+(r.width-20)*v/100;
    return {y:r.y+r.height/2,from:x(Number(e.value)),to:x(${value}),touch:innerWidth<960};`);
  await pointer({x:p.from,y:p.y},{x:p.to,y:p.y},p.touch);
}
async function browserBars(label){
  // Mobile 100vh may stay at the large viewport height with browser bars visible.
  // Inject that shared rule at its original cascade position, before this lab's CSS.
  await call(`const style=d.createElement('style');
    style.id='browser-bars-test';
    style.textContent='body{min-height:769px}';
    d.querySelector('link[href="styles.css"]').before(style);
    window.scrollTo(0,95);`);
  for(const [w,h] of [[382,674],[382,769],[769,382],[382,674]]){
    await viewport(w,h);
    await H.evaluate(cdp,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const bounds=await call(`window.scrollTo(0,95);
      const v=window.visualViewport,header=d.querySelector('header'),panel=d.getElementById('controlPanel');
      return {root:d.scrollingElement.scrollHeight,scrollY:window.scrollY,
        top:header.getBoundingClientRect().top-v.offsetTop,
        gap:v.height+v.offsetTop-panel.getBoundingClientRect().bottom};`);
    assert(bounds.root<=h+1&&bounds.scrollY===0&&Math.abs(bounds.top)<1&&Math.abs(bounds.gap)<=1,JSON.stringify({w,h,bounds}));
    report.flows.push({label,case:'browser-bars',w,h,...bounds});
  }
  await call('d.getElementById("browser-bars-test").remove();');
}
async function layout(base,label){
  for(const [width,height]of [[382,674],[320,568],[375,600],[390,460],[390,844],[844,390],[1280,800]]){
    await viewport(width,height);await open(base);
    if(width===382)await browserBars(label);
    const r=await call('const rect=e=>e.getBoundingClientRect().toJSON(),header=rect(d.querySelector("header"));return{header,stage:rect(d.getElementById("stage")),panel:rect(d.getElementById("controlPanel")),title:d.title,text:d.body.textContent,root:[d.scrollingElement.scrollWidth,d.scrollingElement.scrollHeight],controls:["soundButton","fullscreenButton"].map(id=>rect(d.getElementById(id))),assessment:d.querySelectorAll("#taskNav,#taskBrief,#recordsPanel,#attemptStatus,#checkButton,#submitButton,#recordA").length,scripts:[...d.scripts].map(e=>e.src),guide:d.getElementById("learningNotes").open};');
    assert.equal(r.title,'小小航天家：火箭升空與返航');assert.equal(r.assessment,0);assert(!/提交|計分|滿分|分數|評分|尚未提交|Moodle|側助推器實驗版/.test(r.text));assert(!r.scripts.some(s=>/scorm|activity-flow|scoring|persistence/.test(s)));assert(r.header.height<=54,JSON.stringify(r.header));assert(r.root[0]<=width+1&&r.root[1]<=height+1);assert(r.stage.height>100&&r.panel.height>=100);for(const b of r.controls)assert(b.width>=44&&b.height>=44&&b.right<=width&&b.bottom<=r.header.bottom);assert(!r.guide);await shot(label+'-explorer-workshop-'+width+'x'+height);report.flows.push({label,case:'layout',phase:'workshop',width,height,header:r.header,stage:r.stage,panel:r.panel});
    const state=M.change(T.reachOrbit(),{type:'capsule-separate'});state.flight.upperStage.auto.mode='manual';await open(base,state);
    const f=await call('const rect=e=>e.getBoundingClientRect().toJSON(),panel=d.getElementById("controlPanel"),header=d.querySelector("header");return{header:rect(header),identity:rect(header.querySelector("h1")),stage:rect(d.getElementById("stage")),panel:rect(panel),controls:["flightMenuButton","playButton","igniteButton","separateButton","chuteArm","viewButton","timeWarp","dataButton","fullscreenButton"].map(id=>({id,rect:rect(d.getElementById(id)),inHeader:header.contains(d.getElementById(id))})),first:d.getElementById("flightControls").parentElement.id,scroll:panel.scrollTop,root:[d.scrollingElement.scrollWidth,d.scrollingElement.scrollHeight]};');
    assert.equal(f.first,'controlPanel');assert.equal(f.scroll,0);assert(f.stage.height>100&&f.panel.height>=80,JSON.stringify(f));assert(f.root[0]<=width+1&&f.root[1]<=height+1);assert(f.header.height<=(width<720?100:width<960?104:54),JSON.stringify(f.header));
    const guidance=await call(`const text=id=>d.getElementById(id).textContent;
      return ['Vertical','Horizontal','Peri','Apo'].map((name,i)=>{
        const id='hud'+name,node=d.getElementById(id),source=['verticalSpeed','speed','periapsis','apoapsis'][i];
        const expected=text(source+'Value')+(i<2?' '+text(source+'Unit'):'');
        const box=node.getBoundingClientRect();
        return {name,expected,value:text(id),visible:box.width>0&&box.height>0&&box.left>=0&&box.right<=innerWidth&&box.bottom<=d.getElementById('stage').getBoundingClientRect().top+.5};
      });`);
    assert(guidance.every(x=>x.visible&&x.value&&x.value===x.expected),JSON.stringify(guidance));
    for(const b of f.controls){
      const q=b.rect;
      if(b.id==='separateButton'){assert.equal(q.height,0);continue}
      assert(q.width>=44&&q.height>=44&&q.left>=0&&q.right<=width&&q.top>=0&&q.bottom<=height,JSON.stringify(b));
      if(b.id==='igniteButton')assert(q.top>=f.panel.top&&q.left>=f.panel.left);
      else if(b.id==='chuteArm')assert(q.top>=f.panel.top&&q.bottom<=f.panel.bottom);
      else if(b.id==='dataButton')assert(q.bottom<=f.stage.bottom);
      else assert(b.inHeader&&q.bottom<=f.header.bottom,JSON.stringify(b));
      for(const other of f.controls){
        if(b===other)continue;
        const z=other.rect;
        assert(Math.min(q.right,z.right)-Math.max(q.left,z.left)<=.5||Math.min(q.bottom,z.bottom)-Math.max(q.top,z.top)<=.5,'Overlapping '+b.id+' '+other.id);
      }
    }
    await click('#timeWarp');await click('[data-time-warp="1000"]');const longLabel=await call('const b=d.getElementById("timeWarp").getBoundingClientRect(),t=d.getElementById("timeWarpLabel").getBoundingClientRect();return{button:b.toJSON(),text:t.toJSON(),value:d.getElementById("timeWarp").value};');assert.equal(longLabel.value,'1000');assert(longLabel.text.left>=longLabel.button.left&&longLabel.text.right<=longLabel.button.right);await click('#timeWarp');await click('[data-time-warp="1"]');
    if(width<720){const stable=await call('const h=d.querySelector("header"),before=h.getBoundingClientRect().height,row=h.classList.contains("sim-fullscreen-header-row");h.classList.toggle("sim-fullscreen-header-row",!row);const after=h.getBoundingClientRect().height;h.classList.toggle("sim-fullscreen-header-row",row);return before===after;');assert(stable);}
    await shot(label+'-explorer-toolbar-'+width+'x'+height);await call('d.getElementById("controlPanel").scrollTop=10000;');const after=await call('return d.getElementById("chuteArm").getBoundingClientRect().top;');assert.equal(after,f.controls.find(b=>b.id==='chuteArm').rect.top);await call('d.getElementById("controlPanel").scrollTop=0;');
    await click('#bodySelect');assert(await call('return !d.getElementById("bodyMenu").hidden;'));await click('[data-control-body="upper"]');assert(await call('return app.getState().flight.controlled==="upper"&&d.getElementById("chuteArm").disabled&&d.getElementById("controlPanel").scrollTop===0;'));await click('#bodySelect');await click('[data-control-body="main"]');await click('#chuteArm');assert(await call('return app.getState().flight.capsule.chute.armed&&d.getElementById("chuteArm").disabled;'));if(width<720)assert(await call('const button=d.getElementById("chuteArm"),box=button.getBoundingClientRect(),range=d.createRange();range.selectNodeContents(button);const label=range.getBoundingClientRect();return label.left>=box.left&&label.right<=box.right;'));
    if(width===1280||width===390&&height===844){await click('#fullscreenButton');assert(await call('return Boolean(d.fullscreenElement);'));await click('#timeWarp');await click('[data-time-warp="20"]');assert(await call('return Boolean(d.fullscreenElement)&&d.getElementById("timeWarp").value==="20";'));await click('#bodySelect');await click('[data-control-body="upper"]');assert(await call('return Boolean(d.fullscreenElement)&&app.getState().flight.controlled==="upper";'));await click('#bodySelect');await click('[data-control-body="main"]');await click('#fullscreenButton');assert(!await call('return Boolean(d.fullscreenElement);'));}
    if(width<720){
      const compact=await call(`const stage=d.getElementById('stage'),button=d.getElementById('dataButton'),r=button.getBoundingClientRect();
        return {stage:stage.clientHeight,edgeHitsButton:button.contains(d.elementFromPoint(r.left+r.width/2,r.top+1))};`);
      assert(compact.stage>=height-280&&Math.abs(f.stage.bottom-f.panel.top)<2&&compact.edgeHitsButton,JSON.stringify(compact));
      await click('#dataButton');
      assert(await call('return d.getElementById("instruments").open&&d.getElementById("telemetry").getBoundingClientRect().width>0;'));
      await click('#sheetClose');
      await click('[data-camera-view="orbit"]');
      assert(await call('return app.diagnostics().view==="orbit"&&d.getElementById("viewButton").getAttribute("aria-expanded")==="false";'));
      await click('#cameraFollow');
      await click('#toggleFlightControls');
      assert(await call(`return d.getElementById('controlPanel').hidden&&
        d.getElementById('stage').getBoundingClientRect().height>${compact.stage};`));
      await click('#toggleFlightControls');
      assert(await call('return !d.getElementById("controlPanel").hidden;'));
      report.flows.push({label,case:'mobile-flight-space',width,height,...compact});
    }
    report.flows.push({label,case:'layout',phase:'detached',width,height,...f,toolbarFixedOnScroll:true,nativeBodyAndChute:true});
  }
}
async function factoryRig(base,label){
  await viewport(382,674);await open(base);
  const run=body=>call('const s=app.getScene(),r=s.hangar.rig;'+body);
  // Sample the rig's own clock deterministically, independently of GPU speed.
  await run('window.stepRig=r.advance;r.advance=()=>false;');
  await click('[data-part="engine-0"]',true);
  assert.equal(await run('return r.active'),'engine-0');
  await run('stepRig(performance.now()+1600);s.draw()');
  async function drag(cancel){
    const start=await call(`const b=d.querySelector('[data-part-handle="large"]');
      b.scrollIntoView({block:'nearest'});const p=b.getBoundingClientRect();return {x:p.x+p.width/2,y:p.y+p.height/2};`);
    const id=touchId++;
    const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{...p,id,radiusX:2,radiusY:2,force:1}]:[]});
    await touch('touchStart',start);
    const end=await run(`const p=s.slotPoints('large')[0],b=d.getElementById('stage').getBoundingClientRect();
      return {x:p.x+b.x,y:p.y+b.y};`);
    await touch('touchMove',end);
    await wait(()=>run('return !!s.assemblyPreview?.visible'),'factory alignment');
    assert(await run('stepRig(performance.now()+300);s.draw();return r.arms.every(a=>a.poseNow.x<2)'));
    await touch(cancel?'touchCancel':'touchEnd');
    await wait(()=>run('return !s.assemblyPreview?.visible'),'release alignment');
  }
  await drag(true);
  assert(await run('stepRig(performance.now()+1000);return !r.active&&!app.getState().craft.stages[0].large&&r.arms.every(a=>a.poseNow.x>3)'));
  await drag(false);
  assert(await run(`return r.active==='large'&&s.rocket.userData.parts.find(o=>o.userData.part.part==='large').position.y===0&&
    r.arms.every(a=>a.poseNow.x<2)&&app.getState().craft.stages[0].large===1;`));
  const sample=await run(`
    let error=0,rotated=false,lifted=false;
    function tryJob(action){
      const start=performance.now();
      if(!app.command(action))throw Error('Rejected '+JSON.stringify(action));
      const snapshot=JSON.stringify(app.getState());
      for(let i=0;i<=72;i++){
        stepRig(start+i*22);
        for(const a of r.arms){
          const end=a.lower.position.clone().set(3.7,0,0).applyQuaternion(a.lower.quaternion).add(a.lower.position);
          const wrist=a.hand.position.clone();wrist.x+=1.2*a.s;
          error=Math.max(error,end.distanceTo(wrist));
        }
        rotated ||= Math.abs(s.rocket.rotation.y)>1.54;
        lifted ||= r.arms.some(a=>a.upper.position.y>6);
      }
      if(r.active||s.rocket.rotation.y||JSON.stringify(app.getState())!==snapshot)throw Error('Rig altered design');
    }
    for(const action of [{type:'boosters'},{type:'boosters'},{type:'part',stage:0,part:'large',value:2},{type:'separator'},
      {type:'part',stage:1,part:'engine',value:1},{type:'part',stage:1,part:'medium',value:1},{type:'capsule'},
      {type:'transfer',from:0,to:null,part:'large',ordinal:0}])tryJob(action);
    s.draw();return {error,rotated,lifted};`);
  assert(sample.error<1e-6&&sample.rotated&&sample.lifted,JSON.stringify(sample));
  await run(`s.reducedMotion=true;app.command({type:'transfer',from:1,to:null,part:'capsule',ordinal:0});`);
  assert(await run("return !r.active&&!RocketParts.hasCapsule(app.getState().craft)"));
  await run("s.reducedMotion=false;app.command({type:'capsule'})");
  assert.equal(await run("return r.active"),'capsule');
  await click('#launchButton',true);
  assert(await run("return app.getState().phase==='pad'&&!r.active&&s.rocket.rotation.y===0&&!s.hangar.visible"));
  report.flows.push({case:'mechanical-assembly',label,...sample,trustedTouch:true});
}

async function assemblyConstraints(base,label){
  await viewport(390,844);await open(base);
  const ready=await call(`const s=app.getScene();s.reducedMotion=true;
    const command=(type,props={})=>app.command({type,...props});
    command('part',{stage:0,part:'engine',value:0});
    command('part',{stage:0,part:'small',value:1});command('capsule');
    command('transfer',{from:0,to:null,part:'small',ordinal:0});
    return [d.getElementById('buildStep').textContent,d.querySelectorAll('[data-part].suggested').length];`);
  assert.deepEqual(ready,['先取下太空艙',0]);
  await shot(label+'-tank-repair');
  const slots=await call(`const s=app.getScene();
    app.command({type:'transfer',from:0,to:null,part:'capsule',ordinal:0});
    app.command({type:'part',stage:0,part:'small',value:1});
    app.command({type:'boosters'});app.command({type:'separator'});
    const compatible=part=>s.slotPoints(part,{part,stage:0,ordinal:0}).filter(p=>p.stage===1).map(p=>p.compatible);
    const engine=compatible('engine-0');
    app.command({type:'part',stage:1,part:'engine',value:1});
    const last=compatible('small');
    app.command({type:'part',stage:0,part:'small',value:2});
    return [engine,last,compatible('small')];`);
  assert(slots.every(list=>list.length)&&slots[0].every(x=>!x)&&slots[1].every(x=>!x)&&slots[2].every(Boolean),JSON.stringify(slots));
  report.flows.push({case:'assembly-constraints',label,ready,slots});
}
async function factoryZoom(base,label){
  await viewport(390,844);await open(base);
  await call(`const s=app.getScene();s.reducedMotion=true;
    for(const action of [{type:'part',stage:0,part:'engine',value:0},{type:'part',stage:0,part:'large',value:1},{type:'capsule'}])app.command(action);
    s.draw();`);
  // Compare projected widths at different depths, including the pre-flight loading path.
  const sample=()=>call(`const s=app.getScene();
    const span=(obj,y,z=0)=>{
      const point=x=>obj.localToWorld(s.camera.position.clone().set(x,y,z)).project(s.camera);
      const a=point(-.5),b=point(.5);
      return Math.hypot(a.x-b.x,a.y-b.y);
    };
    return {rocket:span(s.rocket,4),wall:span(s.hangar.children[0],8,-14),arm:span(s.hangar.rig.moving[0],0),bench:span(s.hangar,0)};`);
  const reference=await sample(),samples=[];
  const check=async zoom=>{
    const widths=await sample();
    for(const key in reference)assert(Math.abs(widths[key]/reference[key]-zoom)<1e-6,key+' at '+zoom);
    samples.push({zoom,widths});
  };
  const center=await call('const r=app.getScene().host.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};');
  const pinch=(type,gap)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:gap?
    [-1,1].map((sign,i)=>({id:71+i,x:center.x+sign*gap,y:center.y,radiusX:2,radiusY:2,force:1})):[]});
  await pinch('touchStart',85);
  for(let i=1;i<=5;i++){await pinch('touchMove',85+i*10);await H.delay(20);}
  await pinch('touchEnd');
  await wait(()=>call('const s=app.getScene();return s.zoom>1.3&&!s.cameraDirty;'),'workshop pinch');
  await check(await call('return app.getScene().zoom;'));
  for(const zoom of [.4,1,1.6,2.5]){
    await call('const s=app.getScene();s.setZoom('+zoom+');s.draw();');
    await check(zoom);
    await shot(label+'-factory-zoom-'+zoom);
  }
  await call('const s=app.getScene();s.setZoom(1.4);s.drawFactory();');
  await check(1.4);
  await click('#launchButton',true);
  assert(await call('return app.getState().phase==="pad"&&app.getScene().perspectiveCamera.zoom===1;'));
  report.flows.push({label,case:'factoryZoom',trustedTouch:true,reference,samples});
}
async function assembly(base,label){await factoryZoom(base,label);await assemblyConstraints(base,label);await factoryRig(base,label);await viewport(390,844);await open(base);
  const install=part=>click('[data-part="'+part+'"]');
  for(const part of ['engine-0','large','large','separator','boosters'])await install(part);
  await click('#slot1');
  assert.equal(await call('return d.getElementById("partSelection").textContent;'),'正在裝配上級。');
  for(const part of ['engine-1','boosters','large','capsule'])await install(part);
  assert(await call('const c=app.getState().craft;return c.boosters===4&&c.stages[0].large===2&&c.stages[1].large===1&&RocketParts.complete(c);'));
  await click('#launchButton');assert.equal(await call('return app.getState().phase;'),'pad');await click('#igniteButton');await wait(()=>call('return app.getState().flight.status==="flying";'),'native liftoff');await click('#playButton');assert(!await call('return app.controller.running;'));const before=await call('return app.getState().flight.state;');await click('#separateButton');assert(await call('return app.getState().flight.boosters.status==="jettisoned"&&app.getScene().boosterDrop.pieces.length===4;'));assert.deepEqual(await call('return app.getState().flight.state;'),before);await call('app.controller.play();app.controller.tick(1,20000);app.controller.pause();');assert(await call('return app.getScene().boosterDrop.pieces.every(p=>p.coast.fuel>0&&p.flame.visible);'));await shot(label+'-explorer-boosters');await click('#separateButton');assert(await call('return app.getState().flight.active===1&&!app.getState().flight.controls.lit;'));await click('#igniteButton');assert(await call('return app.controller.running&&app.getState().flight.controls.lit;'));await call('app.controller.pause();');await click('#returnWorkshop');assert(await call('return app.getState().phase==="workshop"&&RocketParts.complete(app.getState().craft);'));await click('#launchButton');assert.equal(await call('return app.getState().phase;'),'pad');await cdp.send('Page.reload');await wait(()=>call('return Boolean(app?.getScene());'),'fresh refresh');assert.deepEqual(await call('return app.getState();'),M.fresh());assert(await call('return window.__lmsReads===0&&window.__lmsWrites===0&&window.__storageWrites===0;'));report.flows.push({label,case:'assembly',trustedTouch:true,fourPoweredBoosters:true,twoStages:true,repeatable:true,freshRefresh:true});}
async function heldControls(base,label){
  await viewport(390,844);
  const state=T.launched(),f=state.flight;
  f.state=[P.R+3000,0,0,260,0,0];f.status='flying';f.attitude=.58;
  f.controls={lit:true,angle:33,mode:'tilt',throttle:.5};state.phase='ascent';
  await open(base,state);
  const get=()=>call('const u=app.controller.state.flight.controls;return [Math.round(u.throttle*100),u.angle];');
  const holds=[];
  for(const [key,direction] of [['throttle',1],['throttle',-1],['pitch',1],['pitch',-1]]){
    const selector='[data-'+key+'="'+direction+'"]',index=Number(key==='pitch');
    const a=await get();
    await click(selector,true);
    const b=await get();
    assert.equal(b[index]-a[index],direction);
    const point=await call(`const r=d.querySelector('${selector}').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};`);
    point.id=touchId++;
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',[point]);
    await wait(async()=>((await get())[index]-b[index])*direction>=3,'continuous '+selector);
    if(key==='pitch'&&direction===1)await touch('touchMove',[{...point,y:point.y-65}]);
    if(key==='throttle'&&direction===-1)await touch('touchCancel',[]);
    else await touch('touchEnd',[]);
    const final=await get();
    await new Promise(resolve=>setTimeout(resolve,400));
    assert.deepEqual(await get(),final);
    holds.push({key,direction,b,final});
  }
  const jet=await call(`const s=app.getScene(),f=app.controller.state.flight;
    const bend=s.rocket.userData.flame.children[0].material.uniforms.bend.value;
    const inAir=bend.x;
    s.plumeFlow(bend,{...f,angularVelocity:0},10,0);
    const vacuum=bend.x;
    s.plumeFlow(bend,{...f,angularVelocity:.2},10,0);
    const turn=bend.x;s.draw();return {inAir,vacuum,turn};`);
  assert(jet.inAir>.1&&jet.vacuum===0&&jet.turn>0&&jet.turn<.005,JSON.stringify(jet));
  await shot(label+'-turning-jet');
  const capsule=M.change(T.reachOrbit(),{type:'capsule-separate'});
  const body=capsule.flight;
  body.state=[P.R+3500,0,0,-40,0,0];body.t+=10;body.attitude=Math.PI;
  body.controls={lit:false,angle:180,mode:'tilt',throttle:.5};
  body.upperStage.status='impact';body.upperStage.controls.lit=false;
  await open(base,capsule);
  await click('#chuteArm',true);
  const blocked=await call(`const c=app.controller;c.play();c.tick(.5,100);c.pause();
    const f=c.state.flight;return [f.capsule.chute.phase,d.getElementById('autoStatus').innerText,RocketRuntime.warpLimit(f)];`);
  assert(blocked[0]==='stowed'&&blocked[1].includes('暫緩開傘')&&blocked[2]===1,JSON.stringify(blocked));
  await shot(label+'-inverted-chute');
  assert(await call(`const c=app.controller;c.command({type:'control',key:'angle',value:0});
    c.play();c.tick(19,5000);c.pause();return c.state.flight.capsule.chute.phase!=='stowed';`));
  await shot(label+'-corrected-chute');
  report.flows.push({case:'held-controls',holds,jet,blocked});
}
async function controls(base,label){await heldControls(base,label);for(const [width,height]of [[320,568],[390,844],[844,390],[1280,800]]){await viewport(width,height);const state=T.launched();state.flight.state=[P.R+100000,0,0,300,400,0];state.flight.status='flying';state.flight.controls.lit=false;state.phase='coast';await open(base,state);await call('window.__touches=[];d.getElementById("flightControls").addEventListener("pointerdown",e=>window.__touches.push({id:e.target.id,trusted:e.isTrusted,type:e.pointerType}));');for(const angle of [0,347,12,47,90,180,270,350]){await pitch(angle);assert.equal(await call('return app.getState().flight.controls.angle;'),angle);}for(const value of [0,20,23,23,50,80,100]){await throttle(value);const actual=await call('return Number(d.getElementById("throttleSlider").value);');
    assert(Math.abs(actual-value)<=3,JSON.stringify({actual,value,width}));assert.equal(await call('return app.getState().flight.controls.throttle;'),actual/100);}await click('[data-pitch="1"]');
  assert.equal(await call('return app.getState().flight.controls.angle;'),351);
  await click('#exactButton');
  await call('d.getElementById("exactThrottle").value=101;d.getElementById("exactAngle").value=89;d.getElementById("exactAngle").focus();');
  await key('Enter');
  assert(await call('return d.getElementById("exactDialog").open&&app.getState().flight.controls.angle===351;'));
  await call('d.getElementById("exactThrottle").value=37;');
  await key('Enter');
  assert(await call('const f=app.getState().flight;return !d.getElementById("exactDialog").open&&!f.controls.lit&&f.controls.angle===89&&f.controls.throttle===.37;'));
  await throttle(50);const middle=await call('return app.getState().flight.controls.throttle;');
  await click('[data-throttle="1"]');assert.equal(await call('return app.getState().flight.controls.throttle;'),Math.round(middle*100+1)/100);await pitch(0);await call('d.getElementById("pitchDial").focus();');await key('ArrowLeft');assert.equal(await call('return app.getState().flight.controls.angle;'),359);await key('ArrowRight');assert.equal(await call('return app.getState().flight.controls.angle;'),0);const p=await call('const e=d.getElementById("pitchDial");e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return{x:r.x+r.width*.82,y:r.y+r.height/2};'),before=await call('return app.getState();');await pointer(p,{x:p.x-15,y:p.y+20},true,true);assert.deepEqual(await call('return app.getState();'),before);const scroll=await call('const e=d.querySelector("[data-throttle]"),p=d.getElementById("controlPanel");p.scrollTop=0;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,top:p.scrollTop};');if(width<960){await pointer(scroll,{x:scroll.x,y:scroll.y-60},true);assert.deepEqual(await call('return app.getState();'),before);assert.equal(await call('return d.getElementById("controlPanel").scrollTop;'),scroll.top);
  }
  await click('#fullscreenButton');
  await wait(()=>call('return Boolean(d.fullscreenElement);'),'enter fullscreen from controls');
  await click('#timeWarp');await click('[data-time-warp="20"]');assert(await call('return Boolean(d.fullscreenElement)&&d.getElementById("timeWarp").value==="20";'));await shot(label+'-explorer-controls-'+width);await click('#fullscreenButton');assert(!await call('return Boolean(d.fullscreenElement);'));const touches=await call('return window.__touches;');assert(touches.length&&touches.every(t=>t.trusted));report.flows.push({label,case:'controls',width,height,trusted:touches,coarseAndFine:true,cancelNoChange:true,fullscreen:true});}}
async function flight(base,label){await viewport(390,844);await open(base,T.reachOrbit());const initial=await call('return app.getState().flight;');await click('#separateButton');assert(await call('return app.getState().flight.capsule.detached&&Boolean(app.getScene().otherRocket);'));const released=await call('return app.getState().flight;');const axis=[Math.cos(initial.attitude),Math.sin(initial.attitude)],dv=[released.state[3]-released.upperStage.state[3],released.state[4]-released.upperStage.state[4]];assert(Math.abs(dv[0]*axis[1]-dv[1]*axis[0])<1e-8&&Math.abs(dv[0]*axis[0]+dv[1]*axis[1]-1)<1e-8);await pitch(270);await call('app.controller.play();app.controller.tick(.2,20000);app.controller.pause();');assert(await call('return app.getScene().rocket.userData.rcs.some(j=>j.visible);'));await click('#bodySelect');await click('[data-control-body="upper"]');const cap=await call('return app.getState().flight.controls;');await throttle(20);assert.deepEqual(await call('return app.getState().flight.controls;'),cap);assert.equal(await call('return app.getState().flight.upperStage.controls.throttle;'),.2);assert.equal(await call('return app.getState().flight.upperStage.auto.mode;'),'manual');await shot(label+'-explorer-two-bodies');for(const status of ['destroyed','escaped']){const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight;f.controlled='upper';f.status=status;f.state=[P.R+(status==='destroyed'?65000:1e8),0,0,status==='destroyed'?-600:1000,7400,0];f.capsule.heat=status==='destroyed'?1:0;f.upperStage.state=O.circular(200000);f.upperStage.controls.lit=false;f.upperStage.auto.mode='manual';await open(base,state);await click('#timeWarp');await click('[data-time-warp="1000"]');await click('#playButton');await wait(()=>call('return app.getState().flight.t;').then(t=>t-f.t>100),'live upper after '+status+' capsule');assert(await call('return app.controller.running&&app.getState().flight.upperStage.status==="flying"&&d.getElementById("timeWarp").value==="1000";'));await call('app.controller.pause();');await shot(label+'-explorer-upper-after-'+status);}const dry=M.change(T.reachOrbit(),{type:'capsule-separate'});
  dry.flight.state=O.circular(200000);dry.flight.attitude=0;dry.flight.capsule.fuel=0;
  dry.flight.upperStage.state=O.circular(500000);dry.flight.upperStage.auto.mode='manual';
  await open(base,dry);
  assert(await call('return d.getElementById("igniteButton").disabled&&d.getElementById("pitchDial").getAttribute("aria-disabled")==="false"&&d.getElementById("engineStatus").textContent.includes("RCS 仍可轉向");'));
  await pitch(270);
  const dryTurn=await H.evaluate(cdp,`(async()=>{
    const {Raycaster,Vector3}=await import('./vendor/three-0.185.1/three.module.min.js'),app=window.__rocketApp;
    const {buildRocket}=await import('./scene-art.js');
    const s=app.getScene(),rocket=s.rocket,f=app.controller.state.flight;
    const joins=[];
    for(const engine of [0,1,2])for(const separated of [false,true]){
      const stages=[engine,(engine+1)%3].map(engine=>({engine,small:1,medium:1,large:1,order:'sml'}));
      const body=buildRocket({stages,capsule:true,separator:true},separated),parts=body.userData.parts;
      const probe=new Raycaster();
      const continuous=(x,z,levels)=>levels.every(y=>{
        probe.set(new Vector3(x,y,z).addScaledVector(new Vector3(x,0,z).normalize(),2),new Vector3(-x,0,-z).normalize());
        return probe.intersectObjects(parts,true).length>0;
      });
      for(const [i,range]of body.userData.ranges.entries()){
        if(!range)continue;
        const enginePart=parts.find(part=>part.userData.part.stage===i&&part.userData.part.part.startsWith('engine-'));
        const mount=enginePart.getObjectByName('engine-mount'),bell=enginePart.getObjectByName('engine-bells');
        const bellTop=bell.geometry.parameters.points.at(-1).y;
        const bellJoin=mount.geometry.parameters.points[0].y<bellTop;
        const levels=[range.base+bellTop+.01,...range.joins.flatMap(y=>[y-.01,y+.01])];
        const closed=bellJoin&&mount.geometry.parameters.points.at(-1).y===2&&continuous(1,.01,levels);
        joins.push({engine,separated,closed});
      }
      for(const tank of parts.filter(part=>part.userData.part.part==='small'||part.userData.part.part==='medium')){
        const seam=body.userData.ranges[tank.userData.part.stage].joins[tank.userData.part.index+1],collars=tank.getObjectByName('tank-collars');
        const matrix=collars.matrix.clone();collars.getMatrixAt(collars.count-1,matrix);
        joins.push({engine,separated,closed:Math.abs(matrix.elements[13]-seam)<1e-6});
      }
    }
    const checkPorts=body=>{
      const ports=[],probe=new Raycaster(),point=new Vector3();
      body.updateMatrixWorld(true);
      body.traverse(recess=>{
        if(recess.name!=='rcs-recesses')return;
        const shell=recess.parent.getObjectByName('rcs-hull'),vertices=recess.geometry.attributes.position;
        for(let i=0;i<vertices.count;i+=48){
          const ringCenter=start=>{
            const center=new Vector3();
            for(let j=0;j<16;j++)center.add(point.fromBufferAttribute(vertices,start+j));
            return center.multiplyScalar(1/16).add(recess.position);
          };
          const center=ringCenter(i),floor=ringCenter(i+32);
          const outward=center.clone().sub(floor).normalize(),side=Math.sign(center.x);
          const round=Array.from({length:16},(_,j)=>point.fromBufferAttribute(vertices,i+j).add(recess.position).distanceTo(center)).every(r=>Math.abs(r-.073)<.001);
          probe.set(body.localToWorld(center.clone().addScaledVector(outward,.18)),outward.clone().negate().transformDirection(body.matrixWorld));
          const open=probe.intersectObjects([shell,recess],false)[0]?.object===recess;
          probe.set(body.localToWorld(center.clone().add(new Vector3(side*3,0,0))),new Vector3(-side,0,0).transformDirection(body.matrixWorld));
          const clear=probe.intersectObjects(body.userData.boosters.children,false).length===0;
          ports.push({center,round,open,clear,depth:center.distanceTo(floor)});
        }
      });
      const anchored=body.userData.rcs.map(group=>group.children.length===4&&group.children.every(plume=>{
        const side=Math.sign(plume.position.x),length=plume.geometry.parameters.points.at(-1).y;
        const start=plume.position.clone().add(new Vector3(-side*length/2,0,0));
        return ports.some(port=>port.center.distanceTo(start)<1e-6);
      }));
      return {count:ports.length,round:ports.every(p=>p.round),clear:ports.every(p=>p.clear),open:ports.every(p=>p.open&&p.depth>.04),anchored:anchored.every(Boolean)};
    };
    const full=RocketParts.clone(f.craft),upper=f.upperStage.craft;
    const short={engine:0,small:1,large:0},models={capsule:checkPorts(rocket),upper:checkPorts(s.otherRocket),single:checkPorts(buildRocket({...full,stages:[short],separator:false,boosters:2},false)),
      stacked:checkPorts(buildRocket({...full,boosters:4},false)),separated:checkPorts(buildRocket(full,true)),core:checkPorts(buildRocket({...upper,stages:[full.stages[0]]},false))};
    app.controller.play();app.controller.tick(.2,20000);app.controller.pause();
    return {angle:f.controls.angle,turn:Math.atan2(Math.sin(f.attitude),Math.cos(f.attitude)),fuel:f.capsule.fuel,jets:s.rcsDirection,models,joins};
  })()`);
  assert(dryTurn.angle===270&&dryTurn.turn<0&&dryTurn.fuel===0&&dryTurn.jets===-1);
  for(const [name,model]of Object.entries(dryTurn.models))assert.deepEqual(model,{count:['single','stacked','separated'].includes(name)?6:4,round:true,clear:true,open:true,anchored:true},name);
  assert.equal(dryTurn.joins.length,27);
  assert(dryTurn.joins.every(join=>join.closed),JSON.stringify(dryTurn.joins));
  await shot(label+'-explorer-rcs-accelerating');
  const braking=await call(`
    const s=app.getScene(),controller=app.controller,f=controller.state.flight;
    let coast=false,initialBurn=0;
    controller.play();
    for(let i=0;i<200&&RocketRecovery.rcsDirection(f)!==1;i++){
      controller.tick(.05,20000);
      if(RocketRecovery.rcsDirection(f)===-1)initialBurn+=.05;
      if(f.angularVelocity<0&&!RocketRecovery.rcsDirection(f))coast=true;
    }
    controller.pause();
    return {coast,initialBurn,direction:s.rcsDirection,velocity:f.angularVelocity,torque:s.rocket.userData.rcs.find(group=>group.visible)?.children.map(plume=>Math.sign(plume.position.x)*Math.sign(plume.position.y-1))};`);
  assert(braking.coast&&braking.initialBurn>.3&&braking.direction===1&&braking.velocity<0&&braking.torque.every(sign=>sign===-1),JSON.stringify(braking));
  await shot(label+'-explorer-rcs-braking');
  const continued=await call('app.controller.play();app.controller.tick(.33,20000);app.controller.pause();return app.getScene().rcsDirection;');
  assert.equal(continued,1,'The capsule should still be counterfiring after a third of a second');
  const stopped=await call('app.controller.play();app.controller.tick(.4,20000);app.controller.pause();const f=app.getState().flight;return {direction:app.getScene().rcsDirection,velocity:f.angularVelocity,fuel:f.capsule.fuel};');
  assert.deepEqual(stopped,{direction:0,velocity:0,fuel:0});
  await shot(label+'-explorer-rcs-stopped');
  const stageTurns={};
  for(const [name,state]of [['stack',T.launched()],['upper',T.reachOrbit()],['detached',P.clone(dry)]]){
    const f=name==='detached'?state.flight.upperStage:state.flight;
    if(name==='detached'){state.flight.controlled='upper';f.auto.mode='manual';}
    Object.assign(f,{status:'flying',state:[P.R+200000,0,0,100,0,0],attitude:0,angularVelocity:0,rcsDirection:0});
    f.controls={mode:'tilt',angle:0,throttle:0,lit:false};
    await open(base,state);
    await pitch(30);
    stageTurns[name]=await call(`
      const s=app.getScene(),controller=app.controller,rows=[];
      const f=RocketRecovery.selected(controller.state.flight);
      controller.play();
      for(const seconds of [.35,.5,2.05,.85]){
        controller.tick(seconds,20000);controller.emit();
        rows.push({direction:s.rcsDirection,velocity:f.angularVelocity,jets:s.rocket.userData.rcs.map(jet=>jet.visible)});
      }
      controller.pause();return rows;`);
    assert.deepEqual(stageTurns[name].map(r=>r.direction),[1,0,-1,0],name);
    assert.deepEqual(stageTurns[name].map(r=>r.jets),[[false,true],[false,false],[true,false],[false,false]],name);
    assert(stageTurns[name][0].velocity>0&&stageTurns[name][1].velocity>stageTurns[name][2].velocity&&stageTurns[name][2].velocity>0&&stageTurns[name][3].velocity===0,name);
  }
  await viewport(1280,800);
  const engineView=T.singlePad(0,0,2);
  engineView.phase='coast';Object.assign(engineView.flight,{status:'flying',state:[P.R+9737,0,0,-21,26,0],attitude:Math.PI});
  const uncapped=M.change(engineView,{type:'capsule-separate'});
  uncapped.flight.controlled='upper';
  await open(base,uncapped);
  await shot(label+'-explorer-rocket-joints');
  report.flows.push({label,case:'flight',inheritedVelocity:true,axialRelease:true,rcs:true,dryTurn,braking,stopped,stageTurns,bodyControl:true,terminalCapsuleKeepsUpperFlying:true});
}
async function returnFlight(base,label){await viewport(390,844);await open(base,T.reachOrbit());await click('#separateButton');await pitch(270);await call('app.controller.play();app.controller.tick(16,20000);app.controller.pause();');await click('#igniteButton');await call('for(let i=0;i<1000&&RocketOrbit.elements(app.controller.state.flight.state).hp>60000;i++)app.controller.tick(.1,20000);app.controller.pause();');await click('#igniteButton');await click('#chuteArm');const entry=await call('app.controller.play();for(let i=0;i<4000;i++){const f=app.controller.state.flight,e=RocketRecovery.reentry(f,RocketModel.atmosphere);app.controller.state=RocketModel.change(app.controller.state,{type:"control",key:"angle",value:Math.round(e.targetAngle/10)*10%360});app.controller.tick(1,20000);if(RocketRecovery.reentry(app.controller.state.flight,RocketModel.atmosphere).flux>.006||RocketRecovery.terminal(app.controller.state.flight))break;}app.controller.pause();return {state:app.getState(),heat:app.getScene().rocket.userData.reentryEffects?.visible};');assert.equal(entry.state.flight.status,'flying');assert(entry.heat);await shot(label+'-explorer-entry');await call('app.controller.play();for(let i=0;i<4000;i++){const f=app.controller.state.flight;if(f.capsule.chute.phase==="stowed"){const e=RocketRecovery.reentry(f,RocketModel.atmosphere);app.controller.state=RocketModel.change(app.controller.state,{type:"control",key:"angle",value:Math.round(e.targetAngle/10)*10%360});}app.controller.tick(1,20000);if(app.controller.state.flight.capsule.chute.phase==="main"||RocketRecovery.terminal(app.controller.state.flight))break;}app.controller.pause();');assert.equal(await call('return app.getState().flight.capsule.chute.phase;'),'main');await click('#timeWarp');await click('[data-time-warp="20"]');const start=await call('app.controller.play();return app.getState().flight.t;');await wait(()=>call('return app.getState().flight.t;').then(t=>t-start>12),'20x parachute descent');assert(await call('return app.diagnostics().actualWarp>19;'));await call('app.controller.pause();');await shot(label+'-explorer-main-chute');await call('app.controller.play();for(let i=0;i<2000&&!RocketRecovery.terminal(app.controller.state.flight);i++)app.controller.tick(1,20000);app.controller.pause();');assert.equal(await call('return app.getState().flight.status;'),'landed');assert(!/提交|分數|滿分/.test(await call('return d.body.textContent;')));await shot(label+'-explorer-landed');await click('#returnWorkshop');assert(await call('return app.getState().phase==="workshop"&&RocketParts.complete(app.getState().craft);'));report.flows.push({label,case:'return',guidedPhysicsFixture:true,entry:true,twoParachutes:true,warp20:true,landed:true,repeatable:true});}
async function effects(base,label){await viewport(390,844);const f=M.change(T.reachOrbit(),{type:'capsule-separate'});f.flight.state=[P.R+6000,0,0,-20,0,0];f.flight.attitude=0;f.flight.capsule.chute.armed=true;f.flight.upperStage.auto.mode='manual';await open(base,f);const r=await call('const s=app.getScene(),animate=s.animateEffects;s.animateEffects=()=>false;const before=s.camera.position.distanceTo(s.rocket.position);app.controller.play();app.controller.tick(.1,20000);s.draw();const between=s.camera.position.distanceTo(s.rocket.position);app.controller.pause();const first=s.camera.position.distanceTo(s.rocket.position),state=JSON.stringify(app.getState()),samples=[];s.effectClock=1000;for(let i=1;i<=24;i++){animate.call(s,1000+i*50);samples.push(s.camera.position.distanceTo(s.rocket.position));}const unchanged=state===JSON.stringify(app.getState());s.animateEffects=animate;s.effectClock=performance.now();return{before,between,first,samples,unchanged};');assert(Math.abs(r.before-r.first)<1e-8&&Math.abs(r.between-r.before)<1e-8&&r.unchanged);assert(r.samples.every((v,i,a)=>!i||v>=a[i-1]-1e-10)&&r.samples.at(-1)>r.first*1.2&&r.samples.some(v=>v>r.first+1e-6&&v<r.samples.at(-1)-1e-6));const falling=M.change(T.reachOrbit(),{type:'capsule-separate'});falling.flight.controlled='upper';falling.flight.upperStage.auto.mode='manual';falling.flight.upperStage.state=[P.R+1,0,0,-120.4,.9,0];falling.flight.upperStage.controls.lit=false;await open(base,falling);await call('app.controller.play();app.controller.tick(.1,20000);app.controller.pause();');assert(await call('const s=app.getScene(),u=app.getState().flight.upperStage;return u.status==="impact"&&RocketOrbit.elements(u.state).speed===0&&s.impacts.userData.count===1;'));await call('const s=app.getScene();s.impacts.advance(4);s.draw();app.command({type:"select-body",value:"main"});app.command({type:"select-body",value:"upper"});');assert(await call('return !app.getScene().rocket.visible;'));report.flows.push({label,case:'effects',smoothChuteCamera:r,impactStopped:true,noRevival:true});}

async function parachute(base,label){
  const finals=[];
  for(const [width,height,fps,reduced]of [[1280,800,60,false],[1280,800,30,false],[390,844,60,false],[390,844,60,true]]){
    await viewport(width,height);const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight,q=T.remoteHill(),theta=Math.atan2(q[1],q[0]);f.t=100;f.state=[q[0],q[1],0,-5.2*Math.cos(theta)-.7*Math.sin(theta),-5.2*Math.sin(theta)+.7*Math.cos(theta),0];f.attitude=O.wrap(theta-Math.atan2(.7,5.2));f.controls.mode='hold';f.capsule.chute={armed:true,phase:'main',since:80};f.upperStage.status='impact';f.upperStage.controls.lit=false;f.upperStage.auto.mode='done';await open(base,state);
    const first=await call('const s=app.getScene(),f=app.controller.state.flight,r=RocketSurface.radius(f.state,f.t),length=Math.hypot(f.state[0],f.state[1]);f.state[0]*=(r+.6)/length;f.state[1]*=(r+.6)/length;s.reducedMotion='+reduced+';app.controller.emit();const canopy=s.rocket.userData.parachute,animate=s.animateEffects;s.animateEffects=()=>false;const cloth=canopy.getObjectByName("parachute-cloth"),ropes=canopy.getObjectByName("parachute-lines"),before=[...canopy.children].map(o=>o.geometry.attributes.position.array.slice()),rotation=s.rocket.rotation.z;f.status="landed";const ground=RocketSurface.radius(f.state,f.t),radius=Math.hypot(f.state[0],f.state[1]);f.state[0]*=ground/radius;f.state[1]*=ground/radius;f.state[3]=f.state[4]=f.state[5]=0;f.controls.lit=false;app.controller.state.phase="ended";app.controller.emit();let jump=0;canopy.children.forEach((o,k)=>{const a=o.geometry.attributes.position.array;for(let i=0;i<a.length;i++)jump=Math.max(jump,Math.abs(a[i]-before[k][i]));});window.__landingHarness={s,canopy,cloth,ropes,animate,now:1000,maxStep:0,state:JSON.stringify(app.getState())};s.effectClock=1000;return{jump,rotationBefore:rotation,rotationAfter:s.rocket.rotation.z,duration:canopy.landingDuration,slope:canopy.motion.floorSlope};');
    assert(first.jump<1e-6,JSON.stringify(first));assert(Math.abs(first.rotationBefore-first.rotationAfter)<1e-10);assert(Math.abs(first.slope)>1e-4);assert(first.duration===(reduced?.45:5.5));
    async function sample(seconds){return call('const h=window.__landingHarness,positions=h.cloth.geometry.attributes.position,render=h.s.renderer.render;h.s.renderer.render=()=>{};try{for(let frame=0;frame<'+Math.round(seconds*fps)+';frame++){const before=positions.array.slice();h.now+=1000/'+fps+';h.animate.call(h.s,h.now);for(let i=0;i<positions.count;i++)h.maxStep=Math.max(h.maxStep,Math.hypot(positions.array[i*3]-before[i*3],positions.array[i*3+1]-before[i*3+1],positions.array[i*3+2]-before[i*3+2]));}}finally{h.s.renderer.render=render;}h.s.draw();const ground=h.canopy.userData.ground;let min=Infinity,max=-Infinity;for(const mesh of [h.cloth,h.ropes]){const a=mesh.geometry.attributes.position;for(let i=0;i<a.count;i++){const d=ground.normal.x*a.getX(i)+ground.normal.y*(a.getY(i)+h.canopy.position.y)+ground.normal.z*a.getZ(i)-ground.level;min=Math.min(min,d);if(mesh===h.cloth)max=Math.max(max,d);}}return{age:h.canopy.landingAge,motion:h.canopy.motion,min,max,maxStep:h.maxStep,opacity:h.cloth.material.opacity,unchanged:h.state===JSON.stringify(app.getState())};');}
    const stages=[];if(reduced){for(const seconds of [.1,7/60,2/60,.25])stages.push(await sample(seconds));assert(stages[0].maxStep<1e-6&&stages[1].opacity<.05&&stages[2].opacity<.05&&stages[3].opacity===1);}else{if(fps===60)await shot(label+'-chute-'+width+'-touchdown');for(const [seconds,name]of [[.2,'release'],[.8,'slack'],[1,'deflate'],[1.5,'ground'],[2,'settled']]){const sampleState=await sample(seconds);stages.push(sampleState);assert(sampleState.min>=-1e-5,JSON.stringify(sampleState));assert(sampleState.unchanged);if(fps===60)await shot(label+'-chute-'+width+'-'+name);if(name==='slack'){const continuity=await call('return{uuid:window.__landingHarness.canopy.uuid,age:window.__landingHarness.canopy.landingAge};');await click('#bodySelect');await click('[data-control-body="upper"]');await click('#bodySelect');await click('[data-control-body="main"]');assert(await call('const h=window.__landingHarness;return h.s.rocket.userData.parachute===h.canopy&&h.canopy.uuid==='+JSON.stringify(continuity.uuid)+'&&h.canopy.landingAge==='+continuity.age+';'));}}}
    const final=stages.at(-1);assert(final.unchanged&&final.motion.collapse>1-1e-8&&final.motion.settle>1-1e-8);assert(final.max<1.5&&final.min>=-1e-5,JSON.stringify(final));if(!reduced){assert(final.maxStep<(fps===60?.35:.65),JSON.stringify(final));assert(stages[0].motion.slack>0&&stages[0].motion.settle===0);assert(stages[2].motion.collapse<1&&stages[2].motion.settle===0);assert(stages[3].motion.settle>0&&stages[3].motion.settle<1);}
    const positions=await call('return Array.from(window.__landingHarness.cloth.geometry.attributes.position.array);');if(width===1280)finals.push(positions);await call('const h=window.__landingHarness;h.s.animateEffects=h.animate;h.s.effectClock=performance.now();delete window.__landingHarness;');report.flows.push({label,case:'parachute',width,height,fps,reduced,first,stages});
  }
  let difference=0;for(let i=0;i<finals[0].length;i++)difference=Math.max(difference,Math.abs(finals[0][i]-finals[1][i]));assert(difference<1e-5,'30/60 FPS landing difference '+difference);
}

async function atmosphereAndCraters(base,label){
  await viewport(390,800);
  const state=T.singlePad();
  state.phase='coast';
  Object.assign(state.flight,{status:'flying',t:121,state:[P.R+79900,0,0,1200,0,0]});
  await open(base,state);
  const blues=await call(`const s=app.getScene(),c=app.controller,g=s.renderer.getContext(),a=new Uint8Array(4);
    s.pitch=.05;s.yaw=0;
    return [79900,80100].map(h=>{
      c.state.flight.state[0]=RocketParts.R+h;c.emit();s.draw();
      return [.64,.70,.8,.93].map(y=>{
        g.readPixels(36,g.drawingBufferHeight*y,1,1,g.RGBA,g.UNSIGNED_BYTE,a);
        return a[2];
      });
    });`);
  assert(blues[0].every((x,i)=>x>0&&Math.abs(x-blues[1][i])<12),JSON.stringify(blues));
  const radii=[];
  for(const speed of [25,240]){
    const scar=await call(`const s=app.getScene(),c=app.controller;
      c.state=${JSON.stringify(state)};c.state.flight.state=[RocketParts.R+2,60,0,-${speed},0,0];
      c.emit();c.play();c.tick(3,200);c.pause();c.emit();
      s.impacts.advance(10);s.draw();
      app.view('orbit',true);app.view('follow',true);s.draw();
      return {radius:s.contactGround.userData.craters[0]?.r,count:s.siteSurface.uScarCount.value};`);
    assert(scar.radius>0&&scar.count===1,JSON.stringify(scar));
    radii.push(scar.radius);
  }
  assert(radii[1]>radii[0]);
  await shot(label+'-earth-crater');
  // Crash the upper stage near sea level. The lower stage is still flying
  // after the first effect expires, then impacts a few metres away.
  const split=T.launched();
  split.phase='coast';
  Object.assign(split.flight,{status:'flying',t:100,state:[P.R+42,60,0,-420,0,0],attitude:Math.PI});
  split.flight.controls.lit=false;
  split.flight.fuel[1]*=.68;
  await open(base,split);
  await click('#separateButton',true);
  const stages=await call(`const s=app.getScene(),c=app.controller,f=c.state.flight,b=f.lowerStage;
    f.state[0]=RocketParts.R+2;f.controls.angle=180;
    b.state=[RocketParts.R+1,88,0,-21,0,0];b.attitude=0;b.controls.angle=0;
    c.play();c.tick(1,500);c.pause();c.emit();s.impacts.advance(5);s.draw();
    const first=[f.status,b.status,s.rocket.visible,s.separation?.body.visible];
    c.play();c.tick(2,400);c.pause();c.emit();s.impacts.advance(1.9);s.draw();
    return {first,second:[f.status,b.status,s.rocket.visible,s.impacts.userData.active]};`);
  assert.deepEqual(stages.first,['impact','flying',false,true]);
  assert.deepEqual(stages.second,['impact','impact',false,1]);
  const pixels=[];
  for(const [pitch,yaw] of [[.64,0],[1.12,.77],[1.45,1.7]]){
    const sample=await call(`const s=app.getScene(),g=s.renderer.getContext();
      s.followManual=true;s.pitch=${pitch};s.yaw=${yaw};
      s.followFrame.impactAge=1;s.followFrame.distance=s.followFrame.goal;
      s.impacts.advance(5);s.draw();
      const x=Math.floor(g.drawingBufferWidth/2),y=Math.floor(g.drawingBufferHeight/2);
      const p=new Uint8Array(64*64*4);
      g.readPixels(x-32,y-32,64,64,g.RGBA,g.UNSIGNED_BYTE,p);
      let blank=0,earth=0;
      for(let i=0;i<p.length;i+=4){
        if(p[i+3]<250||p[i]>222&&p[i+1]>220&&p[i+2]>195)blank++;
        if(p[i]>p[i+1]&&p[i+1]>=p[i+2])earth++;
      }
      return {blank,earth,count:s.siteSurface.uScarCount.value,depth:s.oceanDepth.visible,rocket:s.rocket.visible};`);
    assert(sample.count===2&&sample.depth&&!sample.rocket&&sample.blank===0&&sample.earth>3000,JSON.stringify(sample));
    pixels.push(sample);
  }
  await shot(label+'-deep-impact');
  report.flows.push({label,case:'atmosphere-and-craters',blues,radii,stages,pixels});
}

async function stageCamera(base,label){
  await viewport(390,844);
  await open(base);
  const obstruction=await call(`const s=app.getScene();
    for(const action of [{type:'part',stage:0,part:'engine',value:0},{type:'part',stage:0,part:'large',value:2},{type:'capsule'}])app.command(action);
    const supports=[];
    s.hangar.traverse(mesh=>{
      const box=mesh.geometry?.boundingBox;
      if(mesh.userData.paint&&box.min.y<0&&box.max.y>18&&box.max.y<21)supports.push(mesh);
    });
    const sample=yaw=>{
      s.yaw=yaw;s.draw();
      return supports.map(mesh=>mesh.material.opacity);
    };
    return {front:sample(0),diagonal:sample(Math.PI/4),reverse:sample(-3*Math.PI/4),restored:sample(0)};`);
  assert(obstruction.front.length&&obstruction.front.every(x=>x===1));
  const faded=obstruction.diagonal.findIndex(x=>x>0&&x<.5);
  assert(faded>=0&&obstruction.reverse[faded]===1&&obstruction.reverse.some(x=>x<.5),JSON.stringify(obstruction));
  assert.deepEqual(obstruction.restored,obstruction.front);
  let ignition=M.change(T.launched(),{type:'workshop'});
  for(const type of ['boosters','boosters','launch','ignite'])ignition=M.change(ignition,{type});
  const rocket=ignition.flight;
  rocket.status='flying';rocket.t=45;rocket.state=[P.R+21500,0,0,-220.9,56.1,0];
  rocket.fuel[0]*=.68;rocket.boosters.fuel*=.24;
  await open(base,ignition);
  const gauges=()=>call(`return ['hudFuelLabel','hudFuel','parallelFuelLabel','parallelFuelValue']
    .map(id=>d.getElementById(id).textContent);`);
  assert.deepEqual(await gauges(),['一級','68%','助推器','24%']);
  await click('#dataButton',true);
  assert(await call(`return d.querySelector('#boosterFuelStage .fuel-mass').textContent==='2,880.0 / 12,000.0 kg'
    &&d.querySelectorAll('.fuel-stage:not([hidden])').length===4;`));
  await click('#sheetClose',true);
  await click('#separateButton',true);
  assert.deepEqual(await gauges(),['一級','68%','二級','100%']);
  assert(await call(`const s=app.getScene();window.observedBoosters=s.boosterDrop;
    return s.boosterDrop?.pieces.length===4&&s.boosterDrop.pieces.every(p=>p.flame.visible);`));
  await click('#separateButton',true);
  await click('[data-watch="lower"]',true);
  assert(await call(`const s=app.getScene(),c=app.controller;
    c.play();c.tick(.25,30);c.pause();
    return s.data.flight===c.state.flight.lowerStage&&s.boosterDrop===window.observedBoosters&&
      s.boosterDrop.pieces.every(p=>p.coast.t>45)&&app.command({type:'ignite'});`));
  await click('[data-watch="main"]',true);
  assert(await call('return app.getScene().boosterDrop===window.observedBoosters;'));
  await shot(label+'-boosters-after-camera-switch');
  const state=T.launched(),f=state.flight;
  f.status='flying';state.phase='coast';f.t=118;f.controls.lit=false;f.fuel[0]*=.13;
  f.state=[P.R+82000,0,0,1700,2050,0];
  await open(base,state);
  await click('#separateButton',true);
  const follow=async id=>{
    const saved=await call('return app.getState()');
    await click('[data-watch="'+id+'"]',true);
    const result=await call(`const s=app.getScene();
      return {watch:s.data.mission.controlled||'main',visible:s.rocket.visible,view:s.view,
        label:d.getElementById('hudFuelLabel').textContent,stage:s.data.flight.state};`);
    saved.flight.controlled=id;
    assert.deepEqual(await call('return app.getState()'),saved);
    assert(result.visible&&result.watch===id&&result.view==='follow',JSON.stringify(result));
    return result;
  };
  const first=await follow('lower');
  assert(first.label.startsWith('一級'));
  assert.deepEqual(await gauges(),['一級','13%','二級','100%']);
  await click('[data-pitch="1"]',true);
  await click('[data-throttle="-1"]',true);
  assert(await call('const f=app.controller.state.flight;return f.lowerStage.controls.angle===1&&f.lowerStage.controls.throttle===.99&&f.controls.angle===0&&f.controls.throttle===1;'));
  await click('#igniteButton',true);
  await call('const c=app.controller;c.play();c.tick(6,500);c.pause();c.emit()');
  assert(await call('const f=app.controller.state.flight;return f.lowerStage.controls.lit&&!f.controls.lit&&f.lowerStage.fuel[0]<RocketParts.capacity(f.craft.stages[0])*.13;'));
  await click('#igniteButton',true);
  assert(await call('const s=app.getScene();return s.data.flight.t===app.controller.state.flight.t&&s.data.flight.state[0]>'+first.stage[0]));
  await click('[data-watch="main"]',true);
  await click('#separateButton',true);
  assert((await follow('upper')).label.startsWith('二級'));
  assert.deepEqual(await gauges(),['二級','100%','太空艙','30.0 kg']);
  await follow('lower');
  assert(await call(`const s=app.getScene(),c=app.controller,drop=s.lowerStage;
    if(app.command({type:'chute-arm'}))return false;
    // With no separation mesh, a vertical first stage still contacts the
    // ground when its nozzle reaches it, before the coupling itself hits.
    const q=drop.coast.state=[RocketParts.R,0,0,-1,0,0];
    q[0]=RocketSurface.radius(q,drop.coast.t)+.01;drop.coast.attitude=0;
    c.play();c.tick(.1,20);c.pause();
    return drop.coast.status==='impact'&&!s.data.watching;`));
  assert((await follow('main')).label.startsWith('太空艙'));
  assert.deepEqual(await gauges(),['太空艙','30.0 kg','二級','100%']);
  await click('#returnWorkshop',true);
  assert(await call('return !app.getScene().lowerStage&&d.getElementById("stageViews").hidden'));
  const single=T.singlePad();
  single.phase='coast';single.flight.status='flying';single.flight.t=120;
  single.flight.state=[P.R+160000,0,0,-100,7200,0];
  const split=M.change(single,{type:'capsule-separate'});
  assert(split.flight.upperStage);
  await open(base,split);
  await click('#bodySelect',true);
  assert.equal(await call(`return d.querySelector('[data-control-body="upper"]').textContent;`),'主級');
  await click('[data-control-body="upper"]',true);
  assert(await call(`return d.getElementById('bodySelectLabel').textContent==='主級'&&
    d.getElementById('igniteButton').getAttribute('aria-label').startsWith('主級');`));
  report.flows.push({label,case:'stage-camera',obstruction,independentControl:true,trustedTouch:true});
}
async function attitudeReference(base,label){
  const state=T.launched();
  state.phase='coast';
  Object.assign(state.flight,{status:'flying',t:118,state:O.circular(350000)});
  state.flight.controls.lit=false;
  await viewport(390,844);
  await open(base,state);
  const read=()=>call(`const s=app.controller.state.flight,b=RocketRecovery.selected(s),
    button=d.getElementById('attitudeToggle');
    return {name:button.dataset.reference,mode:b.controls.mode,angle:d.getElementById('pitchValue').textContent,
      height:d.getElementById('controlPanel').getBoundingClientRect().height};`);
  const initial=await read();
  assert.equal(initial.name,'earth');
  await click('#attitudeToggle',true);
  const fixed=await read();
  assert.equal(fixed.name,'inertial');
  assert.equal(fixed.height,initial.height);
  await call(`const c=app.controller;c.play();c.tick(RocketOrbit.elements(c.state.flight.state).period/4,2000);c.pause();c.emit();`);
  assert.equal((await read()).angle,'270°');
  await click('[data-pitch="1"]',true);
  assert.equal((await read()).angle,'271°');
  await pitch(280);
  assert.equal((await read()).angle,'280°');
  await click('#angleButton',true);
  await call("d.getElementById('exactAngle').value='359'");
  await click('#exactForm [type="submit"]',true);
  assert.equal((await read()).angle,'359°');
  assert.equal((await read()).mode,'inertial');
  await shot(label+'-inertial');
  for(const width of [320,360,390]){
    await viewport(width,800);
    assert(await call(`const rect=id=>d.getElementById(id).getBoundingClientRect(),a=rect('attitudeToggle'),b=rect('angleButton');
      return a.width>=44&&a.height>=44&&b.width>=44&&b.height>=44&&a.right<=b.left&&rect('pitchDial').width>=44;`));
  }
  await click('#attitudeToggle',true);
  await click('#separateButton',true);
  await click('[data-watch="lower"]',true);
  await click('#attitudeToggle',true);
  assert.equal((await read()).name,'inertial');
  await click('[data-watch="main"]',true);
  assert.equal((await read()).name,'earth');
  await click('[data-watch="lower"]',true);
  assert.equal((await read()).name,'inertial');
  await open(base);
  await click('#lunarOrbitStart',true);
  await H.waitForCondition(()=>call("return app.controller.state.flight?.lunar.handoff==='ready'"),'direct lunar orbit',60000);
  await click('#lunarTakeover',true);
  assert.equal((await read()).name,'moon');
  await shot(label+'-nadir');
  await click('#attitudeToggle',true);
  assert.equal((await read()).name,'inertial');
  await click('[data-pitch="-1"]',true);
  assert.equal((await read()).mode,'inertial');
  await click('#attitudeToggle',true);
  assert.equal((await read()).name,'moon');
  report.flows.push({label,case:'attitude-reference',initial,fixed,independent:true,lunar:true});
}
async function launchCamera(base,label){
  await attitudeReference(base,label);
  await stageCamera(base,label);
  await atmosphereAndCraters(base,label);
  const short=M.change(T.singlePad(),{type:'ignite'});
  let tall=M.change(T.launched(),{type:'workshop'});
  for(let i=0;i<2;i++)tall=M.change(tall,{type:'boosters'});
  tall=M.change(M.change(tall,{type:'launch'}),{type:'ignite'});
  for(const [width,height,state,zooms]of [[390,844,short,[1,1.75]],[1280,800,tall,[1,1.75]]]){
    await viewport(width,height);await open(base,state);
    const angles=await call(`const s=app.getScene(),samples=[];
      for(const [x,y] of [[-69,-79],[0,-89],[0,40]]){
        s.rotate(x,y);
        const rect=s.gripRect(),h=s.host.clientHeight;
        samples.push({top:rect.top/h,bottom:(rect.top+rect.height)/h,eye:s.camera.position.y});
      }
      s.setView('follow',true);return samples;`);
    assert(angles.every(r=>r.top>.02&&r.bottom<.98)&&angles[2].eye>angles[1].eye,JSON.stringify(angles));
    const rows=await call(`const s=app.getScene(),c=app.controller,initial=app.getState(),render=s.renderer.render,rows=[];
      let capture=null;
      s.renderer.render=()=>{};
      try{
        for(const zoom of ${JSON.stringify(zooms)}){
          c.state=structuredClone(initial);c.emit();s.setZoom(zoom);
          let top=1,bottom=0,maxStep=0,firstRise=0,padMotion=0,previous=null,frames=0,altitude=0;
          for(let i=0;i<120;i++){
            const flight=c.state.flight;
            s.draw();
            const rect=s.gripRect(),height=s.host.clientHeight;
            const center=(rect.top+rect.height/2)/height;
            top=Math.min(top,rect.top/height);bottom=Math.max(bottom,(rect.top+rect.height)/height);
            if(previous!==null)maxStep=Math.max(maxStep,Math.abs(center-previous));
            if(i===0)firstRise=center;
            altitude=RocketOrbit.elements(flight.state).height;frames++;
            if(altitude>1&&altitude<4)padMotion=Math.max(padMotion,firstRise-center);
            if(!capture&&altitude>=22)capture=app.getState();
            previous=center;
            if(altitude>=75)break;
            RocketModel.advance(c.state,.05);
          }
          rows.push({zoom,top,bottom,maxStep,frames,altitude,padMotion});
        }
      }finally{s.renderer.render=render;}
      c.state=capture||initial;c.emit();return rows;`);
    assert(rows.every(row=>row.frames>10&&row.altitude>=75&&row.top>.025&&row.bottom<.98&&row.maxStep<.065&&row.padMotion>.005),JSON.stringify(rows));
    await shot(label+'-launch-follow-'+width);
    report.flows.push({label,case:'launch-camera',width,height,angles,rows});
  }
  await viewport(390,844);
  await open(base,T.singlePad(0,0,4));
  await wait(()=>call('return Boolean(app.getScene().data.skyData);'),'launch lighting ephemeris');
  await H.evaluate(cdp,'(async()=>{window.__lightThree=await import("./vendor/three-0.185.1/three.module.min.js");})()');
  const lighting=await call(`const s=app.getScene(),T=window.__lightThree;
    s.animateEffects=()=>false;
    const fixture=structuredClone(app.getState());
    const show=(hour,state)=>{
      app.controller.state=state;app.controller.emit();
      s.setData({...s.data,skyStart:Date.UTC(2026,2,20,hour)});
    };
    const {halo,beam}=s.rocket.userData.eyeEffects;
    const sample=()=>({day:s.lighting.daylight,eyes:s.rocket.userData.eyeLight.emissiveIntensity,halo:halo.visible,beam:beam.visible,
      lamps:s.padLights.map(light=>light.value.w),exhaust:s.localLights.uExhaustLight.value.w});
    const measure=(lights)=>{
      const target=new T.WebGLRenderTarget(128,128),previous=s.renderer.getRenderTarget();
      target.texture.colorSpace=T.SRGBColorSpace;
      const pixels=new Uint8Array(128*128*4),levels=lights.map(light=>light.w);
      try{
        for(const light of lights)light.w=0;
        s.renderer.setRenderTarget(target);s.renderer.render(s.scene,s.camera);
        s.renderer.readRenderTargetPixels(target,0,0,128,128,pixels);
        let luminance=0;
        for(let i=0;i<128*76*4;i+=4)luminance+=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
        return luminance/(128*76);
      }finally{
        lights.forEach((light,i)=>{light.w=levels[i];});
        s.renderer.setRenderTarget(previous);target.dispose();
      }
    };
    show(21,fixture);const day=sample();
    show(9,fixture);const night=sample();
    const pixels=(${effectPixels})(s,T,[halo,beam]);
    window.__nightLaunch={show,fixture,sample,measure};
    const local=s.padLights.map(light=>light.value);
    return {day,night,pixels,padPixelGain:measure([])-measure(local)};
  `);
  assert.equal(lighting.day.eyes,0);
  assert(!lighting.day.halo&&!lighting.day.beam);
  assert(lighting.day.lamps.every(level=>level===0)&&lighting.night.lamps.every(level=>level>0));
  assert(lighting.night.eyes>4&&lighting.night.halo&&lighting.night.beam&&lighting.night.exhaust===0&&lighting.padPixelGain>1,JSON.stringify(lighting));
  assert(lighting.pixels.changed>15&&lighting.pixels.peak>20,JSON.stringify(lighting));
  await shot(label+'-night-before-ignition');
  const ignition=await call(`const s=app.getScene(),{show,fixture,sample,measure}=window.__nightLaunch;
    const burning=RocketModel.change(fixture,{type:'ignite'});show(9,burning);
    for(let i=0;i<30;i++){
      RocketModel.advance(burning,.05);
      s.launchEffects.advance(.05,s.quality,true);
    }
    show(9,burning);window.__nightLaunch.burning=burning;
    const exhaust=s.localLights.uExhaustLight.value;
    return {...sample(),vapour:s.launchEffects.userData.active,scenePixelGain:measure([])-measure([exhaust])};
  `);
  assert(ignition.exhaust>0&&ignition.vapour>0&&ignition.scenePixelGain>5,JSON.stringify(ignition));
  await shot(label+'-night-ignition');
  const departure=await call(`const {show,sample,burning}=window.__nightLaunch;
    for(let i=0;i<300&&burning.flight.state[0]-RocketParts.R<650;i++)RocketModel.advance(burning,.05);
    show(9,burning);return {...sample(),altitude:burning.flight.state[0]-RocketParts.R};
  `);
  assert(departure.altitude>=650&&departure.exhaust===0,JSON.stringify(departure));
  await shot(label+'-night-departure');
  report.flows.push({label,case:'night-launch-lighting',lighting,ignition,departure});
}

// Isolate a single firing engine in nozzle coordinates so sky colour,
// auto-framing and vehicle motion cannot account for a wider jet.
function sampleJetFlow(s,Three,f){
  const renderer=s.renderer,previous=renderer.getRenderTarget();
  const target=new Three.WebGLRenderTarget(224,256);
  const stage=new Three.Scene(),camera=new Three.OrthographicCamera(-14,14,5,-27,.1,100);
  camera.position.z=35;
  const flame=s.rocket.userData.flame;
  const copy=new Three.Mesh(flame.children[0].geometry,flame.children[0].material);
  const {jet,counter,bend}=copy.material.uniforms;
  copy.frustumCulled=false;stage.add(copy);stage.background=new Three.Color(0);
  const pixels=new Uint8Array(224*256*4);
  function measure(height,speed,throttle=.75,side=0){
    const body={...f,state:[RocketParts.R+height,0,0,speed,side,0],attitude:Math.PI,
      angularVelocity:0,controls:{...f.controls,lit:true,throttle}};
    s.drawEngine(s.rocket,body);
    renderer.render(stage,camera);
    renderer.readRenderTargetPixels(target,0,0,224,256,pixels);
    let width=0,reach=0,returning=0;
    for(let y=0;y<256;y++){
      let row=0;
      for(let x=0;x<224;x++){
        const j=4*(224*y+x);
        if(Math.max(pixels[j],pixels[j+1],pixels[j+2])<12)continue;
        row++;reach=Math.max(reach,216-y);
        if(y>218)returning++;
      }
      width=Math.max(width,row);
    }
    return {width,reach,returning,counter:counter.value,spread:jet.value.z,bend:bend.value.x};
  }
  try{
    renderer.setRenderTarget(target);
    return {low:measure(0,0),still:measure(10000,0),opposing:measure(10000,500),
      coflow:measure(10000,-500),weak:measure(10000,150,.15),strong:measure(10000,150,1),
      cross:measure(10000,0,1,300),thin:measure(42000,500),
      vacuum:measure(175000,3100),space:measure(175000,-900,.75,1400)};
  }finally{renderer.setRenderTarget(previous);target.dispose();s.draw();}
}

async function propulsionArt(base,label){
  const launch=(boosters,ignite=true)=>{
    let state=M.change(T.launched(),{type:'workshop'});
    for(let count=0;count<boosters;count+=2)state=M.change(state,{type:'boosters'});
    state=M.change(state,{type:'launch'});
    return ignite?M.change(state,{type:'ignite'}):state;
  };
  async function setup(state,width,height,yaw,pitch,zoom){
    await viewport(width,height);await open(base,state);
    await call(`const s=app.getScene();window.__propulsionClock=s.animateEffects.bind(s);s.animateEffects=()=>false;
      s.quality=0;s.yaw=${yaw};s.pitch=${pitch};s.setZoom(${zoom});s.draw();`);
  }
  async function step(frames,physics=true){
    return call(`const s=app.getScene(),render=s.renderer.render,draw=s.draw,c=app.controller;
      c.running=s.data.running=true;s.effectClock=1000;s.renderer.render=()=>{};s.draw=()=>{};
      try{
        for(let i=1;i<=${frames};i++){
          if(${physics})RocketRuntime.advanceFrame(c,.05,1);
          if(${physics})draw.call(s);
          window.__propulsionClock(1000+i*50);
        }
      }finally{s.draw=draw;s.renderer.render=render;c.running=s.data.running=false;}
      app.controller.emit();s.draw();
      const f=c.state.flight,o=RocketOrbit.elements(f.state);
      return {...s.launchEffects?.userData,t:f.t,altitude:o.height,vertical:o.radial,emitting:s.launchEffects?.emitting,drawCalls:s.renderer.info.render.calls};`);
  }
  const pad=[];
  for(const count of [0,2,4]){
    await setup(launch(count,false),1280,800,2.45,.15,.94);
    assert(await call('return app.command({type:"ignite"});'));
    const hold=await step(26);
    assert(hold.t===0&&hold.altitude===0&&hold.ground>0);
    if(count===4)await shot(label+'-boosted-ignition');
    const smoke=await step(22);
    const paused=await call('const s=app.getScene(),before=s.launchEffects.userData.emitted;window.__propulsionClock(2800);return before===s.launchEffects.userData.emitted;');
    pad.push({...smoke,paused});
    if(count===4)await shot(label+'-boosted-liftoff');
  }
  const climbing=await step(23);
  assert(climbing.altitude>pad[2].altitude&&climbing.vertical>pad[2].vertical);
  await shot(label+'-boosted-climb');
  await call('app.getScene().quality=2;');
  const compact=await step(1,false);
  await call('app.controller.state.flight.state[0]+=100;app.command({type:"stop"});');
  const faded=await step(80,false);
  await call('app.command({type:"workshop"});');
  const reset=await call('return app.getScene().launchEffects.userData.active;');

  const low=launch(4);M.advance(low,4.8);
  low.flight.controls.angle=35;
  await setup(low,1280,800,-.34,.08,.95);
  const air=await step(26);
  await shot(label+'-propulsion-ascent');
  const trailPinned=await call(`const s=app.getScene(),mesh=s.launchEffects.children[0],f=app.controller.state.flight;
    const centers=()=>Array.from({length:mesh.count},(_,i)=>Array.from(mesh.instanceMatrix.array.slice(i*16+12,i*16+15)));
    const before=JSON.stringify(centers()),attitude=f.attitude;
    f.attitude+=Math.PI/4;app.controller.emit();
    const pinned=before===JSON.stringify(centers());
    f.attitude=attitude;app.controller.emit();
    return pinned;`);
  const jet=await call(`const s=app.getScene(),f=app.getState().flight,flame=s.rocket.userData.flame;
    const {jet}=flame.userData;if(!jet)return {};
    const local=jet.clone();
    const original=JSON.stringify(app.getState());
    s.drawJet(flame,jet,1,.46,10,40000,f.t);const spread=jet.z,extended=jet.y;
    s.drawJet(flame,jet,.25,.46,10,40000,f.t);const shorter=jet.y;
    s.draw();
    return {spread,local:local.z,shorter,extended,sameState:original===JSON.stringify(app.getState())};`);
  await call('app.command({type:"jettison"});');
  await step(12);
  const boost=await call('const s=app.getScene();return s.boosterDrop?.pieces.map(p=>({lit:p.flame.visible,ownJet:p.flame.material.uniforms?.jet?.value.z>0}));');
  await call('app.command({type:"stop"});');
  const remaining=await step(22,false);
  const stopped=await call('const s=app.getScene();return !s.rocket.userData.flame.visible&&s.rocket.userData.boosterFlames.every(p=>!p.visible);');

  const upperStage=T.reachOrbit();
  const upperBurn=M.change(upperStage,{type:'ignite'});
  assert.equal(upperBurn.flight.active,1);
  await setup(upperBurn,1280,800,.40,.12,1.24);
  await H.evaluate(cdp,'(async()=>{window.__plumeThree=await import("./vendor/three-0.185.1/three.module.min.js");})()');
  const upperJet=await call(`const s=app.getScene(),flame=s.rocket.userData.flame;
    const pixels=(${effectPixels})(s,window.__plumeThree,[flame]);
    return {visible:flame.visible,pixels,bright:flame.children[0].material.uniforms.brightness.value};`);
  assert(upperJet.visible&&upperJet.bright>=1.5&&upperJet.pixels.changed>40&&upperJet.pixels.peak>65,JSON.stringify(upperJet));
  await shot(label+'-propulsion-upper-stage');
  const flow=await call(`return (${sampleJetFlow})(app.getScene(),window.__plumeThree,app.getState().flight);`);
  report.flows.push({label,case:'exhaust-flow',flow});
  assert(flow.opposing.reach<flow.still.reach&&flow.still.reach<flow.coflow.reach,JSON.stringify(flow));
  assert(flow.opposing.returning>0&&flow.coflow.returning===0&&flow.vacuum.returning===0,JSON.stringify(flow));
  assert(flow.weak.counter>flow.strong.counter&&flow.thin.counter<flow.opposing.counter);
  assert(flow.low.width<flow.thin.width&&flow.thin.width<flow.vacuum.width,JSON.stringify(flow));
  assert(flow.cross.bend>0&&flow.space.bend===0);
  assert.deepEqual(flow.vacuum,flow.space);
  await viewport(390,844);
  await call('app.getScene().resize();');
  await shot(label+'-propulsion-upper-stage-mobile');
  const limb=await call(`const s=app.getScene(),f=app.controller.state.flight;
    f.state=[RocketParts.R+174900,0,0,3100,1.2,0];f.controls.angle=346;f.controls.throttle=.13;
    f.attitude=-14*Math.PI/180;app.controller.emit();
    s.followManual=true;s.yaw=.12;s.setZoom(.81);
    const plume=s.rocket.userData.flame.children[0],halo=s.halo;
    const drawHalo=halo.onBeforeRender,drawPlume=plume.onBeforeRender;
    let order;
    try{
      halo.onBeforeRender=()=>order.push('halo');
      plume.onBeforeRender=()=>order.push('plume');
      return [.02,-.002].map(pitch=>{order=[];s.pitch=pitch;s.draw();return order;});
    }finally{halo.onBeforeRender=drawHalo;plume.onBeforeRender=drawPlume;}`);
  assert.deepEqual(limb,[['halo','plume'],['halo','plume']]);
  await shot(label+'-propulsion-limb');
  await call('app.command({type:"stop"});');
  assert(!await call('return app.getScene().rocket.userData.flame.visible;'));

  const entry=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=entry.flight;
  f.state=[P.R+57000,0,0,-730,7200,0];f.attitude=O.wrap(Math.atan2(f.state[4],f.state[3])+Math.PI);f.t=280;
  f.upperStage.status='escaped';f.upperStage.controls.lit=false;f.capsule.heat=.24;
  const entryRead=()=>call(`const s=app.getScene(),e=s.rocket.userData.reentryEffects,art=e?.userData;
    return {visible:e?.visible,rotation:art?.wakeFrame.rotation.z,bowBend:art?.glow.rotation.z,bowShift:art?.glow.position.x,brightness:art?.level?.value,wake:art?.wake.visible,
      shield:s.rocket.userData.heatShield.material.emissiveIntensity};`);
  await setup(entry,1280,800,.38,.12,1.8);
  const normal=await entryRead();await shot(label+'-propulsion-entry');
  await setup(entry,390,844,.28,.11,1.45);
  await call('app.controller.state.flight.attitude+=Math.PI/4;app.controller.emit();');
  const tilted=await entryRead();await shot(label+'-boosted-entry-mobile');
  await call('const s=app.getScene();s.quality=2;s.reducedMotion=true;s.draw();');
  const reduced=await entryRead();
  await call('const f=app.controller.state.flight;f.state[3]/=20;f.state[4]/=20;app.controller.emit();');
  const slow=await entryRead();
  await call('const f=app.controller.state.flight;f.state[3]=500;f.state[4]=2400;app.controller.emit();');
  const ascent=await entryRead();
  await shot(label+'-ordinary-ascent-57km');
  await call('const f=app.controller.state.flight;f.state[4]=7200;app.controller.emit();');
  const fastAscent=await entryRead();
  const sample={label,case:'propulsion-art',pad,compact,faded,reset,air,trailPinned,jet,boost,remaining,stopped,upperJet,normal,tilted,reduced,slow,ascent,fastAscent};
  report.flows.push(sample);
  assertPropulsionArt(sample);
}

function assertPropulsionArt({pad,compact,faded,reset,air,trailPinned,jet,boost,remaining,stopped,normal,tilted,reduced,slow,ascent,fastAscent}){
  assert(pad.every(p=>p.ground>0&&p.active<=56&&p.paused));
  assert(pad[0].emitted<pad[1].emitted&&pad[1].emitted<pad[2].emitted);
  assert(compact.active>0&&compact.active<=20);
  assert.equal(faded.active,0);assert.equal(reset,0);
  assert(air.air>0&&air.active<=56&&trailPinned);
  assert(jet.spread>jet.local&&jet.shorter<jet.extended&&jet.sameState);
  assert(boost?.length===4&&boost.every(b=>b.lit&&b.ownJet));
  assert(remaining.emitting===0&&stopped);
  assert(normal.visible&&normal.brightness>.5&&normal.shield>tilted.shield);
  assert(tilted.visible&&Math.abs(tilted.rotation-normal.rotation-Math.PI/4)<1e-8);
  assert(tilted.bowBend<-.25&&tilted.bowShift<-.25&&Math.abs(normal.bowBend)<1e-8);
  assert(reduced.visible&&!reduced.wake&&!slow.visible);
  assert(!ascent.visible&&ascent.shield===0&&fastAscent.visible&&fastAscent.brightness>.8);
}


async function cameras(base,label){
  const state=T.reachOrbit();
  async function verify(width,height,visibleHeight=height){
    await wait(()=>call('return app.getScene().host.clientWidth>0&&d.getElementById("app").getBoundingClientRect().height<=Math.min(innerHeight,visualViewport?.height||innerHeight)+.5;'),'visible camera resize');await call('app.getScene().resize();');
    await click('#viewButton',true);
    const geometry=await call('const pane=d.getElementById("simulationPane").getBoundingClientRect(),stage=d.getElementById("stage").getBoundingClientRect();return{pane:pane.toJSON(),stage:stage.toJSON(),app:d.getElementById("app").getBoundingClientRect().toJSON(),buttons:[...d.querySelectorAll("[data-camera-view]")].map(e=>({view:e.dataset.cameraView,disabled:e.disabled,display:getComputedStyle(e).display,rect:e.getBoundingClientRect().toJSON()}))};');
    for(const view of ['orbit','plane','follow']){
      if(view!=='orbit')await click('#viewButton',true);
      const button=geometry.buttons.find(b=>b.view===view),r=button.rect;assert(!button.disabled&&button.display!=='none'&&r.width>=44&&r.height>=44,JSON.stringify(button));assert(r.left>=geometry.pane.left&&r.right<=geometry.pane.right&&r.top>=geometry.pane.top&&r.bottom<=Math.min(geometry.pane.bottom,visibleHeight),JSON.stringify({view,width,height,visibleHeight,rect:r,pane:geometry.pane}));
      const hit=await call('const e=d.querySelector("[data-camera-view='+view+']"),r=e.getBoundingClientRect();return d.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest("[data-camera-view]")===e;');assert(hit,'Covered camera '+view+' '+width+'x'+height);await pointer({x:r.x+r.width/2,y:r.y+r.height/2},undefined,true);assert.equal(await call('return app.diagnostics().view;'),view);
    }
    assert.deepEqual(await call('return app.getState();'),state);await shot(label+'-ipad-cameras-'+width+'x'+height+'-visible-'+visibleHeight);report.flows.push({label,case:'cameras',width,height,visibleHeight,...geometry,trustedTouch:true,modelUnchanged:true});
  }
  for(const [width,height]of [[1024,768],[1194,834],[1366,1024],[1024,600]]){await viewport(height,width);await open(base,state);await verify(height,width);await viewport(width,height);await verify(width,height);if(width===1024&&height===768){await click('#fullscreenButton');assert(await call('return Boolean(d.fullscreenElement);'));await verify(width,height);await click('#fullscreenButton');assert(!await call('return Boolean(d.fullscreenElement);'));await verify(width,height);}}
  await viewport(1024,768);
  const {identifier}=await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:'const v=new EventTarget();Object.assign(v,{width:1024,height:640,scale:1,offsetTop:0,offsetLeft:0});Object.defineProperty(window,"visualViewport",{configurable:true,value:v});window.__cameraViewport=v;'});
  await open(base,state);await cdp.send('Page.removeScriptToEvaluateOnNewDocument',{identifier});await call('const mask=d.createElement("div");mask.id="cameraChromeMask";mask.style="position:fixed;left:0;right:0;top:640px;bottom:0;background:#ddd;z-index:1000";d.body.append(mask);');await verify(1024,768,640);
  const zoom=await call('const before=d.getElementById("app").getBoundingClientRect().height;window.__cameraViewport.scale=2;window.__cameraViewport.height=320;window.__cameraViewport.dispatchEvent(new Event("resize"));return{before,after:d.getElementById("app").getBoundingClientRect().height};');assert.equal(zoom.before,zoom.after);
  // Browser pinch zoom owns the visual viewport until scale returns to 1.
  await call('window.__cameraViewport.height=480;');await viewport(1194,834);
  assert.equal(await call('return d.getElementById("app").getBoundingClientRect().height;'),zoom.before);
  await viewport(1024,768);
  await call('window.__cameraViewport.scale=1;window.__cameraViewport.height=700;d.getElementById("cameraChromeMask").style.top="700px";window.__cameraViewport.dispatchEvent(new Event("resize"));');await H.evaluate(cdp,'new Promise(requestAnimationFrame)');assert.equal(await call('return d.getElementById("app").getBoundingClientRect().height;'),700);await verify(1024,768,700);
  await call('window.__cameraViewport.height=768;window.__cameraViewport.dispatchEvent(new Event("resize"));d.getElementById("cameraChromeMask").remove();');await H.evaluate(cdp,'new Promise(requestAnimationFrame)');assert.equal(await call('return d.getElementById("app").getBoundingClientRect().height;'),768);await verify(1024,768);
}


async function parachuteWarp(base,label){
  const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight,q=T.remoteHill(),theta=Math.atan2(q[1],q[0]),ground=require('../sim/rocket-side-booster-lab/surface').radius(q,f.t);f.state=[(ground+1000)*Math.cos(theta),(ground+1000)*Math.sin(theta),0,-5.2*Math.cos(theta),-5.2*Math.sin(theta),0];f.attitude=theta;f.capsule.chute={armed:true,phase:'main',since:f.t-5};f.upperStage.status='impact';f.upperStage.controls.lit=false;f.upperStage.auto.mode='done';
  for(const [width,height]of [[390,844],[1024,768]]){
    await viewport(width,height);await open(base,state);
    for(const phase of ['drogue-opening','drogue','main-opening','main']){
      await call('app.controller.state.flight.capsule.chute.phase='+JSON.stringify(phase)+';app.controller.emit();');
      await click('#timeWarp');
      assert(await call('const options=[...d.querySelectorAll("[data-time-warp]:not([hidden])")];return options.map(e=>e.value).join(",")==="1,5,10,20,50,100,200,500,1000"&&options.every(e=>!e.disabled);'));
      await click('#timeWarp');
    }
    for(const rate of [1,5,10,20,50,100,200,500,1000]){await click('#timeWarp');await click('[data-time-warp="'+rate+'"]');assert.equal(await call('return d.getElementById("timeWarp").value;'),String(rate));}
    const speeds=[];
    for(const rate of [100,1000]){await open(base,state);await click('#timeWarp');await click('[data-time-warp="'+rate+'"]');const start=await call('return app.getState().flight.t;');await click('#playButton');await wait(()=>call('const f=app.getState().flight;return f.status==="landed"||f.t-'+start+'>='+rate*.1+';'),'parachute '+rate+'x advances');await call('app.controller.pause();');const elapsed=await call('return app.getState().flight.t;')-start;assert(elapsed>0);assert.equal(await call('return d.getElementById("timeWarp").value;'),String(rate));assert(['flying','landed'].includes(await call('return app.getState().flight.status;')));speeds.push({rate,elapsed});}
    await shot(label+'-chute-warp-'+width);if(await call('return app.getState().flight.status!=="landed";'))await click('#playButton');await wait(()=>call('return app.getState().flight.status==="landed";'),'1000x touchdown');assert(await call('const f=app.getState().flight;return !app.controller.running&&RocketOrbit.elements(f.state).speed===0&&Math.abs(RocketSurface.clearance(f.state,f.t))<1e-6;'));report.flows.push({label,case:'warp',width,height,allSixRates:true,allFourCanopyPhases:true,trustedSelection:true,speeds,landedAndStopped:true});
  }
}


async function surfaceShading(base,label){
  const Surface=require('../sim/rocket-side-booster-lab/surface'),baseState=T.launched();baseState.phase='coast';baseState.flight.t=0;baseState.flight.controls.lit=false;baseState.flight.status='flying';
  for(const [width,height]of [[1024,768],[768,1024]]){
    await viewport(width,height);
    for(const [name,theta,altitude]of [['sea',-50000/P.R,20],['coast',-21000/P.R,1500],['hill',.02,1200],['high',0,200000]]){
      const state=P.clone(baseState),q=[P.R*Math.cos(theta),P.R*Math.sin(theta),0,0,0,0],r=Surface.radius(q,0)+altitude;state.flight.state=[r*Math.cos(theta),r*Math.sin(theta),0,0,0,0];await open(base,state);
      await H.evaluate(cdp,'(async()=>{window.__surfaceModule=await import("./terrain.js");})()');
      const result=await H.evaluate(cdp,'(async()=>{const THREE=await import("./vendor/three-0.185.1/three.module.min.js"),s=window.__rocketApp.getScene(),u=window.__surfaceModule.surfaceUniforms,texture=u.uSurfaceMap.value,model=JSON.stringify(window.__rocketApp.getState()),target=new THREE.WebGLRenderTarget(160,120),previous=s.renderer.getRenderTarget(),frames=[];try{for(const strength of [0,1]){u.uSurfaceStrength.value=strength;s.draw();s.renderer.setRenderTarget(target);const start=performance.now();s.renderer.render(s.scene,s.camera);const pixels=new Uint8Array(160*120*4);s.renderer.readRenderTargetPixels(target,0,0,160,120,pixels);frames.push({pixels,calls:s.renderer.info.render.calls,triangles:s.renderer.info.render.triangles,ms:performance.now()-start});}let difference=0,changed=0;for(let i=0;i<frames[0].pixels.length;i+=4){let d=0;for(let k=0;k<3;k++)d+=Math.abs(frames[0].pixels[i+k]-frames[1].pixels[i+k]);difference+=d/3;if(d>3)changed++;}const time=u.uSurfaceTime.value;u.uSurfaceTime.value=time+8;s.renderer.render(s.scene,s.camera);const moved=new Uint8Array(160*120*4);s.renderer.readRenderTargetPixels(target,0,0,160,120,moved);u.uSurfaceTime.value=time;let movingPixels=0;for(let i=0;i<moved.length;i+=4)if(Math.abs(moved[i]-frames[1].pixels[i])+Math.abs(moved[i+1]-frames[1].pixels[i+1])+Math.abs(moved[i+2]-frames[1].pixels[i+2])>2)movingPixels++;const contactVisible=s.contactGround.visible,radius=s.contactGround.clipping.uContactRadius.value;s.contactGround.visible=false;s.contactGround.clipping.uContactRadius.value=0;s.renderer.render(s.scene,s.camera);const fallback=new Uint8Array(160*120*4);s.renderer.readRenderTargetPixels(target,0,0,160,120,fallback);s.contactGround.visible=contactVisible;s.contactGround.clipping.uContactRadius.value=radius;let handoffDifference=0;for(let i=0;i<fallback.length;i+=4)for(let k=0;k<3;k++)handoffDifference+=Math.abs(fallback[i+k]-frames[1].pixels[i+k])/(160*120*3);const shaders=s.renderer.info.programs.map(p=>p.diagnostics?.runnable!==false);return{difference:difference/(160*120),changed,movingPixels,handoffDifference,calls:frames.map(f=>f.calls),triangles:frames.map(f=>f.triangles),renderReadbackMs:frames.map(f=>f.ms),texture:{width:texture.image.width,height:texture.image.height,bytes:texture.image.data.length,mipmaps:texture.generateMipmaps,min:Math.min(...texture.image.data),max:Math.max(...texture.image.data)},shaders,unchanged:model===JSON.stringify(window.__rocketApp.getState()),diagnostics:s.diagnostics()};}finally{s.renderer.setRenderTarget(previous);target.dispose();u.uSurfaceStrength.value=1;s.draw();}})()');
      assert(result.shaders.every(Boolean),'Shader compilation failed');assert(result.unchanged);assert.equal(result.calls[0],result.calls[1]);assert.equal(result.triangles[0],result.triangles[1]);assert(result.texture.width===128&&result.texture.height===128&&result.texture.mipmaps&&result.diagnostics.surface.textureBytes<90000);if(name==='high')assert.equal(result.movingPixels,0);if(name==='sea')assert(result.changed>50&&result.difference>.05&&result.movingPixels>30&&result.handoffDifference<8,JSON.stringify(result));if(name==='sea'){await call('window.__surfaceModule.surfaceUniforms.uSurfaceStrength.value=0;app.getScene().draw();');await shot(label+'-surface-sea-before-'+width);await call('window.__surfaceModule.surfaceUniforms.uSurfaceStrength.value=1;app.getScene().draw();');}await shot(label+'-surface-'+name+'-'+width);report.flows.push({label,case:'surface',name,width,height,...result});
    }
    const clock=await call('const s=app.getScene(),u=window.__surfaceModule.surfaceUniforms,model=JSON.stringify(app.getState());const saved=s.data.flight.state.slice();s.data.flight.state[0]=RocketParts.R+1000;s.data.running=false;s.effectClock=1000;const before=u.uSurfaceTime.value;s.animateEffects(1050);const paused=u.uSurfaceTime.value;s.data.running=true;for(let i=1;i<=10;i++)s.animateEffects(1050+i*50);const moving=u.uSurfaceTime.value;s.reducedMotion=true;s.animateEffects(1600);const reduced=u.uSurfaceTime.value;s.reducedMotion=false;s.quality=2;s.draw();s.animateEffects(1650);const low=u.uSurfaceTime.value,detail=u.uSurfaceDetail.value;s.quality=0;s.data.running=true;Object.defineProperty(document,"hidden",{configurable:true,value:true});try{s.animateEffects(1700);}finally{delete document.hidden;}const hidden=u.uSurfaceTime.value;u.uSurfaceTime.value=999.98;s.effectClock=2000;s.animateEffects(2050);const wrapped=u.uSurfaceTime.value;u.uSurfaceTime.value=hidden;s.data.flight.state=saved;s.data.running=false;s.draw();return{before,paused,moving,reduced,low,hidden,wrapped,detail,unchanged:model===JSON.stringify(app.getState())};');assert.equal(clock.before,clock.paused);assert(Math.abs(clock.moving-clock.before-.5)<1e-7);assert.equal(clock.moving,clock.reduced);assert.equal(clock.reduced,clock.low);assert.equal(clock.detail,0);assert.equal(clock.low,clock.hidden);assert(clock.unchanged);assert(Math.abs(clock.wrapped-.03)<1e-7);
    for(const view of ['orbit','plane','follow']){await click('[data-camera-view="'+view+'"]');assert.equal(await call('return app.diagnostics().view;'),view);}if(width===1024){await call('app.getScene().renderer.forceContextLoss();');await wait(()=>call('return app.getScene().lost;'),'surface graphics loss');await call('app.getScene().renderer.forceContextRestore();');await wait(()=>call('return !app.getScene().lost;'),'surface graphics restore');await call('app.getScene().draw();');assert(await call('return app.getScene().renderer.info.programs.every(p=>p.diagnostics?.runnable!==false);'));}report.flows.push({label,case:'surface-clock',width,height,clock,graphicsRecovery:width===1024});
  }
}


async function capsuleLanding(base,label){
 const Surface=require('../sim/rocket-side-booster-lab/surface'),rootState=M.change(T.reachOrbit(),{type:'capsule-separate'}),hill=T.remoteHill();
 for(const [width,height,fps]of [[390,844,30],[1024,768,60]])for(const [name,lateral,water]of [['soft',.3,false],['left',-4.4,false],['right',4.4,false],['water',3.5,true],['impact',50,false]]){
  const state=P.clone(rootState),f=state.flight,theta=water?-50000/P.R:Math.atan2(hill[1],hill[0]),q=[P.R*Math.cos(theta),P.R*Math.sin(theta),0,0,0,0];f.t=0;const contact=require('../sim/rocket-side-booster-lab/recovery').contactVelocity(q,0),slope=contact.slope,n=Math.sqrt(1+slope*slope),vr=(-5.2+slope*lateral)/n,vt=(lateral+5.2*slope)/n,r=Surface.radius(q,0)+.35;f.state=[r*Math.cos(theta),r*Math.sin(theta),0,vr*Math.cos(theta)-vt*Math.sin(theta),vr*Math.sin(theta)+vt*Math.cos(theta),0];f.attitude=theta-Math.atan2(vt,-vr);f.controls.lit=false;f.capsule.chute={armed:true,phase:'main',since:-10};f.upperStage.status='impact';f.upperStage.controls.lit=false;f.upperStage.auto.mode='done';f.upperStage.t=0;await viewport(width,height);await open(base,state);
  const first=await call('const s=app.getScene(),animate=s.animateEffects;s.animateEffects=()=>false;app.controller.play();app.controller.tick(.2,20000);app.controller.pause();const motion=s.rocket.userData.landingMotion;s.effectClock=1000;window.__touchdownHarness={s,animate,motion,now:1000,model:JSON.stringify(app.getState())};return{status:app.getState().flight.status,hit:app.getState().flight.capsule.touchdown,pose:motion?.pose,age:motion?.age};');if(name==='impact'){assert.equal(first.status,'impact');assert.equal(first.pose,undefined);await call('const h=window.__touchdownHarness;h.animate.call(h.s,1300);h.s.draw();h.s.animateEffects=h.animate;h.s.effectClock=performance.now();delete window.__touchdownHarness;');assert(await call('return !app.getScene().rocket.visible&&app.getScene().impacts.userData.count===1;'));report.flows.push({label,case:'landing',name,width,height,fps,first,impactUnchanged:true});continue;}assert.equal(first.status,'landed');assert.equal(first.age,0);assert.equal(first.pose.angle,0);assert.equal(first.pose.heave,0);
  async function sample(seconds){return call('const h=window.__touchdownHarness,render=h.s.renderer.render;h.s.renderer.render=()=>{};try{for(let i=0;i<'+Math.round(seconds*fps)+';i++){h.now+=1000/'+fps+';h.animate.call(h.s,h.now);}}finally{h.s.renderer.render=render;}h.s.draw();const root=h.s.rocket,m=root.userData.landingMotion,plane=m.plane,points=root.hullPoints,v=new (plane.normal.constructor)();root.updateMatrixWorld(true);let hullMin=Infinity,chuteMin=Infinity;for(let i=0;i<points.length;i+=3){v.fromArray(points,i).applyMatrix4(root.matrixWorld);hullMin=Math.min(hullMin,plane.distanceToPoint(v)/root.scale.y);}const canopy=root.userData.parachute;for(const name of ["parachute-cloth","parachute-lines"]){const p=canopy.getObjectByName(name).geometry.attributes.position;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(canopy.matrixWorld);chuteMin=Math.min(chuteMin,plane.distanceToPoint(v)/root.scale.y);}}return{age:m.age,pose:m.pose,angle:root.rotation.z,hullMin,chuteMin,unchanged:h.model===JSON.stringify(app.getState())};');}
  const stages=[];for(const [seconds,stage]of [[.2,'touch'],[.8,'rock'],[2,'settle'],[3,'rest']]){const sampleState=await sample(seconds);assert(sampleState.unchanged);assert(sampleState.chuteMin>=-1e-4,JSON.stringify(sampleState));if(!water)assert(sampleState.hullMin>=-1e-4,JSON.stringify(sampleState));stages.push(sampleState);await shot(label+'-landing-'+name+'-'+stage+'-'+width);if(stage==='rock'){const age=sampleState.age;await click('#bodySelect');await click('[data-control-body="upper"]');await click('#bodySelect');await click('[data-control-body="main"]');assert(await call('return app.getScene().rocket.userData.landingMotion===window.__touchdownHarness.motion&&Math.abs(app.getScene().rocket.userData.landingMotion.age-'+age+')<1e-8;'));}}
  const final=stages.at(-1);if(water){assert(final.pose.heave<-.4&&final.pose.heave>-.7);assert(final.hullMin<-.4&&final.hullMin>-.7);const beforeDraws=await call('return app.getScene().renderCount;'),later=await sample(1),draws=await call('return app.getScene().renderCount;')-beforeDraws;assert(Math.abs(later.pose.heave-final.pose.heave)>.005);assert(draws<=32,draws);const reduced=await call('const h=window.__touchdownHarness;h.s.reducedMotion=true;h.motion.age=0;h.s.effectClock=h.now;for(let i=0;i<20;i++){h.now+=50;h.animate.call(h.s,h.now);}const before=JSON.stringify(h.motion.pose),draws=h.s.renderCount;for(let i=0;i<20;i++){h.now+=50;h.animate.call(h.s,h.now);}const result={same:before===JSON.stringify(h.motion.pose),draws:h.s.renderCount-draws,age:h.motion.age};h.s.reducedMotion=false;return result;');assert(reduced.same&&reduced.draws===0&&reduced.age===.45,JSON.stringify(reduced));}else if(name==='soft')assert(!final.pose.tipped);else{assert(final.pose.tipped);assert(Math.sign(final.angle)===-Math.sign(lateral));}
  await call('const h=window.__touchdownHarness;h.s.animateEffects=h.animate;h.s.effectClock=performance.now();delete window.__touchdownHarness;');report.flows.push({label,case:'landing',name,width,height,fps,first,stages,bodySwitchPreservesMotion:true});
 }
 await viewport(390,844);
 for(const [speed,status]of [[19.9,'landed'],[20.1,'impact']]){
  const state=P.clone(rootState),f=state.flight,u=f.upperStage;
  f.state=[P.R+.001,0,0,-speed,0,0];f.attitude=0;f.capsule.chute={armed:false,phase:'stowed',since:null};
  u.status='impact';u.auto.mode='done';
  await open(base,state);
  const hit=await call(`app.controller.play();app.controller.tick(.05,20000);app.controller.pause();
    const f=app.getState().flight,s=app.getScene();
    return{status:f.status,chute:f.capsule.chute.phase,speed:Math.hypot(f.capsule.touchdown.normal,f.capsule.touchdown.tangent),
      event:app.controller.events[0]?.type,explosions:s.impacts.userData.count,visible:s.rocket.visible,
      readout:d.getElementById('recoveryStatus').textContent};`);
  const safe=status==='landed';
  assert.equal(hit.status,status);assert.equal(hit.chute,'stowed');assert.equal(hit.speed<20,safe);
  assert.equal(hit.event,status);assert.equal(hit.explosions,safe?0:1);
  if(safe)assert(hit.visible&&hit.readout.includes('接地總速率'));
  report.flows.push({label,case:'landing',unarmed:true,speed,hit});
 }
}

async function padQuality(base,label){
 await viewport(390,844);
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:3,mobile:true});
 let state=M.change(M.change(T.launched(1,2),{type:'workshop'}),{type:'part',stage:1,part:'engine',value:0});
 state=M.change(state,{type:'boosters'});state=M.change(state,{type:'boosters'});
 state=M.change(M.change(state,{type:'launch'}),{type:'ignite'});
 const advanceUntil=done=>{
  for(let i=0;i<1000&&!done();i++){
   if(state.flight.fuel[0]===0&&!state.flight.separated){
    if(P.attached(state.flight))state=M.change(state,{type:'jettison'});
    state=M.change(M.change(state,{type:'separate'}),{type:'ignite'});
   }
   M.advance(state,10,20000);
  }
  assert(done(),'The vertical flight must reach the requested phase');
 };
 advanceUntil(()=>O.elements(state.flight.state).radial<0||state.phase==='ended');
 assert(state.flight.maxHeight>5e6,'The vertical flight must climb above 5,000 km');
 await open(base,state);
 const sample=()=>call('const s=app.getScene(),studio=s.studio;return {stage:studio.visible,deck:studio.padDeck.visible,tower:studio.launchFixtures.visible,cut:s.siteSurface.uLaunchCut.value,quality:s.quality,dpr:s.renderer.getPixelRatio(),width:s.renderer.domElement.width,cssWidth:s.host.getBoundingClientRect().width};');
 const apex=await sample();
 assert(!apex.stage,'The pad is out of reach at apogee');
 await call('const s=app.getScene();s.resetFrameSample();s.observeFrame(0,1);for(let i=0;i<120;i++)s.observeFrame(50,2100+i*50);for(let i=0;i<120;i++)s.observeFrame(50,14000+i*50);');
 assert.equal((await sample()).quality,2,'Sustained slow frames must exercise the lowest automatic tier');
 advanceUntil(()=>O.elements(state.flight.state).height<40000);
 await call('app.controller.state='+JSON.stringify(state)+';app.controller.emit();');
 assert((await sample()).stage,'The pad returns to the scene on descent');
 advanceUntil(()=>state.phase==='ended');
 assert.equal(state.flight.status,'impact');
 await call('app.controller.state='+JSON.stringify(state)+';app.controller.emit();');
 const returned=await sample();
 assert(returned.stage&&returned.deck&&returned.tower,'Launchpad geometry remains visible on return at the lowest tier');
 await call('d.getElementById("returnWorkshop").click();');
 assert.equal(await call('return app.getState().phase;'),'workshop');
 await click('#launchButton');
 assert.equal(await call('return app.getState().phase;'),'pad');
 const low=await sample();
 assert(low.stage&&low.deck&&low.tower&&low.cut===1,'Retry shows deck, fixtures, and the matching terrain opening');
 assert.equal(low.quality,2);
 assert.equal(low.dpr,1.5);
 await shot(label+'-pad-quality-auto');
 const before=await call('return app.getState();');
 await call('d.getElementById("graphicsSettings").querySelector("summary").click();');
 await call('d.querySelector("#graphicsQuality input[value=high]").click();');
 await call('const s=app.getScene();for(let i=0;i<250;i++)s.observeFrame(60,30000+i*60);');
 const high=await sample();
 assert.equal(high.quality,0);
 assert.equal(high.dpr,2.5);
 assert(Math.abs(high.width-high.cssWidth*2.5)<=1&&high.width>low.width);
 assert.deepEqual(await call('return app.getState();'),before);
 await shot(label+'-pad-quality-high');
 await call('d.querySelector("#graphicsQuality input[value=auto]").click();');
 assert.equal((await sample()).dpr,2);
 report.flows.push({label,case:'pad-quality',apogee:state.flight.maxHeight,returned,low,high});
}

async function visualConsistency(base,label){
 const Surface=require('../sim/rocket-side-booster-lab/surface'),Recovery=require('../sim/rocket-side-booster-lab/recovery');
 await viewport(390,844);const lowStage=T.launched();lowStage.flight.status='flying';lowStage.phase='coast';lowStage.flight.state=[P.R+5,0,0,0,0,0];lowStage.flight.controls.lit=false;await open(base,lowStage);
 const dropped=await call('app.command({type:"separate"});const s=app.getScene(),scale=s.separation?.body.scale.y;s.separation.visualAge=.6;RocketModel.advance(app.controller.state,.3);app.controller.emit();s.draw();return{scale,removed:!s.separation,impacts:s.impacts.userData.count};');assert(dropped.scale===.001&&dropped.removed&&dropped.impacts===1,JSON.stringify(dropped));report.flows.push({label,case:'visual-stage',dropped});
 const framing=[];
 for(const fps of [30,60]){
  let state=T.singlePad();state.flight.status='flying';state.phase='coast';state=M.change(state,{type:'capsule-separate'});state.flight.state=[P.R+5000,0,0,-20,0,0];await open(base,state);
  const frames=await call('const s=app.getScene(),animate=s.animateEffects,render=s.renderer.render;s.animateEffects=()=>false;s.renderer.render=()=>{};const before=s.followFrame.distance,frames=[];try{const f=app.controller.state.flight;f.capsule.chute={armed:true,phase:"drogue-opening",since:f.t};app.controller.emit();s.effectClock=1000;for(let i=1;i<='+fps*2+';i++){animate.call(s,1000+i*1000/'+fps+');if(i%'+fps/2+'===0)frames.push(s.followFrame.distance);}}finally{s.renderer.render=render;s.animateEffects=animate;s.effectClock=performance.now();}s.draw();return{before,frames};');assert(frames.frames[0]>frames.before&&frames.frames.at(-1)>frames.frames[0]);framing.push(frames);report.flows.push({label,case:'visual-framing',fps,...frames});
 }
 assert(framing[0].frames.every((value,i)=>Math.abs(value-framing[1].frames[i])<.0002),'30/60 FPS camera framing');
 for(const [width,height]of [[390,844],[844,390],[1024,768],[768,1024],[1194,834]]){
  await viewport(width,height);
  for(const stages of [1,2])for(const boosters of [0,2,4]){
   const state=stages===1?T.singlePad():T.launched(),f=state.flight;state.phase='coast';f.status='flying';f.controls.lit=false;f.t=1000;
   if(boosters){f.craft.boosters=boosters;f.boosters={status:'ready',fuel:P.BOOSTER.fuel};}
   await open(base,state);
   const rows=await call('const s=app.getScene(),f=app.controller.state.flight,render=s.renderer.render,rows=[];s.renderer.render=()=>{};try{for(const altitude of [0,50,200,1000,10000,60000,120000,200000]){f.state=[RocketParts.R+altitude,0,0,0,0,0];s.pitch=1.2;s.setData({...s.data,flight:f});s.scene.updateMatrixWorld(true);const V=s.camera.position.constructor,a=new V(0,1,0).applyMatrix4(s.contactGround.matrixWorld),b=new V(100/RocketParts.R,1,0).applyMatrix4(s.contactGround.matrixWorld),pa=s.project(a),pb=s.project(b),center=s.rocket.userData.partBounds.getCenter(new V()).multiplyScalar(s.rocket.scale.y).applyQuaternion(s.rocket.quaternion).add(s.rocket.position);rows.push({altitude,scale:s.rocket.scale.y,distance:s.camera.position.distanceTo(center),groundSpan:Math.hypot(pa.x-pb.x,pa.y-pb.y),pitch:s.pitch});}}finally{s.renderer.render=render;}s.draw();return rows;');
   assert(rows.every(r=>r.scale===.001&&r.pitch===1.2));assert(rows.every(r=>Math.abs(r.distance-rows[0].distance)<1e-8));assert(rows.every((r,i)=>!i||r.groundSpan<rows[i-1].groundSpan));
   const guard=await call('const s=app.getScene(),f=app.controller.state.flight;f.state=[RocketParts.R,0,0,0,0,0];s.pitch=-1;s.draw();const preserved=s.pitch===-1;f.state=[RocketParts.R+10000,0,0,0,0,0];s.draw();return{preserved,after:s.pitch};');assert(guard.preserved&&guard.after===-1);
   if(stages===1&&!boosters&&[390,1024].includes(width)){for(const altitude of [0,200,2000,120000]){await call('const s=app.getScene();app.controller.state.flight.state=[RocketParts.R+'+altitude+',0,0,0,0,0];app.controller.emit();s.pitch=.65;s.draw();');await shot(label+'-visual-ascent-'+width+'-'+altitude);}}
   report.flows.push({label,case:'visual-scale',width,height,stages,boosters,rows,guard});
  }
  for(const water of [false,true]){
   let state=T.singlePad();state.flight.status='flying';state.phase='coast';state=M.change(state,{type:'capsule-separate'});const f=state.flight,q=water?[P.R*Math.cos(-50000/P.R),P.R*Math.sin(-50000/P.R),0,0,0,0]:T.remoteHill(),a=Math.atan2(q[1],q[0]),hit=Recovery.contactVelocity(q,0),n=Math.sqrt(1+hit.slope**2),vr=(-5.2+hit.slope*4.4)/n,vt=(4.4+5.2*hit.slope)/n,r=Surface.radius(q,1000)+.35;
   Object.assign(f,{t:1000,state:[r*Math.cos(a),r*Math.sin(a),0,vr*Math.cos(a)-vt*Math.sin(a),vr*Math.sin(a)+vt*Math.cos(a),0],attitude:a-Math.atan2(vt,-vr)});f.capsule.chute={armed:true,phase:'main',since:980};f.upperStage.t=1000;f.upperStage.state=O.circular(200000);f.upperStage.controls.lit=false;f.upperStage.auto.mode='manual';await open(base,state);
   const first=await call('const s=app.getScene(),animate=s.animateEffects;s.animateEffects=()=>false;app.controller.play();app.controller.tick(.2,20000);app.controller.pause();s.draw();window.__visualLanding={s,animate,now:1000,model:JSON.stringify(app.getState()),camera:s.camera.position.clone(),other:s.otherRocket.position.clone()};s.effectClock=1000;return{status:app.getState().flight.status,camera:s.camera.position.toArray()};');assert.equal(first.status,'landed');
   const settling=await call('const h=window.__visualLanding,s=h.s,render=s.renderer.render;s.renderer.render=()=>{};const trace=[];try{for(let i=0;i<120;i++){h.now+=50;h.animate.call(s,h.now);if(i%5===4)trace.push({age:s.rocket.userData.landingMotion.age,camera:s.camera.position.toArray(),pose:s.rocket.userData.landingMotion.pose});}}finally{s.renderer.render=render;}s.draw();return{cameraTravel:s.camera.position.distanceTo(h.camera),otherTravel:s.otherRocket.position.distanceTo(h.other),unchanged:h.model===JSON.stringify(app.getState()),trace};');assert(settling.cameraTravel<1e-7&&settling.otherTravel<1e-7&&settling.unchanged,JSON.stringify(settling));
   const points=await call('const s=app.getScene(),mesh=s.contactGround.children[0],p=mesh.geometry.attributes.position,V=s.camera.position.constructor,points=[];mesh.updateMatrixWorld(true);for(let i=0;i<p.count;i++){const world=new V().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld),screen=s.project(world);if(screen.visible&&screen.x>30&&screen.x<s.host.clientWidth-30&&screen.y>40&&screen.y<s.host.clientHeight-30)points.push({index:i,world:world.toArray(),screen,depth:world.distanceTo(s.camera.position)});}points.sort((a,b)=>a.depth-b.depth);const chosen=[points[0],points[Math.floor(points.length/2)],points.at(-1)].filter(Boolean);window.__visualLanding.points=chosen;return chosen;');assert.equal(points.length,3,'Three visible ground landmarks');assert(points[2].depth>points[0].depth+0.005);
   const rates=[];
   for(const rate of [1,20,100,1000]){
    const result=await call('const h=window.__visualLanding,s=h.s,before=app.getState().flight.t;app.controller.play();const actual=RocketRuntime.advanceFrame(app.controller,.2,'+rate+');app.controller.pause();s.draw();const f=app.getState().flight,mesh=s.contactGround.children[0],p=mesh.geometry.attributes.position,V=s.camera.position.constructor;mesh.updateMatrixWorld(true);let worldError=0,pixelError=0;for(const point of h.points){const v=new V().fromBufferAttribute(p,point.index).applyMatrix4(mesh.matrixWorld),screen=s.project(v);worldError=Math.max(worldError,v.distanceTo(new V().fromArray(point.world)));pixelError=Math.max(pixelError,Math.hypot(screen.x-point.screen.x,screen.y-point.screen.y));}return{t:f.t,elapsed:f.t-before,actual,speed:RocketOrbit.elements(f.state).speed,horizontal:document.getElementById("speedValue").textContent,worldError,pixelError,upperStatus:f.upperStage.status};');assert(result.elapsed>0&&result.speed===0&&result.horizontal==='0.0'&&result.worldError<.00001&&result.pixelError<.5&&result.upperStatus==='flying',JSON.stringify(result));rates.push({rate,...result});
   }
   const steady=await call('const h=window.__visualLanding,s=h.s,camera=s.camera.position.clone(),render=s.renderer.render;s.renderer.render=()=>{};try{for(let i=0;i<200;i++){h.now+=50;h.animate.call(s,h.now);}}finally{s.renderer.render=render;}s.draw();return{cameraTravel:s.camera.position.distanceTo(camera),pose:s.rocket.userData.landingMotion.pose};');assert(steady.cameraTravel<1e-7);await shot(label+'-visual-anchored-'+(water?'water':'land')+'-'+width);await call('const h=window.__visualLanding;h.s.animateEffects=h.animate;h.s.effectClock=performance.now();delete window.__visualLanding;');
   report.flows.push({label,case:'visual-anchor',width,height,water,first,settling,points,rates,steady});
  }
 }
}

async function readouts(base,label){
 const state=M.change(T.reachOrbit(),{type:'capsule-separate'});state.flight.upperStage.auto.mode='manual';
 for(const [width,height]of [[320,568],[390,844],[844,390],[768,1024],[1024,768],[1280,800]]){
  await viewport(width,height);await open(base,state);
  async function measure(){return call('const rect=e=>e.getBoundingClientRect().toJSON();return{bar:rect(d.getElementById("flightReadoutBar")),clock:rect(d.querySelector(".flight-clock")),fields:["periapsisValue","apoapsisValue","timeValue"].map(id=>{const e=d.getElementById(id),range=d.createRange();range.selectNodeContents(e);return{id,text:e.textContent,font:parseFloat(getComputedStyle(e).fontSize),fit:e.dataset.fit,base:e.dataset.baseSize,box:rect(e),textBox:range.getBoundingClientRect().toJSON(),lines:range.getClientRects().length};}),boxes:[...d.querySelectorAll(".orbit-strip>span")].map(rect),markers:d.querySelectorAll(".body-marker,#selectedBodyLabel,#otherBodyLabel").length};');}
  function fits(r){assert.equal(r.markers,0);assert(r.bar.height<=34);assert(r.boxes.every(b=>b.height<=26&&Math.abs(b.top-r.boxes[0].top)<.5));assert(Math.abs(r.clock.top+r.clock.height/2-r.boxes[0].top-r.boxes[0].height/2)<1);for(const f of r.fields){assert.equal(f.lines,1);assert(f.textBox.width<=f.box.width+.5&&f.textBox.left>=f.box.left-.5&&f.textBox.right<=f.box.right+.5,JSON.stringify(f));}}
  async function stable(){let reading;await wait(async()=>{reading=await measure();try{fits(reading);return true;}catch{return false;}},"readout layout settled");return reading;}
  const normal=await stable();assert(normal.fields.slice(0,2).every(f=>f.font>=11&&f.font<=14),JSON.stringify(normal));
  for(const view of ['orbit','plane']){await click('[data-camera-view="'+view+'"]');assert.equal(await call('return app.diagnostics().view;'),view);assert.equal((await measure()).markers,0);}await click('#bodySelect');await click('[data-control-body="upper"]');assert.equal((await measure()).markers,0);await click('#bodySelect');await click('[data-control-body="main"]');
  const variants=[];
  for(const kind of ['long','negative','unbound','landed','normal']){
   await call('const f=app.controller.state.flight,r=RocketParts.R+200000;f.status="flying";f.state=RocketOrbit.circular(200000);f.t='+JSON.stringify(kind==='long'?604800:0)+';if('+JSON.stringify(kind)+'==="long")f.state=[r,0,0,0,Math.sqrt(RocketParts.MU*(2/r-2/(r+1e12))),0];if('+JSON.stringify(kind)+'==="negative"||'+JSON.stringify(kind)+'==="landed")f.state=[RocketParts.R,0,0,0,0,0];if('+JSON.stringify(kind)+'==="unbound")f.state=[r,0,0,0,Math.sqrt(2*RocketParts.MU/r)*1.1,0];if('+JSON.stringify(kind)+'==="landed")f.status="landed";app.controller.emit();');
   const reading=await stable();for(let i=0;i<2;i++){assert(Math.abs(reading.boxes[i].left-normal.boxes[i].left)<.5);assert(Math.abs(reading.boxes[i].width-normal.boxes[i].width)<.5);}if(kind==='long'){const value=reading.fields[1];if(width<=390)assert(value.font<14);assert(value.font===14||value.box.width-value.textBox.width<2);await shot(label+'-readout-long-'+width);}if(kind==='normal')assert(reading.fields.slice(0,2).every((f,i)=>f.font>=normal.fields[i].font-.05&&f.font<=14));variants.push({kind,...reading});
  }
  await shot(label+'-readout-orbit-'+width);if(width===390||width===1024){await click('#fullscreenButton');await stable();await click('#fullscreenButton');await stable();}
  const nextWidth=width===390?844:390;await viewport(nextWidth,nextWidth===844?390:844);await H.evaluate(cdp,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await stable();await viewport(width,height);await H.delay(60);await stable();report.flows.push({label,case:'readouts',width,height,normal,variants,resize:true,fullscreen:width===390||width===1024,bodyAndCameraSwitch:true});
 }
}

async function siteGround(base,label){
 const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight;
 f.state=[P.R+116.2,0,0,-4.9,0,0];f.t=2639.7;f.attitude=0;f.capsule.fuel=0;f.capsule.chute={armed:true,phase:'main',since:2106.6};
 f.upperStage.auto.mode='manual';
 await viewport(390,844);await open(base,state);
 const results=await H.evaluate(cdp,`(async()=>{
  const s=__rocketApp.getScene(),T=await import("./vendor/three-0.185.1/three.module.min.js"),{launchSiteShader,launchRoads}=await import("./terrain.js");
  const R=RocketParts.R,probes=[];
  for(const route of launchRoads){
   for(let i=1;i<route.length;i++){
    const [x,z]=route[i-1],[a,b]=route[i];
    for(let k=0;k<=40;k++)probes.push([x+(a-x)*k/40,z+(b-z)*k/40]);
   }
  }
  const roadSamples=probes.length;
  probes.push([320,-1789.5],[320,-1800],[328.2,-1600],[327,-1600],[333,-1600]);
  const samples=new T.DataTexture(new Float32Array(probes.flatMap(([x,z])=>[x,z,0,1])),probes.length,1,T.RGBAFormat,T.FloatType);
  samples.needsUpdate=true;
  const target=new T.WebGLRenderTarget(probes.length,1),material=new T.ShaderMaterial({
   uniforms:{samples:{value:samples}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:launchSiteShader+'uniform sampler2D samples;void main(){vec2 point=texelFetch(samples,ivec2(int(gl_FragCoord.x),0),0).xy;gl_FragColor=vec4(siteRoadColor(vec3(.30,.42,.32),point,.05),1.);}'
  });
  const probeScene=new T.Scene(),geometry=new T.PlaneGeometry(2,2),camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
  probeScene.add(new T.Mesh(geometry,material));
  const buffer=new Uint8Array(probes.length*4),previous=s.renderer.getRenderTarget();
  try{s.renderer.setRenderTarget(target);s.renderer.render(probeScene,camera);s.renderer.readRenderTargetPixels(target,0,0,probes.length,1,buffer);}
  finally{s.renderer.setRenderTarget(previous);geometry.dispose();material.dispose();target.dispose();samples.dispose();}
  const red=i=>buffer[i*4],roadGaps=probes.slice(0,roadSamples).filter((_,i)=>Math.abs(red(i)-77)<3).length;
  const [dash,asphalt,edge,inner,grass]=Array.from({length:5},(_,i)=>red(roadSamples+i));
  const details=s.landscape.nearDetails;
  const budget={batches:details.length,triangles:details.reduce((sum,m)=>sum+m.count*(m.geometry.index||m.geometry.attributes.position).count/3,0),
   forest:s.forest.userData.trianglesPerTree,trees:details[0].count,crowns:details.slice(1,4).reduce((n,m)=>n+m.count,0)};
  const results=[],matrix=new T.Matrix4(),ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for(const [quality,altitude] of [[0,116.2],[1,116.2],[2,116.2],[0,850],[0,0],[0,116.2]]){
   const f=__rocketApp.controller.state.flight;
   s.quality=quality;f.state[0]=R+altitude;s.yaw=-.65;s.pitch=.19;__rocketApp.controller.emit();
   const before=JSON.stringify(__rocketApp.getState());
   const contact=s.contactGround,mesh=contact.children[0],original=contact.matrixWorld.clone();
   let sampleError=0;
   contact.matrixWorld.identity();mesh.updateMatrixWorld(true);
   for(const [x,z] of [[100,0],[320,60],[500,60],[650,247],[-601,175],[980,190]]){
    ray.ray.origin.set(x/R,1.001,z/R);
    const hit=ray.intersectObject(mesh)[0];
    if(hit&&Math.hypot(x,z)<contact.userData.radius)sampleError=Math.max(sampleError,Math.abs((hit.point.y-1)*R-contact.groundHeightAt(x,z)));
   }
   contact.matrixWorld.copy(original);contact.updateMatrixWorld(true);
   let maxRootGap=0;
   const trunk=s.landscape.nearDetails[0];
   for(let i=0;trunk.visible&&i<trunk.count;i++){
    trunk.getMatrixAt(i,matrix);
    const m=matrix.elements,y=contact.groundHeightAt(m[12],m[14]);
    if(Number.isFinite(y))maxRootGap=Math.max(maxRootGap,Math.abs(y-(m[13]-.4375*m[5])));
   }
   const mid=s.forest.children[0];
   let maxTree=0;
   for(let i=0;i<mid.count;i++){mid.getMatrixAt(i,matrix);maxTree=Math.max(maxTree,R*matrix.elements[5]);}
   const shader=s.renderer.info.programs.every(p=>p.diagnostics?.runnable!==false);
   results.push({quality,altitude,sampleError,trunksVisible:trunk.visible,maxRootGap,midTrees:mid.count,maxTree,shader,unchanged:before===JSON.stringify(__rocketApp.getState())});
  }
  return {roadSamples,roadGaps,dash,asphalt,edge,inner,grass,results,budget};
 })()`);
 assert(results.roadSamples>300&&results.roadGaps===0,JSON.stringify(results));
 const {batches,triangles,forest,trees,crowns}=results.budget;
 assert(batches<=12&&triangles<=20220&&forest<=18&&trees>=400&&crowns===trees,JSON.stringify(results.budget));
 assert(results.dash-results.asphalt>100&&results.edge-results.inner>70&&Math.abs(results.grass-77)<3,JSON.stringify(results));
 assert(results.results.every(r=>r.sampleError<.002&&r.maxRootGap<.002&&r.midTrees>0&&r.maxTree<26&&r.trunksVisible===(r.quality<2)&&r.shader&&r.unchanged),JSON.stringify(results));
 await shot(label+'-sharper-road-116m');
 await call(`app.controller.state=${JSON.stringify(T.singlePad(0,0,3))};app.controller.emit();app.view('follow',true);
  const s=app.getScene();s.yaw=-2.45;s.pitch=.42;s.setZoom(.78);s.draw();`);
 const shadow=await H.evaluate(cdp,`(async()=>{
  const s=__rocketApp.getScene(),T=await import('./vendor/three-0.185.1/three.module.min.js');
  const width=240,height=160,target=new T.WebGLRenderTarget(width,height),previous=s.renderer.getRenderTarget(),casters=[];
  target.texture.colorSpace=T.SRGBColorSpace;
  s.rocket.traverseVisible(mesh=>{if(mesh.castShadow)casters.push(mesh);});
  const read=()=>{const pixels=new Uint8Array(width*height*4);s.renderer.render(s.scene,s.camera);s.renderer.readRenderTargetPixels(target,0,0,width,height,pixels);return pixels;};
  let groundPixels=0;
  try{
   s.renderer.setRenderTarget(target);
   const shaded=read();for(const mesh of casters)mesh.castShadow=false;const lit=read();
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(y>=height*.42&&x>=width*.38&&x<=width*.62)continue;
    const i=4*(y*width+x);
    if(lit[i]+lit[i+1]+lit[i+2]-shaded[i]-shaded[i+1]-shaded[i+2]>18)groundPixels++;
   }
  }finally{
   for(const mesh of casters)mesh.castShadow=true;
   s.renderer.setRenderTarget(previous);target.dispose();s.draw();
  }
  const active=s.sunLight.castShadow,mapSize=s.sunLight.shadow.map?.width;
  s.quality=2;s.draw();const lowest=s.sunLight.castShadow;
  return {active,mapSize,groundPixels,lowest};
 })()`);
 assert(shadow.active&&shadow.mapSize===512&&shadow.groundPixels>3&&!shadow.lowest,JSON.stringify(shadow));
 report.flows.push({label,case:'site-ground',...results,shadow});
}

async function terrainForest(base,label){
 const Surface=require('../sim/rocket-side-booster-lab/surface');
 for(const [width,height]of [[390,844],[1024,768],[768,1024]]){
  await viewport(width,height);
  for(const [name,x,agl]of [['launch',0,0],['forest',10000,40],['ridge',30000,3000],['valley',80000,10000],['ascent',110000,30000],['high',140000,80000],['space',190000,200000],['global-mountain',1000000,10000]]){
   const state=T.launched(),theta=x/P.R,q=[P.R*Math.cos(theta),P.R*Math.sin(theta),0,0,0,0],r=Surface.radius(q)+agl;
   state.phase=agl?'coast':'pad';state.flight.status=agl?'flying':'pad';state.flight.controls.lit=false;state.flight.state=[r*Math.cos(theta),r*Math.sin(theta),0,0,0,0];
   await open(base,state);
   const result=await call('const s=app.getScene(),f=s.data.flight,model=JSON.stringify(app.getState()),THREE=s.rocket.position.constructor;const animate=s.animateEffects;s.animateEffects=()=>false;s.yaw=-1.0;s.pitch=.35;s.draw();const before=s.forest.children.filter(o=>o.isInstancedMesh&&o.visible).map(o=>Array.from(o.instanceMatrix.array));const origin=s.globalTerrain.matrixWorld.clone(),p=new THREE(0,1,0).applyMatrix4(origin);f.t+=500;s.draw();const after=s.forest.children.filter(o=>o.isInstancedMesh&&o.visible).map(o=>Array.from(o.instanceMatrix.array)),drift=p.distanceTo(new THREE(0,1,0).applyMatrix4(s.globalTerrain.matrixWorld));f.t-=500;s.draw();const diagnostics=s.diagnostics(),normal=s.relief.children.filter(o=>o.geometry?.attributes.landFade).length;s.animateEffects=animate;return{diagnostics,drift,stable:JSON.stringify(before)===JSON.stringify(after),unchanged:model===JSON.stringify(app.getState()),normal,fineDepth:s.globalTerrain.children.filter(o=>o.isMesh&&o!==s.globalTerrain.children[0]).every(o=>o.material.depthTest),shaders:s.renderer.info.programs.every(p=>p.diagnostics?.runnable!==false)};');
   assert(result.stable&&result.unchanged&&result.shaders&&result.drift<1e-10,JSON.stringify(result));assert(result.diagnostics.forest.cached<=12&&result.diagnostics.forest.nearTrees<=1296&&result.diagnostics.forest.canopies<=256);assert(result.normal===48);if(name==='global-mountain')assert(result.fineDepth,'Fine mountain faces require depth occlusion');if(name==='forest')assert(result.diagnostics.forest.nearTrees>0,'Near forest missing '+JSON.stringify(result));await shot(label+'-terrain-'+name+'-'+width);report.flows.push({label,case:'terrain',width,height,name,x,agl,...result});
  }
  const cache=await call('const s=app.getScene(),f=s.data.flight,original=f.state.slice(),render=s.renderer.render,now=performance.now(),samples=[];s.renderer.render=()=>{};try{for(let i=0;i<24;i++){const a=(10000+i*1800)/RocketParts.R,r=RocketParts.R+RocketSurface.heightAt(Math.sin(a),Math.cos(a),0)+300;f.state=[r*Math.cos(a),r*Math.sin(a),0,0,0,0];const t=performance.now();s.draw();samples.push(performance.now()-t);if(s.forest.userData.cached>12)throw Error("Unbounded forest cache");}s.quality=2;s.draw();const low=!s.forest.visible;s.quality=0;s.reducedMotion=true;s.draw();return{low,ms:performance.now()-now,samples,forest:s.forest.userData};}finally{f.state=original;s.renderer.render=render;s.reducedMotion=false;s.draw();}');assert(cache.low&&cache.forest.cached<=12);report.flows.push({label,case:'terrain-cache',width,height,...cache});
  if(width===1024){
   const state=T.launched(),angle=28000/P.R,r=P.R+Surface.heightAt(Math.sin(angle),Math.cos(angle),0)+400;state.phase='coast';state.flight.status='flying';state.flight.controls.lit=false;state.flight.state=[r*Math.cos(angle),r*Math.sin(angle),0,0,0,0];await open(base,state);
   const layers=[];
   for(const mode of ['natural','gray','normal','second-sun','opposite']){
    const frame=await call(`const s=app.getScene();s.animateEffects=()=>false;s.yaw=${mode==='opposite'?1.5:-1.1};s.pitch=.15;s.draw();const materials=new Set([s.earth.material,s.contactGround.children[0].material,...s.relief.children.filter(o=>o.geometry?.attributes.landFade).map(o=>o.material),...s.globalTerrain.children.filter(o=>o.material).map(o=>o.material)]),saved=[...materials].map(m=>({m,compile:m.onBeforeCompile,key:m.customProgramCacheKey})),mode=${JSON.stringify(mode)},forest=s.forest.visible;if(mode==='gray'||mode==='normal'){s.forest.visible=false;for(const row of saved){const {m,compile,key}=row;m.onBeforeCompile=shader=>{compile.call(m,shader);shader.fragmentShader=mode==='gray'?shader.fragmentShader.replace(' float footprint=max(length(dFdx(metres)),',' base=vec3(.42);float footprint=max(length(dFdx(metres)),'):shader.fragmentShader.replace(' return color;\\n}',' return normalize(normal)*.5+.5;\\n}');};m.customProgramCacheKey=()=>key.call(m)+':terrain-check-'+mode;m.needsUpdate=true;}}if(mode==='second-sun'){s.planetSun.set(.7,.8,-.4).normalize();s.sunLight.position.copy(s.planetSun);}s.renderer.render(s.scene,s.camera);const result={mode,diagnostics:s.diagnostics(),heap:performance.memory?.usedJSHeapSize,coarsePointer:matchMedia('(pointer: coarse)').matches,shaders:s.renderer.info.programs.every(p=>p.diagnostics?.runnable!==false)};window.__terrainLayerRestore=()=>{for(const {m,compile,key}of saved){m.onBeforeCompile=compile;m.customProgramCacheKey=key;m.needsUpdate=true;}s.forest.visible=forest;};return result;`);
    assert(frame.shaders);assert.equal(frame.diagnostics.contact.triangles,12800);if(frame.coarsePointer)assert.equal(frame.diagnostics.earthMapWidth,2048);await shot(label+'-natural-region-'+mode+'-1024');await call('window.__terrainLayerRestore();delete window.__terrainLayerRestore;');layers.push(frame);
   }
   if(label==='source'){
    await call('const s=app.getScene(),f=app.controller.state.flight,a=28000/RocketParts.R,r=RocketParts.R+RocketSurface.heightAt(Math.sin(a),Math.cos(a),0)+1500;f.state=[r*Math.cos(a),r*Math.sin(a),0,-150*Math.sin(a),150*Math.cos(a),0];s.quality=0;s.yaw=-1.1;s.pitch=.15;window.__terrainObserve=s.observeFrame;s.observeFrame=()=>{};app.controller.emit();app.controller.play();');
    const video=await H.evaluate(cdp,'new Promise(resolve=>{const s=window.__rocketApp.getScene(),stream=s.renderer.domElement.captureStream(24),recorder=new MediaRecorder(stream,{mimeType:"video/webm"}),chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.readAsDataURL(new Blob(chunks,{type:"video/webm"}));for(const t of stream.getTracks())t.stop();};recorder.start();setTimeout(()=>recorder.stop(),7000);})');fs.writeFileSync(path.join(out,'natural-region-flight.webm'),Buffer.from(video,'base64'));await call('app.controller.pause();const s=app.getScene();s.observeFrame=window.__terrainObserve;delete window.__terrainObserve;');
   }
   const lod=await call('const s=app.getScene(),rows=[];for(const quality of [0,1,2,0]){s.quality=quality;s.draw();rows.push({quality,levels:s.relief.userData.levels.slice(),contactRebuilds:s.contactGround.userData.rebuilds,trees:s.forest.visible});}return rows;');assert(lod[2].levels.every(level=>level===2)&&!lod[2].trees);assert(lod[3].contactRebuilds>lod[0].contactRebuilds);report.flows.push({label,case:'terrain-layers',width,height,layers,lod});
  }
 }
}

async function terrainSample(base,label){
 for(const [width,height]of [[320,568],[390,844],[1024,768],[768,1024],[844,390]]){
  await viewport(width,height);await cdp.send('Page.navigate',{url:base+'/'+slug+'/terrain-sample.html'});await wait(()=>call('return Boolean(window.__terrainSample?.stats.renders);'),'terrain sample startup');
  const layout=await call('const s=window.__terrainSample,r=e=>e.getBoundingClientRect().toJSON();return{header:r(d.querySelector("header")),canvas:r(s.host),root:[d.scrollingElement.scrollWidth,d.scrollingElement.scrollHeight],buttons:[...d.querySelectorAll(".sample-navigation button:not([hidden]),#fullscreenButton")].map(r),metadata:s.data.header};');assert(layout.root[0]<=width+1&&layout.root[1]<=height+1);for(const b of layout.buttons)assert(b.height>=44&&b.width>=44&&b.right<=width+.5&&b.bottom<=height+.5,JSON.stringify(b));
  if(width<=390){const start=await call('const s=window.__terrainSample,r=s.host.getBoundingClientRect();return{x:r.x+r.width*.5,y:r.y+r.height*.52,camera:s.camera.position.toArray(),distance:s.diagnostics().distance,scale:visualViewport.scale};');await pointer({x:start.x,y:start.y},{x:start.x+45,y:start.y+12},true);const moved=await call('return window.__terrainSample.camera.position.toArray();');assert(moved.some((v,i)=>Math.abs(v-start.camera[i])>1));const points=(spread)=>[{x:start.x-spread,y:start.y,id:91,radiusX:2,radiusY:2},{x:start.x+spread,y:start.y,id:92,radiusX:2,radiusY:2}];await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(35)});for(let i=1;i<=6;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(35+i*5)});await H.delay(20);}await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await H.delay(100);const pinch=await call('return{distance:window.__terrainSample.diagnostics().distance,scale:visualViewport.scale};');assert(pinch.distance<start.distance*.85&&pinch.scale===start.scale,'Trusted terrain pinch must zoom the terrain only');}
  const samples=[];for(const view of ['overview','low','top']){await click('[data-view="'+view+'"]');await H.delay(2200);await shot(label+'-natural-sample-'+view+'-'+width);samples.push(await call('return window.__terrainSample.diagnostics();'));}
  await click('[data-view="low"]');await H.delay(2000);await click('.sample-inspect summary');for(const mode of ['gray','normal','wire','natural']){await click('[data-mode="'+mode+'"]');await wait(()=>call('return window.__terrainSample.diagnostics().mode==='+JSON.stringify(mode)+';'),'sample '+mode+' layer');if(width===1024)await shot(label+'-natural-sample-'+mode+'-'+width);}await click('#sampleSun');assert(await call('return window.__terrainSample.diagnostics().sunAlternate;'));if(width===1024)await shot(label+'-natural-sample-second-sun');await click('#sampleForest');assert(!await call('return window.__terrainSample.forests.visible;'));if(width===1024)await shot(label+'-natural-sample-no-forest');await click('#sampleForest');await click('.sample-inspect summary');
  await click('[data-view="flight"]');await H.delay(1500);await click('#samplePause');const before=await call('return window.__terrainSample.diagnostics();');await H.delay(300);const paused=await call('return window.__terrainSample.diagnostics();');assert.equal(before.phase,paused.phase);await shot(label+'-natural-sample-flight-'+width);await click('#samplePause');await H.delay(300);assert((await call('return window.__terrainSample.diagnostics().phase;'))>before.phase);
  if(width===1024&&label==='source'){
   const video=await H.evaluate(cdp,'new Promise(resolve=>{const s=window.__terrainSample,stream=s.renderer.domElement.captureStream(24),recorder=new MediaRecorder(stream,{mimeType:"video/webm"}),chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=async()=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.readAsDataURL(new Blob(chunks,{type:"video/webm"}));for(const t of stream.getTracks())t.stop();};recorder.start();setTimeout(()=>recorder.stop(),7000);})');fs.writeFileSync(path.join(out,'natural-terrain-flight.webm'),Buffer.from(video,'base64'));
  }
  await click('#samplePause');const stats=await call('return window.__terrainSample.diagnostics();');assert(stats.cached<=32&&stats.nearTrees<=1690&&stats.triangles<100000&&stats.localDetail,JSON.stringify(stats));
  if(width===1024){await click('#fullscreenButton');assert(await call('return Boolean(d.fullscreenElement);'));await click('#fullscreenButton');await call('window.__terrainSample.renderer.forceContextLoss();');await wait(()=>call('return !d.getElementById("sampleLoading").hidden;'),'sample context loss');await call('window.__terrainSample.renderer.forceContextRestore();');await wait(()=>call('return d.getElementById("sampleLoading").hidden;'),'sample context recovery');}
  report.flows.push({label,case:'sample',width,height,layout,samples,stats,contextRecovery:width===1024});
 }
}

async function solar(base,label){return require('./rocket-solar-browser-cases').run({base,label,cdp,call,viewport,open,wait,shot,report,click});}
async function night(base,label){return Sky.night({base,label,T,cdp,call,viewport,open,wait,shot,report});}
async function sky(base,label){return Sky.run({base,label,P,T,H,cdp,call,viewport,open,wait,shot,click,pointer,key,report});}
async function world(base,label){return World.run({base,label,P,T,H,cdp,call,viewport,open,wait,shot,report});}
async function detail(base,label){return World.detail({base,label,P,T,H,cdp,call,viewport,open,wait,shot,report});}
async function localTransfer(base,label){
  await viewport(1024,768);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:70,downloadThroughput:2*1024*1024,uploadThroughput:2*1024*1024});
  const delivered=[];
  const measure=(request,response)=>{
   const end=response.end;
   response.end=function(body,...args){
    const bytes=typeof body==='string'?Buffer.byteLength(body):body?.byteLength||0;
    if(bytes&&this.statusCode===200)this.once('finish',()=>delivered.push([request.url,bytes]));
    return end.call(this,body,...args);
   };
  };
  server.prependListener('request',measure);
  const traffic=async()=>{
   const ms=await call('return Math.round(performance.now());');
   const files=delivered.filter(([path])=>{
   const name=path.split('/').at(-1);
   return path.includes("/assets/global/")||path.includes("/assets/global-detail/")||name.startsWith("surface")||
    name.endsWith("-v2.gz")||name.startsWith("earth-")||["clouds.webp","starfield.webp"].includes(name);
   });
   return {ms,bodyBytes:files.reduce((n,[,bytes])=>n+bytes,0),allBodyBytes:delivered.reduce((n,[,bytes])=>n+bytes,0),files};
  };
  try{
    const cold=[];
    for(let i=0;i<3;i++){
      delivered.length=0;
      const search='?terrainRun='+i;
      await cdp.send('Network.clearBrowserCache');
      await cdp.send('Page.navigate',{url:base+'/'+slug+'/index.html'+search});
      await wait(()=>call('return location.search==='+JSON.stringify(search)+'&&Boolean(app?.getScene()?.renderCount);'),'cold factory');
      const factory=await traffic();
      await wait(()=>call('return app.getScene().flightReady;'),'cold flight ready');
      const ready=await traffic();
      for(const name of ['region-v2.gz','world-v2.gz','region-mesh-v2.gz','coarse.bin.gz','earth-4k.webp']){
        assert(ready.files.some(([file])=>file.endsWith('/'+name)),'Missing measured terrain resource '+name);
      }
      assert(ready.bodyBytes<=5000000,JSON.stringify(ready));
      cold.push({factory,ready});
    }
    const readyTraffic=await traffic();
    const pad=T.singlePad(0,1,0);
    await call('app.controller.state='+JSON.stringify(pad)+';app.controller.emit();app.view("follow");');
    assert(await call('return app.command({type:"ignite"});'));
    await call('app.controller.play();app.controller.tick(3,20000);app.controller.pause();');
    assert(await call('return app.command({type:"stop"})&&app.command({type:"capsule-separate"})&&app.command({type:"chute-arm"});'));
    for(let i=0;i<35;i++){
      // Keep one displayed frame per 20 s transfer sample. play(), pause()
      // and emit() used to submit three frames in one blocking CDP command.
      const ended=await call('const c=app.controller;c.running=true;try{c.tick(20,20000);}finally{c.pause();}return RocketRecovery.terminal(app.getState().flight);');
      if(ended)break;
    }
    assert.equal(await call('return app.getState().flight.status;'),'landed');
    await call('const s=app.getScene();s.yaw+=Math.PI/2;s.draw();');
    for(const [distance,height] of [[1800000,30000],[2700000,250000],[5700000,100000000]]){
      const a=distance/P.R,r=P.R+height;
      await call(`const f=app.controller.state.flight,s=app.getScene();f.status='flying';f.state=[${r*Math.cos(a)},${r*Math.sin(a)},0,0,2800,0];
        app.controller.emit();app.view('follow');s.yaw=-1.1;s.pitch=.75;s.draw();`);
    }
    await call('app.view("plane",true);const s=app.getScene();s.setZoom(12);s.draw();app.view("orbit",true);s.draw();');
    await H.delay(30000);
    const landed=await traffic();
    assert.equal(landed.allBodyBytes,readyTraffic.allBodyBytes,'Flight and camera changes must not transfer any further files');
    report.flows.push({label,case:'local-transfer',cold,landed,flightBodyBytes:landed.allBodyBytes-readyTraffic.allBodyBytes});
  }finally{
    server.removeListener('request',measure);
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  }
}
async function preparation(base,label){
  await viewport(390,844);
  const {identifier}=await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    const original=window.fetch,requests=[];
    window.__flightAssetGate=requests;
    window.fetch=(input,options={})=>{
      const kind=['world-v2.gz','region-v2.gz','global-detail/tiles.json.gz'].find(name=>String(input).endsWith(name));
      if(!kind)return original(input,options);
      return new Promise((resolve,reject)=>{
        const entry={kind,done:false,aborted:false,release(mode){
          this.done=true;
          if(mode==='bad-gzip')resolve(new Response(new Uint8Array(window.RocketSurfaceData.fine.bytes)));
          else if(mode==='unavailable')resolve(new Response(null,{status:404}));
          else original(input,options).then(resolve,reject);
        }};
        requests.push(entry);
        options.signal.addEventListener('abort',()=>{entry.aborted=true;reject(options.signal.reason);},{once:true});
      });
    };
  })()`});
  try{
    await cdp.send('Page.navigate',{url:base+'/'+slug+'/index.html'});
    await wait(()=>call('return app?.getScene()?.renderCount>0&&window.__flightAssetGate.length===2;'),'factory with both heights held');
    assert(await call('return d.getElementById("launchButton").disabled&&!app.getScene().flightReady;'));
    assert(await call('app.view("orbit");return app.diagnostics().view==="factory"&&d.querySelector("[data-camera-view=orbit]").disabled&&d.querySelector("[data-camera-view=plane]").disabled;'));
    await call('window.__assemblyTouches=[];d.addEventListener("pointerdown",e=>window.__assemblyTouches.push([e.isTrusted,e.pointerType]));');
    for(const part of ['engine-0','large','capsule']){
      const endpoints=await call(`const part=${JSON.stringify(part)},handle=d.querySelector('[data-part-handle="'+part+'"]');
        handle.scrollIntoView({block:'nearest'});const r=handle.getBoundingClientRect(),s=app.getScene().host.getBoundingClientRect(),slot=app.getGeometry(part).slots.find(slot=>slot.visible&&slot.compatible);
        return{from:{x:r.x+r.width/2,y:r.y+r.height/2},to:{x:s.x+slot.x,y:s.y+slot.y}};`);
      await pointer(endpoints.from,endpoints.to);
    }
    assert(await call('return window.__assemblyTouches.filter(([trusted,type])=>trusted&&type==="touch").length>=3;'));
    const craft=await call('return app.getState().craft;');
    assert(P.complete(craft));
    assert(await call('return !app.command({type:"launch"})&&!app.controller.command({type:"launch"})&&app.getState().phase==="workshop";'));
    await shot(label+'-explorer-factory-before-heights');
    await call('window.__flightAssetGate.find(r=>r.kind==="world-v2.gz").release("unavailable");');
    await wait(()=>call('return !d.getElementById("retryFlightPreparation").hidden&&window.__flightAssetGate[1].aborted&&window.__flightAssetGate[0].aborted;'),'failed batch aborts both requests');
    assert.deepEqual(await call('return app.getState().craft;'),craft);
    await click('#retryFlightPreparation');
    await wait(()=>call('return window.__flightAssetGate.length===4;'),'new pair of height requests');
    await call('d.getElementById("retryFlightPreparation").click();window.__flightAssetGate.find(r=>r.kind==="region-v2.gz"&&!r.aborted).release("bad-gzip");');
    await wait(()=>call('return !d.getElementById("retryFlightPreparation").hidden;'),'malformed gzip is rejected');
    assert(await call('return window.__flightAssetGate.length===4&&d.getElementById("launchButton").disabled&&RocketSurface.surfaceGrid().width<8193;'));
    assert.deepEqual(await call('return app.getState().craft;'),craft);
    await call('app.getScene().renderer.forceContextLoss();');
    await wait(()=>call('return app.getScene().lost;'),'factory WebGL lost');
    await call('app.getScene().renderer.forceContextRestore();');
    await wait(()=>call('return !app.getScene().lost;'),'factory WebGL restored');
    await click('#retryFlightPreparation');
    await wait(()=>call('return window.__flightAssetGate.length===6;'),'third pair of height requests');
    await call('window.__flightAssetGate.findLast(r=>r.kind==="world-v2.gz").release();');
    await wait(()=>call('return performance.getEntriesByType("resource").some(e=>e.name.endsWith("world-v2.gz"));'),'world heights respond first');
    assert(await call('return d.getElementById("launchButton").disabled&&RocketSurface.surfaceGrid().width<8193;'));
    await call('window.__flightAssetGate.findLast(r=>r.kind==="region-v2.gz").release();');
    await wait(()=>call('return !d.getElementById("launchButton").disabled;'),'both validated heights and base scene');
    assert.deepEqual(await call('return app.getState().craft;'),craft);
    assert(await call('return RocketSurface.surfaceGrid().width===8193&&window.__flightAssetGate.length===6;'));
    assert(await call('return !d.querySelector("[data-camera-view=orbit]").disabled&&!d.querySelector("[data-camera-view=plane]").disabled;'));
    await call(`const scheduler=window.scheduler,original=scheduler.yield;
      scheduler.yield=function(){
       if(!app.getScene().regionalRequest)return original.call(scheduler);
       window.__regionalAtPad=app.getScene().regionalRequest;
       return new Promise(resolve=>{window.__resumeRegion=()=>{scheduler.yield=original;resolve();};});
      };`);
    await click('#launchButton');
    await wait(()=>call('return Boolean(window.__resumeRegion);'),'regional texture generation starts');
    await call('app.view("orbit");');
    await wait(()=>call('return window.__regionalAtPad.signal.aborted;'),'leaving the ground view cancels regional texture generation');
    await call('window.__resumeRegion();');
    await click('#igniteButton');
    assert(await call('RocketRuntime.advanceFrame(app.controller,2,1);app.controller.pause();return app.getState().flight.status==="flying";'));
    assert(await call('return !app.controller.running&&!app.getScene().diagnostics().regionalSurfaceReady;'));
    const probe='const f=app.getState().flight,s=app.getScene();return {flight:f,agl:RocketSurface.clearance(f.state,f.t),position:s.rocket.position.toArray()};';
    await call('app.view("follow");');
    const before=await call(probe);
    await wait(()=>call('return app.getScene().diagnostics().regionalSurfaceReady;'),'regional texture generated on revisiting');
    assert.deepEqual(await call(probe),before);
    await call('const s=app.getScene(),f=app.controller.state.flight,a=.17,r=RocketParts.R+50000;f.state=[r*Math.cos(a),r*Math.sin(a),0,0,2300,0];s.yaw=-1.1;s.pitch=.75;app.controller.emit();');
    assert(await call('return !window.__flightAssetGate.some(r=>r.kind==="global-detail/tiles.json.gz")&&app.getScene().globalTerrain.userData.pending===0;'));
    await call('app.command({type:"workshop"});app.view("factory");');
    assert(await call('return window.__flightAssetGate.length===6&&app.getScene().globalTerrain.userData.pending===0;'));
    await cdp.send('Page.reload');
    await wait(()=>call('return app?.getScene()?.renderCount>0;'),'factory refresh');
    assert.deepEqual(await call('return app.getState();'),M.fresh());
    report.flows.push({label,case:'preparation',trustedDrag:true,httpAndGzipRetry:true,preservedCraft:true,contextRestored:true,visualFallback:true,unchangedFlight:true,noGlobalRequests:true});
  }finally{await cdp.send('Page.removeScriptToEvaluateOnNewDocument',{identifier});}
  for(const response of ['success','failure']){
    await open(base);
    await call(`app.controller.state.craft=${JSON.stringify(T.launched().craft)};app.controller.emit();
      const fetchOriginal=window.fetch;
      window.fetch=(input,options)=>{
        if(!String(input).endsWith('/lunar-ephemeris.bin.gz'))return fetchOriginal(input,options);
        return new Promise((resolve,reject)=>{
          window.__releaseLunarRequest=failed=>failed?reject(Error('Delayed unavailable ephemeris')):fetchOriginal(input,options).then(resolve,reject);
        });
      };`);
    await click('#lunarReturn');
    await wait(()=>call('return Boolean(window.__releaseLunarRequest);'),'delayed lunar request');
    await click('#launchButton');
    assert.equal(await call('return app.getState().phase;'),'pad');
    await click('#returnWorkshop');
    const retained=await call('return app.getState();');
    await call(`window.__releaseLunarRequest(${response==='failure'});`);
    await wait(()=>call('return !d.getElementById("lunarReturn").disabled;'),'obsolete lunar operation settles');
    assert.deepEqual(await call('return app.getState();'),retained);
    assert(await call('return !app.controller.running&&app.diagnostics().view==="factory"&&!d.getElementById("lunarTransferHint").textContent.includes("未能");'));
    report.flows.push({label,case:'lunar-preparation-cancel',response,retainedPhase:retained.phase});
  }
}
async function events(base,label){
  for(const [width,height,touch]of [[1280,900,false],[1100,800,false],[1194,834,true],[834,1194,true],[390,844,true],[320,500,true],[568,320,true]]){
    await viewport(width,height);
    if(!touch)await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:false});
    const state=M.change(T.launched(),{type:'workshop'});
    await open(base);
    await call(`app.controller.state=${JSON.stringify(M.change(state,{type:'boosters'}))};app.controller.emit();`);
    await click('#launchButton');assert(await call('return d.getElementById("flightEvents").hidden;'));
    await click('#igniteButton');
    await wait(()=>call('return app.controller.events[0]?.type==="liftoff";'),'real liftoff event');
    await click('#playButton');
    await call('app.controller.play();app.controller.tick(RocketParts.BOOSTER.fuel*RocketParts.BOOSTER.isp*RocketParts.G0/RocketParts.BOOSTER.thrust+1,20000);app.controller.pause();');
    const eventUI=()=>call(`const e=d.getElementById('flightEventsToggle'),panel=d.getElementById('controlPanel');return {
      latest:d.getElementById('latestEvent').textContent,previous:d.getElementById('previousEvent').textContent,
      shown:!d.getElementById('previousEvent').hidden,toggle:!e.hidden,target:e.getBoundingClientRect().height,
      history:app.controller.events,focus:d.activeElement===e,panelHeight:panel.clientHeight,
      root:[d.scrollingElement.scrollWidth,d.scrollingElement.scrollHeight]
    };`);
    const first=await eventUI(),[burnout,liftoff]=first.history;
    assert.equal(burnout.type,'booster-spent');assert.equal(liftoff.type,'liftoff');
    assert.equal(first.latest,'T+ '+burnout.t.toFixed(1)+' s　助推器燃盡');
    assert.equal(first.previous,'T+ '+liftoff.t.toFixed(1)+' s　火箭離地');
    const compact=touch||width<1200;
    assert.equal(first.shown,!compact);assert.equal(first.toggle,compact);
    assert(first.root[0]<=width+1&&first.root[1]<=height+1);
    await shot(label+'-explorer-events-'+width+'x'+height);
    if(compact){
      assert(first.target>=44);
      if(!touch){
        const center=await call('const r=d.getElementById("flightEventsToggle").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};');
        await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...center});
        assert(await call('const e=d.getElementById("flightEventsToggle");return e.matches(":hover")&&getComputedStyle(e).backgroundColor==="rgba(0, 0, 0, 0)";'));
      }
      await click('#flightEventsToggle',touch);assert((await eventUI()).shown);
      await call('d.getElementById("flightEventsToggle").focus();app.command({type:"jettison"});');
      const expanded=await eventUI();assert(expanded.shown&&expanded.focus&&expanded.panelHeight>=44,JSON.stringify(expanded));
      await key('Enter');assert(!(await eventUI()).shown);
      await click('#flightEventsToggle',touch);assert((await eventUI()).shown);
      const control=await call('const e=d.getElementById("pitchDial");e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect(),p=d.getElementById("controlPanel").getBoundingClientRect();return r.bottom>p.top&&r.top<p.bottom;');
      assert(control);
      if(height<=500){
        await click('[data-throttle="-1"]',true);await click('[data-pitch="1"]',true);
        assert(await call('const c=app.getState().flight.controls;return c.throttle===.99&&c.angle===1;'));
      }
      if(touch)assert(await call('return [...d.querySelectorAll(".scroll-strip")].every(e=>{const r=e.getBoundingClientRect();return r.width>=32&&r.height>0&&d.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest(".scroll-strip")===e;});'));
    }
    if(width===390){await click('#fullscreenButton');assert(await call('return Boolean(d.fullscreenElement)&&!d.getElementById("flightEvents").hidden;'));await click('#fullscreenButton');}
    await click('#returnWorkshop');assert(await call('return !app.controller.events.length&&d.getElementById("flightEvents").hidden;'));
    report.flows.push({label,case:'events',width,height,touch,first,expanded:compact,keyboard:compact});
  }
}
async function distantCamera(base,label){
  for(const [width,height]of [[320,568],[390,460],[390,844],[844,390],[1280,800]]){
    const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight;
    const radius=P.R+98500000,angle=1.2,speed=Math.sqrt(P.MU/radius);
    state.phase='coast';f.t=46500;f.capsule.fuel=0;f.controls.lit=false;
    f.state=[radius*Math.cos(angle),radius*Math.sin(angle),0,-speed*Math.sin(angle),speed*Math.cos(angle),0];
    f.upperStage.status='impact';f.upperStage.controls.lit=false;f.upperStage.auto.mode='done';
    await viewport(width,height);await open(base,state);
    const measure=()=>call(`const s=app.getScene(),camera=s.camera,canvas=s.host.getBoundingClientRect(),V=camera.position.constructor;
      s.draw();const earth=s.earth.position.clone().project(camera),craft=s.rocket.userData.partBounds.getCenter(new V()).applyMatrix4(s.rocket.matrixWorld).project(camera);
      const earthRadius=s.earth.scale.x,earthDistance=camera.position.distanceTo(s.earth.position);
      const projectedRadius=camera.isOrthographicCamera?earthRadius/camera.top:earthRadius/(earthDistance*Math.tan(camera.fov*Math.PI/360));
      const visible=(p,margin=0)=>Math.abs(p.x)+margin/s.perspectiveCamera.aspect<1&&Math.abs(p.y)+margin<1&&p.z>=-1&&p.z<=1;
      return{width:canvas.width,height:canvas.height,earth:visible(earth,projectedRadius),craft:visible(craft),y:earth.y,far:camera.far,
        follows:s.rocket.scale.x===.001,pitch:Math.asin(-camera.getWorldDirection(new V()).y),manual:!!s.followManual,
        panel:!d.getElementById('controlPanel').hidden,expanded:d.getElementById('toggleFlightControls').getAttribute('aria-expanded'),
        ignition:d.getElementById('igniteButton').getBoundingClientRect().height>0,time:d.getElementById('timeValue').textContent,
        play:!d.getElementById('playButton').disabled,warp:!d.getElementById('timeWarp').disabled};`);
    const expanded=await measure();assert(expanded.earth&&expanded.craft&&expanded.follows&&expanded.y<-.3&&expanded.far>100000&&expanded.panel,JSON.stringify(expanded));
    await click('#toggleFlightControls');
    const collapsed=await measure();
    assert(!collapsed.panel&&!collapsed.ignition&&collapsed.expanded==='false'&&collapsed.time&&collapsed.play&&collapsed.warp,JSON.stringify(collapsed));
    const landscape=width>=640&&height<520;
    const verticalGain=width>=680?78:110;
    assert(collapsed.height>expanded.height+verticalGain,JSON.stringify({expanded,collapsed}));
    assert(collapsed.earth&&collapsed.craft&&collapsed.follows,JSON.stringify(collapsed));
    assert.deepEqual(await call('return app.getState();'),state);
    await shot(label+'-distant-follow-'+width+'x'+height);
    await call('d.getElementById("cameraSurface").focus();');await key('ArrowUp');
    const manual=await measure();assert(manual.manual&&Math.abs(manual.pitch-collapsed.pitch)<.3,JSON.stringify(manual));
    await click('[data-camera-view="follow"]');assert(!(await measure()).manual);
    await click('[data-camera-view="plane"]');
    const orbit=await measure();assert(orbit.earth&&orbit.craft&&!orbit.follows,JSON.stringify(orbit));
    await shot(label+'-distant-orbit-'+width+'x'+height);
    if(width===390&&height===844){
      await click('#timeWarp');await click('[data-time-warp="100"]');
      await click('#playButton');await wait(()=>call('return app.controller.running&&app.getState().flight.t>46500;'),'distant coast');
      await click('#playButton');assert(!await call('return app.controller.running;'));
      await distantNavigation(base,label,state);
    }
    if(width===1280)await desktopOrbitPan();
    await click('#toggleFlightControls');assert((await measure()).panel);
    report.flows.push({label,case:'distant-camera',width,height,expanded,collapsed,orbit});
  }
  await cameraFreedom(base,label);
}

async function desktopOrbitPan(){
  const frame=()=>call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),earth=s.earth.position.clone().project(s.camera);
    return{x:r.left+r.width/2,y:r.top+r.height/2,earthX:r.width*(earth.x+1)/2,earthY:r.height*(1-earth.y)/2,
      zoom:s.zoom,panning:d.getElementById('cameraSurface').classList.contains('camera-pan'),yaw:s.yaw};`);
  const start=await frame(),at={x:start.x,y:start.y};
  await pointer(at,at,false);await pointer(at,at,false);
  assert((await frame()).panning);
  await pointer(at,{x:at.x+60,y:at.y-32},false);
  const drag=await frame();assert(Math.abs(drag.earthX-start.earthX-60)<2&&Math.abs(drag.earthY-start.earthY+32)<2&&drag.yaw===start.yaw,JSON.stringify({start,drag}));
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:14,deltaY:19});
  await wait(async()=>Math.abs((await frame()).earthX-drag.earthX+14)<2,'trackpad pixel pan');
  const scroll=await frame();assert(Math.abs(scroll.earthY-drag.earthY+19)<2&&scroll.zoom===start.zoom);
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:-125,modifiers:2});
  await wait(async()=>(await frame()).zoom>start.zoom,'trackpad pinch zoom');
  await call('const s=app.getScene();s.setZoom(.001);s.draw();');assert.equal((await frame()).zoom,.05);
  await click('[data-camera-view="plane"]');assert(!(await frame()).panning&&(await frame()).zoom===1);
}

async function cameraFreedom(base,label){
  await viewport(1100,765);
  const state=M.change(T.reachOrbit(),{type:'capsule-separate'}),f=state.flight,r=P.R+10421000,a=1.2;
  f.state=[r*Math.cos(a),r*Math.sin(a),0,4870*Math.cos(a)-4170*Math.sin(a),4870*Math.sin(a)+4170*Math.cos(a),0];
  f.t=2200;f.capsule.fuel=0;f.controls.lit=false;f.upperStage.status='impact';f.upperStage.auto.mode='done';
  await open(base,state);await click('#toggleFlightControls');
  const result=await H.evaluate(cdp,`(async()=>{
    const T=await import('./vendor/three-0.185.1/three.module.min.js'),s=window.__rocketApp.getScene(),renderer=s.renderer,
      width=s.host.clientWidth,height=s.host.clientHeight,target=new T.WebGLRenderTarget(width,height),scene=s.scene,globe=s.earth,
      prior=renderer.getRenderTarget(),clear=renderer.getClearColor(new T.Color()),original=globe.material,materials=new T.MeshBasicMaterial({color:'white',toneMapped:false}),
      layers=scene.children.map(node=>[node,node.visible]),rows=[];
    target.texture.colorSpace=T.SRGBColorSpace;
    try{
      for(const shift of [-.14,0,.14]){
        s.yaw=-.65+shift;s.draw();
        for(const [node]of layers)node.visible=node===globe;
        renderer.setRenderTarget(target);renderer.setClearColor('#ff00ff');
        const pixels=[new Uint8Array(width*height*4),new Uint8Array(width*height*4)];
        for(let i=0;i<2;i++){
          globe.material=i?materials:original;renderer.render(scene,s.camera);
          renderer.readRenderTargetPixels(target,0,0,width,height,pixels[i]);
        }
        const white=i=>pixels[1][i]===255&&pixels[1][i+1]===255&&pixels[1][i+2]===255;
        let holes=0,inside=0;
        for(let y=2;y<height-2;y++)for(let x=2;x<width-2;x++){
          const i=4*(y*width+x);if(!white(i)||!white(i-8)||!white(i+8)||!white(i-8*width)||!white(i+8*width))continue;
          inside++;
          if(pixels[0][i]===255&&pixels[0][i+1]===0&&pixels[0][i+2]===255)holes++;
        }
        rows.push({shift,inside,holes});
        globe.material=original;renderer.setRenderTarget(prior);renderer.setClearColor(clear);
        for(const [node,visible]of layers)node.visible=visible;
      }
    }finally{globe.material=original;renderer.setRenderTarget(prior);renderer.setClearColor(clear);target.dispose();materials.dispose();}
    s.draw();return rows;
  })()`);
  assert(result.every(row=>row.inside>10000&&row.holes===0),JSON.stringify(result));
  await shot(label+'-earth-clear-10421km');
  const rotation=()=>call(`const s=app.getScene(),c=s.camera,n=c.position.clone();
    return{forward:c.getWorldDirection(n).toArray(),up:c.up.toArray(),right:[...c.matrixWorld.elements.slice(0,3)],
      clearance:(()=>{const p=s.globalTerrain.worldToLocal(c.position.clone()),r=p.length();p.normalize();return r*(RocketParts.R-5)-RocketParts.R-RocketSurface.heightAt(p.x,p.y,p.z);})()};`);
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  await viewport(390,844);
  const swipes=[];
  await call('app.view("follow",true);');
  const deepFollow=await rotation();
  await call('app.getScene().rotate(95,0);');
  const deepTurn=await rotation();
  assert(Math.abs(deepTurn.right[1])<1e-6&&deepTurn.up[1]>0&&dot(deepTurn.forward,deepFollow.forward)<.99,
    JSON.stringify({deepFollow,deepTurn}));
  const swipe=await call(`const r=d.getElementById('cameraSurface').getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};`);
  for(let i=0;i<3;i++)await pointer({...swipe,y:swipe.y-85},{...swipe,y:swipe.y+85});
  const inverted=await rotation();
  assert(dot(deepTurn.up,inverted.up)<-.9&&Math.abs(inverted.right[1])<1e-6,JSON.stringify(inverted));
  assert(await call(`const s=app.getScene(),q=s.camera.quaternion.clone();
    for(const sign of [-1,1]){
      for(let i=0;i<60;i++){
        const before=s.orbitOrientation.clone();
        s.rotate(0,sign*2*Math.PI/60/.006,false);
        if(Math.abs(before.angleTo(s.orbitOrientation)-2*Math.PI/60)>1e-6)return false;
      }
      if(q.angleTo(s.orbitOrientation)>1e-6)return false;
    }
    s.returnToDefault();s.draw();
    if(q.angleTo(s.camera.quaternion)>1e-6)return false;
    s.interruptReturn();
    const f=s.data.flight,old=f.state,oldFree=s.followFreedom;
    try{
      let free=1;
      for(const h of [90000,80000,70000,55000,40000,25000,18000]){
        const previous=s.orbitOrientation.clone();
        f.state=[RocketParts.R+h,0,0,-200,50,0];s.draw();
        if(previous.angleTo(s.camera.quaternion)>1e-6||s.followFreedom>free)return false;
        free=s.followFreedom;
        if(h===55000&&!(free>.3&&free<.8))return false;
        for(let i=0;i<5;i++){
          const last=s.orbitOrientation.clone();s.easeFollow(.016);
          if(last.angleTo(s.orbitOrientation)>.03201)return false;
        }
      }
      for(let i=0;i<160;i++)s.easeFollow(.016);
      s.draw();
      if(free!==0||s.camera.up.y<=0||Math.abs(s.camera.matrixWorld.elements[1])>1e-6)return false;
      s.orbitOrientation.copy(q);
      s.setCameraLock('earth');s.draw();
      const locked=s.camera.quaternion.clone();
      s.setCameraLock(null);s.draw();
      if(!s.cameraReturn||locked.angleTo(s.camera.quaternion)>1e-6)return false;
      s.interruptReturn();
      const tilted=s.orbitOrientation;
      tilted.setFromEuler(s.camera.rotation.clone().set(-Math.PI/4,0,Math.PI/3,'YXZ'));
      const before=tilted.clone();
      s.rotate(1,0,false);
      if(before.angleTo(tilted)>.00801)return false;
      for(let i=0;i<160;i++)s.easeFollow(.016);
      return Math.abs(tilted.x*tilted.y+tilted.z*tilted.w)<1e-6;
    }finally{f.state=old;s.followFreedom=oldFree;s.draw();}`),'full rotations, inverted reset and descent must preserve the camera basis');
  await call('app.view("follow",true);');
  const mixed=await call(`const s=app.getScene(),f=app.controller.state.flight;
    const result=[];
    for(const altitude of [21500,19900,21000,10500000]){
      f.state=[RocketParts.R+altitude,0,0,-220.9,56.1,0];s.draw();
      for(const [dx,dy] of [[82,32],[-33,-61],[43,25],[0,610],[60,-380]]){
        s.rotate(dx,dy);
        result.push({altitude,roll:s.camera.matrixWorld.elements[1],up:s.camera.matrixWorld.elements[5]});
      }
    }
    s.setZoom(1.25);s.draw();return result;`);
  assert(mixed.every(row=>Math.abs(row.roll)<1e-6&&(row.altitude>80000||row.up>0)),JSON.stringify(mixed));
  const prior=await call('return app.getState()');
  await wait(()=>call('return !d.getElementById("resetView").hidden;'),'visible camera reset');
  assert(await call(`const icon=d.getElementById('resetView');
    const r=icon.getBoundingClientRect();return r.width>=44&&r.height>=44&&icon.querySelector('svg').getBoundingClientRect().width<=30;`));
  await click('#resetView',true);
  await wait(()=>call('const s=app.getScene();return s.cameraReturn?.progress>0&&s.zoom>1&&s.zoom<1.25;'),'camera interpolates');
  await wait(()=>call('const s=app.getScene();return !s.cameraReturn&&s.zoom===1&&!s.followManual&&!s.orbitOrientation;'),'camera settled');
  await call('const s=app.getScene();s.rotate(55,22);s.returnToDefault();s.advanceCameraReturn(performance.now()+40);s.draw();s.rotate(-24,10);');
  assert(await call('const s=app.getScene();return !s.cameraReturn&&s.followManual;'));
  assert.deepEqual(await call('return app.getState()'),prior);
  for(const view of ['orbit','plane']){
    await call(`app.view(${JSON.stringify(view)},true);const s=app.getScene(),pitch=s.view==='follow'?s.followPitch:s.pitch;s.rotate(0,(1.48-pitch)/.006);`);
    const before=await rotation();
    await call('app.getScene().rotate(0,40);');
    const after=await rotation();
    assert(dot(before.forward,after.forward)>.95&&dot(before.up,after.up)>.95);
    await call(`app.view(${JSON.stringify(view)},true);const s=app.getScene(),pitch=s.view==='follow'?s.followPitch:s.pitch;s.rotate(0,(Math.PI/2-pitch)/.006);`);
    const point=await call(`const r=d.getElementById('cameraSurface').getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};`);
    const top=await rotation(),touches=await call('return app.diagnostics().interaction.trustedTouch;');
    assert(top.forward[1]<-.999999);
    await pointer(point,{x:point.x+60,y:point.y});
    const right=await rotation();
    assert(dot(right.forward,top.right)<-.45&&dot(top.up,right.up)>.99999);
    await pointer(point,{x:point.x-60,y:point.y});
    const left=await rotation();
    assert(dot(left.forward,top.forward)>.99999);
    assert.equal(await call('return app.diagnostics().interaction.trustedTouch;'),touches+2);
    swipes.push({view,forwardAngle:Math.acos(dot(right.forward,top.forward))*180/Math.PI});
  }
  await open(base,T.singlePad());
  const reset=()=>call('app.view("follow",true);');
  const point=await call(`const r=d.getElementById('cameraSurface').getBoundingClientRect(),stage=d.getElementById('stage').getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,edge:stage.right-3};`);
  const drag=(dx,dy)=>pointer({x:point.x,y:point.y},{x:point.x+dx,y:point.y+dy});
  const level=pose=>Math.abs(pose.right[1])<1e-6&&pose.up[1]>0&&pose.clearance>=1.99;
  await reset();await drag(0,90);
  const inclined=await rotation(),turns=[];
  for(let i=0;i<3;i++){
    await drag(95,0);
    const pose=await rotation();
    assert(level(pose)&&Math.abs(pose.forward[1]-inclined.forward[1])<1e-6&&
      dot(pose.forward,turns.at(-1)?.forward??inclined.forward)<.9,JSON.stringify(pose));
    turns.push(pose);
  }
  await reset();
  const start=await rotation();
  for(let i=0;i<3;i++)for(const [dx,dy] of [[85,0],[0,80],[-85,0],[0,-80]]){
    await drag(dx,dy);assert(level(await rotation()));
  }
  assert(dot(start.forward,(await rotation()).forward)>.999999);
  const poles=[];
  for(const sign of [-1,1]){
    await reset();
    const elevations=[];
    for(let i=0;i<4;i++){
      await drag(0,107*sign);
      const pose=await rotation();
      assert(level(pose));
      elevations.push(Math.asin(-pose.forward[1])*sign);
    }
    if(sign<0)assert(Math.abs(elevations[3]-elevations[2])<.001,'stop at ground clearance');
    else assert(elevations[3]>elevations[2]&&elevations[3]<Math.PI/2&&elevations[3]-elevations[2]<.04);
    await drag(0,-45*sign);
    const back=await rotation();
    assert(level(back)&&elevations[3]-Math.asin(-back.forward[1])*sign>.25);
    poles.push(elevations);
  }
  await reset();
  const touchStats=()=>call('return app.diagnostics().interaction;');
  const stats=await touchStats();
  await drag(point.edge-point.x,0);
  const edgeDrag=await rotation(),captured=await touchStats();
  assert(level(edgeDrag)&&dot(start.forward,edgeDrag.forward)<.65&&captured.up===stats.up+1&&captured.cancel===stats.cancel);
  await pointer({x:point.edge,y:point.y},{x:point.edge,y:point.y+72});
  assert.equal((await touchStats()).trustedTouch,captured.trustedTouch);
  assert(dot(edgeDrag.forward,(await rotation()).forward)>.999999);
  const touch=await followTouchGestures(),mouse=await followMouseGestures();
  report.flows.push({label,case:'camera-freedom',pixels:result,ground:{turns,poles,edgeDrag,touch,mouse},deepTurn,mixed,swipes});
}

async function followPose(){
  return call(`const s=app.getScene(),camera=s.camera,r=s.host.getBoundingClientRect();
    const center=s.rocket.userData.partBounds.getCenter(s.rocket.position.clone());
    const craft=s.project(s.rocket.localToWorld(center)),forward=camera.getWorldDirection(center).toArray();
    return {x:craft.x/r.width,y:craft.y/r.height,roll:camera.matrixWorld.elements[1],zoom:s.zoom,forward,
      interaction:app.diagnostics().interaction};`);
}
// A level follow camera yaws around local up. The 3D angle between its
// sightlines shrinks with elevation, even for exactly the same finger twist.
function followYaw(before,after){
  const heading=pose=>Math.atan2(pose.forward[0],pose.forward[2]);
  const delta=heading(after)-heading(before);
  return Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
}
function checkFollowTurn(before,after,minTurn){
  assert(Math.abs(after.x-.5)<.01&&Math.abs(after.y-.5)<.01&&Math.abs(after.roll)<1e-6,JSON.stringify(after));
  const turn=followYaw(before,after);
  assert(Math.abs(after.forward[1]-before.forward[1])<.001,JSON.stringify({before,after}));
  assert(turn>=minTurn,JSON.stringify({before,after,turn}));
  return turn;
}
async function followTouchGestures(){
  await call(`app.view('follow',true)`);
  const {x,y}=await call(`const r=d.getElementById('cameraSurface').getBoundingClientRect();
    return {x:r.left+r.width*.75,y:r.top+r.height*.45};`);
  const start=await followPose(),turns=[];
  for(let gesture=0;gesture<3;gesture++){
    const fixed={x,y,id:touchId++},id=touchId++;
    const moving=(radius,angle)=>({x:x-radius*Math.cos(angle),y:y-radius*Math.sin(angle),id});
    const pair=(radius,angle)=>gesture%2?[moving(radius,angle),fixed]:[fixed,moving(radius,angle)];
    const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await send('touchStart',pair(50,0));
    if(gesture===0)await send('touchMove',pair(60,0));
    for(let step=1;step<=6;step++)await send('touchMove',pair(gesture===0?60:50,step*Math.PI/18));
    const before=turns.at(-1)??start;
    await wait(async()=>{
      return followYaw(before,await followPose())>=.96;
    },'two-finger follow turn');
    const after=await followPose();
    assert(Math.abs(checkFollowTurn(before,after,.96)-Math.PI/3)<.05);
    assert(Math.abs(after.zoom-1.2)<.015,JSON.stringify(after));
    turns.push(after);
    if(gesture===2){
      await send('touchEnd',[moving(50,Math.PI/3)]);
      const handoff=await followPose();
      assert.equal(handoff.interaction.touchCount,1);
      assert(!handoff.interaction.pinching&&handoff.forward.every((v,i)=>Math.abs(v-after.forward[i])<1e-6));
      await send('touchMove',[{...fixed,x:x-42}]);
      await wait(async()=>{const p=await followPose();return p.forward.some((v,i)=>Math.abs(v-after.forward[i])>.1);},'remaining finger continues dragging');
      turns.push(await followPose());
      checkFollowTurn(handoff,turns.at(-1),.3);
    }
    await send('touchEnd',[]);
  }
  assert.equal((await followPose()).interaction.touchCount,0);
  return turns;
}
async function followMouseGestures(){
  await viewport(1100,765);
  await wait(()=>call(`const s=app.getScene(),r=s.host.getBoundingClientRect();
    return Math.abs(s.perspectiveCamera.aspect-r.width/r.height)<1e-6;`),'desktop camera projection resize');
  await call(`app.view('follow',true)`);
  const start=await followPose(),anchor=await call(`const r=d.getElementById('cameraSurface').getBoundingClientRect();
    return {x:r.left+r.width*.35,y:r.top+r.height*.5};`);
  await pointer(anchor,anchor,false);
  await pointer(anchor,{x:anchor.x+64,y:anchor.y},false);
  const doubleDrag=await followPose();
  checkFollowTurn(start,doubleDrag,.45);
  await pointer(anchor,{x:anchor.x-64,y:anchor.y},false);
  const plainDrag=await followPose();
  assert(plainDrag.forward.every((v,i)=>Math.abs(v-start.forward[i])<1e-6),JSON.stringify(plainDrag));
  return {doubleDrag,plainDrag};
}

async function distantNavigation(base,label,state){
  const rp=P.R+123000,ra=P.R+325400000,r=P.R+99999000,e=(ra-rp)/(ra+rp),p=rp*(1+e);
  const angle=Math.acos((p/r-1)/e),v=Math.sqrt(P.MU/p),f=state.flight;
  f.t=604799;f.state=[r*Math.cos(angle),r*Math.sin(angle),0,-v*Math.sin(angle),v*(e+Math.cos(angle)),0];
  await open(base,state);
  const initialMapWidth=await call('return app.getScene().earthMap.image.width;');
  await click('#toggleFlightControls');await click('[data-camera-view="plane"]');
  await wait(()=>call('return app.getScene().lines.predicted?.geometry.attributes.position.count===385;'),'full eccentric curve');
  const snapshot=()=>call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),camera=s.camera;
    const point=o=>{const p=o.position.clone().project(camera);return{x:r.left+r.width*(1+p.x)/2,y:r.top+r.height*(1-p.y)/2};};
    return {earth:point(s.earth),craft:point(s.rocket),center:{x:r.left+r.width/2,y:r.top+r.height/2},zoom:s.zoom,
      marker:s.rocket.scale.x*s.rocket.userData.height*s.orbitFrame.pixelsPerUnit,
      dash:s.lines.predicted.material.dashSize*s.orbitFrame.pixelsPerUnit,flat:camera.isOrthographicCamera,
      texture:s.earthMap.image.width,pinch:app.diagnostics().interaction.pinch};`);
  const start=await snapshot();
  assert(start.flat&&Math.abs(start.marker-24)<.01&&Math.abs(start.dash-5)<.01&&start.texture===2048);
  assert(Math.hypot(start.earth.x-start.center.x,start.earth.y-start.center.y)>20,JSON.stringify(start));
  const gesture=async(from,to,initialSpread,finalSpread)=>{
    const ids=[touchId++,touchId++],pair=(middle,spread)=>ids.map((id,i)=>({id,x:middle.x+(i===0?-spread:spread),y:middle.y,radiusX:2,radiusY:2,force:1}));
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pair(from,initialSpread)});
    for(let i=1;i<=5;i++){
      const frac=i/5,point={x:from.x+(to.x-from.x)*frac,y:from.y+(to.y-from.y)*frac};
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pair(point,initialSpread+(finalSpread-initialSpread)*frac)});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await H.delay(80);
  };
  await gesture(start.center,{x:start.center.x+52,y:start.center.y+35},34,34);
  const panned=await snapshot();
  assert(panned.pinch>start.pinch&&Math.abs(panned.zoom-start.zoom)<.01&&Math.abs(panned.earth.x-start.earth.x-52)<3&&Math.abs(panned.earth.y-start.earth.y-35)<3,JSON.stringify({start,panned}));
  const anchor={x:start.center.x-38,y:start.center.y+42};
  const relative={x:panned.earth.x-anchor.x,y:panned.earth.y-anchor.y};
  await gesture(anchor,anchor,32,64);
  const zoomed=await snapshot();
  assert(Math.abs(zoomed.zoom-panned.zoom*2)<.02&&Math.abs(zoomed.marker-panned.marker)<.01);
  assert(Math.abs(zoomed.earth.x-anchor.x-relative.x*2)<3&&Math.abs(zoomed.earth.y-anchor.y-relative.y*2)<3,JSON.stringify({panned,zoomed}));
  assert(await call('return !d.querySelector("[data-orbit-focus]");'));
  await click('[data-camera-view="plane"]');
  await call(`const s=app.getScene();s.transformOrbit(1,${JSON.stringify(start.earth)},${JSON.stringify(start.center)});s.draw();
    s.transformOrbit(16,${JSON.stringify(start.center)},${JSON.stringify(start.center)});s.draw();`);
  assert.equal(await call('return app.getScene().earthMap.image.width;'),initialMapWidth);
  const earth=await snapshot();assert(Math.hypot(earth.earth.x-earth.center.x,earth.earth.y-earth.center.y)<1,JSON.stringify(earth));
  await shot(label+'-deep-orbit-earth-390x844');
  await click('[data-camera-view="plane"]');
  await call(`const s=app.getScene();s.transformOrbit(1,${JSON.stringify(start.craft)},${JSON.stringify(start.center)});s.draw();`);
  const craft=await snapshot();assert(Math.hypot(craft.craft.x-craft.center.x,craft.craft.y-craft.center.y)<1,JSON.stringify(craft));
  await click('[data-camera-view="plane"]');
  assert.deepEqual((await snapshot()).earth,start.earth);
  assert.deepEqual(await call('return app.getState();'),state);
  await click('[data-camera-view="orbit"]');
  await click('#timeWarp');await click('[data-time-warp="1000"]');await click('#playButton');
  await wait(()=>call(`const f=app.getState().flight;return app.controller.running&&f.t>604800&&RocketOrbit.elements(f.state).height>1e8&&Number(d.getElementById('heightValue').textContent.replaceAll(',',''))>=100000;`),'live flight beyond old boundaries');
  await click('#playButton');
  await shot(label+'-deep-orbit-over-100000km-390x844');
  report.flows.push({label,case:'distant-navigation',start,panned,zoomed,earth,craft,altitude:await call('return RocketOrbit.elements(app.getState().flight.state).height/1000;')});
}

async function lunarFlyby(base,label){
  const mobile=label==='source',width=mobile?390:1000,height=mobile?844:700;
  await viewport(width,height);await open(base);
  const resources=()=>call(`return performance.getEntriesByType('resource')
    .filter(r=>/lunar|celestial/.test(new URL(r.name).pathname))
    .map(r=>[new URL(r.name).pathname.split('/').at(-1),r.encodedBodySize]);`);
  assert.deepEqual((await resources()).map(([name])=>name).sort(),['lunar-controls.js','lunar-globe.js']);
  await call(`window.__lunarInputs=[];
    for(const id of ['lunarLoadout','lunarLaunch','igniteButton','lunarCorrectionButton','returnWorkshop'])
      d.getElementById(id).addEventListener('click',event=>window.__lunarInputs.push([id,event.isTrusted]));`);
  await click('#lunarSetup summary',mobile);await click('#lunarLoadout',mobile);
  await wait(()=>call('return !d.getElementById("lunarLaunch").disabled;'),'lunar controls loaded');
  assert(!(await resources()).some(([name])=>name.endsWith('.gz')));
  await click('#lunarLaunch',mobile);
  await wait(()=>call('return app.getState().flight?.status==="pad"&&Boolean(app.getState().flight?.lunar);'),'lunar pad');
  const pad=await call('const f=app.getState().flight;return {t:f.t,eci:f.eci,altitude:f.orbit.height,fuels:f.fuel,boosters:f.craft.boosters};');
  assert.equal(pad.t,0);assert(Math.abs(pad.altitude)<1e-6);assert.deepEqual(pad.fuels,[24000,4500]);assert.equal(pad.boosters,4);
  await shot(label+'-lunar-pad-'+width+'x'+height);
  await click('#igniteButton',mobile);
  await H.waitForCondition(()=>call('return app.getState().flight.t>.3&&app.controller.running;'),
    'lunar liftoff from trusted ignition',60000);
  await click('#playButton',mobile);
  // Speed up the long test using the production controller and unchanged flight state.
  const advance=async time=>call(`const c=app.controller,f=c.state.flight;
    c.running=true;
    for(let i=0;i<2000&&c.running&&f.t<${time}-1e-7;i++){
      const result=c.tick(Math.min(21600,${time}-f.t),800);
      if(result.elapsed<=0&&c.running)throw Error('Lunar time stalled at '+f.t);
    }
    c.pause();
    return {t:f.t,phase:c.state.phase,events:f.lunar.events,closest:f.lunar.closest,
      outcome:f.lunar.outcome,moon:f.moon,eci:f.eci,fuel:f.capsule.fuel,lit:f.controls.lit};`);
  const insertion=await advance(340);
  assert(Math.abs(insertion.t-340)<1e-7);assert(insertion.events.some(e=>e.type==='capsule-separate'));
  assert(Math.abs(insertion.events.find(e=>e.type==='cutoff').t-332.98102161)<1e-6);
  assert(Math.abs(insertion.fuel-13.9404482)<1e-7);assert(!insertion.lit);
  await click('#lunarTiming summary',mobile);
  await click('#lunarCorrectionButton',mobile);
  assert(await call('return app.getState().flight.lunar.maneuver?.direction==="normal";'));
  const maneuver=await advance(86500);
  const [start,stop]=maneuver.events.filter(e=>e.type.startsWith('correction'));
  assert(start&&stop);
  assert(Math.abs(start.t-86400)<1e-8&&Math.abs(stop.t-86400.1)<1e-8);
  assert(Math.abs(stop.used-.01019716213)<1e-8);
  await click('[data-camera-view="orbit"]',mobile);
  const geometry=await call(`const f=app.getState().flight,scene=app.getScene();
    const [y,x,z]=RocketLunar.trajectory(f,[f.eci.slice(0,3)])[0];
    return {actual:scene.rocket.position.toArray(),expected:[x,y,z].map(n=>n*3/6371000),lost:scene.lost};`);
  assert(!geometry.lost&&geometry.actual.every((value,i)=>Math.abs(value-geometry.expected[i])<1e-7));
  const result=await advance(864000);
  assert.equal(result.phase,'ended');assert.equal(result.outcome,'flyby');
  assert(Math.abs(result.closest.height-5439063.5)<250,JSON.stringify(result));
  assert(Math.abs(result.fuel-13.93025104)<1e-7&&Math.abs(result.moon.height-80000000)<.2);
  const readout=await call('return d.getElementById("lunarReadout").textContent;');
  assert.match(readout,/已完成月球飛掠.*13\.93 kg/);
  await call('d.getElementById("lunarReadout").scrollIntoView({block:"center"});');
  await shot(label+'-lunar-flyby-result-'+width+'x'+height);
  const requested=await resources();
  assert.deepEqual(requested.filter(([name])=>name.endsWith('.gz')),[['lunar-ephemeris.bin.gz',72240]]);
  const beforeReset=await call('return window.__lunarInputs;');
  assert(beforeReset.length===4&&beforeReset.every(([,trusted])=>trusted));
  await click('#returnWorkshop',mobile);
  assert(await call('return app.getState().phase==="workshop"&&!app.getState().flight;'));
  assert.deepEqual(await resources(),requested);
  report.flows.push({case:'lunar-flyby',label,width,height,pad,insertion,maneuver,result,geometry,readout,requested,trusted:beforeReset});
}

async function lunarTransfer(base,label){
  const mobile=label==='source';
  await viewport(mobile?390:1000,mobile?844:700);await open(base);
  await call(`const b=d.getElementById('lunarTransfer');
    b.addEventListener('click',e=>{window.__trustedTransfer=e.isTrusted;});`);
  const design=await call('return app.getState().craft;');
  await click('#lunarSetup summary',mobile);
  await click('#lunarTransfer',mobile);
  await wait(()=>call('return app.getState().flight?.lunar.shortcut;'),'lunar transfer ready');
  const started=await call(`const s=app.getState(),b=d.getElementById('timeWarp'),label=d.getElementById('timeWarpLabel');
    return {t:s.flight.t,phase:s.phase,running:app.controller.running,detached:s.flight.capsule.detached,
      warp:b.value,bounds:b.getBoundingClientRect().toJSON(),label:label.getBoundingClientRect().toJSON(),
      trusted:window.__trustedTransfer,craft:s.craft,fuel:s.flight.capsule.fuel};`);
  assert.equal(started.t,7200);assert.equal(started.phase,'coast');
  assert(!started.running&&started.detached&&started.trusted);
  assert.deepEqual(started.craft,design);
  assert.equal(started.warp,'10000');assert(started.label.right<=started.bounds.right);
  assert(Math.abs(started.fuel-13.94044820465)<1e-8);
  await click('#timeWarp',mobile);await click('[data-time-warp="1000"]',mobile);
  assert(await call('return d.getElementById("timeWarp").value==="1000";'));
  await click('#timeWarp',mobile);await click('[data-time-warp="10000"]',mobile);
  await click('#playButton',mobile);
  await wait(()=>call('return app.controller.running&&app.getState().flight.t>7500;'),'live accelerated transfer');
  await click('#playButton',mobile);
  await click('[data-camera-view="plane"]',mobile);
  await wait(()=>call('return Boolean(app.getScene().forecast?.times.length);'),'lunar navigation forecast');
  const alignment=await call(`const c=app.controller,s=app.getScene(),first=Array.from(s.lines.actual.geometry.attributes.position.array.slice(0,3));
    c.play();c.tick(24000,900);c.pause();c.emit();
    const f=c.state.flight,actual=s.lines.actual.geometry.attributes.position,projected=s.rocket.position.toArray();
    const forecast=s.lines.predicted.geometry,start=forecast.drawRange.start;
    return {first,after:Array.from(actual.array.slice(0,3)),ship:projected,flushed:actual.count===f.lunar.trail.length+1,
      trail:Array.from(actual.array.slice(-3)),forecast:Array.from(forecast.attributes.position.array.slice(3*start,3*start+3)),start};`);
  assert.deepEqual(alignment.first,alignment.after);
  assert(alignment.flushed&&alignment.start>0&&[alignment.trail,alignment.forecast].every(p=>p.every((n,i)=>Math.abs(n-alignment.ship[i])<.00002)));
  const mouse=await call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),p=s.project(s.rocket.position);
    return {x:r.left+p.x,y:r.top+p.y,zoom:s.zoom};`);
  await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:mouse.x,y:mouse.y,deltaX:0,deltaY:-24});
  await wait(()=>call(`return app.getScene().zoom>${mouse.zoom};`),'small vertical mouse wheel zoom');
  const anchor=await call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),p=s.project(s.rocket.position);return [p.x+r.left,p.y+r.top];`);
  assert(Math.hypot(anchor[0]-mouse.x,anchor[1]-mouse.y)<2);
  const rotation=[];
  for(const view of ['plane','orbit']){
    await click('[data-camera-view="'+view+'"]',mobile);
    const before=await call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),ship=s.project(s.rocket.position);
      const x=r.left+r.width/2,y=r.top+r.height/2;
      s.transformOrbit(90,{x:r.left+ship.x,y:r.top+ship.y},{x,y});s.draw();
      return {x,y,zoom:s.zoom,orientation:s.camera.quaternion.toArray(),ship:s.project(s.rocket.position)};`);
    await pointer({x:before.x,y:before.y},{x:before.x+12,y:before.y+8},false);
    const after=await call('const s=app.getScene();return {orientation:s.camera.quaternion.toArray(),ship:s.project(s.rocket.position)};');
    const pixels=Math.hypot(after.ship.x-before.ship.x,after.ship.y-before.ship.y);
    const alignment=Math.abs(before.orientation.reduce((sum,v,i)=>sum+v*after.orientation[i],0));
    const angle=2*Math.acos(Math.min(1,alignment))*180/Math.PI;
    assert(before.zoom>=40&&angle>.5&&after.ship.visible&&pixels<26,JSON.stringify({view,before,after,pixels,angle}));
    rotation.push({view,zoom:before.zoom,pixels,angle});
  }
  await click('[data-camera-view="follow"]',mobile);
  assert(await call('return !d.getElementById("moonLocator")&&app.getScene().moonGlobe.visible;'));
  const result=await call(`const c=app.controller,f=c.state.flight;
    c.play();let slow=null,resumed=false,frames=0;
    for(;c.running&&frames<1000;frames++){
      RocketRuntime.advanceFrame(c,.1,10000);
      const cap=RocketRuntime.warpLimit(f);
      if(cap===1000&&slow===null)slow=f.moon.height;
      if(slow!==null&&cap===50000)resumed=true;
    }
    c.pause();
    return {slow,resumed,frames,outcome:f.lunar.outcome,closest:f.lunar.closest,fuel:f.capsule.fuel,
      downloads:performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/lunar-ephemeris.bin.gz')).length};`);
  assert(result.slow<=20000000&&result.resumed&&result.frames<900);
  assert.equal(result.outcome,'flyby');assert.equal(result.downloads,1);
  assert(Math.abs(result.closest.height-5449717)<100&&Math.abs(result.fuel-started.fuel)<1e-8);
  await click('#returnWorkshop',mobile);
  assert.deepEqual(await call('return app.getState().craft;'),design);
  assert(await call('return [...d.querySelectorAll("[data-time-warp]")].find(b=>b.value==="10000").hidden;'));
  await click('#lunarTransfer',mobile);
  await wait(()=>call('return app.controller.state.flight?.t===7200&&Boolean(app.getScene().forecast?.closest);'),'fresh transfer forecast');
  const pulse=await call(`const c=app.controller,s=app.getScene(),f=c.state.flight;
    window.__beforePulseForecast=s.forecast;
    const previousHeight=s.forecast.closest.height,beforeFuel=f.capsule.fuel;
    if(!app.command({type:'lunar-correction',start:f.t+20.05,duration:.1,throttle:1,direction:'prograde'}))throw Error('Cannot schedule brief correction');
    c.play();c.tick(20,900);RocketRuntime.advanceFrame(c,.02,10000);c.pause();
    const pending=RocketLunar.forecast(f,c.lunarTable);let next;
    do{next=pending.next();}while(!next.done);
    return {previousHeight,expected:next.value.closest.height,beforeFuel,fuel:f.capsule.fuel,t:f.t,lit:f.controls.lit};`);
  assert(pulse.fuel<pulse.beforeFuel&&!pulse.lit&&pulse.t>7220.15,JSON.stringify(pulse));
  await wait(()=>call('return app.getScene().forecast!==window.__beforePulseForecast&&Boolean(app.getScene().forecast?.closest);'),'forecast refresh after complete between-frame burn');
  const refreshed=await call('return app.getScene().forecast.closest.height;');
  assert(Math.abs(refreshed-pulse.expected)<1&&Math.abs(refreshed-pulse.previousHeight)>100000,JSON.stringify({pulse,refreshed}));
  await click('#returnWorkshop',mobile);
  report.flows.push({case:'lunar-transfer',label,started,alignment,rotation,result,pulse,refreshed});
}

async function lunarManual(base,label){
  const mobile=label==='source';
  await viewport(mobile?390:1000,mobile?844:700);
  await open(base);
  await click('#lunarSetup summary',mobile);
  await click('#lunarReturnShortcut',mobile);
  await wait(()=>call('return app.getState().flight?.lunar.freeReturn;'),'free-return flight');
  const closePass=await call(`const c=app.controller;
    c.play();
    for(let i=0;i<2000&&c.running&&c.state.flight.t<365000-1e-7;i++)
      c.tick(Math.min(21600,365000-c.state.flight.t),900);
    c.pause();window.__manualFlight=structuredClone(c.state);
    const f=c.state.flight;
    f.capsule.detached=false;f.upperStage=null;f.active=1;f.separated=true;
    f.fuel[1]=RocketParts.capacity(f.craft.stages[1])*.037;
    c.emit();
    return {moon:f.moon.height,reading:d.getElementById('upperFuelValue').textContent,t:f.t,fuel:f.fuel[1]};`);
  assert(closePass.moon<20000000&&closePass.reading==='4%');
  await click('[data-camera-view="orbit"]',mobile);
  const canvas=await call('const r=app.getScene().host.getBoundingClientRect();return{x:r.left+r.width*.55,y:r.top+r.height*.52};');
  await pointer(canvas,{x:canvas.x+29,y:canvas.y+13},mobile);
  assert.deepEqual(await call(`const f=app.controller.state.flight;return {
    moon:f.moon.height,reading:d.getElementById('upperFuelValue').textContent,t:f.t,fuel:f.fuel[1]};`),closePass);
  assert(await call('return !d.getElementById("fuelStage1").hidden&&d.getElementById("upperFuelBar").style.width==="3.7%";'));
  await call('app.controller.state=window.__manualFlight;app.controller.emit();');
  await click('#lunarManual',mobile);
  assert(await call(`const f=app.controller.state.flight;
    return app.diagnostics().view==='orbit'&&f.lunar.manual&&f.controls.mode==='hold'&&d.getElementById('timeWarp').value==='1';`));
  await click('#timeWarp',mobile);await click('[data-time-warp="10000"]',mobile);
  assert(await call(`return d.getElementById('timeWarp').value==='10000'&&
    d.getElementById('warpStatus').textContent.includes('暫限 1000×');`));
  await click('#toggleFlightControls',mobile);
  const capped=await call(`const limit=d.getElementById('timeWarpLimit'),button=d.getElementById('timeWarp');
    const label=limit.getBoundingClientRect(),box=button.getBoundingClientRect();
    return {text:limit.textContent,visible:!limit.hidden&&label.width>0,fits:label.left>=box.left&&label.right<=box.right};`);
  assert.deepEqual(capped,{text:'限 1000×',visible:true,fits:true});
  await click('#toggleFlightControls',mobile);
  await wait(()=>call('return Boolean(app.getScene().forecast);'),'manual coast forecast');
  for(const view of ['orbit','plane']){
    await click('[data-camera-view="'+view+'"]',mobile);
    const stable=await call(`const s=app.getScene(),f=app.controller.state.flight,frame=s.orbitFrame,predicted=s.lines.predicted;
      delete s.lines.predicted;
      s.line('predicted',[[0,0,0],[1e11,1e11,1e11]],'#b0e3d4',true);
      const replacement=s.lines.predicted;delete s.lines.predicted;
      const baseline=s.frameOrbit(f,s.camera.position.clone());
      s.lines.predicted=replacement;const withForecast=s.frameOrbit(f,s.camera.position.clone()),next=s.orbitFrame;
      s.scene.remove(replacement);replacement.geometry.dispose();replacement.material.dispose();
      s.lines.predicted=predicted;s.draw();
      return baseline===withForecast&&Math.abs(frame.halfHeight-next.halfHeight)<1e-8&&s.project(s.rocket.position).visible;`);
    assert(stable,view+' reframed on a long lunar forecast');
  }
  await click('#igniteButton',mobile);
  assert(await call(`const s=app.getScene();return !s.forecast&&!s.lines.predicted&&
    d.getElementById('timeWarp').value==='10000'&&d.getElementById('warpStatus').textContent.includes('暫限 20×');`));
  await shot(label+'-lunar-manual');
  await click('#playButton',mobile);
  await H.evaluate(cdp,`(async()=>{
    const [{createLunarGlobe},T]=await Promise.all([
      import('./lunar-globe.js'),import('./vendor/three-0.185.1/three.module.min.js')
    ]);
    const globe=createLunarGlobe(),scene=new T.Scene(),renderer=__rocketApp.getScene().renderer;
    const camera=new T.OrthographicCamera(-1.12,1.12,1.12,-1.12,.05,10);
    camera.position.z=4;camera.updateMatrixWorld();scene.add(globe);
    const position=new T.Vector3(),earth=new T.Vector3(1,0,0),north=new T.Vector3(0,1,0),sun=new T.Vector3(0,0,1);
    const samples=[];
    const update=(altitude,pixels)=>globe.userData.update({position,radius:1,earth,north,sun,camera,pixels,moonAltitude:altitude,
      refresh:()=>{update(10000000,300);samples.push(globe.userData.detailBlend.value);}});
    const read=()=>{
      const target=new T.WebGLRenderTarget(64,64),previous=renderer.getRenderTarget(),pixels=new Uint8Array(64*64*4);
      target.texture.colorSpace=T.SRGBColorSpace;
      try{
        renderer.setRenderTarget(target);renderer.render(scene,camera);
        renderer.readRenderTargetPixels(target,0,0,64,64,pixels);
        return Array.from({length:16},(_,i)=>pixels[(64*(24+4*(i>>2))+24+4*(i%4))*4]);
      }finally{renderer.setRenderTarget(previous);target.dispose();}
    };
    update(90000000,300);const distant=read();
    window.__moonFade={globe,update,read,samples,distant};
    update(79000000,72);
  })()`);
  await wait(()=>call('return window.__moonFade.samples.at(-1)===1;'),'Moon texture fades in while paused');
  const lighting=await call(`const {globe,update,read,samples,distant}=window.__moonFade,near=read();
    const blends=[10000000,45000000,65000000,90000000].map(altitude=>{
      update(altitude,300);return globe.userData.detailBlend.value;
    });
    const retreated=read();update(10000000,60);
    const zoomedOut=globe.userData.detailBlend.value;
    globe.visible=false;
    globe.geometry.dispose();globe.material.uniforms.albedo.value.dispose();globe.material.dispose();
    return {distant,near,blends,retreated,zoomedOut,middle:samples.some(value=>value>.1&&value<.9)};`);
  assert.deepEqual(lighting.retreated,lighting.distant);
  assert(lighting.middle&&lighting.blends[0]===1&&lighting.blends[3]===0&&lighting.blends[1]>lighting.blends[2]&&lighting.blends[2]>0);
  assert.equal(lighting.zoomedOut,0);
  assert(Math.max(...lighting.distant)<200&&Math.max(...lighting.near)<230);
  assert(lighting.near.some((value,i)=>Math.abs(value-lighting.distant[i])>=3));
  report.flows.push({case:'lunar-manual',label,closePass,manualWarp:true,forecastFrameStable:true,lighting});
}

async function lunarReturn(base,label){
  const mobile=label==='source',width=mobile?390:1000,height=mobile?844:700;
  await viewport(width,height);await open(base);
  const resources=()=>call(String.raw`return performance.getEntriesByType('resource').filter(r=>/\/(?:lunar-(?:controls|flight|globe)\.js|celestial\.js|lunar-ephemeris\.bin\.gz|moon-surface\.webp)$/.test(r.name)).map(r=>[r.name.split('/').at(-1),r.encodedBodySize]);`);
  const cold=await resources();
  assert.deepEqual(cold.map(([name])=>name).sort(),['lunar-controls.js','lunar-globe.js']);
  const start=async()=>{
    await click('#lunarSetup summary',mobile);
    await click('#lunarReturnShortcut',mobile);
  };
  await call(`d.getElementById('lunarReturnShortcut').addEventListener('click',e=>{window.__returnTrusted=e.isTrusted;});`);
  await start();
  await wait(()=>call('return app.controller.running&&app.getState().flight?.lunar.freeReturn;'),'free return auto start');
  await click('#playButton',mobile);
  assert(await call('return window.__returnTrusted&&!app.controller.running&&app.diagnostics().view==="orbit";'));
  await wait(()=>call('return d.getElementById("lunarForecast").textContent.includes("預計返抵大氣層");'),'forecast');
  const early=await resources();
  assert.deepEqual(early.filter(([name])=>name.endsWith('.gz')||name.endsWith('.webp')),[['lunar-ephemeris.bin.gz',72240]]);
  const initialFuel=await call('return app.getState().flight.capsule.fuel;');
  await shot(label+'-lunar-return-forecast-'+width+'x'+height);
  await click('#toggleFlightControls',mobile);
  const advance=time=>call(`const c=app.controller,f=c.state.flight;c.play();
    for(let i=0;i<2000&&c.running&&f.t<${time}-1e-7;i++)c.tick(Math.min(21600,${time}-f.t),900);
    c.pause();c.emit();
    return {t:f.t,view:app.diagnostics().view,phase:c.state.phase,closest:f.lunar.closest,entry:f.lunar.entry,events:f.lunar.events,
      outcome:f.lunar.outcome,chute:f.capsule.chute.phase,fuel:f.capsule.fuel,heat:f.capsule.heat,thermal:f.lunar.thermal,touchdown:f.capsule.touchdown};`);
  const distant=await advance(277000);
  assert.equal(distant.view,'orbit');
  assert(await call('return app.getScene().lines.actual.geometry.attributes.position.count===app.controller.state.flight.lunar.trail.length+1;'));
  await wait(()=>call('return !d.getElementById("mapMoon").hidden;'),'Moon label in distant overview');
  await shot(label+'-lunar-return-overview-'+width+'x'+height);
  const inertialSide=()=>call(`const s=app.getScene(),f=app.controller.state.flight;
    const side=s.camera.position.clone().set(1,0,0).applyQuaternion(s.rocket.quaternion).applyQuaternion(s.worldRotation.clone().invert());
    return f.sky.mapBasis.map(axis=>side.dot(s.camera.position.clone().fromArray(axis)));`);
  const cruiseSide=await inertialSide();
  const assertCruiseSide=async()=>{
    const side=await inertialSide();
    assert(cruiseSide.reduce((dot,value,i)=>dot+value*side[i],0)>1-1e-10,JSON.stringify({cruiseSide,side}));
  };
  const near=await advance(365000);
  assert.equal(near.view,'follow');
  assert(Math.abs(near.closest.height-9262600)<25);
  await wait(()=>call('return app.getScene().moonGlobe?.userData.detailBlend.value>0;'),'visible near-Moon texture');
  const sky=await call(`const s=app.getScene(),globe=s.moonGlobe,craft=s.rocket;
    const center=craft.localToWorld(craft.userData.partBounds.getCenter(s.camera.position.clone()));
    return {visible:globe.visible,lock:s.cameraLock,moon:globe.position.clone().project(s.camera).toArray(),craft:center.project(s.camera).toArray()};`);
  assert(sky.lock==='moon'&&sky.visible&&Math.hypot(sky.moon[0]-.45,sky.moon[1]-.38)<.002&&Math.hypot(sky.craft[0],sky.craft[1])<.002,JSON.stringify(sky));
  await assertCruiseSide();
  await shot(label+'-lunar-return-moon-'+width+'x'+height);
  await call('app.getScene().renderer.forceContextLoss();');
  await wait(()=>call('return app.getScene().lost;'),'lost lunar WebGL context');
  await call('app.getScene().renderer.forceContextRestore();');
  await wait(()=>call('return !app.getScene().lost;'),'restored lunar WebGL context');
  assert.deepEqual(await call(`const g=app.getScene().moonGlobe;
    return {t:app.getState().flight.t,mapped:g.userData.detailBlend.value>0,width:g.material.uniforms.albedo.value.image.width};`),
    {t:near.t,mapped:true,width:2048});
  const lockBasis=()=>call(`const s=app.getScene(),f=app.controller.state.flight;
    const up=s.camera.up.clone().applyQuaternion(s.worldRotation.clone().invert());
    const basis=f.sky.mapBasis.map(axis=>s.camera.position.clone().fromArray(axis));
    basis[2].copy(basis[0]).cross(basis[1]);
    return {up:basis.map(axis=>up.dot(axis)),unit:s.camera.quaternion.lengthSq(),upLength:up.length(),
      moon:s.moonTarget.clone().project(s.camera).toArray()};`);
  let lastLock=await lockBasis();
  for(let t=365900;t<420000;t+=900){
    await advance(t);
    const nextLock=await lockBasis();
    assert(Math.abs(nextLock.unit-1)<1e-10&&Math.abs(nextLock.upLength-1)<1e-10&&
      Math.hypot(nextLock.moon[0]-.45,nextLock.moon[1]-.38)<.002&&
      nextLock.up.reduce((dot,value,i)=>dot+value*lastLock.up[i],0)>.95,JSON.stringify({t,lastLock,nextLock}));
    lastLock=nextLock;
  }
  await advance(420000);
  await assertCruiseSide();
  const entry=await advance(724630);
  assert.equal(entry.view,'follow');assert(entry.thermal.protected&&entry.thermal.flux>.005,JSON.stringify(entry));
  await shot(label+'-lunar-return-entry-'+width+'x'+height);
  const descent=await advance(725170);
  assert.equal(descent.chute,'main');
  await shot(label+'-lunar-return-parachute-'+width+'x'+height);
  const landing=await advance(864000);
  assert.equal(landing.phase,'ended');assert.equal(landing.outcome,'landed');assert.equal(landing.fuel,initialFuel);
  assert(Math.abs(Math.hypot(landing.touchdown.normal,landing.touchdown.tangent)-5.084)<.1);
  await shot(label+'-lunar-return-landing-'+width+'x'+height);
  await click('[data-camera-view="orbit"]',mobile);
  const arrival=await call(`const s=app.getScene(),f=app.controller.state.flight,r=s.host.getBoundingClientRect(),p=s.project(s.earth.position);
    const points=f.lunar.trail.slice(f.lunar.trail.findLastIndex(q=>RocketCelestial.norm(q)>RocketParts.R+3e6)+1);
    s.transformOrbit(12,{x:r.left+p.x,y:r.top+p.y},{x:r.left+r.width/2,y:r.top+r.height/2});s.draw();
    return {samples:points.length,linePoints:s.lines.actual.geometry.attributes.position.count,trail:f.lunar.trail.length};`);
  assert(arrival.samples>30&&arrival.linePoints===arrival.trail+1);
  await shot(label+'-lunar-earth-approach-'+width+'x'+height);
  await click('#returnWorkshop',mobile);
  const loaded=await resources();
  assert.deepEqual(loaded.filter(([name])=>name.endsWith('.gz')||name.endsWith('.webp')),
    [['lunar-ephemeris.bin.gz',72240],['moon-surface.webp',441280]]);
  assert(loaded.reduce((total,[,bytes])=>total+bytes,0)<1000000);
  let fallback=null;
  if(mobile){
    await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.setBlockedURLs',{urls:['*moon-surface.webp']});
    try{
      await open(base);
      await call(`const fetchImage=window.fetch;window.__moonAttempts=0;
        window.fetch=(url,...args)=>{if(String(url).endsWith('/moon-surface.webp'))window.__moonAttempts++;return fetchImage(url,...args);};`);
      await start();
      await wait(()=>call('return app.controller.running&&app.getState().flight?.lunar.freeReturn;'),'fallback flight');
      await click('#playButton',mobile);await click('#toggleFlightControls',mobile);
      await advance(365000);
      await wait(()=>call('return window.__moonAttempts===1;'),'one blocked texture request');
      await click('[data-camera-view="orbit"]',mobile);await click('#cameraLockToggle',mobile);
      await click('[data-camera-lock="moon"]',mobile);
      await H.delay(1200);
      const basic=await call(`const globe=app.getScene().moonGlobe;
        return {attempts:window.__moonAttempts,visible:globe.visible,detailed:globe.userData.detailBlend.value};`);
      assert.deepEqual(basic,{attempts:1,visible:true,detailed:0});
      fallback={...basic,outcome:(await advance(864000)).outcome};
      assert.equal(fallback.outcome,'landed');
    }finally{
      await cdp.send('Network.setBlockedURLs',{urls:[]});
      await cdp.send('Network.setCacheDisabled',{cacheDisabled:false});
    }
  }
  await open(base);
  await start();
  await wait(()=>call('return app.controller.running&&app.getState().flight?.lunar.freeReturn;'),'manual continuation flight');
  await click('#playButton',mobile);
  await click('#cameraFollow',mobile);
  let priorView=null,followSweep=0,maxFollowStep=0;
  for(let time=7200;time<400000;time+=7200){
    await advance(time);
    const orientation=await call('const s=app.getScene();return s.camera.quaternion.clone().invert().multiply(s.rocket.quaternion).toArray();');
    if(priorView){
      const cosine=Math.min(1,Math.abs(orientation.reduce((dot,value,i)=>dot+value*priorView[i],0)));
      const sweep=2*Math.acos(cosine)*180/Math.PI;
      followSweep+=sweep;maxFollowStep=Math.max(maxFollowStep,sweep);
    }
    priorView=orientation;
  }
  assert(followSweep<180&&maxFollowStep<45,JSON.stringify({followSweep,maxFollowStep}));
  await advance(400000);
  assert(await call('return app.command({type:"control",key:"mode",value:"radial-out"});'));
  await advance(400020);
  await click('#igniteButton',mobile);
  const continued=await advance(900000);
  assert(continued.phase==='coast'&&continued.outcome===null&&continued.fuel===0&&continued.t===900000);
  await click('[data-camera-view="follow"]',mobile);
  await call('d.getElementById("pitchDial").focus();');
  await key('ArrowRight');
  assert(await call('const f=app.controller.state.flight;return f.controls.mode==="tilt"&&RocketRuntime.warpLimit(f)===20;'));
  const velocity=await call('return app.controller.state.flight.turnVelocity;');
  const turn=await advance(900000.2);
  const jet=await call('return app.getScene().diagnostics().rcsDirection;');
  assert((jet===1||jet===-1)&&turn.fuel===0);
  const jetAlignment=await call(`const C=RocketCelestial,s=app.getScene(),f=app.controller.state.flight,craft=s.rocket;
    const groups=[...craft.userData.rcs,...craft.userData.crossRcs].filter(group=>group.visible);
    const torque=craft.position.clone().set(0,0,0),center=craft.userData.partBounds.getCenter(torque.clone());
    for(const group of groups)for(const plume of group.children){
      const force=torque.clone().set(0,-1,0).applyQuaternion(plume.quaternion);
      torque.addScaledVector(plume.position.clone().sub(center).cross(force),plume.material.opacity/plume.userData.baseOpacity);
    }
    const rotation=C.add(f.turnVelocity,${JSON.stringify(velocity)},-1);
    const expected=torque.clone().set(-C.dot(rotation,f.bodyRight),0,C.dot(rotation,C.cross(f.bodyRight,f.axis))).normalize();
    return torque.normalize().dot(expected);`);
  assert(jetAlignment>.99,JSON.stringify({jetAlignment}));
  await shot(label+'-lunar-rcs-after-day-ten-'+width+'x'+height);
  const counterfire=await call(`const c=app.controller,f=c.state.flight,C=RocketCelestial,s=app.getScene();
    let braking=false,stopped=false;
    for(let i=0;i<200;i++){
      const before=f.turnVelocity.slice();
      c.play();c.tick(.05,1000);c.pause();
      if(!f.rcsAxes)continue;
      const [x,z]=f.rcsAxes,torque=C.add(C.scale(f.bodyRight,x),C.cross(f.bodyRight,f.axis),-z);
      if(C.dot(torque,f.turnVelocity)<-1e-6&&C.norm(f.turnVelocity)<C.norm(before)){
        const groups=[...s.rocket.userData.rcs,...s.rocket.userData.crossRcs];
        braking=groups.some(group=>group.visible);
        stopped=C.norm(f.turnVelocity)<12*C.DEG;
        break;
      }
    }
    return {braking,slowing:stopped};`);
  assert(counterfire.braking&&counterfire.slowing,JSON.stringify(counterfire));
  await shot(label+'-lunar-rcs-counterfire-'+width+'x'+height);
  const settled=await advance(900020);
  assert(settled.phase==='coast'&&settled.fuel===0&&await call('return app.getScene().diagnostics().rcsDirection===0;'));
  await click('#cameraLockToggle',mobile);await click('[data-camera-lock="moon"]',mobile);
  assert(await call(`const s=app.getScene(),q=s.studio.quaternion;return s.cameraLock==='moon'&&Math.hypot(q.x,q.y)>.01;`));
  await click('#returnWorkshop',mobile);
  await click('[data-part="engine-0"]',mobile);
  const workshop=await call(`const s=app.getScene(),up=s.studio.position.clone().set(0,1,0);
    return {phase:app.getState().phase,view:s.view,lock:s.cameraLock,engine:app.getState().craft.stages[0].engine,
      floorUp:up.clone().applyQuaternion(s.studio.quaternion).toArray(),
      rocketUp:up.clone().applyQuaternion(s.rocket.quaternion).toArray()};`);
  assert.deepEqual(workshop,{phase:'workshop',view:'factory',lock:null,engine:0,floorUp:[0,1,0],rocketUp:[0,1,0]});
  await shot(label+'-lunar-return-workshop-'+width+'x'+height);
  report.flows.push({case:'lunar-return',label,width,height,cold,early,loaded,near,sky,cruiseSide,lastLock,contextRestored:true,entry,descent,landing,arrival,fallback,followSweep,maxFollowStep,continued,jet,jetAlignment,counterfire,settled,workshop});
}

async function lunarGroundReturn(base,label){
  const mobile=label==='source',width=mobile?390:1000,height=mobile?844:700;
  await viewport(width,height);await open(base);
  await click('[data-part="engine-2"]',mobile);
  const design=await call('return app.getState().craft;');
  const resources=()=>call(`return performance.getEntriesByType('resource').map(r=>{
    const url=new URL(r.name);return [url.pathname.split('/').at(-1),r.encodedBodySize,url.origin===location.origin];
  });`);
  const lunarAssets=entries=>entries.filter(([name])=>name==='lunar-ephemeris.bin.gz'||name==='moon-surface.webp');
  const cold=await resources();assert.deepEqual(lunarAssets(cold),[]);
  await call(`window.__groundStart=[];
    const c=app.controller,render=c.render;
    c.render=controller=>{
      const f=controller.state.flight;
      if(f?.lunar.groundReturn&&f.t===0){
        window.__groundStart.push({t:f.t,status:f.status,lit:f.controls.lit,hold:c.ignitionHold});
        // Capture autoplay before the software renderer starts animating the launch pad.
        if(c.running&&!window.__groundAutoplay){
          window.__groundAutoplay=true;
          queueMicrotask(()=>c.pause());
        }
      }
      render(controller);
    };
    d.getElementById('lunarReturn').addEventListener('click',e=>{window.__groundTrusted=e.isTrusted;});`);
  await click('#lunarReturn',mobile);
  await H.waitForCondition(()=>call('return window.__groundAutoplay&&!app.controller.running;'),'ground free return auto start',60000);
  const start=await call('return {trusted:window.__groundTrusted,stages:window.__groundStart,view:app.diagnostics().view};');
  assert(start.trusted&&start.stages.some(s=>!s.lit&&s.t===0&&s.status==='pad'));
  assert(start.stages.some(s=>s.lit&&s.t===0&&s.hold>0)&&start.view==='follow');
  await shot(label+'-lunar-ground-launch-'+width+'x'+height);
  const advance=time=>call(`const c=app.controller,f=c.state.flight;c.play();
    for(let i=0;i<2000&&c.running&&f.t<${time}-1e-7;i++)c.tick(Math.min(21600,${time}-f.t),900);
    c.pause();
    return {t:f.t,view:app.diagnostics().view,phase:c.state.phase,closest:f.lunar.closest,entry:f.lunar.entry,
      events:f.lunar.events,landing:f.lunar.landing,heat:f.capsule.heat,chute:f.capsule.chute.phase,
      fuel:f.capsule.fuel,outcome:f.lunar.outcome,lit:f.controls.lit,text:d.getElementById('lunarMilestone').textContent};`);
  const cutoff=await advance(340);
  assert(cutoff.view==='orbit'&&!cutoff.lit&&cutoff.fuel>12&&cutoff.fuel<13);
  await wait(()=>call('return d.getElementById("lunarForecast").textContent.includes("預計返抵大氣層");'),'ground return forecast');
  const outbound=await resources();
  assert.deepEqual(lunarAssets(outbound),[['lunar-ephemeris.bin.gz',72240,true]]);
  const near=await advance(419000);
  assert(near.view==='follow'&&near.closest.height>9000000&&near.closest.height<9700000&&near.closest.farSide>9000000);
  await wait(()=>call('return app.getScene().moonGlobe?.userData.detailBlend.value>0;'),'ground return close Moon texture');
  await shot(label+'-lunar-ground-moon-'+width+'x'+height);
  const landed=await advance(864000);
  assert(landed.phase==='ended'&&landed.view==='follow'&&landed.outcome==='landed'&&landed.chute==='main');
  assert(landed.text==='已安全降落陸地'&&!landed.landing.water&&landed.landing.speed<8&&landed.heat<.5);
  assert(landed.fuel===cutoff.fuel&&landed.entry.t>near.closest.t&&landed.t>landed.entry.t);
  await shot(label+'-lunar-ground-landing-'+width+'x'+height);
  const downloaded=await resources();
  assert.deepEqual(lunarAssets(downloaded),[['lunar-ephemeris.bin.gz',72240,true],['moon-surface.webp',441280,true]]);
  assert(downloaded.every(([, ,sameOrigin])=>sameOrigin));
  await click('#returnWorkshop',mobile);
  assert.deepEqual(await call('return app.getState().craft;'),design);
  report.flows.push({case:'lunar-ground-return',label,width,height,start,cutoff,near,landed,cold,outbound,downloaded});
}

async function manualIgnition(label,mobile){
  await click('#lunarTakeover',mobile);
  await call("app.controller.pause();app.view('follow',true);");
  await click('#igniteButton',mobile);
  const zero=await call(`const c=app.controller;c.pause();const f=c.state.flight;
    return [f.controls.lit,f.controls.throttle,d.getElementById('engineBadge').textContent,
      d.getElementById('engineStatus').textContent];`);
  assert(zero[0]&&zero[1]===0&&zero[2]==='零推力'&&zero[3].includes('增加油門'),JSON.stringify(zero));
  await shot(label+'-zero-thrust');
  await click('[data-throttle="1"]',mobile);
  assert(await call("return d.getElementById('engineBadge').textContent==='已點火'"));
  report.flows.push({case:'manual-ignition',label,zero});
}
async function lunarBoosters(label){
  const result=await call(`const c=app.controller,s=app.getScene(),f=c.state.flight;
    RocketLunar.advance(c.state,60.9,2000,c.lunarTable);c.emit();
    RocketLunar.advance(c.state,.6,100,c.lunarTable);c.emit();
    return {time:f.t,count:s.boosterDrop?.pieces.length,
      visible:s.boosterDrop?.pieces.every((p,i)=>p.source===f.lunar.drops[i]&&
        p.body.visible&&!p.flame.visible&&p.coast.t===f.t&&p.body.position.toArray().every(Number.isFinite))};`);
  assert(result.count===4&&result.visible,JSON.stringify(result));
  await shot(label+'-lunar-boosters');
  report.flows.push({case:'lunar-boosters',label,...result});
}
async function lunarLanding(base,label){
  const mobile=label==='source',width=mobile?390:1000,height=mobile?844:700;
  await viewport(width,height);
  await open(base);
  const design=await call('return app.getState().craft;');
  await call(`const fetchAsset=window.fetch;
    window.fetch=(url,options)=>{
      if(!String(url).endsWith('/lunar-ephemeris.bin.gz'))return fetchAsset(url,options);
      window.fetch=fetchAsset;
      return Promise.reject(new Error('Simulated ephemeris load failure'));
    };`);
  await click('#lunarOrbitStart',mobile);
  await wait(()=>call(`return !d.getElementById('lunarOrbitStart').disabled&&
    d.getElementById('lunarOrbitHint').textContent.includes('請重試')&&!app.controller.state.flight;`),'lunar orbit load can be retried');
  await call(`d.getElementById('lunarOrbitStart').addEventListener('click',e=>{window.orbitTrusted=e.isTrusted;});`);
  await click('#lunarOrbitStart',mobile);
  await H.waitForCondition(()=>call(`const c=app.controller,f=c.state.flight;
    return c.running&&f?.lunar.handoff==='ready'&&app.diagnostics().view==='orbit'&&app.getScene().forecast?.localMoon;`),
    'direct lunar orbit and its predicted path',60000);
  const shortcut=await call(`const c=app.controller,f=c.state.flight;
    c.pause();
    window.shortcutOrbit=structuredClone(c.state);
    return {trusted:window.orbitTrusted, hp:f.moon.hp,ha:f.moon.ha,fuel:f.capsule.fuel,
      choices:!d.getElementById('lunarAutoLand').hidden&&!d.getElementById('lunarTakeover').hidden,
      events:f.lunar.events.length,detached:f.capsule.detached,lit:f.controls.lit};`);
  assert(shortcut.trusted&&shortcut.hp>80000&&shortcut.ha<120000&&shortcut.fuel===260&&shortcut.choices);
  assert(shortcut.events===0&&shortcut.detached&&!shortcut.lit);
  await shot(label+'-lunar-direct-orbit');
  await manualIgnition(label,mobile);
  // Reproduce the 89 km / 7.8 km coast and cross the limb during a retrograde burn.
  await call(`const c=app.controller,C=RocketCelestial,L=RocketLunar;
    // Use a fixed departure epoch regardless of the initial 100× playback duration.
    c.state.flight=L.openMoonOrbit(c.lunarTable);
    c.command({type:'moon-takeover'});
    const s=c.state,f=s.flight,moon=c.lunarTable.body(f.lunar.epoch+f.t,0);
    const up=C.unit(f.moon.relative),v=f.moon.velocity,side=C.unit(C.add(v,up,-C.dot(v,up)));
    const r=L.MOON_RADIUS+89000,rp=L.MOON_RADIUS+7800;
    const vt=Math.sqrt(2*4.902800118e12*rp/(r*(r+rp)));
    f.eci=[...C.add(moon.slice(0,3),up,r),...C.add(C.add(moon.slice(3),side,vt),up,-.8)];
    f.axis=C.scale(side,-1);f.bodyRight=up;f.capsule.fuel=256.8;
    L.advance(s,.001,100,c.lunarTable);
    c.command({type:'control',key:'angle',value:270});
    c.command({type:'control',key:'throttle',value:1});
    app.view('plane',true);c.emit();`);
  await wait(()=>call(`const e=app.getScene().forecast?.events;
    return Math.abs(e?.peri?.height-7752)<10&&e.apo&&!e.contact&&
      !d.getElementById('mapPeri').hidden&&!d.getElementById('mapApo').hidden;`),'lunar altitude markers');
  await shot(label+'-lunar-apsides');
  await click('#diagramView',mobile);
  await wait(()=>call(`return !d.getElementById('missionOverlay').hidden&&d.getElementById('profileValue').textContent.includes('7.8 km');`),'altitude profile');
  await shot(label+'-lunar-profile');
  await click('[data-camera-view="plane"]',mobile);
  await call(`const c=app.controller;
    c.command({type:'ignite'});RocketLunar.advance(c.state,.14,100,c.lunarTable);c.emit();`);
  await wait(()=>call(`const s=app.getScene(),p=s.forecast?.events?.peri;
    return app.controller.state.flight.controls.lit&&p?.height<6000&&p.height>1000&&!!s.lines.predicted;`),'live cutoff prediction during burn');
  await call(`const c=app.controller;RocketLunar.advance(c.state,.6,100,c.lunarTable);c.emit();`);
  await wait(()=>call(`const s=app.getScene();return !!s.forecast?.events?.contact&&
    !d.getElementById('mapContact').hidden&&s.lines.predicted.material.color.getHexString()==='ff6b66';`),'first contact during thrust');
  await shot(label+'-lunar-contact-prediction');
  await click('#diagramView',mobile);
  await call(`app.controller.command({type:'stop'});`);
  await wait(()=>call(`return d.getElementById('profileValue').textContent.includes('接地')&&
    app.getScene().forecast.times.length>160;`),'cutoff refinement');
  await shot(label+'-lunar-contact-profile');
  await click('[data-camera-view="plane"]',mobile);
  await call(`const c=app.controller;c.state=structuredClone(window.shortcutOrbit);app.view('orbit',true);c.emit();`);
  if(mobile){
    await viewport(844,390);
    assert(await call(`return !d.getElementById('lunarTakeover').hidden&&app.diagnostics().view==='orbit';`));
    await shot(label+'-lunar-direct-orbit-landscape');
    await viewport(width,height);
    // Wait for the portrait compositor to accept input at the new button position.
    await H.evaluate(cdp,'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  }
  await click('#returnWorkshop',mobile);
  await wait(()=>call('return app.getState().phase==="workshop"&&!app.getState().flight;'),'return from direct lunar orbit');
  assert.deepEqual(await call('return app.getState().craft;'),design);
  await call(`const c=app.controller,render=c.render;
    d.getElementById('lunarLandingLaunch').addEventListener('click',e=>{window.launchTrusted=e.isTrusted;});
    c.render=controller=>{
      const f=c.state.flight;
      if(f?.lunar.landingMission&&f.t===0&&!window.moonStarted){
        window.moonStarted={t:f.t,lit:f.controls.lit,running:c.running,pad:f.status==='pad'};
        queueMicrotask(()=>c.pause());
      }
      render(controller);
    };`);
  await click('#lunarLandingLaunch',mobile);
  await H.waitForCondition(()=>call('return Boolean(window.moonStarted&&!app.controller.running);'),'landing mission starts at pad',60000);
  assert.deepEqual(await call('return {trusted:window.launchTrusted,...window.moonStarted};'),{trusted:true,t:0,lit:true,running:true,pad:true});
  await shot(label+'-lunar-landing-launch');
  await lunarBoosters(label);
  const separation=await call(`const c=app.controller,f=c.state.flight;
    const split=f.lunar.sequence.find(([,type])=>type==='capsule-separate')[0];
    c.play();
    while(c.running&&f.t<split-2-1e-8)c.tick(Math.min(1200,split-2-f.t),900);
    c.emit();
    const before={t:f.t,label:d.getElementById('timeWarpLabel').textContent,limit:d.getElementById('timeWarpLimit').textContent,
      view:app.diagnostics().view,detached:f.capsule.detached};
    RocketRuntime.advanceFrame(c,2.5,10000);c.pause();
    return {split,before,after:{t:f.t,label:d.getElementById('timeWarpLabel').textContent,limit:d.getElementById('timeWarpLimit').textContent,detached:f.capsule.detached,
      upperVisible:app.getScene().otherRocket.visible}};`);
  assert(Math.abs(separation.before.t-separation.split+2)<1e-7);
  assert.deepEqual({...separation.before,t:0},{t:0,label:'10000×',limit:'限 1×',view:'follow',detached:false});
  assert(Math.abs(separation.after.t-separation.split-.5)<1e-7);
  assert(separation.after.label==='10000×'&&separation.after.limit==='限 1×'&&separation.after.detached&&separation.after.upperVisible);
  await shot(label+'-lunar-separation-realtime');
  await click('[data-camera-view="plane"]',mobile);
  const orbit=await call(`const c=app.controller,f=c.state.flight;
    let protectedStates=0;
    const verify=f.lunar.sequence.at(-1)[0];
    c.play();
    for(let step=0;step<2000&&c.running&&f.t<verify-1e-8;step++){
      const before=JSON.stringify(f.controls);
      if(c.command({type:'ignite'})||c.command({type:'stop'})||
          c.command({type:'control',key:'throttle',value:.1})||c.command({type:'moon-takeover'})||c.command({type:'moon-auto-land'})||
          before!==JSON.stringify(f.controls))throw Error('Premature flight authority');
      protectedStates++;
      c.tick(Math.min(.25,verify-f.t),100);
    }
    c.emit();
    window.__lunarOrbit=structuredClone({state:c.state,events:c.events});
    const time=f.t;
    c.tick(.1,10);
    return {protectedStates,handoff:f.lunar.handoff,captures:f.lunar.events.filter(e=>e.type==='moon-capture').length,
      hp:f.moon.hp,ha:f.moon.ha,running:c.running,view:app.diagnostics().view,
      continued:f.t>time,pausedControl:d.getElementById('playButton').disabled,
      choices:!d.getElementById('lunarAutoLand').hidden&&!d.getElementById('lunarTakeover').hidden,disabled:d.getElementById('igniteButton').disabled};`);
  assert(orbit.protectedStates>100&&orbit.handoff==='ready'&&orbit.captures===2&&orbit.hp>=80000&&orbit.ha<=120000);
  assert(orbit.running&&orbit.continued&&!orbit.pausedControl&&orbit.choices&&orbit.disabled&&orbit.view==='plane');
  await shot(label+'-lunar-landing-handoff');
  await click('#cameraFollow',mobile);
  await call('app.controller.pause();');
  const followTouch=await followTouchGestures();
  await call("app.view('follow',true);");
  await call(`const c=app.controller,f=c.state.flight,utc=()=>f.lunar.epoch+f.t;
    const illumination=()=>{
      const moon=c.lunarTable.body(utc(),0),sun=c.lunarTable.body(utc(),1);
      const normal=RocketCelestial.unit(RocketCelestial.add(f.eci.slice(0,3),moon.slice(0,3),-1));
      return RocketCelestial.dot(normal,RocketCelestial.unit(RocketCelestial.add(sun.slice(0,3),moon.slice(0,3),-1)));
    };
    c.play();
    for(let i=0;i<180&&illumination()<.55;i++)c.tick(60,100);
    c.pause();app.getScene().rotate(0,62);`);
  await wait(()=>call('return app.getScene().moonGlobe.userData.detailBlend.value===1;'),'Moon map visible from orbit');
  const detail=await call(`const s=app.getScene(),globe=s.moonGlobe,image=globe.material.uniforms.albedo.value.image;
    const downloads=performance.getEntriesByType('resource').filter(x=>x.name.endsWith('/moon-surface.webp'));
    const heights=globe.geometry.getAttribute('terrain');
    let low=0,high=0;
    for(let i=0;i<heights.count;i++){
      const elevation=heights.getW(i)*RocketCelestial.MOON_RADIUS;
      low=Math.min(low,elevation);high=Math.max(high,elevation);
    }
    return {height:s.data.flight.moon.height,image:[image.width,image.height],localGround:Boolean(s.moonGround?.visible),
      relief:globe.material.uniforms.reliefBlend.value,low,high,downloads:downloads.map(x=>x.encodedBodySize)};`);
  assert(detail.height>80000&&detail.height<120000&&!detail.localGround,JSON.stringify(detail));
  assert(detail.relief===1&&detail.low<-7500&&detail.high>8500,JSON.stringify(detail));
  assert.deepEqual(detail.image,[2048,1024]);
  assert.deepEqual(detail.downloads,[441280]);
  await shot(label+'-lunar-terrain-orbital-altitude');
  await call(`const c=app.controller,render=c.render,tick=c.tick;
    Object.assign(c,structuredClone(window.__lunarOrbit));
    c.tick(.1,10);
    c.tick=()=>null;
    c.render=controller=>{
      if(c.state.flight.lunar.handoff==='manual'){
        c.render=render;
        c.tick=tick;
        queueMicrotask(()=>c.pause());
      }
      render(controller);
    };
    c.emit();`);
  await click('#lunarTakeover',mobile);
  await wait(()=>call('return !app.controller.running;'),'manual handoff paused for reproducible terrain replay');
  const manual=await call(`const f=app.controller.state.flight;
    return {handoff:f.lunar.handoff,lit:f.controls.lit,throttle:f.controls.throttle,enabled:!d.getElementById('igniteButton').disabled};`);
  assert.deepEqual(manual,{handoff:'manual',lit:false,throttle:0,enabled:true});
  const result=await call(`const c=app.controller,render=c.render;
    try{
      c.render=()=>{};
      return (${lunarPilot})(c,RocketLunar,event=>{
        if(event==='low-pass')window.__lunarLowPass=structuredClone({state:c.state,events:c.events});
      });
    }
    finally{c.render=render;app.view('follow',true);c.emit();}`);
  assert.equal(result.outcome,'moon-landed');
  assert(result.touchdown.vertical>=-2&&result.fuel>10);
  const terrain=await call(`const s=app.getScene();
    return {visible:s.moonGround.visible,globeRelief:s.moonGlobe.material.uniforms.reliefBlend.value,feet:s.rocket.getObjectsByProperty('name','lunar-landing-foot').length,
      relief:s.moonGround.userData.relief};`);
  assert(terrain.visible&&terrain.globeRelief===0&&terrain.feet===4&&terrain.relief.low<-7&&terrain.relief.high>4&&terrain.relief.vertices<40000);
  await shot(label+'-lunar-landing-touchdown');
  await call(`const c=app.controller;
    window.__lunarFinished={state:c.state,events:c.events};
    Object.assign(c,window.__lunarLowPass);app.view('follow',true);c.emit();`);
  await shot(label+'-lunar-craters-low-pass');
  await click('#timeWarp',mobile);
  await click('[data-time-warp="20"]',mobile);
  const manualDescentRate=await call(`const c=app.controller,f=c.state.flight;
    const height=f.moon.surface.height,vertical=f.moon.surface.vertical;
    c.play();
    const rate=RocketRuntime.advanceFrame(c,.05,Number(d.getElementById('timeWarp').value));
    c.pause();
    return {height,vertical,after:f.moon.surface.height,rate,label:d.getElementById('timeWarpLabel').textContent,
      limited:!d.getElementById('timeWarpLimit').hidden};`);
  assert(manualDescentRate.height>0&&manualDescentRate.height<145&&manualDescentRate.vertical<0&&
    manualDescentRate.after<manualDescentRate.height&&manualDescentRate.label==='20×'&&manualDescentRate.limited&&
    Math.abs(manualDescentRate.rate-2)<1e-7,JSON.stringify(manualDescentRate));
  await call(`const c=app.controller;Object.assign(c,window.__lunarFinished);app.view('follow',true);c.emit();`);
  await call(`const c=app.controller;
    Object.assign(c,structuredClone(window.__lunarOrbit));
    c.play();
    const f=c.state.flight,target=f.t+1800;
    while(f.t<target-1e-8)c.tick(target-f.t,900);
    const tick=c.tick,render=c.render;
    window.__autoDeparture={eci:f.eci.slice(),t:f.t};
    c.tick=()=>null;
    c.render=controller=>{
      if(f.lunar.handoff==='auto'){
        window.__autoStarted={eci:f.eci.slice(),t:f.t,running:c.running,since:f.lunar.auto.since};
        c.render=render;c.tick=tick;
        queueMicrotask(()=>c.pause());
      }
      render(controller);
    };
    c.emit();`);
  await click('[data-camera-view="plane"]',mobile);
  const keepView=()=>call(`const s=app.getScene();
    // A pan follows the Moon during descent. Compare with the actual
    // rendered globe, not the cached centre used to move the camera.
    const offset=s.orbitFocus?.target.clone().sub(s.moonGlobe.position);
    return {mode:s.view,zoom:s.zoom,orientation:s.orbitOrientation?.toArray(),
      focus:offset?.toArray().map(v=>Math.round(v*1e8))};`);
  await call(`const s=app.getScene(),r=s.host.getBoundingClientRect(),p={x:r.left+r.width/2,y:r.top+r.height/2};
    s.transformOrbit(1.3,p,{x:p.x+20,y:p.y-10});s.rotate(18,-12);`);
  const userView=await keepView();
  assert(userView.focus?.some(v=>v!==0),'user pan is relative to the Moon');
  await click('#lunarAutoLand',mobile);
  const departure=await call('return {...window.__autoDeparture,started:window.__autoStarted};');
  assert.deepEqual(departure.started,{eci:departure.eci,t:departure.t,since:departure.t,running:true});
  assert.deepEqual(await keepView(),userView);
  const descent=await call(`const c=app.controller,f=c.state.flight,levels=[80000,65000,50000,35000,20000],samples=[];
    c.play();
    let frames=0,maxStep=0,maxHeightChange=0;
    for(;c.running&&f.moon.height>20000&&frames<4000;frames++){
      const t=f.t,height=f.moon.height;
      RocketRuntime.advanceFrame(c,frames%6===0?.7:.1,10000);
      maxStep=Math.max(maxStep,f.t-t);
      maxHeightChange=Math.max(maxHeightChange,height-f.moon.height);
      if(f.moon.height<=levels[0]){
        c.emit();
        samples.push({level:levels.shift(),height:f.moon.height,phase:f.lunar.auto.phase,view:app.diagnostics().view,
          heightLabel:d.getElementById('heightLabel').textContent,hud:Number(d.getElementById('heightValue').textContent.replaceAll(',',''))});
      }
    }
    c.pause();return {frames,samples,maxStep,maxHeightChange};`);
  assert(descent.frames>100&&descent.samples.length===5&&descent.maxStep<=3.000001&&descent.maxHeightChange<1000,JSON.stringify(descent));
  assert(descent.samples.every(row=>row.phase==='coast'&&row.view==='plane'&&row.heightLabel==='離月面高度'&&Math.abs(row.hud-row.height/1000)<.2),JSON.stringify(descent));
  assert.deepEqual(await keepView(),userView);
  const approachWarp=await call(`const c=app.controller,f=c.state.flight;
    c.play();
    for(let i=0;c.running&&f.moon.height>900&&i<3000;i++)RocketRuntime.advanceFrame(c,.1,20);
    c.pause();
    return {height:f.moon.height,phase:f.lunar.auto.phase,cap:RocketRuntime.warpLimit(f)};`);
  assert(approachWarp.height>244&&approachWarp.height<1200&&approachWarp.phase==='descent'&&approachWarp.cap===20,JSON.stringify(approachWarp));
  await click('#timeWarp',mobile);
  await click('[data-time-warp="20"]',mobile);
  const approachRate=await call(`const c=app.controller;
    c.play();
    const rate=RocketRuntime.advanceFrame(c,.1,Number(d.getElementById('timeWarp').value));
    c.pause();
    return {rate,label:d.getElementById('timeWarpLabel').textContent,limited:!d.getElementById('timeWarpLimit').hidden};`);
  assert(approachRate.label==='20×'&&!approachRate.limited&&Math.abs(approachRate.rate-20)<1e-7,JSON.stringify(approachRate));
  const automatic=await call(`const c=app.controller, f=c.state.flight;
    c.play();
    for(let i=0;c.running&&i<22000;i++)RocketRuntime.advanceFrame(c,.1,10000);
    c.emit();
    window.__lunarAutoFinished={state:c.state,events:c.events};
    const s=app.getScene(),track=f.lunar.moonTrail,line=s.lines.actual;
    const positions=line.geometry.attributes.position;
    const endpoint=line.localToWorld(line.position.clone().fromBufferAttribute(positions,positions.count-1));
    const radius=s.moonGlobe.scale.x;
    let depth=0;
    for(let i=0;i<positions.count;i++)depth=Math.max(depth,radius-line.position.clone().fromBufferAttribute(positions,i).length());
    return {outcome:f.lunar.outcome,touchdown:f.lunar.touchdown,fuel:f.capsule.fuel,
      track:{local:s.actualLocalMoon,center:line.position.distanceTo(s.moonGlobe.position),depth,end:endpoint.distanceTo(s.rocket.position),
        lastTime:track.lastTime,time:f.t,count:positions.count,loggedCount:track.points.length,forecast:Boolean(s.lines.predicted)},
      status:d.getElementById('lunarLandingStatus').textContent};`);
  assert(automatic.outcome==='moon-landed'&&automatic.fuel>3&&automatic.touchdown.vertical>=-2,JSON.stringify(automatic));
  assert(automatic.status.includes('安全着陸'));
  const track=automatic.track;
  assert(track.local&&track.center<1e-9&&track.depth<120*3/P.R&&track.end<1e-6&&
    track.lastTime===track.time&&track.count===track.loggedCount+1&&!track.forecast,JSON.stringify(track));
  assert.deepEqual(await keepView(),userView);
  await click('#cameraFollow',mobile);
  await shot(label+'-lunar-auto-touchdown');
  const diversion=await call(`const c=app.controller;
    Object.assign(c,structuredClone(window.__lunarOrbit));
    const f=c.state.flight,l=f.lunar,departure=f.t+1200;
    c.play();
    while(f.t<departure-1e-8)c.tick(departure-f.t,900);
    if(!c.command({type:'moon-auto-land'}))throw Error('Expected stable orbit before diversion replay');
    for(let i=0;c.running&&i<22000;i++){
      c.tick(l.auto.phase==='coast'?25:.3,200);
      if(l.auto.phase==='translate'&&Math.hypot(...f.rcsTranslation)>.65&&f.moon.surface.horizontal>1)break;
    }
    c.pause();
    const scene=app.getScene(),marker=scene.lunarLandingMarker;
    return {phase:l.auto.phase,distance:l.auto.site?.distance,altitude:f.moon.surface.height,
      marker:marker?.visible,
      jet:scene.rocket.getObjectsByProperty('name','lunar-translation-rcs').some(group=>group.visible),
      limit:RocketRuntime.warpLimit(f),dark:scene.lighting.sunlight<.01,light:scene.lunarSurveyLight?.visible,
      view:app.diagnostics().view,status:d.getElementById('lunarLandingStatus').textContent};`);
  assert(diversion.phase==='translate'&&diversion.distance>0&&diversion.altitude>35,JSON.stringify(diversion));
  assert(diversion.view==='follow'&&diversion.marker&&diversion.jet&&diversion.limit===1&&diversion.dark&&diversion.light,JSON.stringify(diversion));
  assert(diversion.status.includes('RCS'));
  await shot(label+'-lunar-auto-diversion');
  await call('const c=app.controller;Object.assign(c,window.__lunarAutoFinished);c.emit();');
  terrain.resources=await call(`return performance.getEntriesByType('resource').filter(x=>new URL(x.name).origin===location.origin)
    .map(x=>[new URL(x.name).pathname,x.encodedBodySize]);`);
  await call(`const c=app.controller,C=RocketCelestial;
    window.nearSurface=(altitude,down,tilt=0)=>{
      c.state=structuredClone(window.shortcutOrbit);
      c.events=[];
      c.pause();
      const f=c.state.flight,moon=c.lunarTable.body(f.lunar.epoch+f.t,0);
      const lon=3.038304,lat=.2368043;
      const up=C.fromColumns(C.moonFrame(moon),[Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)]);
      const right=C.unit(C.cross(up,[0,0,1]));
      const position=C.scale(up,C.MOON_RADIUS+altitude);
      const spin=C.scale(C.cross(moon.slice(0,3),moon.slice(3)),1/C.norm(moon.slice(0,3))**2);
      f.eci=[...C.add(moon.slice(0,3),position),...C.add(moon.slice(3),C.add(C.cross(spin,position),up,-down))];
      f.axis=C.unit(C.add(up,right,tilt));f.bodyRight=C.unit(C.add(right,up,-tilt));
      c.command({type:'moon-takeover'});
      app.view('follow',true);
      return f;
    };
    window.footTravel=()=>app.getScene().rocket.getObjectsByProperty('name','lunar-landing-foot').map(p=>p.position.y+.485);
    window.nearSurface(5,0);
    RocketLunar.advance(c.state,.01,100,c.lunarTable);
    c.emit();`);
  await call(`d.getElementById('landingBrake').addEventListener('click',e=>window.brakeTrusted=e.isTrusted);`);
  await click('#landingUpright',mobile);
  await click('#landingBrake',mobile);
  assert(await call(`const f=app.controller.state.flight;
    return d.getElementById('pitchValue').textContent==='0°'&&window.brakeTrusted&&f.lunar.braking&&f.controls.mode==='radial-out'&&
      d.getElementById('hudPeriLabel').textContent.includes('傾角')&&
      d.getElementById('landingBrake').getAttribute('aria-pressed')==='true';`));
  await shot(label+'-lunar-manual-brake');
  await click('#landingBrake',mobile);
  assert(await call('return !app.controller.state.flight.lunar.braking;'));
  const dust=await call(`const c=app.controller,s=app.getScene(),f=c.state.flight;
    const sample=throttle=>{
      c.command({type:'control',key:'throttle',value:throttle});s.draw();
      return s.lunarEffects.userData.strength;
    };
    c.command({type:'ignite'});
    const weak=sample(.25),strong=sample(.9),effects=s.lunarEffects;
    const before=performance.now(),idleDrawCalls=s.renderer.info.render.calls;
    for(let i=0;i<12;i++){effects.advance(.05,true);s.draw();}
    const thrustDrawMs=(performance.now()-before)/12;
    const particles=effects.userData.particles;
    return {weak,strong,particles,idleDrawCalls,drawCalls:s.renderer.info.render.calls,thrustDrawMs};`);
  assert(dust.weak>0&&dust.strong>dust.weak&&dust.particles>0,JSON.stringify(dust));
  await shot(label+'-lunar-engine-dust');
  dust.shutdown=await call(`const c=app.controller,s=app.getScene(),e=s.lunarEffects;
    c.command({type:'stop'});s.draw();
    const remaining=e.userData.particles;
    e.advance(1.1,true);s.draw();
    return {remaining,after:e.userData.particles,strength:e.userData.strength};`);
  assert(dust.shutdown.remaining>0&&dust.shutdown.after===0&&dust.shutdown.strength===0,JSON.stringify(dust));
  const contacts=[];
  for(const [speed,tilt,outcome] of [[1,0,'moon-landed'],[6,.03,'moon-hard-landing'],[24,0,'moon-impact']]){
    const visual=await call(`const c=app.controller,s=app.getScene(),f=window.nearSurface(.85,${speed},${tilt});
      RocketLunar.advance(c.state,1,100,c.lunarTable,c.record);
      c.emit();
      s.lunarContactAge=.28;s.draw();
      return {outcome:f.lunar.outcome,feet:window.footTravel(),rocket:s.rocket.visible,
        crater:s.moonGround.userData.impactCrater,flash:s.lunarEffects.getObjectByName('lunar-impact-flash').visible};`);
    assert.equal(visual.outcome,outcome,JSON.stringify(visual));
    assert(await call(`return d.getElementById('hudSpeedLabel').textContent==='接地速率'&&
      d.getElementById('autoStatus').textContent.includes('下降超限')===${outcome!=='moon-landed'}&&
      d.getElementById('landingBrake').hidden;`));
    if(outcome==='moon-impact')assert(visual.crater>1&&visual.flash&&!visual.rocket,JSON.stringify(visual));
    else assert(visual.rocket&&Math.max(...visual.feet)>.04&&!visual.crater,JSON.stringify(visual));
    contacts.push(visual);
    await shot(label+'-lunar-'+outcome);
  }
  assert(Math.max(...contacts[1].feet)>Math.max(...contacts[0].feet));
  const crater=await call(`const s=app.getScene(),f=app.controller.state.flight,point=f.lunar.impact.point.slice();
    s.lunarEffects.advance(2,true);
    app.view('orbit',true);app.view('follow',true);
    s.rotate(25,-8);s.draw();
    return {point,crater:s.moonGround.userData.impactCrater,age:s.lunarEffects.userData.impactAge,
      particles:s.lunarEffects.userData.particles};`);
  assert(crater.age>=2&&crater.crater===contacts[2].crater&&crater.particles===0);
  await shot(label+'-lunar-impact-crater');
  await click('#returnWorkshop',mobile);
  assert.deepEqual(await call('return app.getState().craft;'),design);
  await open(base,T.reachOrbit());
  await click('#timeWarp',mobile);
  await click('[data-time-warp="20"]',mobile);
  await click('#separateButton',mobile);
  const manualSeparation=await call(`const c=app.controller,f=c.state.flight;
    const before={queued:Boolean(f.pendingSeparation),detached:f.capsule.detached,label:d.getElementById('timeWarpLabel').textContent,
      limit:d.getElementById('timeWarpLimit').textContent};
    RocketRuntime.advanceFrame(c,8.5,20);c.pause();
    return {before,detached:c.state.flight.capsule.detached,label:d.getElementById('timeWarpLabel').textContent,
      limited:!d.getElementById('timeWarpLimit').hidden};`);
  assert.deepEqual(manualSeparation,{before:{queued:true,detached:false,label:'20×',limit:'限 1×'},detached:true,label:'20×',limited:false});
  report.flows.push({case:'lunar-landing',label,width,height,shortcut,separation,orbit,manual,result,terrain,manualDescentRate,detail,departure,descent,approachWarp,approachRate,diversion,automatic,dust,contacts,crater,manualSeparation,followTouch});
}

function selection(args){if(args.length>2)throw Error("Expected cases and optional delivery");const cases=args[0]?args[0].split(","):caseNames,delivery=args[1]||null;if(cases.some(name=>!caseNames.includes(name))||new Set(cases).size!==cases.length)throw Error("Unknown or repeated explorer case");if(delivery&&!["source","standalone"].includes(delivery))throw Error("Unknown explorer delivery");return{cases,delivery};}
async function main(){const scope=selection(process.argv.slice(2));report.cases=scope.cases;report.delivery=scope.delivery;fs.mkdirSync(out,{recursive:true});try{const packageFile=Pack.build();extracted=fs.mkdtempSync(path.join(temp,'simlab-rocket-explorer-package-'));new AdmZip(packageFile).extractAllTo(extracted,true);for(const f of Pack.assets.files)assert(fs.readFileSync(path.join(root,'sim',f)).equals(fs.readFileSync(path.join(extracted,f))));const runtimeHasher=crypto.createHash('sha256');for(const f of Pack.assets.files)runtimeHasher.update(fs.readFileSync(path.join(root,'sim',f)));report.runtimeHash=runtimeHasher.digest('hex');profile=fs.mkdtempSync(path.join(temp,'simlab-rocket-explorer-chrome-'));chrome=spawn(H.findBrowser(),['--headless=new','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader','about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});chrome.stderr.resume();const port=await H.devToolsPort(profile,chrome),{body:target}=await H.fetchJson('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'});cdp=new H.CdpClient(target.webSocketDebuggerUrl,WebSocket,30000);await cdp.send('Page.enable');await cdp.send('Runtime.enable');cdp.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')report.errors.push(e.args.map(a=>a.description||a.value||'').join(' '));});await cdp.send('Network.enable');await cdp.send('Page.bringToFront');report.engine=await cdp.send('Browser.getVersion');cdp.on('Runtime.exceptionThrown',e=>report.errors.push(e.exceptionDetails?.exception?.description||e.exceptionDetails?.text));cdp.on('Network.responseReceived',e=>{if(e.response.status>=400&&!e.response.url.endsWith('/favicon.ico'))report.loads.push(e.response.url+' '+e.response.status);});await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__lmsReads=window.__lmsWrites=window.__storageReads=window.__storageWrites=0;for(const name of ["API","API_1484_11"])Object.defineProperty(window,name,{get(){window.__lmsReads++;return new Proxy({},{get(){return()=>{window.__lmsWrites++;return "true";};}});}});for(const [method,key]of [["getItem","__storageReads"],["setItem","__storageWrites"]]){const original=Storage.prototype[method];Storage.prototype[method]=function(...args){window[key]++;return original.apply(this,args);};}'});
for(const [label,directory]of [['source',path.join(root,'sim')],['standalone',extracted]]){if(scope.delivery&&label!==scope.delivery)continue;server=H.createServer(directory);await H.listenServer(server);const base='http://127.0.0.1:'+server.address().port;console.log('Explorer browser: '+label);const tests={...Object.fromEntries([...Service.cases,...Approach.cases].map(name=>[name,async()=>{await viewport(390,844);await open(base);await (Approach.cases.includes(name)?Approach:Service).run(name,{click,call,shot,wait,label,resize:name==='solar-probe'?resizeProbe:undefined});report.flows.push({label,case:name});}])),layout,assembly,controls,flight,return:returnFlight,effects,parachute,cameras,warp:parachuteWarp,surface:surfaceShading,landing:capsuleLanding,visual:visualConsistency,readouts,terrain:terrainForest,sample:terrainSample,world,detail,sky,night,solar,preparation,events,'local-transfer':localTransfer,'pad-quality':padQuality,'site-ground':siteGround,'propulsion-art':propulsionArt,'launch-camera':launchCamera,'distant-camera':distantCamera,'lunar-flyby':lunarFlyby,'lunar-transfer':lunarTransfer,'lunar-return':lunarReturn,'lunar-ground-return':lunarGroundReturn,'lunar-landing':lunarLanding,'lunar-manual':lunarManual};for(const name of scope.cases){const test=tests[name];console.log('Explorer case '+label+' '+name);await test(base,label);assert(await call('return window.__lmsReads===0&&window.__lmsWrites===0&&window.__storageReads===0&&window.__storageWrites===0;'));}await cdp.send('Page.navigate',{url:'about:blank'});await H.closeServer(server);server=null;}assert.deepEqual(report.errors,[]);assert.deepEqual(report.loads,[]);report.completed=true;console.log('Rocket explorer source and standalone passed.');
}finally{if(!report.completed&&cdp)try{await shot('explorer-failure');}catch(_){}fs.writeFileSync(path.join(out,'explorer-report.json'),JSON.stringify(report,null,2));await H.stopChrome(chrome,cdp);cdp?.close();if(server)await H.closeServer(server);for(const [dir,pattern]of [[profile,/^simlab-rocket-explorer-chrome-[A-Za-z0-9]+$/],[extracted,/^simlab-rocket-explorer-package-[A-Za-z0-9]+$/]])if(dir&&fs.existsSync(dir)){const safe=H.validateOwnedDirectory(dir,temp,pattern,'rocket explorer browser');fs.rmSync(safe,{recursive:true,force:false,maxRetries:5,retryDelay:200});}}}
module.exports={caseNames,selection};if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
