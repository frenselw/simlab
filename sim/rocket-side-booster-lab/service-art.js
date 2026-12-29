import * as T from './vendor/three-0.185.1/three.module.min.js';

// Bake each rigid assembly to a single vertex-coloured mesh. No new textures.
function batch(parent,paint){
  const positions=[],normals=[],colors=[];
  function piece(shape,color,x,y,z,roll=0){
    const g=shape.index?shape.toNonIndexed():shape;
    g.rotateZ(roll).translate(x,y,z);
    const rgb=new T.Color(color);
    positions.push(...g.attributes.position.array);
    normals.push(...g.attributes.normal.array);
    for(let i=0;i<g.attributes.position.count;i++)colors.push(rgb.r,rgb.g,rgb.b);
    if(g!==shape)g.dispose();
    shape.dispose();
  }
  const box=(w,h,d,...args)=>piece(new T.BoxGeometry(w,h,d),...args);
  const collar=(top,bottom,h,color,y)=>piece(new T.CylinderGeometry(top,bottom,h,32),color,0,y,0);
  paint({box,collar});
  const geometry=new T.BufferGeometry();
  for(const [key,array] of Object.entries({position:positions,normal:normals,color:colors}))
    geometry.setAttribute(key,new T.Float32BufferAttribute(array,3));
  const mesh=new T.Mesh(geometry,new T.MeshPhongMaterial({vertexColors:true,shininess:13}));
  mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
function build(spec,base,covered){
  const root=new T.Group(),wings=[],h=spec.height,deep=spec.span>9;
  const gold=0xecaa54,ivory=0xf5f0d8,teal=0x25847e,dark=0x203948,steel=0x78959a;
  const body=batch(root,({box,collar})=>{
    collar(1.27,1.12,h-.98,ivory,(h+.72)/2);
    collar(1.35,1.33,.14,gold,h-.11);
    collar(1.29,1.29,.09,dark,h-.25);
    collar(1.33,1.35,.14,teal,h-.38);
    collar(1.31,1.32,.23,teal,1.21);
    if(deep)collar(1.32,1.31,.13,teal,1.54);
    collar(1.23,.84,.41,steel,.86);
    if(covered)collar(1.34,1.4,.85,steel,.425);
    else{
      collar(.35,.8,.76,dark,.42);
      collar(.85,.85,.063,gold,.055);
      collar(.52,.52,.1,steel,.55);
      collar(.76,.76,.02,0x101e28,.017);
    }
    const mid=h*.53+.34;
    for(const side of [-1,1]){
      box(.1,h-1.85,.1,steel,side*.88,mid,.84);
      box(.25,.6,.52,teal,side*1.29,mid,0);
      box(.19,.24,.19,gold,side*1.36,mid,.24);
    }
    box(.7,.7,.12,teal,0,mid,1.22,Math.PI/4);
    box(.36,.36,.14,gold,0,mid,1.24,Math.PI/4);
    for(let i=-2;i<=2;i++)box(1,.115,.13,steel,0,mid+i*.21,-1.2);
  });
  body.position.y=base;
  const n=deep?3:2,width=(spec.span/2-1.335)/n;
  for(const sign of [-1,1]){
    const hinge=new T.Group();
    hinge.position.set(sign*1.335,base+h*.53+.34,0);
    hinge.rotation.y=sign===1?0:Math.PI;
    root.add(hinge);
    const panels=[];
    let parent=hinge;
    for(let i=0;i<n;i++){
      const joint=new T.Group();
      if(i)joint.position.x=width;
      parent.add(joint);
      batch(joint,({box})=>{
        box(width-.018,1.68,.048,gold,width/2,0,0);
        box(width-.105,1.56,.06,0x223953,width/2,0,0);
        for(let x=0;x<2;x++)for(let y=0;y<3;y++)
          box(width/2-.098,.468,.075,(i+y+x)%3===0?0x4275a0:0x315782,
            width*(x?.75:.25)+(x?-.025:.025),(y-1)*.508,0);
      });
      panels.push(joint);parent=joint;
    }
    wings.push(panels);
  }
  function unfold(amount){
    const fold=1-T.MathUtils.smoothstep(amount,0,1);
    for(const row of wings)row.forEach((joint,i)=>{
      joint.rotation.y=fold*(i===0?-Math.PI/2:i===1?Math.PI:-Math.PI);
      joint.position.y=0;
      joint.position.z=fold*(i===0?-width/2:i===1?-.084:.084);
    });
  }
  unfold(0);
  return {root,unfold};
}
window.RocketServiceArt={build};
