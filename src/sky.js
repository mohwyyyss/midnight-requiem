// One coherent gloom model — the "moonlit cathedral sky" — shared by every
// part of the render: the visible sky dome (GLSL), the PMREM environment map
// (baked from the same dome), the fog colour and the moon light's direction.
// Saltline-style: no skybox image, the sky is code.
import * as T from 'three';

// Shared clock uniform — the sky dome and any patched material (rain-ripple
// ground) animate from this one object, updated once per frame in main.js.
export const timeU = { value: 0 };

// The moon direction IS the directional light direction — one source of truth.
export const MOON_DIR = new T.Vector3(-16, 25, 11).normalize();
import skyNightUrl from "../assets/sky-night.webp";
const nightTex = new T.TextureLoader().load(skyNightUrl);
nightTex.colorSpace = T.SRGBColorSpace;
// Horizon colour of the sky shader; fog must meet the sky at exactly this.
export const HORIZON = new T.Color(0x101722);

// City day/night/weather tint (src/city.js writes it each frame; the sky
// dome multiplies its base gradient by it — the moon and stars stay lit).
export const skyTint = new T.Color(0xffffff);

// Shared horizon colour (step 37): computed once per frame in city.js sync()
// from the shader's horizon-line expression; scene.fog.color AND the sky
// dome's uFogHorizon both read this one object, so fog and sky cannot drift.
export const fogHorizon = new T.Color().copy(HORIZON);

const vert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
}`;

const frag = /* glsl */`
uniform vec3 uMoonDir;
uniform vec3 uHorizon;
uniform vec3 uFogColor;
uniform vec3 uTint;
uniform float uTime;
uniform sampler2D uNightTex;
varying vec3 vDir;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x),
             mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v=0.0,a=0.55;
  for(int i=0;i<3;i++){
    v+=a*vnoise(p);
    p=p*2.07+17.7;
    a*=0.48;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  // Blue-black zenith and a slightly lighter steel horizon. The city should
  // silhouette against the sky rather than merge into a purple field.
  vec3 zenith=vec3(.012,.021,.052);
  vec3 col=mix(uHorizon*1.18,zenith,pow(h,.68));

  vec2 nightUV=vec2(
    fract(atan(d.z,d.x)/6.2831853),
    asin(clamp(d.y,-1.0,1.0))/3.14159265+.5
  );
  vec3 nightCol=texture2D(uNightTex,nightUV).rgb;
  col=mix(col,nightCol,.18);

  // Low sodium pollution belongs only at street level.
  float horizonBand=exp(-h*15.0);
  col+=vec3(.052,.021,.006)*horizonBand;

  // A restrained directional demonic stain, not a global crimson wash.
  vec2 xz=normalize(d.xz+vec2(1e-4));
  float west=smoothstep(.45,.92,dot(xz,vec2(-.83,-.55)));
  col+=vec3(.032,.002,.005)*exp(-h*10.0)*west;

  // Cloud sheets: fbm streaked along the wind, drifting slowly. Lit silver
  // where the moon side faces us, dark bellies elsewhere.
  vec2 uv=d.xz/max(d.y+.24,.08);
  uv.x*=1.35;
  float cloud=fbm(uv*1.42+vec2(uTime*.0048,uTime*.0017));
  cloud=smoothstep(.50,.75,cloud)*smoothstep(.025,.20,d.y);
  float moonSide=clamp(dot(d,uMoonDir)*.5+.5,0.0,1.0);
  vec3 cloudCol=mix(
    vec3(.022,.030,.052),
    vec3(.19,.23,.31),
    moonSide*moonSide
  );
  col=mix(col,cloudCol,cloud*.62);

  // Moon disc + two-layer halo, hard-bright core like the Saltline moon.
  float m = dot(d, uMoonDir);
  float disc=smoothstep(.99972,.99988,m);
  float halo=pow(clamp(m,0.0,1.0),180.0)*.34
            +pow(clamp(m,0.0,1.0),34.0)*.10;
  vec3 moonCol=vec3(.72,.80,1.0);
  // City tint (day/night/weather) darkens the sky body but not the moon.
  col = col * clamp(uTint * 3.0, 0.0, 2.2);
  // Candidate A (Fable Q1, step 44): fog blend LAST, after the warm tint. At h=0 the
  // output is exactly uFogColor; above h=0.10 pure sky. mix(), never multiply.
  col = mix(uFogColor, col, smoothstep(0.0, 0.10, h));
  col+=moonCol*halo*(1.0-cloud*.78);
  col+=moonCol*disc*(1.0-cloud*.86)*2.35;

  // Sparse stars, hidden under clouds and washed out near the moon.
  vec2 sp=d.xz/(1.0-h*.99+.15)*118.0;
  float star=step(.9984,hash(floor(sp)))
             *(1.0-cloud)
             *smoothstep(.22,.55,h);
  float tw=.72+.28*sin(uTime*1.35+hash(floor(sp))*40.0);
  col+=vec3(.62,.72,.94)*star*tw*.30*(1.0-halo);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Build the dome. Add it to the scene; it renders as the background (one draw
// call, depthWrite off, unaffected by fog).
export function createSky(scene, renderer = null) {
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uMoonDir: { value: MOON_DIR.clone() },
      uHorizon: { value: new T.Color().copy(HORIZON) },
      uFogColor: { value: fogHorizon },
      uTint: { value: skyTint },
      uTime: timeU,
      uNightTex: { value: nightTex },
    },
    vertexShader: vert, fragmentShader: frag,
  });
  const sky = new T.Mesh(new T.SphereGeometry(300, 32, 18), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  return sky;
}

// PMREM-bake the same dome (plus a dim ground bounce) into scene.environment,
// replacing the two separate hand-built env scenes this used to have. One bake
// at load, zero per-frame cost.
export function bakeSkyEnv(renderer, scene) {
  const envScene = new T.Scene();
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    uniforms: {
      uMoonDir: { value: MOON_DIR.clone() },
      uHorizon: { value: new T.Color().copy(HORIZON) },
      uTint: { value: skyTint },
      uTime: timeU,
      uNightTex: { value: nightTex },
    },
    vertexShader: vert, fragmentShader: frag,
  });
  envScene.add(new T.Mesh(new T.SphereGeometry(10, 32, 18), mat));
  const bounce = new T.Mesh(
    new T.SphereGeometry(9.6, 12, 6, 0, Math.PI * 2, Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x18151a, side: T.BackSide })
  );
  envScene.add(bounce); // dim stone and street-level bounce from below

  const pmrem = new T.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(envScene, 0.05);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.28;
  scene.userData.skyEnvTarget = envTarget;
  pmrem.dispose();

  envScene.traverse(o => {
    o.geometry?.dispose?.();
    if (o.material) o.material.dispose();
  });
}
