import * as THREE from './vendor/three-0.185.1/three.module.min.js';

// Static painted geometry. Bake the skylights and the darker undersides once,
// so even a fully detailed bay needs no extra lights or shadow maps.
export function createHangar(){
  const root=new THREE.Group(),hall=new THREE.Group();
  root.add(hall);
  const ink='#1b3645',dark='#294c60',steel='#508097',trim='#84aeb9',white='#e4f1e9',
    gold='#ffa938',sun='#ffdc74',teal='#128982',lamp='#a6fff4',glass='#80d5e2';
  const cube=new THREE.BoxGeometry(),tube=new THREE.CylinderGeometry(1,1,1,16),
    disk=new THREE.CylinderGeometry(1,1,1,80);
  const mat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  // World-space shafts from the high side windows. The two colour bands
  // follow the geometry under rotation, rather than tinting the whole screen.
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 bayPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbayPosition=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 bayPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 p=bayPosition;
      float u=p.x+p.y*.72+p.z*.39;
      float sun=smoothstep(.0,.5,u+6.)*(1.-smoothstep(.0,.34,u+2.1))
        +smoothstep(.0,.17,u+1.65)*(1.-smoothstep(.0,.32,u-1.8))
        +smoothstep(.0,.36,u-6.)*(1.-smoothstep(.0,.52,u-7.9));
      float soft=smoothstep(-8.,5.,-p.x+.34*p.y);
      vec3 light=mix(vec3(.66,.86,.98),vec3(1.24,1.18,1.01),soft);
      light+=vec3(.57,.43,.19)*sun;
      float rim=smoothstep(5.,9.,length(p.xz));
      float ao=1.-.47*(1.-smoothstep(6.6,8.3,length(p.xz)))*step(6.5,length(p.xz));
      ao*=1.-.42*(1.-smoothstep(1.35,2.75,length(vec2(abs(p.x)-7.15,p.z+2.65))));
      light*=mix(ao,1.,smoothstep(-.78,.01,p.y));
      vec3 lit=diffuseColor.rgb*light;
      float haze=.32*smoothstep(6.,28.,length(p.xz))+.055*rim;
      diffuseColor.rgb=mix(lit,vec3(.36,.66,.69),haze);
      diffuseColor.rgb+=sun*vec3(.065,.052,.026);
    `);
  };
  const point=new THREE.Vector3(),normal=new THREE.Vector3(),color=new THREE.Color();
  const rot=new THREE.Matrix4(),transform=new THREE.Matrix4(),angle=new THREE.Euler();
  let positions=[],colors=[],indices=[],side=0;
  function shape(g,c,x,y,z,w,h,d,rz=0,rx=0,ry=0){
    const {position:p,normal:n}=g.attributes,base=positions.length/3;
    rot.makeRotationY(side);
    point.set(x,y,z).applyMatrix4(rot);
    rot.multiply(transform.makeRotationFromEuler(angle.set(rx,ry,rz)));
    transform.copy(rot).scale(normal.set(w,h,d)).setPosition(point);
    color.set(c);
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(transform);
      normal.fromBufferAttribute(n,i).transformDirection(rot);
      const light=.76+.25*normal.y-.18*normal.x+.08*normal.z+.09*p.getY(i);
      positions.push(point.x,point.y,point.z);
      colors.push(color.r*light,color.g*light,color.b*light);
    }
    if(g.index)for(const i of g.index.array)indices.push(i+base);
    else for(let i=0;i<p.count;i++)indices.push(i+base);
  }
  const box=(...args)=>shape(cube,...args);
  const drum=(c,x,y,z,r,h,axle=false)=>shape(r>2?disk:tube,c,x,y,z,r,h,r,0,axle?Math.PI/2:0);
  function bar(c,x,y,X,Y,z,w,d=w){
    box(c,(x+X)/2,(y+Y)/2,z,Math.hypot(X-x,Y-y),w,d,Math.atan2(Y-y,X-x));
  }
  function batch(parent){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);
    const mesh=new THREE.Mesh(geo,mat);
    parent.add(mesh);
    positions=[];colors=[];indices=[];
    return mesh;
  }
  // Keep the architecture batched. Only the structures inside the camera
  // orbit need separate bounds and a translucent version of the bay paint.
  const blockers=[],ghost=mat.clone();
  ghost.onBeforeCompile=mat.onBeforeCompile;
  ghost.transparent=true;ghost.opacity=.16;
  function obstacle(mesh){
    mesh.geometry.computeBoundingBox();
    blockers.push(mesh);
    return mesh;
  }
  // Four continuous walls, glazed control galleries and suspended service rails.
  box('#779dab',0,-.92,0,60,.24,60);
  box(ink,0,40,0,60,.5,60);
  for(let i=-5;i<=5;i++){
    box('#668a9d',i*5,-.785,0,.045,.02,59);
    box('#668a9d',0,-.785,i*5,59,.02,.045);
    box(steel,i*5,39,0,.6,1,59);
    box('#ebfcf9',i*5,38.45,0,.3,.1,56);
  }
  for(let wall=0;wall<4;wall++){
    side=wall*Math.PI/2;
    box(steel,0,19,-29,59,42,1);
    for(let level=0;level<3;level++){
      const y=level*13;
      box(dark,0,y+3,-28.35,58,7,.4);
      box(ink,0,y+8.6,-28.12,58,4.3,.4);
      for(let i=-9;i<=9;i++){
        const x=i*3;
        box(i%4===1?'#86c6ce':glass,x,y+8.7,-27.86,2.85,3.8,.15);
        box('#cff7ec',x,y+10,-27.74,2.85,1.1,.1);
        box(trim,x,y+8.2,-27.69,3,.09,.1);
        if(i%2===0)box(white,x,y+5.28,-25,2.9,.11,.16);
      }
      box(ink,0,y+5.8,-26.5,58,.8,3.5);
      box(trim,0,y+6.14,-26.5,58,.12,3.6);
      box(gold,0,y+7.47,-24.8,58,.13,.13);
      box(steel,0,y+6.77,-24.8,58,.08,.08);
      for(let k=-14;k<=14;k++)box(steel,k*2,y+6.8,-24.8,.085,1.4,.085);
      for(let k=-3;k<=3;k++){
        const x=k*8;
        box('#3e667c',x,y+2.1,-27.96,7.5,5.7,.31);
        for(const dx of [-2,2])box(dark,x+dx,y+2.1,-27.71,.09,5.65,.11);
        box(teal,x,y+.1,-27.68,7.75,1.65,.25);
        box(dark,x,y+11.9,-26.56,8,1.65,2.8);
        for(let j=0;j<4;j++)bar(steel,x-4+j*2,y+11.15+j%2*1.5,x-2+j*2,y+12.65-j%2*1.5,-25,.22,.3);
      }
    }
    for(let k=-3;k<=3;k++){
      const x=k*8+4;
      box(ink,x,19,-24,1.5,40,2);
      box(steel,x,19,-22.98,.87,40,.12);
      for(const y of [3,16,29]){
        box(lamp,x,y,-22.87,.2,4.3,.08);
        box(gold,x,y+2.8,-22.85,1.36,.38,.12);
        bar(trim,x,y+7,x,y+8,-23,.4);
      }
    }
    for(const x of [-12,12]){
      box(dark,x,-.765,0,.45,.025,42);
      box(sun,x+.38,-.76,0,.08,.025,42);
    }
  }
  batch(hall);
  for(let wall=0;wall<4;wall++){
    side=wall*Math.PI/2;
    for(const sign of [-1,1]){
      box(ink,sign*14,9,-14,1.2,20,1.2);
      box(steel,sign*14,9,-13.35,.7,20,.15);
      bar(steel,sign*14,9,sign*10,13,-14,.6,.7);
      obstacle(batch(hall));
      for(let k=0;k<3;k++){
        const u=sign*(8.2+k*2.15);
        box(k===1?teal:trim,u,.28,-11,2,2,2);
        box(ink,u,1.15,-11,2.04,.21,2.04);
        box(white,u,.76,-9.98,.74,.26,.04);
        box(k===1?sun:dark,u,.28,-9.98,.18,1.5,.04);
      }
      obstacle(batch(hall));
    }
  }
  side=0;
  // Amber bridge crane, travelling hoist and reeved hook.
  for(const x of [-14,14]){box(ink,x,14,0,2,1.1,52);obstacle(batch(hall));}
  for(const z of [-10]){
    box(gold,0,13,z,29,1.48,1.54);
    for(const h of [12.21,13.78])box(sun,0,h,z,29,.16,1.7);
    for(let j=-9;j<=9;j++)box('#d47b25',j*1.54,13,z+.8,.12,1.37,.12);
    for(const x of [-9,-3,3,9])box(white,x,12.06,z,3,.13,.6);
    box(ink,6,12.04,z,3.1,.62,2.3);
    box(teal,6,12.72,z+1,2.8,1.3,.36);
    for(const dx of [-.36,.36])box(ink,6+dx,10.55,z,.07,2.5,.07);
    box(gold,6,9.3,z,1.16,.8,.67);
    for(const dx of [-.3,.2])box(ink,6+dx,9.3,z+.36,.17,.73,.05,-.4);
    bar(dark,6,9,6,8.36,z,.16);
    bar(dark,6,8.36,6.4,8.16,z,.16);
    bar(dark,6.4,8.16,6.62,8.54,z,.16);
  }
  obstacle(batch(hall));
  // Bay doors, recessed maintenance lamps, observation booth.
  box(ink,0,6,-20,13.8,14,.72);
  hall.add(obstacle(paintedDoors()));
  for(const x of [-6.52,6.52]){
    box(trim,x,5.9,-19.36,.55,13,.52);
    box(lamp,x,6.8,-19,.18,9.2,.19);
    box(gold,x,1.2,-19.16,.89,3.7,.74);
  }
  obstacle(batch(hall));
  for(const x of [-10.2,10.2]){
    box(white,x,3.55,-16,5.4,2.84,3.4);
    box(ink,x,3.87,-14.21,5.18,1.58,.3);
    for(let j=-1;j<=1;j++)box('#55acb8',x+j*1.67,3.89,-14,1.51,1.22,.16);
    box(teal,x,2.48,-14.2,5.5,.38,.38);
    box(dark,x,5.1,-16,5.85,.28,3.8);
    for(const dx of [-2,2])box(ink,x+dx,.6,-16,.44,3.1,.44);
    obstacle(batch(hall));
  }
  // Trailing planters below the observation windows. Flat facets pick out
  // warm edges without loading any foliage textures.
  const leaf=new THREE.OctahedronGeometry();
  for(const s of [-1,1]){
    box(dark,s*7.4,-.43,-9,2.56,.71,1.14);
    for(const [x,y,z,w] of [[s*9.9,5.23,-14,4.95],[s*7.4,.43,-9,2.7]]){
      box('#14585b',x,y-.27,z,w,.68,1.2);
      box('#dda558',x,y,z,w+.06,.09,1.25);
      for(let i=0;i<29;i++){
        const dx=Math.sin(i*30+s)*w*.48;
        const h=.35+.32*Math.sin(i*17+2);
        shape(leaf,['#839f34','#acc753','#407e4c','#70ae47'][i%4],x+dx,y+h*.35,z+.17+Math.cos(i)*.5,.39,h+.35,.48,Math.sin(i*8));
      }
      for(let i=0;i<3;i++)for(let j=0;j<4-i;j++)
        shape(leaf,j%2?'#7da748':'#abc749',x+w*(.42-.29*i)+.11*Math.sin(j*4),y-j*.3,z+.71,.23,.36,.16,j*.6);
    }
    obstacle(batch(hall));
  }
  leaf.dispose();
  // A translucent wash at the window plane keeps the rocket itself crisp.
  const wash=document.createElement('canvas');
  wash.width=512;wash.height=384;
  const light=wash.getContext('2d');
  light.transform(1,0,.7,1,-146,0);
  for(const [x,w,a] of [[33,90,.21],[132,26,.16],[165,7,.14],[235,118,.09],[395,34,.11]]){
    const beam=light.createLinearGradient(x,0,x+w,0);
    for(const [stop,f] of [[0,0],[.09,1],[.69,.75],[1,0]])beam.addColorStop(stop,'rgba(255,242,183,'+f*a+')');
    light.fillStyle=beam;
    light.fillRect(x,0,w,384);
  }
  light.resetTransform();
  const fade=light.createLinearGradient(0,0,0,384);
  fade.addColorStop(0,'transparent');fade.addColorStop(.25,'white');fade.addColorStop(1,'transparent');
  light.globalCompositeOperation='destination-in';light.fillStyle=fade;light.fillRect(0,0,512,384);
  light.globalCompositeOperation='source-over';
  for(let i=0;i<32;i++){
    const x=232+129*Math.cos(i*17),y=145+119*Math.sin(i*31);
    light.fillStyle='#fffbd799';light.fillRect(x,y,1.4,1.4);
  }
  const glint=new THREE.Mesh(new THREE.PlaneGeometry(32,18),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(wash),transparent:true,depthWrite:false,toneMapped:false
  }));
  glint.material.map.colorSpace=THREE.SRGBColorSpace;
  glint.position.set(0,8.2,-8.9);
  hall.add(glint);
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#244859';ctx.fillRect(0,0,512,256);
  ctx.fillStyle='#ffbc47';ctx.fillRect(0,0,12,256);
  ctx.fillStyle='#eff6de';ctx.font='bold 162px Arial';ctx.fillText('01',241,182);
  ctx.font='bold 37px Arial';ctx.fillText('B A Y',52,153);
  ctx.fillStyle='#86e3d6';ctx.fillRect(52,90,139,7);
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(5.4,2.7),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),toneMapped:false}));
  sign.material.map.colorSpace=THREE.SRGBColorSpace;
  sign.position.set(-9.8,8.4,-15);hall.add(obstacle(sign));

  // Recessed assembly jig with index marks and a dark contact patch.
  for(const [r,y,h,c] of [[6.8,-.77,.08,dark],[6.4,-.55,.37,ink],[6.36,-.36,.11,lamp],[6.35,-.19,.23,steel],[6.42,-.09,.09,white],[5.95,-.052,.04,dark],[5.24,-.032,.03,trim],[4.2,-.021,.02,white],[4.08,-.014,.016,'#91aeb6'],[2.5,-.007,.008,steel],[1.9,-.003,.004,dark]])drum(c,0,y,0,r,h);
  for(let i=0;i<48;i++){
    side=i*Math.PI/24;
    box(i%2?sun:trim,0,-.024,5.6,i%2?.52:.16,.024,.47);
    if(i%6===0){
      box(dark,0,.07,4.22,.78,.17,.44);
      box(lamp,0,.16,4.22,.46,.03,.12);
    }
  }
  side=0;batch(root);
  // Treat a complete service arm as one obstruction.
  for(const s of [-1,1]){
    const x=s*7.15,z=-2.65,h=s===1?5.78:6.64;
    drum(ink,x,-.73,z,2,.14);drum(steel,x,.05,z,1.45,1.42);
    drum(white,x,.64,z,1.48,.48);drum(teal,x,.96,z,1.19,.24);
    bar(ink,x,1.44,s*8.45,h-1.45,z,1.1,.83);
    bar(gold,x,1.44,s*8.45,h-1.45,z+.25,.83,.88);
    bar(sun,x,1.44,s*8.45,h-1.45,z+.7,.18,.06);
    bar(gold,s*8.45,h-1.45,s*5.33,h,z,.83,.86);
    bar(white,s*8.45,h-1.45,s*5.33,h,z+.44,.38,.04);
    bar(dark,s*5.33,h,s*4.33,h-.98,z,.43,.48);
    for(const [u,y,r] of [[x,1.56,.88],[s*8.45,h-1.45,.74],[s*5.33,h,.58]]){
      drum(ink,u,y,z,r,1.32,true);drum(white,u,y,z+.69,r*.78,.13,true);
      drum(teal,u,y,z+.78,r*.54,.1,true);drum(lamp,u,y,z+.84,r*.27,.04,true);
    }
    box(white,s*4.34,h-1,z,.88,.62,.84);
    for(const dy of [-.32,.32])box(dark,s*3.94,h-1+dy,z,.64,.15,.4);
    box(lamp,s*4.25,h-1,z+.43,.38,.15,.06);
    for(let i=0;i<3;i++)box(ink,s*(7.7+i*.13),1.44+(h-2.89)*(.43+i*.1),z+.73,.58,.09,.04,.33*s);
    box(white,x,0,z+1.45,.76,.31,.08);
    box(teal,x,0,z+1.51,.62,.14,.05);
    obstacle(batch(root));
  }
  cube.dispose();tube.dispose();disk.dispose();
  const blockerBounds=new THREE.Box3(),pointOnRay=new THREE.Vector3();
  const ray=new THREE.Ray(),size3=new THREE.Vector3();
  for(const mesh of blockers){
    const solid=mesh.material;
    const faded=solid===mat?ghost:solid.clone();
    faded.transparent=true;faded.opacity=.16;
    mesh.userData.paint={solid,faded};
  }
  root.frame=(distance,camera,assembly)=>{
    // Keep the outer walls and galleries behind the eye at all zooms.
    const scale=Math.max(1,distance/22);
    hall.scale.setScalar(scale);
    hall.position.y=.8*(scale-1);
    hall.updateMatrix();
    const bounds=assembly.userData.partBounds.getSize(size3);
    const radius=Math.max(1.3,bounds.x/2,bounds.z/2);
    const top=Math.max(4,bounds.y+1);
    ray.origin.copy(camera.position);
    for(const mesh of blockers){
      mesh.updateMatrix();
      blockerBounds.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix);
      if(mesh.parent===hall)blockerBounds.applyMatrix4(hall.matrix);
      blockerBounds.expandByScalar(radius);
      let blocked=blockerBounds.containsPoint(ray.origin);
      // Test finite line segments, so a support behind the vehicle stays solid.
      for(let i=0;!blocked&&i<=8;i++){
        ray.direction.set(0,top*i/8,0).sub(ray.origin);
        const length=ray.direction.lengthSq();
        ray.direction.normalize();
        blocked=!!ray.intersectBox(blockerBounds,pointOnRay)&&ray.origin.distanceToSquared(pointOnRay)<length;
      }
      const {solid,faded}=mesh.userData.paint;
      mesh.material=blocked?faded:solid;
    }
  };
  return root;
}


// The loading doors have a painted sun compass and a bank of high windows.
// Keep the brushwork in one small texture, independent of the flight atlas.
function paintedDoors(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=768;
  const c=canvas.getContext('2d');
  let seed=1925;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  function gradient(y,h,...colors){
    const g=c.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function poly(color,...pts){
    c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function rect(color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h)}
  rect(gradient(0,768,'#305764','#559899','#367377','#285962'),0,0,768,768);
  for(let i=0;i<7;i++){
    rect('#122f402f',0,276+68*i,768,6);
    rect('#e9ffe524',0,282+68*i,768,3);
  }
  for(const x of [32,76,686,730]){
    rect('#1a474d',x,240,9,530);
    rect('#84c2b4',x+9,240,4,530);
  }
  for(const x of [0,1]){
    c.save();if(x){c.translate(768,0);c.scale(-1,1)}
    poly('#184550',3,597,220,768,0,768);
    poly('#d2ae69',3,593,220,764,196,764,3,611);
    poly('#eaf5cc',69,424,204,424,252,451,93,438);
    poly('#eed497',117,454,231,465,250,481,149,470);
    poly('#f4d68d',168,490,251,492,270,509,203,506);
    c.restore();
  }
  c.save();c.translate(384,474);
  for(const r of [152,139,106]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);
    c.strokeStyle=r===139?'#b5dcb3':'#f6d391';c.lineWidth=r===152?9:3;c.stroke();
  }
  for(let i=0;i<24;i++){
    rect('#f8e5ac',-3,-135,6,i%3?9:22);c.rotate(Math.PI/12);
  }
  for(let i=0;i<4;i++){
    poly('#fff1bc',0,-132,28,-28,0,0,-28,-28);
    poly('#efb753',0,-132,28,-28,0,0);
    c.rotate(Math.PI/2);
  }
  c.restore();
  rect(gradient(0,260,'#5abdd2','#cdf4e3','#ffecb4'),0,0,768,258);
  for(let i=0;i<62;i++){
    const x=rand()*768,y=rand()*94+115;
    c.beginPath();c.arc(x,y,rand()*68+14,0,Math.PI*2);c.fillStyle='#fffee457';c.fill();
  }
  for(let i=0;i<=6;i++){
    rect('#285364',i*128-6,0,12,260);
    rect('#e8f0c8',i*128+6,0,3,260);
  }
  rect('#355463',0,158,768,8);
  rect('#1f4150',0,250,768,24);
  rect('#ffe29e',0,267,768,5);
  rect('#173f49',380,0,8,768);
  rect('#91c2af',388,268,3,500);
  poly('#fff7bd27',12,0,420,0,768,474,768,735);
  for(let i=0;i<4600;i++)rect(i%2?'#fffbd811':'#2039460d',rand()*768,rand()*768,rand()*19+1,rand()*5+1);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const door=new THREE.Mesh(new THREE.PlaneGeometry(12.24,12.95),new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
  door.position.set(0,5.7,-19.12);
  return door;
}
