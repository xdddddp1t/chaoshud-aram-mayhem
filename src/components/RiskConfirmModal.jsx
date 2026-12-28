import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert, X, Check } from 'lucide-react';

export default function RiskConfirmModal({ featureLabel, onConfirm, onCancel }) {
  const [checked, setChecked] = useState(false);

  return createPortal(
    <div
      className="v31-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="v31-modal sm">
        <div className="v31-modal-head">
          <div className="v31-row" style={{ gap: 10 }}>
            <div className="risk-icon-circle">
              <ShieldAlert size={18} color="#fbbf24" />
            </div>
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 800 }}>
                Funkcja na własną odpowiedzialność
              </div>
              <div className="v31-muted">{featureLabel}</div>
            </div>
          </div>
          <button
            type="button"
            className="v31-cs-swap-btn"
            style={{ width: 28, height: 28 }}
            onClick={onCancel}
            aria-label="Zamknij"
          >
            <X size={14} />
          </button>
        </div>

        <div className="v31-modal-body risk-modal-body">
          <p>
            Opcje <strong>Auto-Wybór ulubionych postaci</strong> oraz{' '}
            <strong>Auto-Akceptuj Mecz</strong> wysyłają zautomatyzowane żądania do lokalnego klienta League of Legends (LCU API).
          </p>
          <p>
            ChaosHub nie ingeruje w pamięć gry ani nie klika niczego podczas rozgrywki, jednak automatyzacja w lobby może kolidować z zasadami Riot Games dla aplikacji zewnętrznych.
          </p>

          <label className="risk-checkbox-row">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            <span>
              Rozumiem ryzyko i potwierdzam włączenie tej opcji na własną odpowiedzialność.
            </span>
          </label>
        </div>

        <div className="v31-modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="v31-btn" onClick={onCancel}>
            Anuluj
          </button>
          <button
            type="button"
            className="v31-btn primary"
            disabled={!checked}
            onClick={onConfirm}
          >
            <Check size={13} /> Potwierdź i Włącz
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
