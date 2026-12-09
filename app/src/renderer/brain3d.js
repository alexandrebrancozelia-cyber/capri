// The atlas is the notes. Each note is a sphere. Each wikilink is a fiber.
// Nothing is a pre-built brain mesh. New notes join the same cloud and the links pull them in.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Brain3D = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function brain3d() {
  const KIND_COLOR = {
    capri: [1.0, 0.31, 0.85],
    person: [0.24, 0.94, 1.0],
    memory: [0.84, 0.64, 1.0],
    day: [1.0, 0.71, 0.37],
    note: [0.96, 0.91, 1.0],
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function hash(text) {
    let h = 2166136261;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function sphereMesh(stacks, slices) {
    const positions = [];
    const normals = [];
    const indices = [];
    for (let i = 0; i <= stacks; i++) {
      const phi = (i / stacks) * Math.PI;
      const y = Math.cos(phi);
      const ring = Math.sin(phi);
      for (let j = 0; j <= slices; j++) {
        const theta = (j / slices) * Math.PI * 2;
        const x = ring * Math.cos(theta);
        const z = ring * Math.sin(theta);
        positions.push(x, y, z);
        normals.push(x, y, z);
      }
    }
    const columns = slices + 1;
    for (let i = 0; i < stacks; i++) {
      for (let j = 0; j < slices; j++) {
        const a = i * columns + j;
        const b = a + 1;
        const c = a + columns;
        const d = c + 1;
        if (i !== 0) indices.push(a, c, b);
        if (i !== stacks - 1) indices.push(b, c, d);
      }
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      indices: new Uint16Array(indices),
    };
  }

  // Live layout. Positions belong to note ids, so a new note is a new sphere
  // and the ones already there stay where the links left them.
  function createAtlas() {
    const bodies = new Map();
    let links = [];

    function spawn(id, index, count) {
      for (const link of links) {
        const otherId = link.a === id ? link.b : (link.b === id ? link.a : '');
        const other = otherId && bodies.get(otherId);
        if (!other) continue;
        const spin = (hash(id) % 6283) / 1000;
        return {
          x: other.x + Math.cos(spin) * 0.42,
          y: other.y + Math.sin(spin * 1.3) * 0.28,
          z: other.z + Math.sin(spin) * 0.42,
        };
      }
      const spread = Math.max(1, count - 1);
      const y = count <= 1 ? 0 : 1 - (index / spread) * 2;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = index * 2.399963;
      return {
        x: Math.cos(theta) * ring * 0.55,
        y: y * 0.55,
        z: Math.sin(theta) * ring * 0.55,
      };
    }

    function sync(nodes, edges) {
      links = (edges || []).filter((edge) => edge && edge.a && edge.b && edge.a !== edge.b);
      const keep = new Set();
      nodes.forEach((node, index) => {
        if (!node || !node.id) return;
        keep.add(node.id);
        const prev = bodies.get(node.id);
        if (prev) {
          prev.title = node.title;
          prev.kind = node.kind;
          prev.degree = node.degree || 0;
          prev.path = node.path || '';
          return;
        }
        const at = spawn(node.id, index, nodes.length);
        bodies.set(node.id, {
          id: node.id,
          title: node.title,
          kind: node.kind,
          degree: node.degree || 0,
          path: node.path || '',
          x: at.x,
          y: at.y,
          z: at.z,
          vx: 0,
          vy: 0,
          vz: 0,
          born: Date.now(),
        });
      });
      for (const id of bodies.keys()) {
        if (!keep.has(id)) bodies.delete(id);
      }
    }

    function step() {
      const list = [...bodies.values()];
      const count = list.length;
      if (count < 2) return;
      const repel = 0.02;
      const spring = 0.02;
      const rest = count < 8 ? 0.85 : 0.62;
      const center = 0.008;
      const cells = count > 180;
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const a = list[i];
          const b = list[j];
          let dx = a.x - b.x;
          let dy = a.y - b.y;
          let dz = a.z - b.z;
          let dist2 = dx * dx + dy * dy + dz * dz;
          if (cells && dist2 > 1.8) continue;
          if (dist2 < 0.0004) {
            dx = 0.02;
            dy = 0;
            dz = 0;
            dist2 = 0.0004;
          }
          const dist = Math.sqrt(dist2);
          const push = Math.min(0.28, repel / dist2);
          const ux = dx / dist;
          const uy = dy / dist;
          const uz = dz / dist;
          a.vx += ux * push;
          a.vy += uy * push;
          a.vz += uz * push;
          b.vx -= ux * push;
          b.vy -= uy * push;
          b.vz -= uz * push;
        }
      }
      for (const link of links) {
        const a = bodies.get(link.a);
        const b = bodies.get(link.b);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz) || 0.001;
        const pull = (dist - rest) * spring;
        const ux = dx / dist;
        const uy = dy / dist;
        const uz = dz / dist;
        a.vx += ux * pull;
        a.vy += uy * pull;
        a.vz += uz * pull;
        b.vx -= ux * pull;
        b.vy -= uy * pull;
        b.vz -= uz * pull;
      }
      for (const node of list) {
        node.vx -= node.x * center;
        node.vy -= node.y * center;
        node.vz -= node.z * center;
        node.vx *= 0.76;
        node.vy *= 0.76;
        node.vz *= 0.76;
        const speed = Math.hypot(node.vx, node.vy, node.vz);
        if (speed > 0.09) {
          const scale = 0.09 / speed;
          node.vx *= scale;
          node.vy *= scale;
          node.vz *= scale;
        }
        node.x += node.vx;
        node.y += node.vy;
        node.z += node.vz;
      }
    }

    return {
      sync,
      step,
      nodes: () => [...bodies.values()],
      links: () => links,
    };
  }

  function radiusOf(node, now) {
    const target = 0.075 + Math.min(0.1, (node.degree || 0) * 0.018);
    const grow = clamp((now - (node.born || now)) / 700, 0, 1);
    return target * (0.2 + 0.8 * grow);
  }

  function fibers(nodes, links) {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const parts = [];
    const now = Date.now();
    for (const link of links) {
      const a = byId.get(link.a);
      const b = byId.get(link.b);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 0.001;
      const ra = radiusOf(a, now) * 1.05;
      const rb = radiusOf(b, now) * 1.05;
      const ax = a.x + (dx / dist) * Math.min(ra, dist * 0.45);
      const ay = a.y + (dy / dist) * Math.min(ra, dist * 0.45);
      const az = a.z + (dz / dist) * Math.min(ra, dist * 0.45);
      const bx = b.x - (dx / dist) * Math.min(rb, dist * 0.45);
      const by = b.y - (dy / dist) * Math.min(rb, dist * 0.45);
      const bz = b.z - (dz / dist) * Math.min(rb, dist * 0.45);
      let px = -dz;
      let py = 0;
      let pz = dx;
      const plen = Math.hypot(px, py, pz);
      if (plen < 0.001) {
        px = 0;
        py = -dz;
        pz = dy;
      } else {
        px /= plen;
        pz /= plen;
      }
      const bend = Math.min(0.28, dist * 0.22);
      const side = (hash(`${link.a}>${link.b}`) % 2 === 0 ? 1 : -1);
      const cx = (ax + bx) / 2 + px * bend * side;
      const cy = (ay + by) / 2 + 0.04;
      const cz = (az + bz) / 2 + pz * bend * side;
      const colorA = KIND_COLOR[a.kind] || KIND_COLOR.note;
      const colorB = KIND_COLOR[b.kind] || KIND_COLOR.note;
      const steps = 8;
      let lx = ax;
      let ly = ay;
      let lz = az;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        const x = u * u * ax + 2 * u * t * cx + t * t * bx;
        const y = u * u * ay + 2 * u * t * cy + t * t * by;
        const z = u * u * az + 2 * u * t * cz + t * t * bz;
        const c0 = (i - 1) / steps;
        const c1 = t;
        parts.push(
          lx, ly, lz, colorA[0] * (1 - c0) + colorB[0] * c0, colorA[1] * (1 - c0) + colorB[1] * c0, colorA[2] * (1 - c0) + colorB[2] * c0,
          x, y, z, colorA[0] * (1 - c1) + colorB[0] * c1, colorA[1] * (1 - c1) + colorB[1] * c1, colorA[2] * (1 - c1) + colorB[2] * c1,
        );
        lx = x;
        ly = y;
        lz = z;
      }
    }
    return new Float32Array(parts);
  }

  function mat4Multiply(a, b) {
    const out = new Array(16);
    for (let col = 0; col < 4; col++) {
      for (let row = 0; row < 4; row++) {
        out[col * 4 + row] = a[row] * b[col * 4]
          + a[4 + row] * b[col * 4 + 1]
          + a[8 + row] * b[col * 4 + 2]
          + a[12 + row] * b[col * 4 + 3];
      }
    }
    return out;
  }

  function mat4Perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return [
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, (2 * far * near) * nf, 0,
    ];
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len;
    xy /= len;
    xz /= len;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    return [
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ];
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(log || 'shader');
    }
    return shader;
  }

  function program(gl, vertex, fragment) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'link');
    }
    return prog;
  }

  const SPHERE_VS = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    uniform mat4 uMvp;
    uniform mat3 uNormal;
    uniform vec3 uOffset;
    uniform float uRadius;
    varying vec3 vNormal;
    varying vec3 vPos;
    void main() {
      vec3 pos = aPos * uRadius + uOffset;
      vPos = pos;
      vNormal = normalize(uNormal * aNormal);
      gl_Position = uMvp * vec4(pos, 1.0);
    }
  `;

  const SPHERE_FS = `
    precision mediump float;
    varying vec3 vNormal;
    varying vec3 vPos;
    uniform vec3 uColor;
    uniform vec3 uLight;
    uniform vec3 uEye;
    void main() {
      vec3 n = normalize(vNormal);
      vec3 light = normalize(uLight);
      vec3 eye = normalize(uEye - vPos);
      float wrap = clamp(dot(n, light) * 0.6 + 0.4, 0.0, 1.0);
      float spec = pow(max(dot(reflect(-light, n), eye), 0.0), 28.0);
      float rim = pow(1.0 - max(dot(n, eye), 0.0), 2.0);
      vec3 color = uColor * (0.22 + wrap * 0.85) + vec3(1.0) * spec * 0.35 + uColor * rim * 0.45;
      gl_FragColor = vec4(color, 1.0);
    }
  `;

  const LINE_VS = `
    attribute vec3 aPos;
    attribute vec3 aColor;
    uniform mat4 uMvp;
    varying vec3 vColor;
    void main() {
      vColor = aColor;
      gl_Position = uMvp * vec4(aPos, 1.0);
    }
  `;

  const LINE_FS = `
    precision mediump float;
    varying vec3 vColor;
    void main() {
      gl_FragColor = vec4(vColor, 0.62);
    }
  `;

  function attachViewer(canvas, options) {
    const opts = options || {};
    const interactive = opts.interactive !== false;
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('webgl');
    const sphere = sphereMesh(9, 14);
    const spheres = program(gl, SPHERE_VS, SPHERE_FS);
    const lines = program(gl, LINE_VS, LINE_FS);
    const sphereBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sphereBuffer);
    const interleaved = new Float32Array(sphere.positions.length * 2);
    for (let i = 0; i < sphere.positions.length; i += 3) {
      const o = i * 2;
      interleaved[o] = sphere.positions[i];
      interleaved[o + 1] = sphere.positions[i + 1];
      interleaved[o + 2] = sphere.positions[i + 2];
      interleaved[o + 3] = sphere.normals[i];
      interleaved[o + 4] = sphere.normals[i + 1];
      interleaved[o + 5] = sphere.normals[i + 2];
    }
    gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sphere.indices, gl.STATIC_DRAW);
    const lineBuffer = gl.createBuffer();

    const atlas = createAtlas();
    let yaw = 0.6;
    let pitch = 0.35;
    let dist = 3.1;
    let userDist = false;
    let drag = null;
    let alive = true;
    let sig = '';
    let hoverNode = null;

    const overlay = document.createElement('canvas');
    overlay.className = 'brain-labels';
    canvas.insertAdjacentElement('afterend', overlay);
    const octx = overlay.getContext('2d');

    function bindAttrib(prog, buffer, spec) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const item of spec.items) {
        const loc = gl.getAttribLocation(prog, item.name);
        if (loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, item.size, gl.FLOAT, false, spec.stride, item.offset);
      }
    }

    function disableAttribs() {
      const max = gl.getParameter(gl.MAX_VERTEX_ATTRIBS);
      for (let i = 0; i < max; i++) gl.disableVertexAttribArray(i);
    }

    function eyeOf() {
      const cp = Math.cos(pitch);
      return [Math.sin(yaw) * cp * dist, Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist];
    }

    function matrices() {
      const aspect = Math.max(0.2, canvas.width / Math.max(1, canvas.height));
      const eye = eyeOf();
      const view = mat4LookAt(eye, [0, 0, 0], [0, 1, 0]);
      const proj = mat4Perspective(0.7, aspect, 0.05, 40);
      return {
        mvp: mat4Multiply(proj, view),
        normal: [view[0], view[1], view[2], view[4], view[5], view[6], view[8], view[9], view[10]],
        eye,
      };
    }

    function project(node, mvp) {
      const clipX = mvp[0] * node.x + mvp[4] * node.y + mvp[8] * node.z + mvp[12];
      const clipY = mvp[1] * node.x + mvp[5] * node.y + mvp[9] * node.z + mvp[13];
      const clipW = mvp[3] * node.x + mvp[7] * node.y + mvp[11] * node.z + mvp[15];
      if (clipW <= 0.05) return null;
      return {
        x: (clipX / clipW * 0.5 + 0.5) * overlay.clientWidth,
        y: (1 - (clipY / clipW * 0.5 + 0.5)) * overlay.clientHeight,
      };
    }

    function fit() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const pw = Math.floor(width * dpr);
      const ph = Math.floor(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      overlay.style.position = 'absolute';
      overlay.style.left = `${canvas.offsetLeft}px`;
      overlay.style.top = `${canvas.offsetTop}px`;
      overlay.style.width = `${width}px`;
      overlay.style.height = `${height}px`;
      overlay.style.pointerEvents = 'none';
      overlay.style.zIndex = '4';
      const ow = Math.floor(width * dpr);
      const oh = Math.floor(height * dpr);
      if (overlay.width !== ow || overlay.height !== oh) {
        overlay.width = ow;
        overlay.height = oh;
      }
    }

    function visible() {
      if (!alive || canvas.hidden) return false;
      const style = window.getComputedStyle(canvas);
      return style.display !== 'none' && canvas.clientWidth >= 30 && canvas.clientHeight >= 30;
    }

    function drawLabels(mvp, nodes) {
      const dpr = overlay.width / Math.max(1, overlay.clientWidth);
      octx.setTransform(dpr, 0, 0, dpr, 0, 0);
      octx.clearRect(0, 0, overlay.clientWidth, overlay.clientHeight);
      const caption = typeof opts.caption === 'function' ? opts.caption() : (opts.caption || 'Cérebro');
      octx.font = '12px Segoe UI, sans-serif';
      octx.fillStyle = 'rgba(185, 163, 201, 0.92)';
      octx.fillText(caption, 10, 18);
      if (!nodes.length) {
        octx.fillStyle = 'rgba(246, 233, 255, 0.75)';
        octx.fillText('sem notas ainda', 10, 36);
        return;
      }
      const placed = [];
      const ranked = [...nodes].sort((a, b) => (b.degree || 0) - (a.degree || 0));
      const limit = overlay.clientWidth < 220 ? 6 : 24;
      let shown = 0;
      for (const node of ranked) {
        if (shown >= limit && node !== hoverNode) continue;
        const at = project(node, mvp);
        if (!at) continue;
        const title = String(node.title || node.id || '').slice(0, 22);
        const box = { x: at.x + 8, y: at.y - 8, w: title.length * 6.4 };
        if (placed.some((other) => Math.abs(other.x - box.x) < box.w && Math.abs(other.y - box.y) < 14)) continue;
        placed.push(box);
        octx.fillStyle = node === hoverNode ? '#ffffff' : 'rgba(246, 233, 255, 0.9)';
        octx.fillText(title, box.x, box.y);
        shown += 1;
      }
    }

    function pick(event, nodes) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const { mvp } = matrices();
      let best = null;
      let bestDist = 22;
      for (const node of nodes) {
        const at = project(node, mvp);
        if (!at) continue;
        const distPx = Math.hypot(at.x - x, at.y - y);
        if (distPx < bestDist) {
          best = node;
          bestDist = distPx;
        }
      }
      return best;
    }

    function frameCloud(nodes) {
      if (userDist || !nodes.length) return;
      let reach = 0.35;
      const now = Date.now();
      for (const node of nodes) {
        reach = Math.max(reach, Math.hypot(node.x, node.y, node.z) + radiusOf(node, now));
      }
      const target = clamp(reach * 2.7 + 0.45, 1.7, 10);
      dist += (target - dist) * 0.04;
    }

    function draw() {
      if (!alive) return;
      if (!visible()) {
        overlay.hidden = true;
        requestAnimationFrame(draw);
        return;
      }
      overlay.hidden = false;
      atlas.step();
      if (!drag) yaw += 0.0035;
      fit();
      const nodes = atlas.nodes();
      frameCloud(nodes);
      const { mvp, normal, eye } = matrices();
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.027, 0.012, 0.047, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.lineWidth(1);

      const fiber = fibers(nodes, atlas.links());
      if (fiber.length) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.useProgram(lines);
        gl.uniformMatrix4fv(gl.getUniformLocation(lines, 'uMvp'), false, mvp);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, fiber, gl.DYNAMIC_DRAW);
        disableAttribs();
        bindAttrib(lines, lineBuffer, {
          stride: 24,
          items: [
            { name: 'aPos', size: 3, offset: 0 },
            { name: 'aColor', size: 3, offset: 12 },
          ],
        });
        gl.drawArrays(gl.LINES, 0, fiber.length / 6);
      }

      gl.disable(gl.BLEND);
      gl.useProgram(spheres);
      gl.uniformMatrix4fv(gl.getUniformLocation(spheres, 'uMvp'), false, mvp);
      gl.uniformMatrix3fv(gl.getUniformLocation(spheres, 'uNormal'), false, normal);
      gl.uniform3f(gl.getUniformLocation(spheres, 'uLight'), 0.4, 0.85, 0.5);
      gl.uniform3f(gl.getUniformLocation(spheres, 'uEye'), eye[0], eye[1], eye[2]);
      disableAttribs();
      bindAttrib(spheres, sphereBuffer, {
        stride: 24,
        items: [
          { name: 'aPos', size: 3, offset: 0 },
          { name: 'aNormal', size: 3, offset: 12 },
        ],
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      const now = Date.now();
      for (const node of nodes) {
        const color = KIND_COLOR[node.kind] || KIND_COLOR.note;
        gl.uniform3f(gl.getUniformLocation(spheres, 'uOffset'), node.x, node.y, node.z);
        gl.uniform1f(gl.getUniformLocation(spheres, 'uRadius'), radiusOf(node, now));
        gl.uniform3f(gl.getUniformLocation(spheres, 'uColor'), color[0], color[1], color[2]);
        gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);
      }

      drawLabels(mvp, nodes);
      requestAnimationFrame(draw);
    }

    function setGraph(payload) {
      const nodes = Array.isArray(payload?.nodes) ? payload.nodes : [];
      const edges = Array.isArray(payload?.edges) ? payload.edges : [];
      const next = `${nodes.map((node) => `${node.id}:${node.kind}:${node.title}:${node.degree}`).join('|')}|${edges.map((edge) => `${edge.a}>${edge.b}`).join('|')}`;
      if (next === sig) return;
      const had = atlas.nodes().length;
      sig = next;
      atlas.sync(nodes, edges);
      const settle = had ? 24 : 90;
      for (let i = 0; i < settle; i++) atlas.step();
    }

    if (interactive) {
      canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', (event) => {
        drag = { x: event.clientX, y: event.clientY, yaw, pitch };
        if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
      });
      canvas.addEventListener('pointermove', (event) => {
        hoverNode = pick(event, atlas.nodes());
        if (!drag) return;
        yaw = drag.yaw + (event.clientX - drag.x) * 0.008;
        pitch = clamp(drag.pitch + (event.clientY - drag.y) * 0.008, -0.7, 1.15);
      });
      canvas.addEventListener('pointerup', (event) => {
        const moved = drag ? Math.hypot(event.clientX - drag.x, event.clientY - drag.y) : 0;
        drag = null;
        if (moved < 5 && typeof opts.onPick === 'function') {
          const hit = pick(event, atlas.nodes());
          if (hit) opts.onPick(hit);
        }
      });
      canvas.addEventListener('pointerleave', () => {
        hoverNode = null;
      });
      canvas.addEventListener('wheel', (event) => {
        event.preventDefault();
        userDist = true;
        dist = clamp(dist * (event.deltaY > 0 ? 1.08 : 0.92), 1.15, 14);
      }, { passive: false });
    }

    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(() => fit()).observe(canvas.parentElement || canvas);
    }

    requestAnimationFrame(draw);
    return {
      setGraph,
      destroy() {
        alive = false;
        overlay.remove();
      },
    };
  }

  return { createAtlas, sphereMesh, fibers, attachViewer, KIND_COLOR, hash };
});
