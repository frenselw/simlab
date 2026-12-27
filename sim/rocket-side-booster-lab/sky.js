(function(root,factory){const node=typeof module==='object'&&module.exports,api=factory(node?require('./surface.js'):root.RocketSurface);if(node)module.exports=api;else root.RocketSky=api;})(typeof window==='undefined'?globalThis:window,function(S){
  'use strict';
  const START=Date.UTC(2026,0,1),YEAR_END=Date.UTC(2027,0,1),DEFAULT_START=Date.UTC(2026,2,20,20);
  const STEP=21600000,COUNT=1489,DEG=Math.PI/180,DAY=86400000,MOON_RADIUS_KM=1737.4;
  const unit=v=>{const length=Math.hypot(...v);return v.map(x=>x/length);};
  const delta=(a,b)=>a.map((x,i)=>x-b[i]);
  const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);

  function departure(date,time){
    if(!/^2026-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return null;
    const iso=date+'T'+time,utc=Date.parse(iso+':00Z');
    return Number.isFinite(utc)&&utc>=START&&utc<YEAR_END&&new Date(utc).toISOString().slice(0,16)===iso?utc:null;
  }

  function validate(data){
    if(data?.start!==START||data.step!==STEP)throw Error('Invalid ephemeris time grid');
    for(const [series,min,max]of [[data.sun,145e6,155e6],[data.moon,340000,420000]]){
      if(!Array.isArray(series)||series.length!==COUNT*3||!series.every(Number.isInteger))throw Error('Invalid ephemeris vectors');
      for(let i=0;i<series.length;i+=3){
        const range=Math.hypot(series[i],series[i+1],series[i+2]);
        if(range<min||range>max)throw Error('Invalid ephemeris distance');
      }
    }
    return data;
  }

  function sidereal(utc){
    // USNO approximate sidereal time, with UTC in place of UT1.
    const day=utc/DAY-10957.5,midnight=Math.floor(day+.5)-.5,hours=(day-midnight)*24;
    const mean=6.697375+.065709824279*midnight+1.0027379*hours+.0000258*(day/36525)**2;
    const nutation=(-.000319*Math.sin((125.04-.052954*day)*DEG)-.000024*Math.sin(2*(280.47+.98565*day)*DEG))*Math.cos((23.4393-.0000004*day)*DEG);
    return ((mean+nutation)%24)*15*DEG;
  }

  function at(data,utc){
    const index=(utc-START)/STEP;
    if(!data||!Number.isFinite(index)||index<0||index>COUNT-1)return null;
    const lo=Math.min(COUNT-2,Math.floor(index)),fraction=index-lo,angle=sidereal(utc),c=Math.cos(angle),s=Math.sin(angle);
    function body(series){
      const [x,y,z]=[0,1,2].map(i=>series[3*lo+i]+fraction*(series[3*(lo+1)+i]-series[3*lo+i]));
      return S.fromGeocentric(c*x+s*y,-s*x+c*y,z);
    }
    return {sun:body(data.sun),moon:body(data.moon),angle};
  }

  function observe(frame,observer){
    const toSun=delta(frame.sun,observer),toMoon=delta(frame.moon,observer),sun=unit(toSun),moon=unit(toMoon),moonLight=unit(delta(frame.sun,frame.moon));
    return {sun,moon,moonLight,sunRadius:695700/Math.hypot(...toSun),moonRadius:MOON_RADIUS_KM/Math.hypot(...toMoon),phase:(1-dot(moon,moonLight))/2};
  }

  const clamp=x=>Math.max(-1,Math.min(1,x));
  function phaseFlux(degrees){
    const a=Math.min(180,Math.abs(degrees)),t=Math.max(0,(a-150)/30);
    // V-band phase law (Krisciunas & Schaefer 1991, eq. 9), tapered at new Moon.
    return 10**(-.4*(.026*a+4e-9*a**4))*(1-t*t*(3-2*t));
  }

  // Fraction of the Sun visible from one point on the Moon. All angles in radians.
  function visibleSun(d,s,e){
    if(d>=e+s)return 1;
    if(d<=Math.abs(e-s))return Math.max(0,1-(e/s)**2);
    const x=(d*d+s*s-e*e)/(2*d);
    const lens=s*s*Math.acos(clamp(x/s))+e*e*Math.acos(clamp((d-x)/e))-d*Math.sqrt(Math.max(0,s*s-x*x));
    return Math.max(0,Math.min(1,1-lens/(Math.PI*s*s)));
  }

  // Integrate the penumbra over the projected lunar disc, not only its centre.
  function eclipseLight(angle,sunRadius,earthRadius,moonRadius,rings=4){
    if(angle>=earthRadius+sunRadius+moonRadius)return 1;
    if(angle+moonRadius<=earthRadius-sunRadius)return 0;
    let sum=0;
    for(let i=0;i<rings;i++){
      const r=moonRadius*Math.sqrt((i+.5)/rings);
      for(let j=0;j<2*rings;j++){
        const phi=(j+.5*(i%2))*Math.PI/rings;
        sum+=visibleSun(Math.hypot(angle+r*Math.cos(phi),r*Math.sin(phi)),sunRadius,earthRadius);
      }
    }
    return sum/(2*rings*rings);
  }

  function moonlight(frame){
    if(!frame)return {phase:0,visibility:1,flux:0};
    const d=Math.hypot(...frame.moon),toSun=delta(frame.sun,frame.moon),s=Math.hypot(...toSun);
    if(!(d>6371&&s>695700))return {phase:0,visibility:1,flux:0};
    const angle=Math.acos(clamp(-dot(frame.moon,toSun)/(d*s)));
    const visibility=eclipseLight(angle,Math.asin(695700/s),Math.asin(6371/d),MOON_RADIUS_KM/d);
    const phase=phaseFlux(angle/DEG);
    return {phase,visibility,flux:phase*visibility};
  }

  return Object.freeze({moonlight,phaseFlux,eclipseLight,visibleSun,DEFAULT_START,departure,validate,at,observe});
});
