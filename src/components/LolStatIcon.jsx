import React from 'react';

/**
 * Crisp League-of-Legends-faithful in-game stat vector icons (zero network lag, zero 404s,
 * exact Riot color semantics for AP, AD, Armor, MR, HP, Attack Speed, Ability Haste, Crit, etc.).
 */
const STAT_META = {
  ap: { color: '#9b7eff', title: 'Moc Umiejętności (AP)' },
  ad: { color: '#f97316', title: 'Obrażenia od Ataku (AD)' },
  armor: { color: '#eab308', title: 'Pancerz (Armor)' },
  mr: { color: '#38bdf8', title: 'Odporność na Magię (MR)' },
  hp: { color: '#22c55e', title: 'Zdrowie (HP)' },
  as: { color: '#facc15', title: 'Prędkość Ataku (AS)' },
  ah: { color: '#cbd5e1', title: 'Przyspieszenie Umiejętności (AH)' },
  crit: { color: '#ef4444', title: 'Szansa na Trafienie Krytyczne (Crit)' },
  ms: { color: '#e2e8f0', title: 'Prędkość Ruchu (MS)' },
  lethality: { color: '#fb7185', title: 'Destrukcja / Przebicie Pancerza' },
  mpen: { color: '#c084fc', title: 'Przebicie Odporności na Magię' },
  lifesteal: { color: '#f43f5e', title: 'Kradzież Życia / Wszechwampiryzm' },
  tenacity: { color: '#94a3b8', title: 'Nieustępliwość (Tenacity)' },
  mana: { color: '#60a5fa', title: 'Mana / Regeneracja Many' },
  heal: { color: '#34d399', title: 'Siła Leczenia i Tarcz' },
  range: { color: '#a5b4fc', title: 'Zasięg Ataku' },
  gold: { color: '#fbbf24', title: 'Złoto' }
};

export function getStatColor(stat) {
  return STAT_META[stat]?.color || '#cbd5e1';
}

export default function LolStatIcon({ stat = 'ap', size = 14, className = '', style }) {
  const key = String(stat || 'ap').toLowerCase();
  const meta = STAT_META[key] || STAT_META.ap;
  const c = meta.color;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`lol-stat-svg ${className}`}
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle', ...style }}
      aria-label={meta.title}
    >
      {key === 'ap' && (
        <>
          <path
            d="M10 1.8L12.1 7.2L17.8 6.8L13.4 10.6L15.6 16.2L10 13L4.4 16.2L6.6 10.6L2.2 6.8L7.9 7.2L10 1.8Z"
            fill={c}
            fillOpacity="0.22"
            stroke={c}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="2.3" fill={c} />
        </>
      )}
      {key === 'ad' && (
        <>
          <path
            d="M15.8 3.2L16.8 4.2L9.4 11.6L11.2 13.4L9.8 14.8L8 13L5.1 15.9L3.6 14.4L6.5 11.5L4.7 9.7L6.1 8.3L7.9 10.1L15.8 3.2Z"
            fill={c}
          />
          <path d="M12.2 2.8L17.2 2.8L17.2 7.8" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {key === 'armor' && (
        <path
          d="M10 2.2L16.2 4.8V9.6C16.2 13.7 13.5 16.5 10 17.8C6.5 16.5 3.8 13.7 3.8 9.6V4.8L10 2.2Z"
          fill={c}
          fillOpacity="0.24"
          stroke={c}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {key === 'mr' && (
        <>
          <circle cx="10" cy="10" r="6.8" fill={c} fillOpacity="0.18" stroke={c} strokeWidth="1.5" />
          <path d="M10 4.8L14 10L10 15.2L6 10L10 4.8Z" fill={c} />
        </>
      )}
      {key === 'hp' && (
        <path
          d="M10 16.8C10 16.8 3.2 12.6 3.2 7.6C3.2 5.2 5 3.5 7.2 3.5C8.5 3.5 9.5 4.2 10 5.1C10.5 4.2 11.5 3.5 12.8 3.5C15 3.5 16.8 5.2 16.8 7.6C16.8 12.6 10 16.8 10 16.8Z"
          fill={c}
          fillOpacity="0.28"
          stroke={c}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      )}
      {key === 'as' && (
        <>
          <path d="M4 15.5L13.5 4.5M8.5 16L16.5 7" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M10.5 4.2H14V7.7M13.5 6.8H16.8V10.1" stroke={c} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {key === 'ah' && (
        <>
          <path
            d="M5.5 3.2H14.5M5.5 16.8H14.5M6.5 3.2C6.5 6.6 10 8.5 10 10C10 11.5 6.5 13.4 6.5 16.8M13.5 3.2C13.5 6.6 10 8.5 10 10C10 11.5 13.5 13.4 13.5 16.8"
            stroke={c}
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {key === 'crit' && (
        <path
          d="M10 2L11.8 7.6L17.5 6.2L13 10.2L16.8 15L11.2 13L10 18L8.8 13L3.2 15L7 10.2L2.5 6.2L8.2 7.6L10 2Z"
          fill={c}
          fillOpacity="0.3"
          stroke={c}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {key === 'ms' && (
        <path
          d="M4 13.5H16.5L14.5 16H4V13.5ZM5.5 11.2L11.8 5.2L13.4 6.8L10.5 9.6H15.2L13.4 11.2H5.5Z"
          fill={c}
        />
      )}
      {key === 'lethality' && (
        <>
          <path d="M16 3.5L9 10.5M10.8 12.3L7.2 8.7M8.5 11L4.2 15.3" stroke={c} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12.5 3.5H16.2V7.2" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="14.5" cy="14.5" r="2.2" fill={c} fillOpacity="0.45" stroke={c} strokeWidth="1.2" />
        </>
      )}
      {key === 'mpen' && (
        <>
          <path d="M10 2.4L16 6V14L10 17.6L4 14V6L10 2.4Z" stroke={c} strokeWidth="1.45" strokeDasharray="3 1.6" />
          <path d="M6.5 13.5L13.8 6.2M10.2 6.2H13.8V9.8" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {key === 'lifesteal' && (
        <path
          d="M10 2.5C10 2.5 15.2 8.2 15.2 12C15.2 14.9 12.9 17.2 10 17.2C7.1 17.2 4.8 14.9 4.8 12C4.8 8.2 10 2.5 10 2.5Z"
          fill={c}
          fillOpacity="0.32"
          stroke={c}
          strokeWidth="1.55"
        />
      )}
      {key === 'tenacity' && (
        <>
          <rect x="3.5" y="7" width="5.5" height="6" rx="2.5" stroke={c} strokeWidth="1.6" />
          <rect x="11" y="7" width="5.5" height="6" rx="2.5" stroke={c} strokeWidth="1.6" />
          <path d="M8.5 10H11.5" stroke={c} strokeWidth="1.7" strokeLinecap="round" />
        </>
      )}
      {key === 'mana' && (
        <path
          d="M10 2.4L14.8 10.6C15.6 12 15.2 14 13.8 15.2C11.7 17 8.3 17 6.2 15.2C4.8 14 4.4 12 5.2 10.6L10 2.4Z"
          fill={c}
          fillOpacity="0.3"
          stroke={c}
          strokeWidth="1.55"
        />
      )}
      {key === 'heal' && (
        <path
          d="M8.2 3.5H11.8V8.2H16.5V11.8H11.8V16.5H8.2V11.8H3.5V8.2H8.2V3.5Z"
          fill={c}
          fillOpacity="0.3"
          stroke={c}
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
      )}
      {key === 'range' && (
        <>
          <circle cx="10" cy="10" r="6" stroke={c} strokeWidth="1.45" />
          <circle cx="10" cy="10" r="2" fill={c} />
          <path d="M10 2V5M10 15V18M2 10H5M15 10H18" stroke={c} strokeWidth="1.45" strokeLinecap="round" />
        </>
      )}
      {key === 'gold' && (
        <>
          <circle cx="10" cy="10" r="6.8" fill={c} fillOpacity="0.25" stroke={c} strokeWidth="1.55" />
          <circle cx="10" cy="10" r="3.4" stroke={c} strokeWidth="1.35" />
        </>
      )}
    </svg>
  );
}
