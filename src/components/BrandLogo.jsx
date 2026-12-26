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
      <rect width="36" height="36" rx="7" fill="#ffffff" />
      <path
        d="M9.5 10.5H15.2L18.2 21.8L22.2 10.5H27.4L20.8 26.5H15.4L9.5 10.5Z"
        fill="#111113"
      />
    </svg>
  );
}
