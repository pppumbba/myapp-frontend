import { useEffect, useRef, type RefObject } from 'react';
import type { MenuGradient } from '../lib/menuStyle';

/*
 * Liquid glass: the backdrop seen through a slab of glass that bends it at the rim (refraction
 * with a little colour fringing), lights the edge and tints the middle so text on it reads.
 * WebGL can only bend a picture it holds, so the backdrop (the app's picture, else the style's
 * gradient, else the frame's colour) is painted into a texture; live page content is not.
 * It draws only when something changes: a resize, the pointer moving over it, a theme switch.
 *
 * The optics follow the panel glass of Liquid Glass System by Hasib (HM-dev3),
 * https://github.com/HM-dev3/liquid-glass, MIT licence, Copyright (c) 2026 Hasib (HM-dev3).
 */

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos.x * 2.0 - 1.0, 1.0 - a_pos.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_bg;
uniform vec4 u_rect;    // the glass inside the backdrop, 0..1: x, y, w, h
uniform vec2 u_size;    // the glass in px
uniform float u_radius; // corner radius in px
uniform vec2 u_tilt;
uniform vec3 u_tint;
uniform float u_veil;
uniform float u_light;  // 1 on a light backdrop: darker rims instead of white
uniform float u_zoom;   // a lens: how much it magnifies what is under its middle
uniform float u_frost;  // blur in px
uniform float u_boost;  // 0..1: light drawn on the glass itself, so it shows even over a plain colour

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 sampleBg(vec2 uv, vec2 r) {
  vec3 acc = vec3(0.0);
  acc += texture2D(u_bg, clamp(uv + r, 0.002, 0.998)).rgb;
  acc += texture2D(u_bg, clamp(uv - r, 0.002, 0.998)).rgb;
  acc += texture2D(u_bg, clamp(uv + vec2(r.x, -r.y), 0.002, 0.998)).rgb;
  acc += texture2D(u_bg, clamp(uv + vec2(-r.x, r.y), 0.002, 0.998)).rgb;
  return acc * 0.25;
}

void main() {
  // In px from the centre, so the bevel is the same width on a tall menu and a small pill.
  vec2 p = (v_uv - 0.5) * u_size;
  vec2 halfExt = u_size * 0.5;
  float rad = min(u_radius, min(halfExt.x, halfExt.y));
  float d = sdRoundedBox(p, halfExt, rad);
  float alpha = 1.0 - smoothstep(-0.75, 0.75, d);
  if (alpha <= 0.001) discard;

  float bevel = min(22.0, min(u_size.x, u_size.y) * 0.4);
  float edgeDist = clamp(-d / bevel, 0.0, 1.0);
  vec2 baseUV = u_rect.xy + v_uv * u_rect.zw;
  // A lens pulls the backdrop in towards its middle, so it looks magnified.
  baseUV += (v_uv - 0.5) * u_rect.zw * (-u_zoom * (1.0 - edgeDist * 0.38));
  // One px of the glass in the texture, x and y.
  vec2 px = u_rect.zw / u_size;
  vec2 blur = px * max(u_frost, 0.01);

  // The surface normal: flat inside, curving down over the bevel.
  float eps = 1.0;
  vec2 grad = vec2(
    sdRoundedBox(p + vec2(eps, 0.0), halfExt, rad) - d,
    sdRoundedBox(p + vec2(0.0, eps), halfExt, rad) - d
  );
  grad = length(grad) > 0.0001 ? normalize(grad) : vec2(0.0);
  float slope = pow(1.0 - edgeDist, 1.35) * 0.9;
  vec3 N = normalize(vec3(grad * slope, sqrt(max(0.08, 1.0 - slope * slope))));
  vec3 V = normalize(vec3(u_tilt * 0.34, 1.0));

  // Refraction, each colour bent a little differently at the rim.
  // Up to about 40 px of bend at the very edge.
  vec2 strength = px * 90.0;
  vec3 col;
  if (edgeDist > 0.98) {
    col = sampleBg(baseUV, blur);
  } else {
    float ior = 1.5;
    float disp = 0.03;
    vec3 rR = refract(-V, N, 1.0 / (ior - disp));
    vec3 rG = refract(-V, N, 1.0 / ior);
    vec3 rB = refract(-V, N, 1.0 / (ior + disp));
    col.r = sampleBg(baseUV + rR.xy * strength, blur).r;
    col.g = sampleBg(baseUV + rG.xy * strength, blur).g;
    col.b = sampleBg(baseUV + rB.xy * strength, blur).b;
  }

  // The menu's colour over the middle keeps its text readable; the rim stays clearer.
  col = mix(col, u_tint, u_veil * mix(0.45, 1.0, edgeDist));

  // Light: a rim hairline, a Fresnel glow at the edge and a soft highlight.
  vec3 L = normalize(vec3(-0.45, -0.6, 0.65));
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 84.0) * 0.4;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.4;
  float rim = smoothstep(0.09, 0.0, abs(edgeDist - 0.045));
  float lightBias = clamp(dot(N.xy, normalize(L.xy)) * 0.5 + 0.55, 0.22, 1.15);
  vec3 rimColour = u_light > 0.5 ? vec3(0.15, 0.15, 0.18) : vec3(1.0);
  col += vec3(0.98, 0.99, 1.0) * fresnel * 0.55 * (1.0 + u_boost) + vec3(spec) * (1.0 + u_boost);
  col += rimColour * rim * lightBias * 0.3;
  if (u_light > 0.5) col -= vec3((1.0 - smoothstep(0.0, 0.24, edgeDist)) * 0.06);

  // Boosted: the glass shows by its own light, not only by what it bends (a lens over a plain menu).
  if (u_boost > 0.001) {
    // Which way the edge faces: 1 towards the light (top left), 0 away from it.
    float lit = clamp(dot(grad, normalize(vec2(-0.6, -0.8))) * 0.5 + 0.5, 0.0, 1.0);
    // The thick wall near the edge darkens what is seen through it.
    float wall = 1.0 - smoothstep(0.0, 0.6, edgeDist);
    col *= 1.0 - wall * u_boost * (u_light > 0.5 ? 0.12 : 0.07);
    // A bright line just inside the rim, strongest on the lit side.
    float inner = smoothstep(0.14, 0.0, abs(edgeDist - 0.17));
    col += vec3(1.0) * inner * (0.12 + 0.5 * lit * lit) * u_boost;
    // A darker hairline at the very edge on the side away from the light.
    float outer = smoothstep(0.07, 0.0, abs(edgeDist - 0.03));
    col = mix(col, col * (u_light > 0.5 ? 0.6 : 0.4), outer * (1.0 - lit) * 0.7 * u_boost);
    // A soft sheen over the top half.
    float sheen = 1.0 - smoothstep(-halfExt.y, halfExt.y * 0.15, p.y);
    col += vec3(1.0) * sheen * edgeDist * 0.09 * u_boost;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}`;

/** Fired on a LiquidGlass's parent when it starts an animation, so the glass redraws as it moves. */
const LIQUID_MOVE = 'liquid-move';

/** Call after animating an element holding a LiquidGlass (el.animate), so the glass follows it frame by frame. */
export const liquidMove = (el: Element) => el.dispatchEvent(new Event(LIQUID_MOVE));

/** Fired on a LiquidGlass's parent after moving it by hand (a style change in a frame), for one redraw. */
const LIQUID_FRAME = 'liquid-frame';
export const liquidFrame = (el: Element) => el.dispatchEvent(new Event(LIQUID_FRAME));

/**
 * Calls [onFrame] whenever [el] moves: once per liquidFrame, and every frame while it is animated
 * after a liquidMove. Answers the clean-up.
 */
export function onLiquidMotion(el: Element, onFrame: () => void): () => void {
  let moving = 0;
  const follow = () => {
    onFrame();
    moving = el.getAnimations().some((a) => a.playState === 'running') ? requestAnimationFrame(follow) : 0;
  };
  const onMoveStart = () => {
    if (!moving) moving = requestAnimationFrame(follow);
  };
  el.addEventListener(LIQUID_MOVE, onMoveStart);
  el.addEventListener(LIQUID_FRAME, onFrame);
  return () => {
    if (moving) cancelAnimationFrame(moving);
    el.removeEventListener(LIQUID_MOVE, onMoveStart);
    el.removeEventListener(LIQUID_FRAME, onFrame);
  };
}

let support: boolean | null = null;

/** Whether this browser can draw liquid glass (WebGL); the menu falls back to frosted glass otherwise. */
export function canUseLiquidGlass(): boolean {
  if (support === null) {
    try {
      support = typeof document !== 'undefined' && !!document.createElement('canvas').getContext('webgl');
    } catch {
      support = false;
    }
  }
  return support;
}

/** Any CSS colour as 0..1 rgb, read back from a one-pixel canvas (so oklch, color-mix and var-free strings all work). */
function toRgb(colour: string, fallback: [number, number, number]): [number, number, number] {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !colour.trim()) return fallback;
  ctx.fillStyle = `rgb(${fallback.map((c) => Math.round(c * 255)).join(' ')})`;
  ctx.fillStyle = colour.trim();
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

const rgbCss = ([r, g, b]: [number, number, number], a = 1) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`;
const lum = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** A gradient end as a CSS colour: brand is the theme's, read where the backdrop paints. */
const endColour = (end: string, at: Element) => (end === 'brand' ? getComputedStyle(at).getPropertyValue('--color-brand-600') || '#4f46e5' : end);

function loadPicture(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // The texture needs the picture's pixels, so it must come with CORS when it is on another host.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Paints the backdrop as the page shows it, at w × h: the picture covering it under the same
 * veil AppSidebar lays on it, else the gradient (CSS angles: 0 points up, 90 right), else a colour.
 */
function paintBackdrop(w: number, h: number, frame: Element, picture: HTMLImageElement | null, gradient: MenuGradient | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d')!;
  const style = getComputedStyle(frame);
  const page = toRgb(style.getPropertyValue('--color-bg-primary'), [1, 1, 1]);
  if (picture) {
    const scale = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
    const pw = picture.naturalWidth * scale;
    const ph = picture.naturalHeight * scale;
    ctx.drawImage(picture, (w - pw) / 2, (h - ph) / 2, pw, ph);
    ctx.fillStyle = rgbCss(page, 0.55);
    ctx.fillRect(0, 0, w, h);
  } else if (gradient) {
    const a = (gradient.angle * Math.PI) / 180;
    const len = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
    const dx = (Math.sin(a) * len) / 2;
    const dy = (-Math.cos(a) * len) / 2;
    const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
    g.addColorStop(0, rgbCss(toRgb(endColour(gradient.from, frame), [0.31, 0.27, 0.9])));
    g.addColorStop(1, rgbCss(toRgb(endColour(gradient.to, frame), [0.93, 0.28, 0.6])));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else {
    const bg = style.backgroundColor;
    ctx.fillStyle = bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : rgbCss(toRgb(style.getPropertyValue('--color-bg-secondary'), [0.98, 0.98, 0.98]));
    ctx.fillRect(0, 0, w, h);
  }
  return canvas;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
  return shader;
}

/**
 * A liquid glass layer filling its parent (which needs `relative isolate` and no background of
 * its own on the screens where it shows). The backdrop paints the viewport (a fixed backdrop, as in
 * an app) unless `frameRef` names the element it covers (the designer's preview).
 */
export function LiquidGlass({
  picture = null,
  gradient = null,
  tint = 'white',
  veil = 0.6,
  zoom = 0,
  frost = 5,
  boost = 0,
  frameRef,
  className = '',
}: {
  /** The app's background picture (a URL); wins over the gradient, as it does on the page. */
  picture?: string | null;
  gradient?: MenuGradient | null;
  /** The colour laid over the middle so text on it reads: the parent's --menu-solid, else this. */
  tint?: string;
  /** How much of that colour, 0..1. */
  veil?: number;
  /** Magnifies the middle, 0..0.16: a lens (the springing current-item mark). */
  zoom?: number;
  /** Blur in px; a lens stays clear. */
  frost?: number;
  /** 0..1: draws light on the glass itself (rim lines, sheen, wall shading), so it shows over a plain colour. */
  boost?: number;
  frameRef?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gradientKey = gradient ? `${gradient.from}|${gradient.to}|${gradient.angle}` : '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return;

    let program: WebGLProgram;
    try {
      program = gl.createProgram()!;
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    } catch {
      return;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, 'a_pos');
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const uRect = u('u_rect');
    const uSize = u('u_size');
    const uRadius = u('u_radius');
    const uTilt = u('u_tilt');
    const uTint = u('u_tint');
    const uVeil = u('u_veil');
    const uLight = u('u_light');
    const uZoom = u('u_zoom');
    const uFrost = u('u_frost');
    const uBoost = u('u_boost');
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let live = true;
    let image: HTMLImageElement | null = null;
    let textureSize = '';
    let lightBackdrop = false;
    let tilt: [number, number] = [0, 0];
    let frame = 0;

    const frameBox = () => {
      const el = frameRef?.current;
      if (el) return el.getBoundingClientRect();
      return new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    };

    /** (Re)paints the backdrop texture when the frame's size, the theme or the picture changed. */
    const refreshTexture = (force: boolean) => {
      const box = frameBox();
      // Half resolution is plenty: the middle is blurred and the rim bends it anyway.
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75;
      const w = Math.round(box.width * scale);
      const h = Math.round(box.height * scale);
      const key = `${w}x${h}`;
      if (!force && key === textureSize) return;
      textureSize = key;
      const el = frameRef?.current ?? canvas.closest('[data-menu-backdrop]') ?? document.documentElement;
      const source = paintBackdrop(w, h, el, image, gradient);
      const px = source.getContext('2d')!.getImageData(Math.floor(w / 2), Math.floor(h / 2), 1, 1).data;
      lightBackdrop = lum([px[0] / 255, px[1] / 255, px[2] / 255]) > 0.6;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    };

    const draw = (forceTexture = false) => {
      frame = 0;
      if (!live) return;
      // Where it sits as seen (a springing lens is moved and stretched by transforms), but drawn
      // at its own size, so a stretch doesn't resize the canvas every frame.
      const rect = canvas.getBoundingClientRect();
      const ownW = canvas.offsetWidth;
      const ownH = canvas.offsetHeight;
      if (rect.width < 1 || rect.height < 1 || ownW < 1 || ownH < 1) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(ownW * dpr);
      const h = Math.round(ownH * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      refreshTexture(forceTexture);
      const box = frameBox();
      const parent = canvas.parentElement;
      const radius = parent ? parseFloat(getComputedStyle(parent).borderTopLeftRadius) || 0 : 0;
      const colour = toRgb(parent ? getComputedStyle(parent).getPropertyValue('--menu-solid') || tint : tint, [1, 1, 1]);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(uRect, (rect.left - box.left) / box.width, (rect.top - box.top) / box.height, rect.width / box.width, rect.height / box.height);
      gl.uniform2f(uSize, ownW, ownH);
      gl.uniform1f(uRadius, radius);
      gl.uniform2f(uTilt, tilt[0], tilt[1]);
      gl.uniform3f(uTint, colour[0], colour[1], colour[2]);
      // A dark tint over a light backdrop mixes out to mid grey, too light for the dark menu's
      // light text: thicken the veil there so dark glass reads dark.
      const darkOverLight = lightBackdrop && lum(colour) < 0.2;
      gl.uniform1f(uVeil, darkOverLight ? veil + (1 - veil) * 0.6 : veil);
      gl.uniform1f(uLight, lightBackdrop ? 1 : 0);
      gl.uniform1f(uZoom, zoom);
      gl.uniform1f(uFrost, frost);
      gl.uniform1f(uBoost, boost);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
    const schedule = (forceTexture = false) => {
      if (forceTexture) textureSize = '';
      if (!frame) frame = requestAnimationFrame(() => draw());
    };

    const resize = new ResizeObserver(() => schedule());
    resize.observe(canvas);
    const frameEl = frameRef?.current;
    if (frameEl) resize.observe(frameEl);
    const onWindow = () => schedule();
    window.addEventListener('resize', onWindow);
    // A theme or light/dark switch changes the colours on <html>.
    const themes = new MutationObserver(() => schedule(true));
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    // So does a new menu style on the element that sets the tint (--menu-solid), e.g. dark → light.
    const parent = canvas.parentElement;
    const tintHost = parent?.closest('[style*="--menu-solid"]');
    if (tintHost) themes.observe(tintHost, { attributes: true, attributeFilter: ['class', 'style'] });

    // The highlight follows the pointer a little, unless motion is turned down.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      tilt = [((e.clientX - r.left) / r.width - 0.5) * 0.6, ((e.clientY - r.top) / r.height - 0.5) * 0.6];
      schedule();
    };
    const onLeave = () => {
      tilt = [0, 0];
      schedule();
    };
    if (parent && !still) {
      parent.addEventListener('pointermove', onMove);
      parent.addEventListener('pointerleave', onLeave);
    }

    // A list scrolling moves a lens over the backdrop.
    window.addEventListener('scroll', onWindow, { capture: true, passive: true });

    // While the parent moves (the lens springing or following the pointer), draw with it.
    const stopMotion = parent ? onLiquidMotion(parent, () => draw()) : null;

    const onLost = (e: Event) => e.preventDefault();
    canvas.addEventListener('webglcontextlost', onLost);

    if (picture) {
      loadPicture(picture).then((img) => {
        if (!live) return;
        image = img;
        schedule(true);
      });
    }
    schedule(true);

    return () => {
      live = false;
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onWindow, { capture: true });
      stopMotion?.();
      resize.disconnect();
      themes.disconnect();
      window.removeEventListener('resize', onWindow);
      parent?.removeEventListener('pointermove', onMove);
      parent?.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
    // gradient is read through gradientKey, so a new object with the same colours doesn't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture, gradientKey, tint, veil, zoom, frost, boost, frameRef]);

  return <canvas ref={canvasRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 size-full ${className}`} />;
}
