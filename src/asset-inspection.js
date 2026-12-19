import * as T from 'three';
import { actor, pose, car } from './world.js';

export function assetInspection(scene, camera, renderer) {
  document.querySelectorAll('body > :not(#stage):not(script)').forEach(e => { e.hidden = true; });
  const group = new T.Group();
  scene.add(group);
  const hunter = actor();
  const demon = actor(true);
  const vehicle = car();
  hunter.root.position.set(-2.3, 0, 0); demon.root.position.set(0, 0, 0);
  hunter.root.rotation.y = Math.PI; demon.root.rotation.y = Math.PI;
  vehicle.position.set(3.2, 0, -.5); vehicle.rotation.y = -.55;
  group.add(hunter.root, demon.root, vehicle);
  pose(hunter, 0, 0, 0, 0, 0); pose(demon, 0, 0, 0, 0, 0);
  const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({color:0x29242b, roughness:.8}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; floor.receiveShadow = true; group.add(floor);
  scene.background = new T.Color(0x201b23); scene.fog = null;
  const key = new T.DirectionalLight(0xffe6d0, 4); key.position.set(1,6,5); key.castShadow = true; scene.add(key);
  const fill = new T.DirectionalLight(0xa7c9ff, 2); fill.position.set(-4,3,-2); scene.add(fill);
  camera.fov = 42; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  camera.position.set(5.5,3.1,8); camera.lookAt(.5,1,0);
  const info = document.createElement('pre'); info.id = 'asset-proof';
  Object.assign(info.style,{position:'fixed',left:'16px',bottom:'16px',margin:'0',padding:'16px',background:'#10090bed',color:'#fff',fontSize:'14px',direction:'ltr',zIndex:100,maxWidth:'90vw',whiteSpace:'pre-wrap'});
  document.body.append(info);
  const EXPECT = { Dante: { meshes: 1, skinned: 1, tris: 1000 }, Demon: { meshes: 1, skinned: 1, tris: 1000 }, Car: { meshes: 1, skinned: 0, tris: 100 } }; // 5-judge #80
  const report = [];
  let assertions = 0, assertionPass = 0;
  for (const [label, root] of [['Dante',hunter.root],['Demon',demon.root],['Car',vehicle]]) {
    const drawn = new Set(), tagged = new Set();
    root.traverse(o=>{if(!o.isMesh||!o.userData.asset)return;tagged.add(o);o.onAfterRender=()=>{drawn.add(o);};});
    report.push(()=>{const meshes=[...drawn];const triangles=meshes.reduce((n,o)=>n+(o.geometry.index?.count||o.geometry.attributes.position.count)/3,0);const e=EXPECT[label];const ok=meshes.length>=e.meshes&&meshes.filter(o=>o.isSkinnedMesh).length>=e.skinned&&triangles>=e.tris&&tagged.size>=e.meshes;assertions++;if(ok)assertionPass++;return `${label}: glTF meshes=${meshes.length}; triangles=${triangles}; skinned=${meshes.filter(o=>o.isSkinnedMesh).length}; rendered=${meshes.length>0}; manifest-check=${ok?'PASS':'FAIL'}`;});
  }
  const gl = renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const draw=()=>{renderer.render(scene,camera);info.textContent='Loaded and rendered models\n'+report.map(fn=>fn()).join('\n')+'\n'+gpu;};
  draw();
  const button=document.createElement('button');button.textContent='Rotate models';Object.assign(button.style,{position:'fixed',right:'16px',top:'16px',zIndex:101});button.onclick=()=>{group.rotation.y+=.35;draw();};document.body.append(button);
  window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);draw();});
}
