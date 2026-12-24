/* 任督二脉 · 中线贴体学习工具（按 posed_L1 42k 写实男体重新标定）
 * 任脉 CV1–CV24（会阴→承浆）走前正中线；督脉 GV1–GV28（长强→龈交）走后正中线绕头顶、额、鼻、上唇。
 * 数据由 make_rendu.py 生成：穴位沿矢状面 x=0 的体表轮廓/射线取点；循行线即该轮廓上的 4mm 密集采样。
 */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const INFO=window.RENDU_INFO, RAW=window.RENDU_ACU, ROUTE=window.RENDU_ROUTE;
const META=Object.fromEntries((window.ACUPOINTS||[]).map(a=>[a.code,a]));
const ORDER=['CV','GV'];
const state={mer:'CV',selected:null,hover:null,labels:true,body:true,dual:true,view:'front'};
const groups={};
let labelRecords=[];
const diagnostics={};
const sphereGeo=new THREE.SphereGeometry(.0026,14,10);
function clearGroup(g){while(g.children.length){const c=g.children.pop();if(c.geometry&&c.geometry!==sphereGeo)c.geometry.dispose();if(c.material&&c.material.dispose)c.material.dispose();}}

/* ── 场景 ── */
const canvas=$('#gl'),stage=$('#stage'),overlay=$('#overlay'),leaders=$('#leaders');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0x000000,0);
renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.80;
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(35,1,0.015,30);
camera.position.set(0.08,0.93,3.00);
const controls=new THREE.OrbitControls(camera,canvas);
controls.target.set(0.05,0.86,0.01);controls.enableDamping=true;controls.dampingFactor=.08;
controls.minDistance=.14;controls.maxDistance=4.5;controls.update();
/* 光照（影棚三点 + IBL）/ HBM 42k 人体 + 顶点 AO / 眼球 / 接触阴影：公共舞台 body-stage.js */
const STAGE = BodyStage.create(THREE, { renderer, scene, contact: true });
const bodyGeo = STAGE.geo, body = STAGE.mesh, bodyMat = STAGE.mat, contactMesh = STAGE.contact;
const MT = (window.MeridianTube && window.BODY_MESH) ? window.MeridianTube.create(THREE, window.BODY_MESH) : null;

/* ── 中线循行线（数据已沿矢状面轮廓取好，x 恒为 0） ── */
const bodyGeoAttr=bodyGeo.attributes.position;
const NV=bodyGeoAttr.count;

/* 穴位和线都在 x=0 的矢状面体表上：不再做“轴心射线/测地线”求解，
   直接使用生成时测得的 pin 与 n；标记点贴在体表朝外 0.8mm，循行管沿轮廓贴体。 */
function buildMeridian(mer){
  const meta=INFO[mer];
  if(groups[mer]){scene.remove(groups[mer]);clearGroup(groups[mer]);}
  labelRecords=labelRecords.filter(r=>r.mer!==mer);
  const g=new THREE.Group();g.visible=false;scene.add(g);groups[mer]=g;
  const raw=RAW.filter(r=>r.mer===mer);

  /* 任督各为两条经脉相合并（本书第五章）：中线左右各偏移 3.5mm，投回体表并沿法线抬 1.9mm。
     方位与升降方向：右侧正运时 任脉下行、督脉上行；左侧相反（任与足三阴反、督与足三阳反）。 */
  const OFF=.0035, LIFT=.0019;
  const col=new THREE.Color(meta.color);
  const sideCurves=[], beads=[];
  const beadGeo=new THREE.SphereGeometry(.0048,8,6);
  let firstMesh=null;
  for(const side of [1,-1]){
    const spts=ROUTE[mer].map(a=>{
      const q=new THREE.Vector3(side*OFF,a[1],a[2]);
      const hit=MT?MT.projectToSurface(q):null;
      if(hit)q.copy(hit.p).addScaledVector(hit.n,LIFT);
      return q;
    });
    const curve=new THREE.CatmullRomCurve3(spts,false,'centripetal',.1);
    const geo=new THREE.TubeGeometry(curve,Math.max(160,spts.length*2),.0016,8,false);
    const mat=new THREE.MeshStandardMaterial({
      color:col, emissive:col.clone().multiplyScalar(.50),
      roughness:.86,metalness:0,
      polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
      side:THREE.DoubleSide
    });
    const mesh=new THREE.Mesh(geo,mat);mesh.name=mer+'-route-'+(side>0?'R':'L');g.add(mesh);
    if(!firstMesh)firstMesh=mesh;
    sideCurves.push(curve);
    const nB=Math.max(4,Math.round(curve.getLength()/.12));
    const beadCol=new THREE.Color(meta.color).lerp(new THREE.Color(0xffffff),.30).getHex();
    for(let i=0;i<nB;i++){
      const bm=new THREE.MeshBasicMaterial({color:beadCol,transparent:true,opacity:.85,
        blending:THREE.AdditiveBlending,depthWrite:false});
      const bead=new THREE.Mesh(beadGeo,bm);bead.renderOrder=4;
      g.add(bead);
      beads.push({mesh:bead,mat:bm,curve,side,t:i/nB,hex:beadCol});
    }
  }
  const pts=ROUTE[mer].map(a=>new THREE.Vector3(a[0],a[1],a[2]));

  const dotCol=new THREE.Color(meta.color).lerp(new THREE.Color(0xffffff),.55).getHex();
  const ms=[];
  for(const rec of raw){
    const n=new THREE.Vector3(rec.n[0],rec.n[1],rec.n[2]).normalize();
    const p=new THREE.Vector3(rec.pin[0],rec.pin[1],rec.pin[2]);
    const core=new THREE.Mesh(sphereGeo,new THREE.MeshBasicMaterial({color:dotCol,depthTest:true,depthWrite:true}));
    core.position.copy(p).addScaledVector(n,.0009);
    core.userData.code=rec.code;
    g.add(core);
    ms.push({rec,p:core.position.clone(),n,core,mer,baseCol:dotCol});
  }
  /* 量化验收：每个穴位点到最近网格顶点的距离（应≤3mm，说明贴在体表附近）；循行线采样点数 */
  let maxPinDev=0,maxPinAt=null;
  const posArr=bodyGeoAttr.array;
  for(const m of ms){
    let bd=1e9;
    for(let i=0;i<NV;i++){
      const dx=posArr[i*3]-m.p.x,dy=posArr[i*3+1]-m.p.y,dz=posArr[i*3+2]-m.p.z;
      const d=dx*dx+dy*dy+dz*dz;
      if(d<bd)bd=d;
    }
    const d=Math.sqrt(bd);
    if(d>maxPinDev){maxPinDev=d;maxPinAt=[m.rec.code,+m.p.x.toFixed(3),+m.p.y.toFixed(3),+m.p.z.toFixed(3)];}
  }
  /* 悬空检查：循行线各采样点到最近网格顶点（抽样每 6 点，粗算） */
  let maxLineDev=0,maxLineAt=null;
  for(let k=0;k<pts.length;k+=6){
    const q=pts[k];let bd=1e9;
    for(let i=0;i<NV;i++){
      const dx=posArr[i*3]-q.x,dy=posArr[i*3+1]-q.y,dz=posArr[i*3+2]-q.z;
      const d=dx*dx+dy*dy+dz*dz;
      if(d<bd)bd=d;
    }
    const d=Math.sqrt(bd);
    if(d>maxLineDev){maxLineDev=d;maxLineAt=[+q.x.toFixed(3),+q.y.toFixed(3),+q.z.toFixed(3)];}
  }
  g.userData={mesh:firstMesh,curves:sideCurves,markers:ms,pts,beads};
  diagnostics[mer]={count:raw.length,routeSamples:pts.length,maxPinDevMm:+(maxPinDev*1000).toFixed(2),maxPinAt,
    maxLineDevMm:+(maxLineDev*1000).toFixed(2),maxLineAt,fail:raw.length-ms.length};
  if(mer===state.mer) attachLabels(mer);
  return g;
}

function attachLabels(mer){
  document.querySelectorAll('.acu-label').forEach(e=>e.remove());
  leaders.innerHTML='';
  labelRecords=[];
  const g=groups[mer];if(!g)return;
  for(const m of g.userData.markers){
    const meta=META[m.rec.code]||{hanzi:m.rec.code,py:''};
    const el=document.createElement('div');el.className='acu-label';el.dataset.code=m.rec.code;
    el.innerHTML='<span class="ln">'+m.rec.code.slice(2)+'</span><span>'+meta.hanzi+'</span>';
    el.style.setProperty('--mc',INFO[mer].colorHex||'#6fd6ae');
    el.addEventListener('click',e=>{e.stopPropagation();selectPoint(m.rec.code,true);});
    overlay.appendChild(el);
    const line=document.createElementNS('http://www.w3.org/2000/svg','line');leaders.appendChild(line);
    labelRecords.push({m,el,line,offset:m.rec.off||[76,0],mer});
  }
}

/* ── 视角 ── */
const VIEWS={
 front:{p:[0,1.17,2.38],t:[0,1.15,0]},
 chest:{p:[0,1.32,.95],t:[0,1.27,.08]},
 abdomen:{p:[0,1.03,.86],t:[0,.99,.08]},
 neck:{p:[0,1.46,.62],t:[0,1.44,.03]},
 headFront:{p:[0,1.61,.68],t:[0,1.585,.06]},
 back:{p:[0,1.17,-2.38],t:[0,1.15,0]},
 sacrum:{p:[0,.92,-.92],t:[0,.88,-.04]},
 lowBack:{p:[0,1.10,-.92],t:[0,1.06,-.04]},
 midBack:{p:[0,1.28,-.92],t:[0,1.24,-.05]},
 upBack:{p:[0,1.44,-.80],t:[0,1.40,-.04]},
 nape:{p:[0,1.53,-.62],t:[0,1.50,-.02]},
 headBack:{p:[0,1.63,-.68],t:[0,1.60,-.01]},
 headSide:{p:[.72,1.58,.12],t:[0,1.58,.02]},
 perineum:{p:[0,.55,.85],t:[0,.77,.03]}
};
const DEFAULT_VIEW={CV:'front',GV:'back'};
let camAnim=null;
function sphOf(pos,center){
  const d=pos.clone().sub(center),r=d.length();
  return {r:r||.001,th:Math.atan2(d.x,d.z),ph:Math.asin(clamp(d.y/(r||1),-1,1))};
}
function goView(name,instant){
  const v=VIEWS[name];if(!v)return;
  state.view=name;
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  contactMesh.visible=true;
  if(instant){controls.target.set(v.t[0],v.t[1],v.t[2]);camera.position.set(v.p[0],v.p[1],v.p[2]);controls.update();camAnim=null;return;}
  const t0=controls.target.clone(),t1=new THREE.Vector3(...v.t);
  const s0=sphOf(camera.position,t0),s1=sphOf(new THREE.Vector3(...v.p),t1);
  let dth=s1.th-s0.th;
  while(dth>Math.PI)dth-=Math.PI*2;
  while(dth<-Math.PI)dth+=Math.PI*2;
  camAnim={t:0,s0,s1,dth,t0,t1};
}

/* ── UI ── */
function renderMerList(){
  const box=$('#merList');box.innerHTML='';
  for(const mer of ORDER){
    const info=INFO[mer];
    const n=RAW.filter(r=>r.mer===mer).length;
    const b=document.createElement('button');
    b.className='mer-btn'+(mer===state.mer?' active':'');
    b.dataset.mer=mer;b.style.setProperty('--mc','#'+info.color.toString(16).padStart(6,'0'));
    b.innerHTML='<i></i><b>'+info.ab+'</b><em>'+n+'</em>';
    b.addEventListener('click',()=>switchMer(mer));
    box.appendChild(b);
  }
}
function renderPointList(){
  const list=$('#pointList');list.innerHTML='';
  const raw=RAW.filter(r=>r.mer===state.mer);
  const info=INFO[state.mer];
  for(const rec of raw){
    const meta=META[rec.code]||{hanzi:rec.code,py:''};
    const b=document.createElement('button');b.className='point-row';b.dataset.code=rec.code;
    b.innerHTML='<span class="num">'+rec.code.slice(2)+'</span><span class="name">'+meta.hanzi+'</span><span class="py">'+meta.py+'</span><span class="code">'+rec.code+'</span>';
    b.addEventListener('mouseenter',()=>state.hover=rec.code);
    b.addEventListener('mouseleave',()=>{if(state.hover===rec.code)state.hover=null;});
    b.addEventListener('click',()=>selectPoint(rec.code,true));
    list.appendChild(b);
  }
  $('.brand h1').textContent=info.cn;
  $('.brand .sub').textContent=info.range+' · '+info.dir;
  $('.brand .pilot').textContent=info.short+' · '+raw.length+' 穴 · 中线贴体';
  document.querySelector('.stage-head h2').textContent=info.ab+'体表循行';
  $('#status').innerHTML='<span><i style="background:#'+info.color.toString(16).padStart(6,'0')+'"></i><b id="sideStatus">'+info.dir+'</b> · '+raw.length+' 穴</span><span class="desktop">拖动旋转 · 滚轮缩放 · 点击穴位</span>';
}
function switchMer(mer,nofocus,instant){
  state.mer=mer;state.selected=null;
  for(const m of ORDER){if(groups[m])groups[m].visible=(m===mer);}
  renderMerList();renderPointList();attachLabels(mer);renderDetail();
  document.querySelectorAll('.point-row').forEach(r=>r.classList.remove('active'));
  if(!nofocus) goView(DEFAULT_VIEW[mer],instant);
}
function selectPoint(code,focus){
  state.selected=state.selected===code?null:code;
  document.querySelectorAll('.point-row').forEach(r=>r.classList.toggle('active',r.dataset.code===state.selected));
  labelRecords.forEach(r=>r.el.classList.toggle('active',r.m.rec.code===state.selected));
  renderDetail();
  if(state.selected&&focus){const rec=RAW.find(r=>r.code===state.selected);if(rec&&rec.view)goView(rec.view);}
}
function renderDetail(){
  const rec=RAW.find(r=>r.code===state.selected)||RAW.filter(r=>r.mer===state.mer)[0];
  const a=META[rec.code]||{};
  const info=INFO[rec.mer];
  const idx=RAW.filter(r=>r.mer===rec.mer).findIndex(r=>r.code===rec.code)+1;
  $('#detail').innerHTML='<h2>'+(a.hanzi||rec.code)+' <small>'+rec.code+'</small></h2>'+
    '<div class="en">'+(a.py||'')+' · '+(a.region||'')+'</div>'+
    '<div class="tags"><span>'+info.cn+'</span><span>第 '+idx+' 穴</span></div>'+
    '<div class="loc-label">国标体表定位</div><p>'+(a.locCn||'')+'</p>'+
    (a.useCn?'<div class="loc-label" style="margin-top:9px">常用主治</div><p>'+a.useCn+'</p>':'');
}
$('#labelsBtn').addEventListener('click',()=>{state.labels=!state.labels;$('#labelsBtn').classList.toggle('active',state.labels);});
const dualBtn=$('#dualBtn');
if(dualBtn)dualBtn.addEventListener('click',()=>{state.dual=!state.dual;dualBtn.classList.toggle('active',state.dual);});
$('#bodyBtn').addEventListener('click',()=>{state.body=!state.body;body.visible=state.body;$('#bodyBtn').classList.toggle('active',!state.body);$('#bodyBtn').textContent=state.body?'隐藏人体':'显示人体';});

/* ── 拾取 ── */
const pointer=new THREE.Vector2();let pointerClient=null,pointerDirty=false,downAt=null;
const rayR=new THREE.Raycaster();
canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);pointerClient={x:e.clientX-r.left,y:e.clientY-r.top};pointerDirty=true;});
canvas.addEventListener('pointerleave',()=>{pointerClient=null;state.hover=null;$('#hoverTip').style.display='none';});
canvas.addEventListener('pointerdown',e=>downAt={x:e.clientX,y:e.clientY});
canvas.addEventListener('pointerup',e=>{if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)<5&&state.hover)selectPoint(state.hover,true);downAt=null;});
function updatePicking(){
  if(!pointerClient)return;
  rayR.setFromCamera(pointer,camera);rayR.far=Infinity;
  const g=groups[state.mer];if(!g)return;
  const hits=rayR.intersectObjects(g.userData.markers.map(m=>m.core),false);
  state.hover=hits.length?hits[0].object.userData.code:null;
  canvas.style.cursor=state.hover?'pointer':'grab';
  const tip=$('#hoverTip');
  if(state.hover){const a=META[state.hover]||{};tip.textContent=(a.hanzi||'')+' · '+state.hover;tip.style.left=pointerClient.x+'px';tip.style.top=pointerClient.y+'px';tip.style.display='block';}
  else tip.style.display='none';
}

/* ── 标签投影 ── */
const tmp=new THREE.Vector3();
function updateLabels(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const items=[];
  for(const r of labelRecords){
    if(!state.labels){r.el.classList.add('hidden');r.line.style.display='none';continue;}
    tmp.copy(r.m.p).project(camera);
    const x=(tmp.x*.5+.5)*w,y=(-tmp.y*.5+.5)*h;
    const toCam=camera.position.clone().sub(r.m.p).normalize();
    /* 侧面（视线几乎垂直矢状面）时法线点积判据失效：此时中线上各点都在轮廓线上，全部放行 */
    const sideOn=Math.abs(toCam.x)>.72;
    const on=(sideOn||r.m.n.dot(toCam)>-0.02)&&tmp.z>-1&&tmp.z<1&&x>-40&&x<w+40&&y>-40&&y<h+40;
    if(!on){r.el.classList.add('hidden');r.line.style.display='none';continue;}
    r.el.classList.remove('hidden');
    items.push({r,x,y,lx:x+r.offset[0],ly:y+r.offset[1]});
  }
  /* 中线诸穴投影在同一条竖线上：同侧标签垂直推挤，密集处自动收成编号圆点 */
  items.sort((a,b)=>a.ly-b.ly);
  for(let i=0;i<items.length;i++){
    items[i].pushed=false;
    for(let j=0;j<i;j++){
      const a=items[j],b=items[i];
      if(Math.abs(a.lx-b.lx)<62&&Math.abs(a.ly-b.ly)<25){b.ly=a.ly+27;b.pushed=true;}
    }
  }
  for(const it of items){
    const lx=clamp(it.lx,60,w-60),ly=clamp(it.ly,16,h-16);
    it.r.el.classList.toggle('compact',it.pushed);
    it.r.el.style.transform='translate(-50%,-50%) translate('+lx+'px,'+ly+'px)';
    it.r.line.setAttribute('x1',it.x);it.r.line.setAttribute('y1',it.y);
    it.r.line.setAttribute('x2',lx);it.r.line.setAttribute('y2',ly);it.r.line.style.display='';
  }
}

function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();leaders.setAttribute('viewBox','0 0 '+w+' '+h);}
addEventListener('resize',resize);resize();

const clock=new THREE.Clock();
let animT=0;
function tick(){
  requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),.05);
  animT+=dt;
  if(camAnim){
    camAnim.t=Math.min(1,camAnim.t+dt*2.1);
    const e=1-Math.pow(1-camAnim.t,3);
    const a=camAnim.s0,b=camAnim.s1;
    const r=a.r+(b.r-a.r)*e,th=a.th+camAnim.dth*e,ph=a.ph+(b.ph-a.ph)*e;
    controls.target.lerpVectors(camAnim.t0,camAnim.t1,e);
    camera.position.set(controls.target.x+r*Math.sin(th)*Math.cos(ph),controls.target.y+r*Math.sin(ph),controls.target.z+r*Math.cos(th)*Math.cos(ph));
    if(camAnim.t>=1)camAnim=null;
  }
  controls.update();
  if(pointerDirty){pointerDirty=false;updatePicking();}
  const g=groups[state.mer];
  if(g){
    for(const m of g.userData.markers){
      const hot=m.rec.code===state.hover||m.rec.code===state.selected;
      m.core.scale.setScalar(hot?1.5:1);
      m.core.material.color.setHex(hot?0xffffff:m.baseCol);
    }
    /* 左右双线 + 升降珠：右任降、右督升；左任升、左督降（与足三阴/足三阳反） */
    if(g.userData.beads)for(const b of g.userData.beads){
      b.mesh.visible=state.dual;
      if(!state.dual)continue;
      const dir=b.side*(state.mer==='CV'?-1:1);
      let f=(b.t+animT*.17*dir)%1;if(f<0)f+=1;
      b.curve.getPointAt(f,b.mesh.position);
      b.mat.opacity=.52+.38*Math.sin(animT*3.2+b.t*14);
    }
  }
  updateLabels();renderer.render(scene,camera);
}

/* ── 启动 ── */
for(const mer of ORDER) buildMeridian(mer);
renderMerList();renderPointList();
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>goView(b.dataset.view)));
groups[state.mer].visible=true;attachLabels(state.mer);renderDetail();goView(DEFAULT_VIEW[state.mer],true);

const params=new URLSearchParams(location.search);
if(params.get('mer')&&INFO[params.get('mer')]) switchMer(params.get('mer'),true,true);
if(VIEWS[params.get('view')]) goView(params.get('view'),true);
if(params.get('select')&&RAW.some(r=>r.code===params.get('select'))) selectPoint(params.get('select'),false);

window.RENDU={
  diagnostics,
  get state(){return {mer:state.mer,selected:state.selected,labels:state.labels,dual:state.dual,view:state.view};},
  get renderInfo(){return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries};},
  selectPoint,goView,switchMer,
  dualInfo(mer){const g=groups[mer||state.mer];if(!g)return null;const bd=g.userData.beads||[];return {tubes:g.children.filter(c=>c.name&&c.name.indexOf('-route-')>=0).length,beads:bd.length,beadsVisible:bd.filter(b=>b.mesh.visible).length};},
  hideRoutes(){for(const k in groups){if(groups[k])groups[k].visible=false;}},
  positions(mer){const g=groups[mer||state.mer];return g?g.userData.markers.map(m=>({code:m.rec.code,pos:m.p.toArray(),n:m.n.toArray()})):[];},
  routePoints(mer){const g=groups[mer||state.mer];return g?g.userData.pts.map(v=>v.toArray()):[];}
};
$('#selfcheck').textContent=JSON.stringify(diagnostics);
console.info('[RENDU_CHECK] '+JSON.stringify(diagnostics));
$('#loading').classList.add('done');tick();
})();
