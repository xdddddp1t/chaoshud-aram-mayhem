import React, { useEffect, useRef, useState } from 'react';
import BrandLogo from './BrandLogo';
import { APP_VERSION } from '../utils/appVersion';

// Module-scoped flag so the splash plays strictly ONCE per process start
// (never replays on Alt+Tab, window blur/focus, or parent re-renders).
let hasFinishedBootSplash = false;

export default function BootSplash({ onDone }) {
  const [phase, setPhase] = useState(() => (hasFinishedBootSplash ? 'done' : 'loading'));
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (hasFinishedBootSplash) {
      setPhase('done');
      onDoneRef.current && onDoneRef.current();
      return;
    }
    let alive = true;
    const fadeTimer = setTimeout(() => {
      if (alive) setPhase('fading');
    }, 820);
    const doneTimer = setTimeout(() => {
      hasFinishedBootSplash = true;
      if (alive) setPhase('done');
      onDoneRef.current && onDoneRef.current();
    }, 1020);
    return () => {
      alive = false;
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      className={`ch-boot-splash ${phase === 'fading' ? 'is-fading' : ''}`}
      role="status"
      aria-label="Uruchamianie ChaosHub"
      onClick={() => {
        hasFinishedBootSplash = true;
        setPhase('done');
        onDoneRef.current && onDoneRef.current();
      }}
    >
      <div className="ch-boot-inner">
        <div className="ch-boot-logo-wrap">
          <BrandLogo size={56} />
        </div>
        <div className="ch-boot-title">CHAOSHUB</div>
        <div className="ch-boot-sub">ARAM: Mayhem · v{APP_VERSION}</div>
        <div className="ch-boot-bar-track" aria-hidden="true">
          <div className="ch-boot-bar-fill" />
        </div>
      </div>
    </div>
  );
}
