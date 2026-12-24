/* 下肢六经 · 腿足段贴体学习工具
 * 定位流程：导点(骨度 y + 绕下肢轴方位 theta) → 沿指定方位在当前人体网格上取最外层表面点 → 相邻穴之间沿体表测地重采样成线
 * 足趾、足背、足底、内外踝等非圆柱部位用 pin 体表坐标（由网格射线实测）。
 */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DEG=Math.PI/180;

const INFO=window.LOWER_INFO, RAW=window.LOWER_ACU;
const META=Object.fromEntries((window.ACUPOINTS||[]).map(a=>[a.code,a]));
const ORDER=['ST','SP','BL','KI','GB','LV'];

/* ── 右下肢中心线：由 posed_L1 网格逐层实测（平滑后） [y, cx, cz]，y 为距地高度 ──
 * 踝 0.10 处 cx≈0.171、cz≈-0.058；膝 0.48 处 cx≈0.132、cz≈-0.011；大腿根 0.70 处 cx≈0.118、cz≈0.021 */
const AX=[
  [0.10,0.1710,-0.0582],[0.12,0.1708,-0.0584],[0.14,0.1704,-0.0585],[0.16,0.1697,-0.0583],
  [0.18,0.1687,-0.0581],[0.20,0.1676,-0.0576],[0.22,0.1663,-0.0567],[0.24,0.1647,-0.0549],
  [0.26,0.1630,-0.0530],[0.28,0.1615,-0.0510],[0.30,0.1600,-0.0490],[0.32,0.1581,-0.0464],
  [0.34,0.1564,-0.0439],[0.36,0.1543,-0.0412],[0.38,0.1517,-0.0373],[0.40,0.1484,-0.0324],
  [0.42,0.1447,-0.0275],[0.44,0.1406,-0.0221],[0.46,0.1364,-0.0164],[0.48,0.1324,-0.0112],
  [0.50,0.1292,-0.0065],[0.52,0.1261,-0.0018],[0.54,0.1233,0.0020],[0.56,0.1211,0.0051],
  [0.58,0.1194,0.0091],[0.60,0.1181,0.0126],[0.62,0.1170,0.0152],[0.64,0.1170,0.0175],
  [0.66,0.1172,0.0196],[0.68,0.1174,0.0208],[0.70,0.1177,0.0211],
  [0.72,0.1180,0.0216],[0.74,0.1182,0.0222]
];
function axisAt(y){
  if(y<=AX[0][0]) return AX[0];
  for(let i=1;i<AX.length;i++){
    if(y<=AX[i][0]){
      const a=AX[i-1],b=AX[i],t=(y-a[0])/(b[0]-a[0]);
      return [y,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
    }
  }
  return [y,AX[AX.length-1][1],AX[AX.length-1][2]];
}
const axisX=y=>axisAt(y)[1];
const axisZ=y=>axisAt(y)[2];
function maxRadius(y){
  if(y>0.60) return 0.115;
  if(y>0.52) return 0.100;
  if(y>0.42) return 0.095;
  if(y>0.34) return 0.090;
  if(y>0.24) return 0.085;
  if(y>0.16) return 0.070;
  if(y>0.12) return 0.058;
  return 0.052;
}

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
/* 光照：影棚三点 + 环境光照（IBL）。旧版只有三盏平行光加半球光，
   皮肤是纯漫反射，胸口、背部、手指之间全是一个亮度，看起来像石膏。 */
/* 光照（影棚三点 + IBL）/ HBM 42k 人体 + 顶点 AO / 眼球 / 接触阴影：公共舞台 body-stage.js */
const STAGE = BodyStage.create(THREE, { renderer, scene, contact: true });
const bodyGeo = STAGE.geo, body = STAGE.mesh, bodyMat = STAGE.mat, contactMesh = STAGE.contact;

/* ── 表面取点：自轴心沿指定方位打到皮肤 ──
 * 42k 网格在下肢只有约 1cm 的顶点间距，按“方位锥里取最外顶点”经常一个顶点都罩不到（会漏穴），
 * 且取到的是顶点本身而不是该方位上的体表点。这里改为射线与网格三角面求交：
 * 用一个双面材质的探针网格（不入场景）从轴心向外打，取第一个交点，位置精确落在这条射线上。 */
const posA=bodyGeo.attributes.position,nrmA=bodyGeo.attributes.normal;
const NV=posA.count;
const _probeMat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
const _probe=new THREE.Mesh(bodyGeo,_probeMat);_probe.name='probe';_probe.updateMatrixWorld();
const _rayP=new THREE.Raycaster();_rayP.near=0.001;
const MT = MeridianTube.create(THREE, window.BODY_MESH);
const surfaceByDir = MT.surfaceByDir;

/* ── 导点 → 表面点 ── */
function thetaAt(curve,y){
  if(y>=curve[0][0]) return curve[0][1];
  for(let i=0;i<curve.length-1;i++){
    const a=curve[i],b=curve[i+1];
    if(y<=a[0]&&y>=b[0]){const t=(a[0]-y)/(a[0]-b[0]||1);return a[1]+(b[1]-a[1])*t;}
  }
  return curve[curve.length-1][1];
}
function guideOf(rec,side){
  if(rec.pin) return {c:null,dir:null,mode:'pin'};
  if(rec.ov){
    const base=new THREE.Vector3(rec.ov[0],rec.ov[1],rec.ov[2]);
    if(side<0) base.x*=-1;
    const n0=new THREE.Vector3(...(rec.n||[0,0,1])).normalize();
    if(side<0) n0.x*=-1;
    return {p:base,n:n0,mode:'ray',d:rec.d||0.10};
  }
  const th=(rec.th!==undefined?rec.th:thetaAt(INFO[rec.mer].curve||[[rec.y,0]],rec.y))*DEG;
  const dir0=new THREE.Vector3(-Math.sin(th),0,Math.cos(th));
  const c0=new THREE.Vector3(axisX(rec.y),rec.y,axisZ(rec.y));
  if(side<0){c0.x*=-1;dir0.x*=-1;}
  const c=c0;
  return {c,dir:dir0,mode:'dir'};
}
const rayR=new THREE.Raycaster();
function nearestVertex(p,maxY){
  let best=-1,bd=1e9;
  for(let i=0;i<NV;i++){
    const vy=posA.getY(i);
    if(Math.abs(vy-p.y)>maxY) continue;
    const dx=posA.getX(i)-p.x,dy=vy-p.y,dz=posA.getZ(i)-p.z;
    const d2=dx*dx+dy*dy+dz*dz;
    if(d2<bd){bd=d2;best=i;}
  }
  if(best<0) return null;
  const n=new THREE.Vector3(nrmA.getX(best),nrmA.getY(best),nrmA.getZ(best)).normalize();
  return {p:new THREE.Vector3(posA.getX(best),posA.getY(best),posA.getZ(best)),n};
}
function resolve(rec,side){
  /* pin：体表参考点（右侧坐标；左侧镜像），直接吸附到最近网格顶点并取其法线 */
  if(rec.pin){
    const p=new THREE.Vector3(rec.pin[0]*(side<0?-1:1),rec.pin[1],rec.pin[2]);
    const v=nearestVertex(p,0.02);
    if(v) return {rec,p:v.p,n:v.n};
    return null;
  }
  const g=guideOf(rec,side);
  let hit=null;
  if(g.mode==='dir'){
    const mt=maxRadius(rec.y);
    hit=surfaceByDir(g.c,g.dir,mt);
  }else{
    const origin=g.p.clone().addScaledVector(g.n,g.d);
    rayR.set(origin,g.n.clone().negate());rayR.far=g.d+0.10;
    const hs=rayR.intersectObject(body,false);
    if(hs.length){
      const h=hs[0];
      const n=h.face.normal.clone().transformDirection(body.matrixWorld).normalize();
      if(n.dot(g.n)<0) n.negate();
      hit={p:h.point.clone(),n};
    }
    if(!hit) hit=nearestVertex(g.p,0.022);
  }
  if(!hit) return null;
  return {rec,p:hit.p,n:hit.n};
}

/* ── 表面测地线 ──
 * 直接在穴位之间连空间曲线会悬空、会穿过腋窝空腔；用“方位锥取表面点”又会被表面起伏带着左右摆动，
 * 于是两穴之间反而比经脉本身还弯。这里改成沿网格边求最短表面路径：
 * 路径必然落在体表上（不会悬空），且是局部最短（不会为了取到某个凸起而绕弯）。 ── */
const GEOD = MT.GEOD;

/* 折线等距重采样：A* 给出的是网格顶点序列，间距不均，直接建管会忽粗忽细。
 * 同时记录每个采样点落在哪一段顶点上，供后面做“邻域投影”。 */
const resamplePath = MT.resamplePath;
const projectNear = MT.projectNear, projectToSurface = MT.projectToSurface, traceRoute = MT.traceRoute;

/* ── 状态与分组 ── */
const state={mer:'ST',selected:null,hover:null,labels:true,double:false,body:true,view:'route'};
const groups={};
let routeMat=null,tubeMesh=null,markerGroup=null,labelRecords=[],markers=[],mirrorGroup=null,mirrorMarkers=[];
const sphereGeo=new THREE.SphereGeometry(.0026,14,10);
const diagnostics={};

function clearGroup(g){while(g.children.length){const c=g.children.pop();if(c.geometry&&c.geometry!==sphereGeo)c.geometry.dispose();if(c.material&&c.material.dispose&&c.material!==routeMat)c.material.dispose();}}

function buildMeridian(mer){
  const meta=INFO[mer];
  /* 清理旧 */
  if(groups[mer]){scene.remove(groups[mer]);clearGroup(groups[mer]);}
  labelRecords=labelRecords.filter(r=>r.mer!==mer);
  const g=new THREE.Group();g.visible=false;scene.add(g);groups[mer]=g;

  const raw=RAW.filter(r=>r.mer===mer);
  const right=[],left=[];
  const fails=[];
  for(const rec of raw){
    const r=resolve(rec,1); if(r) right.push(r); else fails.push(rec.code+':R');
    const l=resolve(rec,-1); if(l) left.push(l); else fails.push(rec.code+':L');
  }
  right.forEach(r=>{
    const gg=guideOf(r.rec,1);
    if(gg.c){r.c=gg.c;r.dir=gg.dir;}
  });
  left.forEach(r=>{
    const gg=guideOf(r.rec,-1);
    if(gg.c){r.c=gg.c;r.dir=gg.dir;}
  });

  const mat=new THREE.MeshStandardMaterial({
    color:new THREE.Color(meta.color),
    emissive:new THREE.Color(meta.color).multiplyScalar(.60),
    roughness:.86,metalness:0,
    polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
    side:THREE.DoubleSide
  });
  const matDark=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.95});

  /* 途经点：用于强制线路经过某个解剖标志（如腋前皱襞）。
   * 坐标只当作“大致位置”，实际位置由投影到人体表面决定，因此不会产生悬空点。 */
  function withVia(list){
    const out=[];
    for(const r of list){
      if(r.rec.via){
        for(const v of r.rec.via){
          const q=projectToSurface(new THREE.Vector3(v[0],v[1],v[2]));
          if(q) out.push({rec:r.rec,p:q.p,n:q.n,side:r.side,isVia:true});
        }
      }
      out.push(r);
    }
    return out;
  }

  function buildSide(list,side){
    list=withVia(list);
    const {pts,miss,geodFail}=traceRoute(list);
    /* tension 必须小：穴位处经脉会掉头（如中府→云门），centripetal 在那类 V 形折返上会过冲打圈。
   * 采样点已经 3mm 密集且平滑过，贴着点走即可，不需要强张力。 */
    const curve=new THREE.CatmullRomCurve3(pts,false,'catmullrom',0);
    const geo=new THREE.TubeGeometry(curve,Math.max(120,pts.length*2),.0018,8,false);
    const mesh=new THREE.Mesh(geo,mat);mesh.name=mer+'-route-'+(side>0?'R':'L');g.add(mesh);
    const ms=[];
    for(const r of list){
      if(r.isVia) continue;   /* 途经点只参与取线，不生成穴位点/标签 */
      const dotCol=new THREE.Color(meta.color).lerp(new THREE.Color(0xffffff),.55).getHex();
      const core=new THREE.Mesh(sphereGeo,new THREE.MeshBasicMaterial({color:dotCol,depthTest:true,depthWrite:true}));
      core.position.copy(r.p).addScaledVector(r.n,.0011);
      core.userData.code=r.rec.code;core.userData.side=side;
      g.add(core);ms.push({rec:r.rec,p:core.position.clone(),n:r.n,core,side,mer,baseCol:core.material.color.getHex()});
    }
    /* 量化验收：到最近体表顶点的最大距离（悬空量）与相邻段最大转折角（折角） */
    let maxDev=0,maxBend=0,maxDevAt=null,maxBendAt=null;
    for(let i=0;i<pts.length;i+=4){
      const q=projectToSurface(pts[i]);
      if(q&&q.d>maxDev){maxDev=q.d;maxDevAt=pts[i].toArray().map(v=>+v.toFixed(3));}
    }
    for(let i=1;i<pts.length-1;i++){
      const a=pts[i].clone().sub(pts[i-1]).normalize();
      const b=pts[i+1].clone().sub(pts[i]).normalize();
      const _ang=Math.acos(clamp(a.dot(b),-1,1))*180/Math.PI;
      if(_ang>maxBend){maxBend=_ang;maxBendAt=pts[i].toArray().map(v=>+v.toFixed(3));}
    }
    return {mesh,markers:ms,miss,geodFail,samples:pts.length,maxDev,maxDevAt,maxBend,maxBendAt,pts};
  }
  const R=buildSide(right,1);
  const L=buildSide(left,-1);
  L.mesh.visible=false;L.markers.forEach(m=>m.core.visible=false);
  g.userData={R,L};
  diagnostics[mer]={count:raw.length,routeSamples:R.samples,missR:R.miss,missL:L.miss,geodFailR:R.geodFail,geodFailL:L.geodFail,maxDevMm:+(R.maxDev*1000).toFixed(2),maxDevAt:R.maxDevAt,maxBendDeg:+R.maxBend.toFixed(1),maxBendAt:R.maxBendAt,failR:fails.filter(f=>f.endsWith('R')).length,failL:fails.filter(f=>f.endsWith('L')).length,failCodes:fails};

  /* 只给当前经建标签 */
  if(mer===state.mer) attachLabels(mer);
  return g;
}

function attachLabels(mer){
  document.querySelectorAll('.acu-label').forEach(e=>e.remove());
  leaders.innerHTML='';
  labelRecords=[];
  const g=groups[mer];if(!g)return;
  const list=g.userData.R.markers;
  for(const m of list){
    const meta=META[m.rec.code]||{hanzi:m.rec.code,py:''};
    const el=document.createElement('div');el.className='acu-label';el.dataset.code=m.rec.code;
    el.innerHTML='<span class="ln">'+m.rec.code.slice(2)+'</span><span>'+meta.hanzi+'</span>';
    el.style.setProperty('--mc',INFO[mer].colorHex||'#73d3ab');
    el.addEventListener('click',e=>{e.stopPropagation();selectPoint(m.rec.code,true);});
    overlay.appendChild(el);
    const line=document.createElementNS('http://www.w3.org/2000/svg','line');leaders.appendChild(line);
    labelRecords.push({m,el,line,offset:m.rec.off||[60,0],mer});
  }
}

/* ── 视角 ── */
/* 新立位人台（身高 1.684m）：踝 0.10、膝 0.49、裆 0.70、足底 0.0；
   右腿轴心 x 0.17→0.12、z −0.06→0.02；足尖朝前外约 18°（大趾 x≈0.22，小趾 x≈0.27） */
const VIEWS={
 route:{p:[.36,.52,2.62],t:[.06,.43,0]},
 medLeg:{p:[-.55,.56,2.25],t:[.07,.44,0]},
 side:{p:[2.55,.50,.25],t:[.04,.43,0]},
 back:{p:[.06,.52,-2.55],t:[.05,.43,0]},
 thigh:{p:[.38,.64,.74],t:[.10,.585,.03]},
 thighIn:{p:[.00,.66,.70],t:[.075,.61,.03]},
 thighLat:{p:[.55,.63,.36],t:[.14,.63,.02]},
 thighBack:{p:[.36,.66,-.72],t:[.10,.60,-.01]},
 knee:{p:[.48,.57,.60],t:[.13,.50,0]},
 kneeIn:{p:[-.14,.57,.46],t:[.098,.495,-.015]},
 kneeLat:{p:[.56,.57,.32],t:[.15,.50,-.01]},
 kneeBack:{p:[.40,.57,-.56],t:[.11,.505,-.03]},
 calf:{p:[.46,.40,.60],t:[.15,.29,-.01]},
 calfIn:{p:[-.16,.37,.44],t:[.122,.29,-.035]},
 calfLat:{p:[.52,.38,.26],t:[.15,.28,-.04]},
 calfBack:{p:[.38,.40,-.60],t:[.12,.29,-.06]},
 ankle:{p:[.40,.21,.46],t:[.17,.11,-.02]},
 ankleIn:{p:[-.06,.19,.42],t:[.155,.09,-.01]},
 ankleBack:{p:[.36,.20,-.42],t:[.17,.11,-.05]},
 foot:{p:[.42,.40,.44],t:[.205,.03,.02]},
 footIn:{p:[.02,.30,.44],t:[.19,.03,.02]},
 footLat:{p:[.56,.10,.03],t:[.215,.035,0]},
 /* 足底：从内前下方仰视（涌泉），该视角下隐藏地面接触阴影 */
 footSole:{p:[.05,-.22,.30],t:[.195,.01,.03]}
};
/* 每条经的默认观察角度：阴经走腿内侧、膀胱经走腿后侧、胆经走外侧 */
const DEFAULT_VIEW={ST:'route',SP:'medLeg',BL:'back',KI:'medLeg',GB:'side',LV:'medLeg'};
let camAnim=null;
function sphOf(pos,center){
  const d=pos.clone().sub(center),r=d.length();
  return {r:r||.001,th:Math.atan2(d.x,d.z),ph:Math.asin(clamp(d.y/(r||1),-1,1))};
}
function resolveView(name){return name;}
function goView(name,instant){
  const key=name;
  name=resolveView(name);
  const v=VIEWS[name];if(!v)return;
  contactMesh.visible=(name!=='footSole');
  state.view=name;
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===key));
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
    b.dataset.mer=mer;
    b.style.setProperty('--mc','#'+info.color.toString(16).padStart(6,'0'));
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
  $('.brand .pilot').textContent=info.short+'经 · '+raw.length+' 穴 · 单线贴体 · 右侧默认';
  document.querySelector('.stage-head h2').textContent=info.ab+'体表循行';
  $('#status').innerHTML='<span><i style="background:#'+info.color.toString(16).padStart(6,'0')+'"></i><b id="sideStatus">'+(state.double?'左右双侧':'右侧')+'</b> · '+raw.length+' 穴</span><span class="desktop">拖动旋转 · 滚轮缩放 · 点击穴位</span>';
}
function switchMer(mer,nofocus,instant){
  state.mer=mer;state.selected=null;
  for(const m of ORDER){if(groups[m])groups[m].visible=(m===mer);}
  const g=groups[mer];
  if(g){g.userData.R.mesh.visible=true;g.userData.R.markers.forEach(m=>m.core.visible=true);}
  renderMerList();renderPointList();attachLabels(mer);renderDetail();
  document.querySelectorAll('.point-row').forEach(r=>r.classList.remove('active'));
  applyDouble();
  if(!nofocus) goView(DEFAULT_VIEW[mer]||'route',instant);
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

/* ── 双侧 ── */
function applyDouble(){
  const g=groups[state.mer];if(!g)return;
  g.userData.L.mesh.visible=state.double;
  g.userData.L.markers.forEach(m=>m.core.visible=state.double);
  labelRecords.forEach(r=>{if(state.double){} });
}
$('#labelsBtn').addEventListener('click',()=>{state.labels=!state.labels;$('#labelsBtn').classList.toggle('active',state.labels);});
$('#bodyBtn').addEventListener('click',()=>{state.body=!state.body;body.visible=state.body;$('#bodyBtn').classList.toggle('active',!state.body);$('#bodyBtn').textContent=state.body?'隐藏人体':'显示人体';});
$('#sideBtn').addEventListener('click',()=>{state.double=!state.double;$('#sideBtn').classList.toggle('active',state.double);$('#sideBtn').textContent=state.double?'仅看右侧':'显示双侧';const s=$('#sideStatus');if(s)s.textContent=state.double?'左右双侧':'右侧';applyDouble();});

/* ── 拾取 ── */
const pointer=new THREE.Vector2();let pointerClient=null,pointerDirty=false,downAt=null;
canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);pointerClient={x:e.clientX-r.left,y:e.clientY-r.top};pointerDirty=true;});
canvas.addEventListener('pointerleave',()=>{pointerClient=null;state.hover=null;$('#hoverTip').style.display='none';});
canvas.addEventListener('pointerdown',e=>downAt={x:e.clientX,y:e.clientY});
canvas.addEventListener('pointerup',e=>{if(downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)<5&&state.hover)selectPoint(state.hover,true);downAt=null;});
function updatePicking(){
  if(!pointerClient)return;
  rayR.setFromCamera(pointer,camera);rayR.far=Infinity;
  const g=groups[state.mer];if(!g)return;
  const list=g.userData.R.markers.concat(state.double?g.userData.L.markers:[]).filter(m=>m.core.visible);
  const hits=rayR.intersectObjects(list.map(m=>m.core),false);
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
    const on=r.m.n.dot(toCam)>-0.02&&tmp.z>-1&&tmp.z<1&&x>-40&&x<w+40&&y>-40&&y<h+40;
    if(!on){r.el.classList.add('hidden');r.line.style.display='none';continue;}
    r.el.classList.remove('hidden');
    const scale=state.view==='route'?1:1.06;
    items.push({r,x,y,lx:x+r.offset[0]*scale,ly:y+r.offset[1]*scale});
  }
  /* 密集段（腕部、前臂）标签垂直避让，避免互相压住 */
  items.sort((a,b)=>a.ly-b.ly);
  for(let i=0;i<items.length;i++){
    items[i].pushed=false;
    for(let j=0;j<i;j++){
      const a=items[j],b=items[i];
      if(Math.abs(a.lx-b.lx)<58&&Math.abs(a.ly-b.ly)<20){b.ly=a.ly+20;b.pushed=true;}
    }
  }
  for(const it of items){
    const lx=clamp(it.lx,60,w-60),ly=clamp(it.ly,16,h-16);
    /* 密集段（腕、前臂）被推挤过的标签收成编号圆点，避免名称互相压住 */
    it.r.el.classList.toggle('compact',it.pushed);
    it.r.el.style.transform='translate(-50%,-50%) translate('+lx+'px,'+ly+'px)';
    it.r.line.setAttribute('x1',it.x);it.r.line.setAttribute('y1',it.y);
    it.r.line.setAttribute('x2',lx);it.r.line.setAttribute('y2',ly);it.r.line.style.display='';
  }
}

function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();leaders.setAttribute('viewBox','0 0 '+w+' '+h);}
addEventListener('resize',resize);resize();
const clock=new THREE.Clock();
function tick(){
  requestAnimationFrame(tick);const dt=Math.min(clock.getDelta(),.05);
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
    for(const m of g.userData.R.markers.concat(g.userData.L.markers)){
      const hot=m.rec.code===state.hover||m.rec.code===state.selected;
      m.core.scale.setScalar(hot?1.5:1);
      m.core.material.color.setHex(hot?0xffffff:m.baseCol);
    }
  }
  updateLabels();renderer.render(scene,camera);
}

/* ── 启动 ── */
for(const mer of ORDER) buildMeridian(mer);
renderMerList();renderPointList();
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>goView(b.dataset.view)));
groups[state.mer].visible=true;attachLabels(state.mer);renderDetail();

const params=new URLSearchParams(location.search);
if(params.get('mer')&&INFO[params.get('mer')]) switchMer(params.get('mer'),false,true);
if(VIEWS[params.get('view')]) goView(params.get('view'),true);
if(params.get('double')==='1') $('#sideBtn').click();
if(params.get('select')&&RAW.some(r=>r.code===params.get('select'))) selectPoint(params.get('select'),false);

window.LOWER={
  diagnostics,
  get state(){return {mer:state.mer,selected:state.selected,labels:state.labels,double:state.double,view:state.view};},
  get renderInfo(){return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries};},
  selectPoint,goView,switchMer,
  hideRoutes(){for(const k in groups){if(groups[k])groups[k].visible=false;}},
  positions(mer){
    const g=groups[mer||state.mer];
    return g?g.userData.R.markers.map(m=>({code:m.rec.code,pos:m.p.toArray()})):[];
  },
  routePoints(mer){
    const g=groups[mer||state.mer];
    return g?g.userData.R.pts.map(v=>v.toArray()):[];
  }
};
$('#selfcheck').textContent=JSON.stringify(diagnostics);
console.info('[LOWER_CHECK] '+JSON.stringify(diagnostics));
$('#loading').classList.add('done');tick();
})();
