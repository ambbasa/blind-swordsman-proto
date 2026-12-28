const SIZE = 2048;
let pendingDirty = false;
/** 씬에 아직 붙지 않은 청크에서 프롭이 추가·제거됐을 때 호출한다. */
export function markStaticShadowDirty() { pendingDirty = true; }
const STATIC_LAYER = 1;

export function installStaticShadowCache(THREE, renderer, scene, moon) {
  const depthTarget = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType),
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  });
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tStaticDepth: { value: depthTarget.depthTexture },
      invDyn: { value: new THREE.Matrix4() },
      dynPV: { value: new THREE.Matrix4() },
      invStatic: { value: new THREE.Matrix4() },
      staticPV: { value: new THREE.Matrix4() },
      mapSize: { value: new THREE.Vector2(1, 1) }
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      '#include <packing>',
      'uniform sampler2D tStaticDepth;',
      'uniform mat4 invDyn;',
      'uniform mat4 dynPV;',
      'uniform mat4 invStatic;',
      'uniform mat4 staticPV;',
      'uniform vec2 mapSize;',
      'void main() {',
      '  vec2 uv = gl_FragCoord.xy / mapSize;',
      '  vec4 wp = invDyn * vec4(uv * 2.0 - 1.0, 0.0, 1.0);',
      '  vec4 sp = staticPV * vec4(wp.xyz, 1.0);',
      '  vec2 suv = sp.xy / sp.w * 0.5 + 0.5;',
      '  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) discard;',
      '  float sd = texture2D(tStaticDepth, suv).r;',
      '  if (sd >= 0.999999) discard;',
      '  vec4 sw = invStatic * vec4(suv * 2.0 - 1.0, sd * 2.0 - 1.0, 1.0);',
      '  vec4 dp = dynPV * vec4(sw.xyz, 1.0);',
      '  float dz = dp.z / dp.w * 0.5 + 0.5;',
      '  if (dz <= 0.0 || dz >= 1.0) discard;',
      '  gl_FragDepth = dz;',
      '  gl_FragColor = packDepthToRGBA(dz);',
      '}'
    ].join('\n'),
    depthTest: true,
    depthWrite: true,
    blending: THREE.NoBlending
  });
  const quadScene = new THREE.Scene();
  const quadCam = new THREE.Camera();
  quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMat));

  const dir = new THREE.Vector3();
  const bakedDir = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const center = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const box = new THREE.Box3();
  const m4 = new THREE.Matrix4();
  let baked = false;
  /* v652: 매 프레임 씬 전체 traverse + ID 문자열 결합 대신, 정적 프롭 목록을 캐시하고
     청크/프롭이 바뀌었을 때만(dirty) 다시 모은다. 변경 신호는 scene 의 childadded/childremoved 와
     외부 markStaticShadowDirty() 호출이다. */
  let dirty = true;
  let cachedStatics = [];
  let bakedList = null;
  const markDirty = function () { dirty = true; };
  scene.addEventListener('childadded', markDirty);
  scene.addEventListener('childremoved', markDirty);
  scene.userData.markStaticShadowDirty = markDirty;

  function isVisibleChain(o) {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  function collectStatic() {
    if (pendingDirty) { pendingDirty = false; dirty = true; }
    if (!dirty) return cachedStatics;
    dirty = false;
    const out = [];
    scene.traverse(function (o) {
      if (o.isMesh && /^Prop_/.test(o.name || '') && isVisibleChain(o)) out.push(o);
    });
    cachedStatics = out;
    return out;
  }

  function bake(statics) {
    dir.subVectors(moon.position, moon.target.position).normalize();
    box.makeEmpty();
    for (const o of statics) {
      o.layers.enable(STATIC_LAYER);
      box.expandByObject(o);
    }
    if (box.isEmpty()) return false;
    box.getCenter(center);
    right.crossVectors(THREE.Object3D.DEFAULT_UP, dir).normalize();
    up.crossVectors(dir, right).normalize();
    let ex = 1, ey = 1, ez = 1;
    for (let i = 0; i < 8; i++) {
      tmp.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center);
      ex = Math.max(ex, Math.abs(tmp.dot(right)));
      ey = Math.max(ey, Math.abs(tmp.dot(up)));
      ez = Math.max(ez, Math.abs(tmp.dot(dir)));
    }
    bakeCam.left = -ex - 1; bakeCam.right = ex + 1;
    bakeCam.top = ey + 1; bakeCam.bottom = -ey - 1;
    bakeCam.near = 0.1; bakeCam.far = 2 * ez + 80;
    bakeCam.position.copy(center).addScaledVector(dir, ez + 40);
    bakeCam.up.copy(up);
    bakeCam.lookAt(center);
    bakeCam.layers.set(STATIC_LAYER);
    bakeCam.updateMatrixWorld(true);
    bakeCam.updateProjectionMatrix();

    const hidden = [];
    scene.traverse(function (o) {
      if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.mask !== 0 && !o.layers.isEnabled(STATIC_LAYER)) {
        hidden.push(o);
        o.layers.disableAll();
      }
    });
    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevAutoClear = renderer.autoClear;
    const prevBackground = scene.background;
    scene.overrideMaterial = depthMat;
    scene.background = null;
    renderer.autoClear = true;
    renderer.setRenderTarget(depthTarget);
    renderer.clear();
    renderer.render(scene, bakeCam);
    renderer.setRenderTarget(prevTarget);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBackground;
    renderer.autoClear = prevAutoClear;
    for (const o of hidden) o.layers.enable(0);
    bakedDir.copy(dir);
    baked = true;
    return true;
  }

  function composite() {
    const shadow = moon.shadow;
    if (!moon.castShadow || !shadow.map || !baked) return;
    const cam = shadow.camera;
    cam.updateMatrixWorld();
    m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    compositeMat.uniforms.dynPV.value.copy(m4);
    compositeMat.uniforms.invDyn.value.copy(m4).invert();
    m4.multiplyMatrices(bakeCam.projectionMatrix, bakeCam.matrixWorldInverse);
    compositeMat.uniforms.staticPV.value.copy(m4);
    compositeMat.uniforms.invStatic.value.copy(m4).invert();
    compositeMat.uniforms.mapSize.value.set(shadow.map.width, shadow.map.height);
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(shadow.map);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }

  const shadowMap = renderer.shadowMap;
  const origRender = shadowMap.render;
  shadowMap.render = function (lights, sc, camera) {
    if (!lights.includes(moon) || !moon.castShadow) return origRender.call(this, lights, sc, camera);
    const wasDirty = dirty;
    const statics = collectStatic();
    dir.subVectors(moon.position, moon.target.position).normalize();
    if (wasDirty || statics !== bakedList || dir.distanceToSquared(bakedDir) > 1e-8) {
      bakedList = statics;
      baked = false;
      if (statics.length) bake(statics);
    }
    const saved = [];
    if (baked) {
      for (const o of statics) {
        if (o.castShadow) { saved.push(o); o.castShadow = false; }
      }
    }
    origRender.call(this, lights, sc, camera);
    for (const o of saved) o.castShadow = true;
    if (baked) composite();
  };
}
