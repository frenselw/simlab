'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process');
const H=require('./position-time-browser-regression');
const M=require('../sim/rocket-side-booster-lab/model');
const T=require('../sim/rocket-side-booster-lab/test-support');
const Service=require('./rocket-service-browser-cases');
const Approach=require('./rocket-solar-approach-browser-cases');
const probe=process.argv.includes('--probe'),departure=probe||process.argv.includes('--departure');
const pilot=require('./rocket-lunar-landing-browser-cases');
const pack=require('./package-rocket-site');
const root=path.resolve(__dirname,'..'),tmp=path.join(root,'output/tmp');
const dir=path.join(root,'output/playwright/rocket-side-booster-lab');
fs.mkdirSync(tmp,{recursive:true});fs.mkdirSync(dir,{recursive:true});
const owned=fs.mkdtempSync(path.join(tmp,'world-profile-'));
const dist=path.join(owned,'dist'),server=H.createServer(dist);
let chrome,cdp;
const movie=process.argv.includes('--movie');
const descent=process.argv.includes('--descent');
const distant=process.argv.includes('--distant');
const clouds=process.argv.includes('--clouds');
const ocean=process.argv.includes('--ocean');
const descentLabel=process.argv.includes('--baseline')?'baseline':'verified';
const remote=(departure||process.argv.includes('--service'))&&process.env.SIMLAB_PAGES_URL;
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
  cdp=new H.CdpClient(target.webSocketDebuggerUrl,WebSocket,process.argv.includes('--service')?60000:30000);
  const send=(k,p)=>cdp.send(k,p),ev=c=>H.evaluate(cdp,c);
  const shot=async n=>fs.writeFileSync(path.join(dir,'world-'+n+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  for(const k of ['Page','Runtime','Network','Log'])await send(k+'.enable');
  const errors=report.errors;
  cdp.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
  cdp.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')errors.push(e.args.map(a=>a.value||a.description).join(' '));});
  cdp.on('Log.entryAdded',e=>{if(e.entry.level==='error'&&!e.entry.url?.endsWith('favicon.ico'))errors.push(e.entry.text+' '+e.entry.url);});
  const check=async (code,label)=>H.waitForCondition(()=>ev(code),label,25000);
  for(const [width,height] of departure||process.argv.includes('--service')?[]:movie||descent||distant||clouds||ocean?[[390,844]]:[[390,844],[1280,800],[320,568],[320,500],[844,390],[768,1024]]){
    console.log('Sites',width,height);
    const touch=width<960;
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:descent||distant||clouds||ocean?2:1,mobile:touch});
    await send('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:2});
    await send('Page.navigate',{url:'about:blank'});await H.delay(120);
    await send('Network.clearBrowserCache');
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/index.html'+(width===320?'#launch-site':'')});
    await check('!!window.__rocketApp?.getScene()?.flightReady','ready');
    const run=body=>ev('(()=>{const app=window.__rocketApp,c=app.controller,s=app.getScene(),f=c.state.flight;'+body+'})()');
    const click=async selector=>{
    // Open the same disclosure a player uses before interacting with its contents.
      const parent=await ev('(()=>{'+`const e=document.querySelector(${JSON.stringify(selector)});
        if(!e||e.getClientRects().length)return '';
        if(e.closest('#moreMissions'))return '#practiceMenu';
        if(e.closest('#viewChoices')&&document.getElementById('viewButton').getClientRects().length&&!document.getElementById('viewChoices').classList.contains('open'))return '#viewButton';
        if(e.closest('#flightOptions')&&!document.getElementById('instruments').open)return '#flightMenuButton';
        if(e.closest('#instrumentBody')&&!document.getElementById('instruments').open)return '#dataButton';
        return '';`+'})()');
      if(parent)await click(parent);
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
    if(ocean){
      const capsule=M.change(T.reachOrbit(),{type:'capsule-separate'});
      await run('c.state='+JSON.stringify(capsule)+';app.view("follow",true);s.followManual=true;s.orbitOrientation=null;c.emit();');
      const frame=async (name,h,pitch,yaw=.55,x=-50000,time=2,quality=0)=>{
        const {image,...stats}=await run(`
          if(${h}>0){
            const a=${x}/RocketParts.R,r=RocketParts.R+${h};
            f.state=[r*Math.cos(a),r*Math.sin(a),0,-5.2*Math.cos(a),-5.2*Math.sin(a),0];
            f.t=0;f.attitude=a;f.controls.lit=false;f.capsule.chute={armed:true,phase:"main",since:-10};
            f.upperStage.status="impact";f.upperStage.controls.lit=false;f.upperStage.auto.mode="done";f.upperStage.t=0;
            f.orbit=RocketOrbit.elements(f.state);
          }
          s.pitch=${pitch};s.yaw=${yaw};s.quality=${quality};
          s.earth.material.uniforms.uSurfaceTime.value=${time};c.emit();
          if(s.rocket.userData.landingMotion)s.rocket.userData.landingMotion.age=${time};
          s.followFrame=null;s.draw();
          const d=s.diagnostics();
          return {status:f.status,sea:RocketSurface.isWater(f.state),triangles:d.triangles,draws:d.drawCalls,
            wake:s.earth.material.uniforms.uSplashdown?.value[0].toArray(),
            bytes:d.surface.textureBytes,image:s.renderer.domElement.toDataURL()};
        `);
        report.samples.push({name,...stats});
        fs.writeFileSync(path.join(dir,'ocean-'+descentLabel+'-'+name+'.png'),Buffer.from(image.split(',')[1],'base64'));
      };
      const probe=()=>run(`
        const renderer=s.renderer,gl=renderer.getContext(),uniforms=s.earth.material.uniforms;
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,time=uniforms.uSurfaceTime.value;
        const read=()=>{
          renderer.render(s.scene,s.camera);
          const pixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return pixels;
        };
        s.rocket.visible=false;
        try{
          const a=read();
          uniforms.uSurfaceTime.value=time+2;
          const b=read();
          let sum=0,squared=0,moving=0,white=0,n=0,across=0,along=0;
          for(let y=0;y<h*.55;y++)for(let x=0;x<w;x++){
            const i=(y*w+x)*4,v=a[i+1];
            sum+=v;squared+=v*v;n++;
            if(x>=16&&y>=16){
              across+=Math.abs(v-a[i+1-16*4]);
              along+=Math.abs(v-a[i+1-16*w*4]);
            }
            if(Math.abs(v-b[i+1])>4)moving++;
            if(a[i]>215&&v>215&&a[i+2]>215)white++;
          }
          return {variation:Math.sqrt(squared/n-(sum/n)**2),moving:moving/n,white:white/n,across:across/n,along:along/n};
        }finally{s.rocket.visible=true;uniforms.uSurfaceTime.value=time;s.draw();}
      `);
      await frame('coast',2400,.65,-1.3,-22600);
      await frame('shelf',3600,.86,-1.3,-24300);
      await frame('high',2400,.55);
      await frame('canopy',450,.35);
      await frame('glare',150,.65);
      const glare=await probe();
      await frame('low',20,.45);
      const low=await probe();
      await frame('swell',20,.45,.55,-50000,6);
      await frame('economy',20,.45,.55,-50000,2,2);
      const economy=await probe();
      report.sea={glare,low,economy};
      // A quarter orbit either side of the launch site, p.x no longer
      // changes along the flight path. Check for stripes in the water alone.
      for(const sign of [-1,1]){
        const name=sign<0?'remoteWest':'remoteEast';
        await frame(name,20,1.48,0,sign*Math.PI*6371000/2);
        assert(report.samples.at(-1).sea);
        report.sea[name]=await probe();
        const {across,along}=report.sea[name];
        if(descentLabel==='verified')assert(across>Math.max(.5,.1*along),name+' wave axis collapsed '+JSON.stringify(report.sea[name]));
      }
      await frame('cross',12,.27,2.3);
      await frame('down',12,1.3);
      await frame('near',4,.22);
      await frame('contact',.35,.25);
      await run('c.play();c.tick(.2,20000);c.pause()');
      await frame('impact',0,.38,.55,-50000,.7);
      const wake=report.samples.at(-1).wake;
      await frame('float',0,.25,.55,-50000,3);
      assert(report.samples.at(-1).sea&&report.samples.at(-1).status==='landed');
      if(descentLabel==='verified'){
        assert(low.moving>.05&&economy.variation>4&&glare.white<.08,JSON.stringify(report.sea));
        assert(wake[3]>0&&wake[2]===.7,JSON.stringify(wake));
        assert(report.samples.every(row=>row.bytes<90000));
        await click('#returnWorkshop');await click('#padPreview');
        assert(await run('return s.earth.material.uniforms.uSplashdown.value.every(v=>v.w===0)'));
        await check('window.__rocketApp.getScene().diagnostics().regionalSurfaceReady','shore map');
        await run('c.state='+JSON.stringify(capsule)+';app.view("follow",true);s.followManual=true;s.orbitOrientation=null;c.emit();');
        // Low surf, intermediate views and the 329.9 km island sighting.
        report.shore=[];
        for(const h of [2400,30000,60000,150000,329900,60000,2400]){
          const {image,...row}=await run(`
            const h=${h},a=h===2400?-22600/RocketParts.R:0,r=RocketParts.R+h;
            f.state=[r*Math.cos(a),r*Math.sin(a),0,4600,0,0];
            f.t=123.2;f.attitude=a;f.controls.lit=false;f.capsule.fuel=0;
            f.upperStage.status="escaped";f.upperStage.controls.lit=false;f.orbit=RocketOrbit.elements(f.state);
            s.pitch=h===2400?.65:1.48;s.yaw=h===2400?-1.3:0;c.emit();s.followFrame=null;s.draw();
            const weights=s.earth.material.uniforms.uShoreWeights.value;
            return {h,coast:weights.x,foam:weights.y,image:s.renderer.domElement.toDataURL()};`);
          if(!report.shore.some(r=>r.h===h)){
            fs.writeFileSync(path.join(dir,'ocean-shore-'+h+'.png'),Buffer.from(image.split(',')[1],'base64'));
          }
          report.shore.push(row);
        }
        const [lowShore,mid,high,upper,orbit,back,lowAgain]=report.shore;
        assert(lowShore.foam===1&&mid.foam>0&&mid.foam<1&&high.foam===0&&orbit.foam===0);
        assert(lowShore.coast===1&&high.coast>upper.coast&&upper.coast>orbit.coast&&orbit.coast>0&&orbit.coast<.2);
        assert.deepEqual([back,lowAgain],[high,lowShore]);
      }
      assert.deepEqual(errors,[]);break;
    }
    if(clouds){
      await click('#padPreview');
      await run('app.view("follow",true);s.followManual=true;s.orbitOrientation=null;');
      const frame=async (h,x=0,yaw=.55,pitch=.04,quality=0)=>{
        const name=[h,x,yaw,pitch,quality].join('_');
        const {image,...stats}=await run(`
          const a=${x}/RocketParts.R,r=RocketParts.R+${h};
          f.state=[r*Math.cos(a),r*Math.sin(a),0,400,0,0];f.status="flying";c.state.phase="coast";
          f.orbit=RocketOrbit.elements(f.state);s.pitch=${pitch};s.yaw=${yaw};s.quality=${quality};c.emit();s.draw();
          const w=s.landscape.weather;
          return {count:w.count,opacity:w.material.uniforms?.uFade?.value??w.material.opacity,high:s.clouds.material.uniforms.uOpacity.value,
            triangles:s.diagnostics().triangles,draws:s.diagnostics().drawCalls,image:s.renderer.domElement.toDataURL()};
        `);
        report.samples.push({name,...stats});
        fs.writeFileSync(path.join(dir,'clouds-'+descentLabel+'-'+name+'.png'),Buffer.from(image.split(',')[1],'base64'));
      };
      for(const h of [100,1500,3000,4500,5500,7500,10000,11500,12500,15000,20000,30000])await frame(h);
      for(const h of [30000,20000,15000,11500,7500,4500,1500])await frame(h,h*1.1,.55,.35);
      for(const yaw of [-1.57,1.9,3.1])await frame(1200,0,yaw,-.16);
      for(const h of [100,1500,4500,7500,11000])await frame(h,0,-.29,-.075);
      await frame(3000,0,.55,.04,2);
      await frame(4500,350000);
      for(const h of [8000,14500,25000,42000,58000])await frame(h,10000,.55,1.35);
      if(descentLabel==='verified'){
        // Compare the cloud layers in isolation so neither land nor engine
        // effects can hide discontinuities at a height or quality transition.
        report.continuity=await run(`
          const w=s.landscape.weather,gl=s.renderer.getContext();
          const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
          const snapshot=(h,x,q=0)=>{
            const a=x/RocketParts.R,r=RocketParts.R+h;
            f.state=[r*Math.cos(a),r*Math.sin(a),0,400,0,0];
            f.orbit=RocketOrbit.elements(f.state);s.quality=q;s.pitch=.14;s.yaw=.55;c.emit();s.draw();
            const other=s.scene.children.filter(o=>o.visible&&o!==w&&o!==s.clouds);
            try{
              other.forEach(o=>o.visible=false);
              s.renderer.setClearColor(0);
              s.renderer.render(s.scene,s.camera);
              const p=new Uint8Array(width*height*4);
              gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,p);
              return p;
            }finally{other.forEach(o=>o.visible=true);s.renderer.setClearColor('#dbece2');}
          };
          function diff(a,b){
            let changed=0,lit=0;
            for(let i=0;i<a.length;i+=4){
              if(a[i+2]>40)lit++;
              if(Math.abs(a[i+2]-b[i+2])>25)changed++;
            }
            return {lit,changed};
          }
          const first=snapshot(4500,0),quality=diff(first,snapshot(4500,0,2));
          const edge=RocketParts.R*Math.PI/1800;
          const column=diff(snapshot(4500,edge-.5),snapshot(4500,edge+.5));
          const steps=[1400,4500,10830,11500,17000,31000,58000].map(h=>
            ({h,...diff(snapshot(h-1,0),snapshot(h+1,0))}));
          const back=diff(first,snapshot(4500,0));
          const profiles=new Set();
          for(let i=0;i<w.count;i++)profiles.add(w.geometry.attributes.profile.getX(i));
          return {quality,column,steps,back,profiles:profiles.size,width,height};
        `);
        const {quality,column,back,steps,profiles,width:w,height:h}=report.continuity;
        assert(profiles>=10&&quality.lit>1000);
        assert.equal(quality.changed,0);
        assert.equal(back.changed,0);
        assert([column,...steps].every(s=>s.changed<w*h*.005),JSON.stringify(report.continuity));
      }
      assert.deepEqual(errors,[]);break;
    }
    if(distant){
      const capsule=M.change(T.reachOrbit(),{type:'capsule-separate'});
      await run('c.state='+JSON.stringify(capsule)+';app.view("follow",true);c.emit();');
      for(const [km,zoom] of [[15019,1],[15019,1.38],[15019,1.8],[15019,1.15],[32000,.9],[80000,1],[385000,1]]){
        const {image,...stats}=await run(`
          const a=.47,x=Math.cos(a),y=Math.sin(a),r=RocketParts.R+${km}*1000;
          f.state=[r*x,r*y,0,672.4*x-228.8*y,672.4*y+228.8*x,0];f.t=4623.2;f.attitude=a;
          f.upperStage.status="escaped";f.upperStage.controls.lit=false;f.orbit=RocketOrbit.elements(f.state);
          c.emit();s.pitch=1.45;s.zoom=${zoom};s.orbitOrientation=null;s.followFrame=null;s.draw();
          const renderer=s.renderer,cam=s.camera,gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
          const image=renderer.domElement.toDataURL('image/png'),near=cam.near,far=cam.far;
          const other=s.scene.children.filter(o=>o!==s.earth&&o.visible);
          const read=()=>{
            renderer.render(s.scene,cam);
            const pixels=new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            return pixels;
          };
          try{
            other.forEach(o=>o.visible=false);
            renderer.setClearColor(0xff00ff);
            const test=read();
            cam.near=10;cam.updateProjectionMatrix();
            const reference=read();
            let holes=0,covered=0;
            for(let i=0;i<test.length;i+=4){
              if(reference[i]===255&&reference[i+1]===0&&reference[i+2]===255)continue;
              covered++;
              if(test[i]===255&&test[i+1]===0&&test[i+2]===255)holes++;
            }
            return {image,near,far,covered,holes};
          }finally{
            other.forEach(o=>o.visible=true);renderer.setClearColor('#dbece2');
            cam.near=near;cam.updateProjectionMatrix();
          }`);
        console.log({km,zoom,...stats});
        report.samples.push({km,zoom,...stats});
        fs.writeFileSync(path.join(dir,'distant-'+descentLabel+'-'+km+'-'+zoom+'.png'),Buffer.from(image.split(',')[1],'base64'));
      }
      if(descentLabel==='verified')assert(report.samples.every(x=>x.covered>100&&x.holes===0));
      assert.deepEqual(errors,[]);break;
    }
    if(descent){
      const capture=async(name)=>{
        const {image,...stats}=await run(`
          s.draw();
          const d=s.diagnostics(),ground=s.moonGround;
          const moon=f.moon?.surface;
          let cast=null,down=null;
          if(moon&&ground?.visible){
            // Measure sunlit ground away from the lander and its exhaust.
            const canvas=document.createElement('canvas');
            canvas.width=96;canvas.height=128;
            const ctx=canvas.getContext('2d');
            ctx.drawImage(s.renderer.domElement,0,0,96,128);
            const pixels=ctx.getImageData(0,0,20,128).data;
            cast=0;
            for(let i=0;i<pixels.length;i+=4)cast+=(pixels[i]-pixels[i+2])/(20*128);
            const axis=s.velocityArrow.position.clone().set(0,1,0).applyQuaternion(s.velocityArrow.quaternion);
            down=s.velocityArrow.visible?axis.dot(s.moonGlobe.position.clone().normalize()):null;
          }
          return {height:f.moon?.surface?.height??RocketSurface.clearance(f.state),t:f.t,
            local:!!ground?.visible,vertices:ground?.userData.relief?.vertices,draws:d.drawCalls,cast,down,
            triangles:d.triangles,programs:d.programs,image:s.renderer.domElement.toDataURL('image/png')};
        `);
        console.log(name,stats.height.toFixed(1));
        report.samples.push({name,...stats});
        fs.writeFileSync(path.join(dir,'descent-'+descentLabel+'-'+name+'.png'),Buffer.from(image.split(',')[1],'base64'));
      };
      await run('const play=c.play;c.play=function(){c.play=play;play.call(c);c.pause();};');
      await click('#lunarOrbitStart');
      await check('!!window.__rocketApp.getState().flight?.lunar','moon');
      await run('app.view("follow",true);s.pitch=.65;s.draw();');
      await check('window.__rocketApp.getScene().moonGlobe?.userData.detailBlend.value===1','moon image');
      await capture('orbit');
      await run('if(!c.command({type:"moon-auto-land"}))throw Error("auto")');
      for(const h of [50000,20000,8100,7900,4300,4000,2200,1990,1790,1200,650,300,150,80,25,4,0]){
        const outcome=await run(`const render=c.render,stop=${h};
          try{
            c.render=()=>{};c.play();
            for(let i=0;c.running&&i<24000&&(!stop||f.moon.surface.height>stop);i++)RocketRuntime.advanceFrame(c,.1,10000);
            c.pause();
          }finally{c.render=render;c.emit();}
          s.pitch=.65;return f.lunar.outcome;`);
        await capture('moon-'+h);
        if(h===150){
          if(descentLabel==='verified'){
            // Check the projected mesh including all joins between resolution levels.
            const worst=await run(`
              const g=s.moonGround.geometry,p=g.attributes.position,index=g.index.array;
              const length=(a,b)=>Math.hypot(p.getX(a)-p.getX(b),p.getZ(a)-p.getZ(b));
              let max=0;
              for(let i=0;i<index.length;i+=3){
                const a=index[i],b=index[i+1],c=index[i+2];
                const area=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
                if(area<=0)throw Error('Invalid lunar terrain triangle '+i/3);
                max=Math.max(max,Math.max(length(a,b),length(b,c),length(c,a))**2/area);
              }
              return max;`);
            assert(worst<6,'Stretched lunar terrain cells: '+worst);
            report.maxAspect=worst;
          }
          await run("s.setCameraLock('moon');s.draw()");
          await capture('locked-150');
          await run("s.setCameraLock(null);s.pitch=.31;s.draw()");
          await capture('shallow-150');
          await run('s.pitch=.65;s.draw()');
        }
        if(descentLabel==='verified'&&h===150){
          const hud=()=>run(`const text=id=>document.getElementById(id).textContent;
            return {hint:text('flightHint'),phase:text('lunarLandingStatus'),vertical:text('verticalSpeedValue'),
              body:text('flightState'),time:f.t};`);
          const before=await hud();
          assert.equal(before.hint,before.phase);
          assert(before.body.startsWith('登月艙')&&Number(before.vertical)<0);
          assert.equal(await run('return document.getElementById("periapsisValue").textContent'),'月面以下');
          for(const [w,h] of [[320,568],[320,500],[844,390],[width,height]]){
            await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:2,mobile:true});
            await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
            assert.deepEqual(await hud(),before,'Paused lunar HUD changed on resize');
            assert(await run('const title=document.querySelector("header h1").getBoundingClientRect(),body=document.getElementById("bodySelect").getBoundingClientRect();return title.bottom<=body.top||title.right<=body.left;'),'Title overlaps body selection');
          }
          report.descentHud=before;
        }
        if(descentLabel==='verified'&&!h){
          assert(await run(`const el=id=>document.getElementById(id);
            return el('periapsisValue').textContent==='已着陸'&&el('apoapsisValue').textContent==='—'&&
              el('orbitReadout').hidden&&el('lunarLandingTelemetry').textContent.startsWith('接地一刻')&&
              Number(el('verticalSpeedValue').textContent)===0;`),'Landed HUD should distinguish current motion from touchdown');
        }
        if(!h)assert.equal(outcome,'moon-landed');
      }
      if(descentLabel==='verified'){
        const samples=report.samples.filter(row=>row.name.startsWith('moon-'));
        const above=samples.find(row=>row.name==='moon-1990'),below=samples.find(row=>row.name==='moon-1790');
        assert(above.height>1800&&below.height<1800&&above.local&&below.local);
        const approach=samples.find(row=>row.name==='moon-150');
        assert(approach.down>.99,'Velocity arrow should point toward the Moon during vertical descent');
        assert.equal(samples.at(-1).down,null,'Landed vehicle should have no velocity arrow');
        assert(Math.abs(above.cast-approach.cast)<12,'Large change in lunar colour during descent');
        assert(samples.filter(row=>row.local).every(row=>row.vertices<40000));
        assert(report.samples.find(row=>row.name==='locked-150').triangles<100000);
      }
      await click('#returnWorkshop');await click('#padPreview');
      for(const [name,x] of [['land',2900],['sea',-50000]]){
        for(const h of [2450,1800,610,590,150,25,4]){
          await run(`const a=${x}/RocketParts.R,r=RocketParts.R+${h}+RocketSurface.height([Math.cos(a),Math.sin(a),0]);
            f.state=[r*Math.cos(a),r*Math.sin(a),0,-5,0,0];f.status="flying";c.state.phase="coast";f.orbit=RocketOrbit.elements(f.state);
            c.emit();s.pitch=.65;`);
          await capture(name+'-'+h);
        }
      }
      assert.deepEqual(errors,[]);break;
    }
    if(movie){
      await click('#padPreview');await run('app.command({type:"ignite"});c.pause();');
      const frames=[];
      async function record(name,count,at){
        let previous=0;
        for(let i=0;i<count;i++){
          const t=at(i/(count-1)),dt=t-previous;
          const frame=await run(`
            if(f.status!=='landed'){c.running=true;c.tick(${dt},20000);c.running=false;c.emit();}
            // Sample the visual clock at playback speed, even when the
            // physical simulation has finished and the capsule is afloat.
            s.earth.material.uniforms.uSurfaceTime.value=${i/16};
            if(s.rocket.userData.landingMotion)s.rocket.userData.landingMotion.age=Math.max(0,${t}-f.t);
            s.draw();
            return {height:RocketSurface.clearance(f.state),t:f.t,status:f.status,image:s.renderer.domElement.toDataURL("image/jpeg",.93)};`);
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
      await record('splashdown',160,k=>{
        const t=159*k/16;
        return .01+t+80.5*(1-Math.max(0,1-t/4)**2);
      });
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
    if(width===320){
      const dialFits=await run(`
        const dial=document.getElementById('pitchDial'),panel=document.getElementById('controlPanel');
        dial.scrollIntoView({block:'nearest'});
        const r=dial.getBoundingClientRect(),bounds=panel.getBoundingClientRect();
        panel.scrollTop=0;
        return r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1;`);
      assert(dialFits,'The whole angle dial must fit in the control panel');
    }
    if(width===390){
      // A moving follow camera and launching tower arm used to each render
      // the whole scene, on top of the HUD's own refresh.
      const draws=await run(`
        const frame=s.followFrame,distance=frame.distance,clock=s.effectClock;
        const started=s.launchStarted,age=s.launchArmAge,running=s.data.running;
        try{
          s.launchStarted=s.data.running=true;s.launchArmAge=0;s.effectClock=1000;
          frame.distance*=1.2;
          const initial=s.renderCount;
          s.animateEffects(1016);
          const standalone=s.renderCount-initial;
          const changed=s.animateEffects(1032,false);
          return {standalone,deferred:s.renderCount-initial-standalone,changed,moving:s.launchArmAge>0};
        }finally{
          frame.distance=distance;s.effectClock=clock;s.launchStarted=started;
          s.launchArmAge=age;s.data.running=running;s.draw();
        }`);
      assert.deepEqual(draws,{standalone:1,deferred:0,changed:true,moving:true});
      report.effectDraws=draws;
    }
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
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const click=async selector=>{
    if(await ev('document.querySelector('+JSON.stringify(selector)+')?.closest("#moreMissions")?.hidden===true')){
      await click('#practiceMenu');
      await check('!document.getElementById("moreMissions").hidden','mission menu');
    }
    const p=await H.controlPoint(cdp,selector);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
    if(selector==='#pTape'){
      await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,x:p.x+3,id:1}]});
    }
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  if(!movie&&!descent&&!distant&&!clouds&&!ocean)for(const name of departure?[probe?'solar-probe':'solar-departure']:process.argv.includes('--service')?Service.cases:[...Service.cases,...Approach.cases]){
    console.log('Site',name);
    await send('Page.navigate',{url:'about:blank'});await H.delay(100);
    const url=remote?new URL('rocket-side-booster-lab/',remote).href:'http://127.0.0.1:'+server.address().port+'/index.html';
    await send('Page.navigate',{url});
    await check('!!window.__rocketApp?.getScene()?.flightReady','ready');
    await (Approach.cases.includes(name)?Approach:Service).run(name,{click,call:code=>ev('(()=>{const app=window.__rocketApp;'+code+'})()'),shot,wait:H.waitForCondition,label:remote?'pages':'site',
      resize:async(width,height)=>{
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<960});
        await ev('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      }});
    assert.deepEqual(errors,[]);
  }
  report.completed=true;
 }finally{
   console.log(report.errors.slice(0,2).map(x=>x.slice(0,650)));
   const mode=ocean?'ocean':clouds?'clouds':distant?'distant':descent?'descent':null;
   fs.writeFileSync(path.join(dir,probe?(remote?'probe-pages-report.json':'probe-report.json'):departure?(remote?'departure-pages-report.json':'departure-report.json'):remote?'service-pages-report.json':process.argv.includes('--service')?'service-report.json':mode?mode+'-'+descentLabel+'.json':movie?'world-movie-report.json':'world-report.json'),JSON.stringify(report,null,2));
   await H.stopChrome(chrome,cdp);cdp?.close();await H.closeServer(server);
   fs.rmSync(H.validateOwnedDirectory(owned,fs.realpathSync(tmp),/^world-profile-[A-Za-z0-9]+$/,'world'),{recursive:true,maxRetries:5});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
