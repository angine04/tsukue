import {
  DESK_GEOMETRY_EVENT,
  type DeskLightCard,
  type DeskLightGeometry,
} from "./geometry";

const LIGHT_X = 0.275;
const LIGHT_Y = 0.2;
const PAPER_LIGHT_PROPERTY = "--desk-paper-light-transform";

const vertexSource = `#version 300 es
layout(location = 0) in vec2 position;
out vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

function fragmentSource(cardCapacity: number) {
  return `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 resolution;
uniform vec2 lightPosition;
uniform int cardCount;
uniform vec4 cards[${cardCapacity}];
uniform vec4 cardInverse[${cardCapacity}];
uniform float cardHeight[${cardCapacity}];
float roundedRectDistance(vec2 point, vec2 halfSize, float radius) {
  vec2 q = abs(point) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
void main() {
  vec2 p = vec2(uv.x * resolution.x, (1.0 - uv.y) * resolution.y);
  float shadow = 0.0;
  for (int i = 0; i < ${cardCapacity}; i++) {
    if (i >= cardCount) break;
    vec4 card = cards[i];
    vec4 inverse = cardInverse[i];
    float height = cardHeight[i];
    vec2 ray = normalize(card.xy - lightPosition + vec2(0.001));
    vec2 shadowCenter = card.xy + ray * height * 1.75;
    vec2 delta = p - shadowCenter;
    vec2 local = vec2(inverse.x * delta.x + inverse.y * delta.y,
                      inverse.z * delta.x + inverse.w * delta.y);
    float distance = roundedRectDistance(local, card.zw * 0.5 + vec2(2.0), 3.0);
    float softness = 5.0 + height * 0.34;
    float coverage = 1.0 - smoothstep(-softness, softness, distance);
    shadow = max(shadow, coverage * (0.20 + min(height, 42.0) * 0.0038));
  }
  color = vec4(0.0, 0.0, 0.0, shadow * 0.72);
}`;
}

type Resources = {
  program: WebGLProgram;
  buffer: WebGLBuffer;
  uniforms: {
    resolution: WebGLUniformLocation;
    lightPosition: WebGLUniformLocation;
    cardCount: WebGLUniformLocation;
    cards: WebGLUniformLocation;
    cardInverse: WebGLUniformLocation;
    cardHeight: WebGLUniformLocation;
  };
};

function makeShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.error(
    "Desk lighting shader compilation failed:",
    gl.getShaderInfoLog(shader),
  );
  gl.deleteShader(shader);
  return null;
}

function createResources(
  gl: WebGL2RenderingContext,
  capacity: number,
  sourceFactory: (capacity: number) => string,
): Resources | null {
  const vertex = makeShader(gl, gl.VERTEX_SHADER, vertexSource);
  if (!vertex) return null;
  const fragment = makeShader(gl, gl.FRAGMENT_SHADER, sourceFactory(capacity));
  if (!fragment) {
    gl.deleteShader(vertex);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(
      "Desk lighting shader link failed:",
      gl.getProgramInfoLog(program),
    );
    gl.deleteProgram(program);
    return null;
  }
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const resolution = uniform("resolution");
  const lightPosition = uniform("lightPosition");
  const cardCount = uniform("cardCount");
  const cards = uniform("cards[0]");
  const cardInverse = uniform("cardInverse[0]");
  const cardHeight = uniform("cardHeight[0]");
  if (
    [resolution, lightPosition, cardCount, cards, cardInverse, cardHeight].some(
      (value) => value === null,
    )
  ) {
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return {
    program,
    buffer,
    uniforms: {
      resolution: resolution!,
      lightPosition: lightPosition!,
      cardCount: cardCount!,
      cards: cards!,
      cardInverse: cardInverse!,
      cardHeight: cardHeight!,
    },
  };
}

export interface DeskLightingController {
  setPaused(paused: boolean): void;
  dispose(): void;
}

export interface DeskLightingOptions {
  fragmentSource?: (capacity: number) => string;
  lightPosition?: readonly [number, number];
  maxDpr?: number;
}

export function mountDeskLighting(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  geometry: DeskLightGeometry,
  options?: DeskLightingOptions,
): DeskLightingController | null {
  let gl: WebGL2RenderingContext | null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
  } catch {
    return null;
  }
  if (!gl || gl.isContextLost() || geometry.cards.length === 0) return null;

  const count = geometry.cards.length;
  const cardRects = new Float32Array(count * 4);
  const cardInverses = new Float32Array(count * 4);
  const cardHeights = new Float32Array(count);
  const light = new Float32Array(2);
  const faces = new Map<HTMLElement, { previous: string; transform: string }>();
  let resources: Resources | null = null;
  let failed = false;
  let paused = false;
  let inView = true;
  let visible = !document.hidden && stage.getClientRects().length > 0;
  let disposed = false;
  let viewWidth = 0;
  let viewHeight = 0;
  const setStatus = (status: "shader" | "css") => {
    if (status === "shader") {
      if (stage.dataset.deskRenderer !== status)
        stage.dataset.deskRenderer = status;
    } else if (stage.dataset.deskRenderer) delete stage.dataset.deskRenderer;
  };

  const clearPaperLighting = () => {
    for (const [face, saved] of faces) {
      if (!face.isConnected) continue;
      if (saved.previous)
        face.style.setProperty(PAPER_LIGHT_PROPERTY, saved.previous);
      else face.style.removeProperty(PAPER_LIGHT_PROPERTY);
    }
    faces.clear();
  };

  const initialize = () => {
    if (failed || !gl || gl.isContextLost()) return false;
    if (resources) return true;
    resources = createResources(
      gl,
      count,
      options?.fragmentSource ?? fragmentSource,
    );
    failed = !resources;
    return !failed;
  };

  const resize = () => {
    if (!gl) return false;
    const width = geometry.width;
    const height = geometry.height;
    if (!(width > 0 && height > 0)) return false;
    viewWidth = width;
    viewHeight = height;
    light[0] = (options?.lightPosition?.[0] ?? LIGHT_X) * width;
    light[1] = (options?.lightPosition?.[1] ?? LIGHT_Y) * height;
    const dpr = Math.min(window.devicePixelRatio || 1, options?.maxDpr ?? 1.5);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    return true;
  };

  const updatePaper = (
    card: DeskLightCard,
    inverse: Float32Array,
    offset: number,
  ) => {
    const face = stage.querySelector<HTMLElement>(
      `.desk-rail > [data-slot="${card.index}"] .desk-card`,
    );
    if (!face?.isConnected || card.width <= 0 || card.height <= 0) return;
    let saved = faces.get(face);
    if (!saved) {
      saved = {
        previous: face.style.getPropertyValue(PAPER_LIGHT_PROPERTY),
        transform: "",
      };
      faces.set(face, saved);
    }
    const dx = light[0] - card.x;
    const dy = light[1] - card.y;
    const localX = inverse[offset] * dx + inverse[offset + 1] * dy;
    const localY = inverse[offset + 2] * dx + inverse[offset + 3] * dy;
    const transform = `translate(${localX}px, ${localY}px) scale(${1 + (2 * Math.abs(localX)) / card.width}, ${1 + (2 * Math.abs(localY)) / card.height})`;
    if (transform !== saved.transform) {
      face.style.setProperty(PAPER_LIGHT_PROPERTY, transform);
      saved.transform = transform;
    }
  };

  const draw = (validate = false) => {
    if (
      disposed ||
      paused ||
      !visible ||
      geometry.width <= 0 ||
      geometry.height <= 0 ||
      !gl ||
      gl.isContextLost()
    )
      return false;
    for (const face of faces.keys()) {
      if (!face.isConnected) faces.delete(face);
    }
    const resizeNeeded =
      geometry.width !== viewWidth || geometry.height !== viewHeight;
    if (resizeNeeded && !resize()) return false;
    if (
      canvas.width === 0 ||
      canvas.height === 0 ||
      !initialize() ||
      !resources
    )
      return false;
    let countPresent = 0;
    for (const card of geometry.cards) {
      if (!card.present) continue;
      const offset = countPresent * 4;
      cardRects[offset] = card.x;
      cardRects[offset + 1] = card.y;
      cardRects[offset + 2] = card.width;
      cardRects[offset + 3] = card.height;
      const determinant = card.a * card.d - card.b * card.c;
      cardInverses[offset] = card.d / determinant;
      cardInverses[offset + 1] = -card.c / determinant;
      cardInverses[offset + 2] = -card.b / determinant;
      cardInverses[offset + 3] = card.a / determinant;
      cardHeights[countPresent] = 4 + card.lift;
      updatePaper(card, cardInverses, offset);
      countPresent += 1;
    }
    const current = resources;
    gl.viewport(0, 0, canvas.width, canvas.height);
    // Always clear the transparent framebuffer before drawing. Some browsers
    // preserve discarded compositor tiles between frames, which leaves stale
    // shadow silhouettes after a fast wheel or drag gesture.
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(current.program);
    gl.uniform2f(current.uniforms.resolution, viewWidth, viewHeight);
    gl.uniform2fv(current.uniforms.lightPosition, light);
    gl.uniform1i(current.uniforms.cardCount, countPresent);
    gl.uniform4fv(current.uniforms.cards, cardRects);
    gl.uniform4fv(current.uniforms.cardInverse, cardInverses);
    gl.uniform1fv(current.uniforms.cardHeight, cardHeights);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if ((validate || resizeNeeded) && gl.getError() !== gl.NO_ERROR) {
      failed = true;
      setStatus("css");
      clearPaperLighting();
      return false;
    }
    setStatus("shader");
    return true;
  };

  const onGeometry = () => {
    if (!paused) draw();
  };
  const onVisibility = () => {
    visible = inView && !document.hidden && stage.getClientRects().length > 0;
    if (visible && !paused) {
      resize();
      draw(true);
    } else {
      setStatus("css");
      clearPaperLighting();
    }
  };
  const onContextLost = (event: Event) => {
    event.preventDefault();
    resources = null;
    setStatus("css");
    clearPaperLighting();
  };
  const onContextRestored = () => {
    resources = null;
    failed = false;
    visible = inView && !document.hidden && stage.getClientRects().length > 0;
    if (paused || !visible) return;
    resize();
    draw(true);
  };

  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  stage.addEventListener(DESK_GEOMETRY_EVENT, onGeometry);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("resize", onVisibility, { passive: true });
  if (!initialize()) {
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    stage.removeEventListener(DESK_GEOMETRY_EVENT, onGeometry);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", onVisibility);
    return null;
  }
  const intersection = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    onVisibility();
  });
  intersection.observe(stage);
  resize();
  draw(true);

  return {
    setPaused(nextPaused) {
      if (paused === nextPaused) return;
      paused = nextPaused;
      if (paused) {
        setStatus("css");
        clearPaperLighting();
      } else {
        resize();
        draw(true);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      stage.removeEventListener(DESK_GEOMETRY_EVENT, onGeometry);
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onVisibility);
      if (resources && gl) {
        gl.deleteBuffer(resources.buffer);
        gl.deleteProgram(resources.program);
      }
      resources = null;
      clearPaperLighting();
      setStatus("css");
    },
  };
}
