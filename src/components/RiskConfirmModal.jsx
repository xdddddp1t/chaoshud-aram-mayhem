import React, { useState } from 'react';
import { ShieldAlert, X, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button } from './ui';

export default function RiskConfirmModal({ featureLabel, onConfirm, onCancel }) {
  const [checked, setChecked] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent
        size="sm"
        className="w-[min(460px,94vw)] z-[9880]"
        overlayClassName="z-[9870]"
        aria-describedby={undefined}
      >
        <DialogHeader className="px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[rgba(245,158,11,0.14)] border border-solid border-[rgba(251,191,36,0.42)] flex items-center justify-center shrink-0">
              <ShieldAlert size={18} color="#fbbf24" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-[14.5px] font-extrabold text-[var(--ch-fg)] leading-tight">
                Funkcja na własną odpowiedzialność
              </DialogTitle>
              <div className="text-[11.5px] text-[var(--ch-muted)] mt-0.5 truncate">
                {featureLabel}
              </div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="w-7 h-7 shrink-0"
            onClick={onCancel}
            aria-label="Zamknij"
          >
            <X size={14} />
          </Button>
        </DialogHeader>

        <div className="px-4 py-3.5 flex flex-col gap-3 text-[12.5px] leading-relaxed text-[var(--ch-secondary)]">
          <p className="m-0">
            Opcje <strong className="text-[var(--ch-fg)]">Auto-Wybór ulubionych postaci</strong> oraz{' '}
            <strong className="text-[var(--ch-fg)]">Auto-Akceptuj Mecz</strong> wysyłają zautomatyzowane żądania do lokalnego klienta League of Legends (LCU API).
          </p>
          <p className="m-0">
            ChaosHub nie ingeruje w pamięć gry ani nie klika niczego podczas rozgrywki, jednak automatyzacja w lobby może kolidować z zasadami Riot Games dla aplikacji zewnętrznych.
          </p>

          <label className="flex items-start gap-2.5 rounded-[10px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] p-3 cursor-pointer text-[12px] text-[var(--ch-fg)] select-none hover:border-[var(--ch-border-strong)] transition-colors">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 accent-[var(--ch-accent)] cursor-pointer shrink-0"
            />
            <span>
              Rozumiem ryzyko i potwierdzam włączenie tej opcji na własną odpowiedzialność.
            </span>
          </label>
        </div>

        <DialogFooter className="px-4 py-3">
          <Button variant="secondary" onClick={onCancel}>
            Anuluj
          </Button>
          <Button variant="primary" disabled={!checked} onClick={onConfirm}>
            <Check size={13} /> Potwierdź i Włącz
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
