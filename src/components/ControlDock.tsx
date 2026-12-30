import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Hand,
  Layers,
  RotateCcw,
  Smile,
  User,
} from 'lucide-react';
import type {
  BodyPoseId,
  CameraPresetId,
  ExpressionId,
  HandPoseId,
  PropType,
  ViewMode,
} from '../model/types';

type TabId = 'model' | 'expression' | 'hands' | 'pose';

interface ControlDockProps {
  visible: boolean;
  onToggleVisible: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (v: ViewMode) => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  expression: ExpressionId;
  onChangeExpression: (e: ExpressionId) => void;
  autoBlink: boolean;
  onToggleAutoBlink: () => void;
  handPose: HandPoseId;
  onChangeHandPose: (p: HandPoseId) => void;
  manualFingerCurl: number | null;
  onChangeManualCurl: (v: number | null) => void;
  propType: PropType;
  onChangePropType: (p: PropType) => void;
  bodyPose: BodyPoseId;
  onChangeBodyPose: (p: BodyPoseId) => void;
  cameraPreset: CameraPresetId;
  onSelectCamera: (c: CameraPresetId) => void;
  onResetCamera: () => void;
  onExportJSON: () => void;
  onExportPNG: () => void;
}

const EXPRESSIONS: { id: ExpressionId; label: string }[] = [
  { id: 'neutral', label: 'Netral' },
  { id: 'happy', label: 'Senang' },
  { id: 'determined', label: 'Serius' },
  { id: 'surprised', label: 'Kaget' },
  { id: 'angry', label: 'Marah' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'wink', label: 'Kedip' },
  { id: 'talking', label: 'Bicara' },
];

const HAND_POSES: { id: HandPoseId; label: string }[] = [
  { id: 'relaxed', label: 'Rileks' },
  { id: 'open', label: 'Terbuka' },
  { id: 'fist', label: 'Kepal' },
  { id: 'point', label: 'Tunjuk' },
  { id: 'grip', label: 'Genggam' },
];

const BODY_POSES: { id: BodyPoseId; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Jalan' },
  { id: 'ready', label: 'Siap' },
  { id: 'action', label: 'Aksi' },
];

const CAMERAS: { id: CameraPresetId; label: string }[] = [
  { id: 'full', label: 'Penuh' },
  { id: 'face', label: 'Wajah' },
  { id: 'hands', label: 'Tangan' },
  { id: 'back', label: 'Belakang' },
];

export function ControlDock(props: ControlDockProps) {
  const [tab, setTab] = useState<TabId>('expression');

  const btnClass = (active: boolean) =>
    active
      ? 'bg-[#14171c] text-[#f7f8fa] border-[#14171c]'
      : 'bg-white text-[#23272f] border-[#14171c]/12 hover:border-[#14171c]/35 hover:bg-[#f0f2f5]';

  if (!props.visible) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={props.onToggleVisible}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#f7f8fa]/95 border border-[#14171c]/15 text-[#14171c] text-xs font-medium shadow-md hover:bg-white transition-colors cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span>Tampilkan Kontrol</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-24px)] max-w-[780px] pointer-events-auto">
      <div className="rounded-xl bg-[#f7f8fa]/95 border border-[#14171c]/12 shadow-[0_12px_32px_rgba(20,23,28,0.12)] overflow-hidden">
        {/* Tabs header row */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 border-b border-[#14171c]/8">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'model', label: 'Model', icon: Layers },
                { id: 'expression', label: 'Ekspresi', icon: Smile },
                { id: 'hands', label: 'Tangan & Jari', icon: Hand },
                { id: 'pose', label: 'Pose & Kamera', icon: User },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  tab === id
                    ? 'bg-[#14171c] text-[#f7f8fa]'
                    : 'text-[#3f4550] hover:bg-[#14171c]/6'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={props.onResetCamera}
              title="Reset Kamera"
              className="p-1.5 rounded-lg text-[#4b5260] hover:text-[#14171c] hover:bg-[#14171c]/6 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={props.onToggleVisible}
              title="Sembunyikan Panel (H)"
              className="p-1.5 rounded-lg text-[#4b5260] hover:text-[#14171c] hover:bg-[#14171c]/6 transition-colors cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Active tab content */}
        <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5">
          {tab === 'model' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'male', label: 'Laki-Laki' },
                    { id: 'compare', label: 'Bandingkan' },
                    { id: 'reference', label: 'Referensi Asli' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => props.onChangeViewMode(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.viewMode === m.id
                    )}`}
                  >
                    {m.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={props.onToggleWireframe}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                    props.wireframe
                  )}`}
                >
                  Wireframe
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={props.onExportJSON}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#14171c] text-white hover:bg-[#2a2f3a] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>geometry.json</span>
                </button>
                <button
                  type="button"
                  onClick={props.onExportPNG}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-[#14171c] border border-[#14171c]/18 hover:bg-[#eef0f3] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tekstur PNG</span>
                </button>
              </div>
            </>
          )}

          {tab === 'expression' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPRESSIONS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => props.onChangeExpression(ex.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.expression === ex.id
                    )}`}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={props.onToggleAutoBlink}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                  props.autoBlink
                )}`}
              >
                Kedip Otomatis
              </button>
            </>
          )}

          {tab === 'hands' && (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {HAND_POSES.map((hp) => (
                  <button
                    key={hp.id}
                    type="button"
                    onClick={() => {
                      props.onChangeManualCurl(null);
                      props.onChangeHandPose(hp.id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.manualFingerCurl === null && props.handPose === hp.id
                    )}`}
                  >
                    {hp.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 min-w-[148px]">
                <span className="text-[11px] font-medium text-[#4b5260] whitespace-nowrap">Tekuk</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={props.manualFingerCurl ?? 0.3}
                  onChange={(e) => props.onChangeManualCurl(parseFloat(e.target.value))}
                  className="studio-slider w-24"
                />
                <span className="text-[11px] font-mono-num text-[#14171c] w-7 text-right">
                  {Math.round((props.manualFingerCurl ?? 0.3) * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'none', label: 'Kosong' },
                    { id: 'blade', label: 'Pedang' },
                    { id: 'block', label: 'Balok' },
                  ] as const
                ).map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => {
                      props.onChangePropType(pr.id);
                      if (pr.id !== 'none') {
                        props.onChangeManualCurl(null);
                        props.onChangeHandPose('grip');
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.propType === pr.id
                    )}`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'pose' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {BODY_POSES.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => props.onChangeBodyPose(bp.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.bodyPose === bp.id
                    )}`}
                  >
                    {bp.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#5a6270] mr-0.5" />
                {CAMERAS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => props.onSelectCamera(c.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${btnClass(
                      props.cameraPreset === c.id
                    )}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
