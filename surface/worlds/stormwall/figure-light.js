// Stormwall walk: the light the Pilgrim (engine pilgrim.js) is shaded by, and its tone map (fig1, fig2).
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
//
// (fig2) Its own light (light.cloth, light.rigid: the engine's pilgrim.js light hook; the Dust Sea keeps its
// warm brown cloak and its light). On the ice the Pilgrim is a near-black shape: wet wool and oilskin in a
// blizzard, a cold near-black, not brown (the engine's warm albedos are turned cold and dark per channel, so
// their small variations, the hood's hollow and the dusty hem stay). What light it has, per time
// (params.js FIGURE[time].cloth):
//   amb     the sky's and the ground's light on it, as the ice takes them (far: a dark grey-blue shape)
//   sheen   the sky's own colour in the wet cloth at grazing angles: its outline, faint, grey-blue
//   key     the key (and the wall's light) on it: a little diffuse, and a thin rim on the side toward the light
//           only (after: a thin warm line from the low sun on one side)
//   lamp    the lantern: a narrow warm edge on the side toward it, gone within a few tens of centimetres
//           (it falls off with distance far faster than 1/d^2 here, a candle's light in a gale); almost none
//           on the hood (its hollow stays black, its brim catches no line)
//   rime    a little snow on what faces up (shoulders, the hood's top, the hem's crust), broken by the
//           cloth's own mottle
//   haze    the air between the eye and the figure, per metre (the time's horizon colour; far's snow-laden
//           overcast the most): it is what makes far's figure a dark grey-blue shape and not a black cut-out
//   eyes    the two dim eyes in the hood: gone beyond 2 to 5 m from the eye (the follow camera never sees them)
// No terrain shadow reaches the figure (the world's params.SH has no march steps: the hummock does not
// shade it from after's low sun; noted in the README).

import * as THREE from 'three/webgpu';
import { Fn, float, vec3, uniform, clamp, log2, max, pow, dot, mix, smoothstep, step, normalize, sqrt, exp, length, cameraPosition, mx_noise_float, positionWorld } from 'three/tsl';
import { FIGURE } from './params.js';

export function createFigureLight() {
  const v3 = () => uniform(new THREE.Vector3());
  const v4 = () => uniform(new THREE.Vector4());
  const U = {
    uSun1Dir: v3(), uSun1Col: v3(), uSun1Sky: uniform(new THREE.Vector4(0, 0, 0, 0.05)),
    uSun2Dir: v3(), uSun2Col: v3(), uSun2Sky: uniform(new THREE.Vector4(0, 0, 0, 0.05)),
    uAmbSky: v3(), uAmbGround: v3(), uHorizon: v3(), uFill: uniform(0.0), uExposure: uniform(1.0),
  };
  // (fig2) the cloth's own light per time: amb, sheen, key, rim / lamp, lampRim, rime, eyes
  const uC1 = v4(), uC2 = v4(), uHaze = uniform(0.0);
  // the time on screen: its look's uniform values (params.js lookUniforms) and its name
  function setTime(v, name) { setLight(v, (FIGURE[name] || FIGURE.near).cloth); }
  // (light1) any light: the look's uniform values and the cloth's numbers (light.js blends both through a change)
  function setLight(v, C) {
    U.uSun1Dir.value.set(...v.uKeyDir); U.uSun1Col.value.set(...v.uKeyCol);
    U.uSun2Dir.value.set(...v.uWallLDir); U.uSun2Col.value.set(...v.uWallGlow);
    U.uAmbSky.value.set(...v.uAmbSky); U.uAmbGround.value.set(...v.uAmbGround); U.uHorizon.value.set(...v.uHorizon);
    U.uExposure.value = v.uExposure;
    uC1.value.set(C.amb, C.sheen, C.key, C.rim); uC2.value.set(C.lamp, C.lampRim, C.rime, C.eyes); uHaze.value = C.haze;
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

  // the engine's warm albedos (figure.js C: cloth 0.048 0.035 0.026) turned cold and darker, per channel
  const COLD = vec3(0.30, 0.46, 0.75);
  // the lantern's light at distance d (m): a point's 1/d^2, cut off over a few tens of centimetres
  const lampFall = (d2) => exp(sqrt(d2).div(-0.32)).div(d2.add(0.06));
  // a light's own share on the figure, both suns: a little diffuse, and a thin rim on the side toward it, only
  // where the light is behind or beside the figure as seen from the eye (a rim is a back light's: with the
  // sun behind the eye the cloth's grazing folds caught it and the front read as a lit robe)
  const sunOn = (alb, n, V, edge, L, Cc, kKey, kRim) => {
    const nl = max(dot(n, L), 0.0).toVar();
    const up = smoothstep(-0.02, 0.03, L.y);
    const back = smoothstep(-0.3, 0.5, dot(V.negate(), L));
    return Cc.mul(up).mul(alb.mul(nl).mul(kKey).add(edge.mul(edge).mul(nl).mul(back).mul(kRim)));
  };
  const hazeOn = (col, P) => col.assign(mix(col, U.uHorizon.mul(0.6), float(1.0).sub(exp(length(cameraPosition.sub(P)).mul(uHaze).negate()))));
  const light = {
    cloth: (c) => {
      const { n, P, edge, part, dust } = c;
      const isHood = step(1.5, part).mul(float(1.0).sub(step(2.5, part)));
      const cloth = float(1.0).sub(step(2.5, part));       // cloak, mantle and hood (not the sleeves' hands)
      const alb = c.alb.mul(COLD).toVar();
      // rime: a little snow on what faces up, broken by the cloth's mottle; and a crust on the hem
      const mott = mx_noise_float(positionWorld.mul(vec3(9.0, 5.0, 9.0))).toVar();
      const rimeK = smoothstep(0.62, 0.95, n.y).mul(smoothstep(-0.1, 0.45, mott)).mul(cloth).mul(uC2.z).toVar();
      alb.assign(mix(alb, vec3(0.30, 0.33, 0.38), rimeK.mul(0.55)));
      alb.assign(mix(alb, vec3(0.11, 0.12, 0.14), dust.mul(smoothstep(-0.3, 0.4, mott)).mul(uC2.z).mul(0.35)));
      const col = alb.mul(mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5))).mul(uC1.x).toVar();
      // the wet cloth's sheen: the sky's colour at grazing angles, from above more than below
      col.addAssign(U.uAmbSky.mul(edge).mul(n.y.mul(0.4).add(0.6)).mul(uC1.y).mul(float(1.0).sub(isHood.mul(0.6))));
      col.addAssign(sunOn(alb, n, c.V, edge, U.uSun1Dir, U.uSun1Col, uC1.z, uC1.w));
      col.addAssign(sunOn(alb, n, c.V, edge, U.uSun2Dir, U.uSun2Col, uC1.z, uC1.w));
      // the lantern: an edge toward it, falling off fast; none in the hood
      const dv = c.lamp.xyz.sub(P).toVar();
      const d2 = dot(dv, dv).toVar();
      const nl = max(dot(n, dv.div(sqrt(d2))), 0.0).toVar();
      const lk = c.lampCol.mul(c.lamp.w).mul(lampFall(d2)).mul(float(1.0).sub(isHood.mul(0.85))).toVar();
      col.addAssign(lk.mul(alb.mul(nl).mul(uC2.x).add(edge.mul(nl).mul(nl).mul(uC2.y))));
      hazeOn(col, P);
      if (c.eyeMask) {
        const near = float(1.0).sub(smoothstep(2.0, 5.0, length(cameraPosition.sub(P))));
        col.assign(mix(col, vec3(1.0, 0.62, 0.3).mul(c.eyes).mul(uC2.w).mul(near), c.eyeMask));
      }
      return col;
    },
    rigid: (c) => {
      const { n, P, V } = c;
      const alb = c.alb.mul(COLD).mul(0.8).toVar();
      const edge = pow(float(1.0).sub(max(dot(n, V), 0.0)), 3.0).toVar();
      const col = alb.mul(mix(U.uAmbGround, U.uAmbSky, n.y.mul(0.5).add(0.5))).mul(uC1.x).toVar();
      col.addAssign(U.uAmbSky.mul(edge).mul(uC1.y).mul(0.5));
      col.addAssign(sunOn(alb, n, c.V, edge, U.uSun1Dir, U.uSun1Col, uC1.z, uC1.w));
      col.addAssign(sunOn(alb, n, c.V, edge, U.uSun2Dir, U.uSun2Col, uC1.z, uC1.w));
      const dv = c.lamp.xyz.sub(P).toVar();
      const d2 = dot(dv, dv).toVar();
      const nl = max(dot(n, dv.div(sqrt(d2))), 0.0);
      col.addAssign(c.lampCol.mul(c.lamp.w).mul(lampFall(d2)).mul(alb.mul(nl).mul(uC2.x).add(edge.mul(nl).mul(uC2.y))));
      hazeOn(col, P);
      return col;
    },
  };
  // (events4) haze: the cloth's haze per metre, which the transit drives (with uHorizon, its colour) while the squall is
  return { U, setTime, setLight, finish, light, haze: uHaze };
}
