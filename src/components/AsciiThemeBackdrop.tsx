"use client";

import { useEffect, useRef } from "react";
import type { UiTheme } from "@/lib/reading-storage";

interface AsciiThemeBackdropProps {
  theme: UiTheme;
}

const LAGOON_GLYPHS = [" ", ".", "·", "~", "≈", "+", "*", "░", "▒"];
const SAKURA_GLYPHS = [" ", ".", "·", "˚", "✦", "❀", "✿"];

export function AsciiThemeBackdrop({ theme }: AsciiThemeBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (theme === "obsidian") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    const cell = 18;

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame(tSec: number) {
      if (!ctx || width <= 0 || height <= 0) return;

      if (theme === "lagoon-ascii") {
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, "#051923");
        bgGrad.addColorStop(0.5, "#072836");
        bgGrad.addColorStop(1, "#04121b");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, width, height);
        bgGrad.addColorStop(0, "#0d0814");
        bgGrad.addColorStop(0.55, "#150b1e");
        bgGrad.addColorStop(1, "#08060c");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);
      }

      const cols = Math.ceil(width / cell);
      const rows = Math.ceil(height / cell);
      ctx.font = `600 12px var(--font-mono), monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const nx = c / Math.max(1, cols);
          const ny = r / Math.max(1, rows);

          if (theme === "lagoon-ascii") {
            const wave =
              Math.sin(c * 0.24 + tSec * 1.15) * 0.5 +
              Math.cos(r * 0.32 - tSec * 0.85) * 0.5;
            const reefPatch =
              Math.sin(c * 0.19 - r * 0.14 + 1.3) * Math.cos(r * 0.21 + 0.7);

            // Accent coral/amber mosaic clusters on flanks, keeping center darker for text legibility
            const edgeFactor = Math.abs(nx - 0.5) * 2;
            if (reefPatch > 0.72 && edgeFactor > 0.35) {
              ctx.fillStyle =
                reefPatch > 0.84
                  ? "rgba(244, 63, 94, 0.34)"
                  : "rgba(251, 191, 36, 0.26)";
              ctx.fillRect(c * cell + 2, r * cell + 2, cell - 4, cell - 4);
              ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
              ctx.fillText(
                reefPatch > 0.84 ? "✦" : "░",
                c * cell + cell / 2,
                r * cell + cell / 2
              );
              continue;
            }

            const level = Math.max(0, Math.min(1, (wave + 1) * 0.5));
            const glyphIdx = Math.floor(level * (LAGOON_GLYPHS.length - 1));
            const glyph = LAGOON_GLYPHS[glyphIdx];
            if (glyph === " ") continue;

            const alpha = (0.14 + level * 0.24) * (0.65 + edgeFactor * 0.35);
            ctx.fillStyle =
              level > 0.72
                ? `rgba(103, 232, 249, ${alpha.toFixed(3)})`
                : `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
            ctx.fillText(glyph, c * cell + cell / 2, r * cell + cell / 2);
          } else {
            // Sakura ASCII night drift
            const driftX = c - tSec * 1.6 + Math.sin(r * 0.35 + tSec * 0.6) * 1.2;
            const driftY = r - tSec * 2.2;
            const petal =
              Math.sin(driftX * 0.42 + 0.5) * Math.cos(driftY * 0.38 - 0.3);
            if (petal < 0.38) continue;

            const gIdx = Math.min(
              SAKURA_GLYPHS.length - 1,
              Math.floor(((petal - 0.38) / 0.62) * SAKURA_GLYPHS.length)
            );
            const glyph = SAKURA_GLYPHS[gIdx];
            if (glyph === " ") continue;

            const edgeFactor = Math.abs(nx - 0.5) * 2;
            const alpha = (0.16 + petal * 0.28) * (0.55 + edgeFactor * 0.45);
            ctx.fillStyle =
              petal > 0.78
                ? `rgba(251, 113, 133, ${alpha.toFixed(3)})`
                : `rgba(244, 114, 182, ${(alpha * 0.8).toFixed(3)})`;
            if (ny < 0.96) {
              ctx.fillText(glyph, c * cell + cell / 2, r * cell + cell / 2);
            }
          }
        }
      }
    }

    resize();
    let lastDraw = 0;

    function tick(now: number) {
      if (document.hidden || reducedMotion) return;
      if (now - lastDraw >= 33) {
        lastDraw = now;
        drawFrame(now / 1000);
      }
      rafId = window.requestAnimationFrame(tick);
    }

    drawFrame(0.8);
    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    function onVisibilityChange() {
      if (document.hidden) {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!reducedMotion && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function onMotionChange(e: MediaQueryListEvent) {
      reducedMotion = e.matches;
      if (reducedMotion && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        drawFrame(0.8);
      } else if (!reducedMotion && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, [theme]);

  if (theme === "obsidian") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07070b]"
      >
        <div className="absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-rose-600/12 blur-[120px]" />
        <div className="absolute top-1/3 -right-32 h-[320px] w-[360px] rounded-full bg-indigo-600/10 blur-[110px]" />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
