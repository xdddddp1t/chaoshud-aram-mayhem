import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert, X, Check } from 'lucide-react';

export default function RiskConfirmModal({ featureLabel, onConfirm, onCancel }) {
  const [checked, setChecked] = useState(false);

  return createPortal(
    <div
      className="champ-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="champ-modal risk-confirm-modal">
        <div className="champ-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="risk-icon-circle">
              <ShieldAlert size={18} color="#fbbf24" />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                Funkcja na własną odpowiedzialność
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
                {featureLabel}
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn-sm" onClick={onCancel}>
            <X size={14} />
          </button>
        </div>

        <div className="risk-modal-body">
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

        <div className="build-editor-footer">
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            Anuluj
          </button>
          <button
            type="button"
            className="btn btn-sm btn-cyan"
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
