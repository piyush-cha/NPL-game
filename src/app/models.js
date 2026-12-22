import * as T from "three";
import { outfits } from "./rules";
import {
  CHARACTER_TYPES,
  KITE_DESIGNS,
  FRAME_STYLES,
  SPOOL_STYLES,
  THREAD_COLORS,
} from "./catalog";

export const KITE_PALETTES = [
  ["#c92a2a", "#f2b705"],
  ["#19539e", "#dce6f2"],
  ["#b81d62", "#f5e6cc"],
  ["#1f2026", "#e0ab24"],
];

export const KITE_VARIANTS = KITE_DESIGNS.map((d) => ({
  id: d.silhouette,
  name: d.name,
  width: d.silhouette === "fighter" ? 1.18 : d.silhouette === "diamond" ? 1.32 : 1.24,
  top: d.silhouette === "fighter" ? 1.32 : d.silhouette === "festival" ? 1.48 : 1.38,
  bottom: d.silhouette === "diamond" ? 1.42 : 1.32,
  camber: d.silhouette === "fighter" ? 0.23 : 0.2,
}));

export const THREAD_COLORS_MAP = {
  self: 0xfff7e0,
  opponent: 0xff5a36,
  opponentAlt: 0x2ec4ff,
  contact: 0xffd447,
  cutting: 0xff8a1f,
  broken: 0x9fa8b8,
};

export function createKiteTexture(
  primary,
  secondary,
  patternIndex = 0,
  customText = "",
) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = (i * 193) % 512;
    const y = (i * 317) % 512;
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.035)";
    ctx.fillRect(x, y, 8, 2);
  }

  ctx.fillStyle = secondary;
  const pat = patternIndex % 4;
  if (pat === 0) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(256, 256);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(256, 256, 86, 0, Math.PI * 2);
    ctx.fillStyle = primary;
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = secondary;
    ctx.stroke();
  } else if (pat === 1) {
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(0, 60 + i * 110, 512, 34);
    }
    ctx.beginPath();
    ctx.arc(256, 220, 68, 0, Math.PI * 2);
    ctx.fillStyle = "#f2c12e";
    ctx.fill();
  } else if (pat === 2) {
    ctx.beginPath();
    ctx.moveTo(0, 180);
    ctx.lineTo(256, 360);
    ctx.lineTo(512, 180);
    ctx.lineTo(512, 260);
    ctx.lineTo(256, 440);
    ctx.lineTo(0, 260);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(256, 235, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 10;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(512, 256);
    ctx.lineTo(256, 256);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(256, 256);
    ctx.lineTo(256, 512);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 16;
    ctx.strokeRect(128, 128, 256, 256);
  }

  ctx.strokeStyle = "rgba(32, 22, 18, 0.55)";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 496);

  // Render custom English / Hindi / Marathi Devanagari text cleanly in center
  if (customText && String(customText).trim()) {
    const label = String(customText).trim().slice(0, 24);
    ctx.save();
    ctx.translate(256, 260);
    ctx.fillStyle = "rgba(12, 22, 42, 0.78)";
    ctx.beginPath();
    ctx.roundRect(-145, -34, 290, 68, 16);
    ctx.fill();
    ctx.strokeStyle = "#ffd54f";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = 'bold 26px "Nunito Sans", "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 2, 265);
    ctx.restore();
  }

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

const _segDir = new T.Vector3();
const _toCam = new T.Vector3();
const _side = new T.Vector3();
const _pt = new T.Vector3();
const _tmpColor = new T.Color();

export function createThreadVisual({
  segments = 30,
  isOpponent = false,
  customHex = null,
} = {}) {
  const count = segments + 1;
  const linePositions = new Float32Array(count * 3);
  const lineGeo = new T.BufferGeometry();
  const lineAttr = new T.BufferAttribute(linePositions, 3);
  lineAttr.setUsage(T.DynamicDrawUsage);
  lineGeo.setAttribute("position", lineAttr);

  const selfColorHex = customHex || THREAD_COLORS_MAP.self;
  const baseColor = isOpponent
    ? THREAD_COLORS_MAP.opponent
    : selfColorHex;

  const lineMat = new T.LineBasicMaterial({
    color: baseColor,
    transparent: true,
    opacity: isOpponent ? 0.92 : 0.95,
  });
  const line = new T.Line(lineGeo, lineMat);
  line.frustumCulled = false;

  const ribbonPositions = new Float32Array(count * 2 * 3);
  const ribbonIndices = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    ribbonIndices.push(a, b, c, b, d, c);
  }
  const ribbonGeo = new T.BufferGeometry();
  const ribbonAttr = new T.BufferAttribute(ribbonPositions, 3);
  ribbonAttr.setUsage(T.DynamicDrawUsage);
  ribbonGeo.setAttribute("position", ribbonAttr);
  ribbonGeo.setIndex(ribbonIndices);

  const ribbonMat = new T.MeshBasicMaterial({
    color: baseColor,
    side: T.DoubleSide,
    transparent: true,
    opacity: isOpponent ? 0.56 : 0.44,
    depthWrite: false,
  });
  const ribbon = new T.Mesh(ribbonGeo, ribbonMat);
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 1;

  const brokenPositions = new Float32Array(count * 3);
  const brokenGeo = new T.BufferGeometry();
  const brokenAttr = new T.BufferAttribute(brokenPositions, 3);
  brokenAttr.setUsage(T.DynamicDrawUsage);
  brokenGeo.setAttribute("position", brokenAttr);
  const brokenMat = new T.LineBasicMaterial({
    color: THREAD_COLORS_MAP.broken,
    transparent: true,
    opacity: 0.72,
  });
  const brokenLine = new T.Line(brokenGeo, brokenMat);
  brokenLine.frustumCulled = false;
  brokenLine.visible = false;

  const snapIndex = Math.floor(segments * 0.63);
  const pathPoints = Array.from({ length: count }, () => new T.Vector3());

  function setVisible(visible) {
    line.visible = visible;
    ribbon.visible = visible;
    if (!visible) brokenLine.visible = false;
  }

  function setStyle({
    isOpponent: opp = isOpponent,
    cutState = "IDLE",
    contactProgress = 0,
    time = 0,
  } = {}) {
    if (cutState === "CUTTING") {
      const pulse = 0.5 + 0.5 * Math.sin(time * 18);
      _tmpColor
        .setHex(THREAD_COLORS_MAP.contact)
        .lerp(
          new T.Color(THREAD_COLORS_MAP.cutting),
          0.35 + 0.65 * Math.max(pulse, contactProgress),
        );
      lineMat.color.copy(_tmpColor);
      ribbonMat.color.copy(_tmpColor);
      ribbonMat.opacity = 0.72 + 0.2 * pulse;
      return;
    }
    if (cutState === "THREAD_CONTACT") {
      const pulse = 0.5 + 0.5 * Math.sin(time * 8);
      _tmpColor.setHex(THREAD_COLORS_MAP.contact);
      lineMat.color.copy(_tmpColor);
      ribbonMat.color.copy(_tmpColor);
      ribbonMat.opacity = 0.64 + 0.16 * pulse;
      return;
    }
    if (cutState === "CUT_SUCCESS") {
      lineMat.color.setHex(THREAD_COLORS_MAP.broken);
      ribbonMat.color.setHex(THREAD_COLORS_MAP.broken);
      ribbonMat.opacity = 0.3;
      return;
    }
    const base = opp ? THREAD_COLORS_MAP.opponent : selfColorHex;
    lineMat.color.set(base);
    ribbonMat.color.set(base);
    ribbonMat.opacity = opp ? 0.56 : 0.44;
  }

  function update({
    start,
    end,
    sag = 1.2,
    time = 0,
    loss = 0,
    isOpponent: opp = isOpponent,
    cutState = "IDLE",
    contactProgress = 0,
    cameraPos = null,
  }) {
    setStyle({ isOpponent: opp, cutState, contactProgress, time });

    const f = loss ? Math.min(loss * 2, 1) : 0;
    for (let j = 0; j < count; j++) {
      const q = j / segments;
      _pt.lerpVectors(start, end, q);
      _pt.y -= Math.sin(q * Math.PI) * sag;
      _pt.x += Math.sin(q * Math.PI * 2 + time * 3.1) * 0.045;
      if (loss) {
        if (j < snapIndex) {
          _pt.lerp(start, q * f);
          _pt.x += Math.sin(q * 12 + time * 6) * f;
          _pt.y -= q * f * 24;
        } else {
          _pt.lerp(end, f * 0.82);
          _pt.y -= (1 - q) * f * 7;
          _pt.x += Math.sin(time * 6 + q * 18) * (1 - q) * 3.5 * f;
        }
      }
      pathPoints[j].copy(_pt);
      lineAttr.setXYZ(j, _pt.x, _pt.y, _pt.z);
    }
    lineAttr.needsUpdate = true;
    lineGeo.setDrawRange(0, loss ? snapIndex : count);

    brokenLine.visible = !!loss;
    if (loss) {
      brokenPositions.set(linePositions);
      brokenAttr.needsUpdate = true;
      brokenGeo.setDrawRange(snapIndex, count - snapIndex);
    }

    const baseHalfWidth = opp ? 0.055 : 0.042;
    const widthMul =
      cutState === "CUTTING" ? 1.55 : cutState === "THREAD_CONTACT" ? 1.3 : 1.0;

    for (let j = 0; j < count; j++) {
      const curr = pathPoints[j];
      const nextPt = pathPoints[Math.min(segments, j + 1)];
      const prevPt = pathPoints[Math.max(0, j - 1)];
      _segDir.subVectors(nextPt, prevPt);
      if (_segDir.lengthSq() < 1e-6) _segDir.set(0, 1, 0);
      else _segDir.normalize();

      if (cameraPos) _toCam.subVectors(cameraPos, curr).normalize();
      else _toCam.set(0, 0, 1);

      _side.crossVectors(_segDir, _toCam);
      if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
      else _side.normalize();

      const distScale = cameraPos
        ? T.MathUtils.clamp(curr.distanceTo(cameraPos) * 0.0022, 0.85, 2.2)
        : 1.0;
      const hw = baseHalfWidth * widthMul * distScale;

      const idx = j * 2;
      ribbonAttr.setXYZ(
        idx,
        curr.x - _side.x * hw,
        curr.y - _side.y * hw,
        curr.z - _side.z * hw,
      );
      ribbonAttr.setXYZ(
        idx + 1,
        curr.x + _side.x * hw,
        curr.y + _side.y * hw,
        curr.z + _side.z * hw,
      );
    }
    ribbonAttr.needsUpdate = true;
    ribbonGeo.setDrawRange(0, (loss ? snapIndex - 1 : segments) * 6);
  }

  function dispose() {
    lineGeo.dispose();
    lineMat.dispose();
    ribbonGeo.dispose();
    ribbonMat.dispose();
    brokenGeo.dispose();
    brokenMat.dispose();
  }

  return {
    line,
    ribbon,
    brokenLine,
    setVisible,
    setStyle,
    update,
    dispose,
  };
}

export function createContactSparks(scene, sparkCount = 18) {
  const group = new T.Group();
  group.visible = false;
  scene.add(group);

  const glowGeo = new T.SphereGeometry(0.45, 12, 10);
  const glowMat = new T.MeshBasicMaterial({
    color: 0xffd447,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const glow = new T.Mesh(glowGeo, glowMat);
  group.add(glow);

  const sparkGeo = new T.BoxGeometry(0.11, 0.11, 0.11);
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const mat = new T.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffeb66 : 0xff6a1a,
      transparent: true,
      opacity: 0.9,
    });
    const m = new T.Mesh(sparkGeo, mat);
    group.add(m);
    sparks.push({ mesh: m, mat, angle: (i / sparkCount) * Math.PI * 2 });
  }

  function update({
    active = false,
    point = null,
    intensity = 0.5,
    time = 0,
  } = {}) {
    if (!active || !point) {
      group.visible = false;
      return;
    }
    group.visible = true;
    if (Array.isArray(point)) group.position.set(point[0], point[1], point[2]);
    else group.position.copy(point);

    const pulse = 0.78 + 0.38 * Math.sin(time * 22);
    glow.scale.setScalar((0.65 + intensity * 0.95) * pulse);
    glowMat.opacity = 0.42 + intensity * 0.45;

    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      const phase = (time * (3.5 + intensity * 3) + i * 0.37) % 1;
      const radius = 0.28 + phase * (1.2 + intensity * 1.4);
      const a = s.angle + time * 4.5;
      s.mesh.position.set(
        Math.cos(a) * radius,
        Math.sin(a * 1.4 + phase * 4) * radius * 0.75,
        Math.sin(a) * radius,
      );
      s.mesh.scale.setScalar(1 - phase * 0.75);
      s.mat.opacity = (1 - phase) * (0.55 + intensity * 0.45);
    }
  }

  function dispose() {
    scene.remove(group);
    glowGeo.dispose();
    glowMat.dispose();
    sparkGeo.dispose();
    sparks.forEach((s) => s.mat.dispose());
  }

  return { group, update, dispose };
}

export function createPilot(
  scene,
  style = {},
  {
    isOpponent = false,
    segments = 30,
    outfits: paletteOutfits = outfits,
  } = {},
) {
  const body = new T.Group();
  const kite = new T.Group();
  const spool = new T.Group();
  scene.add(body, kite);

  const charSpec =
    CHARACTER_TYPES.find((c) => c.id === style.characterType) ||
    CHARACTER_TYPES[style.female ? 1 : 0];
  const isFemale = style.female ?? charSpec.female;
  const outfitId = style.outfit || charSpec.defaultOutfit || "kurta";
  const shirt = paletteOutfits[style.color] || paletteOutfits[0];
  const skin = style.skinTone || "#b8764c";
  const hair = style.hairColor || (charSpec.age === "elder" ? "#c8ccd4" : "#1e1b24");
  const hairStyle = style.hairStyle || (isFemale ? "long" : "short");
  const footwearCol =
    style.footwear === "sneakers"
      ? "#e8eaed"
      : style.footwear === "mojari"
        ? "#c98b32"
        : "#6e4226";

  body.scale.setScalar(charSpec.scale);

  const geometries = new Set();
  const materials = new Set();

  function part(parent, c, x, y, z, w, h, d, geo = new T.BoxGeometry()) {
    geometries.add(geo);
    const mat = new T.MeshStandardMaterial({ color: c, roughness: 0.84 });
    materials.add(mat);
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  function round(c, x, y, z, w, h, d) {
    return part(body, c, x, y, z, w, h, d, new T.SphereGeometry(0.5, 14, 10));
  }

  // Legs + outfit lower garment (Dhoti / Lehenga / Saree / Nauvari / Pajama)
  const legColor =
    outfitId === "dhoti"
      ? "#f2ece1"
      : outfitId === "saree" || outfitId === "nauvari" || outfitId === "lehenga"
        ? shirt
        : "#233453";

  const legs = [-1, 1].map((sign) => {
    const g = new T.Group();
    body.add(g);
    g.position.set(sign * 0.135, 0.86, 0);
    part(
      g,
      legColor,
      0,
      -0.4,
      0,
      outfitId === "dhoti" ? 0.27 : 0.22,
      0.79,
      outfitId === "dhoti" ? 0.28 : 0.24,
      new T.CylinderGeometry(0.46, 0.37, 1, 10),
    );
    part(g, footwearCol, 0, -0.77, -0.05, 0.21, 0.14, 0.34);
    return g;
  });

  if (outfitId === "saree" || outfitId === "lehenga") {
    part(
      body,
      shirt,
      0,
      0.56,
      0,
      outfitId === "lehenga" ? 0.68 : 0.56,
      0.86,
      outfitId === "lehenga" ? 0.58 : 0.44,
      new T.CylinderGeometry(0.36, outfitId === "lehenga" ? 0.64 : 0.52, 1, 12),
    );
  }

  // Torso (respects character waist/chest silhouette)
  const torsoCol = outfitId === "jacket" ? "#26466d" : shirt;
  part(
    body,
    torsoCol,
    0,
    1.09,
    0,
    0.52 * charSpec.waist,
    isFemale ? 1.04 : 0.85,
    0.35 * charSpec.chest,
    new T.CylinderGeometry(0.48, 0.58, 1, 12),
  );
  round(torsoCol, 0, 1.42, 0, 0.57 * charSpec.chest, 0.27, 0.37);

  // Buttons / Saree pallu
  if (outfitId === "saree" || outfitId === "nauvari") {
    const pallu = part(body, "#ffd54f", 0.04, 1.24, -0.18, 0.48, 0.72, 0.05);
    pallu.rotation.z = 0.55;
  } else {
    for (let i = 0; i < 3; i++) {
      round("#ffd767", 0, 1.41 - i * 0.098, -0.185 * charSpec.chest, 0.025, 0.025, 0.026);
    }
  }

  // Neck for natural head-to-torso proportions
  part(
    body,
    skin,
    0,
    1.52,
    0,
    0.16,
    0.16,
    0.16,
    new T.CylinderGeometry(0.48, 0.52, 1, 10),
  );

  // Head & Face (sclera + iris eyes, eyebrows, nose bridge, ears, mouth)
  round(skin, 0, 1.75, 0, 0.39, 0.46, 0.41);
  // Subtle nose bridge
  round(skin, 0, 1.71, -0.205, 0.055, 0.09, 0.065);
  for (const i of [-1, 1]) {
    // Ears
    round(skin, i * 0.195, 1.74, 0, 0.075, 0.115, 0.075);
    // Eye sclera
    round("#f6f6f8", i * 0.076, 1.77, -0.185, 0.056, 0.044, 0.025);
    // Iris/pupil
    round("#1c1a21", i * 0.076, 1.77, -0.201, 0.032, 0.034, 0.02);
    // Eyebrow
    part(body, hair, i * 0.076, 1.825, -0.185, 0.072, 0.018, 0.02);
  }
  // Expression mouth accent
  if (style.expression === "cheerful" || style.expression === "smile") {
    round("#8c3e32", 0, 1.635, -0.192, 0.105, 0.028, 0.02);
  } else {
    round("#7a3e34", 0, 1.635, -0.192, 0.08, 0.016, 0.02);
  }
  if (style.accessory === "bindi" || (isFemale && style.accessory !== "none")) {
    round("#c9184a", 0, 1.81, -0.22, 0.032, 0.032, 0.02);
  }

  // Hairstyles
  if (hairStyle !== "balding") {
    round(hair, 0, 1.88, 0.03, 0.48, 0.34, 0.5);
  } else {
    round(hair, 0, 1.8, 0.16, 0.44, 0.24, 0.26);
  }
  round(hair, 0, 1.79, 0.135, 0.43, 0.32, 0.27);
  if (hairStyle === "spiky") {
    for (let s = -1; s <= 1; s++) {
      part(body, hair, s * 0.09, 2.02, -0.02, 0.1, 0.18, 0.12, new T.ConeGeometry(0.5, 1, 5));
    }
  } else if (hairStyle === "bun") {
    round(hair, 0, 2.02, 0.15, 0.26, 0.26, 0.24);
    round("#ffd54f", 0, 1.98, 0.26, 0.16, 0.16, 0.06);
  } else if (hairStyle === "long" || hairStyle === "braid" || style.long) {
    round(hair, 0, 1.54, 0.24, hairStyle === "braid" ? 0.16 : 0.29, 0.85, 0.24);
  } else if (hairStyle === "bob") {
    round(hair, 0, 1.66, 0.14, 0.46, 0.42, 0.36);
  }

  // Facial hair
  if (style.facialHair === "mustache") {
    round(hair, 0, 1.66, -0.22, 0.16, 0.04, 0.04);
  } else if (style.facialHair === "stubble" || style.facialHair === "full_beard") {
    round(
      hair,
      0,
      1.6,
      -0.14,
      0.38,
      style.facialHair === "full_beard" ? 0.28 : 0.18,
      0.28,
    );
  }

  // Glasses
  if (style.glasses && style.glasses !== "none") {
    const frameCol = style.glasses === "aviator" ? "#151922" : "#2e2e36";
    for (const s of [-1, 1]) {
      round(frameCol, s * 0.085, 1.75, -0.225, 0.11, 0.08, 0.03);
    }
    part(body, frameCol, 0, 1.76, -0.225, 0.12, 0.02, 0.02);
  }

  // Headwear (Pheta, Gandhi Topi, Cap, Headband)
  const headwear = style.headwear || charSpec.defaultHeadwear || "none";
  if (headwear === "pheta") {
    part(body, "#ff6f00", 0, 1.94, 0.02, 0.56, 0.22, 0.56, new T.CylinderGeometry(0.52, 0.48, 1, 12));
    part(body, "#ffd54f", 0.2, 1.82, 0.14, 0.1, 0.35, 0.06);
  } else if (headwear === "gandhi_topi") {
    part(body, "#f5f5f5", 0, 1.97, 0.0, 0.24, 0.18, 0.48);
  } else if (headwear === "cap") {
    round("#1e4e8c", 0, 1.92, 0.02, 0.49, 0.22, 0.5);
    part(body, "#143766", 0, 1.88, -0.24, 0.36, 0.04, 0.24);
  } else if (headwear === "headband") {
    part(body, "#e63946", 0, 1.88, 0, 0.5, 0.08, 0.52, new T.CylinderGeometry(0.5, 0.5, 1, 12));
  }

  // Scarf / Dupatta
  let scarf;
  if (!style.scarf && style.accessory !== "none") {
    const scarfCol = style.accessory === "dupatta" ? "#d90429" : "#ff6518";
    round(scarfCol, 0, 1.5, 0, 0.59, 0.19, 0.48);
    scarf = part(body, scarfCol, 0.29, 1.38, 0.28, 0.7, 0.12, 0.065);
    scarf.rotation.z = -0.32;
  }

  // Arms (fuller natural sleeves, forearms & hands)
  const arms = [-1, 1].map((i) => {
    const g = new T.Group();
    g.position.set(i * 0.28 * charSpec.chest, 1.41, 0);
    body.add(g);
    part(
      g,
      torsoCol,
      0,
      -0.18,
      0,
      0.19,
      0.39,
      0.195,
      new T.CylinderGeometry(0.52, 0.46, 1, 10),
    );
    part(
      g,
      skin,
      0,
      -0.5,
      0,
      0.135,
      0.34,
      0.14,
      new T.CylinderGeometry(0.5, 0.44, 1, 10),
    );
    part(
      g,
      skin,
      0,
      -0.68,
      0,
      0.15,
      0.175,
      0.145,
      new T.SphereGeometry(0.5, 10, 8),
    );
    return g;
  });

  // Spool / Charkhi
  const spoolSpec =
    SPOOL_STYLES.find((s) => s.id === style.spoolStyle) || SPOOL_STYLES[0];
  arms[1].add(spool);
  spool.position.y = -0.73;
  spool.rotation.z = Math.PI / 2;
  part(spool, "#874425", 0, 0, 0, 0.05, 0.68, 0.05);
  for (const i of [-1, 1]) {
    part(
      spool,
      spoolSpec.rim,
      0,
      0.16 * i,
      0,
      0.35,
      0.04,
      0.35,
      new T.CylinderGeometry(0.5, 0.5, 1, 14),
    );
  }
  part(
    spool,
    spoolSpec.core,
    0,
    0,
    0,
    0.27,
    0.31,
    0.27,
    new T.CylinderGeometry(0.5, 0.5, 1, 14),
  );

  // Kite Design (supports all 24 designs + custom colors + Devanagari/English text)
  const design = KITE_DESIGNS[style.kite] || KITE_DESIGNS[0];
  const variant =
    KITE_VARIANTS.find((v) => v.id === (style.silhouette || design.silhouette)) ||
    KITE_VARIANTS[0];
  const palette = style.custom
    ? [style.paper || design.primary, style.trim || design.secondary]
    : [design.primary, design.secondary];
  const kiteTex = createKiteTexture(
    palette[0],
    palette[1],
    design.pattern,
    style.customText || "",
  );
  const kiteMat = new T.MeshStandardMaterial({
    map: kiteTex,
    roughness: style.paperFinish === "glossy" ? 0.35 : 0.72,
    metalness: style.paperFinish === "metallic" ? 0.25 : 0.04,
    side: T.DoubleSide,
  });
  materials.add(kiteMat);

  const corners = [
    [0, variant.top, 0, 0.5, 1.0],
    [variant.width, 0.12, -0.06, 1.0, 0.5],
    [0, -variant.bottom, 0.02, 0.5, 0.0],
    [-variant.width, 0.12, -0.06, 0.0, 0.5],
  ];
  const positions = [];
  const uvs = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], 0, 0.08, variant.camber);
    uvs.push(a[3], a[4], b[3], b[4], 0.5, 0.52);
  }
  const kiteGeo = new T.BufferGeometry();
  kiteGeo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  kiteGeo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  kiteGeo.computeVertexNormals();
  geometries.add(kiteGeo);
  kite.add(new T.Mesh(kiteGeo, kiteMat));

  const frameSpec =
    FRAME_STYLES.find((f) => f.id === style.frameStyle) || FRAME_STYLES[0];
  part(kite, frameSpec.hex, 0, 0.03, variant.camber + 0.01, 0.032, variant.top + variant.bottom, 0.028);

  const bowCurve = new T.QuadraticBezierCurve3(
    new T.Vector3(-variant.width, 0.12, -0.06),
    new T.Vector3(0, 0.62, variant.camber + 0.04),
    new T.Vector3(variant.width, 0.12, -0.06),
  );
  const bowGeo = new T.TubeGeometry(bowCurve, 18, 0.018, 6, false);
  const bowMat = new T.MeshStandardMaterial({ color: frameSpec.hex, roughness: 0.9 });
  geometries.add(bowGeo);
  materials.add(bowMat);
  kite.add(new T.Mesh(bowGeo, bowMat));

  const tailConeGeo = new T.ConeGeometry(0.28, 0.42, 3);
  const tailConeMat = new T.MeshStandardMaterial({ color: palette[1], roughness: 0.8 });
  geometries.add(tailConeGeo);
  materials.add(tailConeMat);
  const tailBase = new T.Mesh(tailConeGeo, tailConeMat);
  tailBase.position.set(0, -variant.bottom - 0.16, 0.02);
  tailBase.scale.set(1, 1, 0.12);
  kite.add(tailBase);

  const tails = [];
  const tailLen = style.tailStyle === "dum" ? 3 : style.tailStyle === "double" ? 10 : 8;
  for (let i = 0; i < tailLen; i++) {
    const m = part(
      kite,
      i % 2 === 0 ? palette[0] : palette[1],
      0,
      -variant.bottom - 0.34 - i * 0.22,
      0.01,
      0.11 - i * 0.006,
      0.27,
      0.018,
    );
    tails.push(m);
  }

  const threadSpec =
    THREAD_COLORS.find((tc) => tc.id === style.threadColor) || THREAD_COLORS[0];
  const threadVisual = createThreadVisual({
    segments,
    isOpponent,
    customHex: isOpponent ? null : threadSpec.hex,
  });
  scene.add(threadVisual.line, threadVisual.ribbon, threadVisual.brokenLine);

  const start = new T.Vector3();

  function getSpoolWorldPosition(target = new T.Vector3()) {
    body.updateMatrixWorld(true);
    return arms[0].localToWorld(target.set(0, -0.7, 0));
  }

  function updateThread({
    time = 0,
    loss = 0,
    slack = 1.2,
    cutState = "IDLE",
    contactProgress = 0,
    cameraPos = null,
  } = {}) {
    getSpoolWorldPosition(start);
    threadVisual.update({
      start,
      end: kite.position,
      sag: slack,
      time,
      loss,
      isOpponent,
      cutState,
      contactProgress,
      cameraPos,
    });
  }

  function fly(t, moving, wave, loss, slack, threadOpts = {}) {
    legs.forEach(
      (g, i) => (g.rotation.x = Math.sin(t * 10 + i * 3.14) * moving * 0.64),
    );
    const reelBonus = threadOpts.reelRate ? Math.sin(t * 16) * 0.22 : 0;
    arms[0].rotation.x = loss
      ? 2.8
      : wave
        ? 2.96 + Math.sin(t * 14) * 0.25
        : 1.94 + 0.16 * Math.sin(t * 3) + reelBonus;
    arms[1].rotation.x = loss ? 2.7 : wave ? 2.7 : 1 + 0.12 * Math.sin(t * 3);
    arms[1].rotation.z = 0.38;
    arms[0].rotation.z = -0.39;
    spool.rotation.y = t * (4 + (threadOpts.reelRate || 0) * 6);
    if (scarf) scarf.rotation.y = -0.28 + Math.sin(t * 5) * 0.25;
    tails.forEach((m, i) => {
      m.position.x = Math.sin(i * 0.57 - t * 6) * (0.06 + i * 0.053);
      m.rotation.z = Math.cos(i * 0.57 - t * 6) * 0.33;
    });

    updateThread({
      time: t,
      loss,
      slack,
      cutState: threadOpts.cutState || "IDLE",
      contactProgress: threadOpts.contactProgress || 0,
      cameraPos: threadOpts.cameraPos || null,
    });
  }

  function setVisible(visible) {
    body.visible = visible;
    kite.visible = visible;
    threadVisual.setVisible(visible);
  }

  function dispose() {
    kiteTex.dispose();
    threadVisual.dispose();
    for (const obj of [
      body,
      kite,
      threadVisual.line,
      threadVisual.ribbon,
      threadVisual.brokenLine,
    ]) {
      scene.remove(obj);
    }
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }

  return {
    body,
    kite,
    spool,
    thread: threadVisual.line,
    threadVisual,
    getSpoolWorldPosition,
    fly,
    updateThread,
    setVisible,
    dispose,
  };
}
