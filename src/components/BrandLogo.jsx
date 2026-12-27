import React from 'react';

/**
 * Bespoke ChaosHub Brand Emblem.
 * Angular obsidian hex-cut housing with a precision split C+H forged blade glyph
 * driven dynamically by the user's chosen accent color (`var(--cyan)`).
 */
export default function BrandLogo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="ChaosHub Logo"
    >
      {/* Chamfered Obsidian Octagon Frame */}
      <path
        d="M11 2.5H29L37.5 11V29L29 37.5H11L2.5 29V11L11 2.5Z"
        fill="#0b0b0f"
        stroke="var(--cyan, #38bdf8)"
        strokeOpacity="0.55"
        strokeWidth="1.6"
      />
      <path
        d="M12.2 5.2H27.8L34.8 12.2V27.8L27.8 34.8H12.2L5.2 27.8V12.2L12.2 5.2Z"
        fill="#111118"
        stroke="#ffffff"
        strokeOpacity="0.08"
        strokeWidth="1"
      />
      {/* Left Precision 'C' Blade */}
      <path
        d="M18.2 10.5L10.4 15.6V24.4L18.2 29.5V25.2L13.8 22.3V17.7L18.2 14.8V10.5Z"
        fill="#f8fafc"
      />
      {/* Right Precision 'H' Pillar + Bridge */}
      <path
        d="M21.4 10.5H25V18.1H28.2V10.5H31.2V29.5H28.2V21.5H25V29.5H21.4V10.5Z"
        fill="var(--cyan, #38bdf8)"
      />
      {/* Central Chaos Core Diamond */}
      <polygon
        points="19.8,17.2 22.1,20 19.8,22.8 17.5,20"
        fill="#ffffff"
      />
    </svg>
  );
}
