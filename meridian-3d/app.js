/* ============================================================================
 * 黄帝内经十二经脉 · 左右对立的阴阳双向正负运动 · 3D 教学模型
 * 理论依据：武当山道医 祝华英《黄帝内经十二经脉秘与应用》（《中华医藏》条目本）
 * ----------------------------------------------------------------------------
 * 模型要点
 *  1. 每侧手三阴：胸→手；手三阳：手→头；足三阳：头→足；足三阴：足→胸
 *     ⇒ 同一侧的手三阴与手三阳在臂上方向相反，足三阴与足三阳在腿上方向相反
 *  2. 十二经首尾相接成一条闭合大环："如环之无端"；书中三道大循环周是这条大环的三个段落，
 *     段与段之间由三条分支经脉（脾注心中、肾注胸中、肝上注肺）相连，不是三个各自独立的闭环
 *  3. 左右两侧几何镜像，但运行方向相反：左侧正运时右侧负运
 *  4. 三道大循环周 ⇔ 脉诊 倍数（太阴阳明三倍 / 少阴太阳二倍 / 厥阴少阳一倍）
 * ========================================================================== */
(function () {
  'use strict';

  const $  = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp  = (a, b, t) => a + (b - a) * t;

  /* ===================== 1. 六经配色（三阴冷 / 三阳暖） ===================== */
  const JING = {
    厥阴: { hex:0x8b6cf0, css:'#8b6cf0', yin:true  },
    少阴: { hex:0x2ec4e6, css:'#2ec4e6', yin:true  },
    太阴: { hex:0x2ed39a, css:'#2ed39a', yin:true  },
    少阳: { hex:0xffc94d, css:'#ffc94d', yin:false },
    太阳: { hex:0xff8a4c, css:'#ff8a4c', yin:false },
    阳明: { hex:0xff5470, css:'#ff5470', yin:false }
  };

  /* ===================== 2. 十二经脉循行数据（右侧坐标） =====================
   * 点序 = 该经的"正运"方向；左侧由 x 轴镜像生成
   * 十二经首尾相接成一条闭合大环，书中称三道大循环周（见 CIRCUITS，由三条分支经脉相连）
   *
   * ⚠ pts 由 build_acu.py 生成的穴位坐标反推而来（见 MER_PATHS），
   *   使经脉管线与穴位标记严格重合——这是本版模型的关键改进。
   * -------------------------------------------------------------------- */
  const MERIDIANS = [
    { id:'LU', name:'手太阴肺经',   jing:'太阴', yin:true,  circ:1, pts:[] },
    { id:'LI', name:'手阳明大肠经', jing:'阳明', yin:false, circ:1, pts:[] },
    { id:'ST', name:'足阳明胃经',   jing:'阳明', yin:false, circ:1, pts:[] },
    { id:'SP', name:'足太阴脾经',   jing:'太阴', yin:true,  circ:1, pts:[] },
    { id:'HT', name:'手少阴心经',   jing:'少阴', yin:true,  circ:2, pts:[] },
    { id:'SI', name:'手太阳小肠经', jing:'太阳', yin:false, circ:2, pts:[] },
    { id:'BL', name:'足太阳膀胱经', jing:'太阳', yin:false, circ:2, pts:[] },
    { id:'KI', name:'足少阴肾经',   jing:'少阴', yin:true,  circ:2, pts:[] },
    { id:'PC', name:'手厥阴心包经', jing:'厥阴', yin:true,  circ:3, pts:[] },
    { id:'TE', name:'手少阳三焦经', jing:'少阳', yin:false, circ:3, pts:[] },
    { id:'GB', name:'足少阳胆经',   jing:'少阳', yin:false, circ:3, pts:[] },
    { id:'LR', name:'足厥阴肝经',   jing:'厥阴', yin:true,  circ:3, pts:[] }
  ];
  const M = Object.fromEntries(MERIDIANS.map(m => [m.id, m]));

  /* 同名阴阳对（如 阳明 = 大肠 + 胃）共享色系，但手经略亮、足经略深，体表上更好分辨两条经 */
  function merHex(id){
    const m = M[id]; if (!m) return 0xffffff;
    const hand = ['LU','HT','PC','LI','SI','TE'].indexOf(id) >= 0;
    const c = new THREE.Color(JING[m.jing].hex), hsl = {};
    c.getHSL(hsl);
    c.setHSL((hsl.h + (hand ? 0.012 : -0.012) + 1) % 1,
             clamp(hsl.s * (hand ? 0.92 : 1.06), 0, 1),
             clamp(hsl.l + (hand ? 0.09 : -0.08), 0.22, 0.86));
    return c.getHex();
  }

  /* ===================== 2b. 穴位数据集与经脉路径 =====================
   * ACUPOINTS 由 acupoints.js 提供：361 穴，含 3D 坐标与国标定位。
   * 经脉路径直接从该经穴位序列生成，保证「管��� ⊃ 穴位」严格对齐。
   * ------------------------------------------------------------------ */
  const ACU = window.ACUPOINTS || [];
  /* 361 穴贴体取点（acu-pins.js，HBM 42k 网格上取点并投影到三角面）→ 覆盖旧坐标 */
  const PINS = window.ACU_PINS || {};
  /* 左侧贴体点：HBM 42k 左右并不完全对称（左腕/左前臂与右侧差可达 12mm），
     镜像坐标要再投回左侧真实皮肤面，否则左侧穴位/线条会嵌进皮肤或浮空 */
  const PINS_L = window.ACU_PINS_LEFT || {};
  for (const a of ACU) {
    const p = PINS[a.code];
    if (p) { a.pos = [p[0], p[1], p[2]]; a.nrm = [p[3], p[4], p[5]]; }
  }
  const ACU_BY_MER = {};
  const ACU_BY_CODE = {};
  for (const a of ACU) {
    (ACU_BY_MER[a.mer] = ACU_BY_MER[a.mer] || []).push(a);
    ACU_BY_CODE[a.code] = a;
  }
  /* 肝经在 atlas 中用 LV，模型中用 LR */
  const MER_ALIAS = { LR:'LV' };
  /* 循行路径（由 build_route.py 生成）：主干 + 支脉。
     膀胱经按《灵枢·经脉》"其支者，从腰中，下挟脊，贯臀，入腘中"
     作 Y 形分叉 —— BL41–54 是背部第二侧线支脉，不是 BL40 委中的直线延续。 */
  const ROUTES = window.ROUTES || {};
  for (const m of MERIDIANS) {
    const list = ACU_BY_MER[MER_ALIAS[m.id] || m.id] || [];
    /* 按编号排序，取该经全部穴位作为路径控制点 */
    const sorted = list.slice().sort((x,y) => (+x.id.split('-')[1]) - (+y.id.split('-')[1]));
    m.acus = sorted;
    const route = ROUTES[MER_ALIAS[m.id] || m.id];
    if (route && route.legs && route.legs.length) {
      /* 每个 leg = 一条独立管线（主干 + 支脉） */
      m.legs = route.legs.map(lg => ({
        id: lg.id, name: lg.name, branch: !!lg.branch,
        pts: lg.pts, acu: lg.acu
      }));
    } else {
      m.legs = [{ id: m.id + '-main', name: '主干', branch: false,
                  pts: sorted.map(a => a.pos), acu: sorted.map(a => a.code) }];
    }
    /* 胃经头面支：《灵枢》「循颊车，上耳前…至额颅」是主干末梢；「其支者，从大迎前下人迎」，
       故 ST9 起于支者而非 ST8 之后。按编号直连 ST8→ST9 会横贯面颊（测地线绕出折返多边形），
       这里拆成：主干 ST1–ST5 → ST9–ST45（环周用），头面支 ST5→ST6→ST7→ST8（支脉细管）。 */
    if (m.id === 'ST' && m.legs[0].acu.length > 8) {
      const main = m.legs[0];
      const num = c => +String(c).replace(/\D/g, '');
      const mainAcu = main.acu.filter(c => num(c) <= 5 || num(c) > 8);
      const headAcu = main.acu.filter(c => num(c) >= 5 && num(c) <= 8);
      m.legs = [
        { ...main, acu: mainAcu },
        { ...main, id: 'ST-head', name: '头面支（大迎→颊车→下关→头维）', branch: true, acu: headAcu }
      ];
    }
    m.pts = m.legs[0].pts;   /* 主干路径（供十二经大环使用） */
  }
  /* 任督二脉不属十二经循环周，但穴位同样展示 */
  const CV_ACUS = (ACU_BY_MER['CV']||[]).slice().sort((x,y)=>(+x.id.split('-')[1])-(+y.id.split('-')[1]));
  const GV_ACUS = (ACU_BY_MER['GV']||[]).slice().sort((x,y)=>(+x.id.split('-')[1])-(+y.id.split('-')[1]));

  /* 三道大循环周是同一闭合大环上的三个段落：大环 = 12 经 + 3 条分支接缝 */
  const BIG_ORDER = ['LU','LI','ST','SP','HT','SI','BL','KI','PC','TE','GB','LR'];
  const PULSES_BIG = 9;    // 大环上的脉冲数（每环周段 3 个，密度与旧版一致）
  const CYCLE_BIG  = 12;   // 脉冲绕整条大环一周的秒数（约为单环周的 3 倍）
  const CIRCUITS = {
    1:{ name:'第一环周', pair:'太阴 ↔ 阳明', mult:3, rate:'三倍', yang:'阳明',
        desc:'手太阴起于胸中，出交手阳明；手阳明上行至头交足阳明；足阳明下行至足交足太阴；足太阴上行至腹——第一道大循环周。其支者复从胃，别上膈，注心中，接第二环周手少阴。脉口大三倍于人迎者，病在手足太阴阳明。',
        quote:'寸口大三倍于人迎 —— 病在手足太阴阳明' },
    2:{ name:'第二环周', pair:'少阴 ↔ 太阳', mult:2, rate:'二倍', yang:'太阳',
        desc:'手少阴起于心中，出交手太阳；手太阳上行至头交足太阳；足太阳下行至足交足少阴；足少阴上行至腹——第二道大循环周。其支者从肺出络心，注胸中，接第三环周手厥阴。脉口大二倍于人迎者，病在手足少阴太阳。',
        quote:'寸口大二倍于人迎 —— 病在手足少阴太阳' },
    3:{ name:'第三环周', pair:'厥阴 ↔ 少阳', mult:1, rate:'一倍', yang:'少阳',
        desc:'手厥阴起于胸中，出交手少阳；手少阳上行至头交足少阳；足少阳下行至足交足厥阴；足厥阴上行至腹——第三道大循环周。其支者复从肝，别贯膈，上注肺，复接手太阴。脉口大一倍于人迎者，病在手足厥阴少阳。',
        quote:'寸口大一倍于人迎 —— 病在手足厥阴少阳' }
  };
  const CIRC_MEMBERS = { 1:['LU','LI','ST','SP'], 2:['HT','SI','BL','KI'], 3:['PC','TE','GB','LR'] };

  /* 十五别络（本书第四章）：十二经别络 + 任脉之别"尾翳"（鸠尾）+ 督脉之别"长强" + 脾之大络"大包"。
   * openPol = true 表示"本经正运时别穴开放"；false 表示"本经反运时开放"；null = 本书未载开阖极性。
   * 第九章明载开阖极性的只有脾/胃/肺/大肠四对：公孙反运开、丰隆正运开、列缺正运开、偏历反运开。
   * src: 'book' 原文明载（实心）/ 'infer' 依全书通例推演（空心）。位置直接取同名穴 pin，与 361 穴标记严格同点。 */
  const BIE = [
    { m:'LU', n:'列缺', code:'LU7',  openPol:true,  src:'book',  rule:'肺经正运则列缺开、中焦下络大肠之脉闭；反运则反之（本书第九章明载）' },
    { m:'LI', n:'偏历', code:'LI6',  openPol:false, src:'book',  rule:'大肠经正运则缺盆内“络肺”之脉开、偏历闭；反运则偏历开、络肺闭（本书第九章明载）' },
    { m:'SP', n:'公孙', code:'SP4',  openPol:false, src:'book',  rule:'脾经正运则“属脾络胃”之脉开、公孙闭；反运则公孙开、属脾络胃闭（本书第九章明载）' },
    { m:'ST', n:'丰隆', code:'ST40', openPol:true,  src:'book',  rule:'胃经正运则丰隆开、“属胃络脾”之脉闭；反运则属胃络脾开、丰隆闭（本书第九章明载）' },
    { m:'SP', n:'大包', code:'SP21', openPol:null,  src:'book',  rule:'脾之大络（本书第四章十五别络）；开阖极性未明载' },
    { m:'CV', n:'尾翳（鸠尾）', code:'CV15', openPol:null, src:'book', rule:'任脉之别"尾翳"（本书第四章十五别络）；开阖极性未明载' },
    { m:'GV', n:'长强', code:'GV1',  openPol:null,  src:'book',  rule:'督脉之别"长强"（本书第四章十五别络）；开阖极性未明载' },
    { m:'HT', n:'通里', code:'HT5',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'PC', n:'内关', code:'PC6',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'SI', n:'支正', code:'SI7',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'TE', n:'外关', code:'TE5',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'KI', n:'大钟', code:'KI4',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'LR', n:'蠡沟', code:'LV5',  openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'BL', n:'飞扬', code:'BL58', openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' },
    { m:'GB', n:'光明', code:'GB37', openPol:true,  src:'infer', rule:'依全书通例推演（十五别络之一，开阖极性未明载）' }
  ];
  for (const b of BIE) { const a = ACU_BY_CODE[b.code]; if (a) { b.p = a.pos.slice(); b.n = a.nrm; } }

  /* ===================== 3. 状态 ===================== */
  const S = {
    phase:0,            // 0 → 右侧正运；1 → 左侧正运
    revT:1,             // 相位翻转动画进度
    playing:true,
    speed:1,
    showBie:true, showLabels:true, showArrow:true, showBody:true,
    showAcu:true,        // 穴位标记显隐
    showRendu:true,      // 任督二脉左右升降珠
    showWushu:false,     // 五输穴图层（井荥俞经合·阳经加原）
    showGen:false,       // 根结 · 根溜注入图层
    theorySel:'LU',      // 书本三题图层当前展示的经
    showAcuLabel:false,  // 是否显示全部穴位名（默认仅悬停显示）
    jing:new Set(Object.keys(JING)),
    circ:new Set([1,2,3]),
    mirrorMode:false,   // 镜像对照台模式
    focusCirc:null,     // 单环聚焦
    hover:null,
    hoverAcu:null,      // 悬停穴位 code
    selAcu:null,        // 选中穴位 code
    acuFilter:null,     // 穴位筛选：null=全部，否则经 id
    acuRegion:null,     // 穴位筛选：部位
    step:0,
    pulseMode:'guo'     // guo 太过 | bu 不及
  };
  const merVisibleM = (m) => !!m && S.jing.has(m.jing) && (S.focusCirc ? m.circ === S.focusCirc : true);

  /* ===================== 4. 渲染器 / 场景 ===================== */
  const canvas = $('#gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.03, 100);
  camera.position.set(0.05, 1.12, 3.30);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.95, 0);
  controls.enableDamping = true; controls.dampingFactor = 0.075;
  controls.minDistance = 0.45; controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.93;
  controls.update();

  /* 影棚灯光 + IBL 由公共舞台 body-stage.js 提供（见 §5） */

  /* 地面光晕 + 网格 */
  (function ground(){
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const rg = g.createRadialGradient(128,128,0,128,128,128);
    rg.addColorStop(0,'rgba(70,120,215,.28)'); rg.addColorStop(.45,'rgba(46,86,175,.15)');
    rg.addColorStop(1,'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0,0,256,256);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7,7), new THREE.MeshBasicMaterial({
      map:new THREE.CanvasTexture(c), transparent:true, depthWrite:false, blending:THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI/2; m.position.y = 0.001; scene.add(m);
    const gr = new THREE.GridHelper(5, 20, 0x243a60, 0x121c30);
    gr.material.transparent = true; gr.material.opacity = 0.055; gr.position.y = 0.002; scene.add(gr);
  })();

  /* 标签覆盖层：侧标 / 象限标题 / 经脉标签共用，须先于各类声明 */
  const labelLayer = $('#labels');

  /* ===================== 5. 写实人体舞台 =====================
   * HBM 42k 网格 + 顶点凹陷 AO + 物理皮肤材质 + 解析着色眼球 + 影棚灯光/IBL
   * 全部来自公共模块 body-stage.js（与上肢/下肢/任督专页同一套人体）。
   * ------------------------------------------------------------------ */
  const bodyGroup = new THREE.Group(); scene.add(bodyGroup);
  let STAGE = null, MT = null;
  if (window.BodyStage && window.BODY_MESH && window.BODY_MESH.positions) {
    STAGE = window.BodyStage.create(THREE, { renderer, scene, contact: false });
    /* 注：STAGE.group 含灯光，直接留在 scene；显隐只切换人体与眼球（见 §16） */
  } else {
    /* 兜底：极简体块 */
    const m = new THREE.MeshStandardMaterial({ color:0xaec4e8, transparent:true, opacity:0.10, depthWrite:false });
    const b = (p,r)=>{const o=new THREE.Mesh(new THREE.SphereGeometry(r,20,14),m);o.position.set(p[0],p[1],p[2]);bodyGroup.add(o);return o;};
    b([0,1.30,0],.15); b([0,1.05,0],.12); b([0,.90,0],.13); b([0,1.64,.004],.098);
    for (const s of [1,-1]){ b([s*.19,1.32,0],.055); b([s*.24,1.07,0],.04); b([s*.26,.86,0],.028);
      b([s*.10,.88,0],.062); b([s*.108,.52,0],.05); b([s*.104,.14,0],.026); }
    scene.add(bodyGroup);
  }
  if (window.MeridianTube && window.BODY_MESH) MT = window.MeridianTube.create(THREE, window.BODY_MESH);

  /* 肘 / 膝：阴阳经气交换带（"手不过肘，足不过膝"） */
  const hingeMarks = [];
  for (const s of [1,-1]) {
    for (const p of [[s*0.223,1.072,-0.004],[s*0.108,.470,0]]) {
      const g = new THREE.Group(); g.position.set(p[0],p[1],p[2]);
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.054,0.004,8,28),
        new THREE.MeshBasicMaterial({ color:0xffd28a, transparent:true, opacity:0.42, blending:THREE.AdditiveBlending, depthWrite:false }));
      t.rotation.x = Math.PI/2; g.add(t);
      scene.add(g); hingeMarks.push({ g, t });
    }
  }

  /* ===================== 6. 经脉管线（着色器） ===================== */
  const VS = `
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position,1.0);
      vN = normalize(mat3(modelMatrix) * normal);
      vV = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const FS = `
    uniform float uTime,uDir,uSpeed,uRepeat,uOffset,uDim,uGlow,uBase;
    uniform vec3 uColor,uDark;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){
      float f = fract(vUv.x*uRepeat + uOffset - uTime*uSpeed*uDir);
      float head = smoothstep(0.0,0.045,f)*pow(1.0-f,2.4);
      float ring = pow(1.0-abs(f*2.0-1.0),9.0);
      float pulse = max(head, ring*0.42);
      float fres = pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.0);
      vec3 col = mix(uDark,uColor,uBase + pulse*0.9);
      col += uColor*fres*(0.30+uGlow*0.55);
      col += uColor*pulse*(0.55+uGlow*0.9);
      float a = (0.34+pulse*0.62)*uDim;
      gl_FragColor = vec4(col, clamp(a,0.0,1.0));
    }`;

  function tubeMat(hex, repeat, offset, speed){
    return new THREE.ShaderMaterial({
      uniforms:{
        uTime:{value:0}, uDir:{value:1}, uSpeed:{value:speed}, uRepeat:{value:repeat},
        uOffset:{value:offset}, uDim:{value:1}, uGlow:{value:0}, uBase:{value:0.3},
        uColor:{value:new THREE.Color(hex)},
        uDark:{value:new THREE.Color(hex).multiplyScalar(0.20)}
      },
      vertexShader:VS, fragmentShader:FS,
      transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending
    });
  }

  /* 三道大循环周的专属配色（红/紫/青，与六经色系区分开） */
  const CIRC_COLOR = { 1:0xff4d6d, 2:0x9b6cf5, 3:0x2ec4e6 };
  const CIRC_CSS   = { 1:'#ff4d6d', 2:'#9b6cf5', 3:'#2ec4e6' };

  const PULSES = 3;        // 每个环周上的脉冲数（镜像台小环用）
  const CYCLE  = 4.0;      // 跑完一整圈的秒数

  /* —— 十二经大环材质 ——
   * 一条闭合管线贯穿 12 经；顶点属性 aSeg 标记该顶点属于 第1/2/3 环周 或 分支接缝（0）。
   * 无聚焦时三段各用环周色（红/紫/青），接缝（体内分支）用白；聚焦某环周时只提亮该段 4 经。 */
  const VS_BIG = `
    attribute float aSeg;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vSeg;
    void main(){
      vUv = uv; vSeg = aSeg;
      vec4 wp = modelMatrix * vec4(position,1.0);
      vN = normalize(mat3(modelMatrix) * normal);
      vV = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;
  const FS_BIG = `
    uniform float uTime,uDir,uSpeed,uRepeat,uOffset,uDim,uGlow,uBase,uFocus;
    uniform vec3 uC1,uC2,uC3,uCT;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vSeg;
    void main(){
      float f = fract(vUv.x*uRepeat + uOffset - uTime*uSpeed*uDir);
      float head = smoothstep(0.0,0.045,f)*pow(1.0-f,2.4);
      float ring = pow(1.0-abs(f*2.0-1.0),9.0);
      float pulse = max(head, ring*0.42);
      float fres = pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.0);
      float isT = step(vSeg, 0.5);
      vec3 c = isT > 0.5 ? uCT : (vSeg < 1.5 ? uC1 : (vSeg < 2.5 ? uC2 : uC3));
      float act = 1.0;
      if (uFocus > 0.5) {
        act = abs(vSeg - uFocus) < 0.5 ? 1.0 : 0.10;
        if (isT > 0.5) act = 0.18;
      } else if (isT > 0.5) {
        act = 0.55;
      }
      vec3 col = mix(c*0.20, c, uBase + pulse*0.9);
      col += c*fres*(0.30 + uGlow*0.55);
      col += c*pulse*(0.55 + uGlow*0.9);
      float a = (0.34 + pulse*0.62) * uDim * act;
      gl_FragColor = vec4(col, clamp(a,0.0,1.0));
    }`;
  function bigLoopMat(){
    return new THREE.ShaderMaterial({
      uniforms:{
        uTime:{value:0}, uDir:{value:1}, uSpeed:{value:PULSES_BIG / CYCLE_BIG}, uRepeat:{value:PULSES_BIG},
        uOffset:{value:0}, uDim:{value:1}, uGlow:{value:0}, uBase:{value:0.30}, uFocus:{value:0},
        uC1:{value:new THREE.Color(CIRC_COLOR[1])}, uC2:{value:new THREE.Color(CIRC_COLOR[2])},
        uC3:{value:new THREE.Color(CIRC_COLOR[3])}, uCT:{value:new THREE.Color(0xffffff)}
      },
      vertexShader:VS_BIG, fragmentShader:FS_BIG,
      transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending
    });
  }

  /* ——— 贴体循行线：穴位序列 → 体表测地线（meridian-tube.js） ———
   * 穴位用的是 acu-pins.js 里 42k 网格上的贴体点；相邻穴之间走网格边 A*，
   * 再等距重采样 → 平滑/投影交替 → pin 复位，得到「落在皮肤上」的连续折线。 */
  const pinOf = {}, pinOfL = {};
  for (const a of ACU) if (PINS[a.code]) pinOf[a.code] = { p:new THREE.Vector3(a.pos[0], a.pos[1], a.pos[2]), n:new THREE.Vector3(a.nrm[0], a.nrm[1], a.nrm[2]) };
  for (const c of Object.keys(PINS_L)) { const q = PINS_L[c]; pinOfL[c] = { p:new THREE.Vector3(q[0], q[1], q[2]), n:new THREE.Vector3(q[3], q[4], q[5]) }; }
  const TRACE = { R:{}, L:{} };
  const traceStats = { routes:0, miss:0, geodFail:0, fail:[], ms:0 };
  /* —— 左侧路径对称校准（选路不一致的穴段） ——
   * HBM 网格左右不完全对称，A* 在左右会选到不同的贴体斜线（胃经气冲→髀关最明显，中段错开 3–4cm；
   * 侧腹、掌面、臀、腋前等凸凹过渡处也有 8–54mm 的选路差）。只扫“选路不一样”的段：
   * 折返/锐角（穴位次序本身回折）和随体表（前臂/手网格左右本身差 ≤12mm）的段不动。
   * 做法：右侧路径已求得后，把指定相邻穴段的右侧路径镜像 x、投到左侧皮肤（抬升 RAISE），
   * 替换左侧同段的中间点；两端仍是各自实测的左侧穴位点，该段左右走向一致。 */
  const SIDE_ALIGN = {
    'LU-main':  ['LU4>LU5','LU5>LU6','LU6>LU7'],
    'LI-main':  ['LI11>LI12','LI12>LI13','LI13>LI14','LI14>LI15','LI15>LI16'],
    'SP-main':  ['SP5>SP6','SP8>SP9','SP9>SP10'],
    'HT-main':  ['HT7>HT8'],
    'SI-main':  ['SI7>SI8','SI11>SI12','SI12>SI13','SI13>SI14'],
    'BL-main':  ['BL7>BL8','BL8>BL9','BL9>BL10','BL35>BL36','BL36>BL37','BL56>BL57','BL57>BL58','BL58>BL59'],
    'BL-branch':['BL54>BL36'],
    'KI-main':  ['KI2>KI3','KI10>KI11','KI11>KI12'],
    'PC-main':  ['PC1>PC2','PC6>PC7','PC7>PC8','PC8>PC9'],
    'TE-main':  ['TE9>TE10','TE10>TE11'],
    'GB-main':  ['GB19>GB20','GB20>GB21','GB21>GB22','GB29>GB30','GB30>GB31','GB31>GB32','GB32>GB33','GB33>GB34','GB34>GB35','GB35>GB36'],
    'LV-main':  ['LV3>LV4','LV4>LV5','LV6>LV7','LV7>LV8','LV8>LV9','LV11>LV12','LV12>LV13','LV13>LV14'],
    /* 胃经整经对齐（本轮之前已拉齐，保持原样） */
    'ST-main':  'ALL',
    'ST-head':  'ALL'
  };
  const ALIGN_SET = {};
  for (const k of Object.keys(SIDE_ALIGN)) ALIGN_SET[k] = SIDE_ALIGN[k] === 'ALL' ? 'ALL' : new Set(SIDE_ALIGN[k]);
  function alignLeftToRight(leg, pts){
    const sel = ALIGN_SET[leg.id]; if (!sel || !MT) return pts;
    const rr = TRACE.R[leg.id]; if (!rr || !rr.pts || rr.pts.length < 4) return pts;
    const rp = rr.pts, RAISE = 0.0015;
    const nearIdx = (arr, p) => { let bi = 0, bd = Infinity; for (let i = 0; i < arr.length; i++) { const d = arr[i].distanceToSquared(p); if (d < bd) { bd = d; bi = i; } } return bi; };
    const acu = leg.acu;
    for (let k = 0; k < acu.length - 1; k++) {
      const ca = acu[k], cb = acu[k + 1];
      if (sel !== 'ALL' && !sel.has(ca + '>' + cb)) continue;
      const qa = pinOf[ca], qb = pinOf[cb]; if (!qa || !qb) continue;
      const pa = pinOfL[ca] ? pinOfL[ca].p : new THREE.Vector3(-qa.p.x, qa.p.y, qa.p.z);
      const pb = pinOfL[cb] ? pinOfL[cb].p : new THREE.Vector3(-qb.p.x, qb.p.y, qb.p.z);
      const ia = nearIdx(pts, pa), ib = nearIdx(pts, pb);
      const ja = nearIdx(rp, qa.p), jb = nearIdx(rp, qb.p);
      if (!(ia + 1 < ib) || !(ja + 1 < jb)) continue;
      const mid = [];
      for (let j = ja + 1; j < jb; j++) {
        const q = rp[j].clone(); q.x = -q.x;
        const hit = MT.projectToSurface(q);
        if (!hit) { mid.push(q); continue; }
        /* 网格面法线朝外（与 traceRoute 内 projectNear 同一约定），不要再翻向 */
        mid.push(hit.p.clone().addScaledVector(hit.n, RAISE));
      }
      if (mid.length) pts.splice(ia + 1, ib - ia - 1, ...mid);
    }
    return pts;
  }
  function traceLeg(leg, side){
    const bucket = side > 0 ? TRACE.R : TRACE.L;
    if (bucket[leg.id]) return bucket[leg.id];
    const t0 = performance.now();
    let res;
    if (MT) {
      const list = [];
      for (const code of leg.acu) {
        const q = side < 0 ? (pinOfL[code] || pinOf[code]) : pinOf[code]; if (!q) continue;
        const p = q.p.clone(), n = q.n.clone();
        if (side < 0 && !pinOfL[code]) { p.x = -p.x; n.x = -n.x; }
        list.push({ p, n, code });
      }
      res = MT.traceRoute(list, { raise: 0.0015, calm: 10 });
      if (side < 0 && res && res.pts && res.pts.length > 3) res.pts = alignLeftToRight(leg, res.pts);
    } else {
      res = { pts: leg.pts.map(p => new THREE.Vector3(side*p[0], p[1], p[2])), miss:0, geodFail:1 };
    }
    const curve = MT ? MT.curveOf(res.pts, false) : new THREE.CatmullRomCurve3(res.pts, false, 'centripetal', 0.12);
    const out = { pts: res.pts, curve, len: curve.getLength(), miss: res.miss, geodFail: res.geodFail, leg };
    traceStats.routes++; traceStats.miss += res.miss; traceStats.geodFail += res.geodFail; traceStats.ms += performance.now() - t0;
    if (!res.pts || res.pts.length < 2) traceStats.fail.push(leg.id + (side < 0 ? ':L' : ':R'));
    bucket[leg.id] = out;
    return out;
  }

  /* —— 环周接缝 ——
   * 环内相邻两经首尾并不重合（少商→商阳、隐白→极泉…），直接连弦会横穿空气/钻进胸肩；
   * 环内接缝改为在体表求一小段测地线，大环全程压在皮肤上。
   * 跨环周的三种接缝是本书三条分支经脉（脾注心中 / 肾注胸中 / 肝上注肺），
   * 与体内分支虚线同源：直线插值后逐点投到体表（示意，不循体表）。 */
  function seamPts(a, b){
    if (!MT) { const o = []; for (let k = 0; k <= 6; k++) o.push(a.clone().lerp(b, k / 6)); return o; }
    const qa = MT.projectToSurface(a), qb = MT.projectToSurface(b);
    if (!qa || !qb) return [a.clone(), b.clone()];
    const r = MT.traceRoute([{ p:qa.p.clone(), n:qa.n.clone() }, { p:qb.p.clone(), n:qb.n.clone() }], { raise: 0.0015, calm: 4 });
    return (r.pts && r.pts.length > 1) ? r.pts : [a.clone(), b.clone()];
  }
  function branchPts(a, b){
    const o = [];
    for (let k = 0; k <= 12; k++) {
      const q = a.clone().lerp(b, k/12);
      const pr = MT ? MT.projectToSurface(q) : null;
      if (pr) q.copy(pr.p).addScaledVector(pr.n, 0.0014);
      o.push(q);
    }
    return o;
  }

  /* 侧别：1 = 右，-1 = 左 */
  function buildSide(side){
    const out = { meridians:{}, circuits:{}, order:[], bigLoop:null };

    /* —— 先算每条经的贴体线、弧长与环内累计偏移 —— */
    for (const c of [1,2,3]) {
      const members = CIRC_MEMBERS[c];
      let cum = 0; const segs = [];
      for (const id of members) {
        const m = M[id];
        const tr = traceLeg(m.legs[0], side);
        segs.push({ id, curve:tr.curve, len:tr.len, cum, pts:tr.pts, circ:c });
        cum += tr.len;
      }
      out.circuits[c] = { segs, total:cum, members };
    }

    /* —— 十二经大环：一侧一条首尾相接的闭合细管，脉冲在整条大环上连续流转 ——
     * 顺序 LU→LI→ST→SP ─(脾支注心中)→ HT→SI→BL→KI ─(肾支注胸中)→ PC→TE→GB→LR ─(肝支上注肺)→ LU
     * aSeg 顶点属性标记环周段落：1/2/3 = 该顶点的所属环周，0 = 跨环周的分支接缝。 */
    const segs12 = BIG_ORDER.map(id => out.circuits[M[id].circ].segs.find(s => s.id === id));
    const raw = [], rawTag = [];
    segs12.forEach((sg, i) => {
      for (let k = (i === 0 ? 0 : 1); k < sg.pts.length; k++) { raw.push(sg.pts[k].clone()); rawTag.push(sg.circ); }
      const nx = segs12[(i + 1) % segs12.length];
      const a = sg.pts[sg.pts.length - 1], b = nx.pts[0];
      const branch = sg.circ !== nx.circ;
      if (branch || a.distanceTo(b) > 0.003) {
        const sp = branch ? branchPts(a, b) : seamPts(a, b);
        for (let k = 1; k < sp.length; k++) { raw.push(sp[k].clone()); rawTag.push(branch ? 0 : sg.circ); }
      }
    });
    /* 去掉过密点（<1.2mm）避免闭环样条在接缝处打结 */
    const clean = [], cleanTag = [];
    for (let i = 0; i < raw.length; i++) {
      if (!clean.length || clean[clean.length-1].distanceTo(raw[i]) > 0.0012) { clean.push(raw[i]); cleanTag.push(rawTag[i]); }
    }
    if (clean.length > 2 && clean[0].distanceTo(clean[clean.length-1]) < 0.0012) { clean.pop(); cleanTag.pop(); }
    const loop = MT ? MT.curveOf(clean, true) : new THREE.CatmullRomCurve3(clean, true, 'centripetal', 0.12);
    const geo = MT ? MT.tubeOf(loop, 0.0027, { closed:true, min:300, max:4800, step:0.0046, radial:8 })
                   : new THREE.TubeGeometry(loop, 700, 0.0095, 10, true);
    /* 按弧长把环周编号写进 aSeg：TubeGeometry 的 uv.x = 沿弧长比例（getPointAt） */
    {
      const n = clean.length, cum = new Float32Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i-1] + clean[i].distanceTo(clean[i-1]);
      const total = cum[n-1] + clean[n-1].distanceTo(clean[0]);
      const uv = geo.attributes.uv, arr = new Float32Array(uv.count);
      for (let v = 0; v < uv.count; v++) {
        const f = ((uv.getX(v) % 1) + 1) % 1, d = f * total;
        let lo = 0, hi = n - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid - 1; }
        arr[v] = cleanTag[lo];
      }
      geo.setAttribute('aSeg', new THREE.BufferAttribute(arr, 1));
    }
    const mat = bigLoopMat();
    mat.uniforms.uBase.value = 0.30;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    scene.add(mesh);
    out.bigLoop = { mesh, mat, loop, pts:clean, tags:cleanTag, len:loop.getLength() };

    /* —— 单经贴体细管：皮肤上的实体脉管（物理材质 + 自发光），逐 leg 建 ——
       支脉管径更细、更暗，视觉上从属于主干。 */
    for (const m of MERIDIANS) {
      const c = m.circ;
      const { segs, total } = out.circuits[c];
      const sg = segs.find(x => x.id === m.id);
      const hex = merHex(m.id);
      const rec = { mesh:null, mat:null, m, side, curve:sg.curve, len:sg.len, circ:c,
                    leg: m.legs[0], legs:[] };
      for (const leg of m.legs) {
        const tr = traceLeg(leg, side);
        const r = leg.branch ? 0.0016 : 0.0022;
        const geo = MT ? MT.tubeOf(tr.curve, r, { closed:false, min:48, max:2600, step:0.0040, radial:8 })
                       : new THREE.TubeGeometry(tr.curve, Math.max(40, Math.round(tr.len*70)), leg.branch ? 0.0030 : 0.0044, 8, false);
        const mat = new THREE.MeshStandardMaterial({
          color:new THREE.Color(hex), emissive:new THREE.Color(hex).multiplyScalar(.55),
          emissiveIntensity: leg.branch ? 0.34 : 0.5,
          roughness:.78, metalness:0,
          polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4,
          transparent:true, opacity: leg.branch ? 0.78 : 0.96, side:THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 2;
        mesh.userData = { mid:m.id, side, leg:leg.id };
        scene.add(mesh);
        const lrec = { mesh, mat, curve:tr.curve, len:tr.len, leg };
        rec.legs.push(lrec);
        if (!leg.branch) { rec.mesh = mesh; rec.mat = mat; rec.curve = tr.curve; rec.len = tr.len; }
      }
      out.meridians[m.id] = rec;
      out.order.push(m.id);
    }
    return out;
  }

  const SIDE_R = buildSide(1);
  const SIDE_L = buildSide(-1);
  const ALL = [];
  for (const id of SIDE_R.order) { ALL.push(SIDE_R.meridians[id]); ALL.push(SIDE_L.meridians[id]); }

  /* ——— 任督二脉：本书第五章——“任、督二脉各是两条经脉相合并，亦有左右各自不同的升降” ———
   *   · 形态：中线上每侧各画一条并行线（外移 ±3.5mm 后投回皮肤），两条并而为中线；
   *   · 方向（第五章原文）：任脉属阴、与足三阴运动相反；督脉属阳、与足三阳运动相反。
   *     右侧正运时：足三阴上升 ⇒ 右侧任脉下降、左侧任脉上升；
   *                 足三阳下降 ⇒ 右侧督脉上升、左侧督脉下降。
   *   ROUTE 数组由尾(下)→头(上) 排列，dir=+1 沿数组（上升）、-1 反向（下降）。 */
  const renduGroup = new THREE.Group(); scene.add(renduGroup);
  const renduRecs = [], renduBeads = [];
  (function buildRendu(){
    const RR = window.RENDU_ROUTE || {};
    const OFF = 0.0035, LIFT = 0.0019;
    for (const [key, hex] of [['CV', 0x7de3c8], ['GV', 0xffc94d]]) {
      const raw = RR[key]; if (!raw || raw.length < 2) continue;
      const beadGeo = new THREE.SphereGeometry(0.0052, 8, 6);
      for (const side of [1,-1]) {
        /* 左右两条并行线：各自向外侧偏移后投回体表并沿法线抬起，两条线都压在皮肤上 */
        const pts = raw.map(p => {
          const q = new THREE.Vector3(side * OFF, p[1], p[2]);
          const hit = MT ? MT.projectToSurface(q) : null;
          if (hit) q.copy(hit.p).addScaledVector(hit.n, LIFT);
          return q;
        });
        const curve = MT ? MT.curveOf(pts, false) : new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.1);
        const geo = MT ? MT.tubeOf(curve, 0.0019, { min:60, max:1800, step:0.0040, radial:8 })
                       : new THREE.TubeGeometry(curve, 300, 0.0026, 8, false);
        const mat = new THREE.MeshStandardMaterial({
          color:new THREE.Color(hex), emissive:new THREE.Color(hex).multiplyScalar(.55), emissiveIntensity:.42,
          roughness:.78, metalness:0, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4,
          transparent:true, opacity:.95, side:THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 2;
        mesh.userData = { mer:key, side };
        renduGroup.add(mesh);
        const rec = { key, side, hex, mesh, mat, curve, len:curve.getLength() };
        renduRecs.push(rec);
        /* 升降珠：每侧每条脉若干珠，沿“与足三阴/三阳相反”的方向流动（开关见显示选项） */
        const nB = Math.max(3, Math.round(rec.len / 0.13));
        for (let i = 0; i < nB; i++) {
          const bm = new THREE.MeshBasicMaterial({ color:hex, transparent:true, opacity:0.9,
            blending:THREE.AdditiveBlending, depthWrite:false });
          const bead = new THREE.Mesh(beadGeo, bm);
          bead.renderOrder = 4;
          renduGroup.add(bead);
          renduBeads.push({ bead, mat: bm, rec, t: i / nB });
        }
      }
    }
  })();

  /* ——— 体内交接段（示意） ———
   * 本书第十三章：三道大循环周之间的联系依靠三条分支经脉——
   *   足太阴脾经「其支者，复从胃，别上膈，注心中」→ 交手少阴心经（第一环周接第二环周）
   *   足少阴肾经「其支者，从肺出络心，注胸中」→ 交手厥阴心包（第二环周接第三环周）
   *   足厥阴肝经「其支者，复从肝，别贯膈，上注肺」→ 复交手太阴肺经（第三环周接回第一环周）
   * 用低透明度虚线示意这三段体内分支（不循体表），不属于体表循行线。 */
  const dashGroup = new THREE.Group(); scene.add(dashGroup);
  const INNER_LINK = [
    { key:'SP>HT', from:'SP', to:'HT', circ:1, note:'脾经支：复从胃，别上膈，注心中' },
    { key:'KI>PC', from:'KI', to:'PC', circ:2, note:'肾经支：从肺出络心，注胸中' },
    { key:'LR>LU', from:'LR', to:'LU', circ:3, note:'肝经支：复从肝，别贯膈，上注肺' }
  ];
  const dashLines = [];
  (function buildLinks(){
    for (const side of [1,-1]) {
      const S = side > 0 ? SIDE_R : SIDE_L;
      for (const br of INNER_LINK) {
        const A = S.meridians[br.from], B = S.meridians[br.to];
        if (!A || !B || !A.curve || !B.curve) continue;
        const a = A.curve.getPointAt(1), b = B.curve.getPointAt(0);
        const pts = branchPts(a, b);
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({
          color:0xffffff, transparent:true, opacity:0.46, dashSize:0.007, gapSize:0.006, depthWrite:false }));
        line.computeLineDistances();
        line.renderOrder = 3;
        dashGroup.add(line);
        dashLines.push({ line, side, circ:br.circ, key:br.key, note:br.note });
      }
    }
  })();

  /* 诊断出口（供验收脚本读取；DBG 为图层隔离开关） */
  const DBG = { loops:true, singles:true, dash:true, arrows:true };
  window.OVERVIEW = {
    stats: traceStats, pins: PINS, S, DBG, scene, dashLines,
    side: s => (s > 0 ? SIDE_R : SIDE_L),
    goView: (k) => goView(k), focusCirc: (c) => focusCirc(c)
  };

  /* ===================== 7. 流向箭头 ===================== */
  const arrowGroup = new THREE.Group(); scene.add(arrowGroup);
  const arrows = [];
  const arrowGeo = new THREE.ConeGeometry(0.0085, 0.024, 10);
  for (const rec of ALL) {
    for (const lr of rec.legs) {
      const n = Math.max(2, Math.floor(lr.len / 0.26));
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1);
        const mat = new THREE.MeshBasicMaterial({ color:merHex(rec.m.id), transparent:true,
          opacity: lr.leg.branch ? 0.45 : 0.75,
          blending:THREE.AdditiveBlending, depthWrite:false });
        const mesh = new THREE.Mesh(arrowGeo, mat);
        mesh.renderOrder = 3;
        arrowGroup.add(mesh);
        arrows.push({ mesh, rec, lr, t });
      }
    }
  }

  /* ===================== 8. 别络穴标记 ===================== */
  const bieGroup = new THREE.Group(); scene.add(bieGroup);
  const bieMarks = [];
  for (const b of BIE) {
    for (const side of [1,-1]) {
      const g = new THREE.Group();
      const blp = side < 0 ? PINS_L[b.code] : null;
      g.position.set(blp ? blp[0] : side*b.p[0], blp ? blp[1] : b.p[1], blp ? blp[2] : b.p[2]);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.013,14,10),
        new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0.9 }));
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.017,0.023,22),
        new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0.7, side:THREE.DoubleSide, depthWrite:false }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.030,14,10),
        new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0.16, blending:THREE.AdditiveBlending, depthWrite:false }));
      g.add(core, ring, halo); g.renderOrder = 4; g.scale.setScalar(b.src === 'book' ? 0.82 : 0.72); bieGroup.add(g);
      const mer = M[b.m];
      bieMarks.push({ b, side, g, core, ring, halo, mer, color: mer ? JING[mer.jing].hex : (b.m === 'CV' ? 0x7de3c8 : 0xffc94d) });
    }
  }

  /* ===================== 8c. 穴位标记层（361 穴） =====================
   * 每个穴位 = 一个可拾取的小球 + 按经配色的光晕。
   * 悬停显示名称气泡；点击锁定并展开详情卡。
   * 穴位标记与经脉管线使用同一套坐标 → 天然重合。
   * ------------------------------------------------------------------ */
  const acuGroup = new THREE.Group(); scene.add(acuGroup);
  const acuMarks = [];          // {a, side, g, core, halo, ring}
  const acuIndex = {};          // code -> [marks]
  const ACU_COLOR = {};         // 经 id -> 0xRRGGBB

  /* 穴位标记：按经配色；任督用中性色 */
  function acuHex(mer){
    if (ACU_COLOR[mer]) return ACU_COLOR[mer];
    const m = MERIDIANS.find(x => (MER_ALIAS[x.id] || x.id) === mer);
    let hex = 0x9fb4d8;
    if (m) hex = merHex(m.id);
    else if (mer === 'CV') hex = 0x7de3c8;
    else if (mer === 'GV') hex = 0xffc94d;
    ACU_COLOR[mer] = hex;
    return hex;
  }
  const ACU_CSS = {};
  function acuCss(mer){
    if (ACU_CSS[mer]) return ACU_CSS[mer];
    const h = acuHex(mer);
    ACU_CSS[mer] = '#' + h.toString(16).padStart(6,'0');
    return ACU_CSS[mer];
  }

  if (ACU.length) {
    /* 标记球做小：361 穴密集分布时，过大的球会盖住经脉管线 */
    const coreGeo = new THREE.SphereGeometry(0.0044, 8, 6);
    const haloGeo = new THREE.SphereGeometry(0.0105, 10, 8);
    const ringGeo = new THREE.RingGeometry(0.0082, 0.0100, 16);
    for (const a of ACU) {
      const hex = acuHex(a.mer);
      for (const side of [1,-1]) {
        const g = new THREE.Group();
        /* 沿法线微抬 1.5mm：贴体取点后标记球心不埋在皮肤里，也不悬空；左侧用左侧实测贴体点 */
        const lift = 0.0015;
        const lp = side < 0 ? PINS_L[a.code] : null;
        const bx = lp ? lp[0] : side * a.pos[0];
        const by = lp ? lp[1] : a.pos[1];
        const bz = lp ? lp[2] : a.pos[2];
        const lnx = lp ? lp[3] : side * (a.nrm ? a.nrm[0] : 0);
        const lny = lp ? lp[4] : (a.nrm ? a.nrm[1] : 0);
        const lnz = lp ? lp[5] : (a.nrm ? a.nrm[2] : 0);
        g.position.set(bx + lnx*lift, by + lny*lift, bz + lnz*lift);
        const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({
          color:hex, transparent:true, opacity:0.95, depthWrite:false }));
        const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({
          color:hex, transparent:true, opacity:0.20, blending:THREE.AdditiveBlending, depthWrite:false }));
        const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
          color:hex, transparent:true, opacity:0.55, side:THREE.DoubleSide, depthWrite:false }));
        core.renderOrder = 6; halo.renderOrder = 5; ring.renderOrder = 6;
        g.add(core, halo, ring);
        g.userData.acu = a.code;
        core.userData.acu = a.code;
        halo.userData.acu = a.code;
        ring.userData.acu = a.code;
        acuGroup.add(g);
        const mk = { a, side, g, core, halo, ring };
        acuMarks.push(mk);
        (acuIndex[a.code] = acuIndex[a.code] || []).push(mk);
      }
    }
  }

  /* 穴位名称气泡（悬停/选中时显示） */
  const acuTip = document.createElement('div');
  acuTip.className = 'acutip';
  acuTip.style.display = 'none';
  labelLayer.appendChild(acuTip);

  /* ===================== 8d. 镜像对照台（四象限） =====================
   * 左上 = 左侧正运   右上 = 右侧正运
   * 左下 = 左侧负运   右下 = 右侧负运
   * 每象限 = 一具极简线稿 + 一个完整闭环（手三阴→手三阳→足三阳→足三阴）
   * 四象限对照可直读：左右几何镜像、正负方向全反。
   * ------------------------------------------------------------------ */
  const mirrorStage = new THREE.Group();
  mirrorStage.visible = false;
  scene.add(mirrorStage);

  const mirrorTubes = [];   // {id, halves:[{mesh,mat,sgn}]}
  const mirrorLabels = [];  // 象限标题

  /* 极简人形骨架（局部坐标，身高约 1.0） */
  function miniFigure(){
    const g = new THREE.Group();
    const lineMat = new THREE.LineBasicMaterial({ color:0x6d86b8, transparent:true, opacity:0.32 });
    const seg = (a,b) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(a[0],a[1],0), new THREE.Vector3(b[0],b[1],0)]);
      g.add(new THREE.Line(geo, lineMat));
    };
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.085, 22),
      new THREE.MeshBasicMaterial({ color:0x6d86b8, transparent:true, opacity:0.20 }));
    head.position.set(0, 0.93, 0); g.add(head);
    seg([0,0.84],[0,0.30]);                 // 躯干
    seg([0,0.84],[0.11,0.80]);              // 右肩
    seg([0.11,0.80],[0.21,0.58]);            // 右上臂
    seg([0.21,0.58],[0.25,0.40]);            // 右前臂
    seg([0,0.30],[0.055,0.03]);              // 右腿
    return g;
  }

  /* 十二经大环的局部坐标路径（局部系：原点在胯，向上为 y；右侧半身，左列由 mirror 镜像）
   * 顺序与总览大环一致：LU→LI→ST→SP ─(脾支)→ HT→SI→BL→KI ─(肾支)→ PC→TE→GB→LR ─(肝支)→ LU
   * 每象限不再是 4 经小闭环，而是一条十二经大环，三条分支经脉以虚线接续。 */
  const MINI = {
    LU: [[0.020,0.64],[0.090,0.79],[0.200,0.59],[0.250,0.400]],
    LI: [[0.250,0.400],[0.210,0.58],[0.120,0.80],[0.075,0.90],[0.035,0.97]],
    ST: [[0.035,0.97],[0.045,0.88],[0.030,0.82],[0.020,0.64],[0.030,0.42],[0.050,0.20],[0.055,0.030]],
    SP: [[0.055,0.030],[0.062,0.20],[0.048,0.42],[0.025,0.58],[0.000,0.66]],
    HT: [[0.015,0.68],[0.095,0.76],[0.205,0.56],[0.255,0.395]],
    SI: [[0.255,0.395],[0.225,0.60],[0.145,0.83],[0.100,0.94],[0.060,0.96]],
    BL: [[0.020,0.95],[0.000,1.02],[-0.015,0.90],[-0.015,0.72],[-0.015,0.42],[-0.010,0.18],[0.020,0.040]],
    KI: [[0.020,0.040],[0.025,0.20],[0.032,0.42],[0.028,0.60],[0.008,0.70]],
    PC: [[0.008,0.70],[0.085,0.74],[0.200,0.55],[0.260,0.385]],
    TE: [[0.260,0.385],[0.230,0.60],[0.155,0.84],[0.110,0.95],[0.065,0.965]],
    GB: [[0.040,0.94],[0.080,0.905],[0.065,0.82],[0.058,0.68],[0.068,0.50],[0.072,0.32],[0.078,0.15],[0.072,0.035]],
    LR: [[0.072,0.035],[0.048,0.16],[0.032,0.40],[0.020,0.56],[0.012,0.66]]
  };
  const MINI_ORDER = ['LU','LI','ST','SP','HT','SI','BL','KI','PC','TE','GB','LR'];
  const MINI_SEAMS = [['SP','HT'],['KI','PC'],['LR','LU']];
  /* 镜像台线稿缩放与四象限布点
   * 上排 = 正运（手三阴胸→手·手三阳手→头；足三阳头→足·足三阴足→腹），下排 = 负运（方向全反）
   * 左列 = 左侧半躯干，右列 = 右侧半躯干，两列互为几何镜像
   * tOff = 象限标题相对象限中心的竖直偏移（正数在上、负数在下）
   */
  const MS = 0.72;
  const QUAD = {
    LT:{ x:-0.52, y:1.44, mirror: 1, sgn: 1, tOff: 0.50, title:'左侧 · 正运', note:'镜像右上' },
    RT:{ x: 0.52, y:1.44, mirror:-1, sgn: 1, tOff: 0.50, title:'右侧 · 正运', note:'镜像左上' },
    LB:{ x:-0.52, y:0.34, mirror: 1, sgn:-1, tOff:-0.47, title:'左侧 · 负运', note:'反向于左上' },
    RB:{ x: 0.52, y:0.34, mirror:-1, sgn:-1, tOff:-0.47, title:'右侧 · 负运', note:'反向于右上' }
  };

  /* 四象限标题（HTML 覆盖层） */
  const quadTitleEls = {};
  (function(){
    for (const key of Object.keys(QUAD)) {
      const Q = QUAD[key];
      const el = document.createElement('div');
      el.className = 'qtitle ' + (Q.sgn > 0 ? 'pos' : 'neg');
      el.innerHTML = `<b>${Q.title}</b><span>${Q.note}</span>`;
      labelLayer.appendChild(el);
      quadTitleEls[key] = el;
    }
  })();

  /* 象限内的方向箭头（随经气走） */
  const mirrorArrows = [];
  /* 静态方向标记：让"正/负"在定格画面里也能直读 */
  const mirrorMarks = [];
  (function buildMirrorStage(){
    /* 镜像轴：x = 0 的竖直虚线，标示左右两列的镜面对称关系 */
    const axisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.02, -0.30), new THREE.Vector3(0, 2.10, -0.30)]);
    const axisLine = new THREE.Line(axisGeo, new THREE.LineDashedMaterial({
      color:0x6d86b8, transparent:true, opacity:0.34, dashSize:0.045, gapSize:0.045 }));
    axisLine.computeLineDistances();
    mirrorStage.add(axisLine);

    const sGeo = new THREE.ConeGeometry(0.0135, 0.038, 10);
    const aGeo = new THREE.ConeGeometry(0.010, 0.028, 8);
    for (const key of Object.keys(QUAD)) {
      const Q = QUAD[key];
      const fig = miniFigure();
      fig.position.set(Q.x, Q.y - 0.52 * MS, -0.30);
      fig.scale.set(Q.mirror * MS, MS, 1);
      mirrorStage.add(fig);

      /* 每象限一条十二经大环（12 段 + 3 条分支接缝），聚焦环周时只亮对应 4 经 */
      for (let mi = 0; mi < MINI_ORDER.length; mi++) {
        const id = MINI_ORDER[mi];
        const m = M[id], j = { hex: merHex(id) };
        const raw = MINI[id];
        const pts = raw.map(p => new THREE.Vector3(
          Q.x + Q.mirror * p[0] * MS, Q.y + (p[1] - 0.55) * MS, -0.30));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.3);
        const geo = new THREE.TubeGeometry(curve, 70, 0.0076, 7, false);
        const mat = tubeMat(j.hex, 2, 0, 0.26);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 2;
        mirrorStage.add(mesh);
        mirrorTubes.push({ id, m, mesh, mat, sgn: Q.sgn, quad:key });

        /* 动态箭头：沿经气推进 */
        const aMat = new THREE.MeshBasicMaterial({ color:j.hex, transparent:true, opacity:0.9,
          blending:THREE.AdditiveBlending, depthWrite:false });
        const aMesh = new THREE.Mesh(aGeo, aMat);
        aMesh.renderOrder = 3;
        mirrorStage.add(aMesh);
        mirrorArrows.push({ mesh:aMesh, curve, sgn:Q.sgn, t:(0.16 + mi * 0.07) % 1, up:new THREE.Vector3(0,1,0) });

        /* 静态方向标记：置中段，正运顺切线、负运逆切线（定格也能读出正负） */
        const sMat = new THREE.MeshBasicMaterial({ color:j.hex, transparent:true, opacity:0.95,
          blending:THREE.AdditiveBlending, depthWrite:false });
        const sMesh = new THREE.Mesh(sGeo, sMat);
        sMesh.renderOrder = 4;
        mirrorStage.add(sMesh);
        mirrorMarks.push({ mesh:sMesh, curve, sgn:Q.sgn, t:0.62 });
      }
      /* 三条分支经脉接缝（SP→HT 注心中 / KI→PC 注胸中 / LR→LU 上注肺）：虚线 */
      for (const [a, b] of MINI_SEAMS) {
        const pa = MINI[a][MINI[a].length - 1], pb = MINI[b][0];
        const aP = new THREE.Vector3(Q.x + Q.mirror * pa[0] * MS, Q.y + (pa[1] - 0.55) * MS, -0.295);
        const bP = new THREE.Vector3(Q.x + Q.mirror * pb[0] * MS, Q.y + (pb[1] - 0.55) * MS, -0.295);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([aP, bP]),
          new THREE.LineDashedMaterial({ color:0xdfe8ff, transparent:true, opacity:0.42, dashSize:0.03, gapSize:0.022 }));
        line.computeLineDistances();
        mirrorStage.add(line);
      }
    }
  })();

  /* ===================== 8e. 书本三题图层：五输穴 / 根结 / 根溜注入 =====================
   * ① 五输穴（《灵枢·本输》，本书第十一章）：十二经肘膝以下 井→荥→俞→经→合，
   *    阳经另加"原"（六腑六俞）。本书以左右正负运动化解"出井入合"矛盾：
   *    阳经正运 井→合、反运 合→井；阴经正运 合→井、反运 井→合。
   * ② 根结（《灵枢·根结》，本书第一章、第十二章）：足六经 根在趾端、结在头面胸腹；
   *    本书指出足三阳"根在足、结在头"与"从头走足"相违，称根结矛盾；
   *    足三阴正运上升至结、负运下降至根；足三阳正运下降至根、负运上升至结。
   * ③ 根溜注入（《灵枢·根结》，本书第六章）：手足三阳经 根→溜→注→入 四步；
   *    手三阳正运上行时由扶突/天窗/天牖入，足三阳反运上行时由人迎/天柱/天容入；
   *    原文另载别入：手阳明偏历、足阳明丰隆（"入于扶突，偏历也""入于人迎、丰隆也"）。
   * ----------------------------------------------------------------------------- */
  /* 原穴（阳经）无五行配属：第三位留空，着色取中性色 */
  const WUSHU = [
    { id:'LU', yin:true,  pts:[['LU11','井','木'],['LU10','荥','火'],['LU9','俞','土'],['LU8','经','金'],['LU5','合','水']] },
    { id:'LI', yin:false, pts:[['LI1','井','金'],['LI2','荥','水'],['LI3','俞','木'],['LI4','原',''],['LI5','经','火'],['LI11','合','土']] },
    { id:'ST', yin:false, pts:[['ST45','井','金'],['ST44','荥','水'],['ST43','俞','木'],['ST42','原',''],['ST41','经','火'],['ST36','合','土']] },
    { id:'SP', yin:true,  pts:[['SP1','井','木'],['SP2','荥','火'],['SP3','俞','土'],['SP5','经','金'],['SP9','合','水']] },
    { id:'HT', yin:true,  pts:[['HT9','井','木'],['HT8','荥','火'],['HT7','俞','土'],['HT4','经','金'],['HT3','合','水']] },
    { id:'SI', yin:false, pts:[['SI1','井','金'],['SI2','荥','水'],['SI3','俞','木'],['SI4','原',''],['SI5','经','火'],['SI8','合','土']] },
    { id:'BL', yin:false, pts:[['BL67','井','金'],['BL66','荥','水'],['BL65','俞','木'],['BL64','原',''],['BL60','经','火'],['BL40','合','土']] },
    { id:'KI', yin:true,  pts:[['KI1','井','木'],['KI2','荥','火'],['KI3','俞','土'],['KI7','经','金'],['KI10','合','水']] },
    { id:'PC', yin:true,  pts:[['PC9','井','木'],['PC8','荥','火'],['PC7','俞','土'],['PC5','经','金'],['PC3','合','水']] },
    { id:'TE', yin:false, pts:[['TE1','井','金'],['TE2','荥','水'],['TE3','俞','木'],['TE4','原',''],['TE6','经','火'],['TE10','合','土']] },
    { id:'GB', yin:false, pts:[['GB44','井','金'],['GB43','荥','水'],['GB41','俞','木'],['GB40','原',''],['GB38','经','火'],['GB34','合','土']] },
    { id:'LR', yin:true,  pts:[['LV1','井','木'],['LV2','荥','火'],['LV3','俞','土'],['LV4','经','金'],['LV8','合','水']] }
  ];
  const ELEM_COLOR = { 木:0x6fe39a, 火:0xff6f7f, 土:0xf3c766, 金:0xe9f0ff, 水:0x5cb9ff };
  const YUAN_COLOR = 0xcfd8e8;
  /* 根结：根用穴位本身，结用就近体表穴位承载（命门=目内眦 睛明、颡大=额角 头维、窗笼=耳中 听宫、玉英=玉堂…） */
  const GENJIE = [
    { m:'BL', root:'BL67', rootName:'至阴', knot:'BL1',  knotName:'命门（目内眦）', ky:'命门' },
    { m:'GB', root:'GB44', rootName:'窍阴', knot:'SI19', knotName:'窗笼（耳中）',   ky:'窗笼' },
    { m:'ST', root:'ST45', rootName:'厉兑', knot:'ST8',  knotName:'颡大（额角）',   ky:'颡大' },
    { m:'SP', root:'SP1',  rootName:'隐白', knot:'CV12', knotName:'太仓（中脘）',   ky:'太仓' },
    { m:'KI', root:'KI1',  rootName:'涌泉', knot:'CV23', knotName:'廉泉（舌下）',   ky:'廉泉' },
    { m:'LR', root:'LV1',  rootName:'大敦', knot:'CV18', knotName:'玉英（玉堂）',   ky:'玉英' }
  ];
  /* 根溜注入：手足三阳六经；入穴原文：手阳明扶突、足阳明人迎、手太阳天窗、足太阳天柱、手少阳天牖（原文"天聪"）、足少阳天容 */
  const GENLIU = [
    { m:'LI', chain:[['根','LI1'],['溜','LI4'],['注','LI5'],['入','LI18']], bie:{ code:'LI6', label:'偏历' } },
    { m:'ST', chain:[['根','ST45'],['溜','ST42'],['注','ST36'],['入','ST9']], bie:{ code:'ST40', label:'丰隆' } },
    { m:'SI', chain:[['根','SI1'],['溜','SI5'],['注','SI8'],['入','SI16']] },
    { m:'BL', chain:[['根','BL67'],['溜','BL64'],['注','BL60'],['入','BL10']] },
    { m:'TE', chain:[['根','TE1'],['溜','TE4'],['注','TE6'],['入','TE16']] },
    { m:'GB', chain:[['根','GB44'],['溜','GB40'],['注','GB38'],['入','SI17']] }
  ];
  const wushuGroup = new THREE.Group(); wushuGroup.name = 'wushuGroup'; scene.add(wushuGroup);
  const genGroup   = new THREE.Group(); genGroup.name   = 'genGroup';   scene.add(genGroup);
  const wsMarks = [], wsBeads = [], genMarks = [];
  const theoryTags = [];
  const theoryLayer = $('#theoryLabels');

  /* 穴位贴体点：与 361 穴标记同一坐标（左用左侧实测，缺则镜像） */
  function theoryPin(code, side, lift){
    const pp = side < 0 ? (PINS_L[code] || PINS[code]) : PINS[code];
    if (!pp) return null;
    const mir = side < 0 && !PINS_L[code];
    const nx = mir ? -pp[3] : pp[3], ny = pp[4], nz = pp[5];
    return new THREE.Vector3((mir ? -pp[0] : pp[0]) + nx*lift, pp[1] + ny*lift, pp[2] + nz*lift);
  }
  (function buildWushu(){
    const coreG = new THREE.SphereGeometry(0.0048, 10, 8);
    const haloG = new THREE.SphereGeometry(0.0105, 10, 8);
    const beadG = new THREE.SphereGeometry(0.0042, 8, 6);
    for (const e of WUSHU) {
      for (const side of [1,-1]) {
        const chain = [];
        for (const [code, kind, elem] of e.pts) {
          const p = theoryPin(code, side, 0.0022); if (!p) continue;
          const hex = ELEM_COLOR[elem] || YUAN_COLOR;
          const g = new THREE.Group(); g.position.copy(p);
          const core = new THREE.Mesh(coreG, new THREE.MeshBasicMaterial({ color:hex, transparent:true, opacity:0.95, depthWrite:false }));
          const halo = new THREE.Mesh(haloG, new THREE.MeshBasicMaterial({ color:hex, transparent:true, opacity:0.15, blending:THREE.AdditiveBlending, depthWrite:false }));
          core.renderOrder = 7; halo.renderOrder = 6;
          g.add(core, halo); wushuGroup.add(g);
          wsMarks.push({ e, side, code, kind, elem, hex, p, g, core, halo, mer:M[e.id] });
          chain.push(p.clone());
        }
        /* 井→合 一串珠子沿经流动：阳经正运 井→合，阴经正运 合→井（反运相反） */
        if (chain.length >= 2) {
          const c = new THREE.CatmullRomCurve3(chain, false, 'centripetal', 0.25);
          const bm = new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, opacity:0.9, blending:THREE.AdditiveBlending, depthWrite:false });
          const bead = new THREE.Mesh(beadG, bm); bead.renderOrder = 8;
          wushuGroup.add(bead);
          wsBeads.push({ e, side, curve:c, bead, mat:bm });
        }
      }
    }
  })();
  (function buildGen(){
    const coreG = new THREE.SphereGeometry(0.0058, 10, 8);
    const haloG = new THREE.SphereGeometry(0.0135, 12, 8);
    const addMark = (merId, code, role, side, hex, big) => {
      const p = theoryPin(code, side, 0.0022); if (!p) return null;
      const g = new THREE.Group(); g.position.copy(p);
      const core = new THREE.Mesh(coreG, new THREE.MeshBasicMaterial({ color:hex, transparent:true, opacity:0.95, depthWrite:false }));
      const halo = new THREE.Mesh(haloG, new THREE.MeshBasicMaterial({ color:hex, transparent:true, opacity:0.14, blending:THREE.AdditiveBlending, depthWrite:false }));
      core.renderOrder = 7; halo.renderOrder = 6;
      if (big) g.scale.setScalar(1.18);
      g.add(core, halo); genGroup.add(g);
      const rec = { merId, code, role, side, hex, p, g, core, halo };
      genMarks.push(rec); return rec;
    };
    /* 根结：根/结成对 + 一条示意弧线（根在趾端、结在头面胸腹——足三阳正合"从头走足"之反） */
    for (const gj of GENJIE) for (const side of [1,-1]) {
      addMark(gj.m, gj.root, '根', side, 0x7de3c8, true);
      addMark(gj.m, gj.knot, '结', side, 0xffc94d, true);
      const a = theoryPin(gj.root, side, 0.006), b = theoryPin(gj.knot, side, 0.006);
      if (a && b) {
        const mid = a.clone().lerp(b, 0.5);
        const rad = new THREE.Vector3(mid.x, 0, mid.z);
        if (rad.length() > 0.02) rad.normalize(); else rad.set(0, 0, 0);
        const ctrl = mid.clone().addScaledVector(rad, 0.10).add(new THREE.Vector3(side * 0.14, 0.10, 0));
        const curve = new THREE.QuadraticBezierCurve3(a, ctrl, b);
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({
          color:0xffd27a, transparent:true, opacity:0.52, dashSize:0.012, gapSize:0.008, depthWrite:false }));
        line.computeLineDistances(); line.renderOrder = 3;
        genGroup.add(line);
      }
    }
    /* 根溜注入：根→溜→注→入 串联；别入另标 */
    for (const gl of GENLIU) for (const side of [1,-1]) {
      const chain = [];
      for (const [role, code] of gl.chain) {
        const hex = role === '根' ? 0x7de3c8 : (role === '入' ? 0xffc94d : 0xa8c4ff);
        const mk = addMark(gl.m, code, role, side, hex, role === '根' || role === '入');
        if (mk) chain.push(mk.p.clone().addScaledVector(new THREE.Vector3(0, 0.0006, 0), 1));
      }
      if (gl.bie) addMark(gl.m, gl.bie.code, '别', side, 0xe2e8f7, false);
      for (let i = 1; i < chain.length; i++) {
        if (chain[i].distanceTo(chain[i - 1]) > 0.22) continue;   /* 跨身大跳（如胆经天容）不画连线，只标点 */
        const seg = [chain[i - 1], chain[i]];
        const c = new THREE.CatmullRomCurve3(seg, false, 'centripetal', 0.25);
        const geo = new THREE.TubeGeometry(c, 16, 0.0012, 5, false);
        const mat = new THREE.MeshBasicMaterial({ color:0xdbe7ff, transparent:true, opacity:0.55, blending:THREE.AdditiveBlending, depthWrite:false });
        const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; genGroup.add(mesh);
      }
    }
  })();

  function rebuildTheoryTags(){
    if (!theoryLayer) return;
    for (const t of theoryTags) t.el.remove();
    theoryTags.length = 0;
    if (S.mirrorMode || !S.theorySel) return;
    const sel = S.theorySel;
    const an = c => (ACU_BY_CODE[c] && ACU_BY_CODE[c].hanzi) || c;
    const seen = [];
    const add = (kind, text, sub, p, merId, cls) => {
      /* 根结与根溜注入共用同一根穴、或左右穴在中线重合时只标一次，避免同位标签叠字 */
      const subTxt = sub || '';
      if (seen.some(s => s.text === text && s.sub === subTxt && s.p.distanceToSquared(p) < 0.000144)) return;
      seen.push({ text, sub: subTxt, p: p.clone() });
      const el = document.createElement('div');
      el.className = 'theory-tag ' + cls;
      el.innerHTML = `<b>${text}</b>${sub ? `<span>${sub}</span>` : ''}`;
      theoryLayer.appendChild(el);
      theoryTags.push({ el, p: p.clone(), kind, merId, cls });
    };
    if (S.showWushu) {
      const e = WUSHU.find(x => x.id === sel);
      if (e) for (const side of [1,-1]) for (const [code, kind, elem] of e.pts) {
        const p = theoryPin(code, side, 0.0022);
        if (!p) continue;
        if (side < 0 && Math.abs(p.x) < 0.012) continue;   /* 中线穴（原极少）只标一侧 */
        add('ws', kind + elem, an(code), p, e.id, 'ws');
      }
    }
    if (S.showGen) {
      const gj = GENJIE.find(x => x.m === sel);
      if (gj) for (const side of [1,-1]) {
        const pr = theoryPin(gj.root, side, 0.0022), pk = theoryPin(gj.knot, side, 0.0022);
        if (pr) add('gen', '根', gj.rootName, pr, gj.m, 'root');
        if (pk) add('gen', '结', gj.ky, pk, gj.m, 'knot');
      }
      const gl = GENLIU.find(x => x.m === sel);
      if (gl) for (const side of [1,-1]) {
        for (const [role, code] of gl.chain) {
          const p = theoryPin(code, side, 0.0022);
          if (p) add('gen', role, an(code), p, gl.m, 'gl');
        }
        if (gl.bie) { const p = theoryPin(gl.bie.code, side, 0.0022); if (p) add('gen', '别', gl.bie.label, p, gl.m, 'bie'); }
      }
    }
  }
  const tagTmp = new THREE.Vector3();
  function updateTheoryTags(){
    if (!theoryTags.length) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const live = [];
    for (const t of theoryTags) {
      const on = !S.mirrorMode && (t.kind === 'ws' ? S.showWushu : S.showGen) && merVisibleM(M[t.merId]);
      if (!on) { t.el.style.display = 'none'; continue; }
      tagTmp.copy(t.p).project(camera);
      if (tagTmp.z > 1 || Math.abs(tagTmp.x) > 1.2 || Math.abs(tagTmp.y) > 1.2) { t.el.style.display = 'none'; continue; }
      t.sx = (tagTmp.x * 0.5 + 0.5) * w; t.sy = (-tagTmp.y * 0.5 + 0.5) * h;
      t.el.style.display = ''; live.push(t);
    }
    if (!live.length) return;
    live.sort((a, b) => a.sy - b.sy);
    const legendEl = $('#legend');
    const bottomLimit = legendEl && getComputedStyle(legendEl).display !== 'none'
      ? legendEl.offsetTop - 12 : h - 14;
    const hintEl = $('#tlCorner');
    let hintOb = null;
    if (hintEl && getComputedStyle(hintEl).display !== 'none') {
      const cr = canvas.getBoundingClientRect(), r = hintEl.getBoundingClientRect();
      if (r.width > 0) hintOb = { x: r.left - cr.left + r.width/2, y: r.top - cr.top + r.height/2, w: r.width, h: r.height };
    }
    const placed = [];
    for (const t of live) {
      const tw = t.el.offsetWidth || 46, th = t.el.offsetHeight || 20;
      const sx = Math.max(tw/2 + 4, Math.min(t.sx, w - tw/2 - 4));
      const baseY = Math.min(t.sy - 13, bottomLimit - th/2 - 2);
      const pushDir = baseY >= bottomLimit - th - 30 ? -1 : 1;   /* 贴底标签向上避让，避免压进图例 */
      let y = baseY;
      for (let g = 0; g < 12; g++) {
        if (hintOb && Math.abs(hintOb.x - sx) < (hintOb.w + tw)/2 + 6 && Math.abs(hintOb.y - y) < (hintOb.h + th)/2 + 4) {
          y = hintOb.y + hintOb.h/2 + th/2 + 6; continue;
        }
        const hit = placed.find(q => Math.abs(q.x - sx) < (q.w + tw)/2 + 2 && Math.abs(q.y - y) < (q.h + th)/2 + 1);
        if (!hit) break;
        y = hit.y + pushDir * ((hit.h + th)/2 + 2);
      }
      y = Math.max(th/2 + 2, Math.min(y, bottomLimit - th/2 - 2));
      placed.push({ x: sx, y, w: tw, h: th });
      t.el.style.transform = `translate(-50%,-50%) translate(${sx}px,${y}px)`;
    }
  }

  /* ===================== 9. 标签层 ===================== */
  /* 标签锚点外推，避免与管线重叠 */
  const LABEL_OFFSET = {
    LU:[-0.055,0.030, 0.06], LI:[0.045,0.045,-0.10], ST:[0.050,0.010, 0.03], SP:[0.050,0.010,-0.07],
    HT:[-0.060,0.030, 0.11], SI:[0.050,0.055,-0.03], BL:[0.060,0.010, 0.09], KI:[-0.050,0.010,-0.12],
    PC:[-0.060,0.030, 0.13], TE:[0.055,0.055,-0.05], GB:[0.055,0.010, 0.05], LR:[-0.055,0.010,-0.09]
  };  const labels = [];
  for (const m of MERIDIANS) {
    const rec = SIDE_R.meridians[m.id];
    const off = LABEL_OFFSET[m.id] || [0.05,0.02,0.02];
    const anchor = rec.curve.getPoint(0.46).clone().add(new THREE.Vector3(off[0], off[1], off[2]));
    const el = document.createElement('div');
    el.className = 'mlabel';
    el.style.setProperty('--c', JING[m.jing].css);
    el.innerHTML = `<i></i><span>${m.name}</span>`;
    el.addEventListener('mouseenter', () => { S.hover = m.id; });
    el.addEventListener('mouseleave', () => { S.hover = null; });
    labelLayer.appendChild(el);
    labels.push({ el, m, anchor, side:1 });
  }

  /* ===================== 10. 侧栏：经脉列表 ===================== */
  const listEl = $('#merList');
  for (const m of MERIDIANS) {
    const j = JING[m.jing];
    const b = BIE.find(x => x.m === m.id);
    const row = document.createElement('div');
    row.className = 'mrow'; row.dataset.id = m.id;
    row.innerHTML = `<span class="dot" style="background:${j.css}"></span>
      <span class="mname">${m.name}</span>
      <span class="mtag ${j.yin?'yin':'yang'}">${m.jing}</span>
      <span class="mtag ring">环${m.circ}</span>
      <span class="mbie">${b ? b.n : ''}</span>
      <span class="mstate"><i class="L"></i><i class="R"></i></span>`;
    row.addEventListener('mouseenter', () => { S.hover = m.id; });
    row.addEventListener('mouseleave', () => { S.hover = null; });
    row.addEventListener('click', () => focusCirc(S.focusCirc === m.circ ? null : m.circ));
    listEl.appendChild(row);
  }

  /* 六经 / 环周 筛选 */
  const jingBar = $('#jingBar');
  for (const k of Object.keys(JING)) {
    const b = document.createElement('button');
    b.className = 'chip'; b.style.setProperty('--c', JING[k].css);
    b.dataset.k = k;
    b.innerHTML = `<i></i>${k}`;
    b.addEventListener('click', () => {
      if (S.jing.has(k)) S.jing.delete(k); else S.jing.add(k);
      if (!S.jing.size) S.jing = new Set(Object.keys(JING));
      syncChips();
    });
    jingBar.appendChild(b);
  }
  const circBar = $('#circBar');
  for (const c of [1,2,3]) {
    const b = document.createElement('button');
    b.className = 'chip circ'; b.dataset.c = c;
    b.innerHTML = `<em>环${c}</em>${CIRCUITS[c].pair}<span class="rate">${CIRCUITS[c].rate}</span>`;
    b.addEventListener('click', () => focusCirc(S.focusCirc === c ? null : c));
    circBar.appendChild(b);
  }
  function syncChips(){
    $$('#jingBar .chip').forEach(b => b.classList.toggle('off', !S.jing.has(b.dataset.k)));
    $$('#circBar .chip').forEach(b => b.classList.toggle('off', S.focusCirc ? +b.dataset.c !== S.focusCirc : false));
  }

  function focusCirc(c){
    S.focusCirc = c;
    if (c) { S.circ = new Set([c]); }
    else   { S.circ = new Set([1,2,3]); }
    syncChips(); renderDetail(); drawPulse();
    $$('.mrow').forEach(r => r.classList.toggle('dim', !!S.focusCirc && !CIRC_MEMBERS[S.focusCirc].includes(r.dataset.id)));
  }

  /* ===================== 10b. 穴位图谱侧栏 =====================
   * 按经分组列出 361 穴，支持搜索、按部位筛选、点击定位。
   * ------------------------------------------------------------------ */
  const acuListEl = $('#acuList');
  const acuSearch = $('#acuSearch');
  const acuDetail = $('#acuDetail');
  const acuCount = $('#acuCount');

  const REGIONS = ['头面','颈项','胸部','腹部','背腰骶','臀股','上臂','肘部','前臂','腕部','手部','大腿','膝部','小腿','踝部','足部'];

  /* 归一化经 id：LR → LV，其余不变 */
  function merOf(a){ return a.mer; }
  function merNameOf(a){
    if (a.mer === 'CV') return '任脉';
    if (a.mer === 'GV') return '督脉';
    const m = MERIDIANS.find(x => (MER_ALIAS[x.id]||x.id) === a.mer);
    return m ? m.name : a.mer;
  }
  function merCssOf(a){
    if (a.mer === 'CV') return '#7de3c8';
    if (a.mer === 'GV') return '#ffc94d';
    const m = MERIDIANS.find(x => (MER_ALIAS[x.id]||x.id) === a.mer);
    return m ? JING[m.jing].css : '#9fb4d8';
  }

  /* 分组：十二经 + 任脉 + 督脉 */
  const ACU_GROUPS = [];
  for (const m of MERIDIANS) {
    const key = MER_ALIAS[m.id] || m.id;
    const list = (ACU_BY_MER[key]||[]).slice().sort((x,y)=>(+x.id.split('-')[1])-(+y.id.split('-')[1]));
    if (list.length) ACU_GROUPS.push({ id:m.id, mer:key, name:m.name, css:JING[m.jing].css, list, jing:m.jing });
  }
  for (const [key,name,css] of [['CV','任脉','#7de3c8'],['GV','督脉','#ffc94d']]) {
    const list = (ACU_BY_MER[key]||[]).slice().sort((x,y)=>(+x.id.split('-')[1])-(+y.id.split('-')[1]));
    if (list.length) ACU_GROUPS.push({ id:key, mer:key, name, css, list, jing:null });
  }

  let acuGroupOpen = {};   // 分组展开状态
  function acuMatches(a, q, reg){
    if (reg && a.region !== reg) return false;
    if (!q) return true;
    const s = (a.hanzi + a.py + a.en + a.code + a.merCn).toLowerCase();
    return s.indexOf(q) >= 0;
  }

  function renderAcuList(){
    const q = (acuSearch.value||'').trim().toLowerCase();
    const reg = S.acuRegion;
    let total = 0;
    const frag = document.createDocumentFragment();
    for (const G of ACU_GROUPS) {
      const list = G.list.filter(a => acuMatches(a, q, reg));
      if (!list.length) continue;
      total += list.length;
      const open = q || reg ? true : (acuGroupOpen[G.id] !== false);
      const hd = document.createElement('div');
      hd.className = 'aghead' + (open ? ' open' : '');
      hd.innerHTML = `<span class="dot" style="background:${G.css}"></span>
        <span class="gname">${G.name}</span>
        <span class="gnum">${list.length}</span><span class="caret">▾</span>`;
      hd.addEventListener('click', () => {
        if (q || reg) return;            // 搜索状态下全部展开
        acuGroupOpen[G.id] = !open;
        renderAcuList();
      });
      frag.appendChild(hd);
      if (open) {
        for (const a of list) {
          const row = document.createElement('div');
          row.className = 'arow';
          row.dataset.code = a.code;
          row.innerHTML = `<span class="acdot" style="background:${merCssOf(a)}"></span>
            <span class="ahz">${a.hanzi}</span>
            <span class="apy">${a.py}</span>
            <span class="aregion">${a.region}</span>`;
          row.addEventListener('mouseenter', () => { S.hoverAcu = a.code; });
          row.addEventListener('mouseleave', () => { if (S.hoverAcu === a.code) S.hoverAcu = null; });
          row.addEventListener('click', () => selectAcu(a.code));
          frag.appendChild(row);
        }
      }
    }
    acuListEl.innerHTML = '';
    acuListEl.appendChild(frag);
    acuCount.textContent = total;
  }

  /* 部位筛选 chips */
  const acuRegionBar = $('#acuRegionBar');
  for (const r of REGIONS) {
    const b = document.createElement('button');
    b.className = 'chip tiny'; b.dataset.r = r;
    b.textContent = r;
    b.addEventListener('click', () => {
      S.acuRegion = (S.acuRegion === r) ? null : r;
      $$('#acuRegionBar .chip').forEach(x => x.classList.toggle('off', S.acuRegion && x.dataset.r !== S.acuRegion));
      renderAcuList();
    });
    acuRegionBar.appendChild(b);
  }
  acuSearch.addEventListener('input', renderAcuList);

  /* 选中穴位 → 详情卡 + 相机聚焦 */
  function selectAcu(code){
    S.selAcu = (S.selAcu === code) ? null : code;
    renderAcuDetail();
    $$('.arow').forEach(r => r.classList.toggle('on', r.dataset.code === S.selAcu));
    if (S.selAcu) {
      const a = ACU_BY_CODE[S.selAcu];
      /* 若该穴所在经不在当前聚焦的环周里，先退出环周聚焦，否则选中的穴会被隐去 */
      const mm = MERIDIANS.find(x => (MER_ALIAS[x.id] || x.id) === a.mer);
      if (S.focusCirc && (!mm || mm.circ !== S.focusCirc)) focusCirc(null);
      /* 相机对准该穴（右侧） */
      const p = a.pos;
      camAnim = { t:0, p0:camera.position.clone(),
                  p1:new THREE.Vector3(p[0]*2.2 + 0.10, p[1] + 0.12, p[2]*2.2 + 0.42),
                  t0:controls.target.clone(), t1:new THREE.Vector3(p[0], p[1], p[2]) };
    }
  }
  function renderAcuDetail(){
    const a = S.selAcu ? ACU_BY_CODE[S.selAcu] : null;
    if (!a) {
      acuDetail.innerHTML = `<p class="hint">点选任一穴位，查看其国标定位、主治、功能与针刺操作。</p>`;
      return;
    }
    const css = merCssOf(a);
    const rows = [];
    if (a.locCn) rows.push(['国标定位', a.locCn]);
    if (a.locEn) rows.push(['WHO 定位', a.locEn]);
    if (a.useCn) rows.push(['主治', a.useCn]);
    if (a.funcCn) rows.push(['功能', a.funcCn]);
    if (a.opCn) rows.push(['操作', a.opCn]);
    if (a.anatCn) rows.push(['解剖', a.anatCn]);
    if (a.aliasCn) rows.push(['别名', a.aliasCn]);
    if (a.depth) rows.push(['针刺深度', a.depth]);
    if (a.moxa) rows.push(['灸法', a.moxa]);
    if (a.caution) rows.push(['禁忌', a.caution]);
    acuDetail.innerHTML = `
      <div class="ahead" style="--c:${css}">
        <span class="ahn">${a.hanzi}</span>
        <span class="apy">${a.py}</span>
        <span class="abad">${a.id}</span>
        <button class="aclose" title="关闭">×</button>
      </div>
      <div class="ameta">
        <span class="atag" style="--c:${css}">${merNameOf(a)}</span>
        <span class="atag">${a.region}</span>
        <span class="atag dim">${a.en || ''}</span>
      </div>
      <div class="awhy">定位解算：${a.yWhy}${a.latWhy ? ' · ' + a.latWhy : ''}</div>
      <dl class="adl">${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl>`;
    const x = acuDetail.querySelector('.aclose');
    if (x) x.addEventListener('click', () => { S.selAcu = null; renderAcuDetail(); $$('.arow').forEach(r=>r.classList.remove('on')); });
  }
  renderAcuList();
  renderAcuDetail();

  /* ===================== 11. 环周详情 ===================== */
  function renderDetail(){
    const box = $('#circDetail');
    if (!S.focusCirc) {
      box.innerHTML = `<p class="hint">点选上方环周，或点选左侧任一经脉，查看该环周的循行次第与脉诊对应关系。</p>`;
      return;
    }
    const c = CIRCUITS[S.focusCirc];
    const mem = CIRC_MEMBERS[S.focusCirc].map(id => M[id]);
    box.innerHTML = `<h4><span class="badge">环周 ${S.focusCirc}</span>${c.pair}<span class="rate inline">${c.rate}</span></h4>
      <div class="members">${mem.map(m => `<span class="mchip" style="--c:${JING[m.jing].css}"><i></i>${m.name}</span>`).join('')}</div>
      <p>${c.desc}</p>`;
  }
  renderDetail();

  /* ===================== 12. 寸口·人迎 双诊示意 ===================== */
  const pulseSvg = $('#pulseSvg');
  function drawPulse(){
    const c = S.focusCirc;
    const jingKey = c ? ({1:'太阴',2:'少阴',3:'厥阴'})[c] : '太阴';
    const yangKey = c ? CIRCUITS[c].yang : '阳明';
    const mult = c ? CIRCUITS[c].mult : 3;
    const guo = S.pulseMode === 'guo';
    const cunkou = guo ? mult : 1;      // 寸口候手经之阴
    const renying = guo ? 1 : mult;     // 人迎候足经之阳
    const sc = 40 / 3;
    pulseSvg.innerHTML = `
      <text x="72" y="20" class="pLabel">寸口 · 候五脏里阴</text>
      <text x="212" y="20" class="pLabel">人迎 · 候六腑表阳</text>
      <rect x="32" y="30" width="${cunkou*sc}" height="26" rx="5" class="barY"/>
      <rect x="172" y="30" width="${renying*sc}" height="26" rx="5" class="barX"/>
      <text x="${32+cunkou*sc/2}" y="48" class="pVal">${cunkou}×</text>
      <text x="${172+renying*sc/2}" y="48" class="pVal">${renying}×</text>
      <text x="32" y="74" class="pNote">${guo ? '太过 · 阴经气偏盛' : '不及 · 阴经气偏衰'}</text>
      <text x="172" y="74" class="pNote">${guo ? '不及 · 阳经气偏衰' : '太过 · 阳经气偏盛'}</text>
      <line x1="32" y1="86" x2="268" y2="86" class="pAxis"/>
      <text x="32" y="103" class="pNote dim">左手寸口候左三阴 · 右手寸口候右三阴</text>
      <text x="32" y="116" class="pNote dim">左人迎候左三阳 · 右人迎候右三阳（${jingKey} / ${yangKey}）</text>
      <text x="32" y="131" class="pNote dim">《灵枢·终始篇》：持其脉口人迎，以知阴阳有余不足</text>`;
  }
  drawPulse();

  /* ===================== 13. 学习路径（7 步） ===================== */
  /* 视角预设（须在 applyStep 之前声明） */
  const VIEWS = {
    front:{ p:[0,1.05,3.05],    t:[0,0.95,0] },
    side: { p:[2.45,1.05,0.35],  t:[0,0.98,0] },
    back: { p:[0,1.05,-2.6],     t:[0,0.98,0] },
    top:  { p:[0.02,3.0,0.75],   t:[0,0.90,0] },
    head: { p:[0.15,1.60,0.63],  t:[0,1.585,0.02] },
    wrist:{ p:[0.95,1.12,0.80],  t:[0.30,0.86,0] },
    ankle:{ p:[0.80,0.52,0.74],  t:[0.11,0.21,0] },
    chest:{ p:[0.12,1.27,1.05],  t:[0,1.26,0.06] },
    abdomen:{ p:[0.14,1.00,0.98], t:[0,0.99,0.05] },
    backClose:{ p:[0.02,1.20,-1.10], t:[0,1.18,0] },
    headSide:{ p:[0.56,1.60,0.24], t:[0.02,1.585,0.04] }
  };
  let camAnim = null;
  function goView(k){
    const v = VIEWS[k]; if (!v) return;
    hideTip(false);
    camAnim = { t:0, p0:camera.position.clone(), p1:new THREE.Vector3(...v.p),
                t0:controls.target.clone(), t1:new THREE.Vector3(...v.t) };
  }
  /* 首次提示卡：可手动关闭（本次会话不再出现）；切换视角或开始拖动即收起，不再遮挡人体 */
  let tipDone = false;
  function hideTip(permanent){
    const tip = $('#tip'); if (!tip) return;
    tip.classList.remove('show');
    if (permanent) { tipDone = true; tip.classList.add('dismissed'); }
  }

  const STEPS = [
    { t:'一 · 看懂一条大环', d:'十二经首尾相接成一条闭合大环，三道大循环周由三条分支经脉相连；光脉冲沿大环连续流转——"如环之无端"。',
      view:'front', circ:1,
      q:'《灵枢·官能篇》：明于五输，徐疾所在，屈伸出入，皆有条理。' },
    { t:'二 · 同侧阴阳相反', d:'同一条手臂上，三阴经向下（胸→手）、三阳经向上（手→头）；腿上三阳向下（头→足）、三阴向上（足→腹）；阴阳双向回旋不过肘、不过膝。',
      view:'wrist', circ:null,
      q:'手之三阴从胸走手，手之三阳从手走头。 —— 阴与阳，在同一侧方向相反。' },
    { t:'三 · 左右对立的正负', d:'点"切换相位"：左右两侧的几何是镜像的，但运行方向始终相反，一正一负。',
      view:'front', circ:null,
      q:'左侧手三阴经向指端运行时，右侧手三阴经即向腋窝方向运行。' },
    { t:'四 · 三环周与脉诊倍数', d:'每侧三道大循环周分别对应脉口与人迎的 3 倍 / 2 倍 / 1 倍之差。',
      view:'front', circ:2,
      q:'脉口大三倍于人迎者，病在手足太阴阳明；大二倍者少阴太阳；大一倍者厥阴少阳。' },
    { t:'五 · 别络穴的开阖', d:'表里两经的经气在别络穴处交换：开则应时，闭则壅滞（《灵枢》十五别络）。',
      view:'ankle', circ:1,
      q:'当足太阴脾经正运行时，"属脾络胃"之脉开放，同时在足部的"公孙别穴"关闭。' },
    { t:'六 · 五输穴：出井入合', d:'肘膝以下 井→荥→俞→经→合（阳经加原）。阳经正运 井→合、阴经正运 合→井，反运相反——"出井入合"的矛盾由此化解。',
      view:'wrist', circ:null, theory:'wushu', sel:'LU',
      q:'手太阴正运外出，其经气运行到井穴；反运内入，其气运行至合穴。手阳明正运上行，其气运行到合穴；反运下行，至井穴。' },
    { t:'七 · 根结与根溜注入', d:'足六经根在趾端、结在头面胸腹；足三阴正运上升至结、负运下降至根，足三阳正运下降至根、负运上升至结。手三阳正运、足三阳反运上行时行根→溜→注→入。',
      view:'front', circ:null, theory:'gen', sel:'ST',
      q:'足阳明根于厉兑，溜于冲阳，注于下陵，入于人迎、丰隆也。' }
  ];
  const stepsEl = $('#steps');
  STEPS.forEach((s, i) => {
    const d = document.createElement('div');
    d.className = 'step';
    d.innerHTML = `<div class="n">${i+1}</div><div class="tx"><b>${s.t}</b><span>${s.d}</span></div>`;
    d.addEventListener('click', () => applyStep(i));
    stepsEl.appendChild(d);
  });
  function applyStep(i){
    S.step = i;
    const s = STEPS[i];
    $('#quoteBox').innerHTML = s.q;
    $$('.step').forEach((e, k) => e.classList.toggle('on', k === i));
    if (s.circ) focusCirc(s.circ); else focusCirc(null);
    /* 书本三题：步骤 6/7 打开对应图层；其余步骤收起，避免与环周观察互相干扰 */
    S.showWushu = s.theory === 'wushu';
    S.showGen   = s.theory === 'gen';
    if (s.sel) S.theorySel = s.sel;
    syncUI();
    goView(s.view);
  }

  /* ===================== 14. 控件 ===================== */
  $('#btnPhase').addEventListener('click', () => {
    S.phase = 1 - S.phase;
    S.revT = 0;
    syncUI();
  });
  $('#btnPlay').addEventListener('click', () => { S.playing = !S.playing; syncUI(); });
  $('#btnPulse').addEventListener('click', () => {
    S.pulseMode = S.pulseMode === 'guo' ? 'bu' : 'guo';
    drawPulse(); syncUI();
  });
  const toggles = [['#btnBie','showBie'],['#btnLabels','showLabels'],['#btnArrow','showArrow'],
                   ['#btnBody','showBody'],['#btnAcu','showAcu'],
                   ['#btnRendu','showRendu'],['#btnWushu','showWushu'],['#btnGen','showGen']];
  for (const [sel, key] of toggles) {
    $(sel).addEventListener('click', () => { S[key] = !S[key]; syncUI(); });
  }
  $('#speed').addEventListener('input', e => { S.speed = +e.target.value; syncUI(); });
  $('#btnMirrorStage').addEventListener('click', () => {
    S.mirrorMode = !S.mirrorMode;
    $('#mirrorHint').style.display = S.mirrorMode ? '' : 'none';
    $('#tip').style.display = S.mirrorMode ? 'none' : '';
    $('#legend').style.display = S.mirrorMode ? 'none' : '';
    $('#tlCorner').style.display = S.mirrorMode ? 'none' : '';
    $('#mirrorNote').style.display = S.mirrorMode ? 'block' : 'none';
    bodyGroup.visible = S.showBody && !S.mirrorMode;
    for (const hm of hingeMarks) hm.g.visible = S.showBody && !S.mirrorMode;
    syncUI();
    if (S.mirrorMode) {
      camAnim = { t:0, p0:camera.position.clone(), p1:new THREE.Vector3(0.0, 1.00, 3.35),
                  t0:controls.target.clone(), t1:new THREE.Vector3(0, 0.99, -0.3) };
    } else {
      camAnim = { t:0, p0:camera.position.clone(), p1:new THREE.Vector3(0.05, 1.12, 3.30),
                  t0:controls.target.clone(), t1:new THREE.Vector3(0, 0.95, 0) };
    }
  });

  /* 书本三题面板：选经 + 说明（五输 / 根结 / 根溜注入） */
  const MER_ABBR = { LU:'肺', LI:'大肠', ST:'胃', SP:'脾', HT:'心', SI:'小肠', BL:'膀胱', KI:'肾', PC:'心包', TE:'三焦', GB:'胆', LR:'肝' };
  (function buildTheoryUI(){
    const box = $('#theoryBar'); if (!box) return;
    for (const m of MERIDIANS) {
      const b = document.createElement('button');
      b.className = 'chip'; b.dataset.id = m.id; b.textContent = MER_ABBR[m.id] || m.id;
      b.addEventListener('click', () => {
        S.theorySel = m.id;
        if (!S.showWushu && !S.showGen) S.showWushu = true;   /* 未开任何图层时默认看五输；根结模式下保持根结 */
        syncUI();
      });
      box.appendChild(b);
    }
  })();
  function renderTheoryDetail(){
    const el = $('#theoryDetail'); if (!el) return;
    const box = $('#theoryBar');
    if (box) box.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.id === S.theorySel));
    const m = M[S.theorySel]; if (!m) { el.innerHTML = ''; return; }
    const an = c => (ACU_BY_CODE[c] && ACU_BY_CODE[c].hanzi) || c;
    const e = WUSHU.find(x => x.id === S.theorySel);
    let html = `<h4>${m.name} <span class="badge">${m.yin ? '阴经' : '阳经'}</span></h4>`;
    if (e) {
      html += `<div class="members">` + e.pts.map(([c, k, elm]) =>
        `<span class="mchip" style="--c:#${(ELEM_COLOR[elm] || YUAN_COLOR).toString(16).padStart(6,'0')}"><i></i>${k}${elm} · ${an(c)}</span>`).join('') + `</div>`;
      html += `<p>五输自井→合排于肘膝以下；正运 <b>${e.yin ? '合→井' : '井→合'}</b>（${e.yin ? '阴经正运外出至井' : '阳经正运上行至合'}），反运相反。</p>`;
    }
    const gj = GENJIE.find(x => x.m === S.theorySel);
    if (gj) html += `<p style="margin-top:6px"><b>根结</b>：根于${gj.rootName}（${gj.root}）→ 结于${gj.knotName}（${gj.knot}）<br><span style="color:var(--txt3)">足三阴正运上升至结、负运下降至根；足三阳正运下降至根、负运上升至结。</span></p>`;
    const gl = GENLIU.find(x => x.m === S.theorySel);
    if (gl) {
      const glDir = ['LI','SI','TE'].includes(gl.m) ? '手三阳正运上行' : '足三阳反运上行';
      const bieNote = gl.m === 'ST' ? '；丰隆为别入（正运下行时）' : gl.m === 'LI' ? '；偏历为别入（反运下行时）' : '';
      html += `<p style="margin-top:6px"><b>根溜注入</b>：` + gl.chain.map(([r, c]) => `${r}·${an(c)}`).join(' → ')
        + (gl.bie ? `；别入 · ${gl.bie.label}（${gl.bie.code}）` : '')
        + `<br><span style="color:var(--txt3)">${glDir}产生根→溜→注→入${bieNote}。</span></p>`;
    }
    if (gj || gl) html += `<p style="margin-top:6px;color:var(--txt3)">虚线为根—结对举示意；钩在体表，非循行线。</p>`;
    el.innerHTML = html;
  }

  function updatePhaseLegend(){
    const rightZheng = S.phase === 0;
    const pos = $('#plPosSide'), neg = $('#plNegSide');
    if (pos) pos.textContent = rightZheng ? '右侧' : '左侧';
    if (neg) neg.textContent = rightZheng ? '左侧' : '右侧';
  }

  function syncUI(){
    const rev = S.revT < 1;
    const rightZheng = S.phase === 0;
    const badge = $('#phaseBadge');
    if (rev) { badge.textContent = '相位转换中…'; badge.className = 'badge big z'; }
    else if (rightZheng) { badge.textContent = '右侧正运 · 左侧负运'; badge.className = 'badge big z'; }
    else { badge.textContent = '左侧正运 · 右侧负运'; badge.className = 'badge big f'; }
    updatePhaseLegend();
    $('#btnPlay').innerHTML = S.playing ? '⏸ 暂停流动' : '▶ 继续流动';
    $('#btnPulse').textContent = S.pulseMode === 'guo' ? '脉象：太过' : '脉象：不及';
    $('#speedVal').textContent = S.speed.toFixed(1) + '×';
    for (const [sel, key] of toggles) $(sel).classList.toggle('on', S[key]);
    $('#btnMirrorStage').classList.toggle('on', S.mirrorMode);
    rebuildTheoryTags();
    renderTheoryDetail();
  }
  syncUI();
  applyStep(0);

  /* 视角 */
  $$('[data-view]').forEach(b => b.addEventListener('click', () => goView(b.dataset.view)));
  $('#tipClose').addEventListener('click', () => hideTip(true));
  controls.addEventListener('start', () => hideTip(true));   // 用户开始拖动 / 缩放即收起提示卡

  /* 穴位气泡：跟随悬停穴位 */
  function renderAcuTip(){
    const code = S.hoverAcu || S.selAcu;
    if (!code || !acuGroup.visible) { acuTip.style.display = 'none'; return; }
    const a = ACU_BY_CODE[code];
    if (!a) { acuTip.style.display = 'none'; return; }
    const mk = (acuIndex[code]||[])[0];
    if (!mk) { acuTip.style.display = 'none'; return; }
    tmp.copy(mk.g.position).project(camera);
    if (tmp.z > 1) { acuTip.style.display = 'none'; return; }
    acuTip.style.display = '';
    acuTip.style.setProperty('--c', merCssOf(a));
    acuTip.innerHTML = `<b>${a.hanzi}</b><span>${a.py}</span><em>${merNameOf(a)} · ${a.id}</em>`;
    acuTip.style.transform = `translate(-50%,-140%) translate(${(tmp.x*0.5+0.5)*canvas.clientWidth}px,${(-tmp.y*0.5+0.5)*canvas.clientHeight}px)`;
  }

  /* 穴位所属经的可见性（聚焦环周时联动） */
  function merVisibleOfMer(mer){
    if (!S.focusCirc) return true;
    if (mer === 'CV' || mer === 'GV') return false;
    const m = MERIDIANS.find(x => (MER_ALIAS[x.id]||x.id) === mer);
    if (!m) return true;
    return m.circ === S.focusCirc && S.jing.has(m.jing);
  }

  /* ===================== 15. 拾取 ===================== */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hasPointer = false;
  canvas.addEventListener('pointermove', e => {
    const r = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left)/r.width)*2 - 1;
    ndc.y = -((e.clientY - r.top)/r.height)*2 + 1;
    hasPointer = true;
  });
  canvas.addEventListener('pointerleave', () => { hasPointer = false; S.hover = null; S.hoverAcu = null; renderAcuTip(); });
  canvas.addEventListener('click', () => {
    if (S.hoverAcu) selectAcu(S.hoverAcu);
  });

  /* ===================== 16. 主循环 ===================== */
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  const up = new THREE.Vector3(0,1,0);
  const tanA = new THREE.Vector3(), tanB = new THREE.Vector3(), q = new THREE.Quaternion();

  function resize(){
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w/h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let listTick = 0;

  function tick(){
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t  = clock.elapsedTime;

    /* 相位翻转动画 */
    if (S.revT < 1) {
      S.revT = Math.min(1, S.revT + dt / 1.1);
      if (S.revT >= 1) syncUI();   /* 转换结束：刷新相位徽标 */
    }
    const revK = Math.cos(Math.PI * S.revT);          // 1 → -1
    const dirRight = (S.phase === 0 ? 1 : -1) * (revK >= 0 ? 1 : -1);
    const dirLeft  = -dirRight;
    const dimFlip  = 0.25 + 0.75 * Math.abs(revK);      // 翻转瞬间压暗

    /* 相机 */
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + dt * 1.6);
      const e = 1 - Math.pow(1 - camAnim.t, 3);
      camera.position.lerpVectors(camAnim.p0, camAnim.p1, e);
      controls.target.lerpVectors(camAnim.t0, camAnim.t1, e);
      if (camAnim.t >= 1) camAnim = null;
    }
    controls.update();

    /* 近景降低光管曝光，避免头/腕/踝特写时亮带遮住解剖结构。 */
    const detailDim = clamp(camera.position.distanceTo(controls.target) / 2.40, 0.52, 1.0);
    const flowT = t * S.speed;

    /* 可见性 */
    const merVisible = (m) => S.jing.has(m.jing) && (S.focusCirc ? m.circ === S.focusCirc : true);

    /* 镜像对照台 */
    mirrorStage.visible = S.mirrorMode;
    if (S.mirrorMode) {
      for (const mt of mirrorTubes) {
        const vis = merVisible(mt.m);
        mt.mesh.visible = vis;
        if (!vis) continue;
        const u = mt.mat.uniforms;
        u.uTime.value = flowT;
        u.uDir.value = mt.sgn;
        /* 正运满亮，负运压暗：两排即使定格也能区分 */
        const dimTarget = mt.sgn > 0 ? 1.0 : 0.52;
        u.uDim.value = lerp(u.uDim.value, dimTarget, 0.15);
        u.uGlow.value = lerp(u.uGlow.value, S.hover === mt.id ? 0.9 : 0.26, 0.14);
      }
      /* 象限箭头沿经气方向推进 */
      for (const a of mirrorArrows) {
        const tt = (a.t + flowT * 0.22 * a.sgn) % 1;
        const pp = a.curve.getPointAt(((tt % 1) + 1) % 1);
        const p2 = a.curve.getPointAt((((tt % 1) + 1) % 1 + 0.02) % 1);
        tmp.subVectors(p2, pp).normalize().multiplyScalar(a.sgn);
        a.mesh.position.copy(pp);
        q.setFromUnitVectors(a.up, tmp);
        a.mesh.quaternion.copy(q);
      }
      /* 静态方向标记：正运顺切线，负运逆切线（定格也能读出正负） */
      for (const mk of mirrorMarks) {
        const pp = mk.curve.getPointAt(mk.t);
        const p2 = mk.curve.getPointAt(Math.min(0.999, mk.t + 0.02));
        tmp.subVectors(p2, pp).normalize().multiplyScalar(mk.sgn);
        mk.mesh.position.copy(pp);
        q.setFromUnitVectors(up, tmp);
        mk.mesh.quaternion.copy(q);
      }
    }

    /* 十二经大环管线（每侧一条；聚焦某环周时由 uFocus 只提亮该段 4 经） */
    for (const [side, sd] of [[1, SIDE_R], [-1, SIDE_L]]) {
      const B = sd.bigLoop;
      if (!B) continue;
      B.mesh.visible = !S.mirrorMode && DBG.loops;
      const u = B.mat.uniforms;
      u.uTime.value = flowT;
      u.uDir.value = side > 0 ? dirRight : dirLeft;
      u.uDim.value = lerp(u.uDim.value, dimFlip * 0.85 * detailDim, 0.15);
      u.uGlow.value = lerp(u.uGlow.value, S.focusCirc ? 0.95 : 0.34, 0.12);
      u.uFocus.value = S.focusCirc || 0;
    }

    /* 单经管线（贴体细管：物理材质；悬停提亮自发光，支脉更暗） */
    for (const rec of ALL) {
      const vis = merVisible(rec.m) && !S.mirrorMode;
      const hot = S.hover === rec.m.id;
      for (const lr of rec.legs) {
        lr.mesh.visible = vis && DBG.singles;
        const isBranch = lr.leg.branch;
        /* 暗化系数：聚焦其它环周 / 相位翻转瞬间 / 近景（detailDim 越小越暗一档但保底） */
        const dimK = dimFlip * (S.focusCirc && S.focusCirc !== rec.m.circ ? 0.28 : 1);
        lr.mat.emissiveIntensity = lerp(lr.mat.emissiveIntensity, (hot ? 1.25 : (isBranch ? 0.34 : 0.52)) * dimK, 0.16);
        lr.mat.opacity = lerp(lr.mat.opacity, (isBranch ? 0.78 : 0.96) * (S.focusCirc && S.focusCirc !== rec.m.circ ? 0.5 : 1), 0.16);
      }
    }

    /* 任督二脉细管（聚焦某一环周时随任督穴位一并退场） */
    const renduOn = !S.mirrorMode && !S.focusCirc;
    for (const rr of renduRecs) {
      rr.mesh.visible = renduOn;
      if (!renduOn) continue;
      rr.mat.emissiveIntensity = lerp(rr.mat.emissiveIntensity, (S.hover === rr.key ? 1.0 : 0.42) * dimFlip, 0.16);
      rr.mat.opacity = lerp(rr.mat.opacity, 0.95 * dimFlip, 0.16);
    }
    /* 任督升降珠：与足三阴/三阳相反的升降方向（右侧正运：右任降·左任升，右督升·左督降） */
    const beadOn = renduOn && S.showRendu;
    for (const bd of renduBeads) {
      bd.bead.visible = beadOn;
      if (!beadOn) continue;
      const dir = bd.rec.side * (bd.rec.key === 'CV' ? -1 : 1) * dirRight;
      let f = (bd.t + flowT * 0.16 * dir) % 1;
      if (f < 0) f += 1;
      bd.rec.curve.getPointAt(f, bd.bead.position);
      const pu = 0.5 + 0.5 * Math.sin(t * 3.2 + bd.t * 14);
      bd.mat.opacity = (0.5 + 0.45 * pu) * dimFlip * detailDim;
      bd.mat.color.setHex(bd.rec.hex);
      bd.bead.scale.setScalar(clamp(detailDim * 0.9, 0.42, 1.0));
    }

    /* 体内交接段（虚线） */
    dashGroup.visible = !S.mirrorMode && DBG.dash;
    for (const dl of dashLines) {
      const line = dl.line;
      const on = !S.mirrorMode && (S.focusCirc ? S.focusCirc === dl.circ : true);
      line.visible = on;
      if (!on) continue;
      line.material.opacity = 0.44 * dimFlip * detailDim;
    }

    /* 箭头 */
    arrowGroup.visible = S.showArrow && !S.mirrorMode && DBG.arrows;
    if (S.showArrow) {
      for (const a of arrows) {
        const vis = merVisible(a.rec.m);
        a.mesh.visible = vis;
        if (!vis) continue;
        const p = a.lr.curve.getPointAt(a.t);
        const p2 = a.lr.curve.getPointAt(Math.min(0.999, a.t + 0.006));
        tanA.subVectors(p2, p).normalize();
        const dir = a.rec.side > 0 ? dirRight : dirLeft;
        tanB.copy(tanA).multiplyScalar(dir);
        a.mesh.position.copy(p);
        q.setFromUnitVectors(up, tanB);
        a.mesh.quaternion.copy(q);
        /* 近景同步收小箭头，防止腕/踝特写时流向符号盖住解剖结构。 */
        a.mesh.scale.setScalar(clamp(detailDim * 0.72, 0.38, 0.72));
        a.mesh.material.opacity = (S.hover === a.rec.m.id ? 0.85 : 0.48) * dimFlip * detailDim;
      }
    }

    /* 别络穴开阖 */
    bieGroup.visible = S.showBie && !S.mirrorMode;
    if (S.showBie) {
      for (const bm of bieMarks) {
        /* 任督别络（尾翳/长强）不属十二经环周：不聚焦某环时显示，随 361 穴显隐 */
        const vis = bm.mer ? merVisible(bm.mer) : (S.showAcu && !S.focusCirc);
        const isZheng = (bm.side > 0) === (S.phase === 0);
        /* openPol === null：本书未载开阖极性 → 中性静态显示，不随相位翻转 */
        const known = bm.b.openPol !== null;
        const open = known ? (bm.b.openPol ? isZheng : !isZheng) : null;
        const c = bm.color;
        const wave = known ? (0.5 + 0.5 * Math.sin(t * 2.4 + (open ? 0 : Math.PI))) : 0.5;
        const book = bm.b.src === 'book';   /* 实心 = 本书明载；空心 = 依通例推演 */
        bm.g.visible = vis;
        if (!vis) continue;
        bm.core.visible = book;
        const colOpen = open === null ? 0x9fb4d8 : (open ? c : 0x66748c);
        const dimOpen = open === null ? 0.6 : (open ? 1 : 0.55);
        bm.core.material.color.setHex(colOpen);
        bm.core.material.opacity = (open === null ? 0.55 : (open ? 0.55 + wave*0.45 : 0.28)) * dimFlip;
        bm.core.scale.setScalar(open === null ? 0.72 : (open ? 0.9 + wave*0.55 : 0.6));
        bm.ring.material.color.setHex(colOpen);
        bm.ring.material.opacity = (open === null ? 0.28 : (open ? 0.20 + wave*0.5 : 0.12)) * (book ? 1 : 0.85) * dimOpen;
        bm.ring.scale.setScalar(open === null ? 0.85 : (open ? 1 + wave*0.9 : 0.7));
        bm.halo.material.color.setHex(c);
        bm.halo.material.opacity = book ? (open === null ? 0.05 : (open ? 0.09 + wave*0.15 : 0.015)) : (open ? 0.03 + wave*0.045 : 0.008);
        bm.halo.scale.setScalar(open === null ? 0.8 : (open ? 1 + wave*0.5 : 0.6));
      }
    }

    /* 书本三题图层：五输穴（井荥俞经合）+ 根结 / 根溜注入 */
    wushuGroup.visible = S.showWushu && !S.mirrorMode;
    genGroup.visible = S.showGen && !S.mirrorMode;
    if (S.showWushu && !S.mirrorMode) {
      for (const mk of wsMarks) mk.g.visible = merVisible(mk.mer);
      for (const bd of wsBeads) {
        const vis = merVisible(M[bd.e.id]);
        bd.bead.visible = vis;
        if (!vis) continue;
        /* 阳经正运 井→合；阴经正运 合→井（反运随相位整体反向） */
        const sdir = bd.side > 0 ? dirRight : dirLeft;
        const dir = (bd.e.yin ? -1 : 1) * sdir;
        let f = (flowT * 0.20 * dir) % 1; if (f < 0) f += 1;
        bd.curve.getPointAt(f, bd.bead.position);
        bd.mat.color.setHex(JING[M[bd.e.id].jing].hex);
        bd.mat.opacity = 0.62 + 0.30 * Math.sin(t * 3.0 + bd.side);
      }
    }
    if (S.showGen && !S.mirrorMode) {
      for (const mk of genMarks) mk.g.visible = merVisible(M[mk.merId]);
    }

    /* 肘膝交换带 */
    for (const hm of hingeMarks) {
      hm.t.material.opacity = (0.28 + 0.22*Math.sin(t*1.6)) * dimFlip;
    }

    /* 人体 / 镜像面 */
    bodyGroup.visible = S.showBody && !S.mirrorMode;
    if (STAGE) {
      const showReal = S.showBody && !S.mirrorMode;
      STAGE.mesh.visible = showReal;
      for (const c of STAGE.group.children) if (c.name === 'eye') c.visible = showReal;
    }
    for (const hm of hingeMarks) hm.g.visible = S.showBody && !S.mirrorMode;

    /* 拾取 */
    if (hasPointer) {
      ray.setFromCamera(ndc, camera);
      /* 优先拾取穴位标记（更小的目标优先） */
      if (S.showAcu && acuGroup.visible) {
        const ah = ray.intersectObjects(acuGroup.children, true);
        if (ah.length) {
          let o = ah[0].object;
          while (o && !o.userData.acu) o = o.parent;
          if (o) {
            const code = o.userData.acu;
            if (code !== S.hoverAcu) S.hoverAcu = code;
            S.hover = null;
            canvas.style.cursor = 'pointer';
            if (acuMarks.length) { /* 已在上面处理 hoverAcu */ }
            renderAcuTip();
          } else {
            S.hoverAcu = null;
            renderAcuTip();
          }
        } else {
          S.hoverAcu = null;
          renderAcuTip();
        }
      } else {
        S.hoverAcu = null;
        renderAcuTip();
      }
      if (!S.hoverAcu) {
        const hits = ray.intersectObjects(ALL.flatMap(r => r.legs.map(l => l.mesh)), false);
        const id = hits.length ? hits[0].object.userData.mid : null;
        if (id !== S.hover) { S.hover = id; }
        canvas.style.cursor = id ? 'pointer' : 'default';
      }
    }

    /* 穴位标记渲染：显隐、配色、悬停放大 */
    acuGroup.visible = S.showAcu && !S.mirrorMode;
    if (acuGroup.visible) {
      const filt = S.acuFilter;
      for (const mk of acuMarks) {
        const a = mk.a;
        const on = !filt || a.mer === fil;
        const hot = (S.hoverAcu === a.code);
        const sel = (S.selAcu === a.code);
        /* 经可见性联动：聚焦环周时，非该环周的穴位淡出 */
        const merVis = merVisibleOfMer(a.mer);
        mk.g.visible = on && merVis;
        if (!mk.g.visible) continue;
        const base = 0.55 + 0.45 * (0.5 + 0.5*Math.sin(t*1.6 + a.pos[1]*6));
        /* 近景按相机距离缩小世界尺寸，避免腕/踝特写时光圈遮住解剖细节。 */
        const screenScale = clamp(camera.position.distanceTo(mk.g.position) / 3.10, 0.16, 1.35);
        mk.core.material.opacity = hot ? 1 : (sel ? 0.98 : base*0.9);
        mk.core.scale.setScalar(screenScale * (hot ? 1.75 : (sel ? 1.35 : 1)));
        mk.halo.material.opacity = hot ? 0.48 : (sel ? 0.30 : 0.09 + base*0.07);
        mk.halo.scale.setScalar(screenScale * (hot ? 1.55 : (sel ? 1.20 : 1)));
        mk.ring.material.opacity = hot ? 0.90 : (sel ? 0.64 : 0.28);
        mk.ring.scale.setScalar(screenScale * (hot ? 1.45 : 1));
        mk.ring.lookAt(camera.position);
      }
    } else {
      S.hoverAcu = null;
    }

    /* 四象限标题定位 */
    labelLayer.style.display = (S.showLabels || S.mirrorMode) ? '' : 'none';
    if (S.mirrorMode) {
      for (const key of Object.keys(QUAD)) {
        const Q = QUAD[key];
        const el = quadTitleEls[key];
        /* 锚点：上排标题在线稿上方，下排标题在线稿下方 */
        tmp.set(Q.x, Q.y + Q.tOff, -0.30).project(camera);
        el.style.display = '';
        el.style.transform = `translate(-50%,-50%) translate(${(tmp.x*0.5+0.5)*canvas.clientWidth}px,${(-tmp.y*0.5+0.5)*canvas.clientHeight}px)`;
      }
    } else {
      for (const key of Object.keys(QUAD)) quadTitleEls[key].style.display = 'none';
    }

    /* 标签（屏幕空间竖直避让：同一列相距 <22px 的标签依次上移，避免叠成一团） */
    if (S.showLabels && !S.mirrorMode) {
      const items = [];
      const cr = canvas.getBoundingClientRect();
      for (const L of labels) {
        const vis = merVisible(L.m);
        tmp.copy(L.anchor).project(camera);
        const on = vis && tmp.z < 1 && Math.abs(tmp.x) < 1.25 && Math.abs(tmp.y) < 1.25;
        if (!on) { L.el.style.display = 'none'; continue; }
        L.el.style.display = '';
        items.push({ L, x: (tmp.x*0.5+0.5)*canvas.clientWidth, y: (-tmp.y*0.5+0.5)*canvas.clientHeight });
      }
      /* 障碍：左上图例/提示、底部图例——标签需避让，不压住面板文字 */
      const obstacles = [];
      for (const [sel, mode] of [['#tlCorner','below'], ['#legend','above']]) {
        const el = $(sel); if (!el || getComputedStyle(el).display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0) obstacles.push({ x: r.left - cr.left + r.width/2, y: r.top - cr.top + r.height/2, w: r.width, h: r.height, mode });
      }
      /* 自上而下按顺序排布：后一个只有「压到前面已放的标签」才向下让位；
         上下推到不再冲突为止（旧写法向上顶，会插进更早标签里，背视成叠字） */
      items.sort((a, b) => a.y - b.y);
      const GAP = 24, placed = [];
      const legendOb = obstacles.find(o => o.mode === 'above');
      const bottomEdge = legendOb ? legendOb.y - legendOb.h/2 - 8 : canvas.clientHeight - 14;
      for (const it of items) {
        const lw = it.L.el.offsetWidth || 96, lh = it.L.el.offsetHeight || 22;
        it.x = Math.max(lw/2 + 4, Math.min(it.x, canvas.clientWidth - lw/2 - 4));
        let y = Math.min(it.y, bottomEdge - lh/2);
        const pushDir = it.y > bottomEdge - lh/2 - 50 ? -1 : 1;   /* 贴底标签向上避让 */
        for (let guard = 0; guard < 30; guard++) {
          let hit = null, best = 1e9;
          for (const p of placed) {
            if (Math.abs(p.x - it.x) < 132 && Math.abs(p.y - y) < GAP) {
              const d = Math.abs(p.y - y); if (d < best) { best = d; hit = p; }
            }
          }
          if (hit) { y = hit.y + GAP * pushDir; continue; }
          const ob = obstacles.find(o => Math.abs(o.x - it.x) < (o.w + lw)/2 + 6 && Math.abs(o.y - y) < (o.h + lh)/2 + 4);
          if (ob) { y = ob.mode === 'above' ? ob.y - ob.h/2 - lh/2 - 8 : ob.y + ob.h/2 + lh/2 + 8; continue; }
          break;
        }
        y = Math.max(14 + lh/2, Math.min(y, bottomEdge - lh/2));
        it.y2 = y;
        placed.push({ x: it.x, y });
      }
      /* 整列超出屏幕下缘时整体上移，仍保持顺序与间距 */
      if (placed.length) {
        const over = Math.max(...placed.map(p => p.y)) - bottomEdge;
        if (over > 0) {
          const top = Math.min(...placed.map(p => p.y));
          const shift = Math.min(over, Math.max(0, top - 14));
          for (const it of items) it.y2 -= shift;
        }
      }
      for (const it of items) {
        const L = it.L, el = L.el;
        el.style.display = '';
        el.style.opacity = S.focusCirc && L.m.circ !== S.focusCirc ? 0.3 : 1;
        el.style.transform = `translate(-50%,-50%) translate(${it.x}px,${it.y2}px)`;
      }
    } else {
      for (const L of labels) L.el.style.display = 'none';
    }

    /* 穴位气泡跟随（相机移动 / 切镜像台时需重算投影；不可见时自动隐藏） */
    renderAcuTip();

    /* 列表状态 */
    listTick += dt;
    if (listTick > 0.15) {
      listTick = 0;
      const rightZheng = S.phase === 0;
      $$('.mrow').forEach(row => {
        const id = row.dataset.id, m = M[id];
        const L = row.querySelector('.mstate .L'), R = row.querySelector('.mstate .R');
        const leftZheng = !rightZheng;
        L.className = leftZheng ? 'L pos' : 'L neg';
        R.className = rightZheng ? 'R pos' : 'R neg';
        const v = merVisible(m);
        L.style.opacity = v ? 1 : 0.25; R.style.opacity = v ? 1 : 0.25;
      });
    }

    updateTheoryTags();
    renderer.render(scene, camera);
  }
  tick();

  /* ===================== 17. 呼吸指示（原书：一呼吸左侧约正2负2，右侧作正1负2，疑“一次”为笔误） ===================== */
  (function breath(){
    const kv = $('#kvBox');
    kv.innerHTML = `
      <dt>经脉总数</dt><dd>12 经 × 左右 2 = <b>24 条</b></dd>
      <dt>大循环周</dt><dd><b>每侧 3 道</b>（每侧十二经一条大环，由三条分支经脉相连）</dd>
      <dt>任督二脉</dt><dd>左右两条合并 · 升降与足三阴/三阳相反</dd>
      <dt>脉诊倍数</dt><dd>三倍 / 二倍 / 一倍</dd>
      <dt>别络穴</dt><dd>15 处（十五别络；开阖明载 4 处）</dd>
      <dt>五输穴</dt><dd>66 穴名（十二经五输 + 阳经原）</dd>
      <dt>根结</dt><dd>足六经 6 对（根在趾端 · 结在头面胸腹）</dd>
      <dt>根溜注入</dt><dd>手足三阳 6 条 · 四步（手三阳正运 / 足三阳反运）</dd>
      <dt>正负周期</dt><dd>一呼吸：左 正2负2 · 右 正1负2（原书；疑“一次”为笔误）</dd>
      <dt>阴阳交接</dt><dd>回旋不过肘 · 不过膝</dd>
      <dt>人体网格</dt><dd>42,342 顶点 · 写实男体</dd>
      <dt>穴位取点</dt><dd>361 穴 · 贴体投影</dd>
      <dt>经脉管线</dt><dd>体表测地线 · 沿皮细管</dd>
      <dt>数据来源</dt><dd>祝华英《黄帝内经十二经脉秘与应用》（《中华医藏》条目本）</dd>`;
  })();

  setTimeout(() => {
    const tip = $('#tip');
    if (!tip || tipDone) return;
    tip.classList.add('show');
    setTimeout(() => tip.classList.remove('show'), 6000);
  }, 800);

})();
