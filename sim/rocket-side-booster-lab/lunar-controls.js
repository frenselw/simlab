const ephemerisFile=new URL('./assets/lunar-ephemeris.bin.gz',import.meta.url);
const transferHint='示範火箭飛掠月球後返回地球，開傘降落。';
const landingHint='示範火箭自動升空，環月後可選自動或手動登月。';
const orbitHint='從環月軌道開始，可觀察月球或立即選擇登月方式。';
const landingPhases={deorbit:'自動離軌',coast:'滑向月面',brake:'主引擎制動',descent:'自動下降',
  survey:'懸停勘察落點',translate:'側向 RCS 避開隕石坑或斜坡',final:'垂直下降着陸'};
const outcomes={flyby:'已完成月球飛掠','lunar-pass':'已掠過月球，最近高度超出目標範圍',
  'moon-impact':'撞擊月球','earth-impact':'撞擊地球',
  'ephemeris-end':'已到達日月星曆終點',landed:'已安全降落','destroyed':'隔熱防護耗盡'};

export function installLunarControls(d,{controller,launchAllowed,command,setView,fmt,openProbe,toast,closeMissions}){
  const L=()=>window.RocketLunar;
  let loading=null,failure=null;
  function cancelPreparation(){
    if(!loading||loading.committing)return;
    loading.abort.abort();
    loading=null;
    d.deepMission.disabled=d.startDeep.disabled=d.launchDeep.disabled=d.deepSize.disabled=false;
    d.quickStatus.hidden=d.cancelMission.hidden=true;
    controller.emit();
  }
  d.cancelMission.onclick=()=>{
    cancelPreparation();
    d.practiceMenu.focus({preventScroll:true});
  };
  let editSerial=0;
  const invalidate=event=>{
    if(event.target.closest('#partsGrid,#partTools,#rocketGrip,#clearCraft,.assembly-slot,#cameraSurface'))editSerial++;
  };
  d.app.addEventListener('pointerdown',invalidate,true);
  d.app.addEventListener('keydown',invalidate,true);
  const values=input=>input.valueAsNumber;
  async function loadModules(){
    await import('./celestial.js');
    await import('./lunar-flight.js');
  }
  d.deepMission.onclick=()=>{
    closeMissions();
    d.practiceMenu.focus({preventScroll:true});
    d.deepError.hidden=true;d.deepOptions.showModal();
  };
  d.deepOptions.onclose=()=>{if(!d.deepOptions.open&&loading?.service)cancelPreparation();};
  let deepVariant='standard';
  d.deepSize.onclick=e=>{
    const button=e.target.closest('[data-module]');
    if(!button||d.deepSize.disabled)return;
    deepVariant=button.dataset.module;
    for(const b of d.deepSize.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));
  };
  d.startDeep.onclick=()=>prepare('lunar-orbit-start',deepVariant);
  d.launchDeep.onclick=()=>prepare('lunar-landing-launch',deepVariant);
  let guide;
  d.probeMission.onclick=()=>prepare('probe');
  d.departureMission.onclick=()=>prepare('lunar-orbit-start',undefined,true);
  async function prepare(type,service,departure=false){
    const loadout=type==='lunar-loadout',groundReturn=type==='lunar-return-launch',returning=type==='lunar-return';
    const lunarLanding=type==='lunar-landing-launch';
    const orbit=type==='lunar-orbit-start';
    if(loading||(!loadout&&!launchAllowed()))return;
    if(type==='launch-lunar'&&!L()?.compatible(controller.state.craft))return;
    const origin=controller.state,serial=editSerial,probe=type==='probe',design=probe&&JSON.stringify(origin.craft);
    const request={abort:new AbortController(),service};
    const current=()=>loading===request&&controller.state===origin&&editSerial===serial;
    loading=request;d.deepMission.disabled=true;
    if(service){d.startDeep.disabled=d.launchDeep.disabled=d.deepSize.disabled=true;d.deepError.hidden=false;d.deepError.textContent='正在準備服務艙及星曆…';}
    failure=null;
    const quick=!service&&(groundReturn||orbit||probe||lunarLanding);
    d.quickStatus.hidden=d.cancelMission.hidden=!quick;
    d.quickStatus.textContent=probe?'正在準備探測器…':orbit?'正在準備環月軌道…':lunarLanding?'正在準備登月航線…':'正在準備自由返回航線…';
    if(lunarLanding)d.lunarLandingHint.textContent='正在準備登月航線…';
    if(orbit)d.lunarOrbitHint.textContent='正在準備環月軌道…';
    else if(!lunarLanding&&!probe)(groundReturn?d.lunarTransferHint:d.lunarPreparation).textContent=groundReturn||returning?'正在準備自由返回航線…':'正在準備月球飛掠…';
    d.probeMission.disabled=d.departureMission.disabled=d.lunarOrbitStart.disabled=d.lunarLandingLaunch.disabled=d.lunarReturn.disabled=d.lunarReturnShortcut.disabled=d.lunarTransfer.disabled=d.lunarLaunch.disabled=d.lunarLoadout.disabled=true;
    try{
      if(probe)await import('./celestial.js');else await loadModules();
      if(service)await import('./service-art.js');
      if(departure&&!guide){
        const {installDeparture}=await import('./departure-guide.js');
        guide=installDeparture(d,controller,command);
      }
      if(!current())return;
      if(!loadout&&!controller.lunarTable){
        const response=await fetch(ephemerisFile,{signal:request.abort.signal});
        if(!response.ok)throw Error('Geometric ephemeris unavailable');
        const bytes=await RocketSurfaceCodec.readBytes(response.body,75000);
        const raw=await RocketSurfaceCodec.gunzip(bytes,RocketCelestial.PACKED_BYTES,true);
        if(!current())return;
        controller.lunarTable=RocketCelestial.ephemeris(raw.buffer);
        controller.lunarBytes=raw;
      }
      if(!current())return;
      if(probe){
        const {mountProbe}=await import('./probe-ui.js');
        if(current()&&!d.deepOptions.open&&origin.phase==='workshop'&&JSON.stringify(origin.craft)===design&&launchAllowed()){
          request.committing=true;
          openProbe(mountProbe);
        }
        return;
      }
      if(service&&lunarLanding){
        d.deepError.textContent='正在載入發射場，首次顯示可能需時。';
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(!current()||!d.deepOptions.open)return;
      }
      if(!current()||service&&!d.deepOptions.open||!loadout&&!launchAllowed())return;
      request.committing=true;
      if(!command({type,service,departure}))throw Error('Lunar entry unavailable');
      if(!loadout){
        d.lunarMessage.textContent='';
        d.lunarTiming.open=false;
        if(service)d.deepOptions.close();
        setView(!service&&(orbit||returning)?'orbit':'follow',true);
        if(orbit&&!service&&!departure||returning||groundReturn&&command({type:'ignite'}))controller.play();
      }
    }catch(_){if(current())failure=type;}
    finally{
      if(loading!==request)return;
      loading=null;d.deepMission.disabled=false;d.cancelMission.hidden=true;
      if(service){
        d.startDeep.disabled=d.launchDeep.disabled=d.deepSize.disabled=false;
        d.deepError.textContent='未能載入，請重試。';
      }
      d.quickStatus.hidden=!failure||!quick;
      if(!d.quickStatus.hidden)d.quickStatus.textContent='航線未能載入，請重試。';
      controller.emit();
    }
  }
  d.lunarLandingLaunch.addEventListener('click',()=>prepare('lunar-landing-launch'));
  d.lunarOrbitStart.addEventListener('click',()=>prepare('lunar-orbit-start'));
  d.interruptLanding.addEventListener('click',()=>{
    if(command({type:'moon-interrupt'}))controller.pause();
  });
  d.resumeLanding.addEventListener('click',()=>{
    if(command({type:'moon-resume'}))controller.play();
  });
  d.lunarTakeover.addEventListener('click',()=>{if(command({type:'moon-takeover'}))controller.state.flight.service||controller.state.flight.departure?controller.pause():controller.play();});
  let checking=null;
  function cancelCheck(){
    if(!checking)return;
    checking=null;
    d.lunarAutoLand.textContent=controller.state.flight?.service?'分離並自動登月':'自動登月';
  }
  // No modal while the orbit preview runs. A new pilot action supersedes it.
  for(const type of ['pointerdown','click','keydown'])d.app.addEventListener(type,e=>{
    if(checking&&(e.key==='Escape'||!d.lunarAutoLand.contains(e.target)))cancelCheck();
  },true);
  window.addEventListener('blur',cancelCheck);
  document.addEventListener('visibilitychange',cancelCheck);
  d.lunarAutoLand.addEventListener('click',()=>{
    if(checking){cancelCheck();return;}
    if(!launchAllowed())return;
    const f=controller.state.flight;
    if(!f?.craft.service){if(command({type:'moon-auto-land'}))controller.play();return;}
    if(controller.running)controller.pause();
    const job=L().preflight(f,controller.lunarTable);
    checking={job,f,time:f.t,service:f.service,handoff:f.lunar.handoff};
    d.lunarAutoLand.textContent='取消檢查';
    const run=()=>{
      if(checking?.job!==job)return;
      if(!launchAllowed()||controller.state.flight!==f||controller.running||f.t!==checking.time||
        f.service!==checking.service||f.lunar.handoff!==checking.handoff||document.hidden)return cancelCheck();
      const deadline=performance.now()+2;
      let result;
      do{result=job.next();}while(!result.done&&performance.now()<deadline);
      if(!result.done){requestAnimationFrame(run);return;}
      cancelCheck();
      if(result.value){toast(result.value);return;}
      command({type:'service-land'});
    };
    requestAnimationFrame(run);
  });
  d.landingBrake.onclick=()=>command({type:'moon-brake'});
  d.landingUpright.onclick=()=>command({type:'control',key:'mode',value:'radial-out'});
  d.lunarOrientation.addEventListener('click',event=>{
    const button=event.target.closest('[data-moon-mode]');
    if(button)command({type:'control',key:'mode',value:button.dataset.moonMode});
  });
  d.lunarReturn.addEventListener('click',()=>prepare('lunar-return-launch'));
  d.lunarReturnShortcut.addEventListener('click',()=>prepare('lunar-return'));
  d.lunarTransfer.addEventListener('click',()=>prepare('lunar-transfer'));
  d.lunarLoadout.addEventListener('click',()=>{
    if(!d.clearCraft.disabled&&!window.confirm('用月球飛掠示範火箭取代現有設計？'))return;
    prepare('lunar-loadout');
  });
  d.lunarLaunch.addEventListener('click',()=>prepare('launch-lunar'));
  // A manually assembled matching rocket can open the lunar tools without replacing it.
  d.lunarSetup.addEventListener('toggle',async()=>{
    if(!d.lunarSetup.open)return;
    d.lunarSetup.scrollIntoView({block:'nearest'});
    if(L()||loading)return;
    try{
      await loadModules();
      controller.emit();
    }catch(_){failure='lunar-loadout';controller.emit();}
  });
  d.lunarManual.addEventListener('click',()=>command({type:'manual'}));
  d.lunarBearing.addEventListener('change',()=>{
    if(d.lunarBearing.reportValidity())command({type:'control',key:'bearing',value:values(d.lunarBearing)});
  });
  d.lunarCutoffForm.addEventListener('submit',event=>{
    event.preventDefault();
    const ok=command({type:'lunar-cutoff',value:values(d.lunarCutoffAt)});
    d.lunarMessage.textContent=ok?'已預約關機。':'請輸入未來的關機時間，並確認引擎正在燃燒。';
  });
  d.lunarCorrectionForm.addEventListener('submit',event=>{
    event.preventDefault();
    const ok=command({type:'lunar-correction',start:values(d.lunarBurnAt),
      duration:values(d.lunarBurnDuration),throttle:values(d.lunarBurnThrottle)/100,direction:d.lunarBurnDirection.querySelector(':checked').value});
    d.lunarMessage.textContent=ok?'已預約修正。':'請預留至少 17 秒轉向時間，並確認餘油足夠。';
  });
  d.lunarCancel.addEventListener('click',()=>{
    if(command({type:'lunar-cancel'}))d.lunarMessage.textContent='已取消預約。';
  });
  function render(forecast){
    const s=controller.state,f=s.flight,l=f?.lunar;
    if(checking&&(!launchAllowed()||f!==checking.f||controller.running||f.service!==checking.service||l.handoff!==checking.handoff))cancelCheck();
    if(guide)guide(f);
    if(s.phase==='workshop'&&!loading){
      const ready=L()?.compatible(s.craft);
      d.lunarReturn.disabled=d.lunarReturnShortcut.disabled=d.lunarTransfer.disabled=!launchAllowed();
      d.probeMission.disabled=d.departureMission.disabled=d.lunarOrbitStart.disabled=d.lunarLandingLaunch.disabled=!launchAllowed();
      d.lunarLandingHint.textContent=failure==='lunar-landing-launch'?'未能準備登月航線。請重試。':landingHint;
      d.lunarOrbitHint.textContent=failure==='lunar-orbit-start'?'未能準備環月軌道。請重試。':orbitHint;
      d.lunarTransferHint.textContent=failure==='lunar-return-launch'?'未能準備自由返回航線。請重試。':transferHint;
      d.lunarLoadout.disabled=false;
      d.lunarLaunch.disabled=!ready||!launchAllowed();
      d.lunarPreparation.textContent=failure==='lunar-return'?'未能準備自由返回航線。請重試。':
        failure&&!['probe','lunar-return-launch','lunar-orbit-start','lunar-landing-launch'].includes(failure)?'未能準備月球飛掠。請重試。':ready?'示範火箭已就緒。':'可自行組裝，或載入示範火箭。';
    }
    d.lunarPanel.hidden=!l||Boolean(l.landingMission);
    d.lunarMilestone.hidden=!l?.freeReturn&&!l?.landingMission;
    d.lunarLandingControls.hidden=!l?.landingMission;
    d.lunarReadout.hidden=Boolean(l?.landingMission);
    d.lunarTiming.hidden=Boolean(l?.landingMission);
    d.app.classList.toggle('lunar-flight',Boolean(l));
    const nearMoon=l?.landingMission&&f.moon.height<20000000;
    const label=nearMoon?(f.moon.surface?'相對月面速率':'相對月球速率'):l?.air?'相對大氣速率':l?'地心慣性速率':'總速率';
    if(d.totalSpeedLabel.textContent!==label)d.totalSpeedLabel.textContent=label;
    const apsides=nearMoon?['近月點','遠月點']:['近地點','遠地點'];
    for(const [element,value] of [[d.periapsisLabel,apsides[0]],[d.apoapsisLabel,apsides[1]]]){
      if(element.textContent!==value)element.textContent=value;
    }
    for(const value of [d.periapsisValue,d.apoapsisValue]){
      value.title=d.orbitReadout.hidden?'':nearMoon?'按目前月心狀態估算的瞬時二體軌道數值':l?'按目前地心狀態估算的瞬時二體軌道數值':'';
    }
    if(!l)return;
    if(l.landingMission){
      const ready=l.handoff==='ready',manual=l.handoff==='manual',ended=s.phase==='ended';
      const distance=height=>height>=1000?fmt(height/1000,1)+' km':fmt(height,1)+' m';
      const status={
        'moon-landed':'已安全着陸月面','moon-hard-landing':'月面硬着陸','moon-impact':f.service?'服務艙未分離，撞擊月面':'撞擊月球',
        'earth-impact':'撞擊地球','service-return':'抵達地球大氣層，本任務未模擬再入','moon-orbit-failed':'未能確認穩定環月，控制仍鎖定',
        'ephemeris-end':'已到達日月星曆終點'
      }[l.outcome]||(l.clearanceWarning?'未能確認安全軌道，已暫停，請手動接手':l.handoff==='clearing'?'分離中':manual&&f.service&&f.moon.surface?.height<5000?'請先關機並分離服務艙，才能着陸':manual&&f.service?(f.service.fuel?'服務艙推進 · 登月艙備用':'服務艙用盡，請分離後再點火'):ready?'穩定環月中 · 選擇登月方式':manual?'手動操控登月艙':
        l.handoff==='auto'?landingPhases[l.auto.phase]:
        l.capturePhase==='align'?'自動轉向':l.capturePhase==='burn'?'自動制動入軌':
        l.capturePhase==='settle'?'環月滑行及軌道核對':f.t>=l.transferCutoff?'自由返回航線 · 奔月途中':'自動發射及奔月點火');
      const surface=f.moon.surface,limits=L().LANDING_LIMITS;
      const assist=manual&&!f.service&&RocketParts.clear(f)&&!ended&&surface.height<=L().approachHeight;
      d.landingUpright.hidden=d.landingBrake.hidden=!assist;
      d.landingUpright.setAttribute('aria-pressed',String(f.controls.mode==='radial-out'));
      d.landingBrake.setAttribute('aria-pressed',String(!!l.braking));
      d.landingBrake.disabled=f.capsule.fuel<=1e-8;
      d.landingBrake.textContent=d.landingBrake.disabled?'燃料耗盡':l.braking?'制動中':'水平制動';
      d.resumeLanding.textContent=assist?'恢復自動':'恢復自動登月';
      const thresholds=i=>'下降 '+limits.vertical[i]+' m/s、水平 '+limits.horizontal[i]+' m/s、傾角 '+limits.tilt[i]+'°、坡度 '+limits.slope[i]+'°';
      d.landingAdvice.textContent='安全上限為'+thresholds(0)+'。硬着陸上限為'+thresholds(1)+'。'+
        (ended?'':'最後 1 km 可選垂直向上及水平制動。制動會消耗燃料，請自行控制油門。近景箭嘴指示橫移方向。');
      d.lunarMilestone.textContent=status;
      if(d.lunarLandingStatus.textContent!==status)d.lunarLandingStatus.textContent=status;
      const readout=f.moon.surface?
        (l.touchdown?'接地一刻':'離月面 '+distance(f.moon.surface.height))+' · 垂直速度 '+fmt(f.moon.surface.vertical,1)+' m/s · 橫移 '+fmt(f.moon.surface.horizontal,1)+' m/s · 傾角 '+fmt(f.moon.surface.tilt,1)+'° · 坡度 '+fmt(f.moon.surface.slope,1)+'°'+(f.service?'':' · 餘油 '+fmt(f.capsule.fuel,1)+' kg'):
        '距月面 '+fmt(f.moon.height/1000,0)+' km';
      const offset=l.auto?.phase==='translate'?' · 距落點 '+distance(l.auto.offset):'';
      d.lunarLandingTelemetry.textContent=(f.service?'服務艙 '+fmt(f.service.fuel,1)+' kg · 登月艙 '+fmt(f.capsule.fuel,1)+' kg · ':'')+readout+offset;
      d.lunarTakeover.hidden=!ready||ended;
      d.lunarTakeover.textContent=f.departure&&ready?(f.departure.stage==='window'?'接手登月艙':'立即接手'):f.service?'接手飛行':'接手登月艙';
      d.lunarAutoLand.hidden=ended||!ready&&!(manual&&f.craft.service&&!l.auto&&!f.controls.lit&&!l.braking&&RocketParts.clear(f)&&f.moon.bound&&f.moon.hp>=80000&&f.moon.ha<=120000&&f.capsule.fuel>=250);
      d.lunarAutoLand.textContent=checking?'取消檢查':f.service?'分離並自動登月':'自動登月';
      if(f.departure&&ready&&!ended){
        d.lunarLandingStatus.textContent=f.departure.message;
        d.lunarAutoLand.textContent='自動登月';
      }
      d.interruptLanding.hidden=ended||l.handoff!=='auto';
      d.resumeLanding.hidden=ended||!manual||!l.auto||l.auto.phase==='no-site'||f.capsule.fuel<=0;
      d.lunarOrientation.hidden=!manual||ended;
      for(const button of d.lunarOrientation.querySelectorAll('button'))button.setAttribute('aria-pressed',String(f.controls.mode===button.dataset.moonMode));
      d.lunarManual.hidden=d.lunarBearingRow.hidden=d.lunarForecast.hidden=true;
      d.chuteArm.hidden=d.recoveryControls.hidden=d.reentryGauge.hidden=true;
      d.bodySelect.disabled=true;
      if(!manual||!f.service)d.separateButton.disabled=true;
      if(!manual)d.igniteButton.disabled=true;
      d.flightHint.textContent=manual&&!ended?
        f.service?status:l.auto?.phase==='no-site'?'附近未找到安全落點。登月艙正維持推力，請手動選擇落點。':'離軌時選月球逆行並點火。接近月面時，調姿和油門以降低下降及橫移速度。':status;
      d.orbitStatus.textContent=status;
      return;
    }
    const ended=s.phase==='ended',locked=L().guidanceLocked(f),m=l.maneuver;
    const latest=(Math.floor(L().flightLimit(f)*100)/100).toFixed(2);
    for(const input of [d.lunarCutoffAt,d.lunarBurnAt,d.lunarBurnDuration])if(input.max!==latest)input.max=latest;
    const lastCorrection=l.events.findLast(event=>event.type==='correction-stop');
    const distance=fmt(Math.max(0,f.moon.height)/1000,0)+' km';
    const entryPhase={'stowed':'再入大氣層','drogue-opening':'張開減速傘',drogue:'減速傘下降',
      'main-opening':'張開主降落傘',main:'主傘下降'}[f.capsule.chute.phase];
    const coast=l.returning?(f.orbit.radial<0?'接近地球':'飛掠後滑行'):'自由返回 · 奔月途中';
    const ascent=l.groundReturn&&locked?(f.status==='pad'?'發射準備':f.capsule.detached?'奔月點火程序':f.separated?'上級推進':'發射升空'):null;
    const landing=l.outcome==='landed'&&l.landing;
    const phase=landing?(landing.water?'已安全濺落':'已安全降落陸地'):
      outcomes[l.outcome]||(l.entry?entryPhase:ascent||(l.manual?'手動飛行':l.freeReturn?coast:locked?'示範引導中':'三維飛行'));
    if(l.freeReturn)d.lunarMilestone.textContent=l.outcome||l.entry||l.returning||ascent?phase:f.moon.height<=80000000?'距月面 '+distance:phase;
    d.lunarReadout.textContent=phase+' · 距月面 '+distance+
      ' · 月球相對速率 '+fmt(f.moon.speed/1000,2)+' km/s'+
      (l.closest?.height<=80000000?' · 最近 '+fmt(l.closest.height/1000,1)+' km · T+'+fmt(l.closest.t/86400,2)+' 日 · '+fmt(l.closest.speed/1000,2)+' km/s':'')+
      (f.capsule.detached?' · 太空艙 '+fmt(f.capsule.fuel,2)+' kg':'');
    const estimates=[];
    if(forecast?.closest?.height<=80000000)estimates.push('預計最近月面 '+fmt(forecast.closest.height/1000,1)+' km · T+'+fmt(forecast.closest.t/86400,2)+' 日');
    if(forecast?.entry)estimates.push('預計返抵大氣層 T+'+fmt(forecast.entry.t/86400,2)+' 日');
    d.lunarForecast.hidden=ended||Boolean(l.entry)||f.controls.lit||RocketParts.burning(f)||locked||f.orbit.height<120000;
    d.lunarForecast.textContent=estimates.length?estimates.join('；')+'（關機滑行）':forecast?'預測範圍內暫無近月或再入事件。':'正在預測關機後路徑…';
    d.lunarManual.hidden=ended||!L().canTakeOver(f);
    d.lunarBearingRow.hidden=locked||ended||Boolean(l.entry);
    if(document.activeElement!==d.lunarBearing)d.lunarBearing.value=l.bearing.toFixed(2);
    d.lunarCutoffButton.disabled=ended||locked||!f.controls.lit||Boolean(m);
    d.lunarCorrectionButton.disabled=ended||locked||!f.capsule.detached||f.controls.lit||Boolean(m)||Boolean(l.entry)||f.orbit.height<120000;
    d.lunarCancel.hidden=l.cutoff===null&&(!m||m.active);
    d.lunarSchedule.textContent=m?(m.active?'修正點火中':m.aligning?'轉向中':'已預約修正')+
        ' · T+'+fmt(m.start,2)+'–'+fmt(m.end,2)+' s':
      l.cutoff!==null?'已預約關機 · T+'+fmt(l.cutoff,2)+' s':
      locked?'示範奔月關機 · T+'+fmt(l.transferCutoff,2)+' s':
      lastCorrection?'已修正 · 推進劑用量 '+fmt(lastCorrection.used,4)+' kg':'';
    d.chuteArm.hidden=true;
    d.recoveryControls.hidden=true;
    d.reentryGauge.hidden=!l.thermal||f.capsule.chute.phase!=='stowed'||l.thermal.flux<.0001||ended;
    if(!d.reentryGauge.hidden){
      d.reentryGauge.classList.toggle('warning',!l.thermal.protected);
      d.heatReadout.textContent='隔熱防護 '+fmt((1-f.capsule.heat)*100,0)+'%';
      d.heatTarget.textContent='隔熱盾迎風';
    }
    d.separationReadout.hidden=true;
    d.bodySelect.disabled=true;
    d.separateButton.disabled ||= locked;
    d.igniteButton.disabled ||= ended||Boolean(l.entry)||locked&&f.status!=='pad'&&!f.controls.lit||Boolean(m&&!m.active);
    d.orbitStatus.textContent=phase;
    const coordinate=(value,positive,negative)=>fmt(Math.abs(value),2)+'°'+(value>=0?positive:negative);
    d.flightHint.textContent=landing?phase+' · '+coordinate(landing.lat,'N','S')+' '+coordinate(landing.lon,'E','W')+
        ' · 接觸速率 '+fmt(landing.speed,1)+' m/s · 剩油 '+fmt(f.capsule.fuel,2)+' kg':
      outcomes[l.outcome]||(l.modified?'已調整示範航線。再入時自動調整隔熱盾及開傘。':l.freeReturn?'航線隨飛行速度和地月引力改變。再入時自動調整隔熱盾及開傘。':
        locked?'示範程序會自動分級、點火及精準關機。':'以發射時間 T+ 預約關機或航線修正。');
  }
  return {render,cancelPreparation};
}
