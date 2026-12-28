import React, { useEffect, useRef, useState } from 'react';
import BrandLogo from './BrandLogo';
import { getDdragonVersion } from '../utils/ddragon';

// Module-scoped flag so the splash plays strictly ONCE per process start
// (never replays on Alt+Tab, window blur/focus, or parent re-renders).
let hasFinishedBootSplash = false;

export default function BootSplash({ onDone }) {
  const [phase, setPhase] = useState(() => (hasFinishedBootSplash ? 'done' : 'loading'));
  const [stageIdx, setStageIdx] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const shortPatch = String(getDdragonVersion() || '16.24.1')
    .split('.')
    .slice(0, 2)
    .join('.');

  const stages = [
    { pct: 26, label: `Wczytywanie bohaterów (${shortPatch})...` },
    { pct: 68, label: 'Indeksowanie kart ARAM: Mayhem...' },
    { pct: 100, label: 'Gotowe!' }
  ];

  useEffect(() => {
    if (hasFinishedBootSplash) {
      setPhase('done');
      onDoneRef.current && onDoneRef.current();
      return;
    }
    let alive = true;
    const t1 = setTimeout(() => alive && setStageIdx(1), 300);
    const t2 = setTimeout(() => alive && setStageIdx(2), 680);
    const fadeTimer = setTimeout(() => {
      if (alive) setPhase('fading');
    }, 920);
    const doneTimer = setTimeout(() => {
      hasFinishedBootSplash = true;
      if (alive) setPhase('done');
      onDoneRef.current && onDoneRef.current();
    }, 1160);
    return () => {
      alive = false;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  const cur = stages[Math.min(stageIdx, stages.length - 1)];

  return (
    <div
      className={`v31-ob-backdrop ${phase === 'fading' ? 'is-fading' : ''}`}
      style={{ zIndex: 9999 }}
      role="status"
      aria-label="Uruchamianie ChaosHub"
      onClick={() => {
        hasFinishedBootSplash = true;
        setPhase('done');
        onDoneRef.current && onDoneRef.current();
      }}
    >
      <div className="v31-ob-ambient" aria-hidden="true" />
      <div className="v31-ob-step">
        <div className="v31-ob-logo-ring">
          <BrandLogo size={48} />
        </div>
        <div className="v31-ob-load-title">ChaosHub</div>
        <div className="v31-ob-load-sub">{cur.label}</div>
        <div className="v31-ob-load-track" aria-hidden="true">
          <div className="v31-ob-load-fill" style={{ width: `${cur.pct}%` }} />
        </div>
      </div>
    </div>
  );
}
