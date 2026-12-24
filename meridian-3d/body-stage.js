/* ============================================================================
 * body-stage.js — HBM 写实人体公共舞台
 * ----------------------------------------------------------------------------
 * 场景/渲染器/相机由调用页自建；本模块负责「人体 + 材质 + 眼球 + 影棚灯光 + IBL」：
 *
 *   const renderer = ...; renderer.outputEncoding = THREE.sRGBEncoding;
 *   renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .80;
 *   const scene = new THREE.Scene();
 *   const stage = BodyStage.create(THREE, { renderer, scene });
 *   stage.group    // 含人体网格、双眼、落地接触阴影
 *   stage.geo      // 42k 网格（带 normal / color 顶点 AO）
 *   stage.mesh     // 不透明皮肤网格
 *   stage.lights   // { hemi, key, fill, rim, bounce }
 *   stage.env      // PMREM 环境贴图
 * ========================================================================== */
(function () {
  'use strict';

  /* 顶点级凹陷遮蔽：沿法线看周边 1~3 环顶点的“凸起量”，越低越暗（指缝、腋窝、下颌、臀沟、腹股沟）。
     R 通道衰减比 G/B 慢，阴影偏红，接近皮肤血色。 */
  function bakeAO(THREE, geo) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index.array;
    const N = pos.count, adj = new Array(N);
    for (let i = 0; i < N; i++) adj[i] = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      adj[a].push(b, c); adj[b].push(a, c); adj[c].push(a, b);
    }
    const col = new Float32Array(N * 3), stamp = new Int32Array(N);
    let tag = 0;
    for (let i = 0; i < N; i++) {
      const ix = pos.getX(i), iy = pos.getY(i), iz = pos.getZ(i);
      const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
      tag++; let acc = 0, front = [i]; stamp[i] = tag;
      for (let depth = 1; depth <= 3; depth++) {
        const next = [];
        const w = depth === 1 ? 1 : (depth === 2 ? 0.55 : 0.30);
        for (let k = 0; k < front.length; k++) {
          const nb = adj[front[k]];
          for (let q = 0; q < nb.length; q++) {
            const v = nb[q]; if (stamp[v] === tag) continue;
            stamp[v] = tag; next.push(v);
            const dx = pos.getX(v) - ix, dy = pos.getY(v) - iy, dz = pos.getZ(v) - iz;
            const L = Math.sqrt(dx * dx + dy * dy + dz * dz); if (L < 1e-6) continue;
            const c = (dx * nx + dy * ny + dz * nz) / L;
            if (c > 0) acc += c * w;
          }
        }
        front = next;
      }
      let ao = 1 - 0.060 * acc; if (ao > 1) ao = 1; if (ao < 0.30) ao = 0.30;
      col[i * 3] = 0.40 + 0.60 * ao; col[i * 3 + 1] = 0.32 + 0.68 * ao; col[i * 3 + 2] = 0.32 + 0.68 * ao;
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }

  /* 程序化环境球：冷→暖渐变 + 主光暖斑 + 右侧轮廓光斑，CanvasTexture → PMREM 预滤波（不依赖外部 HDR） */
  function makeEnv(THREE, renderer) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const g = c.getContext('2d');
    const lg = g.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0.00, '#dfeaf3'); lg.addColorStop(0.42, '#93a7a4');
    lg.addColorStop(0.56, '#39423f'); lg.addColorStop(1.00, '#171c1a');
    g.fillStyle = lg; g.fillRect(0, 0, 512, 256);
    const rg = g.createRadialGradient(158, 74, 0, 158, 74, 118);
    rg.addColorStop(0, 'rgba(255,243,222,.95)'); rg.addColorStop(1, 'rgba(255,243,222,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 512, 256);
    const rg2 = g.createRadialGradient(424, 88, 0, 424, 88, 126);
    rg2.addColorStop(0, 'rgba(186,222,255,.72)'); rg2.addColorStop(1, 'rgba(186,222,255,0)');
    g.fillStyle = rg2; g.fillRect(0, 0, 512, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose(); pmrem.dispose();
    return env;
  }

  /* 双眼：巩膜 / 虹膜 / 瞳孔全部在片元着色器里按球面方向解析绘制，不依赖 UV 贴图 */
  function buildEyes(THREE, group, key, rim, radiusScale) {
    if (!window.EYE_MESH || !window.EYE_MESH.eyes) return;
    const FRAG = [
      'precision highp float;',
      'varying vec3 vW;',
      'uniform vec3 uCenter;uniform float uRadius;uniform vec3 uFwd;uniform vec3 uKey;uniform vec3 uRim;',
      'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
      'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);',
      '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y);}',
      'void main(){',
      '  vec3 n=normalize(vW-uCenter);',
      '  vec3 f=normalize(uFwd);',
      '  float ang=acos(clamp(dot(n,f),-1.0,1.0));',
      '  vec3 t1=normalize(cross(f,vec3(0.0,1.0,0.0)));vec3 t2=cross(f,t1);',
      '  float phi=atan(dot(n,t2),dot(n,t1));',
      '  float irisA=asin(clamp(0.0060/uRadius,0.0,1.0));',
      '  float pupilA=asin(clamp(0.0019/uRadius,0.0,1.0));',
      '  vec3 sclera=vec3(0.50,0.475,0.445);',
      '  float per=smoothstep(irisA*1.05,1.45,ang);',
      '  float vein=noise(vec2(phi*5.0,ang*14.0));',
      '  vein=smoothstep(0.62,0.9,vein)*smoothstep(0.55,1.15,ang);',
      '  sclera=mix(sclera,vec3(0.55,0.36,0.31),0.55*per);',
      '  sclera=mix(sclera,vec3(0.45,0.24,0.21),0.20*vein);',
      '  vec3 col=sclera;',
      '  float r=ang/irisA;',
      '  if(r<1.04){',
      '    float fib=0.5+0.5*sin(phi*34.0+3.0*sin(r*7.0+phi*2.0));',
      '    float fib2=noise(vec2(phi*16.0,r*5.0));',
      '    vec3 iris=mix(vec3(0.135,0.068,0.027),vec3(0.040,0.020,0.009),smoothstep(0.20,0.92,r));',
      '    iris*=0.86+0.30*fib*smoothstep(0.08,0.45,r)+0.16*fib2;',
      '    iris+=vec3(0.040,0.020,0.007)*(1.0-smoothstep(0.20,0.42,r))*(0.6+0.4*fib);',
      '    iris*=1.0-0.72*smoothstep(0.78,1.0,r);',
      '    float pu=1.0-smoothstep(pupilA/irisA*0.92,pupilA/irisA*1.06,r);',
      '    iris=mix(iris,vec3(0.004,0.004,0.005),pu);',
      '    col=mix(iris,sclera,smoothstep(0.97,1.04,r)*0.35);',
      '  }',
      '  float up=smoothstep(uCenter.y+uRadius*0.15,uCenter.y+uRadius*0.95,vW.y);',
      '  col*=mix(1.0,0.48,up);',
      '  float diff=clamp(dot(n,normalize(uKey)),0.0,1.0);',
      '  float rd=clamp(dot(n,normalize(uRim)),0.0,1.0);',
      '  col*=0.44+0.58*diff+0.18*rd;',
      '  col+=vec3(0.04,0.035,0.03)*clamp(-n.y,0.0,1.0);',
      '  vec3 V=normalize(cameraPosition-vW);',
      '  vec3 H=normalize(normalize(uKey)+V);',
      '  float spec=pow(clamp(dot(n,H),0.0,1.0),320.0)*0.85;',
      '  col+=vec3(1.0,0.97,0.92)*spec;',
      '  gl_FragColor=vec4(col,1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <encodings_fragment>',
      '}'
    ].join('\n');
    for (const e of window.EYE_MESH.eyes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(e.positions, 3));
      g.setIndex(e.indices); g.computeBoundingSphere();
      const m = new THREE.ShaderMaterial({
        uniforms: {
          uCenter: { value: new THREE.Vector3(e.center[0], e.center[1], e.center[2]) },
          uRadius: { value: e.radius },
          uFwd: { value: new THREE.Vector3(e.center[0] > 0 ? -0.06 : 0.06, -0.24, 1).normalize() },
          uKey: { value: key.position.clone().normalize() },
          uRim: { value: rim.position.clone().normalize() }
        },
        vertexShader: 'varying vec3 vW;void main(){vec4 wp=modelMatrix*vec4(position,1.0);vW=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}',
        fragmentShader: FRAG
      });
      const mesh = new THREE.Mesh(g, m); mesh.name = 'eye'; group.add(mesh);
    }
  }

  /* 落地接触阴影：径向渐变贴图的透明面片，比阴影贴图稳，也不会在脚踝处自阴影 */
  function contactShadow(THREE, group) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(0,0,0,.62)'); rg.addColorStop(.55, 'rgba(0,0,0,.24)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.15),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(.03, .002, .01); m.renderOrder = -1; group.add(m);
    return m;
  }

  function create(THREE, opts) {
    const renderer = opts.renderer, scene = opts.scene;
    const group = new THREE.Group(); group.name = 'body-stage';
    scene.add(group);

    /* 光照：影棚三点 + 环境光照（IBL） */
    const hemi = new THREE.HemisphereLight(0xd6e2ea, 0x202624, .06); group.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0d8, .72); key.position.set(-1.4, 2.7, 2.4); group.add(key);
    const fill = new THREE.DirectionalLight(0x9fc3da, .09); fill.position.set(2.0, 1.2, 1.6); group.add(fill);
    const rim = new THREE.DirectionalLight(0xc6e2ff, .52); rim.position.set(1.2, 2.0, -2.2); group.add(rim);
    const bounce = new THREE.DirectionalLight(0xffd9b8, .09); bounce.position.set(-0.4, 0.1, 1.6); group.add(bounce);
    if (!opts.noEnv) scene.environment = makeEnv(THREE, renderer);

    const bm = window.BODY_MESH;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bm.positions, 3));
    geo.setIndex(bm.indices);
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    bakeAO(THREE, geo);

    /* 皮肤材质：物理材质 + 轻微清漆模拟皮脂高光，避免纯哑光石膏感 */
    const mat = new THREE.MeshPhysicalMaterial({
      color: (opts.color !== undefined ? opts.color : 0xa87450), roughness: opts.roughness !== undefined ? opts.roughness : .52, metalness: 0,
      clearcoat: .20, clearcoatRoughness: .46,
      envMapIntensity: opts.envIntensity !== undefined ? opts.envIntensity : .20,
      vertexColors: true, side: THREE.FrontSide
    });
    if (opts.transparent) { mat.transparent = true; mat.opacity = opts.opacity !== undefined ? opts.opacity : 0.44; mat.depthWrite = false; }
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'hbm-body'; group.add(mesh);

    if (!opts.noEyes) buildEyes(THREE, group, key, rim);
    const contact = (opts.contact ? contactShadow(THREE, group) : null);

    return { group, geo, mesh, mat, contact, lights: { hemi, key, fill, rim, bounce }, env: scene.environment };
  }

  window.BodyStage = { create, bakeAO, makeEnv, contactShadow, buildEyes };
})();
