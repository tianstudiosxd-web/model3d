import { useCallback, useEffect, useRef, useState } from 'react';
import { CharacterViewport, type CharacterViewportHandle } from './components/CharacterViewport';
import { ControlDock } from './components/ControlDock';
import type {
  BodyPoseId,
  CameraPresetId,
  ExpressionId,
  HandPoseId,
  PropType,
  ViewMode,
} from './model/types';

export default function App() {
  const viewportRef = useRef<CharacterViewportHandle | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('male');
  const [wireframe, setWireframe] = useState(false);
  const [expression, setExpression] = useState<ExpressionId>('neutral');
  const [autoBlink, setAutoBlink] = useState(true);
  const [handPose, setHandPose] = useState<HandPoseId>('relaxed');
  const [manualFingerCurl, setManualFingerCurl] = useState<number | null>(null);
  const [propType, setPropType] = useState<PropType>('none');
  const [bodyPose, setBodyPose] = useState<BodyPoseId>('idle');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('full');
  const [presetTick, setPresetTick] = useState(0);

  const handleSelectCamera = useCallback((c: CameraPresetId) => {
    setCameraPreset(c);
    setPresetTick((t) => t + 1);
  }, []);

  const handleResetCamera = useCallback(() => {
    setCameraPreset('full');
    setPresetTick((t) => t + 1);
    viewportRef.current?.resetCamera();
  }, []);

  // Keyboard shortcut 'H' to hide/show controls dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setControlsVisible((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#e6eaef]">
      <CharacterViewport
        ref={viewportRef}
        viewMode={viewMode}
        expression={expression}
        autoBlink={autoBlink}
        handPose={handPose}
        manualFingerCurl={manualFingerCurl}
        propType={propType}
        bodyPose={bodyPose}
        wireframe={wireframe}
        cameraPreset={cameraPreset}
        presetTick={presetTick}
      />

      {/* Minimal top-left studio title (zero-pill, unobstructed viewport) */}
      <header className="fixed top-5 left-6 z-10 pointer-events-none">
        <h1 className="text-[19px] font-semibold tracking-tight text-[#14171c] leading-tight">
          Kuro 5D
        </h1>
        <p className="text-[12px] text-[#525a67] mt-0.5 leading-snug">
          Remodel karakter laki-laki · Rambut hitam anime · Jari artikulasi
        </p>
      </header>

      {/* Subtle compare labels positioned cleanly when side-by-side is active */}
      {viewMode === 'compare' && (
        <div className="fixed top-5 right-6 z-10 pointer-events-none flex items-center gap-4 text-[12px] font-medium text-[#3c434f]">
          <span>Kiri: Male Remodel</span>
          <span>Kanan: Referensi Asli</span>
        </div>
      )}

      <ControlDock
        visible={controlsVisible}
        onToggleVisible={() => setControlsVisible((v) => !v)}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        wireframe={wireframe}
        onToggleWireframe={() => setWireframe((w) => !w)}
        expression={expression}
        onChangeExpression={setExpression}
        autoBlink={autoBlink}
        onToggleAutoBlink={() => setAutoBlink((b) => !b)}
        handPose={handPose}
        onChangeHandPose={setHandPose}
        manualFingerCurl={manualFingerCurl}
        onChangeManualCurl={setManualFingerCurl}
        propType={propType}
        onChangePropType={setPropType}
        bodyPose={bodyPose}
        onChangeBodyPose={setBodyPose}
        cameraPreset={cameraPreset}
        onSelectCamera={handleSelectCamera}
        onResetCamera={handleResetCamera}
        onExportJSON={() => viewportRef.current?.exportJSON()}
        onExportPNG={() => viewportRef.current?.exportPNG()}
      />
    </div>
  );
}
