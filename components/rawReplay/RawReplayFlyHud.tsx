import { useEffect, useState } from 'react';
import { Footprints, Gauge, Wind } from 'lucide-react';
import {
  RAW_REPLAY_FLY_SPEED_MAX,
  RAW_REPLAY_FLY_SPEED_MIN,
} from './freeFlyCamera';

interface RawReplayFlyHudProps {
  walkMode: boolean;
  speed: number;
  onSpeedChange: (value: number) => void;
  onToggleWalkMode: () => void;
}

interface KeycapSpec {
  code: string;
  label: string;
  hint: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

// Physical-keyboard stagger: the Q/W/E row sits about a third of a keycap
// left of the A/S/D home row instead of forming straight columns.
const KEYCAPS: KeycapSpec[] = [
  { code: 'KeyQ', label: 'Q', hint: '▼', left: 24, top: 0, width: 32, height: 32 },
  { code: 'KeyW', label: 'W', hint: '', left: 60, top: 0, width: 32, height: 32 },
  { code: 'KeyE', label: 'E', hint: '▲', left: 96, top: 0, width: 32, height: 32 },
  { code: 'KeyA', label: 'A', hint: '', left: 36, top: 38, width: 32, height: 32 },
  { code: 'KeyS', label: 'S', hint: '', left: 72, top: 38, width: 32, height: 32 },
  { code: 'KeyD', label: 'D', hint: '', left: 108, top: 38, width: 32, height: 32 },
];

const KEY_CODES = new Set(KEYCAPS.map(key => key.code));

const isTypingTarget = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  if (!element) return false;
  return element.tagName === 'INPUT'
    || element.tagName === 'TEXTAREA'
    || element.tagName === 'SELECT'
    || element.isContentEditable;
};

/**
 * Free-camera training HUD: a tilted 3D WASD/QE deck, a persisted
 * travel-speed slider, and a toggle between hovering flight and
 * terrain-locked walking.
 */
export default function RawReplayFlyHud({
  walkMode,
  speed,
  onSpeedChange,
  onToggleWalkMode,
}: RawReplayFlyHudProps) {
  const [pressed, setPressed] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!KEY_CODES.has(event.code) || isTypingTarget(event.target)) return;
      setPressed(previous => {
        if (previous.has(event.code)) return previous;
        const next = new Set(previous);
        next.add(event.code);
        return next;
      });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (!KEY_CODES.has(event.code)) return;
      setPressed(previous => {
        if (!previous.has(event.code)) return previous;
        const next = new Set(previous);
        next.delete(event.code);
        return next;
      });
    };
    const clearPressed = () => setPressed(new Set());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearPressed);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearPressed);
    };
  }, []);

  return (
    <div className="raw-replay-fly-hud pointer-events-none absolute inset-x-0 top-6 z-20 flex justify-center px-2">
      <div
        onPointerEnter={() => setExpanded(true)}
        onPointerLeave={() => setExpanded(false)}
        className={`raw-replay-fly-hud-panel pointer-events-auto flex items-center rounded-b-xl transition-colors duration-150 ${
          expanded
            ? 'w-[min(390px,100%)] gap-2.5 border-x border-b border-cyan-300/20 bg-[#070b11]/94 px-2.5 pb-2 pt-2 shadow-[0_14px_38px_-22px_rgba(0,0,0,0.95)] backdrop-blur-xl'
            : 'w-[154px] gap-0 border-0 bg-transparent p-0 shadow-none'
        }`}
      >
        <div
          className="raw-replay-fly-deck relative h-[62px] w-[154px] shrink-0"
          style={{ perspective: '700px' }}
          aria-hidden="true"
        >
          <div
            className="absolute left-0 top-0 h-[72px] w-[176px] origin-top-left"
            style={{ transform: 'rotateX(24deg) rotateZ(-7deg) scale(0.875)', transformStyle: 'preserve-3d' }}
          >
            <div
              className="absolute inset-x-0 bottom-1 top-2 rounded-[14px] border border-white/10 bg-gradient-to-b from-white/[0.06] to-black/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_14px_26px_rgba(0,0,0,0.55)]"
              style={{ transform: 'translateZ(-8px)' }}
            />

            {KEYCAPS.map(key => {
              const isPressed = pressed.has(key.code);
              const isDimmed = walkMode && (key.code === 'KeyQ' || key.code === 'KeyE');
              return (
                <div
                  key={key.code}
                  className={`absolute flex flex-col items-center justify-center rounded-[7px] border font-mono transition-all duration-75 ${
                    isDimmed
                      ? 'border-white/[0.06] bg-[#0c131c] text-slate-600 shadow-[0_2px_0_#060b12]'
                      : isPressed
                        ? 'border-cyan-300/75 bg-cyan-400/30 text-cyan-50 shadow-[0_1px_0_#060b12,0_0_20px_rgba(34,211,238,0.55)]'
                        : 'border-white/15 bg-gradient-to-b from-[#2c394b] to-[#101823] text-slate-200 shadow-[0_3px_0_#060b12,0_6px_10px_rgba(0,0,0,0.5)]'
                  }`}
                  style={{
                    left: key.left,
                    top: key.top,
                    width: key.width,
                    height: key.height,
                    transform: isPressed && !isDimmed ? 'translateY(2px)' : undefined,
                  }}
                >
                  <span className="text-[12px] font-bold leading-none">{key.label}</span>
                  {key.hint && (
                    <span className={`mt-0.5 text-[8px] ${isDimmed ? 'text-slate-700' : 'text-slate-400'}`}>
                      {key.hint}
                    </span>
                  )}
                  <span className="pointer-events-none absolute inset-x-1 top-1 h-px rounded bg-white/20" />
                </div>
              );
            })}

          </div>
        </div>

        <div className={`min-w-0 flex-1 ${expanded ? '' : 'hidden'}`}>
          <div className="flex items-center gap-1.5">
            <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-md border ${
              walkMode
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                : 'border-cyan-300/30 bg-cyan-400/10 text-cyan-200'
            }`}>
              {walkMode ? <Footprints className="h-3 w-3" /> : <Wind className="h-3 w-3" />}
            </span>
            <span className="text-[8.5px] font-bold uppercase tracking-[0.16em] text-slate-100">
              {walkMode ? 'Walk mode' : 'Fly mode'}
            </span>
            <span className="ml-auto rounded border border-white/10 bg-white/[0.04] px-1.5 py-px text-[7px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Drag look
            </span>
          </div>

          <p className="mt-0.5 text-[8px] leading-[13px] text-slate-400">
            {walkMode
              ? 'WASD walk · Shift jog · left-drag to look'
              : 'WASD move · Q/E down/up · left-drag to steer'}
          </p>

          <label className="mt-1.5 block">
            <div className="flex items-center justify-between text-[8.5px] text-slate-400">
              <span className="flex items-center gap-1">
                <Gauge className="h-2.5 w-2.5" />
                {walkMode ? 'Walk speed' : 'Fly speed'}
              </span>
              <span className="font-mono text-slate-100">{speed.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={RAW_REPLAY_FLY_SPEED_MIN}
              max={RAW_REPLAY_FLY_SPEED_MAX}
              step={0.05}
              value={speed}
              onChange={event => onSpeedChange(Number(event.target.value))}
              className="mt-0.5 h-1 w-full cursor-pointer accent-cyan-400"
              aria-label="Fly and walk speed multiplier"
            />
          </label>

          <button
            type="button"
            onClick={onToggleWalkMode}
            aria-pressed={walkMode}
            className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1 text-[8.5px] font-medium transition-colors ${
              walkMode
                ? 'border-emerald-400/30 bg-emerald-500/12 text-emerald-200 hover:border-emerald-300/50'
                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-300/35 hover:bg-cyan-400/[0.07] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {walkMode ? <Wind className="h-2.5 w-2.5" /> : <Footprints className="h-2.5 w-2.5" />}
              {walkMode ? 'Back to fly' : 'Walk mode'}
            </span>
            <span className="font-mono text-[8px] text-slate-500">
              {walkMode ? 'Q / E off' : 'On the ground'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
