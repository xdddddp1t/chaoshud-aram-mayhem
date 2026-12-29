import React, { useState, useMemo } from 'react';
import { X, Plus, Trash2, ArrowUp, ArrowDown, Search, Save, RotateCcw, Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button, Input } from './ui';
import { ALL_ITEMS, getItem } from '../engine/recommender';
import { getItemCategories } from '../engine/itemCatalog';
import { cn } from '../lib/utils';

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
        className="w-[min(920px,94vw)] max-h-[88vh] z-[9860] flex flex-col"
        overlayClassName="z-[9850]"
        aria-describedby={undefined}
      >
        <DialogHeader className="px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={champion.icon}
              alt={champion.name}
              className="w-8 h-8 rounded-[8px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
            />
            <div className="min-w-0">
              <DialogTitle className="text-[15px] font-extrabold text-[var(--ch-fg)] leading-tight truncate">
                Edytor Builda — {champion.name}
              </DialogTitle>
              <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5 truncate">
                Zapisuje się w ustawieniach i automatycznie eksportuje do ZESTAWÓW w sklepie LoL.
              </div>
            </div>
          </div>
          <Button variant="secondary" size="sm" className="h-[30px] shrink-0" onClick={onClose}>
            <X size={13} /> Zamknij
          </Button>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.96fr)_minmax(0,1.08fr)] gap-3.5 p-4 flex-1 min-h-0 overflow-hidden">
          {/* LEFT: BUILD SLOTS & ORDER */}
          <div className="flex flex-col gap-2.5 min-h-0 overflow-y-auto pr-1">
            <div className="flex flex-col gap-1">
              <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--ch-muted)]">
                Nazwa builda
              </div>
              <Input
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                placeholder="np. Mój Burst AP"
                className="h-[34px]"
              />
            </div>

            {SECTIONS.map((sec) => {
              const items = draft[sec.key] || [];
              const isActive = activeSection === sec.key;
              return (
                <div
                  key={sec.key}
                  onClick={() => setActiveSection(sec.key)}
                  className={cn(
                    'rounded-[10px] border border-solid p-2.5 flex flex-col gap-2 cursor-pointer transition-colors',
                    isActive
                      ? 'border-[var(--ch-accent)] bg-[rgba(var(--ch-accent-rgb),0.06)]'
                      : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] hover:border-[var(--ch-border-mid)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px] font-bold text-[var(--ch-fg)]">
                    <span>
                      {sec.label} ({items.length}/{sec.max})
                    </span>
                    {isActive && (
                      <span className="text-[10.5px] text-[var(--ch-accent)] font-bold">
                        Kliknij przedmiot z prawej →
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {items.length === 0 ? (
                      <span className="text-[11px] text-[var(--ch-muted)] py-0.5">
                        Pusto — dodaj przedmiot z katalogu
                      </span>
                    ) : (
                      items.map((k, idx) => {
                        const it = getItem(k);
                        if (!it) return null;
                        return (
                          <div
                            key={`${k}-${idx}`}
                            className="flex items-center gap-2 rounded-[8px] border border-solid border-[var(--ch-border)] bg-[var(--ch-surface)] px-2 py-1.5"
                          >
                            <img
                              src={it.icon}
                              alt=""
                              className="w-[24px] h-[24px] rounded-[5px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                            />
                            <span className="flex-1 min-w-0 truncate text-[12px] font-semibold text-[var(--ch-fg)]">
                              {itemLabel(it)}
                            </span>
                            <span className="text-[10.5px] text-[var(--ch-muted)] tabular-nums shrink-0">
                              {it.gold}g
                            </span>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="w-[22px] h-[22px]"
                                disabled={idx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveItem(sec.key, idx, -1);
                                }}
                                title="W górę"
                              >
                                <ArrowUp size={11} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="w-[22px] h-[22px]"
                                disabled={idx === items.length - 1}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveItem(sec.key, idx, 1);
                                }}
                                title="W dół"
                              >
                                <ArrowDown size={11} />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="w-[22px] h-[22px] hover:text-[#fca5a5]"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeItem(sec.key, idx);
                                }}
                                title="Usuń"
                              >
                                <Trash2 size={11} />
                              </Button>
                            </div>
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
          <div className="flex flex-col gap-2.5 min-h-0 overflow-hidden">
            <div className="flex items-center gap-2 rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-2.5 h-[34px] shrink-0 focus-within:border-[var(--ch-accent)]">
              <Search size={13} className="text-[var(--ch-muted)] shrink-0" />
              <input
                type="text"
                placeholder="Szukaj przedmiotu (PL lub EN)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="border-0 bg-transparent text-[var(--ch-muted)] hover:text-[var(--ch-fg)] cursor-pointer p-0 flex items-center"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 flex-wrap shrink-0">
              {CAT_FILTERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCat(c.id)}
                  className={cn(
                    'h-[26px] px-2.5 rounded-[7px] border border-solid text-[11px] font-bold cursor-pointer transition-colors',
                    cat === c.id
                      ? 'border-[var(--ch-accent)] bg-[var(--ch-accent)] text-[var(--ch-accent-fg)]'
                      : 'border-[var(--ch-border-mid)] bg-[var(--ch-elevated)] text-[var(--ch-secondary)] hover:text-[var(--ch-fg)]'
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 overflow-y-auto pr-1 flex-1 min-h-0 content-start">
              {filteredCatalog.map((it) => {
                const alreadyInSec = (draft[activeSection] || []).includes(it.key);
                return (
                  <button
                    key={it.key}
                    type="button"
                    onClick={() => addItem(it.key)}
                    title={`Dodaj ${itemLabel(it)} (${it.gold}g) do: ${
                      SECTIONS.find((s) => s.key === activeSection)?.label
                    }`}
                    className={cn(
                      'flex items-center gap-2 rounded-[8px] border border-solid px-2 py-1.5 text-left cursor-pointer transition-colors box-border min-w-0',
                      alreadyInSec
                        ? 'border-[var(--ch-accent-border)] bg-[var(--ch-accent-soft)]'
                        : 'border-[var(--ch-border)] bg-[var(--ch-canvas)] hover:border-[var(--ch-border-strong)] hover:bg-[var(--ch-elevated)]'
                    )}
                  >
                    <img
                      src={it.icon}
                      alt=""
                      className="w-[28px] h-[28px] rounded-[6px] object-cover border border-solid border-[var(--ch-border-mid)] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11.5px] font-semibold text-[var(--ch-fg)] truncate">
                        {itemLabel(it)}
                      </div>
                      <div className="text-[10px] text-[var(--ch-muted)] tabular-nums">
                        {it.gold}g
                      </div>
                    </div>
                    <Plus size={12} className="text-[var(--ch-muted)] shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter className="justify-between px-4 py-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {baseBuild?.isCustom && onDelete && (
              <Button variant="danger" size="md" onClick={() => onDelete(baseBuild.id)}>
                <Trash2 size={12} /> Usuń własny build
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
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
            </Button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onShareBuild && (
              <Button
                variant="secondary"
                size="md"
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
              </Button>
            )}
            <Button variant="secondary" size="md" onClick={onClose}>
              Anuluj
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={draft.core.length === 0}
              onClick={handleSave}
            >
              <Save size={12} /> Zapisz i eksportuj do LoL
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
