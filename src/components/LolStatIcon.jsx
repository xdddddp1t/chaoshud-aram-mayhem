import React, { useId } from 'react';

import apIcon from '../assets/lol-stats/ap.png';
import adIcon from '../assets/lol-stats/ad.png';
import armorIcon from '../assets/lol-stats/armor.png';
import mrIcon from '../assets/lol-stats/mr.png';
import hpIcon from '../assets/lol-stats/hp.png';
import asIcon from '../assets/lol-stats/as.png';
import ahIcon from '../assets/lol-stats/ah.png';
import critIcon from '../assets/lol-stats/crit.png';
import msIcon from '../assets/lol-stats/ms.png';
import lethalityIcon from '../assets/lol-stats/lethality.png';
import mpenIcon from '../assets/lol-stats/mpen.png';
import lifestealIcon from '../assets/lol-stats/lifesteal.png';
import tenacityIcon from '../assets/lol-stats/tenacity.png';
import manaIcon from '../assets/lol-stats/mana.png';
import healIcon from '../assets/lol-stats/heal.png';
import rangeIcon from '../assets/lol-stats/range.png';
import goldIcon from '../assets/lol-stats/gold.png';
import omnivampIcon from '../assets/lol-stats/omnivamp.png';

/**
 * Official 1:1 League of Legends in-game stat icons bundled locally (0 ms load, zero network requests).
 * grievous renders as a flat monochrome #e6dfca silhouette matching the rest of the LoL stat icon set.
 */
// v0.50 Official 1:1 League of Legends in-game stat colors
const STAT_META = {
  ap: { color: '#786cff', title: 'Moc Umiejętności (AP)', src: apIcon },
  ad: { color: '#f09236', title: 'Obrażenia od Ataku (AD)', src: adIcon },
  armor: { color: '#f2c94c', title: 'Pancerz (Armor)', src: armorIcon },
  mr: { color: '#52c4ff', title: 'Odporność na Magię (MR)', src: mrIcon },
  hp: { color: '#39d353', title: 'Zdrowie (HP)', src: hpIcon },
  as: { color: '#f6d465', title: 'Prędkość Ataku (AS)', src: asIcon },
  ah: { color: '#64d2ff', title: 'Przyspieszenie Umiejętności (AH)', src: ahIcon },
  crit: { color: '#e5534b', title: 'Szansa na Trafienie Krytyczne (Crit)', src: critIcon },
  ms: { color: '#f5f5f5', title: 'Prędkość Ruchu (MS)', src: msIcon },
  lethality: { color: '#e85d75', title: 'Destrukcja / Przebicie Pancerza', src: lethalityIcon },
  mpen: { color: '#b77bff', title: 'Przebicie Odporności na Magię', src: mpenIcon },
  lifesteal: { color: '#e04f5f', title: 'Kradzież Życia / Wszechwampiryzm', src: lifestealIcon },
  omnivamp: { color: '#e85d75', title: 'Wszechwampiryzm (Omnivamp)', src: omnivampIcon },
  grievous: { color: '#e5534b', title: 'Głębokie Rany (Anti-Heal)' },
  tenacity: { color: '#9aa8ff', title: 'Nieustępliwość (Tenacity)', src: tenacityIcon },
  mana: { color: '#3b9eff', title: 'Mana / Regeneracja Many', src: manaIcon },
  heal: { color: '#4ce0a0', title: 'Siła Leczenia i Tarcz', src: healIcon },
  range: { color: '#b8c4ff', title: 'Zasięg Ataku', src: rangeIcon },
  gold: { color: '#f2c94c', title: 'Złoto', src: goldIcon }
};

export function getStatColor(stat) {
  return STAT_META[stat]?.color || '#cbd5e1';
}

export default function LolStatIcon({ stat = 'ap', size = 14, className = '', style }) {
  const maskId = useId();
  const key = String(stat || 'ap').toLowerCase();
  const meta = STAT_META[key] || STAT_META.ap;
  const box = {
    width: size,
    height: size,
    flexShrink: 0,
    display: 'inline-block',
    verticalAlign: 'middle',
    ...style
  };

  if (key === 'grievous') {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        role="img"
        aria-label={meta.title}
        className={`lol-stat-img ${className}`}
        style={box}
      >
        <title>{meta.title}</title>
        <defs>
          <mask id={maskId}>
            <rect width="24" height="24" fill="#ffffff" />
            <path
              d="M19.5 3.2 L4.5 20.8"
              stroke="#000000"
              strokeWidth="3.4"
              strokeLinecap="butt"
            />
          </mask>
        </defs>
        <path
          fill={meta.color}
          mask={`url(#${maskId})`}
          d="M12 20.9c-.4 0-8.1-4.65-9.85-8.75C.65 8.65 1.4 5.05 4.5 3.65c2.25-1.02 4.5-.38 6.05 1.38L12 6.7l1.45-1.67c1.55-1.76 3.8-2.4 6.05-1.38 3.1 1.4 3.85 5 2.35 8.5C20.1 16.25 12.4 20.9 12 20.9z"
        />
      </svg>
    );
  }

  // v0.43: Render official LoL stat silhouette tinted vibrantly to each stat's real color via CSS mask!
  return (
    <span
      role="img"
      aria-label={meta.title}
      title={meta.title}
      className={`lol-stat-img lol-stat-tinted ${className}`}
      style={{
        ...box,
        backgroundColor: meta.color,
        WebkitMaskImage: `url(${meta.src})`,
        maskImage: `url(${meta.src})`,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        filter: `drop-shadow(0 0 4px ${meta.color}66)`
      }}
    />
  );
}
