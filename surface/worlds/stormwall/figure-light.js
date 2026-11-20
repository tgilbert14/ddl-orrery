// Stormwall walk: the light the Pilgrim (engine pilgrim.js) is shaded by, and its tone map (fig1).
//
// The engine's figure reads the Dust Sea's names for its light (two suns, the sky and the ground's
// bounce, the shade fill, the exposure) from the uniforms createMaterials returns, and finishes with
// ACES. Stormwall's times are three sets of the look's own materials (scene.js), so the figure gets its
// own small set of uniforms here, written from the time on screen whenever it changes:
//   sun 1   the look's key (far: the overcast's low key; near: almost none; after: the low warm sun)
//   sun 2   the wall's own light on the ice (near: the lit front is the light; none in far and after)
//   sky     the look's sky and ground ambient, as the ice takes them
//   fill    none (the Dust Sea's horizon fill in the dunes' shade)
// and its colour is finished as the world's is (tsl-material.js tone/finish: the AgX-like curve with a
// little contrast back, then sRGB), so it sits in the same exposure as the ice under it.
// No terrain shadow reaches the figure (the world's params.SH has no march steps: the hummock does not
// shade it from after's low sun; noted in the README).

import * as THREE from 'three/webgpu';
import { Fn, float, vec3, uniform, clamp, log2, max, pow, dot, mix, smoothstep, step } from 'three/tsl';

export function createFigureLight() {
  const v3 = () => uniform(new THREE.Vector3());
  const U = {
    uSun1Dir: v3(), uSun1Col: v3(), uSun1Sky: uniform(new THREE.Vector4(0, 0, 0, 0.05)),
    uSun2Dir: v3(), uSun2Col: v3(), uSun2Sky: uniform(new THREE.Vector4(0, 0, 0, 0.05)),
    uAmbSky: v3(), uAmbGround: v3(), uHorizon: v3(), uFill: uniform(0.0), uExposure: uniform(1.0),
  };
  // the time on screen: its look's uniform values (params.js lookUniforms)
  function setTime(v) {
    U.uSun1Dir.value.set(...v.uKeyDir); U.uSun1Col.value.set(...v.uKeyCol);
    U.uSun2Dir.value.set(...v.uWallLDir); U.uSun2Col.value.set(...v.uWallGlow);
    U.uAmbSky.value.set(...v.uAmbSky); U.uAmbGround.value.set(...v.uAmbGround); U.uHorizon.value.set(...v.uHorizon);
    U.uExposure.value = v.uExposure;
  }
  // the world's tone map (tsl-material.js agxLite, tone, srgbEncode; without its dither)
  const agxLite = Fn(([c]) => {
    const x = clamp(log2(max(c, vec3(1e-10))).add(12.47393).div(16.5), 0.0, 1.0).toVar();
    const x2 = x.mul(x).toVar(), x4 = x2.mul(x2).toVar();
    const y = x4.mul(x2).mul(15.5).sub(x4.mul(x).mul(40.14)).add(x4.mul(31.96)).sub(x2.mul(x).mul(6.868)).add(x2.mul(0.4298)).add(x.mul(0.1191)).sub(0.00232);
    const o = pow(max(y, vec3(0.0)), vec3(2.2)).toVar();
    const L = dot(o, vec3(0.2126, 0.7152, 0.0722));
    return clamp(mix(o, vec3(L), smoothstep(0.45, 1.0, L).mul(0.55)), 0.0, 1.0);
  }).setLayout({ name: 'figAgxLite', type: 'vec3', inputs: [{ name: 'c', type: 'vec3' }] });
  const finish = (col) => {
    const t = agxLite(col.mul(U.uExposure)).toVar();
    const tt = mix(t, t.mul(t).mul(float(3.0).sub(t.mul(2.0))), 0.35);
    return mix(tt.mul(12.92), pow(tt, vec3(1.0 / 2.4)).mul(1.055).sub(0.055), step(vec3(0.0031308), tt));
  };
  return { U, setTime, finish };
}
