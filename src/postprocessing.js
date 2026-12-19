import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Vector2 } from 'three';

// Round 60: true HDR chain. EffectComposer already renders into a HalfFloat
// target, so the bloom samples HDR values (the moon, headlights and demon eyes
// bloom past 1.0), the OutputPass applies ACES-filmic tonemapping with the
// renderer's output colour space, and an inlined FXAA pass runs LAST (after
// tonemap, where aliasing lives in LDR space).
export function postprocessing(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // Restrained HDR bloom: preserve window and moon shapes instead of washing
  // whole façades and wet streets in a soft veil.
  const bloom = new UnrealBloomPass(
    new Vector2(innerWidth, innerHeight),
    .26, // strength
    .42, // radius
    1.08 // threshold
  );
  composer.addPass(bloom);
  const output = new OutputPass(); // ACES filmic tonemap + sRGB transfer
  composer.addPass(output);
  // Round 45 cinematic grade (Dropzone Cinematic): filmic contrast S-curve,
  // teal shadows / warm amber highlights, amber-tinted vignette, fine grain
  // and a whisper of chromatic aberration at the frame edges.
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime;varying vec2 vUv;
     void main(){
      vec2 p=vUv-.5;
      float r2=dot(p,p);
      // Keep separation below obvious RGB fringing on lamps, windows and HUD.
      vec2 ab=p*r2*.0045;
      vec3 c;
      c.r=texture2D(tDiffuse,vUv+ab).r;
      c.g=texture2D(tDiffuse,vUv).g;
      c.b=texture2D(tDiffuse,vUv-ab).b;
      // LDR finishing curve after OutputPass. Protect the middle of the road
      // and stone façades while setting a clean black point.
      c.rgb=clamp(c.rgb,0.0,1.0);
      c.rgb=max(c.rgb-vec3(.006),vec3(0.0));
      c.rgb=pow(c.rgb,vec3(1.025,1.015,1.035));
      c.rgb=mix(c.rgb,c.rgb*c.rgb*(3.0-2.0*c.rgb),.20);

      float l=dot(c.rgb,vec3(.2126,.7152,.0722));

      // Controlled saturation. The source image already contains strong amber
      // windows and red gameplay accents, so a global 1.14 lift is excessive.
      c.rgb=clamp(mix(vec3(l),c.rgb,1.055),0.0,1.0);

      // Steel-blue shadows and restrained warm highlights. Avoid adding blue
      // through the entire image, which previously turned the sky magenta.
      float shadow=1.0-smoothstep(.16,.58,l);
      float highlight=smoothstep(.55,1.0,l);
      c.rgb+=vec3(-.010,.006,.024)*shadow;
      c.rgb+=vec3(.018,.009,-.010)*highlight;

      // Neutral vignette keeps attention in the combat lane without laying an
      // amber filter over the façades.
      float vig=1.0-.26*r2;
      c.rgb*=vig;

      // Fine, low-amplitude grain only in dark and middle values.
      float g=fract(sin(dot(vUv*vec2(1234.5,876.3)+uTime,vec2(12.9898,78.233)))*43758.5453);
      c.rgb+=(g-.5)*.018*(1.0-smoothstep(.25,.82,l));
      gl_FragColor=vec4(c,1.0);
     }`
  });
  composer.addPass(grade);
  composer.grade = grade; // per-frame uTime feeds the animated grain
  // FXAA last: cheap LDR edge smoothing after tonemapping (no FXAA addon in
  // vendor/, so a compact inline implementation; tuned for the typical
  // console/tod mix).
  const fxaa = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTexel: { value: new Vector2(1 / innerWidth, 1 / innerHeight) } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 uTexel;varying vec2 vUv;
     void main(){
      vec3 rgbNW=texture2D(tDiffuse,vUv+vec2(-1.0,-1.0)*uTexel).rgb;
      vec3 rgbNE=texture2D(tDiffuse,vUv+vec2( 1.0,-1.0)*uTexel).rgb;
      vec3 rgbSW=texture2D(tDiffuse,vUv+vec2(-1.0, 1.0)*uTexel).rgb;
      vec3 rgbSE=texture2D(tDiffuse,vUv+vec2( 1.0, 1.0)*uTexel).rgb;
      vec3 rgbM =texture2D(tDiffuse,vUv).rgb;
      vec3 l=vec3(0.299,0.587,0.114);
      float lNW=dot(rgbNW,l),lNE=dot(rgbNE,l),lSW=dot(rgbSW,l),lSE=dot(rgbSE,l),lM=dot(rgbM,l);
      float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE)));
      float lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
      // skip FXAA where the pixel is flat or the contrast is extreme (sky)
      if (lMax-lMin<0.045) { gl_FragColor=vec4(rgbM,1.0); return; }
      vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),((lNW+lSW)-(lNE+lSE)));
      float dirReduce=max((lNW+lNE+lSW+lSE)*0.03125,0.0078125);
      float rcp=1.0/(min(abs(dir.x),abs(dir.y))+dirReduce);
      dir=clamp(dir*rcp,-8.0,8.0)*uTexel;
      vec3 a=0.5*(texture2D(tDiffuse,vUv+dir*(1.0/3.0-0.5)).rgb+texture2D(tDiffuse,vUv+dir*(2.0/3.0-0.5)).rgb);
      vec3 b=a*0.5+0.25*(texture2D(tDiffuse,vUv+dir*-0.5).rgb+texture2D(tDiffuse,vUv+dir*0.5).rgb);
      float lB=dot(b,l);
      gl_FragColor=vec4((lB<lMin||lB>lMax)?a:b,1.0);
     }`
  });
  composer.addPass(fxaa);
  composer.fxaa = fxaa;
  return composer;
}
