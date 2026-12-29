(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.RocketParts=api;})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const R=6371000,MU=3.986004418e14,G0=9.80665;
  const PAYLOADS=[150],CORE_DRAG_AREA=.35*3.14;
  const ENGINES=[{name:'大推力引擎',dry:500,thrust:600000,isp:300,color:'#ee895c'},{name:'高效率引擎',dry:150,thrust:80000,isp:340,color:'#50b5ad'},{name:'均衡型引擎',dry:250,thrust:250000,isp:320,color:'#6488bd'}];
  const BOOSTER=Object.freeze({thrust:120000,dry:300,fuel:3000,isp:250});
  const boosterMounts=count=>[[-1,0],[1,0],[0,-1],[0,1]].slice(0,count||0);
  const attached=f=>f.boosters&&f.boosters.status!=='jettisoned',burning=f=>attached(f)&&f.boosters.status==='burning';
  const clone=v=>JSON.parse(JSON.stringify(v));
  const emptyStage=()=>({engine:null,small:0,large:0});
  const emptyCraft=variant=>({payload:variant,stages:[emptyStage()],separator:false,capsule:false});
  const tanks=s=>s.order?s.order.split('').map(k=>({s:'small',m:'medium',l:'large'})[k]):[...Array(s.large).fill('large'),...Array(s.medium||0).fill('medium'),...Array(s.small).fill('small')];
  function setTanks(s,list){s.small=list.filter(k=>k==='small').length;s.medium=list.filter(k=>k==='medium').length;s.large=list.filter(k=>k==='large').length;if(!s.medium)delete s.medium;const order=list.map(k=>({small:'s',medium:'m',large:'l'})[k]).join('');if(order==='l'.repeat(s.large)+'m'.repeat(s.medium||0)+'s'.repeat(s.small))delete s.order;else s.order=order;}
  const capacity=s=>1500*s.small+3000*(s.medium||0)+6000*s.large;
  const dry=s=>100*s.small+200*(s.medium||0)+400*s.large+(ENGINES[s.engine]?.dry||0);
  const hasCapsule=c=>c.capsule!==false,stageComplete=s=>s.engine!==null&&s.small+(s.medium||0)+s.large>0;
  const bodyComplete=c=>c.stages.length>0&&c.stages.every(stageComplete)&&c.separator===(c.stages.length===2);
  const complete=c=>bodyComplete(c)&&hasCapsule(c);
  // Check the source as well as the destination. Reordering tanks within
  // one stage never removes a booster support from that stage.
  function transferBlock(c,from,part,to){
    if(from===to)return null;
    if(part==='separator'&&to===null){
      const upper=c.stages[1];
      if(upper&&(c.service||hasCapsule(c)||upper.engine!==null||tanks(upper).length))return 'separator';
    }
    if(from===0&&c.boosters&&typeof part==='string'&&(part.startsWith('engine-')||
      (['small','medium','large'].includes(part)&&tanks(c.stages[0]).length===1)))return 'boosters';
    return null;
  }
  function canFit(c,stage,part){if(part==='service')return stage===c.stages.length-1&&bodyComplete(c);if(c.service&&part==='separator')return false;const s=c.stages[stage];if(part==='boosters')return stage===0&&(c.boosters||0)<4&&stageComplete(c.stages[0]);if(part==='capsule')return stage===c.stages.length-1&&bodyComplete(c)&&!hasCapsule(c);if(part==='separator')return stage===0&&c.stages.length===1&&stageComplete(c.stages[0])&&!hasCapsule(c);return Boolean(s&&(['engine-0','engine-1','engine-2'].includes(part)?s.engine===null:['small','medium','large'].includes(part)&&s.engine!==null&&!hasCapsule(c)&&s.small+(s.medium||0)+s.large<4));}
  const services=Object.freeze({
    standard:Object.freeze({name:'標準型',dry:200,fuel:1200,thrust:20000,isp:330,height:3.6,span:8,scale:2}),
    deep:Object.freeze({name:'深空型',dry:500,fuel:4000,thrust:60000,isp:450,height:5.6,span:12,scale:4})
  });
  const serviceSpec=key=>Object.hasOwn(services,key)?services[key]:null;
  function install(f,key,orbit=false){
    const spec=serviceSpec(key);
    if(!spec)throw Error('Unknown service configuration');
    f.craft.service=key;
    f.service={key,fuel:spec.fuel,wing:orbit?1:0,heat:0};
  }
  const serviceMass=f=>f.service?services[f.service.key].dry+f.service.fuel:0;
  const feeding=f=>f?.capsule?.detached&&f.service;
  const podFuel=f=>feeding(f)?f.service.fuel:f.capsule.fuel;
  const clear=f=>!(f.t<f.clearAt-1e-8);
  const canRelease=f=>feeding(f)&&f.status==='flying'&&!f.controls.lit&&clear(f)&&!f.pendingSeparation&&
    !f.carrierClose&&(f.lunar?Math.hypot(...(f.turnVelocity||[0])):Math.abs(f.angularVelocity||0))<=.002;
  function release(f){
    if(!canRelease(f))return false;
    const sm=f.service,spec=services[sm.key],lunar=!!f.lunar;
    const mass=serviceMass(f),pod=(lunar?220:180)+f.capsule.fuel,share=mass/(mass+pod);
    const q=lunar?f.eci:f.state,axis=lunar?f.axis:[Math.cos(f.attitude),Math.sin(f.attitude),0];
    const [x,y,z]=axis,[a,b,c]=lunar?f.turnVelocity||[0,0,0]:[0,0,f.angularVelocity||0];
    const tangent=[b*z-c*y,c*x-a*z,a*y-b*x];
    const body={...sm,kind:'service',dry:spec.dry,status:'flying',start:f.t,t:f.t,axis:axis.slice(),attitude:f.attitude,state:f.state.slice()};
    if(lunar){body.eci=q.slice();body.bodyRight=f.bodyRight.slice();}
    const tail=lunar?body.eci:body.state;
    for(let i=0;i<3;i++){
      const dv=axis[i]*.5+tangent[i]*(spec.height+3.25)/2;
      q[i]+=axis[i]*spec.height;
      q[i+3]+=share*dv;
      tail[i+3]-=(1-share)*dv;
    }
    f.releasedService=body;
    delete f.service;
    f.clearAt=f.t+2;
    f.controls.throttle=0;
    f.controls.mode='hold';
    return true;
  }
  function mass(f,fuel=f.fuel){
    const design=!f.releasedService&&serviceSpec(f.craft?.service);
    const extra=f.service?serviceMass(f):design?design.dry+design.fuel:0;
    if(f.capsule?.detached)return 180+f.capsule.fuel+extra;
    return extra+(hasCapsule(f.craft)?(f.capsule?180+f.capsule.fuel:PAYLOADS[f.craft.payload]):0)+f.craft.stages.reduce((sum,s,i)=>sum+(f.separated&&i===0?0:dry(s)+(fuel[i]||0)),0)+(f.craft.separator&&!f.separated?60:0)+(attached(f)?f.craft.boosters*(BOOSTER.dry+f.boosters.fuel):0);}
  function twr(c){if(!complete(c))return 0;const f={capsule:{fuel:30},craft:c,fuel:c.stages.map(capacity),separated:false,boosters:c.boosters?{status:'ready',fuel:BOOSTER.fuel}:null};return (ENGINES[c.stages[0].engine].thrust+(c.boosters||0)*BOOSTER.thrust)/(mass(f)*MU/R**2);}
  return Object.freeze({services,serviceSpec,install,serviceMass,feeding,podFuel,canRelease,release,clear,BOOSTER,boosterMounts,attached,burning,R,MU,G0,PAYLOADS,CORE_DRAG_AREA,ENGINES,clone,emptyStage,emptyCraft,tanks,setTanks,capacity,dry,hasCapsule,stageComplete,bodyComplete,complete,canFit,transferBlock,mass,twr});
});
