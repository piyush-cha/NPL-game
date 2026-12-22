import * as T from "three";
import { roofs } from "./rules";

const tau = Math.PI * 2;

function createWeatheredTerraceTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  // Realistic weathered Indian cement terrace base
  ctx.fillStyle = "#b5aca0";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete mottling and dust patches
  for (let i = 0; i < 650; i++) {
    const x = (i * 197) % 512;
    const y = (i * 313) % 512;
    const r = 6 + (i % 24);
    const shade = (i % 3 === 0 ? 1 : -1) * (6 + (i % 10));
    ctx.fillStyle = `rgba(${170 + shade}, ${162 + shade}, ${150 + shade}, 0.14)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }

  // Expansion joints (realistic concrete slab grid)
  ctx.strokeStyle = "rgba(88, 82, 74, 0.32)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Fine hairline concrete cracks
  ctx.strokeStyle = "rgba(70, 65, 58, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(80, 120);
  ctx.lineTo(118, 134);
  ctx.lineTo(148, 128);
  ctx.lineTo(175, 162);
  ctx.moveTo(310, 340);
  ctx.lineTo(355, 360);
  ctx.lineTo(390, 348);
  ctx.stroke();

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

function createNagpurFacadeTexture(baseHex, trimHex, isBrick = false) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  if (isBrick) {
    // Exposed Nagpur red-brown brickwork
    for (let y = 0; y < 512; y += 16) {
      const offset = (y / 16) % 2 === 0 ? 0 : 16;
      for (let x = -16; x < 512; x += 32) {
        const v = ((x * 3 + y * 7) % 19) - 9;
        ctx.fillStyle = `rgb(${132 + v}, ${88 + Math.round(v * 0.6)}, ${72 + Math.round(v * 0.5)})`;
        ctx.fillRect(x + offset + 1, y + 1, 30, 14);
      }
    }
    // Mortar haze
    ctx.fillStyle = "rgba(180, 168, 152, 0.16)";
    ctx.fillRect(0, 0, 512, 512);
  } else {
    // Realistic weathered plaster grime streaks from rainwater/monsoon
    for (let i = 0; i < 65; i++) {
      const x = (i * 53) % 512;
      const w = 10 + (i % 26);
      const h = 40 + (i % 140);
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "rgba(62, 56, 48, 0.18)");
      grad.addColorStop(1, "rgba(62, 56, 48, 0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, w, h);
    }
  }

  // Residential floors with concrete chajjas, shuttered windows, balconies, and grime bands
  // (No rolling shop shutters inside the vertically repeating texture so upper floors look authentic.)
  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    // Floor slab ledge
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, y, 512, 12);
    ctx.fillStyle = "rgba(50, 44, 38, 0.25)";
    ctx.fillRect(0, y + 12, 512, 5);

    for (let col = 0; col < 4; col++) {
      const x = col * 128 + 24;
      // Dark interior window opening
      ctx.fillStyle = "#2b3036";
      ctx.fillRect(x, y + 38, 72, 56);
      // Muted glass reflection + steel mullions
      ctx.fillStyle = "#48525c";
      ctx.fillRect(x + 4, y + 42, 30, 48);
      ctx.fillStyle = "#3a434d";
      ctx.fillRect(x + 38, y + 42, 30, 48);
      ctx.fillStyle = "#6c6760";
      ctx.fillRect(x + 34, y + 38, 4, 56);
      // Concrete sunshade chajja above window
      ctx.fillStyle = trimHex;
      ctx.fillRect(x - 8, y + 29, 88, 10);
      ctx.fillStyle = "rgba(40,36,30,0.28)";
      ctx.fillRect(x - 8, y + 39, 88, 4);
      // Iron safety grill bars
      ctx.strokeStyle = "rgba(42, 42, 45, 0.55)";
      ctx.lineWidth = 2;
      for (let gx = x + 14; gx < x + 70; gx += 14) {
        ctx.beginPath();
        ctx.moveTo(gx, y + 38);
        ctx.lineTo(gx, y + 94);
        ctx.stroke();
      }
      // Subtle balcony railing on alternate bays
      if (col % 2 === 1) {
        ctx.fillStyle = "rgba(130, 122, 112, 0.85)";
        ctx.fillRect(x - 14, y + 74, 100, 48);
        ctx.fillStyle = "rgba(55, 50, 45, 0.55)";
        for (let rx = x - 8; rx < x + 82; rx += 10) {
          ctx.fillRect(rx, y + 78, 3, 40);
        }
      }
    }
  }

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(0.085, 0.085);
  return tex;
}

function createRoadTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  // Dusty warm-grey Indian asphalt
  ctx.fillStyle = "#6e6b66";
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1200; i++) {
    const x = (i * 131) % 512;
    const y = (i * 271) % 512;
    const s = 10 + (i % 16);
    const v = 98 + (i % 24);
    ctx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 6}, 0.2)`;
    ctx.fillRect(x, y, s, 4);
  }
  // Dust accumulation along shoulders
  const leftDust = ctx.createLinearGradient(0, 0, 90, 0);
  leftDust.addColorStop(0, "rgba(164, 148, 124, 0.65)");
  leftDust.addColorStop(1, "rgba(164, 148, 124, 0)");
  ctx.fillStyle = leftDust;
  ctx.fillRect(0, 0, 90, 512);

  const rightDust = ctx.createLinearGradient(512, 0, 422, 0);
  rightDust.addColorStop(0, "rgba(164, 148, 124, 0.65)");
  rightDust.addColorStop(1, "rgba(164, 148, 124, 0)");
  ctx.fillStyle = rightDust;
  ctx.fillRect(422, 0, 90, 512);

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  return tex;
}

export function district(scene, data, level, place, festival) {
  let seed = 414 + place * 1287;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (a) => a[Math.floor(rand() * a.length)];

  const disposableTextures = [];
  const disposableMaterials = [];
  const disposableGeometries = [];
  const matCache = new Map();
  const getLambert = (hex) => {
    let m = matCache.get(hex);
    if (!m) {
      m = new T.MeshLambertMaterial({ color: hex });
      matCache.set(hex, m);
      disposableMaterials.push(m);
    }
    return m;
  };
  const terraceTex = createWeatheredTerraceTexture();
  const roadTex = createRoadTexture();
  const facadePalette = [
    ["#bfb09e", "#9d9284", false], // faded peach-beige concrete
    ["#c6b599", "#a39682", false], // dusty cream / pale ochre
    ["#966654", "#8a7e72", true],  // exposed brick residential
    ["#a7a49e", "#82807b", false], // raw grey cement plaster
    ["#cbb893", "#a2957d", false], // muted yellow apartment
    ["#b3a399", "#8e8279", false], // weathered taupe-pink
  ].map(([b, tr, brick]) => {
    const t = createNagpurFacadeTexture(b, tr, brick);
    disposableTextures.push(t);
    const m = new T.MeshLambertMaterial({ map: t });
    disposableMaterials.push(m);
    return m;
  });
  const sharedRoadMat = new T.MeshLambertMaterial({ map: roadTex });
  const sharedTerraceMat = new T.MeshStandardMaterial({
    map: terraceTex,
    roughness: 0.94,
    metalness: 0.02,
  });
  disposableTextures.push(terraceTex, roadTex);
  disposableMaterials.push(sharedRoadMat, sharedTerraceMat);

  const cube = new T.BoxGeometry();
  const tube = new T.CylinderGeometry(0.5, 0.5, 1, 10);
  const ball = new T.IcosahedronGeometry(0.5, 1);
  const flag = new T.ConeGeometry(0.5, 1, 3);
  const flagPlane = new T.PlaneGeometry(1.05, 0.56);
  disposableGeometries.push(cube, tube, ball, flag, flagPlane);
  const batches = new Map();
  const roadMatrices = [];
  const tmp = new T.Object3D();

  function add(g, x, y, z, w, h, d, c, rz = 0, ry = 0, rx = 0) {
    tmp.position.set(x, y, z);
    tmp.scale.set(w, h, d);
    tmp.rotation.set(rx, ry, rz, "YXZ");
    tmp.updateMatrix();
    if (!batches.has(g)) batches.set(g, []);
    batches.get(g).push([tmp.matrix.clone(), new T.Color(c)]);
  }

  const box = (...v) => add(cube, ...v);
  const cyl = (...v) => add(tube, ...v);
  const orb = (...v) => add(ball, ...v);

  // Authentic weathered Nagpur building hues (matches Great Nag Rd Street View reference)
  const concrete = [
    "#c2b29e",
    "#b8a894",
    "#c9b796",
    "#9c9a95",
    "#b0a496",
    "#9a725e",
    "#bfa98a",
    "#a8a196",
    "#cfc2ad",
    "#8e8a84",
  ];
  const mutedAccent = ["#d8432e", "#e08b22", "#1e7c7d", "#c79a26", "#2a699e"];

  // Realistic Indian hazy afternoon sunlight (bright, grounded, natural — NOT neon)
  const hemi = new T.HemisphereLight(0xdce2e8, 0x8f8273, 1.38);
  scene.add(hemi);

  const sun = new T.DirectionalLight(0xfff1dc, 1.85);
  sun.position.set(-48, 56, -34);
  scene.add(sun);
  sun.castShadow = !!level;
  Object.assign(sun.shadow.camera, {
    left: -34,
    right: 34,
    top: 34,
    bottom: -34,
    near: 1,
    far: 140,
  });
  sun.shadow.mapSize.setScalar(level === 2 ? 1024 : 512);
  sun.shadow.normalBias = 0.035;

  const fillLight = new T.DirectionalLight(0xbcc6d1, 0.42);
  fillLight.position.set(36, 26, 32);
  scene.add(fillLight);

  // Dusty hazy Nagpur afternoon atmosphere matching the uploaded Street View reference
  scene.background = new T.Color(0xc9cdd2);
  scene.fog = new T.FogExp2(0xd0cdc7, 0.0046);

  // Authentic hazy pale-blue-grey Nagpur sky shader with subtle wispy high clouds & soft sun glare
  const skyUniforms = { uTime: { value: 0 } };
  const sky = new T.Mesh(
    new T.SphereGeometry(540, 32, 24),
    new T.ShaderMaterial({
      uniforms: skyUniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vDir;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        void main() {
          vec3 n = normalize(vDir);
          float h = max(n.y, 0.0);

          // Real Nagpur winter-afternoon sky: dusty warm-grey horizon → pale hazy blue zenith
          vec3 horizon = vec3(0.84, 0.82, 0.78);
          vec3 lowerHaze = vec3(0.76, 0.78, 0.81);
          vec3 midSky = vec3(0.62, 0.69, 0.78);
          vec3 zenith = vec3(0.45, 0.56, 0.71);

          vec3 col = mix(horizon, lowerHaze, smoothstep(0.0, 0.14, h));
          col = mix(col, midSky, smoothstep(0.10, 0.45, h));
          col = mix(col, zenith, smoothstep(0.38, 0.95, h));

          // Subtle wispy hazy cloud veil (realistic, not puffy cartoon blobs)
          if (n.y > 0.03) {
            vec2 uv = n.xz / (n.y + 0.22) * 1.65 + vec2(uTime * 0.008, uTime * 0.003);
            float cl = noise(uv) * 0.58 + noise(uv * 2.4) * 0.28 + noise(uv * 4.8) * 0.14;
            float mask = smoothstep(0.48, 0.84, cl) * smoothstep(0.03, 0.22, n.y) * (1.0 - smoothstep(0.65, 0.98, n.y));
            vec3 cloudCol = mix(vec3(0.88, 0.87, 0.84), vec3(0.93, 0.93, 0.92), smoothstep(0.15, 0.6, h));
            col = mix(col, cloudCol, mask * 0.42);
          }

          // Diffused warm solar glow through winter dust haze
          vec3 sunDir = normalize(vec3(-0.62, 0.42, -0.66));
          float d = distance(n, sunDir);
          col += vec3(0.98, 0.92, 0.82) * (0.045 / max(0.055, d) + smoothstep(0.055, 0.035, d) * 0.45);

          // Ground bounce below horizon
          if (n.y < 0.0) {
            col = mix(horizon, vec3(0.63, 0.58, 0.51), smoothstep(0.0, -0.22, n.y));
          }

          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  scene.add(sky);

  // Dusty sandy-brown Indian urban ground plane
  box(0, -0.2, 0, 920, 0.3, 920, "#9c8f7a");

  function tank(x, y, z) {
    // Mix of realistic black and off-white Sintex tanks on brick plinths
    const isWhite = rand() < 0.45;
    const bodyCol = isWhite ? "#dad7d0" : "#272b30";
    const ribCol = isWhite ? "#c4c0b8" : "#383d44";
    for (const sx of [-0.55, 0.55])
      for (const sz of [-0.55, 0.55])
        box(x + sx, y + 0.18, z + sz, 0.16, 0.36, 0.16, "#70665c");
    cyl(x, y + 1.2, z, 1.62, 1.85, 1.62, bodyCol);
    for (let j = 0; j < 5; j++)
      cyl(x, y + 0.55 + j * 0.3, z, 1.7, 0.07, 1.7, ribCol);
    cyl(x, y + 2.18, z, 0.92, 0.14, 0.92, isWhite ? "#b5b2aa" : "#1c1f24");
  }

  function dishAntenna(x, y, z, ry = 0) {
    cyl(x, y + 0.45, z, 0.05, 0.9, 0.05, "#606469");
    cyl(x + 0.08, y + 0.95, z, 0.82, 0.09, 0.82, "#d8d8d6", 0.65, ry, 0.45);
    cyl(x + 0.18, y + 1.12, z, 0.05, 0.36, 0.05, "#3a3e42", -0.4, ry, 0.25);
  }

  function acUnit(x, y, z, ry = 0) {
    box(x, y + 0.35, z, 0.78, 0.55, 0.34, "#d2cec6", 0, ry);
    cyl(x - 0.14, y + 0.35, z - 0.18, 0.36, 0.04, 0.36, "#3b3f45", 0, ry, Math.PI / 2);
  }

  function solarPanel(x, y, z, ry = 0) {
    box(x, y + 0.55, z, 2.2, 0.07, 1.32, "#1c334f", 0, ry, -0.34);
    box(x, y + 0.57, z, 2.26, 0.04, 1.38, "#aeb5bd", 0, ry, -0.34);
    box(x, y + 0.25, z, 0.1, 0.5, 0.1, "#5c6066", 0, ry);
  }

  function tree(x, y, z, h) {
    // Muted dusty neem/peepal green foliage matching Indian dry winter
    cyl(x, y + h / 2, z, h * 0.07, h, h * 0.07, "#5e4c3d");
    for (let a = 0; a < 4; a++)
      orb(
        x + Math.cos(a * 2) * h * 0.22,
        y + h * (0.85 + rand() * 0.22),
        z + Math.sin(a * 2) * h * 0.22,
        h * 0.65,
        h * 0.76,
        h * 0.65,
        pick(["#4f663c", "#5d7343", "#43593a", "#667847"]),
      );
  }

  function bunting(x, y, z, len) {
    box(x, y, z, len, 0.025, 0.025, "#3a322d");
    for (let i = 0; i < len; i++)
      add(
        flag,
        x - len / 2 + i + 0.5,
        y - 0.3,
        z,
        0.52,
        0.58,
        0.08,
        pick(mutedAccent),
        Math.PI,
      );
  }

  function charkhiProp(x, y, z, color) {
    cyl(x, y + 0.22, z, 0.06, 0.72, 0.06, "#6e472c", 0.3, 0.4, 1.2);
    cyl(x, y + 0.22, z, 0.34, 0.28, 0.34, color, 0.3, 0.4, 1.2);
    cyl(x - 0.1, y + 0.22, z, 0.42, 0.04, 0.42, "#c9a64c", 0.3, 0.4, 1.2);
    cyl(x + 0.1, y + 0.22, z, 0.42, 0.04, 0.42, "#c9a64c", 0.3, 0.4, 1.2);
  }

  const windFlags = [];
  const animatedNeighbours = [];

  function terrace([x, y, z, w, d], i) {
    const left = x - w / 2;
    const right = x + w / 2;
    const back = z + d / 2;
    const front = z - d / 2;

    // Realistic weathered cement terrace slab
    const floorGeo = new T.BoxGeometry(w, 0.24, d);
    disposableGeometries.push(floorGeo);
    const floorMesh = new T.Mesh(floorGeo, sharedTerraceMat);
    floorMesh.position.set(x, y - 0.12, z);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Low weathered parapet walls with muted coping stone
    for (const j of [-1, 1]) {
      for (const a of [0, 1]) {
        const h = a ? 0.1 : 0.72;
        const c = a ? "#8f8579" : i === 1 ? "#b6c2c9" : "#b8ada0";
        const Y = y + (a ? 0.77 : 0.36);
        box(x, Y, z + j * (d / 2 - 0.11), w, h, 0.24, c);
        if (i === 2 || (i === 0 && j === -1) || (i === 1 && j === 1))
          box(x + j * (w / 2 - 0.11), Y, z, 0.23, h, d, c);
        else
          for (const q of [-1, 1])
            box(x + j * (w / 2 - 0.11), Y, z + q * 3, 0.23, h, 4, c);
      }
      cyl(
        x + j * (w / 2 - 0.2),
        y + 1.9,
        back - 0.18,
        0.06,
        3.8,
        0.06,
        "#574c44",
      );
    }

    bunting(x, y + 3.55, back - 0.18, w);

    // Wind-responsive cotton pennants on front corners
    for (const q of [-1, 1]) {
      const a = x + q * (w / 2 - 0.23);
      cyl(a, y + 1.45, front + 0.16, 0.07, 2.9, 0.07, "#5e5044");
      const fmMat = new T.MeshBasicMaterial({
        color: q === 1 ? "#d9571e" : "#c99720",
        side: T.DoubleSide,
      });
      disposableMaterials.push(fmMat);
      const fm = new T.Mesh(flagPlane, fmMat);
      fm.position.set(a + 0.52, y + 2.55, front + 0.16);
      scene.add(fm);
      windFlags.push({ mesh: fm, baseX: a + 0.52, phase: i * 1.7 + q });
    }

    // Subtle grounded marigold accents along the front edge
    for (let j = 0; j < w * 3; j++)
      orb(
        left + 0.2 + j / 3,
        y + 0.7 - 0.16 * Math.abs(Math.sin((j * Math.PI) / 9)),
        front + 0.25,
        0.16,
        0.15,
        0.15,
        j % 2 ? "#d98218" : "#d9a520",
      );

    // Authentic Sintex water tank + DTH satellite dish
    tank(left + 1.4, y, front + 1.4);
    dishAntenna(left + 2.9, y, back - 0.85, i * 0.7);

    // Stairwell cabin — authentic blue-painted room on Tank House (like the Street View reference!)
    const cabinColor = i === 1 ? "#3e78a6" : "#bdb2a4";
    box(right - 1.6, y + 1.45, back - 1.25, 3.1, 2.9, 2.5, cabinColor);
    box(right - 1.6, y + 3, back - 1.25, 3.4, 0.2, 2.8, "#948d83");
    // Steel rooftop door
    box(right - 1.55, y + 1.12, back - 2.53, 1.2, 2.22, 0.08, "#3e5866");
    acUnit(right - 3.32, y + 1.2, back - 1.2, Math.PI / 2);
    solarPanel(right - 1.52, y + 3.1, back - 1.0, 0);

    // Spare charkhi spools resting on the terrace
    charkhiProp(left + 3.1, y, front + 1.2, "#b52d4b");
    charkhiProp(left + 3.85, y, front + 1.5, "#1f7a7c");

    // Terracotta planters
    for (let j = 0; j < 3; j++) {
      cyl(
        right - 0.62,
        y + 0.23,
        front + 0.6 + j * 0.82,
        0.52,
        0.44,
        0.52,
        "#94563d",
      );
      tree(right - 0.62, y + 0.43, front + 0.6 + j * 0.82, 0.65);
    }

    // Everyday Indian plastic chair + wooden stool + clothesline
    for (const u of [-1, 1]) {
      box(left + 0.7, y + 1, back - 1, 0.07, 2, 0.07, "#454c54");
      box(left + 4.7, y + 1, back - 1, 0.07, 2, 0.07, "#454c54");
      for (const a of [-1, 1])
        box(
          left + 1.55 + u * 0.29,
          y + 0.25,
          back - 2 + a * 0.28,
          0.07,
          0.5,
          0.07,
          "#9e3f32",
        );
    }
    box(left + 1.55, y + 0.5, back - 2, 0.69, 0.08, 0.7, "#b34838");
    box(left + 1.55, y + 0.9, back - 1.7, 0.7, 0.78, 0.08, "#b34838");
    box(left + 2.7, y + 1.9, back - 1, 4, 0.025, 0.025, "#3d4045");
    for (let j = 0; j < 4; j++)
      box(left + 1.2 + j, y + 1.32, back - 1, 0.8, 1.15, 0.04, pick(mutedAccent));
  }

  const roads = data?.roads || [];
  const buildings = data?.buildings || [];
  if (!data) {
    for (let j = -11; j <= 11; j++) {
      roads.push(
        [
          8,
          [
            [j * 24 - 10, -255],
            [j * 24 - 10, 255],
          ],
        ],
        [
          9,
          [
            [-255, j * 22 + 16],
            [255, j * 22 + 16],
          ],
        ],
      );
      for (let k = -11; k <= 11; k++)
        if (Math.abs(j) > 1 || Math.abs(k) > 1) {
          const x = j * 24;
          const z = k * 22 + 4;
          const w = 5.5 + rand() * 2;
          buildings.push([
            [x - w, z - 5],
            [x + w, z - 5],
            [x + w, z + 5],
            [x - w, z + 5],
          ]);
        }
    }
  }

  const cars = [];
  for (const [w, path] of roads) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1];
      const [c, d] = path[i];
      const l = Math.hypot(a - c, b - d);
      if (l < 0.2 || Math.hypot(a, b) > 900) continue;
      const rot = -Math.atan2(d - b, c - a);
      const midX = (a + c) / 2;
      const midZ = (b + d) / 2;

      // Sandy gravel road shoulder underneath asphalt
      box(midX, -0.02, midZ, l + 1.4, 0.05, w + 3.2, "#9f907a", 0, rot);
      // Weathered Nagpur asphalt carriageway (batched into 1 InstancedMesh draw call)
      tmp.position.set(midX, 0.01, midZ);
      tmp.scale.set(l + 1, 0.07, w);
      tmp.rotation.set(0, rot, 0, "YXZ");
      tmp.updateMatrix();
      roadMatrices.push(tmp.matrix.clone());

      // Authentic red & dark-grey concrete road divider median + double-arm streetlight poles
      if (w >= 7 && l < 800 && Math.hypot(midX, midZ) < 165) {
        const segs = Math.floor(l / 2.2);
        for (let j = 0; j < segs; j++) {
          const frac = (j + 0.5) / segs;
          box(
            a + (c - a) * frac,
            0.16,
            b + (d - b) * frac,
            2.1,
            0.3,
            0.55,
            j % 2 === 0 ? "#8a534c" : "#565450",
            0,
            rot,
          );
        }
        // Tall galvanized steel double-arm Nagpur highway streetlights
        for (let j = 8; j < l - 4; j += 28) {
          const px = a + ((c - a) * j) / l;
          const pz = b + ((d - b) * j) / l;
          cyl(px, 4.6, pz, 0.14, 9.2, 0.16, "#787c80");
          box(px, 9.1, pz, 0.12, 0.12, 2.8, "#787c80", 0, rot);
        }
      }

      // Realistic Indian traffic: black/yellow auto-rickshaws, white hatchbacks, red/white mini-trucks
      if (l > 17 && cars.length < 30 && Math.hypot(a, b) < 185) {
        const g = new T.Group();
        const kind = cars.length % 3;
        const piece = (y, x, h, z, color) => {
          const m = new T.Mesh(cube, getLambert(color));
          m.scale.set(x, h, z);
          m.position.y = y;
          g.add(m);
        };
        if (kind === 0) {
          // Black & yellow Nagpur auto-rickshaw (matches Street View photo)
          piece(0.45, 2.2, 0.72, 1.32, "#24272b");
          piece(1.12, 1.92, 0.68, 1.28, "#d4a62a");
          piece(1.5, 1.94, 0.13, 1.3, "#1f2226");
        } else if (kind === 1) {
          // White Indian hatchback/sedan
          piece(0.48, 3.1, 0.74, 1.48, "#dcdad5");
          piece(1.06, 1.95, 0.56, 1.34, "#3b424a");
        } else {
          // Small cargo carrier truck (white cabin + red bed)
          piece(0.65, 1.6, 1.1, 1.55, "#d8d6d0");
          piece(0.7, 2.4, 0.9, 1.55, "#a6362c");
        }
        g.rotation.y = rot;
        scene.add(g);
        const speed = kind === 0 ? 4.8 : kind === 1 ? 6.5 : 4.2;
        cars.push((t) => {
          const q = ((t * speed) / l + i * 0.137) % 1;
          g.position.set(a + (c - a) * q, 0.05, b + (d - b) * q);
        });
      }

      // Utility poles & overhead electrical cables crisscrossing the sky (classic Street View detail!)
      if (l > 12 && l < 78 && Math.hypot(a, b) < 135) {
        cyl(a + w * 0.58, 3.4, b, 0.15, 6.8, 0.17, "#4d4843");
        box(a + w * 0.58, 6.4, b, 0.1, 0.1, 1.3, "#3b3a38", 0, rot);
        box(
          midX + w * 0.58,
          6.35,
          midZ,
          l,
          0.032,
          0.032,
          "#262629",
          0,
          rot,
        );
        box(
          midX + w * 0.58,
          5.95,
          midZ,
          l,
          0.025,
          0.025,
          "#262629",
          0,
          rot,
        );
        if (rand() < 0.45) tree(a - w * 0.68, 0, b, 4.5 + rand() * 5);
      }
    }
  }

  function animatedNeighbour(x, y, z, color) {
    const g = new T.Group();
    g.position.set(x, y, z);
    const leg = new T.Mesh(tube, getLambert("#2c3138"));
    leg.scale.set(0.38, 1, 0.32);
    leg.position.y = 0.52;
    const torso = new T.Mesh(tube, getLambert(color));
    torso.scale.set(0.52, 0.74, 0.46);
    torso.position.y = 1.18;
    const head = new T.Mesh(ball, getLambert("#8c563a"));
    head.scale.set(0.46, 0.5, 0.46);
    head.position.y = 1.78;
    const hair = new T.Mesh(ball, getLambert("#1e1a1d"));
    hair.scale.set(0.5, 0.32, 0.46);
    hair.position.y = 1.94;
    const arms = [-1, 1].map((sign) => {
      const a = new T.Mesh(tube, getLambert(color));
      a.scale.set(0.16, 0.77, 0.16);
      a.position.set(sign * 0.38, 1.48, 0);
      g.add(a);
      return a;
    });
    g.add(leg, torso, head, hair);
    scene.add(g);
    animatedNeighbours.push({ g, arms, phase: rand() * tau });
  }

  function house(path, h, near, idx) {
    const col = pick(concrete);
    let x = 0;
    let z = 0;
    for (const [a, b] of path) {
      x += a / path.length;
      z += b / path.length;
    }
    if (near) {
      const shape = new T.Shape(path.map(([a, b]) => new T.Vector2(a, -b)));
      const geo = new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const m = new T.Mesh(geo, facadePalette[idx % facadePalette.length]);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      path.forEach(([a, b], i) => {
        const [c, d] = path[(i + 1) % path.length];
        const l = Math.hypot(c - a, d - b);
        const rot = -Math.atan2(d - b, c - a);
        if (l < 1) return;
        box(
          (a + c) / 2,
          h + 0.28,
          (b + d) / 2,
          l,
          0.62,
          0.22,
          idx % 7 === 0 ? "#4a7da8" : "#a89f93",
          0,
          rot,
        );
      });
      if (rand() < 0.85) tank(x, h, z);
      if (rand() < 0.45) dishAntenna(x + 1.5, h, z - 0.9, rand() * tau);
      if (rand() < 0.35) solarPanel(x - 1.4, h, z + 0.9, rand() * 0.4);
      if (rand() < 0.42) {
        bunting(x, h + 2.05, z, 6.5);
        for (const sign of [-1, 1])
          cyl(x + sign * 3.25, h + 1.0, z, 0.055, 2.0, 0.055, "#615146");
      }
      if (festival || animatedNeighbours.length < 14)
        animatedNeighbour(x + 1.7, h, z + 0.9, pick(mutedAccent));
    } else {
      const xs = path.map((p) => p[0]);
      const zs = path.map((p) => p[1]);
      const w = Math.max(...xs) - Math.min(...xs);
      const d = Math.max(...zs) - Math.min(...zs);
      box(x, h / 2, z, w, h, d, col);
      box(x, h, z, w + 0.25, 0.3, d + 0.25, "#9e968a");
      if (rand() < 0.55) cyl(x, h + 0.85, z, 1.4, 1.7, 1.4, "#2f3338");
    }
  }

  buildings.forEach((path, i) => {
    if (!path.length || (data && i < 3)) return;
    const l = Math.hypot(...path[0]);
    if (l > 195 + level * 55) return;
    house(path, 3.3 * (1 + Math.floor(rand() * 4)), l < 56 + level * 14, i);
  });

  roofs.forEach((r, i) => {
    const [x, y, z, w, d] = r;
    const path = data?.buildings[i] || [
      [x - w / 2, z - d / 2],
      [x + w / 2, z - d / 2],
      [x + w / 2, z + d / 2],
      [x - w / 2, z + d / 2],
    ];
    const shape = new T.Shape(path.map(([a, b]) => new T.Vector2(a, -b)));
    const geo = new T.ExtrudeGeometry(shape, {
      depth: y - 0.14,
      bevelEnabled: false,
    });
    geo.rotateX(-Math.PI / 2);
    const base = new T.Mesh(geo, facadePalette[i % facadePalette.length]);
    base.receiveShadow = true;
    scene.add(base);
    terrace(r, i);
  });

  // Galvanized steel/wood footbridge between Sun Terrace & Tank House
  box(8.1, 12.91, -1.75, 3.4, 0.18, 1.9, "#8a7864");
  box(8.1, 13.45, -2.62, 3.4, 0.08, 0.08, "#5c5147");
  box(8.1, 13.45, -0.88, 3.4, 0.08, 0.08, "#5c5147");

  // --- Recognizable Nagpur Skyline Landmarks (respectful distant silhouettes) ---
  // 1. Maha Metro Orange Line Elevated Viaduct (distant north-south corridor)
  const metroZ = -108;
  for (let mx = -180; mx <= 180; mx += 28) {
    cyl(mx, 6.2, metroZ, 2.2, 12.4, 2.2, "#c6c8cb");
    box(mx, 12.4, metroZ, 4.2, 1.2, 7.6, "#b4b7bc");
  }
  box(0, 13.7, metroZ, 380, 1.4, 6.8, "#d0d2d6");
  box(0, 14.55, metroZ - 3.2, 380, 0.55, 0.4, "#e86c1f"); // Orange Line fascia band
  box(0, 14.55, metroZ + 3.2, 380, 0.55, 0.4, "#e86c1f");
  // Distant Metro Station canopy silhouette
  box(0, 17.4, metroZ, 46, 0.9, 12, "#2f5f8f");
  box(0, 15.8, metroZ - 5.2, 42, 2.4, 0.4, "#f07e26");

  // Animated Orange Line Metro Train gliding along the viaduct
  const metroTrain = new T.Group();
  const metroBodyMat = getLambert("#f1f2f4");
  const metroStripeMat = getLambert("#e86c1f");
  const metroGlassMat = getLambert("#293b4d");
  for (let car = 0; car < 3; car++) {
    const cx = car * 11.4 - 11.4;
    const body = new T.Mesh(cube, metroBodyMat);
    body.scale.set(10.6, 2.8, 2.6);
    body.position.set(cx, 15.9, metroZ);
    const stripe = new T.Mesh(cube, metroStripeMat);
    stripe.scale.set(10.65, 0.48, 2.66);
    stripe.position.set(cx, 15.1, metroZ);
    const win = new T.Mesh(cube, metroGlassMat);
    win.scale.set(9.4, 0.95, 2.64);
    win.position.set(cx, 16.3, metroZ);
    metroTrain.add(body, stripe, win);
  }
  scene.add(metroTrain);

  // 2. Deekshabhoomi Stupa (respectful distant white dome silhouette on western horizon)
  cyl(-195, 3, -155, 42, 6, 42, "#dcd9d2");
  orb(-195, 6, -155, 36, 28, 36, "#f4f3ef");
  box(-195, 19, -155, 5, 6, 5, "#eceae3");
  cyl(-195, 24, -155, 1.4, 6, 1.4, "#e6e2d8");

  // 3. Zero Mile Monument Obelisk (distant northern skyline)
  box(42, 2.5, -210, 14, 5, 14, "#cfc9be");
  box(42, 12, -210, 4.2, 16, 4.2, "#e8e3d9");
  box(42, 21.5, -210, 2.6, 4, 2.6, "#dfd9ce");

  // 4. Sitabuldi Fort Hilltop Silhouette (eastern horizon ridge)
  orb(215, 4, -165, 68, 20, 48, "#6f7268");
  box(215, 13.5, -165, 36, 5.5, 22, "#9a8670");
  box(201, 14.5, -156, 6, 7.5, 6, "#8e7b66");
  box(229, 14.5, -156, 6, 7.5, 6, "#8e7b66");

  // 5. Local Nagpur Street Tea-Stall / Kirana Shade (fictionalized street culture at ground level)
  box(-14, 1.5, -18, 5.4, 3, 3.6, "#d9cfbe");
  box(-14, 3.1, -18, 6.0, 0.25, 4.4, "#2d6a9f");
  box(-14, 1.0, -16.1, 4.4, 1.1, 0.35, "#d87a20"); // Orange-tea counter accent
  box(-22, 1.6, -18, 5.2, 3.2, 3.8, "#e6dbc6");
  box(-22, 3.3, -18, 5.8, 0.25, 4.5, "#b33a2c"); // Snack-shop awning

  const distantCount = level === 0 ? 150 : level === 1 ? 230 : 320;
  for (let i = 0; i < distantCount; i++) {
    const a = rand() * tau;
    const r = 160 + rand() * 185;
    const h = 6 + rand() * 18;
    box(Math.sin(a) * r, h / 2, Math.cos(a) * r, 10, h, 10, pick(concrete));
  }
  const treeCount = level === 0 ? 28 : 42;
  for (let i = 0; i < treeCount; i++) {
    const x = rand() * 160 - 80;
    const z = -45 - rand() * 60;
    tree(x, 0, z, 5 + rand() * 9);
  }

  if (roadMatrices.length) {
    const roadBatch = new T.InstancedMesh(cube, sharedRoadMat, roadMatrices.length);
    roadMatrices.forEach((m, i) => roadBatch.setMatrixAt(i, m));
    roadBatch.receiveShadow = true;
    scene.add(roadBatch);
  }

  for (const [geo, items] of batches) {
    const batchMat = new T.MeshLambertMaterial();
    disposableMaterials.push(batchMat);
    const group = new T.InstancedMesh(geo, batchMat, items.length);
    items.forEach(([m, c], i) => {
      group.setMatrixAt(i, m);
      group.setColorAt(i, c);
    });
    group.castShadow = group.receiveShadow = true;
    scene.add(group);
  }

  // Authentic diamond patangs floating in the hazy Nagpur sky (sharp contrast against pale sky!)
  const kiteMats = ["#d92e2e", "#e88b1a", "#1d5fa3", "#2b2a2f", "#c7246f", "#f0c21a"].map(
    (c) => new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }),
  );
  const floats = [];
  const floatCount = festival ? 110 : 62;
  for (let i = 0; i < floatCount; i++) {
    const a = rand() * tau;
    const l = 48 + rand() * 115;
    const mat = kiteMats[i % kiteMats.length];
    const m = new T.Mesh(cube, mat);
    const tail = new T.Mesh(cube, mat);
    tail.position.set(-0.59, -0.59, 0);
    tail.scale.set(0.14, 0.14, 0.65);
    m.add(tail);
    m.position.set(Math.sin(a) * l, 22 + rand() * 64, Math.cos(a) * l);
    m.rotation.set(0, a, 0.785, "YXZ");
    m.scale.set(2.0, 2.1, 0.06);
    scene.add(m);
    floats.push([m, m.position.y, m.position.x]);
  }

  const birdMat = new T.MeshBasicMaterial({ color: "#323236" });
  const birds = [];
  for (let i = 0; i < 12; i++) {
    const bird = new T.Group();
    for (const j of [-1, 1]) {
      const wing = new T.Mesh(cube, birdMat);
      wing.scale.set(0.5, 0.05, 0.18);
      wing.position.x = j * 0.24;
      bird.add(wing);
    }
    scene.add(bird);
    birds.push(bird);
  }

  const animate = (t) => {
    skyUniforms.uTime.value = t;
    birds.forEach((bird, i) => {
      bird.position.set(
        85 - ((t * 4.5 + i * 2) % 170),
        22 + Math.sin(t * 0.42 + i) * 2.5,
        -52 - i * 0.9,
      );
      bird.children.forEach(
        (w, j) => (w.rotation.z = (j ? 1 : -1) * Math.sin(t * 6 + i) * 0.5),
      );
    });
    cars.forEach((f) => f(t));
    metroTrain.position.x = ((t * 14) % 390) - 195;
    floats.forEach(([m, y, x], i) => {
      m.position.y = y + Math.sin(t * 0.8 + i) * 2.8;
      m.position.x = x + Math.cos(t * 0.45 + i * 0.7) * 1.4;
      m.rotation.z = 0.785 + 0.35 * Math.sin(i + t);
    });
    windFlags.forEach(({ mesh, phase }) => {
      mesh.rotation.y = Math.sin(t * 3.8 + phase) * 0.28 + 0.22;
    });
    animatedNeighbours.forEach(({ arms, phase }) => {
      arms[0].rotation.z = -0.75 + Math.sin(t * 3.2 + phase) * 0.45;
      arms[1].rotation.z = 0.75 - Math.cos(t * 2.6 + phase) * 0.35;
    });
  };

  return {
    animate,
    sky,
    dispose() {
      disposableTextures.forEach((t) => t.dispose());
      disposableMaterials.forEach((m) => m.dispose());
      disposableGeometries.forEach((g) => g.dispose());
      kiteMats.forEach((m) => m.dispose());
      birdMat.dispose();
      sky.geometry?.dispose();
      sky.material?.dispose();
    },
  };
}
