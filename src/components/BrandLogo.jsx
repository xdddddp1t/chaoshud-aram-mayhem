import React from 'react';

export default function BrandLogo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="ChaosHUD Logo"
    >
      <defs>
        <linearGradient id="chGlassBg" x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="52%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#312e81" />
        </linearGradient>
        <linearGradient id="chGlassSheen" x1="4" y1="2" x2="26" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="chPrism" x1="11" y1="8" x2="26" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#bae6fd" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="10" fill="url(#chGlassBg)" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="9.25" stroke="#e0f2fe" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M2 10C2 5.58172 5.58172 2 10 2H26C30.4183 2 34 5.58172 34 10V13.5C25.5 16.5 11.5 16.5 2 13.5V10Z" fill="url(#chGlassSheen)" />
      {/* Geometric ChaosHUD Diamond-C Prism */}
      <path
        d="M18 7.5L26.5 13.8L22.6 16.7L18 13.3L12.6 18L18 22.7L22.6 19.3L26.5 22.2L18 28.5L7.8 18L18 7.5Z"
        fill="url(#chPrism)"
      />
      <circle cx="23.5" cy="18" r="2.2" fill="#e0f2fe" />
    </svg>
  );
}
