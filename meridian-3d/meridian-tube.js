/* ============================================================================
 * meridian-tube.js — 体表测地线 / 贴体管线公共模块
 * ----------------------------------------------------------------------------
 * 用在：总览 index.html、上肢六经、下肢六经、任督二脉。
 * 依赖：THREE（全局）+ bodyGeo 的 position 属性（window.BODY_MESH 的 positions / indices）。
 *
 *   const MT = MeridianTube.create(THREE, window.BODY_MESH);
 *   MT.GEOD.solve(A,B)          网格边上的 A*（Vector3 顶点路径）
 *   MT.traceRoute([{p,n},...])  穴位序列 → 等距重采样 → 平滑/投影交替 → pin 复位 → 贴体折线
 *   MT.curveOf(pts, closed)     CatmullRom（避免折角过冲）
 *   MT.tubeOf(curve, radius)     TubeGeometry（按长度自适应分段数）
 *   MT.surfaceByDir(c,dir,maxT,coneR)  方位锥取表面点（沿臂轴等）
 *   MT.projectToSurface(p)      最近顶点 → 邻接三角形投影，返回 {p,n,d}
 * ========================================================================== */
(function () {
  'use strict';

  function create(THREE, mesh) {
    const positions = mesh.positions, indices = mesh.indices;
    const NV = positions.length / 3;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    /* 局部 position / normal 属性：直接借用 BufferAttribute，省一次拷贝。
       （bodyGeo 尚未建立时由调用方保证已 setAttribute('position')） */
    const posA = { count: NV, getX: i => positions[i * 3], getY: i => positions[i * 3 + 1], getZ: i => positions[i * 3 + 2], array: positions };
    /* 顶点法线（面积加权）：由 indices 现算，不依赖 bodyGeo.attributes.normal 是否已生成 */
    const nrmArr = (function () {
      const n = mesh.normals && mesh.normals.length === NV * 3 ? mesh.normals : new Float32Array(NV * 3);
      if (mesh.normals && mesh.normals.length === NV * 3) return n;
      for (let t = 0; t < indices.length; t += 3) {
        const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
        const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
        const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        n[a] += nx; n[a + 1] += ny; n[a + 2] += nz;
        n[b] += nx; n[b + 1] += ny; n[b + 2] += nz;
        n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
      }
      for (let i = 0; i < NV; i++) {
        const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1;
        n[i * 3] /= l; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l;
      }
      return n;
    })();
    const nrmA = { count: NV, getX: i => nrmArr[i * 3], getY: i => nrmArr[i * 3 + 1], getZ: i => nrmArr[i * 3 + 2] };

    /* ── 表面取点：沿指定方位，在该方位锥内取最外层顶点 ── */
    function surfaceByDir(c, dir, maxT, coneR) {
      coneR = coneR || 0.010; let best = -1;
      for (let i = 0; i < NV; i++) {
        const vy = positions[i * 3 + 1];
        if (Math.abs(vy - c.y) > 0.005) continue;
        const dx = positions[i * 3] - c.x, dy = vy - c.y, dz = positions[i * 3 + 2] - c.z;
        const t = dx * dir.x + dy * dir.y + dz * dir.z;
        if (t <= 0.0015 || t > maxT) continue;
        const rx = dx - t * dir.x, ry = dy - t * dir.y, rz = dz - t * dir.z;
        if (rx * rx + ry * ry + rz * rz > coneR * coneR) continue;
        if (t > best) best = t;
      }
      if (best < 0) return null;
      const lo = best - 0.004; let sx = 0, sy = 0, sz = 0, nx = 0, ny = 0, nz = 0, wsum = 0;
      for (let i = 0; i < NV; i++) {
        const vy = positions[i * 3 + 1];
        if (Math.abs(vy - c.y) > 0.005) continue;
        const dx = positions[i * 3] - c.x, dy = vy - c.y, dz = positions[i * 3 + 2] - c.z;
        const t = dx * dir.x + dy * dir.y + dz * dir.z;
        if (t < lo || t > best) continue;
        const rx = dx - t * dir.x, ry = dy - t * dir.y, rz = dz - t * dir.z;
        const r2 = rx * rx + ry * ry + rz * rz;
        if (r2 > coneR * coneR) continue;
        const w = 1 - r2 / (coneR * coneR) * 0.55;
        sx += positions[i * 3] * w; sy += vy * w; sz += positions[i * 3 + 2] * w; wsum += w;
        nx += nrmArr[i * 3] * w; ny += nrmArr[i * 3 + 1] * w; nz += nrmArr[i * 3 + 2] * w;
      }
      if (!wsum) return null;
      const p = new THREE.Vector3(sx / wsum, sy / wsum, sz / wsum);
      const n = new THREE.Vector3(nx, ny, nz).normalize();
      if (n.dot(dir) < 0) n.negate();
      return { p, n, t: best };
    }

    function nearestVertex(p, maxY) {
      let best = -1, bd = 1e9;
      for (let i = 0; i < NV; i++) {
        const vy = positions[i * 3 + 1];
        if (Math.abs(vy - p.y) > maxY) continue;
        const dx = positions[i * 3] - p.x, dy = vy - p.y, dz = positions[i * 3 + 2] - p.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bd) { bd = d2; best = i; }
      }
      if (best < 0) return null;
      const n = new THREE.Vector3(nrmArr[best * 3], nrmArr[best * 3 + 1], nrmArr[best * 3 + 2]).normalize();
      return { p: new THREE.Vector3(positions[best * 3], positions[best * 3 + 1], positions[best * 3 + 2]), n, i: best };
    }

    /* ── 表面测地线：沿网格边 A*，路径必然落在体表且局部最短 ── */
    const GEOD = (function () {
      const n = NV, P = positions, idx = indices;
      const cnt = new Int32Array(n + 1);
      for (let i = 0; i < idx.length; i += 3) { cnt[idx[i]] += 2; cnt[idx[i + 1]] += 2; cnt[idx[i + 2]] += 2; }
      const off = new Int32Array(n + 1);
      for (let i = 0; i < n; i++) off[i + 1] = off[i] + cnt[i];
      const nb = new Int32Array(off[n]), cur = off.slice(0, n);
      const push = (a, b) => { if (cur[a] < off[a + 1]) nb[cur[a]++] = b; };
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i], b = idx[i + 1], c = idx[i + 2];
        push(a, b); push(b, a); push(a, c); push(c, a); push(b, c); push(c, b);
      }
      const gS = new Float32Array(n), came = new Int32Array(n), closed = new Uint8Array(n);
      for (let i = 0; i < n; i++) gS[i] = Infinity;
      let touched = [];
      const hF = [], hN = [];
      function hpush(f, v) {
        hF.push(f); hN.push(v); let i = hF.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1; if (hF[p] <= hF[i]) break;
          let t = hF[p]; hF[p] = hF[i]; hF[i] = t; t = hN[p]; hN[p] = hN[i]; hN[i] = t; i = p;
        }
      }
      function hpop() {
        const v = hN[0], lf = hF.pop(), lv = hN.pop();
        if (hF.length) {
          hF[0] = lf; hN[0] = lv; let i = 0; const m = hF.length;
          for (;;) {
            const l = 2 * i + 1, r = l + 1; let k = i;
            if (l < m && hF[l] < hF[k]) k = l;
            if (r < m && hF[r] < hF[k]) k = r;
            if (k === i) break;
            let t = hF[k]; hF[k] = hF[i]; hF[i] = t; t = hN[k]; hN[k] = hN[i]; hN[i] = t; i = k;
          }
        }
        return v;
      }
      function nearest(p, maxD) {
        const r = maxD * maxD; let best = -1, bd = r;
        for (let i = 0; i < n; i++) {
          const dx = P[i * 3] - p.x, dy = P[i * 3 + 1] - p.y, dz = P[i * 3 + 2] - p.z;
          const d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = i; }
        }
        return best;
      }
      function reset() { for (const i of touched) { gS[i] = Infinity; closed[i] = 0; came[i] = 0; } touched = []; }
      function solveIdx(A, B) {
        const s = nearest(A, 0.03), t = nearest(B, 0.03);
        if (s < 0 || t < 0) return null;
        if (s === t) return { pts: [A.clone(), B.clone()], ids: [s, s] };
        const tx = P[t * 3], ty = P[t * 3 + 1], tz = P[t * 3 + 2];
        hF.length = 0; hN.length = 0;
        gS[s] = 0; came[s] = -1; touched.push(s);
        hpush(Math.hypot(P[s * 3] - tx, P[s * 3 + 1] - ty, P[s * 3 + 2] - tz), s);
        let guard = 0;
        while (hF.length && guard++ < 40000) {
          const v = hpop();
          if (closed[v]) continue;
          closed[v] = 1;
          if (v === t) break;
          const vx = P[v * 3], vy = P[v * 3 + 1], vz = P[v * 3 + 2];
          for (let e = off[v]; e < off[v + 1]; e++) {
            const w = nb[e];
            if (closed[w]) continue;
            const ex = P[w * 3], ey = P[w * 3 + 1], ez = P[w * 3 + 2];
            const ng = gS[v] + Math.hypot(ex - vx, ey - vy, ez - vz);
            if (ng < gS[w] - 1e-9) {
              if (gS[w] === Infinity) touched.push(w);
              gS[w] = ng; came[w] = v;
              hpush(ng + Math.hypot(ex - tx, ey - ty, ez - tz), w);
            }
          }
        }
        if (!closed[t]) { reset(); return null; }
        const path = []; let k = t, hops = 0;
        while (k >= 0 && hops++ < n) { path.push(k); k = came[k]; }
        path.reverse();
        reset();
        return { pts: path.map(i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])), ids: path };
      }
      function solve(A, B) { const r = solveIdx(A, B); return r ? r.pts : null; }
      return { solve, solveIdx };
    })();

    /* ── 折线等距重采样（A* 顶点序列间距不均，直接建管会忽粗忽细） ── */
    function resamplePath(path, step) {
      if (path.length < 2) return { pts: path.slice(), src: path.map((_, i) => i) };
      const acc = [0];
      for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + path[i].distanceTo(path[i - 1]));
      const total = acc[acc.length - 1];
      if (total < 1e-6) return { pts: [path[0].clone()], src: [0] };
      const cnt = Math.max(2, Math.round(total / step));
      const pts = [], src = []; let j = 0;
      for (let k = 0; k <= cnt; k++) {
        const target = total * k / cnt;
        while (j < acc.length - 2 && acc[j + 1] < target) j++;
        const seg = acc[j + 1] - acc[j] || 1;
        const t = clamp((target - acc[j]) / seg, 0, 1);
        pts.push(path[j].clone().lerp(path[j + 1], t));
        src.push(j);
      }
      return { pts, src };
    }

    /* ── 顶点 → 邻接三角形 ── */
    const VT = (function () {
      const n = NV, m = indices.length / 3;
      const off = new Int32Array(n + 1), tmp = new Int32Array(n);
      for (let t = 0; t < m; t++) { tmp[indices[t * 3]]++; tmp[indices[t * 3 + 1]]++; tmp[indices[t * 3 + 2]]++; }
      for (let i = 0; i < n; i++) off[i + 1] = off[i] + tmp[i];
      const list = new Int32Array(off[n]), cur = off.slice(0, n);
      for (let t = 0; t < m; t++) for (let k = 0; k < 3; k++) { const v = indices[t * 3 + k]; list[cur[v]++] = t; }
      return { off, list };
    })();
    const _tri = new THREE.Triangle(), _cp = new THREE.Vector3(), _nrm = new THREE.Vector3();
    function setTri(t) {
      const i = t * 3;
      _tri.a.set(positions[indices[i] * 3], positions[indices[i] * 3 + 1], positions[indices[i] * 3 + 2]);
      _tri.b.set(positions[indices[i + 1] * 3], positions[indices[i + 1] * 3 + 1], positions[indices[i + 1] * 3 + 2]);
      _tri.c.set(positions[indices[i + 2] * 3], positions[indices[i + 2] * 3 + 1], positions[indices[i + 2] * 3 + 2]);
    }
    /* 邻域投影：只在候选顶点（路径上的前后顶点）的邻接三角形里找最近面，
       避免在指缝、腋窝等相隔几毫米的两层表面之间来回跳。 */
    function projectNear(p, cand) {
      if (!cand || !cand.length) return null;
      let bt = -1, bqd = Infinity;
      for (let c = 0; c < cand.length; c++) {
        const v = cand[c];
        if (v < 0) continue;
        const list = (typeof v === 'number') ? null : null;
        for (let e = VT.off[v]; e < VT.off[v + 1]; e++) {
          const t = VT.list[e]; setTri(t);
          _tri.closestPointToPoint(p, _cp);
          const d = _cp.distanceToSquared(p);
          if (d < bqd) { bqd = d; bt = t; }
        }
      }
      if (bt < 0) return null;
      setTri(bt);
      _tri.closestPointToPoint(p, _cp);
      _nrm.copy(_tri.getNormal(new THREE.Vector3())).normalize();
      return { p: _cp.clone(), n: _nrm.clone(), d: Math.sqrt(bqd) };
    }
    function projectToSurface(p) {
      let best = -1, bd = Infinity;
      for (let i = 0; i < NV; i++) {
        const dx = positions[i * 3] - p.x, dy = positions[i * 3 + 1] - p.y, dz = positions[i * 3 + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) return null;
      let bt = -1, bqd = Infinity;
      for (let e = VT.off[best]; e < VT.off[best + 1]; e++) {
        const t = VT.list[e]; setTri(t);
        _tri.closestPointToPoint(p, _cp);
        const d = _cp.distanceToSquared(p);
        if (d < bqd) { bqd = d; bt = t; }
      }
      if (bt < 0) return null;
      setTri(bt);
      _tri.closestPointToPoint(p, _cp);
      _nrm.copy(_tri.getNormal(new THREE.Vector3())).normalize();
      return { p: _cp.clone(), n: _nrm.clone(), d: Math.sqrt(bqd) };
    }

    /* ── 循行线：相邻穴之间沿体表重新取点 ──
     * list: [{p:Vector3, n:Vector3, isVia?}]（已含途经点）
     * 返回 { pts:[Vector3], miss, geodFail } */
    function traceRoute(list, opts) {
      opts = opts || {};
      const RAISE = opts.raise !== undefined ? opts.raise : 0.0028;   /* 线心离皮高度（默认 2.8mm，细管可降到 ~1.5mm） */
      const CALM = opts.calm !== undefined ? opts.calm : 8;           /* 收尾低通次数（抹平贴体投影带回的波纹） */
      const out = [], cand = [], pins = []; let miss = 0, geodFail = 0;
      for (let i = 0; i < list.length - 1; i++) {
        const A = list[i], B = list[i + 1];
        const sol = GEOD.solveIdx(A.p, B.p);
        if (sol && sol.pts.length >= 2) {
          /* A* 端点是“最近顶点”，与穴位本身可能差近 2cm。把穴位接在路径两端再整体等距重采样，
           * 否则端点与相邻采样点之间没有中间点，那一小段会被拉成直线、离开皮肤。 */
          const path = sol.pts;
          const full = [A.p.clone()].concat(path, [B.p.clone()]);
          const fullIds = [sol.ids[0]].concat(sol.ids, [sol.ids[sol.ids.length - 1]]);
          const r = resamplePath(full, 0.0035);
          for (let k = 0; k < r.pts.length; k++) {
            if (i > 0 && k === 0) continue;
            out.push(r.pts[k]);
            cand.push(fullIds[Math.min(fullIds.length - 1, r.src[k])]);
            if (k === r.pts.length - 1 && i + 1 < list.length && !B.isVia) pins.push({ i: out.length - 1, p: B.p.clone(), n: B.n.clone() });
          }
          continue;
        }
        /* 测地线失败时才回退到方位锥 / 直线取点 */
        geodFail++;
        const d = A.p.distanceTo(B.p);
        const steps = Math.max(6, Math.ceil(d / 0.0035));
        for (let k = 0; k <= steps; k++) {
          if (i > 0 && k === 0) continue;
          const t = k / steps;
          const gp = A.p.clone().lerp(B.p, t);
          const gn = A.n.clone().lerp(B.n, t).normalize();
          let hit = null;
          if (A.c && B.c) {
            const c = A.c.clone().lerp(B.c, t);
            const dir = A.dir.clone().lerp(B.dir, t).normalize();
            hit = surfaceByDir(c, dir, Math.max(0.06, d * 0.6 + 0.025), 0.012);
          }
          if (!hit) hit = surfaceByDir(gp.clone().addScaledVector(gn, -0.014), gn, 0.055, 0.012);
          if (hit) { out.push(hit.p.clone().addScaledVector(hit.n, RAISE)); cand.push(null); }
          else { out.push(gp.clone().addScaledVector(gn, 0.001)); cand.push(null); miss++; }
        }
      }
      if (out.length > 4) {
        const first = out[0].clone(), last = out[out.length - 1].clone();
        const smooth = (passes, c, w) => {
          for (let pass = 0; pass < passes; pass++) {
            const b = out.map((v, i) => {
              if (i === 0 || i === out.length - 1) return v.clone();
              return v.clone().multiplyScalar(c).add(out[i - 1].clone().multiplyScalar(w)).add(out[i + 1].clone().multiplyScalar(w));
            });
            for (let i = 0; i < b.length; i++) out[i] = b[i];
          }
        };
        const projectAll = () => {
          for (let i = 1; i < out.length - 1; i++) {
            if (!cand[i]) continue;
            const q = projectNear(out[i], [cand[i - 1] || 0, cand[i], cand[i + 1] || 0]);
            if (q && q.d < 0.010) out[i].copy(q.p).addScaledVector(q.n, RAISE);
          }
        };
        /* 交替三轮：只平滑会离皮，只投影会抄下三角折痕 */
        for (let round = 0; round < 3; round++) { smooth(7, .4, .3); projectAll(); }
        out[0].copy(first); out[out.length - 1].copy(last);
        /* 穴位处：以穴位为中心、按 smoothstep 衰减的局部整体平移（不搬单点，避免折返打圈） */
        const snapPins = () => {
          for (const q of pins) {
            const target = q.p.clone().addScaledVector(q.n, RAISE);
            const delta = target.clone().sub(out[q.i]);
            if (delta.length() < 0.0004) continue;
            const R = 7;
            for (let k = -R; k <= R; k++) {
              const j = q.i + k;
              if (j < 0 || j >= out.length) continue;
              const t = 1 - Math.abs(k) / (R + 1);
              out[j].addScaledVector(delta, t * t * (3 - 2 * t));
            }
            out[q.i].copy(target);
          }
        };
        snapPins();
        smooth(6, .86, .07);
        projectAll();
        /* 收尾：低通稳压去掉贴体投影带回的高频起伏；低通会把弯折处拉进皮肤几毫米、
           也会把线拉离穴位，所以之后必须再「贴回体表 → 穴位复位 → 再贴回」各一次 */
        if (CALM > 0) {
          smooth(CALM, .4, .3);
          /* 贴回 → 穴位复位 交替两轮，最后轻平滑一次再贴回（抹掉复位留下的尖角） */
          for (let k = 0; k < 2; k++) { projectAll(); snapPins(); }
          projectAll();
          smooth(2, .86, .07);
          projectAll();
        }
      }
      const clean = [];
      for (const v of out) {
        if (!clean.length || clean[clean.length - 1].distanceTo(v) > 0.0009) clean.push(v);
      }
      if (clean.length > 2 && out.length && clean[clean.length - 1] !== out[out.length - 1]) clean.push(out[out.length - 1]);
      return { pts: clean.length > 3 ? clean : out, miss, geodFail };
    }

    /* 把坐标点映射到最近网格顶点索引（cand 用） */
    const _nearCache = new Map();
    function nearestIndex(p) {
      const key = (Math.round(p.x * 2000) + ',' + Math.round(p.y * 2000) + ',' + Math.round(p.z * 2000));
      let v = _nearCache.get(key);
      if (v !== undefined) return v;
      let best = 0, bd = Infinity;
      for (let i = 0; i < NV; i++) {
        const dx = positions[i * 3] - p.x, dy = positions[i * 3 + 1] - p.y, dz = positions[i * 3 + 2] - p.z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = i; }
      }
      _nearCache.set(key, best);
      return best;
    }

    /* 曲线 / 管道 */
    function curveOf(pts, closed) {
      const c = new THREE.CatmullRomCurve3(pts, !!closed, 'centripetal', 0.10);
      /* 弧长表加密：THREE 默认 200 等分，遇到穴位序列 180° 折返（如 BL30 白环俞→BL31 上髎）
         时 getPointAt 会整段跳过折返尖端，导致贴体管在折返处抄近道离穴最多 ~8mm；
         1200 等分后取样/成管都能回到折返点 3mm 内。 */
      c.arcLengthDivisions = 1200;
      c.updateArcLengths();
      return c;
    }
    function tubeOf(curve, radius, opt) {
      opt = opt || {};
      const len = curve.getLength();
      const segs = clamp(Math.round(len / (opt.step || 0.0042)), opt.min || 48, opt.max || 1600);
      return new THREE.TubeGeometry(curve, segs, radius, opt.radial || 8, !!opt.closed);
    }

    /* 把 {p,n} 列表按 side 镜像并补上 c/dir（可选，方位锥回退用） */
    function sidePts(list, side) {
      return list.map(o => {
        const p = o.p.clone(); if (side < 0) p.x = -p.x;
        const n = o.n.clone(); if (side < 0) n.x = -n.x;
        const r = { p, n, isVia: !!o.isVia };
        if (o.c) { r.c = o.c.clone(); r.dir = o.dir.clone(); if (side < 0) { r.c.x = -r.c.x; r.dir.x = -r.dir.x; } }
        return r;
      });
    }

    return { NV, positions, indices, posA, nrmA, surfaceByDir, nearestVertex, nearestIndex, GEOD, resamplePath,
             projectNear, projectToSurface, traceRoute, curveOf, tubeOf, sidePts, VT };
  }

  window.MeridianTube = { create };
})();
