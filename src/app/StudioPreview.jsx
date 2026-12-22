"use client";
import { useEffect, useRef } from "react";
import * as T from "three";
import { createPilot } from "./models";

export default function StudioPreview({ style, focus = "character" }) {
  const hostRef = useRef(null);
  const stateRef = useRef({ yaw: 0.35, zoom: 1.0, drag: null });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new T.Scene();
    scene.background = new T.Color(0x102544);

    const w = host.clientWidth || 320;
    const h = host.clientHeight || 220;
    const cam = new T.PerspectiveCamera(42, w / h, 0.1, 60);
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    scene.add(new T.HemisphereLight(0xfff5e4, 0x3b4e6b, 1.8));
    const key = new T.DirectionalLight(0xffe9c8, 2.0);
    key.position.set(3, 5, 4);
    scene.add(key);

    // Subtle circular pedestal
    const base = new T.Mesh(
      new T.CylinderGeometry(0.95, 1.05, 0.12, 24),
      new T.MeshStandardMaterial({ color: 0x1b3b68, roughness: 0.7 }),
    );
    base.position.y = -0.06;
    scene.add(base);

    const pilot = createPilot(scene, style, { isOpponent: false, segments: 10 });
    pilot.threadVisual.setVisible(false);

    if (focus === "kite") {
      pilot.body.visible = false;
      pilot.kite.position.set(0, 1.75, 0);
      pilot.kite.scale.setScalar(0.85);
    } else {
      pilot.body.position.set(0, 0, 0);
      pilot.kite.position.set(1.1, 2.35, -0.8);
      pilot.kite.scale.setScalar(0.45);
    }

    let raf = 0;
    const start = performance.now();
    function loop(now) {
      raf = requestAnimationFrame(loop);
      const t = (now - start) / 1000;
      const { yaw, zoom } = stateRef.current;

      if (focus === "kite") {
        pilot.kite.rotation.y = yaw + Math.sin(t * 1.1) * 0.12;
        pilot.kite.rotation.z = Math.sin(t * 2.4) * 0.06;
        cam.position.set(0, 1.65, 3.6 / zoom);
        cam.lookAt(0, 1.55, 0);
      } else {
        pilot.body.rotation.y = yaw + Math.PI;
        pilot.fly(t, 0, false, 0, 0.5);
        pilot.threadVisual.setVisible(false);
        cam.position.set(0, 1.35, 3.2 / zoom);
        cam.lookAt(0, 1.05, 0);
      }
      renderer.render(scene, cam);
    }
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      pilot.dispose();
      base.geometry.dispose();
      base.material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [style, focus]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: 210,
        borderRadius: 14,
        overflow: "hidden",
        border: "1px solid #8bb2e166",
        background: "#102544",
        marginBottom: 12,
        touchAction: "none",
        cursor: "grab",
      }}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        stateRef.current.drag = e.clientX;
      }}
      onPointerMove={(e) => {
        if (stateRef.current.drag === null) return;
        stateRef.current.yaw += (e.clientX - stateRef.current.drag) * 0.015;
        stateRef.current.drag = e.clientX;
      }}
      onPointerUp={() => {
        stateRef.current.drag = null;
      }}
      onPointerCancel={() => {
        stateRef.current.drag = null;
      }}
      onWheel={(e) => {
        stateRef.current.zoom = Math.max(
          0.65,
          Math.min(1.8, stateRef.current.zoom - Math.sign(e.deltaY) * 0.12),
        );
      }}
    >
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
      <small
        style={{
          position: "absolute",
          bottom: 6,
          left: 10,
          fontSize: 11,
          opacity: 0.8,
          pointerEvents: "none",
        }}
      >
        Drag to rotate 360° • Scroll to zoom
      </small>
    </div>
  );
}
