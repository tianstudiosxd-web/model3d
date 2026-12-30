import { useEffect, useImperativeHandle, useRef, forwardRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createMaleCharacter } from '../model/maleRemodel';
import { loadReferenceBedrockModel, type LoadedReferenceRig } from '../model/bedrockLoader';
import { createAnimatorState, updateMaleAnimation } from '../model/animator';
import { downloadBedrockGeometryJSON, downloadCharacterTexturePNG } from '../model/bedrockExporter';
import type {
  BodyPoseId,
  CameraPresetId,
  ExpressionId,
  HandPoseId,
  MaleCharacterRig,
  PropType,
  ViewMode,
} from '../model/types';

export interface CharacterViewportHandle {
  exportJSON: () => void;
  exportPNG: () => void;
  resetCamera: () => void;
}

interface CharacterViewportProps {
  viewMode: ViewMode;
  expression: ExpressionId;
  autoBlink: boolean;
  handPose: HandPoseId;
  manualFingerCurl: number | null;
  propType: PropType;
  bodyPose: BodyPoseId;
  wireframe: boolean;
  cameraPreset: CameraPresetId;
  presetTick: number;
}

const SCALE = 1 / 16; // 16 Bedrock units = 1 meter

const CAMERA_PRESETS: Record<CameraPresetId, { pos: [number, number, number]; target: [number, number, number] }> = {
  full: { pos: [0.65, 1.24, 4.02], target: [0, 1.02, 0] },
  face: { pos: [0.22, 1.74, 1.15], target: [0, 1.71, 0] },
  hands: { pos: [-0.88, 1.1, 1.05], target: [-0.28, 1.0, 0.02] },
  back: { pos: [-0.55, 1.3, -3.72], target: [0, 1.06, 0] },
};

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const info = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(info);
  } catch {
    return false;
  }
}

export const CharacterViewport = forwardRef<CharacterViewportHandle, CharacterViewportProps>(
  function CharacterViewport(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    const maleRigRef = useRef<MaleCharacterRig | null>(null);
    const refRigRef = useRef<LoadedReferenceRig | null>(null);
    const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; active: boolean }>({
      pos: new THREE.Vector3(...CAMERA_PRESETS.full.pos),
      target: new THREE.Vector3(...CAMERA_PRESETS.full.target),
      active: false,
    });
    const [contextLost, setContextLost] = useState(false);

    useImperativeHandle(ref, () => ({
      exportJSON: () => {
        if (maleRigRef.current) downloadBedrockGeometryJSON(maleRigRef.current);
      },
      exportPNG: () => {
        if (maleRigRef.current) downloadCharacterTexturePNG(maleRigRef.current);
      },
      resetCamera: () => {
        const preset = propsRef.current.viewMode === 'compare'
          ? { pos: [0.45, 1.22, 4.45] as [number, number, number], target: [0, 0.96, 0] as [number, number, number] }
          : CAMERA_PRESETS.full;
        cameraGoalRef.current.pos.set(...preset.pos);
        cameraGoalRef.current.target.set(...preset.target);
        cameraGoalRef.current.active = true;
      },
    }));

    // Trigger smooth camera move when preset or viewMode changes
    useEffect(() => {
      const p = CAMERA_PRESETS[props.cameraPreset];
      if (props.viewMode === 'compare' && props.cameraPreset === 'full') {
        cameraGoalRef.current.pos.set(0.38, 1.22, 4.45);
        cameraGoalRef.current.target.set(0, 0.96, 0);
      } else {
        const xOffset = props.viewMode === 'compare' ? -0.58 : 0;
        cameraGoalRef.current.pos.set(p.pos[0] + xOffset, p.pos[1], p.pos[2]);
        cameraGoalRef.current.target.set(p.target[0] + xOffset, p.target[1], p.target[2]);
      }
      cameraGoalRef.current.active = true;
    }, [props.cameraPreset, props.presetTick, props.viewMode]);

    // Update wireframe & prop visibility reactively
    useEffect(() => {
      const male = maleRigRef.current;
      if (male) {
        male.material.wireframe = props.wireframe;
        male.extraMaterials.forEach((m) => {
          if ('wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = props.wireframe;
          }
        });
        male.rightHand.gripPropBlade.visible = props.propType === 'blade';
        male.rightHand.gripPropBlock.visible = props.propType === 'block';
        male.leftHand.gripPropBlade.visible = false;
        male.leftHand.gripPropBlock.visible = false;
      }
      const refRig = refRigRef.current;
      if (refRig) {
        refRig.root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (mat && 'wireframe' in mat) mat.wireframe = props.wireframe;
          }
        });
      }
    }, [props.wireframe, props.propType]);

    useEffect(() => {
      const mount = mountRef.current;
      if (!mount) return;

      const width = mount.clientWidth || window.innerWidth;
      const height = mount.clientHeight || window.innerHeight;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xe6eaef);
      scene.fog = new THREE.Fog(0xe6eaef, 9, 24);

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 50);
      camera.position.set(...CAMERA_PRESETS.full.pos);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      const isSoftwareGl = detectSoftwareWebGL(renderer);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.86;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      mount.appendChild(renderer.domElement);

      const onLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onRestored = () => {
        setContextLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', onLost);
      renderer.domElement.addEventListener('webglcontextrestored', onRestored);

      // Balanced studio environment lighting (keeps highlights crisp without washing out skin)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.28;

      // Balanced three-point studio lighting
      const hemi = new THREE.HemisphereLight(0xeef2f8, 0xb0b7c2, 0.46);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff4e8, 1.05);
      keyLight.position.set(2.8, 5.2, 4.2);
      if (!isSoftwareGl) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.camera.near = 0.5;
        keyLight.shadow.camera.far = 16;
        const d = 2.6;
        keyLight.shadow.camera.left = -d;
        keyLight.shadow.camera.right = d;
        keyLight.shadow.camera.top = d * 1.4;
        keyLight.shadow.camera.bottom = -d;
        keyLight.shadow.bias = -0.0005;
        keyLight.shadow.normalBias = 0.02;
      }
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xcbd8ec, 0.36);
      fillLight.position.set(-3.5, 2.8, 2.2);
      scene.add(fillLight);

      // Crisp rim light separates black hair & black shorts cleanly from light backdrop
      const rimLight = new THREE.DirectionalLight(0xffffff, 0.78);
      rimLight.position.set(-1.4, 3.6, -4.4);
      scene.add(rimLight);

      // Architectural studio floor & subtle circular shadow turntable
      const floorGeo = new THREE.CircleGeometry(14, 64);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0xdce1e8,
        roughness: 0.92,
        metalness: 0.0,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.receiveShadow = true;
      scene.add(floor);

      // Crisp subtle grid with polygonOffset so it never Z-fights with floor
      const grid = new THREE.GridHelper(10, 20, 0xb8c0cc, 0xc9d0da);
      grid.position.y = 0.002;
      const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
      gridMats.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.48;
      });
      scene.add(grid);

      // Subtle grounded plinth disc ring under feet
      const ringGeo = new THREE.RingGeometry(0.68, 0.7, 64);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x9aa4b2,
        transparent: true,
        opacity: 0.55,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.004;
      scene.add(ring);

      // Build soft radial contact shadow texture (ensures grounded look even on software WebGL)
      const shCanvas = document.createElement('canvas');
      shCanvas.width = 128;
      shCanvas.height = 128;
      const shCtx = shCanvas.getContext('2d')!;
      const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
      grad.addColorStop(0, 'rgba(20, 24, 32, 0.28)');
      grad.addColorStop(0.55, 'rgba(20, 24, 32, 0.09)');
      grad.addColorStop(1, 'rgba(20, 24, 32, 0)');
      shCtx.fillStyle = grad;
      shCtx.fillRect(0, 0, 128, 128);
      const shTex = new THREE.CanvasTexture(shCanvas);
      const shadowPlaneGeo = new THREE.PlaneGeometry(1.15, 0.85);
      shadowPlaneGeo.rotateX(-Math.PI / 2);
      const shadowPlaneMat = new THREE.MeshBasicMaterial({
        map: shTex,
        transparent: true,
        depthWrite: false,
      });
      const maleShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
      maleShadow.position.y = 0.006;
      scene.add(maleShadow);
      const refShadow = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
      refShadow.position.y = 0.006;
      refShadow.visible = false;
      scene.add(refShadow);

      // OrbitControls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(...CAMERA_PRESETS.full.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.65;
      controls.maxDistance = 8.5;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.addEventListener('start', () => {
        cameraGoalRef.current.active = false;
      });
      controls.update();

      // Create remodeled male character (rotate PI on Y so -Z front faces +Z camera!)
      const maleHolder = new THREE.Group();
      maleHolder.scale.setScalar(SCALE);
      maleHolder.rotation.y = Math.PI;
      scene.add(maleHolder);

      const maleRig = createMaleCharacter();
      maleRigRef.current = maleRig;
      maleHolder.add(maleRig.root);
      maleRig.rightHand.gripPropBlade.visible = propsRef.current.propType === 'blade';
      maleRig.rightHand.gripPropBlock.visible = propsRef.current.propType === 'block';

      // Load original reference female model asynchronously for side-by-side compare
      const refHolder = new THREE.Group();
      refHolder.scale.setScalar(SCALE);
      refHolder.rotation.y = Math.PI;
      refHolder.visible = false;
      scene.add(refHolder);

      let disposed = false;
      let refLoadStarted = false;
      let refNextRetryAt = 0;
      let prevShowRef = false;
      const ensureReferenceLoaded = () => {
        if (refLoadStarted || disposed || Date.now() < refNextRetryAt) return;
        refLoadStarted = true;
        loadReferenceBedrockModel('/assets/aistudio/geometry_3636cb88.json', '/assets/aistudio/ying2_3d8109ac.png')
          .then((loaded) => {
            if (disposed) {
              loaded.dispose();
              return;
            }
            refRigRef.current = loaded;
            refHolder.add(loaded.root);
            if (propsRef.current.wireframe) {
              loaded.root.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
                  if (mat) mat.wireframe = true;
                }
              });
            }
          })
          .catch(() => {
            // Cooldown before allowing another manual view-mode toggle attempt
            refLoadStarted = false;
            refNextRetryAt = Date.now() + 10000;
          });
      };
      if (propsRef.current.viewMode === 'reference' || propsRef.current.viewMode === 'compare') {
        prevShowRef = true;
        ensureReferenceLoaded();
      }

      const animState = createAnimatorState();
      const clock = new THREE.Clock();
      let rafId = 0;

      const handleResize = () => {
        if (!mount) return;
        const w = mount.clientWidth || window.innerWidth;
        const h = mount.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const ro = new ResizeObserver(handleResize);
      ro.observe(mount);
      window.addEventListener('resize', handleResize);

      const tick = () => {
        if (disposed) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        const cur = propsRef.current;

        // Position & visibility by view mode
        const showMale = cur.viewMode === 'male' || cur.viewMode === 'compare';
        const showRef = cur.viewMode === 'reference' || cur.viewMode === 'compare';
        if (showRef && !prevShowRef && !refRigRef.current) {
          ensureReferenceLoaded();
        }
        prevShowRef = showRef;
        maleHolder.visible = showMale;
        refHolder.visible = showRef && refRigRef.current !== null;
        maleShadow.visible = showMale;
        refShadow.visible = showRef && refRigRef.current !== null;

        if (cur.viewMode === 'compare') {
          maleHolder.position.x = -0.58;
          refHolder.position.x = 0.58;
          maleShadow.position.x = -0.58;
          refShadow.position.x = 0.58;
          ring.visible = false;
        } else {
          maleHolder.position.x = 0;
          refHolder.position.x = 0;
          maleShadow.position.x = 0;
          refShadow.position.x = 0;
          ring.visible = true;
        }

        // Update male animation (expressions, lip-sync, fingers, hair sway, poses)
        updateMaleAnimation(
          maleRig,
          animState,
          dt,
          cur.expression,
          cur.autoBlink,
          cur.handPose,
          cur.manualFingerCurl,
          cur.bodyPose
        );

        // Gentle alive idle sway on reference model when visible
        if (refRigRef.current && refHolder.visible && refRigRef.current.head) {
          refRigRef.current.head.rotation.y = Math.sin(animState.time * 0.65) * 0.05;
        }

        // Smooth camera preset damping
        if (cameraGoalRef.current.active) {
          const k = isSoftwareGl ? 1 : 7.5;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoalRef.current.pos.x, k, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoalRef.current.pos.y, k, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoalRef.current.pos.z, k, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraGoalRef.current.target.x, k, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraGoalRef.current.target.y, k, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraGoalRef.current.target.z, k, dt);
          if (
            camera.position.distanceTo(cameraGoalRef.current.pos) < 0.015 &&
            controls.target.distanceTo(cameraGoalRef.current.target) < 0.015
          ) {
            cameraGoalRef.current.active = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          setTimeout(() => {
            rafId = requestAnimationFrame(tick);
          }, 32);
        } else {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        ro.disconnect();
        window.removeEventListener('resize', handleResize);
        renderer.domElement.removeEventListener('webglcontextlost', onLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
        controls.dispose();
        maleRig.dispose();
        refRigRef.current?.dispose();
        floorGeo.dispose();
        floorMat.dispose();
        ringGeo.dispose();
        ringMat.dispose();
        shadowPlaneGeo.dispose();
        shadowPlaneMat.dispose();
        shTex.dispose();
        envTex.dispose();
        roomEnv.dispose();
        pmrem.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === mount) {
          mount.removeChild(renderer.domElement);
        }
      };
    }, []);

    return (
      <div className="relative w-full h-full">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#e6eaef] text-[#14171c] text-sm font-medium">
            Konteks WebGL terputus. Memulihkan tampilan 3D...
          </div>
        )}
      </div>
    );
  }
);
