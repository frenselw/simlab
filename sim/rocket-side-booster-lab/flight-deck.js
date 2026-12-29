// A single live control surface. The simulation owns all commands and time.
export function installFlightDeck(d,api){
  const {controller,selectedFlight,flightControlAllowed,currentAngle,fmt}=api;
  const grid=d.flightControls.querySelector('.direction-grid');
  const header=d.flightDeck.parentElement;
  const actions=d.lunarAutoLand.parentElement;
  d.actionsDock.append(actions);
  d.secondaryCommand.append(d.separateButton,d.chuteArm);
  d.missionActions.append(d.bodyControl);
  d.flightPanel.before(d.flightControls);
  d.flightControls.prepend(grid);
  d.flightControls.prepend(d.departureGuide,d.actionsDock);
  const sheet=d.instruments,scroll=sheet.querySelector('.sheet-content');
  const data=d.instrumentBody,options=d.flightOptions;
  data.append(d.flightReadouts,d.flightReadoutBar,d.flightEvents,d.lunarLandingControls,d.lunarPanel,d.flightPanel,d.skyReadout);
  d.flightReadoutBar.after(d.solarDetails);
  d.playButton.before(d.toggleFlightControls);
  options.append(d.returnWorkshop,d.designStatus);
  const settings=[d.graphicsSettings,d.learningNotes];
  const settingsHome=d.graphicsSettings.parentElement;
  const showMissions=open=>{
    if(open===!d.moreMissions.hidden)return;
    d.missionBackdrop.hidden=!open;
    d.moreMissions.hidden=!open;
    d.practiceMenu.setAttribute('aria-expanded',String(open));
    d.practiceMenu.textContent=open?'收起任務 ▴':'選擇任務 ▾';
    if(open)d.moreMissions.scrollTop=0;
    else if(!controller.state?.flight)api.cancelPreparation();
  };
  d.practiceMenu.onclick=()=>showMissions(d.moreMissions.hidden);
  d.moreMissions.addEventListener('focusout',e=>{
    if(e.relatedTarget&&!d.moreMissions.contains(e.relatedTarget)&&e.relatedTarget!==d.practiceMenu)showMissions(false);
  });
  d.missionBackdrop.onclick=()=>{showMissions(false);d.practiceMenu.focus({preventScroll:true});};
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!d.moreMissions.hidden){showMissions(false);d.practiceMenu.focus()}
  });
  function showViews(open){
    if(!controller.state?.flight)open=false;
    d.viewChoices.classList.toggle('open',open);
    d.viewButton.setAttribute('aria-expanded',String(open));
    if(!open)api.closeLocks();
  }
  d.viewButton.onclick=()=>showViews(!d.viewChoices.classList.contains('open'));
  document.addEventListener('pointerdown',e=>{
    if(!d.viewChoices.contains(e.target)&&!d.viewButton.contains(e.target)&&d.viewChoices.classList.contains('open'))showViews(false);
  },true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&d.viewChoices.classList.contains('open')){
      showViews(false);d.viewButton.focus({preventScroll:true});
    }
  });
  d.viewChoices.addEventListener('click',e=>{
    if(!controller.state?.flight||!e.target.closest('button')||!d.cameraLockMenu.hidden)return;
    showViews(false);d.viewButton.focus({preventScroll:true});
  });
  let continueAfter=false,lastStop=-1;
  function openSheet(readings){
    cancelRepeat();showViews(false);api.dismissMenus();
    data.hidden=!readings;options.hidden=readings;
    d.sheetTitle.textContent=readings?(api.watching()?.name||'')+'飛行數據':'飛行選單';
    if(!sheet.open){
      continueAfter=controller.running;
      if(continueAfter)controller.pause();
      sheet.showModal();
      d.sheetClose.setAttribute('aria-label',continueAfter?'關閉並繼續飛行':'關閉');
    }
    if(continueAfter)d.sheetTitle.textContent+=' · 已暫停';
    scroll.scrollTop=0;
    d.sheetClose.focus({preventScroll:true});
  }
  function closeSheet(resume=true){
    if(!sheet.open)return;
    const restart=resume&&continueAfter;
    continueAfter=false;
    api.dismissMenus();
    sheet.close();
    if(restart&&!document.hidden&&controller.state?.flight&&controller.state.phase!=='ended')controller.play();
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)continueAfter=false});
  sheet.oncancel=e=>{e.preventDefault();closeSheet()};
  sheet.onclick=e=>{if(e.target===sheet){
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet();
  }};
  d.sheetClose.onclick=()=>closeSheet();
  d.flightMenuButton.onclick=()=>openSheet(false);
  d.dataButton.onclick=d.openReadings.onclick=()=>openSheet(true);
  d.toggleFlightControls.addEventListener('click',()=>{showViews(false);api.dismissMenus()});
  d.returnWorkshop.addEventListener('click',()=>closeSheet(false),true);
  d.missionActions.addEventListener('click',e=>{if(e.target.closest('[data-control-body]'))closeSheet()});
  d.lunarManual.addEventListener('click',()=>closeSheet(false));
  function mountFlight(flying){
    if(d.app.classList.contains('flying')===flying)return;
    d.app.classList.toggle('flying',flying);
    showViews(false);
    if(flying){
      options.append(d.soundControl,...settings);
      header.append(d.viewChoices);
      showMissions(false);
    }else{
      closeSheet(false);
      d.flightDeck.before(d.soundControl);
      settingsHome.append(...settings);
      d.stage.append(d.viewChoices);
    }
  }
  // Keep unit text available to screen readers and reuse the nodes during flight.
  const instruments=new Map();
  function reading(cell,text){
    let parts=instruments.get(cell);
    if(!parts){
      parts=[document.createTextNode(''),document.createElement('span')];
      cell.replaceChildren(...parts);
      instruments.set(cell,parts);
    }
    if(cell.textContent===text)return;
    const split=text.search(/(?:%| [a-z]| AU)/);
    parts[0].data=split<0?text:text.slice(0,split);
    parts[1].textContent=split<0?'':text.slice(split);
    cell.classList.toggle('long-reading',text.length>=11);
  }
  function fuel(primary,companion){
    d.parallelFuel.hidden=!companion;
    d.fuelGauges.classList.toggle('paired',!!companion);
    function gauge(node,label,value,tank){
      set(label,tank.name);
      reading(value,tank.amount);
      if(node.dataset.level!==tank.level)node.dataset.level=tank.level;
      node.style.setProperty('--fuel',tank.width);
    }
    gauge(d.primaryFuel,d.hudFuelLabel,d.hudFuel,primary);
    if(companion)gauge(d.parallelFuel,d.parallelFuelLabel,d.parallelFuelValue,companion);
  }
  const landingCells=[
    ['vertical','下降',d.hudVerticalLabel,d.hudVertical],
    ['horizontal','水平',d.hudHorizontalLabel,d.hudHorizontal],
    ['tilt','傾角',d.hudPeriLabel,d.hudPeri],
    ['slope','坡度',d.hudApoLabel,d.hudApo]
  ];
  function approachReadings(surface){
    const faults=[];
    for(const [key,name,label,cell] of landingCells){
      const grade=RocketLunar.landingGrade(surface,key);
      const limits=RocketLunar.LANDING_LIMITS[key];
      const angle=key==='tilt'||key==='slope';
      const value=surface[key],ascending=key==='vertical'&&value>.05;
      const limit=limits[grade-1];
      const unit=angle?'°':' m/s',km=!angle&&Math.abs(value)>=1000;
      const amount=fmt(km?value/1000:Math.abs(value)<.05?0:value,km?2:1);
      // Never round a failing measurement down to the displayed limit.
      const over=grade&&Math.abs(value)<limit+.05;
      reading(cell,over?(value<0?'＜−':'＞')+limit+unit:amount+(km?' km/s':unit));
      set(label,key==='vertical'?(ascending?'上升':'垂直 ≥−'+limits[0]):name+' ≤'+limits[0]+(angle?'°':''));
      const severity=['safe','hard','impact'][grade];
      if(cell.dataset.grade!==severity)cell.dataset.grade=severity;
      if(grade)faults.push({name,grade});
    }
    return faults;
  }
  function readouts(f,watch){
    const value=(n,u)=>n.textContent+' '+u.textContent;
    const sun=f.departure?.readings;
    d.solarRange.hidden=!!sun;
    set(d.hudHeightLabel,sun?'距日中心':d.heightLabel.textContent);
    reading(d.hudHeight,sun?.range??value(d.heightValue,d.heightUnit));
    set(d.hudSpeedLabel,sun?'日心速率':d.totalSpeedLabel.textContent);
    reading(d.hudSpeed,sun?.speed??value(d.totalSpeedValue,d.totalSpeedUnit));
    const surface=!watch&&f.lunar?.landingMission&&f.moon.surface;
    const approach=!f.service&&surface&&surface.height<=RocketLunar.approachHeight;
    let faults;
    if(approach){
      faults=approachReadings(surface);
      if(f.lunar.touchdown)set(d.hudSpeedLabel,'接地速率');
    }else{
      if(d.hudVertical.dataset.grade){
        for(const [,,,cell] of landingCells)delete cell.dataset.grade;
        delete d.hudHorizontalLabel.dataset.arrow;
      }
      set(d.hudVerticalLabel,sun?'日心徑向':'垂直速度');
      set(d.hudHorizontalLabel,sun?'日心橫向':'水平速度');
      reading(d.hudVertical,sun?.radial??value(d.verticalSpeedValue,d.verticalSpeedUnit));
      reading(d.hudHorizontal,sun?.tangent??value(d.speedValue,d.speedUnit));
      set(d.hudPeriLabel,sun?'估算近日點':d.periapsisLabel.textContent);
      set(d.hudApoLabel,sun?'實飛最近':d.apoapsisLabel.textContent);
      reading(d.hudPeri,sun?.peri??d.periapsisValue.textContent);
      reading(d.hudApo,sun?.best??d.apoapsisValue.textContent);
    }
    d.dataButton.hidden=d.controlPanel.hidden;
    d.playButton.hidden=d.playButton.disabled&&!controller.ignitionHold;
    const reentry=!d.reentryGauge.hidden;
    const status=reentry?d.heatReadout.textContent+' · '+d.heatTarget.textContent:
      f.lunar?.landingMission?d.lunarLandingStatus.textContent:
      f.lunar?.freeReturn?d.lunarMilestone.textContent:d.flightState.textContent;
    const reasons=f.lunar?.touchdown&&faults?.filter(item=>item.grade===(f.lunar.outcome==='moon-impact'?2:1));
    set(d.autoStatus,reasons?.length?status+' · '+reasons.map(item=>item.name).join('、')+'超限':status);
    const unsafe=!!f.service&&surface?.height<5000;
    d.autoStatus.hidden=!unsafe&&!reentry&&!grid.hidden;
    d.autoStatus.classList.toggle('warning',reentry||unsafe);
  }
  d.practiceOrbit.onclick=()=>api.practice('orbit-practice');
  d.practiceStages.onclick=()=>api.practice('stage-practice');
  const overlay=d.missionOverlay;
  const plane=document.querySelector('[data-camera-view=plane]');
  const globe=document.querySelector('[data-camera-view=orbit]');

  let diagram='',previousDiagram='';
  const set=(e,t)=>{if(e.textContent!==t)e.textContent=t};
  function closeDiagram(){
    api.solar.close();
    diagram='';overlay.hidden=true;
    d.stage.classList.remove('diagram-open');
    d.diagramView.setAttribute('aria-pressed','false');
  }
  function reset(){
    showViews(false);closeDiagram();
    d.controlPanel.scrollTop=0;
    if(d.exactDialog.open)d.exactDialog.close();
    cancelRepeat();
  }
  function available(f){
    return f?.lunar&&f.moon?.relative&&f.capsule.detached&&controller.state.phase!=='ended'&&!api.watching()?'moon':'';
  }
  d.watchReturn.onclick=api.returnControl;
  d.autoView.onclick=()=>{if(api.watching())api.returnControl();closeDiagram();api.restore();updateViews()};
  d.solarView.onclick=()=>{
    cancelRepeat();
    if(api.solar.active){
      api.solar.close();
      if(previousDiagram&&available(controller.state.flight)===previousDiagram){
        diagram=previousDiagram;paint(controller.state.flight);
      }
    }else if(api.solar.allowed(controller.state.flight)){
      previousDiagram=diagram;closeDiagram();api.solar.open();
      if(!api.solar.active&&previousDiagram){
        diagram=previousDiagram;paint(controller.state.flight);
      }
    }
    updateViews();
  };
  d.diagramView.onclick=()=>{
    api.solar.close();
    if(diagram){closeDiagram();updateViews();return}
    const f=controller.state.flight;
    diagram=available(f);
    if(!diagram)return;
    paint(f);updateViews();
  };
  function updateViews(){
    const f=controller.state?.flight;
    d.autoView.hidden=!f;
    d.solarView.hidden=!api.solar.allowed(f);
    if(api.solar.active&&d.solarView.hidden){
      api.solar.close();
      if(api.solar.low)api.approach();
    }
    set(d.solarView,api.solar.active?'返回原視角':'日心圖');
    d.solarView.setAttribute('aria-pressed',String(api.solar.active));
    const kind=available(f);
    d.diagramView.hidden=!kind;
    if(diagram&&diagram!==kind)closeDiagram();
    d.diagramView.setAttribute('aria-pressed',String(!!diagram));
    d.autoView.setAttribute('aria-pressed',String(api.auto()&&!diagram&&!api.solar.active));
    set(d.autoView,'自動鏡頭');
    d.autoView.title='按飛行階段自動選擇鏡頭';
    const moonMap=api.scene()?.moonMap;
    set(globe,moonMap?'月球':f?.lunar?'地月圖':'全景');
    set(plane,moonMap?'環月圖':'軌道');
    const locked=api.view()==='follow'&&api.scene()?.cameraLock;
    d.cameraLockToggle.setAttribute('aria-pressed',String(!api.solar.active&&!diagram&&!!locked));
    for(const b of document.querySelectorAll('[data-camera-view]')){
      const pressed=String(!api.solar.active&&!diagram&&!locked&&api.view()===b.dataset.cameraView);
      if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
    }
    const name=api.solar.active?'日心圖':diagram?d.diagramView.textContent:api.view()==='plane'?plane.textContent:api.view()==='orbit'?globe.textContent:locked?d.cameraLockLabel.textContent:d.cameraFollowLabel.textContent;
    set(d.viewName,diagram?'高度圖':name);
    d.viewButton.setAttribute('aria-label','鏡頭 · '+name);
    plane.setAttribute('aria-label',plane.textContent);
    globe.setAttribute('aria-label',globe.textContent);
  }
  const projected=new WeakMap();
  new ResizeObserver(()=>{
    if(diagram&&controller.state?.flight)paint(controller.state.flight);
  }).observe(d.profileChart);
  const duration=seconds=>{
    const t=Math.max(0,Math.ceil(seconds));
    return (t>=60?Math.floor(t/60)+'分':'')+t%60+'秒';
  };
  function paint(f){
    overlay.hidden=false;d.stage.classList.add('diagram-open');
    const forecast=api.forecast(f);
    if(forecast&&!projected.has(forecast))projected.set(forecast,RocketLunar.moonForecast(f,controller.lunarTable,forecast));
    const prediction=projected.get(forecast);
    const contact=prediction?.events?.contact;
    const peri=prediction?.events?.peri??forecast?.closest;
    const canvas=d.profileChart,c=canvas.getContext('2d');
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    c.setTransform(dpr,0,0,dpr,0,0);
    c.clearRect(0,0,w,h);
    overlay.dataset.contact=String(!!contact);
    set(d.profileTitle,f.controls.lit?'現在關機後的高度':'月面高度預測');
    const end=prediction?.times.at(-1),span=end-f.t;
    if(!(span>0)){
      set(d.profileValue,f.lunar.handoff==='auto'?'自動引導中，接管後可預測關機路徑':
        f.controls.lit?'關機後可預測滑行路徑':'正在計算滑行路徑…');
      return;
    }
    // Keep zero visible. For the final approach use foot clearance and the
    // terrain crossing, rather than treating the Moon's mean radius as ground.
    const altitude=f.moon.surface?.height??f.moon.height;
    const path=[[0,altitude]];
    let max=altitude;
    for(let i=0;i<prediction.times.length;i++){
      const t=prediction.times[i]-f.t;
      if(t<=0)continue;
      const radius=Math.hypot(...prediction.points[i])-RocketLunar.MOON_RADIUS;
      const height=Math.max(0,prediction.clearances?.[i]??radius);
      path.push([t,height]);max=Math.max(max,height);
    }
    const metres=max<1500,unit=metres?'m':'km',factor=metres?1:1000;
    const distance=v=>fmt(v/factor,v/factor>=100?0:1)+' '+unit;
    const near=peri&&peri.t>f.t&&peri.t<=end;
    set(d.profileValue,contact?'預計 '+duration(span)+' 後接地':near?
      '近月點 '+distance(peri.height)+' · '+duration(peri.t-f.t)+' 後':'預測範圍內未接地');
    const left=56,right=w-35,top=18,bottom=h-24;
    if(bottom-top<18)return;
    const ticks=h<140?1:4;
    const target=Math.max(1,max*1.08);
    const step=10**Math.floor(Math.log10(target));
    const ceiling=Math.ceil(target/step)*step;
    const x=t=>left+(right-left)*t/span,y=v=>bottom-v/ceiling*(bottom-top);
    const color=contact?'#ff9682':'#80edcf';
    c.font='12px system-ui';c.textBaseline='middle';
    for(let i=0;i<=ticks;i++){
      const v=ceiling*i/ticks;
      c.fillStyle='#cde0e7';c.textAlign='right';
      c.fillText(i?distance(v):'月面',left-7,y(v),left-10);
      c.strokeStyle=i?'#b9e4e42b':'#ccb184';c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke();
    }
    c.textAlign='center';
    const count=w<470?2:4;
    const peTime=near?peri.t-f.t:0;
    const peTick=Math.round(peTime/span*count);
    const markTime=near&&peTick>0&&peTick<count&&Math.abs(peTime/span*count-peTick)<.3;
    for(let i=0;i<=count;i++){
      const pe=markTime&&i===peTick,t=pe?peTime:span*i/count;
      c.fillStyle=pe?color:'#cde0e7';
      c.fillText(i?(span>=600?Math.round(t/60)+'分':duration(t)):'現在',x(t),bottom+14,68);
    }
    if(markTime){
      c.strokeStyle=color+'80';c.beginPath();c.moveTo(x(peTime),y(peri.height));c.lineTo(x(peTime),bottom);c.stroke();
    }
    const fill=c.createLinearGradient(0,top,0,bottom);
    fill.addColorStop(0,color+'42');fill.addColorStop(1,color+'06');
    c.beginPath();
    for(const [t,v] of path)c.lineTo(x(t),y(v));
    c.strokeStyle=color;c.lineWidth=2.3;c.setLineDash([6,4]);c.stroke();c.setLineDash([]);c.lineWidth=1;
    c.lineTo(right,bottom);c.lineTo(left,bottom);c.closePath();c.fillStyle=fill;c.fill();
    function mark(t,v,label,ink){
      c.beginPath();c.arc(x(t),y(v),4,0,2*Math.PI);c.fillStyle=ink;c.fill();
      c.textAlign=t===0?'left':t===span?'right':'center';
      if(h>=145){
        const textY=y(v)+(y(v)<top+26?20:-19);
        c.strokeStyle='#0c2435';c.lineWidth=4;c.lineJoin='round';
        c.strokeText(label,x(t),textY);c.fillText(label,x(t),textY);c.lineWidth=1;
      }
    }
    mark(0,altitude,'飛船 '+distance(altitude),'#ffda8b');
    if(contact)mark(span,0,'接地',color);
    else if(near&&peri.t-f.t>.25*span&&peri.t-f.t<.86*span)mark(peri.t-f.t, peri.height,'Pe '+distance(peri.height),color);
  }

  let repeat=null;
  const bodyKey=()=>[controller.state.flight?.controlled,selectedFlight()?.active,selectedFlight()?.capsule?.detached,selectedFlight()?.service?.key].join('/');
  function cancelRepeat(){
    if(!repeat)return;
    clearTimeout(repeat.timer);
    repeat.button.classList.remove('holding');
    repeat=null;
  }
  for(const button of grid.querySelectorAll('[data-throttle],[data-pitch]')){
    const key=button.hasAttribute('data-pitch')?'angle':'throttle';
    const step=Number(button.dataset.pitch||button.dataset.throttle);
    function adjust(){
      if(button.disabled||!flightControlAllowed(key))return false;
      const n=key==='angle'?Math.round(currentAngle()):Math.round(selectedFlight().controls.throttle*100);
      const value=key==='angle'?(n+step+360)%360:Math.max(0,Math.min(100,n+step));
      if(n===value)return false;
      api.controls(key,key==='angle'?value:value/100);
      return true;
    }
    button.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.isPrimary||repeat||button.disabled)return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      const press=repeat={id:e.pointerId,body:bodyKey(),button,key};
      button.classList.add('holding');
      const start=performance.now();
      function next(){
        if(repeat!==press)return;
        press.held=true;
        if(bodyKey()!==press.body||!button.getClientRects().length||!adjust())return cancelRepeat();
        if(repeat===press)press.timer=setTimeout(next,performance.now()-start<1100?105:65);
      }
      // Wait for release before committing a tap. A swipe off the control
      // must not apply the first step of a continuous adjustment.
      press.timer=setTimeout(next,320);
    });
    button.addEventListener('pointermove',e=>{
      if(repeat?.id!==e.pointerId)return;
      const r=button.getBoundingClientRect();
      if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)cancelRepeat();
    });
    button.addEventListener('pointerup',e=>{
      if(repeat?.id!==e.pointerId)return;
      const tap=!repeat.held&&bodyKey()===repeat.body;
      cancelRepeat();
      if(tap)adjust();
    });
    for(const name of ['pointercancel','lostpointercapture']){
      button.addEventListener(name,e=>{if(repeat?.id===e.pointerId)cancelRepeat()});
    }
    // Native activation by keyboard and assistive technologies has no pointer press.
    button.addEventListener('click',e=>{if(e.detail===0&&!e.pointerType)adjust();});
    button.addEventListener('contextmenu',e=>e.preventDefault());
  }
  document.addEventListener('pointerdown',e=>{if(repeat&&e.pointerId!==repeat.id)cancelRepeat();},true);
  window.addEventListener('blur',cancelRepeat);
  document.addEventListener('visibilitychange',cancelRepeat);
  d.controlPanel.addEventListener('scroll',cancelRepeat,{passive:true});
  let editing;
  d.angleButton.onclick=d.exactButton.onclick=e=>{
    if(!flightControlAllowed('angle'))return;
    controller.pause();
    editing=bodyKey();
    d.exactThrottle.value=Math.round(100*selectedFlight().controls.throttle);
    d.exactAngle.value=(Math.round(currentAngle())+360)%360;
    d.exactDialog.showModal();
    const input=e.currentTarget===d.angleButton?d.exactAngle:d.exactThrottle;
    input.focus();input.select();
  };
  for(const input of [d.exactThrottle,d.exactAngle])input.onclick=()=>input.select();
  d.exactCancel.onclick=()=>d.exactDialog.close();
  d.exactForm.onsubmit=e=>{
    e.preventDefault();
    if(editing===bodyKey()&&flightControlAllowed('angle')&&flightControlAllowed('throttle')){
      const a=d.exactAngle.valueAsNumber,t=d.exactThrottle.valueAsNumber;
      if(t!==Math.round(100*selectedFlight().controls.throttle))api.controls('throttle',t/100);
      if(a!==(Math.round(currentAngle())+360)%360)api.controls('angle',a);
    }
    d.exactDialog.close();
  };
  function sync(){
    const f=controller.state?.flight,body=selectedFlight();
    const watch=api.watching();
    d.app.classList.toggle('watching-stage',!!watch);
    if(f?.departure?.stops!==undefined&&f.departure.stops!==lastStop){
      lastStop=f.departure.stops;continueAfter=false;cancelRepeat();
    }
    if(repeat&&(!f||watch||d.controlPanel.hidden||bodyKey()!==repeat.body||!flightControlAllowed(repeat.key)))cancelRepeat();
    mountFlight(!!f);
    d.flightControls.hidden=!f;
    d.missionActions.hidden=!f?.upperStage&&!f?.lowerStage||d.bodySelect.disabled;
    d.watchReturn.hidden=!watch;
    if(!f){d.dataButton.hidden=true;closeDiagram();return}
    const l=f.lunar,ended=controller.state.phase==='ended',locked=l&&RocketLunar.guidanceLocked(f);
    const manual=!watch&&!ended&&(!locked||f.status==='pad')&&!l?.entry;
    grid.hidden=!manual;
    d.igniteButton.hidden=!manual;
    d.actionsDock.hidden=!!watch||!l?.landingMission||ended||l.handoff==='manual'&&d.resumeLanding.hidden&&d.landingBrake.hidden&&d.lunarAutoLand.hidden||!l.handoff;
    d.app.classList.toggle('compact-flight',!manual);
    d.app.classList.toggle('landing-choice',!d.actionsDock.hidden);
    d.app.classList.toggle('can-resume',manual&&!d.actionsDock.hidden);
    d.separateButton.hidden=f.controlled==='lower'||f.status==='pad'||ended||!!l?.landingMission||!!locked||!!f.capsule?.detached;
    if(RocketParts.feeding(f)&&manual&&f.controlled==='main')d.separateButton.hidden=false;
    d.chuteArm.hidden||=!!f.service||!RocketParts.clear(f)||!f.capsule?.detached||ended||f.controlled!=='main';
    d.attitudeToggle.disabled=d.angleButton.disabled=d.exactButton.disabled=!flightControlAllowed('angle');
    d.secondaryCommand.hidden=d.separateButton.hidden&&d.chuteArm.hidden;
    if(ended&&d.returnWorkshop.parentElement!==d.flightControls)d.flightControls.append(d.returnWorkshop);
    else if(!ended&&d.returnWorkshop.parentElement!==options)d.designStatus.before(d.returnWorkshop);
    if(d.controlPanel.hidden&&ended)api.expand();
    readouts(f,watch);
    if(watch){
      d.igniteButton.disabled=d.separateButton.disabled=d.chuteArm.disabled=d.autoDispose.disabled=true;
      set(d.watchReturn,'返回'+d.bodySelectLabel.textContent+'操控');
      const vehicle=watch.sample;
      const moon=vehicle.lunar?.landingMission&&vehicle.moon.height<20000000;
      const radial=moon?vehicle.moon.radial:vehicle.orbit?.radial??RocketOrbit.elements(vehicle.state).radial;
      const direction=vehicle.status==='landed'?'已著陸':RocketModel.thrust(vehicle)>0?'推進中':vehicle.controls.lit?'零推力':radial<0?'下降中':radial>1?'上升中':'滑行中';
      set(d.autoStatus,'觀察'+watch.name+' · '+direction+(f.controls.lit?' · 主船推進中':l?.handoff==='auto'?' · 自動登月中':''));
      d.autoStatus.hidden=false;
      d.autoStatus.classList.remove('warning');
      set(d.hudApoLabel,moon?'遠月點':'遠地點');set(d.hudPeriLabel,moon?'近月點':'近地點');set(d.hudSpeedLabel,moon?'相對月面速率':'總速率');
    }
    const boostersOnly=RocketParts.burning(body)&&(!body.controls.lit||body.controls.throttle===0);
    set(d.engineBadge,RocketParts.feeding(body)&&!body.service.fuel?'服務艙已空':boostersOnly?'助推中':body.controls.lit?(body.controls.throttle===0?'零推力':'已點火'):d.igniteButton.disabled?'不可點火':'已關機');
    d.engineBadge.dataset.lit=String(body.controls.lit);
    set(d.returnWorkshop,'返回工廠');
    updateViews();
    if(diagram)paint(f);
  }
  return {sync,fuel,reset,cancelRepeat,closeDiagram,updateViews,showViews,showMissions};
}
