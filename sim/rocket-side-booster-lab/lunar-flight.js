(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const dep=(file,name)=>node?require('./'+file+'.js'):root[name];
  const api=factory(dep('celestial','RocketCelestial'),dep('parts','RocketParts'),
    dep('model','RocketModel'),dep('surface','RocketSurface'),dep('recovery','RocketRecovery'));
  if(node)module.exports=api;
  else root.RocketLunar=api;
})(globalThis,function(C,P,M,S,R){
  'use strict';
  const {norm,dot,cross,add,scale,unit,DEG}=C;
  const LAUNCH=3212112.6804642463,BEARING=142.2141656696786;
  const INSERTION_FUEL=30-13.940448204644234,THRUST=3000,ISP=300;
  // Launch guidance targeted offline for a far-side flyby and an inland touchdown.
  const GROUND_RETURN={epoch:3210876.071472819,bearing:148.1440749642866,fuel:17.693382291934025,pitchTrim:3.3915660663192986};
  const LANDER={dry:220,fuel:260,thrust:3000,isp:300};
  const LANDER_RCS={thrust:320,isp:240};
  const LANDING_LIMITS=Object.freeze({
    vertical:[5,7],horizontal:[5,7],tilt:[10,20],slope:[12,22]
  });
  const approachHeight=1000;
  function landingGrade(surface,key){
    const value=key==='vertical'?-surface.vertical:surface[key];
    const [safe,hard]=LANDING_LIMITS[key];
    return value<=safe?0:value<=hard?1:2;
  }
  function landingOutcome(surface){
    const severity=Math.max(...Object.keys(LANDING_LIMITS).map(key=>landingGrade(surface,key)));
    return ['moon-landed','moon-hard-landing','moon-impact'][severity];
  }
  const LANDING_LAUNCHER={scale:3,upper:{dry:1400,fuel:14000,thrust:240000,isp:410}};
  const MOON_MU=4.902800118e12,ORBIT_LOW=80000,ORBIT_HIGH=120000,ORBIT_SETTLE=60;
  const LANDING_FUEL_MIN=250,FOOT_HEIGHT=.55,FOOT_SPREAD=1.85;
  const SURVEY_HEIGHT=C.MOON_RELIEF_LIMIT+45;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const landingApproach=l=>l.handoff==='manual'||l.handoff==='auto';
  const LANDING_PROFILE={
    epoch:3211006.4838839234,bearing:151.61767998629648,cutoff:338.1127358466407,
    capture:417710.5728963027,stop:417758.16972739715,circularize:438803.03194553684,orbit:438823.94045052305
  };
  const NEAR=80000000,FORECAST_SPAN=10*C.DAY,TURN_LEAD=16.5,TURN_THRESHOLD=Math.cos(.15*DEG);
  const PATH_SWEEP=DEG,MAX_PATH_POINTS=4096,MOON_MAP_HEIGHT=300000;
  const TRANSFER_START=7200,FAST_WARP=10000,ENCOUNTER_WARP_HEIGHT=20000000;
  // Inertial state obtained by shooting backward from the Moon and targeting both Earth passes.
  const RETURN_EPOCH=3285490.002632308;
  const RETURN_STATE=[205344.5406768357,5772131.665025363,3121096.882471883,
    -10927.918431983415,449.7399473737207,-161.45889226108693];
  const epoch=f=>f.lunar.epoch??LAUNCH;
  const flightLimit=f=>C.MAX_TIME-epoch(f)-1e-6;
  const PITCH=[
    [0,0],[2.4,8.1],[10,16.54],[20,21.5],[30,33.98],[45,52.43],[60,67.88],
    [75,74.41],[90,80.34],[105,81.78],[120,86.91],[145,87.41],[180,88.41],[230,90.01],[306,89.41]
  ];
  const OFFSET=[[0,0],[60,-4],[120,-2.5],[230,0]];
  const RETURN_PITCH_TRIM=[[60,0],[120,1],[230,1],[270,0]];
  const DIRECTIONS=['prograde','retrograde','radial-out','radial-in','normal','antinormal'];
  const separations=new Set(['jettison','separate','capsule-separate']);
  const station=[0,1,2].map(i=>S.fromGeocentric(...[0,1,2].map(j=>Number(i===j)))[1]);
  const preset=()=>({payload:0,stages:[{engine:0,small:0,large:4},{engine:1,small:1,medium:1,large:0}],separator:true,boosters:4});
  function compatible(c){
    const [a,b]=c.stages;
    return !c.service&&P.complete(c)&&c.boosters===4&&a.engine===0&&a.large===4&&!a.small&&!a.medium&&
      b?.engine===1&&b.small===1&&b.medium===1&&!b.large;
  }
  function interp(t,knots){
    const i=knots.findIndex(point=>point[0]>t);
    if(i<0)return knots.at(-1)[1];
    if(i===0)return knots[0][1];
    const [a,x]=knots[i-1],[b,y]=knots[i];
    return x+(y-x)*(t-a)/(b-a);
  }
  function localAxis(r,pole,pitch,bearing){
    const up=unit(r),east=unit(cross(pole,up)),north=cross(up,east);
    const forward=add(scale(north,Math.cos(bearing*DEG)),east,Math.sin(bearing*DEG));
    return add(scale(up,Math.cos(pitch*DEG)),forward,Math.sin(pitch*DEG));
  }
  function burnAxis(q,direction){
    const r=q.slice(0,3),v=q.slice(3,6);
    if(direction==='radial-out'||direction==='radial-in')return scale(unit(r),direction==='radial-out'?1:-1);
    if(direction==='normal'||direction==='antinormal')return scale(unit(cross(r,v)),direction==='normal'?1:-1);
    return scale(unit(v),direction==='retrograde'?-1:1);
  }
  function slew(from,to,dt){
    const angle=Math.acos(Math.max(-1,Math.min(1,dot(from,to))));
    const limit=dt*12*DEG;
    if(angle<=limit)return to;
    let lateral=unit(add(to,from,-dot(to,from)));
    if(norm(lateral)<.5)lateral=unit(cross(from,Math.abs(from[0])<.8?[1,0,0]:[0,1,0]));
    return unit(add(scale(from,Math.cos(limit)),lateral,Math.sin(limit)));
  }
  function pointBody(body,axis){
    const from=body.axis,right=body.bodyRight,turn=cross(from,axis),cosine=dot(from,axis);
    // Transport the transverse axis with the nose instead of rebuilding roll from local vertical.
    const moved=cosine>-1+1e-12?add(add(right,cross(turn,right)),cross(turn,cross(turn,right)),1/(1+cosine)):right;
    body.bodyRight=unit(add(moved,axis,-dot(moved,axis)));
    body.axis=axis;
    return unit(turn);
  }
  function capsuleTurn(f,target,dt){
    const velocity=f.turnVelocity??[0,0,0],normal=cross(f.axis,target);
    const angle=Math.atan2(norm(normal),dot(f.axis,target));
    const axis=norm(normal)>1e-10?unit(normal):norm(velocity)>1e-10?unit(velocity):f.bodyRight;
    const along=dot(velocity,axis),side=add(velocity,axis,-along),sideSpeed=norm(side);
    const turn={attitude:0,angularVelocity:along,controls:{mode:'tilt',angle:angle/DEG},state:[1,0,0,0,0,0]};
    // Use the same acceleration, coasting and counterfire controller as Earth flight.
    R.turn(turn,dt,Math.sqrt(Math.max(0,(12*DEG)**2-sideSpeed**2)));
    const sideAfter=scale(side,sideSpeed?Math.max(0,1-20*DEG*dt/sideSpeed):0);
    const displacement=add(scale(axis,Math.atan2(Math.sin(turn.attitude),Math.cos(turn.attitude))),add(side,sideAfter),dt/2);
    const rotation=norm(displacement),pivot=unit(displacement);
    const rotate=v=>add(add(scale(v,Math.cos(rotation)),cross(pivot,v),Math.sin(rotation)),pivot,dot(pivot,v)*(1-Math.cos(rotation)));
    const attitude=unit(rotate(f.axis)),right=unit(rotate(f.bodyRight));
    return {axis:attitude,right,velocity:add(scale(axis,turn.angularVelocity),sideAfter),
      torque:add(scale(axis,turn.rcsDirection),unit(side),-Math.min(1,sideSpeed/(20*DEG*dt)))};
  }
  function surfaceVector(frame,v){
    const [east,up,north]=S.fromGeocentric(...C.toColumns(frame,v));
    return [up,east,north];
  }
  function elements(q,mu=P.MU,surface=P.R){
    const r=q.slice(0,3),v=q.slice(3,6),radius=norm(r),speed=norm(v);
    const momentum=cross(r,v),energy=speed*speed/2-mu/radius;
    const eccentricity=norm(add(scale(cross(v,momentum),1/mu),unit(r),-1));
    const a=energy<0?-mu/(2*energy):null;
    return {height:radius-surface,speed,radial:dot(r,v)/radius,tangential:norm(momentum)/radius,
      bound:a!==null,hp:a===null?null:a*(1-eccentricity)-surface,ha:a===null?null:a*(1+eccentricity)-surface,
      period:a===null?null:2*Math.PI*Math.sqrt(a**3/mu),e:eccentricity};
  }
  const moonRelative=(table,f,t,q)=>add(q,table.body(epoch(f)+t,0),-1);
  const moonOrbit=(table,f,t,q)=>elements(moonRelative(table,f,t,q),MOON_MU,C.MOON_RADIUS);
  const stable=o=>o.bound&&o.hp>=ORBIT_LOW&&o.ha<=ORBIT_HIGH;
  function moonMotion(table,f,t,q){
    const center=table.body(epoch(f)+t,0),relative=add(q,center,-1);
    const r=relative.slice(0,3),up=unit(r),centerPosition=center.slice(0,3);
    const spin=scale(cross(centerPosition,center.slice(3)),1/norm(centerPosition)**2);
    const velocity=add(relative.slice(3),cross(spin,r),-1);
    return {r,up,velocity,center};
  }
  function moonSurface(f,{r,up,velocity,center},touchdown=false){
    const close=norm(r)-C.MOON_RADIUS<1800,basis=close?C.moonFrame(center):null;
    const fixed=close?C.toColumns(basis,up):null;
    let normal=up,slope=0;
    if(close){
      const [east,north]=C.moonMap(fixed),cosLat=Math.max(.01,Math.hypot(fixed[0],fixed[2]));
      const eastward=unit([-fixed[2],0,fixed[0]]),northward=unit(cross(eastward,fixed));
      const dx=(C.moonTerrain(east+1/cosLat,north)-C.moonTerrain(east-1/cosLat,north))/2;
      const dz=(C.moonTerrain(east,north+1)-C.moonTerrain(east,north-1))/2;
      normal=unit(C.fromColumns(basis,add(add(fixed,eastward,-dx),northward,-dz)));
      slope=Math.atan(Math.hypot(dx,dz))/DEG;
    }
    const vertical=dot(normal,velocity),drift=add(velocity,normal,-vertical),horizontal=norm(drift);
    const tilt=Math.acos(Math.max(-1,Math.min(1,dot(f.axis,normal))))/DEG;
    const clearanceAt=position=>{
      const elevation=close?C.moonTerrain(...C.moonMap(C.toColumns(basis,position))):0;
      return norm(position)-C.MOON_RADIUS-elevation;
    };
    const base=add(r,f.axis,-FOOT_HEIGHT),crossbar=cross(f.axis,f.bodyRight);
    const feet=[-1,1].flatMap(a=>[-1,1].map(b=>
      add(add(base,f.bodyRight,a*FOOT_SPREAD),crossbar,b*FOOT_SPREAD)));
    if(f.service){
      const spec=P.services[f.service.key];
      feet.length=0;
      const probe=(y,w,d)=>feet.push(add(add(add(r,f.axis,y),f.bodyRight,w),crossbar,d));
      for(const sign of [-1,1]){
        for(const y of [0,spec.height,spec.height+3.25]){
          probe(y,sign*1.35,0);probe(y,0,sign*1.35);
        }
        const tip=1.335+(spec.span/2-1.335)*Math.sin(Math.PI/2*f.service.wing**2*(3-2*f.service.wing));
        for(const dy of [-.84,.84])probe(spec.height*.53+.34+dy,sign*tip,0);
      }
      probe(spec.height+4.4,0,0);
    }
    const gaps=feet.map(clearanceAt),clearance=Math.min(...gaps);
    const surface={height:Math.max(0,clearance),clearance,vertical,horizontal,tilt,slope,drift};
    if(touchdown){
      surface.feet=gaps;
      surface.point=unit(C.toColumns(basis,feet[gaps.indexOf(clearance)]));
    }
    return surface;
  }
  // The debris integrator uses inertial metres. Produce a read-only
  // camera sample in the same rotating frame as the active vehicle.
  function stagePose(f,eci,axis,right){
    const frame=C.earthFrame(epoch(f)+f.t);
    const surface=v=>surfaceVector(frame,v);
    const axisSurface=surface(axis);
    return {state:[...surface(eci.slice(0,3)),...surface(eci.slice(3,6))],
      axisSurface,rightSurface:surface(right),attitude:Math.atan2(axisSurface[1],axisSurface[0]),t:f.t};
  }
  function stageSample(f,body,table){
    return {...stagePose(f,body.eci,body.axis,body.bodyRight),
      orbit:elements(body.eci),sky:f.sky,moon:moonOrbit(table,f,f.t,body.eci)};
  }
  function boosterSample(f,body,mount){
    if(body.status==='impact'&&Number.isFinite(body.t))f={...f,t:body.t};
    // Follow the same outward tilt as advanceDrops. Keep each mounting
    // bracket on the side that used to face the launch vehicle.
    const axis=M.boosterDirection(body,f.t),pivot=cross(body.axis,body.out);
    const bodyRight=mount[0]?scale(cross(pivot,axis),mount[0]):scale(pivot,-mount[1]);
    const turnVelocity=scale(pivot,(.525-M.boosterTilt(f.t-body.start))/1.5);
    return {...stagePose(f,body.eci,axis,bodyRight),axis,bodyRight,turnVelocity,
      eci:body.eci,lunar:f.lunar,start:body.start,fuel:body.fuel,status:body.status||'flying'};
  }
  // Display samples have their own epochs. Do not enlarge mission snapshots.
  const tracks=new WeakMap();
  const solarTrail=f=>tracks.get(f)?.points;
  function sampleSolar(f,sun,sample){
    if(!f.capsule.detached)return;
    let track=tracks.get(f);
    if(!track){track={points:[],stride:1};tracks.set(f,track);}
    const burning=f.controls.lit||!!f.lunar.braking,radial=Math.sign(sample.rate);
    const solarRate=Math.sign((f.eci[0]-sun[0])*(f.eci[3]-sun[3])+
      (f.eci[1]-sun[1])*(f.eci[4]-sun[4])+(f.eci[2]-sun[2])*(f.eci[5]-sun[5]));
    const event=track.service!==f.service?.key||track.burning!==burning||track.radial!==radial&&sample.height<NEAR||
      sample.height>=NEAR&&solarRate!==track.solarRate;
    track.service=f.service?.key;track.solarRate=solarRate;
    track.burning=burning;track.radial=radial;
    const last=track.points.at(-1);
    const cadence=burning?5:sample.height<NEAR?60:1800;
    if(!event&&last&&f.t-last.t<cadence*track.stride)return;
    if(track.points.length>=4096){
      let k=0;
      track.points=track.points.filter((p,i)=>!i||p.event||i>=3968||++k%2===0);
      if(track.points.length>=4096)track.points.splice(0,1024);
      track.stride=Math.min(256,track.stride*2);
    }
    const [x,y,z]=add(f.eci,sun,-1);
    track.points.push({t:f.t,x,y,z,event});
  }
  function sync(f,table){
    const frame=C.earthFrame(epoch(f)+f.t);
    const motion=f.lunar.landingMission&&f.capsule.detached?moonMotion(table,f,f.t,f.eci):null;
    if(!f.lunar.mapAxes){
      const approach=table.body(epoch(f)+(f.lunar.freeReturn?4.2:5.2)*C.DAY,0);
      // Match the east/up/north handedness of the existing scene.
      const right=unit(approach.slice(0,3)),depth=unit(cross(approach.slice(3),right));
      f.lunar.mapAxes=[right,cross(right,depth),depth];
    }
    for(const body of [f,f.upperStage,f.releasedService].filter(Boolean)){
      const r=body.eci.slice(0,3),v=body.eci.slice(3,6);
      const position=surfaceVector(frame,r),velocity=surfaceVector(frame,v),axis=surfaceVector(frame,body.axis);
      body.state=[...position,...velocity];
      body.attitude=Math.atan2(axis[1],axis[0]);
      const vertical=body===f&&motion?motion.up:unit(r);
      body.pitch=Math.acos(Math.max(-1,Math.min(1,dot(vertical,body.axis))))/DEG;
      body.axisSurface=axis;
      body.rightSurface=surfaceVector(frame,body.bodyRight);
      body.orbit=elements(body.eci);
    }
    const moonState=table.body(epoch(f)+f.t,0),sunState=table.body(epoch(f)+f.t,1);
    f.sky=Object.fromEntries(['moon','sun'].map((name,i)=>{
      const [up,east,north]=surfaceVector(frame,(i?sunState:moonState).slice(0,3));
      return [name,[east/1000,up/1000,north/1000]];
    }));
    const [up,east,north]=surfaceVector(frame,unit(cross(moonState.slice(0,3),moonState.slice(3,6))));
    f.sky.moonNorth=[east,up,north];
    f.sky.mapBasis=f.lunar.mapAxes.map(axis=>S.fromGeocentric(...C.toColumns(frame,axis)));
    const sample=lunarDistance(table,f,f.t,f.eci);
    f.moon={height:sample.height,speed:sample.speed};
    sampleSolar(f,sunState,sample);
    if(f.departure){
      const d=f.departure,solar=add(f.eci,sunState,-1),r=norm(solar.slice(0,3));
      d.radius=r;d.rate=dot(solar.slice(0,3),solar.slice(3))/r;
      if(r<d.minimum){d.minimum=r;d.closest=f.t;}
    }
    if(sample.height<NEAR){
      const relative=add(f.eci,moonState,-1);
      f.moon.relative=relative.slice(0,3);
      f.moon.velocity=relative.slice(3,6);
    }
    if(f.lunar.landingMission){
      Object.assign(f.moon,moonOrbit(table,f,f.t,f.eci));
      if(motion){
        f.moon.surface=f.lunar.touchdown??moonSurface(f,motion);
        // Moon-relative m/s in the same [up, east, north] axes as body.axisSurface.
        f.moon.surface.velocity=surfaceVector(frame,motion.velocity);
        f.moon.surface.driftSurface=surfaceVector(frame,f.moon.surface.drift);
        if(f.lunar.handoff==='manual'){
          updateManualHeading(f,motion);
          if(f.moon.surface.height>approachHeight||f.capsule.fuel<=1e-8)f.lunar.braking=false;
        }
      }
    }
  }
  const flow=(force,isp)=>force/(P.G0*isp);
  const boostEnd=P.BOOSTER.fuel/flow(P.BOOSTER.thrust,P.BOOSTER.isp);
  const launcher=f=>f.lunar?.carrier||LANDING_LAUNCHER;
  const landingCapacity=f=>({lower:P.capacity(f.craft.stages[0])*launcher(f).scale,
    upper:launcher(f).upper.fuel,booster:P.BOOSTER.fuel*launcher(f).scale});
  function open(craft,table,groundReturn=false){
    if(!compatible(craft))throw Error('The lunar demonstrator requires the reference rocket');
    const f=M.flight(craft);
    const profile=groundReturn?GROUND_RETURN:null;
    const frame=C.earthFrame(profile?.epoch??LAUNCH),up=C.fromColumns(frame,station),r=scale(up,P.R);
    f.eci=[...r,...C.spin(frame[2],r)];
    f.axis=up;
    f.bodyRight=unit(cross(frame[2],up));
    const lower=P.ENGINES[craft.stages[0].engine],upper=P.ENGINES[craft.stages[1].engine];
    const stage=f.fuel[0]/flow(lower.thrust,lower.isp),cutoff=stage+f.fuel[1]/flow(upper.thrust,upper.isp);
    const ignite=cutoff+12,stop=ignite+(profile?.fuel??INSERTION_FUEL)/flow(THRUST,ISP);
    f.lunar={groundReturn,freeReturn:groundReturn,epoch:profile?.epoch,
      guided:true,next:0,pole:frame[2],bearing:profile?.bearing??BEARING,cutoff:null,
      maneuver:null,drops:[],events:[],outcome:null,closest:null,transferCutoff:stop,
      trail:[r],lastTrail:0,
      sequence:[[boostEnd,'jettison'],[stage,'separate'],[cutoff,'capsule-separate'],
        [ignite,'injection'],[stop,'cutoff']]};
    sync(f,table);
    return f;
  }
  function openLanding(table,profile=LANDING_PROFILE,service){
    const f=open(preset(),table);
    const frame=C.earthFrame(profile.epoch),up=C.fromColumns(frame,station),r=scale(up,P.R);
    f.eci=[...r,...C.spin(frame[2],r)];
    f.axis=up;
    f.bodyRight=unit(cross(frame[2],up));
    const lower=P.ENGINES[0],stage=P.capacity(f.craft.stages[0])/flow(lower.thrust,lower.isp);
    // Matched acceleration carrier: scale wet mass, thrust, flow and CdA
    // together. The heavier payload replaces part of the upper dry allowance.
    if(service){
      P.install(f,service);
      const k=P.services[service].scale,u=LANDING_LAUNCHER.upper;
      f.lunar.carrier={scale:3*k,k,upper:{...u,dry:(u.dry+480)*k-480-P.serviceMass(f),fuel:u.fuel*k,thrust:u.thrust*k}};
    }
    const capacity=landingCapacity(f);
    f.fuel=[capacity.lower,capacity.upper];
    f.boosters.fuel=capacity.booster;
    f.capsule.fuel=LANDER.fuel;
    Object.assign(f.lunar,{landingMission:true,epoch:profile.epoch,pole:frame[2],mapAxes:null,bearing:profile.bearing,
      transferCutoff:profile.cutoff,trail:[r],handoff:null,
      sequence:[[boostEnd,'jettison'],[stage,'separate'],[profile.cutoff,'cutoff'],
        [profile.capture-20,'moon-align'],[profile.capture,'moon-capture'],[profile.stop,'moon-cutoff'],
        [profile.circularize-20,'moon-align'],[profile.circularize,'moon-capture'],[profile.orbit,'moon-cutoff'],
        [profile.orbit+20,'capsule-separate'],[profile.orbit+20+ORBIT_SETTLE,'moon-verify']]});
    sync(f,table);
    return f;
  }
  function openMoonOrbit(table,service,departure=false){
    const f=openLanding(table), l=f.lunar;
    // Verified lander handoff from the reference launch, in Earth-centred inertial coordinates.
    f.t=l.sequence.at(-1)[0];
    f.eci=[-50433310.582501136,-349484740.6380154,-190890423.7230005,
      2446.4444129059775,-691.920569726776,-394.7769228749897];
    f.axis=[-.931618151451103,.29417404436904554,.2134227061640541];
    f.bodyRight=[.1601290807523741,.8594004545377023,-.48558164734449166];
    f.status='flying';
    f.separated=f.capsule.detached=true;
    f.active=1;
    f.fuel=[0,0];
    f.boosters={status:'jettisoned',fuel:0};
    f.controls={mode:'hold',angle:0,throttle:0,lit:false};
    l.sequence=[];
    l.guided=false;
    l.handoff='ready';
    l.trail=[f.eci.slice(0,3)];
    l.lastTrail=f.t;
    if(service)P.install(f,service,true);
    else if(departure)f.departure={start:f.t,stage:'start',stops:0,minimum:Infinity};
    sync(f,table);
    if(!stable(f.moon))throw Error('Lunar orbit outside the handoff window');
    return f;
  }
  function lunarDistance(table,f,t,q){
    const moon=table.body(epoch(f)+t,0);
    const dr=add(q.slice(0,3),moon.slice(0,3),-1),dv=add(q.slice(3,6),moon.slice(3,6),-1);
    const distance=norm(dr);
    return {height:distance-C.MOON_RADIUS,rate:dot(dr,dv)/distance,speed:norm(dv)};
  }
  function pathSampleDue(q,moon,last,elapsed,maximum,stride){
    const moonRate=Math.sqrt(Math.max(0,moon.speed**2-moon.rate**2))/(moon.height+C.MOON_RADIUS);
    if(elapsed>=Math.min(maximum,PATH_SWEEP/moonRate)*stride)return true;
    const r=q.slice(0,3),sweep=PATH_SWEEP*stride;
    return sweep<Math.PI&&dot(last,r)<norm(last)*norm(r)*Math.cos(sweep);
  }
  function firstCrossing(duration,crossed,iterations=27){
    let lo=0,hi=duration;
    for(let i=0;i<iterations;i++){
      const middle=(lo+hi)/2;
      if(crossed(middle))hi=middle;
      else lo=middle;
    }
    return hi;
  }
  function log(f,type,extra){
    f.lunar.events.push({type,t:f.t,altitude:f.orbit?.height, fuel:f.capsule.fuel,...extra});
  }
  const scaledEngine=e=>({thrust:e.thrust*LANDING_LAUNCHER.scale,isp:e.isp});
  const lowerEngines=P.ENGINES.map(scaledEngine),landingBooster=scaledEngine(P.BOOSTER);
  const returnEngine={thrust:THRUST,isp:ISP};
  function engineSpec(f,booster=false){
    const landing=f.lunar.landingMission;
    if(f.lunar.carrier&& (booster||!f.capsule.detached&&f.active===0)){
      const e=booster?P.BOOSTER:P.ENGINES[0];
      return {isp:e.isp,thrust:e.thrust*launcher(f).scale};
    }
    if(booster)return landing?landingBooster:P.BOOSTER;
    if(P.feeding(f))return P.services[f.service.key];
    if(f.capsule.detached)return landing?LANDER:returnEngine;
    if(landing&&f.active===1)return launcher(f).upper;
    return (landing&&f.active===0?lowerEngines:P.ENGINES)[f.craft.stages[f.active].engine];
  }
  function coreSettings(f){
    const engine=engineSpec(f);
    const fuel=f.capsule.detached?P.podFuel(f):f.fuel[f.active];
    const force=f.controls.lit&&fuel>0&&!f.lunar.entry?engine.thrust*f.controls.throttle:0;
    return {force,fuel,flow:flow(force,engine.isp)};
  }
  function flightMass(f){
    if(!f.lunar.landingMission)return P.mass(f);
    const spec=launcher(f),lander=LANDER.dry+f.capsule.fuel+P.serviceMass(f);
    if(f.capsule.detached)return lander;
    const upper=spec.upper.dry+f.fuel[1];
    if(f.separated)return upper+lander;
    const booster=P.attached(f)?f.craft.boosters*(P.BOOSTER.dry*spec.scale+f.boosters.fuel):0;
    return upper+lander+spec.scale*(P.dry(f.craft.stages[0])+60)+f.fuel[0]+booster;
  }
  const canSeparate=(f,type)=>type==='jettison'?P.attached(f):
    type==='separate'?f.active===0&&!P.attached(f):type==='capsule-separate'&&R.canSeparate(f);
  const canRequestSeparation=(f,type)=>f.status==='flying'&&!guidanceLocked(f)&&!f.lunar.maneuver&&!f.lunar.entry&&canSeparate(f,type);
  const nextSeparation=f=>f.lunar.guided?f.lunar.sequence.find(([time,type])=>time>f.t+1e-8&&separations.has(type))?.[0]:undefined;
  function separate(f,type){
    if(!canSeparate(f,type))return false;
    const b=f.boosters,launcher=f.lunar.landingMission?f.lunar.carrier||LANDING_LAUNCHER:null,mult=launcher?.scale??1;
    if(type==='jettison'){
      const lateral=unit(cross(f.axis,f.lunar.pole)),side=cross(f.axis,lateral);
      for(const [x,y] of P.boosterMounts(f.craft.boosters)){
        const out=add(scale(lateral,x),side,y),q=f.eci.slice();
        for(let i=0;i<3;i++){q[i]+=2.4*out[i]+3.6*f.axis[i];q[i+3]+=2*out[i];}
        f.lunar.drops.push({eci:q,axis:f.axis,out,start:f.t,kind:'booster',dry:P.BOOSTER.dry*mult,
          fuel:b.fuel,area:Math.PI*.65**2*mult**(2/3),thrust:P.BOOSTER.thrust*mult});
      }
      b.status='jettisoned';
    }else if(type==='separate'){
      f.lunar.drops.push({eci:f.eci.slice(),kind:'lower',axis:f.axis.slice(),bodyRight:f.bodyRight.slice(),dry:(P.dry(f.craft.stages[0])+60)*mult,
        fuel:f.fuel[0],area:P.CORE_DRAG_AREA,start:f.t});
      f.active=1;
      f.separated=true;
      f.fuel[0]=0;
      f.controls.lit=false;
    }else{
      const stage=f.craft.stages[f.active],fuel=f.fuel[f.active];
      const mass=(launcher?.upper.dry??P.dry(stage))+fuel,body=M.flight({payload:0,capsule:false,stages:[P.clone(stage)],separator:false});
      body.capsule=null;
      body.eci=f.eci.slice();
      body.axis=f.axis;
      body.bodyRight=f.bodyRight;
      body.t=f.t;
      body.status='flying';
      body.fuel=[fuel,null];
      body.auto={mode:'manual'};
      const gap=R.stageHeight(body)+.3, fraction=mass/(mass+(launcher?LANDER.dry+f.capsule.fuel+P.serviceMass(f):R.mass(f)));
      if(launcher)body.dry=launcher.upper.dry;
      for(let i=0;i<3;i++){
        f.eci[i]+=gap*f.axis[i];
        f.eci[i+3]+=fraction*f.axis[i];
        body.eci[i+3]-=(1-fraction)*f.axis[i];
      }
      f.upperStage=body;
      f.fuel=f.fuel.map(value=>value===null?null:0);
      if(f.service)f.clearAt=f.t+2;
      f.capsule.detached=true;
      f.controls={mode:'hold',angle:0,throttle:f.service?0:1,lit:false};
    }
    return true;
  }
  function plannedEvent(s,type,table,report){
    const f=s.flight;
    const l=f.lunar;
    if(type==='moon-align')l.capturePhase='align';
    if(type==='moon-capture'){
      l.capturePhase='burn';
      f.controls.lit=true;
      f.controls.throttle=.2;
    }
    if(type==='moon-cutoff'){
      l.capturePhase='settle';
      f.controls.lit=false;
      f.controls.throttle=1;
    }
    if(type==='moon-verify'){
      if(!f.capsule.detached||f.controls.lit||l.unstable||f.capsule.fuel<LANDING_FUEL_MIN||
        !verifyMoonOrbit(f,table)){
        finish(s,'moon-orbit-failed',report);
        return;
      }
      l.handoff='ready';
      f.controls.throttle=0;
      f.controls.mode='hold';
    }
    if(type==='capsule-separate'||type==='cutoff')f.controls.lit=false;
    if(type==='cutoff'&&f.lunar.groundReturn)f.controls.mode='hold';
    if(separations.has(type)){
      if(!separate(f,type))throw Error('Invalid guidance separation');
      if(type==='separate')f.controls.lit=true;
      sync(f,table);
    }
    if(type==='injection')f.controls={mode:'prograde',angle:0,throttle:1,lit:true};
    log(f,type);
    report?.(type,f.t,f);
  }
  function guidanceAxis(f,t,q,table){
    const l=f.lunar;
    if(l.landingMission){
      if(l.capturePhase==='align'||l.capturePhase==='burn')return burnAxis(moonRelative(table,f,t,q),'retrograde');
      if(t>=l.transferCutoff)return f.axis;
    }
    if(l.guided&&!f.capsule.detached){
      const trim=(l.landingMission?2:l.groundReturn?GROUND_RETURN.pitchTrim:0)*interp(t,RETURN_PITCH_TRIM);
      return localAxis(q.slice(0,3),l.pole,interp(t,PITCH)+interp(t,OFFSET)+trim,l.bearing);
    }
    if(l.guided&&f.controls.lit)return burnAxis(q,'prograde');
    return f.axis;
  }
  function manualAxis(f,q){
    const l=f.lunar,mode=f.controls.mode;
    if(l.entry){
      const r=q.slice(0,3);
      return f.capsule.chute.phase!=='stowed'?unit(r):unit(add(C.spin(l.pole,r),q.slice(3),-1));
    }
    if(l.maneuver?.active)return l.maneuver.axis;
    if(l.maneuver?.aligning)return burnAxis(q,l.maneuver.direction);
    if(l.returning&&!l.manual&&!f.controls.lit&&f.orbit.height<600000){
      return unit(add(C.spin(l.pole,q.slice(0,3)),q.slice(3),-1));
    }
    if(l.guided&&f.capsule.detached&&l.next<l.sequence.length)return burnAxis(q,'prograde');
    if(mode==='inertial')return f.controls.fixedAxis;
    if(mode==='tilt')return localAxis(q.slice(0,3),l.pole,f.controls.angle,l.bearing);
    if(DIRECTIONS.includes(mode))return burnAxis(q,mode);
    return f.axis;
  }
  // Follow the flight path at orbital speeds. Near hover transport the last
  // heading in the tangent plane, including through a reversal of the drift.
  function updateManualHeading(f,{up,velocity}){
    const along=add(velocity,up,-dot(up,velocity));
    const last=f.lunar.heading;
    let forward=norm(along)>25||!last&&norm(along)>.05?along:last||f.bodyRight;
    forward=add(forward,up,-dot(up,forward));
    if(norm(forward)<1e-6)forward=cross(up,Math.abs(up[0])<.8?[1,0,0]:[0,1,0]);
    f.lunar.heading=unit(forward);
    f.lunar.manualUp=up;
    f.lunar.manualPitch=(Math.atan2(dot(f.axis,f.lunar.heading),dot(f.axis,up))/DEG+360)%360;
  }
  function manualBrake(f){
    const surface=f.moon.surface;
    if(!f.lunar.braking||surface.height>approachHeight||f.capsule.fuel<=1e-8)return null;
    // Only the component perpendicular to the thrust axis is available to RCS.
    // Taper thrust near zero so the last correction cannot flip the velocity.
    const sideways=add(surface.drift,f.axis,-dot(surface.drift,f.axis));
    const speed=norm(sideways);
    return speed<.002?null:scale(sideways,-Math.min(1.8*flightMass(f),LANDER_RCS.thrust/speed));
  }
  function lunarManualAxis(f,table,q){
    const relative=moonRelative(table,f,f.t,q),mode=f.controls.mode;
    if(mode==='inertial')return f.controls.fixedAxis;
    if(mode==='tilt'){
      const up=unit(relative.slice(0,3)),horizontal=f.lunar.heading;
      return unit(add(scale(up,Math.cos(f.controls.angle*DEG)),horizontal,Math.sin(f.controls.angle*DEG)));
    }
    return DIRECTIONS.includes(mode)?burnAxis(relative,mode):f.axis;
  }
  // Project a fixed inertial target into the same local plane used for steering.
  function localPitch(f,axis=f.axis){
    const l=f.lunar,moon=l.handoff==='manual';
    const up=moon?l.manualUp:unit(f.eci.slice(0,3));
    const forward=moon?l.heading:localAxis(up,l.pole,90,l.bearing);
    return (Math.atan2(dot(axis,forward),dot(axis,up))/DEG+360)%360;
  }
  function setReference(f,inertial){
    const c=f.controls;
    c.angle=localPitch(f);
    c.mode=inertial?'inertial':'tilt';
    if(inertial)c.fixedAxis=f.axis.slice();
    else delete c.fixedAxis;
  }
  const moonElevation=point=>C.moonTerrain(...C.moonMap(point));
  function hoverAltitude(origin,site){
    if(!site)return moonElevation(origin)+55;
    const segments=Math.max(1,Math.ceil(site.distance/5));
    let height=Math.max(moonElevation(origin),site.elevation)+55;
    for(let i=1;i<segments;i++){
      const point=unit(add(scale(origin,1-i/segments),site.point,i/segments));
      height=Math.max(height,moonElevation(point)+40);
    }
    return height;
  }
  function surveyMoon(origin){
    const east=unit(cross(origin,Math.abs(origin[1])<.999999?[0,1,0]:[1,0,0]));
    const north=cross(east,origin);
    const direction=angle=>add(scale(east,Math.cos(angle)),north,Math.sin(angle));
    const sample=(point,bearing,distance)=>{
      const radial=add(bearing,point,-dot(bearing,point));
      return unit(add(point,unit(radial),distance/C.MOON_RADIUS));
    };
    const bearings=Array.from({length:16},(_,i)=>direction(i*Math.PI/8));
    const footprint=bearings.filter((_,i)=>i%2===0);
    const maxGrade=Math.tan(6*DEG);
    const check=point=>{
      const elevation=moonElevation(point);
      const feet=[point,...footprint.map(b=>sample(point,b,3.5))];
      if(feet.some(foot=>{
        const height=moonElevation(foot);
        return footprint.some(b=>Math.abs(moonElevation(sample(foot,b,1))-height)>maxGrade);
      }))return null;
      // A flat crater floor can still sit inside a raised rim.
      for(const radius of [26,62,115,225]){
        const ring=footprint.map(b=>moonElevation(sample(point,b,radius)));
        if(ring.reduce((sum,h)=>sum+h-elevation,0)/ring.length>Math.max(2.5,radius*.037))return null;
      }
      return elevation;
    };
    const local=check(origin);
    if(local!==null)return {point:origin,elevation:local,distance:0};
    for(const distance of [16,32,48,72,100,140,190,260,350,480]){
      for(const bearing of bearings){
        const point=sample(origin,bearing,distance),elevation=check(point);
        if(elevation!==null)return {point,elevation,distance};
      }
    }
    return null;
  }
  function autoLanding(s,table,report){
    const f=s.flight,l=f.lunar,a=l.auto;
    const {r,up,velocity,center}=moonMotion(table,f,f.t,f.eci);
    const radius=C.MOON_RADIUS+f.moon.height,vertical=dot(velocity,up);
    const horizontal=add(velocity,up,-vertical),speed=norm(horizontal),mass=flightMass(f);
    const gravity=MOON_MU/radius**2-speed**2/radius;
    const thrust=LANDER.thrust/mass;
    let axis=up,acceleration=0,lateral=null;
    const phase=next=>{
      a.phase=next;a.since=f.t;
      const type='moon-auto-'+next;
      log(f,type);report?.(type,f.t,f);
    };
    if(a.phase==='deorbit'&&f.moon.hp<=18000)phase('coast');
    if(a.phase==='coast'&&f.moon.height<=19200&&vertical<0)phase('brake');
    if(a.phase==='brake'&&speed<.6)phase('descent');
    if(a.phase==='descent'&&f.moon.height<244){
      const frame=C.moonFrame(center);
      a.origin=C.toColumns(frame,up);
      a.site=surveyMoon(a.origin);
      a.hoverAltitude=hoverAltitude(a.origin,a.site);
      phase('survey');
    }
    if(a.phase==='deorbit'){
      axis=burnAxis(moonRelative(table,f,f.t,f.eci),'retrograde');
      if(dot(axis,f.axis)>.9998)acceleration=thrust;
    }else if(a.phase==='coast'||a.phase==='brake'){
      const radial=clamp(gravity+(-39-vertical)/4,0,thrust*.92);
      const reverse=Math.min(speed/1.25,.97*Math.sqrt(thrust**2-radial**2));
      const command=add(scale(up,radial),unit(horizontal),-reverse);
      axis=norm(command)>1e-8?unit(command):up;
      if(a.phase==='brake'&&dot(axis,f.axis)>.965)acceleration=norm(command);
    }else{
      const positionError=f.moon.height-(a.hoverAltitude??SURVEY_HEIGHT);
      const descentLimit=Math.sqrt(5*Math.max(0,positionError));
      let descent=-Math.min(180,descentLimit);
      let feedForward=descentLimit>0&&descentLimit<180?clamp(-2.5*vertical/descentLimit,0,4):0;
      if(a.phase==='survey'||a.phase==='translate'){
        descent=clamp(-positionError*.34,-12,12);
        feedForward=0;
        if(a.phase==='survey'){
          if(Math.abs(positionError)<1&&Math.abs(vertical)<.4&&speed<.4){
            a.hoverSince??=f.t;
            if(f.t-a.hoverSince>=3){
              if(!a.site){
                phase('no-site');l.handoff='manual';
                f.controls.mode='radial-out';
              }else phase(a.site.distance?'translate':'final');
            }
          }else{
            a.hoverSince=null;
          }
        }
      }
      if(a.phase==='final'){
        const speedLimit=Math.sqrt(.75**2+2.1*f.moon.surface.height);
        descent=-Math.min(12,speedLimit);
        feedForward=speedLimit<12?clamp(-1.05*vertical/speedLimit,0,2):0;
      }
      acceleration=clamp(gravity+feedForward+(descent-vertical)/(a.phase==='final'?.65:1.4),0,thrust);
      if(a.origin){
        const site=a.phase==='survey'||a.phase==='no-site'?a.origin:a.site.point;
        const offset=add(C.fromColumns(C.moonFrame(center),scale(site,C.MOON_RADIUS)),r,-1);
        const error=add(offset,up,-dot(offset,up)),distance=norm(error);
        const limit=LANDER_RCS.thrust/mass;
        const targetSpeed=Math.min(a.phase==='final'?1.5:7,distance*.7,Math.sqrt(distance*limit));
        const command=scale(add(scale(unit(error),targetSpeed),horizontal,-1),.9);
        lateral=scale(unit(command),Math.min(limit,norm(command))*mass);
        a.offset=distance;
        if(a.phase==='translate'&&distance<.45&&speed<.22)phase('final');
      }
    }
    f.controls.throttle=acceleration/thrust;
    f.controls.lit=acceleration>1e-7&&f.capsule.fuel>1e-8;
    return {axis,lateral:f.capsule.fuel>1e-8?lateral:null};
  }
  function turningCapsule(f,target){
    return f.status==='flying'&&f.capsule.detached&&f.capsule.chute.phase==='stowed'&&
      (!guidanceLocked(f)||f.lunar.handoff==='auto')&&(dot(f.axis,target)<TURN_THRESHOLD||norm(f.turnVelocity??[0,0,0])>1e-8);
  }
  function updateTurnCap(f,table){
    if(!f.capsule.detached)return;
    const l=f.lunar;
    // Hysteresis keeps small tracking corrections from repeatedly changing the time cap.
    const angleLimit=Math.cos((l.turnCapped ? .25 : 1)*DEG);
    const rateLimit=(l.turnCapped ? .15 : .6)*DEG;
    const tilt=f.controls.mode==='tilt'||f.controls.mode==='inertial';
    const target=tilt&&(l.handoff==='manual'?lunarManualAxis(f,table,f.eci):manualAxis(f,f.eci));
    l.turnCapped=(tilt&&dot(f.axis,target)<angleLimit)||
      ((!tilt||l.turnCapped)&&norm(f.turnVelocity??[0,0,0])>rateLimit);
  }
  function dynamics(table,l,area,mass,force,axis,lateral){
    return (t,q)=>{
      const r=q.slice(0,3),v=q.slice(3,6),air=add(v,C.spin(l.pole,r),-1);
      const density=M.atmosphere(norm(r)-P.R);
      const acceleration=C.gravity(table,(l.epoch??LAUNCH)+t,r);
      if(density>0){
        const coefficient=.5*density*area*norm(air)/mass(t);
        for(let i=0;i<3;i++)acceleration[i]-=coefficient*air[i];
      }
      if(force>0){
        const direction=axis(t,q),a=force/mass(t);
        for(let i=0;i<3;i++)acceleration[i]+=a*direction[i];
      }
      if(lateral)for(let i=0;i<3;i++)acceleration[i]+=lateral[i]/mass(t);
      return [...v,...acceleration];
    };
  }
  function advanceDrops(f,table,t,dt){
    const l=f.lunar;
    for(const body of [...l.drops,f.upperStage,f.releasedService].filter(Boolean)){
      if(body.status==='impact')continue;
      const booster=body.kind==='booster',fuel=body.kind?body.fuel:body.fuel[0];
      const dry=body.dry??P.dry(body.craft.stages[0]);
      const force=booster&&fuel>0?body.thrust??P.BOOSTER.thrust:0,rate=flow(force,P.BOOSTER.isp);
      const burning=force?Math.min(dt,fuel/rate):0;
      if(burning>0){
        const axis=time=>{
          const tilt=M.boosterTilt(time-body.start);
          return add(scale(body.axis,Math.cos(tilt)),body.out,Math.sin(tilt));
        };
        body.eci=C.rk4(dynamics(table,l,body.area,time=>dry+Math.max(0,fuel-rate*(time-t)),force,axis),t,body.eci,burning);
        body.fuel=Math.max(0,fuel-rate*burning);
      }
      if(dt>burning){
        const coast=dynamics(table,l,body.area??P.CORE_DRAG_AREA,()=>dry+(body.kind?body.fuel:fuel),0);
        let elapsed=burning;
        while(elapsed<dt-1e-9){
          const radius=norm(body.eci.slice(0,3));
          const range=f.craft.service&&body.kind!=='booster'?lunarDistance(table,f,t+elapsed,body.eci):null;
          const near=range&&range.height<C.MOON_RELIEF_LIMIT+range.speed*5+100;
          const chunk=Math.min(dt-elapsed,radius<P.R+120000?.1:radius<20000000?2:60,
            near?Math.min(.1,200/Math.max(1,range.speed)):range?.height<NEAR?5:60);
          if(near){
            const hit=d=>{
              const q=C.rk4(coast,t+elapsed,body.eci,d);
              const m=moonMotion(table,f,t+elapsed+d,q);
              return norm(m.r)-C.MOON_RADIUS-moonElevation(C.toColumns(C.moonFrame(m.center),m.up))<=0;
            };
            if(hit(chunk)){
              const contact=firstCrossing(chunk,hit);
              body.eci=C.rk4(coast,t+elapsed,body.eci,contact);
              if(body.kind==='service'){
                const m=moonMotion(table,f,t+elapsed+contact,body.eci);
                l.serviceImpact={point:C.toColumns(C.moonFrame(m.center),m.up),
                  speed:norm(m.velocity),mass:dry+body.fuel,time:t+elapsed+contact};
              }
              body.status='impact';break;
            }
          }
          body.eci=C.rk4(coast,t+elapsed,body.eci,chunk);
          elapsed+=chunk;
          if(norm(body.eci.slice(0,3))<P.R){body.status='impact';break;}
        }
      }
      body.t=t+dt;
    }
  }
  function finish(s,reason,report){
    const f=s.flight;
    f.controls.lit=false;
    f.rcsTranslation=null;
    if(reason==='earth-impact')f.impactSpeed=f.lunar.landing?.speed??returnAir(f,f.eci).speed;
    f.lunar.outcome=reason;
    if(f.lunar.braking)f.lunar.braking=false;
    f.lunar.maneuver=null;
    f.status=['moon-impact','earth-impact','moon-hard-landing'].includes(reason)?'impact':
      reason==='moon-landed'?'landed':reason==='landed'||reason==='destroyed'?reason:'completed';
    s.phase='ended';
    log(f,reason);
    report?.(reason,f.t,f);
  }
  function verifyMoonOrbit(f,table){
    const job=checkOrbit(f,table);
    let result;
    do{result=job.next();}while(!result.done);
    return result.value;
  }
  function* checkOrbit(f,table){
    let t=f.t,q=f.eci;
    const start=moonOrbit(table,f,t,q);
    if(!stable(start))return false;
    const initial=unit(moonRelative(table,f,t,q).slice(0,3));
    let last=initial,sweep=0;
    const drift=(time,state)=>[...state.slice(3),...C.gravity(table,epoch(f)+time,state.slice(0,3))];
    const end=t+1.02*start.period;
    if(end>=flightLimit(f))return false;
    while(t<end&&sweep<2*Math.PI){
      yield;
      const step=Math.min(10,end-t);
      q=C.rk4(drift,t,q,step);
      t+=step;
      if(!stable(moonOrbit(table,f,t,q)))return false;
      const radial=unit(moonRelative(table,f,t,q).slice(0,3));
      sweep+=Math.atan2(norm(cross(last,radial)),dot(last,radial));
      last=radial;
    }
    return sweep>=2*Math.PI;
  }
  const approvals=new WeakMap(),checks=new WeakMap();
  function* preflight(f,table){
    if(!f.craft.service||!['ready','manual'].includes(f.lunar.handoff)||!P.clear(f)||f.status!=='flying')return '請等待環月交接或完成分離';
    if(f.controls.lit||f.lunar.braking||norm(f.turnVelocity||[0,0,0])>.002)return '請先關機並等候姿態穩定';
    if(f.capsule.fuel<LANDING_FUEL_MIN)return '登月艙燃料不足 250 kg';
    const token={};
    checks.set(f,token);
    approvals.delete(f);
    const t=f.t,copy={...f,controls:{...f.controls},eci:f.eci.slice()};
    if(copy.service){
      if(!P.release(copy))return '未能安全分離';
      // Preview the same impulse and the first two coast seconds without touching live telemetry.
      const drift=(time,q)=>[...q.slice(3),...C.gravity(table,epoch(f)+time,q.slice(0,3))];
      const drop=copy.releasedService;
      let pod=copy.eci,tail=drop.eci;
      for(let i=0;i<4;i++){
        yield;
        pod=C.rk4(drift,t+.5*i,pod,.5);
        tail=C.rk4(drift,t+.5*i,tail,.5);
        const gap=dot(add(pod.slice(0,3),tail.slice(0,3),-1),drop.axis)-P.services[drop.key].height;
        if(gap<.1*(i+1)||!stable(moonOrbit(table,f,t+.5*(i+1),pod)))return '未能確認分離淨空及環月軌道';
      }
    }
    if(!(yield* checkOrbit(copy,table)))return '請先調回穩定環月軌道（80–120 km）';
    if(checks.get(f)!==token||t!==f.t)return '航線已變更，請重試';
    approvals.set(f,{t,q:f.eci,key:f.service?.key});
    return '';
  }
  function returnAir(f,q){
    const r=q.slice(0,3),v=add(q.slice(3),C.spin(f.lunar.pole,r),-1);
    return {speed:norm(v),radial:dot(unit(r),v),altitude:norm(r)-P.R,air:v};
  }
  function returnClearance(f,q,t){
    const r=q.slice(0,3),radius=norm(r);
    if(radius>P.R+S.MAX_HEIGHT+1000)return radius-P.R;
    return S.clearance(surfaceVector(C.earthFrame(epoch(f)+t),r),t);
  }
  function recoveryArea(f,current){
    const {phase,since}=f.capsule.chute;
    const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
    const age=f.t-since;
    const canopy=phase==='stowed'?0:phase==='drogue-opening'?8*smooth(age/2):
      phase==='drogue'?8:phase==='main-opening'?8+110.5*smooth(age/4):118.5;
    return 1.5+canopy*smooth(-current.radial/3);
  }
  function updateRecovery(f,dt,report){
    const r=returnAir(f,f.eci),rho=M.atmosphere(r.altitude),chute=f.capsule.chute;
    const pressure=.5*rho*r.speed*r.speed;
    const facing=-dot(f.axis,unit(r.air));
    const flux=Math.sqrt(rho)*(r.speed/7800)**3;
    f.lunar.air=r;
    f.lunar.thermal={flux,protected:facing>.8,shieldAngle:Math.acos(Math.max(-1,Math.min(1,facing)))/DEG};
    // shortcut: use normalized shield dose until material response and entry lift are modeled.
    f.capsule.heat=Math.min(1,f.capsule.heat+flux*dt*(facing>.8?.15:1.5));
    if(f.capsule.heat>=1)return 'destroyed';
    const set=phase=>{chute.phase=phase;chute.since=f.t;log(f,phase);report?.(phase,f.t,f);};
    const agl=r.agl=r.altitude<16000?returnClearance(f,f.eci,f.t):r.altitude;
    const blocked=R.deploymentBlock(chute.phase,facing,norm(f.turnVelocity||[0,0,0]),pressure);
    if(!blocked&&chute.phase==='stowed'&&r.radial<0&&agl<=8000&&r.speed<=250&&pressure<=10000)set('drogue-opening');
    else if(chute.phase==='drogue-opening'&&f.t-chute.since>=2)chute.phase='drogue';
    else if(!blocked&&chute.phase==='drogue'&&r.radial<0&&agl<=3000&&r.speed<=80&&pressure<=4000)set('main-opening');
    else if(chute.phase==='main-opening'&&f.t-chute.since>=4)chute.phase='main';
    return null;
  }
  function processEvents(s,table,report){
    const f=s.flight,l=f.lunar;
    while(l.guided&&l.sequence[l.next]?.[0]<=f.t+1e-8){
      plannedEvent(s,l.sequence[l.next++][1],table,report);
      if(l.handoff||s.phase==='ended')return;
    }
    if(l.cutoff!==null&&l.cutoff<=f.t+1e-8){
      l.cutoff=null;
      f.controls.lit=false;
      log(f,'cutoff');
      report?.('cutoff',f.t,f);
    }
    const m=l.maneuver;
    if(!m)return;
    if(!m.aligning&&f.t>=m.start-TURN_LEAD-1e-8)m.aligning=true;
    if(!m.active&&f.t>=m.start-1e-8){
      m.active=true;
      m.axis=burnAxis(f.eci,m.direction);
      m.before=f.capsule.fuel;
      f.controls.lit=true;
      f.controls.throttle=m.throttle;
      if(l.groundReturn)l.modified=true;
      log(f,'correction-start',{direction:m.direction});
      report?.('correction-start',f.t,f);
    }
    if(m.active&&(f.t>=m.end-1e-8||f.capsule.fuel<=1e-8)){
      f.controls.lit=false;
      f.controls.throttle=m.previousThrottle;
      l.maneuver=null;
      f.controls.mode='hold';
      log(f,'correction-stop',{used:m.before-f.capsule.fuel});
      report?.('correction-stop',f.t,f);
    }
  }
  // All departure timing comes from the live integrator, never the map forecast.
  function departureRate(f,warp){
    const d=f.departure;
    if(!d||d.manualWarp&&d.stage!=='window')return warp;
    if(d.stage==='wait'||d.stage==='start')return 1000;
    if(d.stage==='turn')return 5;
    if(d.stage==='window')return 1;
    if(d.stage==='cruise'||d.stage==='approach')return 50000;
    return warp;
  }
  function departureStop(f,stage){
    const d=f.departure;
    d.stage=stage;d.stops++;d.pause=true;d.manualWarp=false;
  }
  function departureAction(f,type){
    const d=f.departure;
    if(type==='departure-cancel'){
      delete f.departure;
      return true;
    }
    if(type==='departure-wait'&&d.stage==='start'){
      d.stage='wait';return true;
    }
    if(type==='departure-coast'&&f.lunar.handoff==='manual'&&!f.controls.lit&&!f.lunar.braking&&
       (d.stage==='cutoff'||d.stage==='near')&&f.moon.height>10000&&!f.moon.bound){
      // With propulsion off, hold the present inertial axis for efficient coast steps.
      setReference(f,true);
      d.stage=d.stage==='near'?'approach':'cruise';
      d.coastStart=f.t;d.inward=0;d.far=false;d.manualWarp=false;
      return true;
    }
    return false;
  }
  function departureCommand(f,type){
    const d=f.departure;
    if(type==='moon-auto-land'||type==='moon-brake'){delete f.departure;return;}
    if(type==='moon-takeover'){
      d.stage=d.stage==='window'?'turn':'free';
    }else if(type==='ignite'){
      d.ignition=f.t;d.stage='burn';
    }else if(type==='stop'){
      d.stage='cutoff';
    }else if(type==='control'&&['cruise','approach','near'].includes(d.stage)){
      d.stage='cutoff';d.pause=true;
    }
  }
  function step(s,request,table,report){
    const f=s.flight,l=f.lunar,t=f.t,end=flightLimit(f);
    processEvents(s,table,report);
    if(s.phase==='ended')return 0;
    if(l.handoff==='clearing'&&P.clear(f)){
      const gap=dot(add(f.eci.slice(0,3),f.releasedService.eci.slice(0,3),-1),f.releasedService.axis);
      const safe=stable(f.moon)&&gap>P.services[f.releasedService.key].height+.4;
      l.handoff='ready';
      if(!safe){l.handoff='manual';l.clearanceWarning=true;s.serviceHold=true;return 0;}
      command(s,{type:'moon-auto-land'},table,report,true);
    }
    const auto=l.handoff==='auto'?autoLanding(s,table,report):null;
    const lateral=l.handoff==='manual'?manualBrake(f):auto?.lateral;
    const lateralFlow=lateral?flow(norm(lateral),LANDER_RCS.isp):0;
    const mult=l.landingMission?launcher(f).scale:1;
    const core=coreSettings(f),booster=P.burning(f)?mult*P.BOOSTER.thrust*f.craft.boosters:0;
    const boostFlow=flow(booster,P.BOOSTER.isp);
    const before=lunarDistance(table,f,t,f.eci);
    const radius=norm(f.eci.slice(0,3)),height=radius-P.R;
    const maneuver=l.maneuver,planned=l.guided?(l.sequence[l.next]?.[0]??Infinity):Infinity;
    const cut=l.cutoff??Infinity,deadline=maneuver?(maneuver.active?maneuver.end:maneuver.aligning?maneuver.start:maneuver.start-TURN_LEAD):Infinity;
    const guidedAscent=l.guided&&!f.capsule.detached&&(!l.landingMission||t<l.transferCutoff);
    // A pitch slope changes at each knot. Sampling across a knot makes insertion depend on frame timing.
    const pitchKnot=guidedAscent?(PITCH.find(point=>point[0]>t+1e-8)?.[0]??Infinity):Infinity;
    const trimEnd=RETURN_PITCH_TRIM.at(-1)[0];
    const knot=guidedAscent&&(l.groundReturn||l.landingMission)&&t<trimEnd-1e-8?Math.min(pitchKnot,trimEnd):pitchKnot;
    const nearEarth=radius<=20000000;
    const capture=l.capturePhase==='burn',align=l.capturePhase==='align';
    const target=!P.clear(f)?f.axis:auto?.axis??(l.landingMission?(align||capture?guidanceAxis(f,t,f.eci,table):l.handoff==='manual'?lunarManualAxis(f,table,f.eci):f.axis):manualAxis(f,f.eci));
    const turning=turningCapsule(f,target);
    const fine=core.force>0||booster>0||height<120000||maneuver?.aligning||turning||align||
      landingApproach(l)&&before.height<3000||f.upperStage?.status==='flying'&&f.upperStage.orbit?.height<120000;
    const maxStep=fine?.1:nearEarth?2:before.height<=NEAR?5:60;
    const d=f.departure;
    const gate=d?.stage==='wait'?d.start+5200:d?.stage==='turn'?d.start+5220:Infinity;
    const dt=Math.min(request,maxStep,gate-t,!P.clear(f)?f.clearAt-t:Infinity,planned-t,cut-t,deadline-t,knot-t,
      core.flow+lateralFlow?core.fuel/(core.flow+lateralFlow):Infinity,boostFlow?f.boosters.fuel*f.craft.boosters/boostFlow:Infinity,end-t);
    if(dt<=1e-9){
      if(t>=end-1e-8)finish(s,'ephemeris-end',report);
      return 0;
    }
    const guidedInjection=!l.landingMission&&l.guided&&f.capsule.detached&&l.next<l.sequence.length&&f.controls.lit;
    const inertialTurn=f.capsule.detached&&!guidedInjection;
    const turn=inertialTurn?capsuleTurn(f,target,dt):null;
    const nextAxis=turn?turn.axis:slew(f.axis,target,dt);
    const axis=guidedAscent||guidedInjection||capture?(time,q)=>guidanceAxis(f,time,q,table):
      ()=>maneuver?.active?maneuver.axis:unit(add(f.axis,nextAxis));
    const m0=flightMass(f);
    const m=time=>m0-(core.flow+boostFlow+lateralFlow)*(time-t);
    const area=l.entry?recoveryArea(f,returnAir(f,f.eci)):
      f.capsule.detached?1.5:(P.CORE_DRAG_AREA+(P.attached(f)?.35*f.craft.boosters*Math.PI*.65**2:0))*mult**(2/3)*(l.carrier?.k??1)**(1/3);
    const derivative=dynamics(table,l,area,m,core.force+booster,axis,lateral);
    const at=duration=>C.rk4(derivative,t,f.eci,duration);
    let h=dt,q=at(dt),after=lunarDistance(table,f,t+dt,q),reason;
    const locate=predicate=>firstCrossing(dt,time=>predicate(at(time),time));
    // Sample foot positions and tilt at the same instant as the contact velocity.
    const feetAt=(state,time,contact=false)=>{
      const pose=time===dt?turn:capsuleTurn(f,target,time);
      return moonSurface({service:f.service,axis:pose.axis,bodyRight:pose.right},moonMotion(table,f,t+time,state),contact);
    };
    if(l.entry&&returnClearance(f,q,t+dt)<=0){
      h=locate((state,time)=>returnClearance(f,state,t+time)<=0);
      const state=at(h),contact=returnAir(f,state);
      f.capsule.touchdown={normal:Math.abs(contact.radial),tangent:Math.sqrt(Math.max(0,contact.speed**2-contact.radial**2)),slope:0};
      reason=contact.speed<20?'landed':'earth-impact';
      const direction=S.direction(surfaceVector(C.earthFrame(epoch(f)+t+h),state.slice(0,3)));
      const [lon,lat]=S.geographic(...direction);
      l.landing={lon,lat,speed:contact.speed,water:S.waterAt(...direction)};
    }else if(landingApproach(l)&&after.height<C.MOON_RELIEF_LIMIT+(f.service?14:FOOT_SPREAD*2+FOOT_HEIGHT)&&feetAt(q,dt).clearance<=0){
      h=locate((state,time)=>feetAt(state,time).clearance<=0);
      const contact=feetAt(at(h),h,true);
      l.touchdown=contact;
      reason=f.service?'moon-impact':landingOutcome(contact);
    }else if(!landingApproach(l)&&after.height<=0){
      h=locate((state,time)=>lunarDistance(table,f,t+time,state).height<=0);
      reason='moon-impact';
    }else if(f.craft.service&&f.capsule.detached&&height>120000&&norm(q.slice(0,3))-P.R<=120000){
      h=locate(state=>norm(state.slice(0,3))-P.R<=120000);
      reason='service-return';
    }else if(!l.landingMission&&!l.entry&&f.capsule.detached&&height>120000&&norm(q.slice(0,3))-P.R<=120000){
      h=locate(state=>norm(state.slice(0,3))-P.R<=120000);
      reason='return-entry';
    }else if(f.status!=='pad'&&norm(q.slice(0,3))<P.R){
      h=locate(state=>norm(state.slice(0,3))<=P.R);
      reason='earth-impact';
    }else if(f.capsule.detached&&before.rate<0&&after.rate>=0){
      const time=locate((state,time)=>lunarDistance(table,f,t+time,state).rate>=0);
      const nearest=at(time),sample=lunarDistance(table,f,t+time,nearest);
      if(!l.closest||sample.height<l.closest.height){
        const moon=table.body(epoch(f)+t+time,0).slice(0,3);
        const farSide=dot(add(nearest.slice(0,3),moon,-1),unit(moon));
        l.closest={...sample,t:t+time,fuel:f.capsule.fuel-core.flow*time,farSide};
        if(sample.height<=NEAR)report?.('lunar-closest',t+time,f);
      }
    }else if(!l.landingMission&&!l.returning&&l.closest?.height<=NEAR&&before.height<=NEAR&&after.height>NEAR){
      h=locate((state,time)=>lunarDistance(table,f,t+time,state).height>NEAR);
      reason=l.freeReturn?'return-coast':l.closest.height>=3000000&&l.closest.height<=10000000?'flyby':'lunar-pass';
    }
    if(d&&!reason&&d.stage!=='arrived'&&d.stage!=='missed'&&
      l.handoff==='manual'&&!f.controls.lit&&before.height>NEAR&&radius>2e7){
      const rate=(state,time)=>{
        const solar=add(state,table.body(epoch(f)+t+time,1),-1);
        return dot(solar.slice(0,3),solar.slice(3))/norm(solar.slice(0,3));
      };
      const next=rate(q,dt),fast=d.stage==='cruise'||d.stage==='approach';
      const threshold=d.stage==='cruise'&&d.rate< -500&&next>=-500?-500:0;
      if(d.rate<threshold&&next>=threshold){
        h=locate((state,time)=>rate(state,time)>=threshold);
        if(fast)departureStop(f,threshold?'near':'arrived');
        else d.stage='missed';
      }else if(fast){
        d.far=true;
        d.inward=next<0?d.inward+1:0;
        if(after.height<=NEAR||norm(q.slice(0,3))<=2e7||next>=0||turning&&t-d.coastStart>10)
          departureStop(f,'interrupted');
      }
    }
    if(h!==dt){q=at(h);after=lunarDistance(table,f,t+h,q);}
    if(f.status==='pad'&&norm(q.slice(0,3))<=P.R){
      const frame=C.earthFrame(epoch(f)+t+h),r=scale(C.fromColumns(frame,station),P.R);
      q=[...r,...C.spin(frame[2],r)];
    }else if(f.status==='pad'){
      f.status='flying';
      report?.('liftoff',t+h,f);
    }
    const actualTurn=inertialTurn?(h===dt?turn:capsuleTurn(f,target,h)):null;
    const attitude=guidedAscent||guidedInjection||capture?axis(t+h,q):h===dt?nextAxis:slew(f.axis,target,h);
    const torque=actualTurn?actualTurn.torque:pointBody(f,attitude);
    if(actualTurn){f.axis=actualTurn.axis;f.bodyRight=actualTurn.right;f.turnVelocity=actualTurn.velocity;}
    f.rcsTranslation=lateral?[
      dot(lateral,f.bodyRight)/LANDER_RCS.thrust,
      -dot(lateral,cross(f.bodyRight,f.axis))/LANDER_RCS.thrust
    ]:null;
    f.rcsAxes=null;f.rcsDirection=0;
    if(turning&&norm(torque)>1e-8){
      // The scene uses east/up/north. Reverse the axial-vector sign across that reflection.
      const x=dot(torque,f.bodyRight),z=-dot(torque,cross(f.bodyRight,f.axis));
      f.rcsAxes=[x,z];
      f.rcsDirection=Math.sign(Math.abs(x)>Math.abs(z)?x:z);
    }
    advanceDrops(f,table,t,h);
    f.eci=q;
    f.t=t+h;
    if(reason==='moon-impact'){
      if(l.touchdown){
        l.impact={point:l.touchdown.point,speed:Math.hypot(l.touchdown.vertical,l.touchdown.horizontal),mass:flightMass(f)};
      }else{
        const {up,center,velocity}=moonMotion(table,f,f.t,q);
        l.impact={point:C.toColumns(C.moonFrame(center),up),speed:norm(velocity),mass:flightMass(f)};
      }
    }
    if(reason||pathSampleDue(q,after,l.trail.at(-1),f.t-l.lastTrail,f.t<1000?5:1400,l.trailStride??1)){
      if(l.trail.length>=MAX_PATH_POINTS){
        l.trail=l.trail.filter((_,i)=>i%2===0);
        l.trailStride=(l.trailStride??1)*2;
      }
      l.trail.push(q.slice(0,3));
      l.lastTrail=f.t;
    }
    if(!l.landingMission&&after.height<NEAR&&f.t-(l.flybyAt??-Infinity)>120){
      const history=l.flybyTrail??=[];
      if(history.length>=1200)history.shift();
      history.push(moonRelative(table,f,f.t,q).slice(0,3));
      l.flybyAt=f.t;
    }
    if(l.landingMission&&after.height<MOON_MAP_HEIGHT){
      const track=l.moonTrail??={points:[],lastTime:f.t,stride:1};
      const relative=moonRelative(table,f,f.t,q).slice(0,3);
      if(reason||!track.points.length||pathSampleDue(relative,after,track.points.at(-1),f.t-track.lastTime,30,track.stride)){
        if(track.points.length>=MAX_PATH_POINTS){
          track.points=track.points.filter((_,i)=>i%2===0);
          track.stride*=2;
        }
        track.points.push(relative);
        track.lastTime=f.t;
      }
    }else if(l.moonTrail)l.moonTrail=null;
    f.maxHeight=Math.max(f.maxHeight,norm(q.slice(0,3))-P.R);
    if(d&&!reason){
      if(f.t>=gate-1e-8)departureStop(f,d.stage==='wait'?'window':'ignite');
      if(d.stage==='cruise'&&!d.far&&f.t-d.coastStart>7*C.DAY)departureStop(f,'interrupted');
    }
    const remaining=core.fuel-(core.flow+lateralFlow)*h;
    const fuel=remaining<=1e-8?0:remaining;
    if(P.feeding(f)){
      f.service.fuel=fuel;
      if(P.clear(f))f.service.wing=Math.min(1,f.service.wing+Math.max(0,f.t-Math.max(t,f.clearAt??t))/3);
    }else if(f.capsule.detached)f.capsule.fuel=fuel;
    else f.fuel[f.active]=fuel;
    if(fuel<=1e-8){
      f.controls.lit=false;
      if(d?.stage==='burn')departureStop(f,'cutoff');
      if(l.cutoff>f.t+1e-8)l.cutoff=null;
    }
    if(boostFlow){
      const reserve=Math.max(0,f.boosters.fuel-boostFlow*h/f.craft.boosters);
      f.boosters.fuel=reserve;
      if(reserve<=1e-8)f.boosters.status='spent';
    }
    if(l.entry){
      const thermalReason=updateRecovery(f,h,report);
      if(!reason)reason=thermalReason;
    }
    sync(f,table);
    updateTurnCap(f,table);
    if(l.landingMission&&l.capturePhase==='settle'&&f.capsule.detached&&!l.handoff&&!stable(f.moon))l.unstable=true;
    if(reason==='return-entry'||reason==='return-coast'){
      if(reason==='return-entry'){
        const air=returnAir(f,f.eci);
        l.entry={t:f.t,speed:air.speed,angle:Math.asin(air.radial/air.speed)/DEG};
        f.controls.lit=false;
        f.capsule.chute.armed=true;
        l.cutoff=l.maneuver=null;
      }else l.returning=true;
      log(f,reason);
      report?.(reason,f.t,f);
      reason=null;
    }
    if(reason==='landed'){
      const r=f.eci.slice(0,3);
      f.eci=[...r,...C.spin(l.pole,r)];
      sync(f,table);
    }
    if(reason)finish(s,reason,report);
    else{
      const lit=f.controls.lit;
      processEvents(s,table,report);
      if(lit!==f.controls.lit&&f.capsule.detached)sampleSolar(f,table.body(epoch(f)+f.t,1),after);
      if(s.phase!=='ended'){
        if(t+h>=end-1e-8)finish(s,'ephemeris-end',report);
        else if(f.status!=='pad')s.phase=f.controls.lit||P.burning(f)?'ascent':'coast';
      }
    }
    return h;
  }
  function advance(s,seconds,budget,table,report){
    const start=s.flight.t;
    let steps=0;
    while(s.phase!=='ended'&&steps<budget&&seconds-(s.flight.t-start)>1e-9){
      if(s.flight.departure?.pause||!step(s,seconds-(s.flight.t-start),table,report))break;
      steps++;
    }
    return {elapsed:s.flight.t-start,steps};
  }
  function transfer(table,freeReturn=false){
    const s={flight:open(preset(),table),phase:freeReturn?'coast':'pad'};
    if(freeReturn){
      const f=s.flight;
      f.eci=RETURN_STATE.slice();
      pointBody(f,unit(f.eci.slice(3)));
      f.controls.mode='hold';
      f.active=1;
      f.separated=f.capsule.detached=true;
      f.capsule.fuel=30-INSERTION_FUEL;
      f.boosters.status='jettisoned';
      f.fuel=[0,0];
      f.status='flying';
      Object.assign(f.lunar,{freeReturn:true,epoch:RETURN_EPOCH,pole:C.earthFrame(RETURN_EPOCH)[2],mapAxes:null,
        guided:false,sequence:[],trail:[f.eci.slice(0,3)]});
      sync(f,table);
    }else command(s,{type:'ignite'},table);
    // Reuse the verified launch and injection, including propellant and the live discarded stages.
    advance(s,TRANSFER_START,20000,table);
    const f=s.flight;
    if(s.phase!=='coast'||Math.abs(f.t-TRANSFER_START)>1e-7||!f.capsule.detached||f.controls.lit){
      throw Error('Unable to prepare the lunar transfer');
    }
    f.lunar.shortcut=true;
    return f;
  }
  const guidanceLocked=f=>f.lunar.landingMission?f.lunar.handoff!=='manual':f.lunar.guided&&f.lunar.next<f.lunar.sequence.length;
  const canTakeOver=f=>!f.lunar.landingMission&&!f.lunar.entry&&!f.lunar.outcome&&!f.lunar.maneuver&&
    (guidanceLocked(f)||f.lunar.freeReturn&&!f.lunar.manual);
  function command(s,action,table,report,automatic=false){
    const f=s.flight,l=f.lunar;
    if(s.phase==='ended'||l.entry)return false;
    const type=action.type,value=action.value;
    if(type?.startsWith('departure-'))return !!f.departure&&departureAction(f,type);
    if(l.landingMission){
      if(f.craft.service){
        if(!automatic){
          checks.delete(f);
          if(l.clearanceWarning)delete l.clearanceWarning;
          if(type!=='service-land')approvals.delete(f);
        }
        if(type==='ignite'&&!P.clear(f)||type==='moon-brake'&&(f.service||!P.clear(f)))return false;
        if(type==='service-release'||type==='service-land'){
          if(!['ready','manual'].includes(l.handoff)||!P.clear(f)||f.controls.lit||l.braking)return false;
          const auto=type==='service-land';
          const approval=approvals.get(f);
          approvals.delete(f);
          if(auto&&(!approval||approval.q!==f.eci||approval.t!==f.t||approval.key!==f.service?.key))return false;
          if(f.service){
            if(!P.release(f))return false;
            sync(f,table);
            log(f,'service-release');
            report?.('service-release',f.t,f);
            if(auto){l.handoff='clearing';return true;}
            return true;
          }
          if(!auto)return false;
          l.handoff='ready';
          return command(s,{type:'moon-auto-land'},table,report,true);
        }
        if(type==='moon-auto-land'&&(f.service||!P.clear(f)))return false;
      }
      if(type==='moon-brake'&&l.handoff==='manual'&&f.moon.surface.height<=approachHeight&&f.capsule.fuel>1e-8){
        l.braking=!l.braking;
        if(!l.braking)f.rcsTranslation=null;
        return true;
      }
      if(type==='moon-interrupt'&&l.handoff==='auto'){
        l.handoff='manual';
        updateManualHeading(f,moonMotion(table,f,f.t,f.eci));
        f.rcsTranslation=null;
        // Hold the current inertial axis until a new attitude is commanded.
        f.controls.mode='hold';
        l.auto.hoverSince=null;
        return true;
      }
      if(type==='moon-resume'&&l.handoff==='manual'&&l.auto&&l.auto.phase!=='no-site'&&f.capsule.fuel>0){
        const a=l.auto;
        // A pilot may have passed a braking gate or drifted away from the survey.
        if(a.phase==='coast'&&f.moon.height<19200)a.phase='brake';
        if(a.origin&&a.site&&a.phase==='final'&&f.moon.surface.height>120)a.phase='translate';
        a.since=f.t;
        l.handoff='auto';
        l.braking=false;
        l.heading=null;
        f.rcsTranslation=null;
        f.controls.mode='hold';
        return true;
      }
      if(l.handoff==='ready'&&(type==='moon-takeover'||type==='moon-auto-land')){
        if(f.departure)departureCommand(f,type);
        l.handoff=type==='moon-takeover'?'manual':'auto';
        if(l.handoff==='manual'){
          updateManualHeading(f,moonMotion(table,f,f.t,f.eci));
          setReference(f,false);
        }
        l.guided=false;
        l.capturePhase=null;
        if(l.handoff==='auto'){
          l.auto={phase:'deorbit',since:f.t};
          log(f,'moon-auto-deorbit');
          report?.('moon-auto-deorbit',f.t,f);
        }
        return true;
      }
      if(l.handoff!=='manual'&&!(automatic&&type==='ignite'&&f.status==='pad'))return false;
      if(l.handoff==='manual'&&!['ignite','stop','control'].includes(type))return false;
    }
    if(type==='manual'&&canTakeOver(f)){
      l.guided=false;
      l.manual=true;
      Object.assign(f.controls,{mode:'hold',angle:f.pitch});
    }else if(type==='ignite'&&(!guidanceLocked(f)||f.status==='pad')&&!f.controls.lit&&coreSettings(f).fuel>1e-8&&!l.maneuver){
      f.controls.lit=true;
      if(f.boosters?.status==='ready')f.boosters.status='burning';
      s.phase='ascent';
      report?.('ignite',f.t,f);
    }else if(type==='stop'&&f.controls.lit){
      l.guided=false;
      if(l.maneuver)f.controls.throttle=l.maneuver.previousThrottle;
      f.controls.lit=false;
      l.cutoff=l.maneuver=null;
      log(f,'cutoff');
      report?.('cutoff',f.t,f);
    }else if(type==='control'&&!guidanceLocked(f)&&!l.maneuver){
      if(action.key==='throttle'&&Number.isFinite(value)&&value>=0&&value<=1)f.controls.throttle=value;
      else if(action.key==='reference'&&['local','inertial'].includes(value))setReference(f,value==='inertial');
      else if(action.key==='angle'&&Number.isFinite(value)&&value>=0&&value<360){
        const fixed=f.controls.mode==='inertial'||action.reference==='inertial';
        Object.assign(f.controls,{mode:'tilt',angle:value});
        if(fixed){
          f.controls.fixedAxis=l.handoff==='manual'?lunarManualAxis(f,table,f.eci):
            localAxis(f.eci.slice(0,3),l.pole,value,l.bearing);
          f.controls.mode='inertial';
        }
      }
      else if(action.key==='bearing'&&Number.isFinite(value)&&value>=0&&value<360)l.bearing=value;
      else if(action.key==='mode'&&DIRECTIONS.includes(value))f.controls.mode=value;
      else return false;
    }else if(type==='lunar-cutoff'&&!guidanceLocked(f)&&f.controls.lit&&!l.maneuver&&Number.isFinite(value)&&value>f.t&&value<=flightLimit(f)){
      l.cutoff=value;
    }else if(type==='lunar-cancel'&&l.cutoff!==null){
      l.cutoff=null;
    }else if(type==='lunar-cancel'&&l.maneuver&&!l.maneuver.active){
      l.maneuver=null;
    }else if(type==='lunar-correction'&&f.capsule.detached&&!guidanceLocked(f)&&!f.controls.lit&&!l.maneuver&&f.orbit.height>=120000){
      const {start,duration,throttle,direction}=action;
      if(!Number.isFinite(start)||start<f.t+TURN_LEAD+.1||!Number.isFinite(duration)||duration<.01||
        start+duration>flightLimit(f)||!Number.isFinite(throttle)||throttle<.01||throttle>1||!DIRECTIONS.includes(direction)||
        flow(THRUST*throttle,ISP)*duration>f.capsule.fuel||norm(burnAxis(f.eci,direction))<.5)return false;
      l.maneuver={start,end:start+duration,direction,throttle,previousThrottle:f.controls.throttle};
    }else if(canRequestSeparation(f,type)&&separate(f,type)){
      l.cutoff=null;
      log(f,type);
      report?.(type,f.t,f);
    }else return false;
    if(f.departure)departureCommand(f,type);
    if(l.groundReturn&&(type==='manual'||type==='stop'||type==='ignite'&&f.t>0))l.modified=true;
    sync(f,table);
    updateTurnCap(f,table);
    return true;
  }
  function warpLimit(f){
    const d=f.departure;
    if(d){
      if(d.stage==='turn')return 20;
      if(d.stage==='window')return 1;
      if((d.stage==='cruise'||d.stage==='approach')&&d.inward>=2&&d.rate<0&&!f.controls.lit&&!f.lunar.turnCapped&&
         !f.lunar.maneuver&&!f.lunar.braking&&!f.pendingSeparation&&norm(f.turnVelocity||[0])<1e-8&&
         norm(f.eci.slice(0,3))>2e7&&f.moon.height>NEAR)return 200000;
    }
    if(f.lunar.landingMission){
      if(!P.clear(f))return 1;
      if(f.lunar.handoff==='ready')return 1000;
      if(f.lunar.handoff==='manual'&&f.controls.lit&&!f.lunar.turnCapped&&!f.lunar.braking&&
         f.moon.height>50000&&f.orbit.height>20000000)return 100;
      if(f.lunar.handoff==='manual'&&f.moon.surface.height<=approachHeight){
        const h=f.moon.surface.height;
        return h<=50?1:h<=200?2:5;
      }
      if(f.lunar.handoff==='auto'){
        if(['survey','translate','final'].includes(f.lunar.auto.phase)||f.moon.height<244)return 1;
        return f.lunar.auto.phase==='coast'?30:20;
      }
      if(['align','burn'].includes(f.lunar.capturePhase))return 20;
      if(!f.controls.lit&&!f.lunar.turnCapped&&f.orbit.height>20000000&&f.moon.height>ENCOUNTER_WARP_HEIGHT)return 50000;
    }
    if(f.t<6&&!f.separated)return 1;
    if(f.lunar.entry)return f.capsule.chute.phase==='stowed'||f.lunar.groundReturn&&f.lunar.air?.agl<150?20:100;
    if(f.controls.lit||P.burning(f)||f.orbit.height<120000||f.lunar.maneuver?.aligning)return 20;
    if(f.lunar.turnCapped)return 20;
    return f.capsule.detached&&f.orbit.height>=20000000&&f.moon.height>ENCOUNTER_WARP_HEIGHT
      ?50000:1000;
  }
  const localForecast=f=>f.lunar.landingMission&&f.moon.height<MOON_MAP_HEIGHT&&
    (landingApproach(f.lunar)||f.moon.bound&&f.moon.ha<500000);
  // Snapshot a single cutoff state before yielding. A running burn changes the
  // live craft between slices, including the attitude of its landing feet.
  function* lunarCoast(f,table,rapid){
    const points=[],times=[],events={},clearances=[];
    let t=f.t,q=f.eci,sample=lunarDistance(table,f,t,q);
    const end=Math.min(t+Math.min(f.moon.period?1.02*f.moon.period:10800,10800),flightLimit(f));
    const drift=(time,state)=>[...state.slice(3),...C.gravity(table,epoch(f)+time,state.slice(0,3))];
    const terrain=C.MOON_RELIEF_LIMIT+(f.service?14:FOOT_SPREAD*2+FOOT_HEIGHT);
    const clearance=(time,state)=>moonSurface(f,moonMotion(table,f,time,state)).clearance;
    const hits=(time,state)=>lunarDistance(table,f,time,state).height<=terrain&&clearance(time,state)<=0;
    const relative=(time,state)=>moonRelative(table,f,time,state).slice(0,3);
    points.push(relative(t,q));times.push(t);clearances.push(f.moon.surface?.height??sample.height);
    for(let index=0;t<end&&index<2400;index++){
      // Shorten steps during a low pass, including a shallow grazing trajectory.
      const coarse=rapid?32:10;
      const lowStep=sample.height<terrain?Math.max(.05,Math.min(2,60/Math.max(1,sample.speed))):
        sample.height<500?3:sample.height<3000?8:coarse;
      const dt=Math.min(end-t,lowStep);
      const at=h=>C.rk4(drift,t,q,h),next=at(dt);
      const after=lunarDistance(table,f,t+dt,next);
      let duration=dt;
      if(sample.rate<0&&after.rate>=0||sample.rate>0&&after.rate<=0){
        const key=sample.rate<0?'peri':'apo';
        const h=firstCrossing(dt,x=>lunarDistance(table,f,t+x,at(x)).rate*sample.rate<=0,12);
        const position=relative(t+h,at(h));
        if(key==='peri'&&norm(position)-C.MOON_RADIUS<=terrain&&hits(t+h,at(h)))duration=h;
        else events[key]??={t:t+h,position,height:norm(position)-C.MOON_RADIUS};
      }
      if(duration<dt||after.height<=terrain&&hits(t+dt,next)){
        const h=firstCrossing(duration,x=>hits(t+x,at(x)),22);
        const position=relative(t+h,at(h));
        events.contact={t:t+h,position,height:0};
        points.push(position);times.push(t+h);clearances.push(0);
        break;
      }
      q=next;t+=dt;sample=after;
      points.push(relative(t,q));times.push(t);
      clearances.push(sample.height<1500?clearance(t,q):sample.height);
      if(index%24===23)yield;
    }
    return {points,times,localMoon:true,events,clearances};
  }
  function* forecast(f,table,rapid=false){
    if(localForecast(f))return yield* lunarCoast({...f},table,rapid);
    const start=f.t,l=f.lunar,end=Math.min(start+(l.groundReturn?14*C.DAY:FORECAST_SPAN),flightLimit(f)),position=q=>q.slice(0,3);
    const derivative=(t,q)=>[...q.slice(3),...C.gravity(table,epoch(f)+t,position(q))];
    let t=start,q=f.eci.slice(),moon=lunarDistance(table,f,t,q),closest=null,entry=null;
    let points=[position(q)],times=[t],sampled=start,count=0,stride=1;
    function record(state,time){
      if(points.length>=MAX_PATH_POINTS){
        points=points.filter((_,i)=>i%2===0);
        times=times.filter((_,i)=>i%2===0);
        stride*=2;
      }
      points.push(position(state));times.push(time);sampled=time;
    }
    while(t<end){
      const earth=norm(position(q))-P.R;
      const dt=Math.min(end-t,earth<14000000?2:moon.height<NEAR?15:120);
      const at=h=>C.rk4(derivative,t,q,h),next=at(dt);
      const sample=lunarDistance(table,f,t+dt,next);
      if(norm(position(next))-P.R<=120000||sample.height<=0){
        const moonContact=sample.height<=0;
        const hit=firstCrossing(dt,h=>moonContact?lunarDistance(table,f,t+h,at(h)).height<=0:norm(position(at(h)))-P.R<=120000,22);
        if(!moonContact)entry={t:t+hit};
        record(at(hit),t+hit);
        break;
      }
      if(moon.rate<0&&sample.rate>=0){
        let lo=0,hi=dt;
        for(let i=0;i<20;i++){
          const mid=(lo+hi)/2;
          if(lunarDistance(table,f,t+mid,at(mid)).rate>=0)hi=mid;
          else lo=mid;
        }
        const nearest=at(hi);
        const minimum={...lunarDistance(table,f,t+hi,nearest),t:t+hi,position:position(nearest)};
        if(!closest||minimum.height<closest.height)closest=minimum;
      }
      const ends=!l.freeReturn&&!l.landingMission&&closest?.height<=NEAR&&moon.height<=NEAR&&sample.height>NEAR;
      t+=dt;q=next;moon=sample;
      if(ends||t>=end||pathSampleDue(q,moon,points.at(-1),t-sampled,900,stride))record(q,t);
      if(ends)break;
      if(++count%48===0)yield;
    }
    return {points,times,closest,entry};
  }
  // Forecast samples are geocentric. Subtract the Moon at each sample's own
  // epoch, not the current Moon, to avoid drawing an apparent collision.
  function moonForecast(f,table,forecast){
    if(forecast.localMoon)return forecast;
    const points=[],times=[];
    for(let i=0;i<forecast.points.length;i++){
      const t=forecast.times[i];
      if(t<f.t)continue;
      const p=moonRelative(table,f,t,forecast.points[i]).slice(0,3);
      if(norm(p)>NEAR+C.MOON_RADIUS)break;
      points.push(p);times.push(t);
    }
    return {points,times};
  }
  function skyFrame(f){return {sun:f.sky.sun,moon:f.sky.moon,moonNorth:f.sky.moonNorth,angle:0};}
  function trajectory(f,points){return points.map(point=>{
    const [right,up,depth]=C.toColumns(f.lunar.mapAxes,point);
    return [up,right,depth];
  });}
  const flightUtc=f=>C.utc(epoch(f)+f.t);
  return Object.freeze({epoch,departureRate,preflight,solarTrail,LAUNCH,FAST_WARP,engineSpec,LANDING_LIMITS,landingGrade,landingOutcome,approachHeight,MOON_RADIUS:C.MOON_RADIUS,MOON_MAP_HEIGHT,LANDER,utc:C.utc,flightUtc,flightLimit,localPitch,preset,compatible,open,openLanding,openMoonOrbit,landingCapacity,transfer,advance,command,warpLimit,guidanceLocked,canTakeOver,canRequestSeparation,nextSeparation,skyFrame,stageSample,boosterSample,trajectory,forecast,localForecast,moonForecast});
});
