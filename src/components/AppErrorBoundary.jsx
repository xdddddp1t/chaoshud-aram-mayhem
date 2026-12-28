import React from 'react';

/**
 * Keeps a render exception (card click, modal, bad payload) from unmounting
 * the whole WebView into a black window. Supports both full-window and compact
 * per-tab fallback (pass `compact` + `resetKey` to isolate crashes per tab).
 */
export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ChaosHub] render crash', error, info?.componentStack || '');
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && this.props.resetKey !== prevProps.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const message = this.state.error?.message || 'Nieznany błąd interfejsu';
    const compact = Boolean(this.props.compact);
    return (
      <div
        style={{
          minHeight: compact ? 260 : '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: compact ? 'transparent' : '#14171e',
          color: '#e7e9ee',
          fontFamily: 'Segoe UI, sans-serif'
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: '100%',
            background: '#1c202a',
            border: '1px solid rgba(255,255,255,0.09)',
            borderRadius: 14,
            padding: '22px 22px 18px'
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 750, marginBottom: 8 }}>
            ChaosHub napotkał błąd widoku
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.45, color: '#a7adba', marginBottom: 14 }}>
            Okno zostało bezpiecznie zatrzymane. Możesz wrócić bez przeładowywania lub odświeżyć widok.
          </div>
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.4,
              color: '#f2c9c9',
              background: 'rgba(244,63,94,0.09)',
              borderRadius: 8,
              padding: '8px 10px',
              marginBottom: 16,
              wordBreak: 'break-word'
            }}
          >
            {message}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.16)',
                background: '#242936',
                color: '#e7e9ee',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Wróć
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 8,
                border: '1px solid rgba(56,189,248,0.45)',
                background: '#163044',
                color: '#e7f6ff',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Odśwież widok
            </button>
          </div>
        </div>
      </div>
    );
  }
}
