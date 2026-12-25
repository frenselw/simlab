import * as THREE from './vendor/three-0.185.1/three.module.min.js';

// One repeatable strip for distant atmospheric forms. The actual terrain, Sun
// and Moon are rendered separately. Coordinates are angles, not screen pixels.
export function paintHorizon(ctx,w,h,rng,studio=false){
  ctx.scale(w/1536,h/512);
  const oval=(x,y,rx,ry,color,angle=0)=>{
    ctx.fillStyle=color;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,0,2*Math.PI);ctx.fill();
  };
  const gradient=ctx.createLinearGradient(0,0,0,512);
  for(const [t,c] of [[0,'#2287ca'],[.42,'#49b6e7'],[.74,'#96e1ed'],[.9,'#fff6d6'],[1,'#ffe6c1']])gradient.addColorStop(t,c);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,1536,512);
  for(let i=0;i<70;i++)oval(rng()*1450+43,80+rng()*350,rng()*42+.2,rng()*2+.2,'#f5ffff45',-.04);
  // Build distinct banks of sunlit cumulus with flat, blue-grey undersides.
  function bank(x,y,size){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    const lobes=[[-110,-11,25],[-70,-21,37],[-38,-38,44],[5,-56,61],[52,-31,39],[82,-17,32],[118,-10,18]];
    const tufts=[];
    for(const [cx,cy,r] of lobes){
      tufts.push([cx,cy,r]);
      for(let i=0;i<16;i++){
        const a=Math.PI*(1+rng()),d=r*(.74+.25*rng());
        tufts.push([cx+d*Math.cos(a),cy+d*Math.sin(a),r*(.08+.28*rng())]);
      }
    }
    ctx.beginPath();ctx.rect(-165,-165,330,171);ctx.clip();
    for(const [cx,cy,r] of tufts)oval(cx,cy,r*1.1,r,'#fffef2');
    for(const [cx,cy,r] of tufts)oval(cx-3,cy+9,r*.98,r*.97,'#effbfc');
    for(const [cx,cy,r] of tufts)oval(cx-5,cy+25+r*.17,r*.93,r*.85,'#c1e6f3');
    for(const [cx,cy,r] of lobes)oval(cx-12,cy+45,r*1.22,r*.62,'#add8ed');
    for(let i=0;i<26;i++)oval(rng()*220-110,-rng()*16,5+rng()*33,.5+2*rng(),'#eefcfc91',-.035);
    ctx.restore();
    oval(x-25*size,y+9*size,117*size,1.8*size,'#f6ffffbb');
  }
  for(const x of [75,284,460,645,839,1012,1180,1404])bank(x,395+rng()*30,.31+rng()*.28);
  for(const row of [[156,269,.92],[405,238,.62],[552,268,1.15],[737,241,.24],[966,261,1.38],[1238,265,.69],[1403,225,.74]])bank(row[0],row[1]+(rng()-.5)*55,row[2]*(.75+rng()*.45));
  if(!studio)return;
  // Broken ridgelines in the haze, with cool shadow and a warm lit shoulder.
  for(let layer=0;layer<3;layer++){
    const colors=[['#91bdcf','#c3d9d7'],['#669eb3','#95c7c5'],['#498b93','#77b6aa']][layer];
    const height=[124,85,43][layer];
    const tops=Array.from({length:17},()=>rng()*height);
    if(!layer)tops.splice(5,7,37,80,49,27,67,94,49);
    tops[0]=tops[16]=height*.4;
    let rough=0;
    for(let x=0;x<1536;x++){
      const i=Math.floor(x/96),f=x/96-i;
      rough=(rough+rng()*3-1.5)*.94;
      const y=356+layer*27-(tops[i]*(1-f)+tops[i+1]*f)+rough*Math.min(1,x/10,(1536-x)/10);
      ctx.fillStyle=colors[0];ctx.fillRect(x,y,1,512-y);
      if(tops[i]>tops[i+1]){
        const face=Math.min(f*3.1,1-f);
        ctx.fillStyle=colors[1];ctx.fillRect(x,y,1,face*height*.48+rng()*3);
      }
    }
    const mist=ctx.createLinearGradient(0,350+layer*27-height,0,379+layer*27);
    mist.addColorStop(0,'#def5ef00');mist.addColorStop(1,'#daf4ea90');
    ctx.fillStyle=mist;ctx.fillRect(0,0,1536,512);
  }
}

// Twelve side profiles and four broken cloud tops. Keep the same texture
// area as the old sky strip. Padding keeps neighbouring banks out of mipmaps.
export function paintCloudAtlas(ctx,w,h,rng){
  ctx.scale(w/1024,h/512);
  function oval(x,y,a,b,color,angle=0){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,a,b,angle,0,2*Math.PI);ctx.fill();
  }
  for(let tile=0;tile<16;tile++){
    const top=tile>=12,kind=tile%4;
    ctx.save();ctx.translate((tile%4)*256,Math.floor(tile/4)*128);
    ctx.beginPath();ctx.rect(6,6,244,116);ctx.clip();
    const puffs=[],peaks=[];
    const peak=52+148*rng(),width=kind===1?29:53;
    const count=[11,9,14,7][kind];
    for(let i=0;i<count;i++){
      const t=i/(count-1),x=29+198*t+(rng()-.5)*10;
      const mass=Math.exp(-(((x-peak)/width)**2));
      const radius=(9+12*Math.sin(Math.PI*t)+mass*11)*(.69+rng()*.42);
      const tall=kind===1?mass*35:kind===0?mass*20:kind===2?4:0;
      const y=top?64+Math.sin(t*6+tile)*12+(rng()-.5)*29:89-tall-rng()*10;
      const rx=radius*(kind===3?1.45:1),ry=radius*(top?1:kind===3?.29:kind===2?.54:1);
      peaks.push([x,y,rx,ry]);
      for(let k=0;k<10;k++){
        const a=Math.PI*(top?rng()*2:1+rng()),d=.70+.25*rng(),r=.11+.35*rng();
        puffs.push([x+Math.cos(a)*rx*d,y+Math.sin(a)*ry*d,rx*r,ry*r]);
      }
    }
    if(!top){
      for(let k=0;k<8;k++)oval(52+rng()*152,95+rng()*6,8+rng()*38,.35+1.05*rng(),'#d9f3ffae',-.02);
      ctx.beginPath();ctx.rect(6,6,244,90);ctx.clip();
    }
    // Lay the shadow in as a connected mass, then paint lifted edges and
    // individual, sun-facing shelves. Thin strokes trail the wind.
    for(const [x,y,a,b] of peaks.concat(puffs)){
      oval(x,y,a,b,top?'#c2daef':'#96bfdf');
    }
    for(const [x,y,a,b] of peaks){
      oval(x+1,y-b*.19,a*.97,b*.89,'#c8e6f3');
      oval(x+3,y-b*.36,a*.87,b*.72,'#f0fafb');
      oval(x+6,y-b*.55,a*.72,b*.56,'#fffdeb');
    }
    for(const [x,y,a,b] of puffs){
      oval(x+1,y-b*.14,a,b*.93,y>85&&!top?'#c5e3f2':'#edf9fc');
      oval(x+2,y-b*.37,a*.82,b*.62,'#fffef3');
    }
    for(let i=0;i<10;i++)oval(38+rng()*180,(top?38:76)+rng()*(top?53:19),4+rng()*21,.4+rng()*1.2,'#faffff82',-.045);
    ctx.restore();
  }
}
export function paintWorkshop(ctx,w,h,rng){
  ctx.save();paintHorizon(ctx,w,h*.55,rng,true);ctx.restore();
  for(let layer=0;layer<3;layer++){
    const tree=layer===0?'#428989':layer===1?'#42866d':'#64934f';
    for(let x=0;x<w;x++){
      const y=h*(.389+.046*layer+.036*Math.sin(x*.018+3*layer)+.018*Math.cos(x*.01));
      ctx.fillStyle=tree;ctx.fillRect(x,y,1,h-y);
      if(rng()<.12){
        const r=2+rng()*10;
        ctx.beginPath();ctx.ellipse(x,y,r*.77,r,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#f3ff964a';ctx.beginPath();ctx.arc(x-2,y-r*.45,r*.45,0,Math.PI*2);ctx.fill();
      }
    }
  }
  ctx.fillStyle='#acce62';
  ctx.beginPath();ctx.moveTo(0,h*.52);ctx.quadraticCurveTo(w*.6,h*.66,w,h*.52);
  ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();
  for(let i=0;i<180;i++){ctx.fillStyle='#fbfcab80';ctx.fillRect(rng()*w,h*(.61+rng()*.36),rng()*27,1);}
}
export function paintFloor(x,w,h){
  x.fillStyle='#75999a';x.fillRect(0,0,w,h);
  for(let y=0;y<h;y+=32)for(let a=0;a<w;a+=32){
    x.fillStyle=(a+y)%64?'#a3bdb5':'#abc4b8';x.fillRect(a,y,31.5,31.5);
  }
  x.translate(256,256);
  x.strokeStyle='#447077';x.lineWidth=6;x.strokeRect(-93,-93,186,186);
  x.strokeStyle='#fff1b5';x.lineWidth=2;x.strokeRect(-89,-89,178,178);
  for(let i=0;i<4;i++){
    x.fillStyle='#385967';x.fillRect(-33,-96,66,8);
    for(let j=0;j<8;j++){
      x.fillStyle='#ffbd55';x.fillRect(-31+j*8,-96,4,8);
    }
    x.fillStyle='#fffeec';x.fillRect(-2,-84,4,20);
    x.rotate(Math.PI/2);
  }
  x.fillStyle='#335e742e';x.transform(1,0,-.55,1,0,0);
  for(let i=-270;i<300;i+=95)x.fillRect(i,-256,18,512);
}

// All blades and petals share one buffer. Build once in local metres, draw
// only a prefix of the same distribution on lower quality settings.
export function createMeadow(rng){
  const positions=[],colors=[],tips=[],color=new THREE.Color();
  function vertex(x,y,z,c,light,tip){
    positions.push(x,y,z);color.set(c).multiplyScalar(light);
    colors.push(color.r,color.g,color.b);tips.push(tip);
  }
  const counts=[];
  for(let i=0;i<910;i++){
    const angle=rng()*Math.PI*2,r=12.3+Math.pow(rng(),1.5)*95;
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
    if((x>14&&x<40&&z>-4&&z<31)||(x>5&&Math.abs(z-x*.29)<11)||(z<0&&z>-30&&Math.abs(x)<3)||Math.hypot(x+10,z)<3)continue;
    const gold=rng()<.35,flower=rng()<.22;
    for(let j=0;j<5;j++){
      const px=x+rng()*2-1,pz=z+rng()*2-1,h=.2+rng()*.62,b=.065+rng()*.12,a=rng()*6.28;
      const dx=b*Math.cos(a),dz=b*Math.sin(a),lean=rng()*.4;
      const leaf=gold?'#dfec58':'#76c742';
      vertex(px-dx,-.08,pz-dz,leaf,.15,0);vertex(px+dx,-.08,pz+dz,leaf,.15,0);
      vertex(px+lean,h,pz+.07,leaf,1.5,1);
      if(flower&&j<2){
        const petal=gold?'#ffbc26':'#fffde5';
        vertex(px+lean-.14,h,pz,petal,1.5,1);vertex(px+lean+.14,h,pz+.08,petal,1.5,1);
        vertex(px+lean,h+.22,pz,petal,2,1);
      }
    }
    counts.push(tips.length);
  }
  const geometry=new THREE.BufferGeometry();
  for(const [name,data,size] of [['position',positions,3],['color',colors,3],['tip',tips,1]])
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(data,size));
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide,vertexColors:true});
  const wind={value:0},growth={value:1};
  material.onBeforeCompile=shader=>{
    shader.uniforms.uWind=wind;shader.uniforms.uGrowth=growth;
    shader.vertexShader='attribute float tip;uniform float uWind,uGrowth;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      transformed.y=mix(-.09,position.y,uGrowth);
      transformed.x+=uGrowth*tip*.23*sin(position.x*.48+position.z*.26+uWind);`);
  };
  const meadow=new THREE.Mesh(geometry,material);
  meadow.update=(strength,quality,time)=>{
    meadow.visible=strength>.005;
    if(!meadow.visible)return;
    wind.value=time*1.9;
    growth.value=strength;
    geometry.setDrawRange(0,counts[Math.floor((counts.length-1)*[1,.6,.27][quality])]);
  };
  return meadow;
}
