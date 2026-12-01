import "./candidate-material.css";
import { mountDeskLighting, type DeskLightingController } from "./shader";
import type { DeskLightGeometry } from "./geometry";

export type LightingCandidate = "window" | "afternoon" | "lamp";

const candidateSourcePosition: Record<
  LightingCandidate,
  readonly [number, number]
> = {
  window: [0.28, 0.18],
  afternoon: [-1.15, 0.12],
  lamp: [0.79, 0.16],
};

function createCandidateFragmentSource(
  candidate: LightingCandidate,
  capacity: number,
) {
  const castShadow =
    candidate === "window"
      ? `(
        sampleShadow(p, card, inverse, height, source + vec2(-0.16, -0.08) * resolution, 8.0) +
        sampleShadow(p, card, inverse, height, source + vec2(0.16, -0.08) * resolution, 8.0) +
        sampleShadow(p, card, inverse, height, source + vec2(-0.16, 0.08) * resolution, 8.0) +
        sampleShadow(p, card, inverse, height, source + vec2(0.16, 0.08) * resolution, 8.0)
      ) * 0.25`
      : `sampleShadow(p, card, inverse, height, source, ${candidate === "afternoon" ? "4.5" : "7.0"})`;
  const extraLighting =
    candidate === "lamp"
      ? `
  float lampDistance = length((p - source) / (resolution * vec2(0.28, 0.32)));
  float pool = 1.0 - smoothstep(0.66, 1.18, lampDistance);
  shadow = max(shadow, (1.0 - pool) * 0.16);`
      : "";
  const shadowReach =
    candidate === "window" ? "1.65" : candidate === "afternoon" ? "3.1" : "2.4";
  const contactOpacity =
    candidate === "window"
      ? "0.14"
      : candidate === "afternoon"
        ? "0.22"
        : "0.2";
  // Beyond this box, all four window samples and the contact shadow are zero.
  // The inverse-row L1 norm bounds any rotated/scaled ray displacement; 12px
  // encloses the 8px penumbra and SDF inflation without evaluating four SDFs.
  const shadowBounds =
    candidate === "window"
      ? `
    float inverseBound = max(abs(inverse.x) + abs(inverse.y),
                             abs(inverse.z) + abs(inverse.w));
    float margin = height * ${shadowReach} * inverseBound + 12.0;
    if (any(greaterThan(abs(contactLocal), card.zw * 0.5 + vec2(margin)))) continue;`
      : "";
  return `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 resolution;
uniform vec2 lightPosition;
uniform int cardCount;
uniform vec4 cards[${capacity}];
uniform vec4 cardInverse[${capacity}];
uniform float cardHeight[${capacity}];
float roundedRectDistance(vec2 point, vec2 halfSize, float radius) {
  vec2 q = abs(point) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
float sampleShadow(vec2 point, vec4 card, vec4 inverse, float height, vec2 source, float softness) {
  vec2 ray = normalize(card.xy - source + vec2(0.001));
  vec2 center = card.xy + ray * height * ${shadowReach};
  vec2 delta = point - center;
  vec2 local = vec2(inverse.x * delta.x + inverse.y * delta.y,
                    inverse.z * delta.x + inverse.w * delta.y);
  float distance = roundedRectDistance(local, card.zw * 0.5 + vec2(2.0), 3.0);
  return 1.0 - smoothstep(-softness, softness, distance);
}
void main() {
  vec2 p = vec2(uv.x * resolution.x, (1.0 - uv.y) * resolution.y);
  vec2 source = lightPosition;
  float shadow = 0.0;
  for (int i = 0; i < ${capacity}; i++) {
    if (i >= cardCount) break;
    vec4 card = cards[i];
    vec4 inverse = cardInverse[i];
    float height = cardHeight[i];
    vec2 contactDelta = p - card.xy;
    vec2 contactLocal = vec2(inverse.x * contactDelta.x + inverse.y * contactDelta.y,
                             inverse.z * contactDelta.x + inverse.w * contactDelta.y);
    ${shadowBounds}
    float castShadow = ${castShadow};
    float contactDistance = roundedRectDistance(contactLocal, card.zw * 0.5 + vec2(1.0), 2.0);
    float contact = 1.0 - smoothstep(-2.0, 3.0, contactDistance);
    shadow = max(shadow, castShadow * 0.31 + contact * ${contactOpacity});
  }
  ${extraLighting}
  color = vec4(0.0, 0.0, 0.0, shadow * 0.82);
}`;
}

export function mountCandidateLighting(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  geometry: DeskLightGeometry,
  candidate: LightingCandidate,
): DeskLightingController | null {
  const previousCandidate = stage.getAttribute("data-light-candidate");
  stage.setAttribute("data-light-candidate", candidate);
  const sourceFactory = (capacity: number) =>
    createCandidateFragmentSource(candidate, capacity);
  const renderer = mountDeskLighting(canvas, stage, geometry, {
    fragmentSource: sourceFactory,
    lightPosition: candidateSourcePosition[candidate],
    // Only the soft shadow mask is downsampled; paper and text remain native DOM.
    maxDpr: candidate === "window" ? 0.75 : 1.25,
  });
  let disposed = false;

  return {
    setPaused(paused) {
      renderer?.setPaused(paused);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer?.dispose();
      if (previousCandidate === null)
        stage.removeAttribute("data-light-candidate");
      else stage.setAttribute("data-light-candidate", previousCandidate);
    },
  };
}

/** Stable three-argument renderer for the approved production appearance. */
export function mountWindowLighting(
  canvas: HTMLCanvasElement,
  stage: HTMLElement,
  geometry: DeskLightGeometry,
): DeskLightingController | null {
  return mountCandidateLighting(canvas, stage, geometry, "window");
}
