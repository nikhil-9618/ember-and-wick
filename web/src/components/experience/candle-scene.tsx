"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The 3D candle on /experience.
 *
 * A procedural candle — glass vessel, wax, wooden wick, flame, embers — built
 * with Three.js only. There is no model download, so the scene adds one small
 * JavaScript chunk and no binary asset. It rotates with scroll, leans towards
 * the pointer on a desktop, and pauses when it is off screen or the tab is
 * hidden.
 *
 * Fallbacks: reduced motion, no WebGL, or a failed context show a still image
 * instead. The storefront remains fully usable in every case.
 */
export function CandleScene({ poster = "/images/products/amber.jpg" }: { poster?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.matchMedia("(max-width: 767px)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (reduce) {
      setFallback(true);
      return;
    }

    let disposed = false;
    let frame = 0;
    let cleanup: (() => void) | null = null;

    (async () => {
      const THREE = await import("three");
      if (disposed) return;

      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: !small,
          powerPreference: "high-performance",
        });
      } catch {
        setFallback(true);
        return;
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.3 : 1.75));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
      camera.position.set(0, 0.45, 5.6);

      const group = new THREE.Group();
      group.scale.setScalar(small ? 0.52 : 0.8);
      group.position.x = small ? 0 : 1.0;
      group.position.y = small ? -0.12 : -0.1;
      scene.add(group);

      // Warm key light and a cool rim keep the glass readable on dark ivory.
      scene.add(new THREE.HemisphereLight(0xfff2e2, 0x2b1c12, 1.1));
      const key = new THREE.DirectionalLight(0xffd9ae, 1.5);
      key.position.set(-2.4, 3.2, 2.6);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xc9d4e4, 0.7);
      rim.position.set(2.8, 1.4, -2.2);
      scene.add(rim);

      // Glass vessel
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.92, 0.86, 1.9, 64, 1, true),
        new THREE.MeshPhysicalMaterial({
          color: 0xf7ead6,
          metalness: 0,
          roughness: 0.06,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      group.add(glass);

      const rimRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.92, 0.018, 8, 72),
        new THREE.MeshStandardMaterial({ color: 0xf3e2c8, roughness: 0.2, metalness: 0.1 }),
      );
      rimRing.rotation.x = Math.PI / 2;
      rimRing.position.y = 0.95;
      group.add(rimRing);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.87, 0.87, 0.045, 64),
        new THREE.MeshPhysicalMaterial({
          color: 0xefe0c8,
          roughness: 0.12,
          transparent: true,
          opacity: 0.35,
        }),
      );
      base.position.y = -0.95;
      group.add(base);

      // Wax
      const wax = new THREE.Mesh(
        new THREE.CylinderGeometry(0.855, 0.855, 1.42, 64),
        new THREE.MeshStandardMaterial({
          color: 0xdfc49a,
          roughness: 0.88,
          metalness: 0,
          emissive: 0x3a1c08,
          emissiveIntensity: 0.22,
        }),
      );
      wax.position.y = -0.2;
      group.add(wax);

      // A slightly darker top surface reads as set wax, not a flat cylinder.
      const waxTop = new THREE.Mesh(
        new THREE.CircleGeometry(0.85, 64),
        new THREE.MeshStandardMaterial({ color: 0xd3b487, roughness: 0.95 }),
      );
      waxTop.rotation.x = -Math.PI / 2;
      waxTop.position.y = 0.512;
      group.add(waxTop);

      // Wooden wick
      const wickMaterial = new THREE.MeshStandardMaterial({ color: 0x3a2317, roughness: 0.95 });
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.46, 6), wickMaterial);
      wick.position.y = 0.72;
      group.add(wick);

      // Flame: two additive cones read as a soft core and a warm halo.
      const flame = new THREE.Group();
      flame.position.y = 0.98;
      const outerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.55, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff8a3d,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      outerFlame.position.y = 0.14;
      const innerFlame = new THREE.Mesh(
        new THREE.ConeGeometry(0.026, 0.13, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffe6b8,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      innerFlame.position.y = 0.03;
      flame.add(outerFlame, innerFlame);

      // Canvas glow behind the flame (cheap, no post-processing).
      const glowCanvas = document.createElement("canvas");
      glowCanvas.width = 128;
      glowCanvas.height = 128;
      const glowContext = glowCanvas.getContext("2d");
      if (glowContext) {
        const gradient = glowContext.createRadialGradient(64, 64, 2, 64, 64, 64);
        gradient.addColorStop(0, "rgba(255,214,160,0.85)");
        gradient.addColorStop(0.45, "rgba(255,150,70,0.22)");
        gradient.addColorStop(1, "rgba(255,120,40,0)");
        glowContext.fillStyle = gradient;
        glowContext.fillRect(0, 0, 128, 128);
      }
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: new THREE.CanvasTexture(glowCanvas),
          blending: THREE.AdditiveBlending,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        }),
      );
      glow.scale.set(1.2, 1.2, 1);
      glow.position.y = 0.18;
      flame.add(glow);
      group.add(flame);

      const flameLight = new THREE.PointLight(0xffa34d, 3.2, 9, 2);
      flameLight.position.set(0, 1.05, 0.15);
      group.add(flameLight);

      // Contact shadow under the vessel.
      const shadowCanvas = document.createElement("canvas");
      shadowCanvas.width = 256;
      shadowCanvas.height = 256;
      const shadowContext = shadowCanvas.getContext("2d");
      if (shadowContext) {
        const gradient = shadowContext.createRadialGradient(128, 128, 8, 128, 128, 126);
        gradient.addColorStop(0, "rgba(20,12,8,0.55)");
        gradient.addColorStop(0.5, "rgba(20,12,8,0.24)");
        gradient.addColorStop(1, "rgba(20,12,8,0)");
        shadowContext.fillStyle = gradient;
        shadowContext.fillRect(0, 0, 256, 256);
      }
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 3.4),
        new THREE.MeshBasicMaterial({
          map: new THREE.CanvasTexture(shadowCanvas),
          transparent: true,
          depthWrite: false,
        }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -1.03;
      scene.add(shadow);

      // Floating dust / embers.
      const particleCount = small ? 70 : 160;
      const positions = new Float32Array(particleCount * 3);
      const speeds = new Float32Array(particleCount);
      for (let index = 0; index < particleCount; index += 1) {
        positions[index * 3] = (Math.random() - 0.5) * 5;
        positions[index * 3 + 1] = (Math.random() - 0.5) * 3.6;
        positions[index * 3 + 2] = (Math.random() - 0.5) * 3;
        speeds[index] = 0.05 + Math.random() * 0.11;
      }
      const particleGeometry = new THREE.BufferGeometry();
      particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const particles = new THREE.Points(
        particleGeometry,
        new THREE.PointsMaterial({
          color: 0xffd9a0,
          size: 0.018,
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      scene.add(particles);

      // Scroll: the candle turns while the hero is pinned.
      let progress = 0;
      const track = wrap.closest("[data-candle-track]") as HTMLElement | null;
      const onScroll = () => {
        if (!track) return;
        const rect = track.getBoundingClientRect();
        const travel = Math.max(1, rect.height - window.innerHeight);
        progress = Math.min(1, Math.max(0, -rect.top / travel));
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });

      // Pointer lean, desktop only.
      let pointerX = 0;
      let pointerY = 0;
      const onPointer = (event: PointerEvent) => {
        pointerX = (event.clientX / window.innerWidth) * 2 - 1;
        pointerY = (event.clientY / window.innerHeight) * 2 - 1;
      };
      if (!coarse) window.addEventListener("pointermove", onPointer, { passive: true });

      const resize = () => {
        const width = wrap.clientWidth || 1;
        const height = wrap.clientHeight || 1;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      resize();
      const resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(wrap);

      let visible = true;
      const visibilityObserver = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      });
      visibilityObserver.observe(wrap);
      const onVisibility = () => {
        visible = !document.hidden;
      };
      document.addEventListener("visibilitychange", onVisibility);

      const clock = new THREE.Clock();
      const animate = () => {
        frame = requestAnimationFrame(animate);
        if (!visible) return;
        const time = clock.getElapsedTime();

        const swayX = Math.sin(time * 0.9) * 0.02 + Math.sin(time * 2.3) * 0.008;
        const swayZ = Math.cos(time * 0.7) * 0.018;
        const stretch = 1 + Math.sin(time * 7.1) * 0.06 + Math.sin(time * 3.3) * 0.03;

        group.rotation.y = -0.55 + progress * 2.3 + pointerX * 0.16;
        group.rotation.x = pointerY * 0.05 + Math.sin(time * 0.5) * 0.012;
        group.position.y = (small ? -0.12 : -0.04) + progress * 0.1;

        // On a phone the canvas only covers the lower part of the hero, so the
        // camera sits closer and looks straight through the candle's centre.
        camera.position.z = (small ? 4.3 : 6.5) - progress * 0.5;
        camera.position.y = 0.45 + progress * 0.3;
        camera.lookAt(small ? 0 : 0.45, small ? -0.1 : 0.2, 0);

        flame.rotation.z = swayX;
        flame.rotation.x = swayZ;
        outerFlame.scale.set(1, stretch, 1);
        innerFlame.scale.set(1, 1 + (stretch - 1) * 0.7, 1);
        flameLight.intensity = 2.9 + Math.sin(time * 8.2) * 0.25 + Math.sin(time * 13.7) * 0.12;
        glow.scale.setScalar(1.45 + Math.sin(time * 5.5) * 0.06);

        const positionAttribute = particleGeometry.getAttribute("position") as import("three").BufferAttribute;
        for (let index = 0; index < particleCount; index += 1) {
          const y = positionAttribute.getY(index) + (speeds[index] ?? 0.06) * 0.006;
          positionAttribute.setY(index, y > 1.9 ? -1.8 : y);
        }
        positionAttribute.needsUpdate = true;

        renderer.render(scene, camera);
      };
      animate();

      cleanup = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onPointer);
        document.removeEventListener("visibilitychange", onVisibility);
        resizeObserver.disconnect();
        visibilityObserver.disconnect();
        scene.traverse((object) => {
          const mesh = object as import("three").Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const material = mesh.material as import("three").Material | import("three").Material[] | undefined;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material?.dispose();
        });
        renderer.dispose();
      };
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, []);

  return (
    <div ref={wrapRef} className="absolute inset-0 z-0" aria-hidden="true">
      {fallback ? (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-80"
          style={{ backgroundImage: `url(${poster})` }}
        />
      ) : (
        <>
          <div className="xp-hero-glow absolute inset-0" />
          <canvas ref={canvasRef} className="relative z-10 block h-full w-full" />
        </>
      )}
    </div>
  );
}
