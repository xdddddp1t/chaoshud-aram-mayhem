import React from 'react';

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
import grievousIcon from '../assets/lol-stats/grievous.png';

/**
 * Official 1:1 League of Legends in-game stat icons bundled locally (0 ms load, zero network requests).
 */
const STAT_META = {
  ap: { color: '#9b7eff', title: 'Moc Umiejętności (AP)', src: apIcon },
  ad: { color: '#f97316', title: 'Obrażenia od Ataku (AD)', src: adIcon },
  armor: { color: '#eab308', title: 'Pancerz (Armor)', src: armorIcon },
  mr: { color: '#38bdf8', title: 'Odporność na Magię (MR)', src: mrIcon },
  hp: { color: '#22c55e', title: 'Zdrowie (HP)', src: hpIcon },
  as: { color: '#facc15', title: 'Prędkość Ataku (AS)', src: asIcon },
  ah: { color: '#cbd5e1', title: 'Przyspieszenie Umiejętności (AH)', src: ahIcon },
  crit: { color: '#ef4444', title: 'Szansa na Trafienie Krytyczne (Crit)', src: critIcon },
  ms: { color: '#e2e8f0', title: 'Prędkość Ruchu (MS)', src: msIcon },
  lethality: { color: '#fb7185', title: 'Destrukcja / Przebicie Pancerza', src: lethalityIcon },
  mpen: { color: '#c084fc', title: 'Przebicie Odporności na Magię', src: mpenIcon },
  lifesteal: { color: '#f43f5e', title: 'Kradzież Życia / Wszechwampiryzm', src: lifestealIcon },
  omnivamp: { color: '#fb7185', title: 'Wszechwampiryzm (Omnivamp)', src: omnivampIcon },
  grievous: { color: '#f87171', title: 'Głębokie Rany (Anti-Heal)', src: grievousIcon },
  tenacity: { color: '#94a3b8', title: 'Nieustępliwość (Tenacity)', src: tenacityIcon },
  mana: { color: '#60a5fa', title: 'Mana / Regeneracja Many', src: manaIcon },
  heal: { color: '#34d399', title: 'Siła Leczenia i Tarcz', src: healIcon },
  range: { color: '#a5b4fc', title: 'Zasięg Ataku', src: rangeIcon },
  gold: { color: '#fbbf24', title: 'Złoto', src: goldIcon }
};

export function getStatColor(stat) {
  return STAT_META[stat]?.color || '#cbd5e1';
}

export default function LolStatIcon({ stat = 'ap', size = 14, className = '', style }) {
  const key = String(stat || 'ap').toLowerCase();
  const meta = STAT_META[key] || STAT_META.ap;

  return (
    <img
      src={meta.src}
      width={size}
      height={size}
      alt={meta.title}
      title={meta.title}
      draggable={false}
      className={`lol-stat-img ${className}`}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        display: 'inline-block',
        verticalAlign: 'middle',
        ...style
      }}
    />
  );
}
