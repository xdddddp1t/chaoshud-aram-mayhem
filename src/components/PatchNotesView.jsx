import React, { useState } from 'react';
import { ExternalLink, Sparkles, Shield, Swords, Flame } from 'lucide-react';
import { rustBridge } from '../bridge';

const ARAM_PATCH_NOTES = {
  patch: '26.24 (16.24.1)',
  date: 'Grudzień 2026',
  riotUrl: 'https://www.leagueoflegends.com/en-us/news/tags/patch-notes/',
  sections: [
    {
      id: 'augments',
      title: 'Karty (Augmenty) — ARAM: Mayhem',
      icon: 'sparkles',
      items: [
        {
          name: 'Stackosaurus Rex',
          kind: 'nerf',
          badge: 'Wycofana',
          detail: 'Karta została tymczasowo wycofana z puli ARAM: Mayhem (zaktualizowano również bazę combosów ChaosHub).'
        },
        {
          name: 'Infernal Conduit / Jeweled Gauntlet',
          kind: 'adj',
          badge: 'Balans',
          detail: 'Wciąż absolutna czołówka tieru S+ na magach DoT i burst — lekkie dostrojenie skalowania pod późną fazę meczu.'
        },
        {
          name: 'ADAPt / Big Brain / Surge Field / With Haste',
          kind: 'adj',
          badge: 'Aktualizacja opisów',
          detail: 'Zaktualizowano realne przeliczniki i warunki aktywacji zgodnie z najnowszą wersją CommunityDragon i arenatracker.app.'
        },
        {
          name: 'Dual Wield / Typhoon / Tap Dancer',
          kind: 'buff',
          badge: 'Meta On-Hit',
          detail: 'Zestaw On-Hit / AS utrzymuje najwyższy winrate na strzelcach z wysokim zasięgiem i dodatkowymi efektami przy trafieniu.'
        }
      ]
    },
    {
      id: 'champions',
      title: 'Zmiany Bohaterów — Wyłącznie ARAM',
      icon: 'swords',
      items: [
        {
          name: 'Magowie dalekiego zasięgu (Lux, Xerath, Ziggs, Brand)',
          kind: 'nerf',
          badge: 'Balans ARAM',
          detail: 'Utrzymane ograniczenia obrażeń obszarowych i poke (-8% do -15% zadawanych obrażeń) dla zachowania tempa walk.'
        },
        {
          name: 'Zabójcy i wojownicy melee (Akali, Qiyana, Lee Sin, Evelynn)',
          kind: 'buff',
          badge: 'Buff ARAM',
          detail: 'Wzmocnienia przeżywalności (-5% do -10% otrzymywanych obrażeń + dodatkowa Nieustępliwość) ułatwiają inicjację na moście.'
        },
        {
          name: 'Wspierający / Enchanterzy (Sona, Seraphine, Soraka)',
          kind: 'adj',
          badge: 'Korekta leczenia',
          detail: 'Globalna redukcja leczenia sojuszników w ARAM (-50% leczenia poza sobą) + indywidualne modyfikatory tarcz i Haste.'
        }
      ]
    },
    {
      id: 'system',
      title: 'Przedmioty i Mechaniki Howling Abyss',
      icon: 'shield',
      items: [
        {
          name: 'Relikty Leczenia (4 punkty na moście)',
          kind: 'new',
          badge: 'Timery',
          detail: 'Pierwsze pojawienie dokładnie w 3:00, kolejne odrodzenia co ~90 s po podniesieniu — ChaosHub śledzi wszystkie 4 punkty na minimapie.'
        },
        {
          name: 'Pule kart na poziomach 3 / 7 / 11 / 15',
          kind: 'adj',
          badge: 'Mayhem',
          detail: 'Każdy gracz otrzymuje 4 wybory kart w trakcie meczu; osobne pule przerzutów dla każdej oferty (pamiętaj, by zostawiać reroll pod kluczowe pryzmatyczne poziomy).'
        },
        {
          name: 'Kule Poro-Snax i sklep',
          kind: 'adj',
          badge: 'Sklep',
          detail: 'Zakup pierwszych komponentów pod Core #1 zamiast przedmiotów Strażnika przyspiesza 1. skok mocy o ponad 950 złota.'
        }
      ]
    }
  ]
};

function PatchNotesView({ clientPatch }) {
  const [filter, setFilter] = useState('all');

  const visibleSections =
    filter === 'all'
      ? ARAM_PATCH_NOTES.sections
      : ARAM_PATCH_NOTES.sections.filter((s) => s.id === filter);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
      <div className="card-surface" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="vodka-page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={17} color="var(--cyan)" />
            Patch Notes — Tylko ARAM &amp; Mayhem
            <span className="party-region-pill">{clientPatch || ARAM_PATCH_NOTES.patch}</span>
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
            Skondensowane zmiany z ostatniej aktualizacji League of Legends dotyczące wyłącznie trybu ARAM i ARAM: Mayhem ({ARAM_PATCH_NOTES.date}).
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: 'Wszystko' },
            { id: 'augments', label: 'Karty' },
            { id: 'champions', label: 'Bohaterowie' },
            { id: 'system', label: 'System & Itemy' }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`pill-btn ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-sm btn-cyan"
            onClick={() => rustBridge.openExternalUrl(ARAM_PATCH_NOTES.riotUrl)}
          >
            <ExternalLink size={12} /> Pełny wpis Riot
          </button>
        </div>
      </div>

      {visibleSections.map((sec) => {
        const IconComp = sec.icon === 'sparkles' ? Sparkles : sec.icon === 'swords' ? Swords : Shield;
        return (
          <div key={sec.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 800, color: 'var(--text-1)', paddingLeft: 2 }}>
              <IconComp size={14} color="var(--cyan)" />
              {sec.title}
            </div>
            <div className="patch-notes-grid">
              {sec.items.map((item, idx) => (
                <div key={idx} className="patch-entry-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 750, color: 'var(--text-1)' }}>{item.name}</span>
                    <span className={`patch-tag ${item.kind}`}>{item.badge}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default React.memo(PatchNotesView);
