import React, { useState, useMemo } from 'react';
import { X, Plus, Trash2, ArrowUp, ArrowDown, Search, Save, RotateCcw, Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from './ui';
import { ALL_ITEMS, getItem } from '../engine/recommender';
import { getItemCategories } from '../engine/itemCatalog';

const SECTIONS = [
  { key: 'starter', label: 'Start (Komponent)', max: 2 },
  { key: 'core', label: 'Core Build', max: 4 },
  { key: 'boots', label: 'Buty (T2)', max: 2 },
  { key: 'situational', label: 'Sytuacyjne', max: 6 }
];

const CAT_FILTERS = [
  { id: 'ALL', label: 'Wszystkie' },
  { id: 'AP', label: 'AP' },
  { id: 'AD', label: 'AD' },
  { id: 'TANK', label: 'Tank' },
  { id: 'SUPP', label: 'Support' },
  { id: 'BOOTS', label: 'Buty' },
  { id: 'COMP', label: 'Komponenty' }
];

export default function BuildEditorModal({
  champion,
  baseBuild,
  languageMode = 'pl_dual',
  onSave,
  onDelete,
  onShareBuild = null,
  canShareToParty = false,
  onClose
}) {
  const [name, setName] = useState(
    baseBuild?.isCustom ? baseBuild.name : `${baseBuild?.name || 'Mój Build'} (Własny)`
  );
  const [activeSection, setActiveSection] = useState('core');
  const [draft, setDraft] = useState({
    starter: [...(baseBuild?.starter || [])],
    core: [...(baseBuild?.core || [])],
    boots: [...(baseBuild?.boots || [])],
    situational: [...(baseBuild?.situational || [])]
  });
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('ALL');

  const itemLabel = (it) =>
    languageMode === 'en_only' ? it.name : it.namePl || it.name;

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_ITEMS.filter((it) => {
      if (!it || String(it.key || '').startsWith('guardian_s_')) return false;
      const cats = getItemCategories(it);
      if (cat === 'BOOTS' && !cats.includes('boots')) return false;
      if (cat === 'COMP' && !cats.includes('components')) return false;
      if (cat === 'AP' && !cats.includes('ap')) return false;
      if (cat === 'AD' && !cats.includes('ad')) return false;
      if (cat === 'TANK' && !cats.includes('hp') && !cats.includes('armor') && !cats.includes('mr')) return false;
      if (cat === 'SUPP' && !cats.includes('shield_supp')) return false;
      if (
        q &&
        !(it.name || '').toLowerCase().includes(q) &&
        !(it.namePl || '').toLowerCase().includes(q) &&
        !(it.key || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    }).slice(0, 72);
  }, [search, cat]);

  const addItem = (itemKey) => {
    const secMeta = SECTIONS.find((s) => s.key === activeSection);
    setDraft((prev) => {
      const list = prev[activeSection] || [];
      if (list.includes(itemKey) || list.length >= (secMeta?.max || 6)) return prev;
      return { ...prev, [activeSection]: [...list, itemKey] };
    });
  };

  const removeItem = (secKey, idx) => {
    setDraft((prev) => ({
      ...prev,
      [secKey]: (prev[secKey] || []).filter((_, i) => i !== idx)
    }));
  };

  const moveItem = (secKey, idx, dir) => {
    setDraft((prev) => {
      const list = [...(prev[secKey] || [])];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[idx], list[target]] = [list[target], list[idx]];
      return { ...prev, [secKey]: list };
    });
  };

  const handleSave = () => {
    const cleanName = name.trim() || `Własny Build (${champion.name})`;
    const customId = baseBuild?.isCustom
      ? baseBuild.id
      : `custom_${champion.id}_${Date.now()}`;
    onSave({
      id: customId,
      name: cleanName,
      badge: 'WŁASNY',
      damageType: baseBuild?.damageType || 'AP',
      style: baseBuild?.style || 'custom',
      description: `Twój spersonalizowany build dla ${champion.name}.`,
      isCustom: true,
      starter: draft.starter,
      core: draft.core,
      boots: draft.boots,
      situational: draft.situational
    });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        size="lg"
        className="build-editor-modal w-[min(920px,94vw)] max-h-[88vh] z-[9860]"
        overlayClassName="z-[9850]"
        aria-describedby={undefined}
      >
        <div className="v31-modal-head">
          <div className="v31-row" style={{ gap: 10 }}>
            <img
              src={champion.icon}
              alt={champion.name}
              style={{ width: 32, height: 32, borderRadius: 8 }}
            />
            <div>
              <DialogTitle style={{ fontSize: 15, fontWeight: 750 }}>
                Edytor Builda — {champion.name}
              </DialogTitle>
              <div className="v31-muted">
                Zapisuje się w ustawieniach i automatycznie eksportuje do ZESTAWÓW w sklepie LoL.
              </div>
            </div>
          </div>
          <button type="button" className="v31-btn" style={{ height: 30 }} onClick={onClose}>
            <X size={13} /> Zamknij
          </button>
        </div>

        <div className="build-editor-body">
          {/* LEFT: BUILD SLOTS & ORDER */}
          <div className="build-editor-left">
            <div>
              <div className="setting-group-label">Nazwa builda</div>
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 10 }}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. Mój Burst AP"
              />
            </div>

            {SECTIONS.map((sec) => {
              const items = draft[sec.key] || [];
              const isActive = activeSection === sec.key;
              return (
                <div
                  key={sec.key}
                  className={`build-editor-section ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveSection(sec.key)}
                >
                  <div className="build-editor-sec-head">
                    <span>
                      {sec.label} ({items.length}/{sec.max})
                    </span>
                    {isActive && (
                      <span style={{ fontSize: 10, color: 'var(--cyan)', fontWeight: 700 }}>
                        Kliknij przedmiot z prawej →
                      </span>
                    )}
                  </div>
                  <div className="build-editor-items">
                    {items.length === 0 ? (
                      <span style={{ fontSize: 11, color: 'var(--text-3)' }}>
                        Pusto — dodaj przedmiot z katalogu
                      </span>
                    ) : (
                      items.map((k, idx) => {
                        const it = getItem(k);
                        if (!it) return null;
                        return (
                          <div key={`${k}-${idx}`} className="build-editor-item-row">
                            <img src={it.icon} alt="" />
                            <span style={{ flex: 1, fontSize: 12, fontWeight: 600 }}>
                              {itemLabel(it)}
                            </span>
                            <span style={{ fontSize: 10.5, color: 'var(--text-3)' }}>
                              {it.gold}g
                            </span>
                            <button
                              type="button"
                              className="icon-btn-sm"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(sec.key, idx, -1);
                              }}
                              title="W górę"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn-sm"
                              disabled={idx === items.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveItem(sec.key, idx, 1);
                              }}
                              title="W dół"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeItem(sec.key, idx);
                              }}
                              title="Usuń"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* RIGHT: SEARCHABLE ITEM CATALOG */}
          <div className="build-editor-right">
            <div className="v31-search">
              <Search size={13} className="v31-search-ico" />
              <input
                type="text"
                placeholder="Szukaj przedmiotu (PL lub EN)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="v31-row" style={{ gap: 5, flexWrap: 'wrap' }}>
              {CAT_FILTERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`v31-chip ${cat === c.id ? 'active' : ''}`}
                  style={{ height: 26, fontSize: 11, padding: '0 9px' }}
                  onClick={() => setCat(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="build-editor-catalog">
              {filteredCatalog.map((it) => {
                const alreadyInSec = (draft[activeSection] || []).includes(it.key);
                return (
                  <button
                    key={it.key}
                    type="button"
                    className={`build-catalog-tile ${alreadyInSec ? 'added' : ''}`}
                    onClick={() => addItem(it.key)}
                    title={`Dodaj ${itemLabel(it)} (${it.gold}g) do: ${
                      SECTIONS.find((s) => s.key === activeSection)?.label
                    }`}
                  >
                    <img src={it.icon} alt="" />
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div className="build-catalog-name">{itemLabel(it)}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-3)' }}>{it.gold}g</div>
                    </div>
                    <Plus size={12} style={{ marginLeft: 'auto', opacity: 0.65, flexShrink: 0 }} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="v31-modal-foot">
          <div className="v31-row" style={{ gap: 7 }}>
            {baseBuild?.isCustom && onDelete && (
              <button
                type="button"
                className="v31-btn danger"
                onClick={() => onDelete(baseBuild.id)}
              >
                <Trash2 size={12} /> Usuń własny build
              </button>
            )}
            <button
              type="button"
              className="v31-btn"
              onClick={() =>
                setDraft({
                  starter: [...(baseBuild?.starter || [])],
                  core: [...(baseBuild?.core || [])],
                  boots: [...(baseBuild?.boots || [])],
                  situational: [...(baseBuild?.situational || [])]
                })
              }
            >
              <RotateCcw size={12} /> Cofnij zmiany
            </button>
          </div>

          <div className="v31-row" style={{ gap: 8 }}>
            {onShareBuild && (
              <button
                type="button"
                className="v31-btn"
                disabled={draft.core.length === 0}
                title={
                  canShareToParty
                    ? 'Wyślij ten build 1 kliknięciem do znajomych w pokoju party'
                    : 'Dołącz do lobby ze znajomymi, aby udostępnić build w party'
                }
                onClick={() =>
                  onShareBuild(champion, {
                    name: name.trim() || `${champion?.name || 'Build'} (Własny)`,
                    starter: draft.starter,
                    core: draft.core,
                    boots: draft.boots,
                    situational: draft.situational
                  })
                }
              >
                <Share2 size={12} /> Udostępnij build
              </button>
            )}
            <button type="button" className="v31-btn" onClick={onClose}>
              Anuluj
            </button>
            <button
              type="button"
              className="v31-btn primary"
              disabled={draft.core.length === 0}
              onClick={handleSave}
            >
              <Save size={12} /> Zapisz i eksportuj do LoL
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
