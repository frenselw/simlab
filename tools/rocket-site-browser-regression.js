'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const H=require('./position-time-browser-regression');
const M=require('../sim/rocket-side-booster-lab/model');
const T=require('../sim/rocket-side-booster-lab/test-support');
const pilot=require('./rocket-lunar-landing-browser-cases');
const pack=require('./package-rocket-site');
const root=path.resolve(__dirname,'..'),tmp=path.join(root,'output/tmp');
const dir=path.join(root,'output/playwright/rocket-side-booster-lab');
fs.mkdirSync(tmp,{recursive:true});fs.mkdirSync(dir,{recursive:true});
const owned=fs.mkdtempSync(path.join(tmp,'world-profile-'));
const dist=path.join(owned,'dist'),server=H.createServer(dist);
let chrome,cdp;
const movie=process.argv.includes('--movie');
const report={errors:[],samples:[],transfers:[]};
async function main(){
 try{
  pack.build(dist);
  await H.listenServer(server);
  chrome=spawn(H.findBrowser(),['--headless=new','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
    '--user-data-dir='+path.join(owned,'chrome'),'--no-first-run','--disable-background-networking','--enable-gpu','about:blank'],
    {stdio:['ignore','ignore','pipe'],windowsHide:true});
  chrome.stderr.resume();
  const port=await H.devToolsPort(path.join(owned,'chrome'),chrome);
  const {body:target}=await H.fetchJson('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'});
  cdp=new H.CdpClient(target.webSocketDebuggerUrl,WebSocket,30000);
  const send=(k,p)=>cdp.send(k,p),ev=c=>H.evaluate(cdp,c);
  const shot=async n=>fs.writeFileSync(path.join(dir,'world-'+n+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  for(const k of ['Page','Runtime','Network','Log'])await send(k+'.enable');
  const errors=report.errors;
  cdp.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
  cdp.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')errors.push(e.args.map(a=>a.value||a.description).join(' '));});
  cdp.on('Log.entryAdded',e=>{if(e.entry.level==='error'&&!e.entry.url?.endsWith('favicon.ico'))errors.push(e.entry.text+' '+e.entry.url);});
  const check=async (code,label)=>H.waitForCondition(()=>ev(code),label,25000);
  for(const [width,height] of movie?[[390,844]]:[[390,844],[1280,800],[320,568],[844,390],[768,1024]]){
    console.log('Sites',width,height);
    const touch=width<960;
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:touch});
    await send('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:2});
    await send('Page.navigate',{url:'about:blank'});await H.delay(120);
    await send('Network.clearBrowserCache');
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/index.html'+(width===320?'#launch-site':'')});
    await check('!!window.__rocketApp?.getScene()?.flightReady','ready');
    const run=body=>ev('(()=>{const app=window.__rocketApp,c=app.controller,s=app.getScene(),f=c.state.flight;'+body+'})()');
    const click=async selector=>{
      const point=await H.controlPoint(cdp,selector);
      await ev('window.lastTrusted=false;document.querySelector('+JSON.stringify(selector)+').addEventListener("click",e=>window.lastTrusted=e.isTrusted,{capture:true,once:true})');
      if(touch){
        await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1}]});
        await H.delay(80);await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }else for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
      await check('window.lastTrusted',selector);await H.delay(175);
    };
    const sample=async name=>{
      await H.delay(130);
      await shot(name+'-'+width);
      report.samples.push(await run('const d=s.diagnostics();return {name:'+JSON.stringify(name)+',width:innerWidth,phase:c.state.phase,quality:d.quality,draws:d.drawCalls,triangles:d.triangles,textures:d.textures,textureBytes:d.textureBytes,programs:d.programs,geometries:d.geometries};'));
    };
    if(movie){
      await click('#padPreview');await run('app.command({type:"ignite"});c.pause();');
      const frames=[];
      async function record(name,count,at){
        let previous=0;
        for(let i=0;i<count;i++){
          const t=at(i/(count-1)),dt=t-previous;
          const frame=await run('c.running=true;c.tick('+dt+',20000);c.running=false;c.emit();s.draw();return {height:RocketSurface.clearance(f.state),t:f.t,status:f.status,image:s.renderer.domElement.toDataURL("image/jpeg",.93)};');
          const {image,...stats}=frame;
          fs.writeFileSync(path.join(owned,'frame-'+String(i).padStart(3,'0')+'.jpg'),Buffer.from(image.split(',')[1],'base64'));
          frames.push({name,...stats});
          previous=t;
        }
        const result=spawnSync('ffmpeg',['-loglevel','error','-y','-framerate','16','-i',path.join(owned,'frame-%03d.jpg'),
          '-frames:v',String(count),'-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-vcodec','libx264','-crf','18','-pix_fmt','yuv420p','-movflags','faststart',path.join(dir,'world-'+name+'.mp4')],{windowsHide:true});
        if(result.status!==0)throw Error(result.stderr?.toString()||result.error);
        console.log(name,frames.at(-1));
      }
      await record('ascent',112,k=>.01+12*k+87*k*k);
      assert(frames.at(-1).height>120000);
      const capsule=M.change(T.reachOrbit(),{type:'capsule-separate'});
      await run('c.state='+JSON.stringify(capsule)+';');
      await run('const a=-50000/RocketParts.R,x=Math.cos(a),y=Math.sin(a),r=RocketParts.R+460;f.state=[r*x,r*y,0,-5.2*x,-5.2*y,0];f.t=0;f.attitude=a;f.controls.lit=false;f.capsule.chute={armed:true,phase:"main",since:-10};f.upperStage.status="impact";f.upperStage.controls.lit=false;f.upperStage.auto.mode="done";f.upperStage.t=0;app.view("follow",true);s.pitch=.3;c.emit();');
      await record('splashdown',80,k=>.01+90*(1-Math.pow(1-k,1.7)));
      fs.writeFileSync(path.join(dir,'world-frames.json'),JSON.stringify(frames,null,2));
      assert.deepEqual(errors,[]);
      break;
    }
    await sample('factory');
    assert.equal(await run('return c.state.phase==="workshop"&&!f&&JSON.stringify(c.state.craft)===JSON.stringify(RocketModel.fresh().craft)'),true);
    assert(await ev('document.querySelector("[data-part=engine-0]").getBoundingClientRect().top<innerHeight'));
    const network=()=>ev('performance.getEntriesByType("resource").map(x=>[x.name.split("/").at(-1),x.encodedBodySize])');
    const initial=await network();
    await click('[data-part=engine-0]');
    const craft=await run('return c.state.craft');
    assert.equal(craft.stages[0].engine,0);
    await click('#padPreview');await sample('pad');
    assert.equal(await run('return f?.preview&&c.state.phase==="pad"'),true);
    if(width===390||width===1280){
      for(const [name,h,x] of [['low',150,0],['hills',2200,4500],['clouds',7200,13500],['upper',28000,57000],['orbit',185000,260000],['coast',1200,740000]]){
        await run('const a='+x+'/RocketParts.R,r=RocketParts.R+'+h+'+RocketSurface.height([Math.cos(a),Math.sin(a),0]);f.state=[r*Math.cos(a),r*Math.sin(a),0,1000,2300,0];f.status="flying";c.state.phase="coast";f.orbit=RocketOrbit.elements(f.state);c.emit();s.pitch=.18;s.draw();');
        await sample(name);
      }
      await run('f.t=59;f.state=[RocketParts.R+30500,0,0,1150,971.5,0];f.orbit=RocketOrbit.elements(f.state);c.emit();app.view("orbit",true);s.draw();');
      await sample('globe');
      // A globe-sized Earth must be independent of the repeating local brush
      // and ripple texture, including when the high cloud shell is visible.
      const globe=await run(`
        const renderer=s.renderer,gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
        const map=s.earth.material.uniforms.uSurfaceMap.value,original=map.image.data;
        const read=()=>{
          renderer.render(s.scene,s.camera);
          const pixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return pixels;
        };
        const before=read();
        try{
          map.image.data=new Uint8Array(original.length).fill(128);
          map.needsUpdate=true;
          const after=read();
          let changed=0,lit=0;
          for(let i=0;i<before.length;i+=4){
            if(before[i+1]>64)lit++;
            if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2])changed++;
          }
          return {width:innerWidth,w,h,lit,changed,earth:s.earth.visible,clouds:s.clouds.visible};
        }finally{map.image.data=original;map.needsUpdate=true;s.draw();}
      `);
      report.samples.push({name:'globe-local-texture',...globe});
      assert(globe.earth&&globe.clouds&&globe.lit>globe.w*globe.h*.01);
      assert.equal(globe.changed,0,'Local textures leaked into the globe view');
      if(width===390){
        const capsule=M.change(T.reachOrbit(),{type:'capsule-separate'});
        await run('c.state='+JSON.stringify(capsule)+';app.view("follow",true);c.emit();');
        await run('f.state=[RocketParts.R+57000,0,0,-730,7200,0];f.attitude=RocketOrbit.wrap(Math.atan2(7200,-730)+Math.PI);f.t=280;f.upperStage.status="escaped";f.upperStage.controls.lit=false;f.capsule.heat=.24;c.emit();');
        await sample('reentry');
        for(const [name,theta] of [['water',-50000/6371000],['land',0]]){
          await run('c.state='+JSON.stringify(capsule)+';c.state.craft='+JSON.stringify(craft)+';');
          const contact=await run('const a='+theta+',x=Math.cos(a),y=Math.sin(a),r=RocketSurface.radius([x,y,0])+.35;'+
            'f.state=[r*x,r*y,0,-5.2*x,-5.2*y,0];f.t=0;f.attitude=a;f.controls.lit=false;f.capsule.chute={armed:true,phase:"main",since:-10};'+
            'f.upperStage.status="impact";f.upperStage.auto.mode="done";f.upperStage.t=0;c.emit();c.play();c.tick(.2,20000);c.pause();return {water:RocketSurface.isWater(f.state),status:f.status};');
          assert.deepEqual(contact,{water:name==='water',status:'landed'});
          await sample(name);
        }
      }
    }
    await click('#returnWorkshop');
    assert.deepEqual(await run('return c.state.craft'),craft);
    await click('[data-part=large]');await click('[data-part=capsule]');
    const complete=await run('return c.state.craft');
    await sample('built');
    await click('#launchButton');
    assert.deepEqual(await run('return f.craft'),complete);
    await click('#returnWorkshop');assert.deepEqual(await run('return c.state.craft'),complete);
    const extra=(await network()).slice(initial.length);
    report.transfers.push({width,initial,extra});
    assert.equal(extra.reduce((sum,r)=>sum+r[1],0),0);
    if(width===390||width===1280){
      if(width===390){
        for(let i=0;i<3;i++){
          await click('#padPreview');
          await run('s.quality=2;s.draw();');
          if(!i)await sample('economy');
          await click('#returnWorkshop');
          assert.deepEqual(await run('return c.state.craft'),complete);
          await sample('return-'+i);
        }
        const counts=report.samples.slice(-3).map(({textures,programs,geometries})=>[textures,programs,geometries]);
        assert.deepEqual(counts[0],counts[1]);assert.deepEqual(counts[1],counts[2]);
        await run('s.quality=0;s.draw();');
        await click('#lunarLandingLaunch');
        await check('!!window.__rocketApp.getState().flight?.lunar','lunar departure');
        const ready=await run('const end=f.lunar.sequence.at(-1)[0];c.play();for(let i=0;c.running&&!f.lunar.handoff&&f.t<end-1e-8&&i<4000;i++)c.tick(Math.min(1200,end-f.t),1600);c.pause();app.view("orbit",true);return f.lunar.handoff;');
        assert.equal(ready,'ready');
      }else{
        // Freeze before the first 100x playback frame. The scripted manual
        // pilot targets the reference orbit, not an arbitrary later longitude.
        await run('const play=c.play;c.play=function(){c.play=play;play.call(c);c.pause();};');
        await click('#lunarOrbitStart');await check('!!window.__rocketApp.getState().flight?.lunar','moon');
      }
      await H.delay(1300);await sample('moon');
      const outcome=await run('c.pause();const render=c.render;try{c.render=()=>{};'+(width===390?
        'if(!c.command({type:"moon-auto-land"}))throw Error("auto");c.play();for(let i=0;c.running&&i<24000;i++)RocketRuntime.advanceFrame(c,.1,10000);return f.lunar.outcome;':
        'if(!c.command({type:"moon-takeover"}))throw Error("manual");c.play();c.tick(.1,1000);return ('+pilot+')(c,RocketLunar).outcome;')+
        '}finally{c.render=render;app.view("follow",true);c.emit();}');
      report.samples.push({width,outcome});
      await sample('touchdown');
      assert.equal(outcome,'moon-landed');
      report.transfers.at(-1).lunar=(await network()).slice(initial.length+extra.length);
      await click('#returnWorkshop');assert.deepEqual(await run('return c.state.craft'),complete);
    }
    assert.deepEqual(errors,[]);
  }
  report.completed=true;
 }finally{
   console.log(report.errors.slice(0,2).map(x=>x.slice(0,650)));
   fs.writeFileSync(path.join(dir,movie?'world-movie-report.json':'world-report.json'),JSON.stringify(report,null,2));
   await H.stopChrome(chrome,cdp);cdp?.close();await H.closeServer(server);
   fs.rmSync(H.validateOwnedDirectory(owned,fs.realpathSync(tmp),/^world-profile-[A-Za-z0-9]+$/,'world'),{recursive:true,maxRetries:5});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
