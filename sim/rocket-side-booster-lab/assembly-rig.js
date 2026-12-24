import * as T from './vendor/three-0.185.1/three.module.min.js';

// Workshop units are metres. All pivots, tools and temporary offsets stay
// outside the flight model and use the existing painted hangar material.
const {clamp,lerp,smootherstep:ease}=T.MathUtils;
const PI=Math.PI;
const rest=s=>({x:3.72,y:s<0?5.64:4.78,z:-2.65,jaw:.43});
function blend(a,b,t){
  return {x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t),jaw:lerp(a.jaw,b.jaw,t)};
}

export function createRig(root,table,paint){
  const {batch,box,drum,bar,ink,dark,steel,white,gold,sun,teal,lamp}=paint;
  const moving=[];
  function piece(name,parent=root){
    const mesh=batch(parent);
    mesh.name=name;
    mesh.geometry.computeBoundingBox();
    moving.push(mesh);
    return mesh;
  }
  function pivot(x,r){
    drum(ink,x,0,0,r,1.06,true);
    for(const sign of [-1,1]){
      drum(white,x,0,.55*sign,r*.77,.1,true);
      drum(teal,x,0,.61*sign,r*.56,.05,true);
      drum(lamp,x,0,.65*sign,r*.26,.05,true);
    }
  }
  function link(length,base){
    box(ink,length/2,0,0,length,.83,.76);
    box(gold,length/2,.04,0,length,.65,.92);
    box(base?sun:white,length/2,.13,0,length-.42,.18,.96);
    for(let i=0;i<3;i++)box(ink,.96+i*.19,-.14,0,.08,.25,.97,-.3);
    pivot(0,base?.78:.65);
    if(!base)pivot(length,.5);
    return piece(base?'shoulder':'elbow');
  }
  const arms=[-1,1].map(s=>{
    const x=s*7.15,z=-2.65;
    drum(ink,x,-.73,z,2,.14);drum(steel,x,.05,z,1.45,1.42);
    drum(white,x,.64,z,1.48,.48);drum(teal,x,.96,z,1.19,.24);
    box(white,x,0,z+1.45,.76,.31,.08);box(teal,x,0,z+1.51,.62,.14,.05);
    const base=piece('rail-base');
    box(dark,0,.5,0,1.18,1,1);
    for(const dx of [-.5,.5])box(gold,dx,.5,.53,.13,1,.14);
    box(lamp,0,.5,.53,.13,1,.12);
    const rail=piece('lift');rail.position.set(x,.98,z);
    const a=4.1,b=3.7,upper=link(a,true),lower=link(b,false);
    box(dark,s*.63,0,0,.9,.38,.46);
    box(white,s*.41,0,0,.56,.81,.85);
    box(teal,s*.41,0,0,.29,.84,.9);
    box(lamp,s*.41,0,.46,.17,.48,.04);
    const hand=piece('wrist');
    const jaws=[-1,1].map(j=>{
      box(ink,s*.2,0,0,.62,.14,.64);
      box(gold,s*.02,-j*.045,0,.23,.15,.69);
      box(lamp,-s*.09,-j*.05,0,.06,.13,.62);
      return piece('jaw',hand);
    });
    function pose(p){
      // Two-link analytic IK in the vertical plane through shoulder and wrist.
      // The telescoping carriage follows tall builds instead of scaling links.
      const y=1.52+Math.max(0,p.y-4.9),dx=s*(p.x+1.2)-x,dz=p.z-z;
      const reach=Math.hypot(dx,dz),dy=p.y-y,r=Math.hypot(reach,dy);
      const yaw=Math.atan2(-dz,dx),pitch=Math.atan2(dy,reach);
      const alpha=pitch+Math.acos(clamp((a*a+r*r-b*b)/(2*a*r),-1,1));
      const beta=pitch-Math.acos(clamp((b*b+r*r-a*a)/(2*b*r),-1,1));
      rail.scale.y=y-.96;
      upper.position.set(x,y,z);
      upper.rotation.set(0,yaw,alpha,'YXZ');
      lower.position.set(a,0,0).applyQuaternion(upper.quaternion).add(upper.position);
      lower.rotation.set(0,yaw,beta,'YXZ');
      hand.position.set(s*p.x,p.y,p.z);
      jaws[0].position.y=-p.jaw;jaws[1].position.y=p.jaw;
      arm.poseNow=p;
    }
    const arm={s,base,upper,lower,hand,pose};
    pose(rest(s));return arm;
  });

  // Travelling crosshead below the existing overhead rails.
  box(gold,0,.45,0,28.8,.75,.94);
  box(sun,0,.82,0,29,.12,1.04);
  for(let i=-9;i<=9;i++)box(ink,i*1.5,.46,.49,.1,.61,.05);
  box(ink,0,0,0,2.75,.45,1.58);box(teal,0,.34,.62,2.28,.94,.44);
  box(lamp,0,.35,.85,1.45,.15,.06);
  const bridge=piece('lifting-beam');
  for(const x of [-.58,.58])box(ink,x,.5,0,.074,1,.074);
  const cables=piece('hoist-lines');
  box(gold,0,.42,0,2.12,.57,.83);
  for(let j=-2;j<=2;j++)box(dark,j*.37,.42,.43,.13,.49,.04,-.37);
  for(const s of [-1,1]){
    bar(ink,s*.64,.28,s*1.49,-.43,0,.18,.32);
    box(white,s*1.49,-.57,0,.19,.52,.56);
    box(teal,s*1.49,-.8,0,.21,.19,.6);
  }
  const hook=piece('lifting-clamp');
  // A taller bridle straddles the capsule antenna, with pads on the hull.
  for(const s of [-1,1]){
    box(ink,s*1.56,-1.38,.04,.18,1.66,.41);
    box(teal,s*1.42,-2.22,.04,.47,.28,.58);
  }
  const bridle=piece('capsule-grips',hook);
  function lift(tip,top,x=0){
    const y=Math.max(top+3.8,tip+2,12);
    bridge.position.set(0,y,-.12);
    hook.position.set(x,tip,-.12);
    cables.position.set(x,tip+.62,-.12);
    cables.scale.y=y-tip-.62;
  }
  const glow=new T.Mesh(new T.TorusGeometry(1,.039,6,48),
    new T.MeshBasicMaterial({color:0xffdf7d,transparent:true,depthWrite:false,toneMapped:false}));
  glow.rotation.x=PI/2;glow.visible=false;root.add(glow);
  const sparks=new T.InstancedMesh(new T.OctahedronGeometry(.055),glow.material,14);
  sparks.visible=false;sparks.frustumCulled=false;root.add(sparks);
  const opposite=glow.clone();root.add(opposite);
  // Cheap projected wrist shadows on the turntable. A single instanced
  // draw avoids allocating real-time shadow maps in the workshop.
  const shadow=new T.InstancedMesh(new T.CircleGeometry(1,24),
    new T.MeshBasicMaterial({color:0x112e39,opacity:.24,transparent:true,depthWrite:false}),2);
  shadow.frustumCulled=false;root.add(shadow);
  const shade=new T.Object3D();
  shade.rotation.x=-PI/2;
  function projectShadows(){
    arms.forEach(({s,poseNow:p},i)=>{
      const r=1+p.y*.025;
      shade.position.set(s*(p.x+.5)-.25,.024,p.z-.1);
      shade.scale.set(1.02*r,.53*r,1);shade.updateMatrix();
      shadow.setMatrixAt(i,shade.matrix);
    });
    shadow.instanceMatrix.needsUpdate=true;
  }
  const marker=new T.Object3D();
  function latch(y,radius,q,side=0){
    glow.visible=sparks.visible=q>0&&q<1;
    opposite.visible=glow.visible&&!!side;
    if(!glow.visible)return;
    glow.position.set(side,y,0);
    glow.scale.setScalar(radius+.055+.15*q);
    opposite.scale.copy(glow.scale);
    opposite.position.set(-side,y,0);
    glow.material.opacity=1-q*q;
    for(let i=0;i<sparks.count;i++){
      const angle=i*2.4,r=radius+.1+(1+i%3*.32)*q;
      marker.position.set((i%2?side:-side)+r*Math.cos(angle),y+q*(1+i%4*.22)-q*q,r*Math.sin(angle));
      marker.scale.set(1,2.4,1);marker.rotation.z=angle;marker.updateMatrix();
      sparks.setMatrixAt(i,marker.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;
  }
  function park(){
    for(const arm of arms)arm.pose(rest(arm.s));
    projectShadows();
    bridge.visible=cables.visible=hook.visible=false;table.rotation.y=0;
    opposite.visible=glow.visible=sparks.visible=false;
  }
  park();

  const data=o=>o.userData.part;
  const bounds=o=>new T.Box3().setFromObject(o);
  let job=null,preview=null,last=-Infinity,retreat=null;

  function finish(){
    if(job){
      const {rocket,old,item,upper,boosters}=job;
      if(item)item.position.setScalar(0);
      for(const o of upper)o.position.y=0;
      for(const [o,start] of boosters){o.position.copy(start);o.visible=true;}
      for(const [o,z] of job.rear)o.position.z=z;
      rocket.rotation.y=0;
      if(old){root.remove(old);job.dispose(old);}
    }
    job=retreat=preview=null;
    park();
  }
  function interrupt(){
    const from=arms.map(a=>a.poseNow);
    finish();
    arms.forEach((a,i)=>a.pose(from[i]));
    projectShadows();
    retreat={from,start:performance.now()};
  }
  function capture(){
    return {poses:arms.map(a=>a.poseNow),snap:retreat?.snap||null};
  }
  function prepare(action,rocket,previous,craft,dispose,chime,initial){
    const remove=action.type==='transfer'&&action.to===null;
    const part=action.part==='engine'?'engine-'+action.value:action.part||action.type;
    const stage=remove?action.from:action.to??action.stage;
    const old=remove?previous:null;
    const parts=(old||rocket).userData.parts;
    const items=parts.filter(o=>data(o).part===part&&(stage==null||data(o).stage===stage));
    let at=action.at;
    if(action.type==='transfer'&&action.from===action.to){
      const source=previous.userData.parts.find(o=>data(o).part===part&&data(o).stage===stage&&data(o).ordinal===action.ordinal);
      if(source&&at>data(source).index)at--;
    }
    const item=remove?items.find(o=>data(o).ordinal===(action.ordinal??0)):
      at!=null?items.find(o=>data(o).index===at):items.at(-1);
    if(!item)return false;
    const now=performance.now(),quick=now-last<430;
    last=now;
    const booster=part==='boosters',turn=booster&&!remove&&craft.boosters===4;
    const box=bounds(item),base=box.min.y,top=box.max.y,h=top-base;
    const upper=booster?[]:parts.filter(o=>o!==item&&data(o).part!=='boosters'&&bounds(o).min.y>base+.18);
    const boosters=booster?item.children.filter(o=>remove||o.userData.booster>=(turn?2:0)).map(o=>[o,o.position.clone()]):[];
    const tower=(old||rocket).userData.height;
    if(old){
      // The detached piece owns its original resources until the lift clears.
      for(const o of old.children)o.visible=o===item;
      root.add(old);
    }
    const moved=remove?upper.map(o=>rocket.userData.parts.filter(p=>data(p).part===data(o).part&&data(p).stage===data(o).stage)
      .find(p=>data(p).ordinal===data(o).ordinal-(data(o).part===part&&data(o).stage===stage?1:0))).filter(Boolean):upper;
    const seated=!remove&&(initial.snap===part||action.type==='transfer'||(upper.length&&craft.boosters===4&&base<7.25));
    const duration=quick ? .34 : turn ? (seated ? .94 : 1.32) : seated ? .48 :
      remove ? .79 : booster ? 1.05 : part.startsWith('engine') ? .9 : part==='capsule' ? .84 : .76;
    const shielded=!booster&&!!craft.boosters&&base<7.25;
    const hasPod=parts.some(o=>data(o).part==='capsule');
    // During an interior repair with four boosters the rear mount slides
    // out on its trolley, clearing the service lane behind the tower.
    const rear=remove&&shielded&&craft.boosters===4?
      rocket.userData.boosters.children.filter(o=>o.userData.booster===2).map(o=>[o,o.position.z]):[];
    job={rocket,old,item,upper:moved,boosters,dispose,chime,part,tower,base,h,top,booster,turn,remove,
      from:initial.poses,start:now,duration,latched:false,seated,shielded,hasPod,rear,frame:0};
    retreat=preview=null;
    poseJob(0);
    return !!old;
  }
  function poseJob(t){
    const j=job;
    const {rocket,item,upper,boosters,tower,base,h,top,part,booster,turn,remove}=j;
    const enter=ease(t,0,turn&&j.seated?.48:.27),leave=ease(t,.72,1);
    const travel=ease(t,turn?.32:.23,.67);
    const offset=j.seated?0:remove?travel:1-travel;
    // Preserve headroom when the camera's normal height comes from the
    // shorter, already committed stack. Ease out once the clamp has cleared.
    const headroom=booster||j.seated?0:upper.length?3:4.2;
    j.frame=tower+headroom;
    j.settle=ease(t,.68,1);
    const height=base+h*.5;
    const engine=part.startsWith('engine');
    let x=1.46,y=height,z=0;
    if(booster){
      table.rotation.y=rocket.rotation.y=turn?PI/2*(ease(t,0,.31)-ease(t,.76,1)):0;
      for(const [o,start] of boosters){
        o.position.copy(start);
        const index=o.userData.booster;
        const sign=index%2?1:-1;
        o.visible=j.seated||!turn||t>=.26;
        const shift=sign*offset*2.1;
        if(index<2)o.position.x+=shift;else o.position.z+=shift;
      }
      x=3.08+offset*2.1;y=3.44;
    }else{
      const middle=upper.length>0;
      const gap=middle&&!j.seated?ease(t,0,.22)*(1-ease(t,.68,.85))*.62:0;
      const liftHeight=middle?gap*.5:offset*(engine?1.95:2.8);
      item.position.y=liftHeight;
      if(middle)item.position.z=-offset*3.65;
      for(const [o,start] of j.rear)o.position.z=start-3.7*ease(t,0,.21)*(1-ease(t,.75,1));
      const shift=gap+(remove?h*(1-ease(t,.69,.9)):0);
      for(const o of upper)o.position.y=shift;
      y=height+liftHeight;z=item.position.z;
      if(engine){x=1.34;y=base+1.78+liftHeight;}
      if(part==='capsule')y=base+1.45+liftHeight;
      // Brace the booster housings while the overhead clamp supports the stack.
      if(j.shielded){x=3.08;y=3.46;z=0;}
      if(!j.seated){
        bridge.visible=cables.visible=hook.visible=true;
        bridle.visible=j.hasPod;
        const anchor=middle?tower+shift-(remove?h:0):top+liftHeight;
        const release=middle&&remove?.9:.7;
        // Arriving parts are already hanging from the crane. On removal
        // keep the clamp attached as the part leaves the work zone.
        const approach=middle||remove?1-ease(t,0,.17):0;
        const retract=middle||!remove?ease(t,release,1):0;
        lift(anchor+.28+(approach+retract)*Math.max(9,tower*.65),tower);
      }
    }
    // A jaw supports the shell only after aligning. Leave the front of
    // the join clear so it stays readable from the default phone camera.
    for(const [i,arm] of arms.entries()){
      const p={x,y,z,jaw:lerp(.5,part==='separator'?.22:.29,ease(t,.12,.26)-ease(t,.69,.8))};
      const contact=blend(j.from[i],p,enter);
      arm.pose(blend(contact,rest(arm.s),leave));
    }
    projectShadows();
    const lock=remove?.19:j.seated&&!turn?.34:.67;
    if(!j.latched&&t>=lock){j.latched=true;j.chime?.();}
    latch(booster?3.5:base,booster?.69:1.46,(t-lock+.04)/(booster?.13:.29),booster?2.4:0);
  }
  function aim(target){
    if(job&&target)finish();
    if(!target){
      if(preview)retreat={start:performance.now(),from:arms.map(a=>a.poseNow),snap:preview.target.snap?preview.target.part:null};
      preview=null;return;
    }
    retreat=null;
    const key=[target.part,target.y,target.snap].join('/');
    if(preview?.key===key)return;
    preview={key,start:performance.now(),from:arms.map(a=>a.poseNow),target};
  }
  function advance(now){
    if(job){
      const t=(now-job.start)/(job.duration*1000);
      if(t>=1){if(!job.latched)job.chime?.();finish();}
      else poseJob(Math.max(t,0));
      return true;
    }
    const state=preview||retreat;
    if(!state||state.done)return false;
    const t=ease(now-state.start,0,190),target=state.target;
    arms.forEach(({pose,s},i)=>{
      const p=target?{x:target.part==='boosters'||target.shielded?3.47:target.snap?1.94:3.26,y:target.shielded?3.5:target.y,z:target.snap?0:-1.7,jaw:.56}:rest(s);
      pose(blend(state.from[i],p,t));
    });
    projectShadows();
    if(t===1){state.done=true;if(retreat)retreat=null;}
    return true;
  }
  return {arms,moving,prepare,finish,capture,interrupt,aim,advance,framing(normal){return job?lerp(Math.max(normal,job.frame),normal,job.settle):normal;},get active(){return job?.part||null;}};
}
