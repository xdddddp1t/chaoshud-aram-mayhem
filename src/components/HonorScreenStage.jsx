import React, { useState, useEffect, useRef } from 'react';
import { Award, Check, X, Sparkles } from 'lucide-react';
import { getChampionByKey, getChampionById, findChampionByName } from '../engine/recommender';

function resolveHonorChamp(candidate) {
  return (
    (candidate.championKey ? getChampionByKey(candidate.championKey) : null) ||
    findChampionByName(candidate.championName) ||
    getChampionById(candidate.championName)
  );
}

function getLoadingPortraitUrl(champ, skinNum = 0) {
  if (!champ) return '';
  const s = Number.isFinite(Number(skinNum)) && Number(skinNum) >= 0 ? Number(skinNum) : 0;
  return `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${champ.id}_${s}.jpg`;
}

function getCandidateKey(player, idx = 0) {
  return (
    player.puuid ||
    (player.summonerId ? String(player.summonerId) : '') ||
    `${player.summonerName || 'p'}-${idx}`
  );
}

export default function HonorScreenStage({
  ballot,
  isPreview = false,
  onHonorPlayer,
  onSkipHonor,
  onClosePreview
}) {
  const [busyKey, setBusyKey] = useState(null);
  const [localHonored, setLocalHonored] = useState({});
  const autoSubmitSentRef = useRef(false);

  // Reset local tracking whenever a new match ballot arrives
  useEffect(() => {
    setLocalHonored({});
    autoSubmitSentRef.current = false;
  }, [ballot?.gameId]);

  if (!ballot) return null;

  const allies = (ballot.allies || []).slice(0, 4);
  const opponents = (ballot.opponents || []).slice(0, 5);
  const allCandidates = [...allies, ...opponents];

  // Count optimistic local honors that haven't been reflected by the server ballot yet
  const extraLocalHonors = allCandidates.reduce((acc, p, idx) => {
    const k = getCandidateKey(p, idx);
    return acc + (!p.honored && localHonored[k] ? 1 : 0);
  }, 0);

  const votesTotal = Math.max(
    1,
    Math.min(4, ballot.votesTotal != null ? Number(ballot.votesTotal) : 3)
  );
  const serverRemaining =
    ballot.votesRemaining != null
      ? Number(ballot.votesRemaining)
      : Math.max(0, votesTotal - allCandidates.filter((p) => p.honored).length);
  const votesRemaining = Math.max(0, Math.min(votesTotal, serverRemaining - extraLocalHonors));

  const handleCardClick = async (player, key) => {
    const already = Boolean(player.honored || localHonored[key]);
    if (already || busyKey || votesRemaining <= 0) return;

    if (isPreview) {
      setLocalHonored((prev) => ({ ...prev, [key]: true }));
      return;
    }

    setBusyKey(key);
    try {
      const res = await onHonorPlayer(
        ballot.gameId,
        player.puuid || '',
        Number(player.summonerId || 0),
        'HEART'
      );
      if (res?.ok) {
        setLocalHonored((prev) => ({ ...prev, [key]: true }));
        // If this was the final vote, auto-submit ballot & advance PreEndOfGame just like Riot's real client!
        if (votesRemaining <= 1 && !autoSubmitSentRef.current && onSkipHonor) {
          autoSubmitSentRef.current = true;
          setTimeout(() => {
            onSkipHonor(ballot.gameId);
          }, 800);
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  const renderPlayerCard = (player, isAlly, globalIdx) => {
    const champ = resolveHonorChamp(player);
    const key = getCandidateKey(player, globalIdx);
    const honored = Boolean(player.honored || localHonored[key]);
    const isBusy = busyKey === key;
    const disabled = honored || votesRemaining <= 0 || Boolean(busyKey);
    const portraitUrl = getLoadingPortraitUrl(champ, player.skinNum || 0);
    const baseSkinUrl = champ ? getLoadingPortraitUrl(champ, 0) : '';
    const fallbackIcon = champ?.icon || '';
    const gradId = `honorGrad_${globalIdx}`;

    return (
      <button
        key={key}
        type="button"
        className={[
          'honor-card',
          isAlly ? 'ally' : 'enemy',
          honored ? 'honored' : '',
          isBusy ? 'busy' : '',
          disabled && !honored ? 'exhausted' : ''
        ]
          .filter(Boolean)
          .join(' ')}
        disabled={disabled}
        onClick={() => handleCardClick(player, key)}
        title={
          honored
            ? `Uhonorowano: ${player.summonerName}`
            : votesRemaining > 0
            ? `Kliknij, aby uhonorować ${player.summonerName} (${champ ? champ.name : player.championName})`
            : 'Wykorzystano wszystkie głosy honoru'
        }
      >
        <div className="honor-card-art-wrap">
          {portraitUrl && (
            <img
              src={portraitUrl}
              alt={champ ? champ.name : player.championName}
              className="honor-card-art"
              onError={(e) => {
                const step = Number(e.currentTarget.dataset.fbStep || '0');
                if (step === 0 && baseSkinUrl && e.currentTarget.src !== baseSkinUrl) {
                  e.currentTarget.dataset.fbStep = '1';
                  e.currentTarget.src = baseSkinUrl;
                } else if (step < 2 && fallbackIcon) {
                  e.currentTarget.dataset.fbStep = '2';
                  e.currentTarget.src = fallbackIcon;
                } else {
                  e.currentTarget.style.display = 'none';
                }
              }}
            />
          )}
          <div className="honor-card-scrim" />

          {honored && (
            <div className="honor-diamond-emblem" aria-label="Uhonorowano">
              <svg width="46" height="46" viewBox="0 0 46 46" fill="none">
                <path
                  d="M23 4L38 23L23 42L8 23L23 4Z"
                  fill={`url(#${gradId})`}
                  stroke="#fef3c7"
                  strokeWidth="1.5"
                />
                <path d="M23 11L31 23L23 35L15 23L23 11Z" fill="rgba(17,17,20,0.35)" />
                <defs>
                  <linearGradient id={gradId} x1="8" y1="4" x2="38" y2="42" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fffbeb" />
                    <stop offset="0.55" stopColor="#fde68a" />
                    <stop offset="1" stopColor="#f59e0b" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
          )}

          {!honored && votesRemaining > 0 && (
            <div className="honor-hover-cta">
              <Sparkles size={13} /> Uhonoruj
            </div>
          )}
        </div>

        <div className="honor-card-caption">
          <div className="honor-player-name">{player.summonerName || 'Gracz'}</div>
          <div className="honor-champ-name">{champ ? champ.name : player.championName}</div>
        </div>
      </button>
    );
  };

  return (
    <div className="honor-stage-wrap card-surface tab-view-enter">
      {/* HEADER: UHONORUJ GRACZY + GLOWING DIAMOND VOTE PIPS */}
      <div className="honor-stage-header">
        <div className="honor-title-row">
          <Award size={18} color="#fde68a" />
          <h2 className="honor-stage-title">UHONORUJ GRACZY</h2>
          {isPreview && <span className="party-region-pill">PODGLĄD</span>}
        </div>

        <div className="honor-pips-row" title={`Pozostałe głosy honoru: ${votesRemaining}/${votesTotal}`}>
          {Array.from({ length: votesTotal }, (_, idx) => {
            const filled = idx < votesRemaining;
            return (
              <span
                key={idx}
                className={`honor-pip ${filled ? 'filled' : 'used'}`}
                aria-hidden="true"
              />
            );
          })}
        </div>

        <div className="honor-sub-hint">
          {votesRemaining > 0
            ? `Kliknij kartę sojusznika lub przeciwnika, aby przyznać honor (pozostało: ${votesRemaining})`
            : 'Wszystkie głosy honoru zostały przyznane!'}
        </div>
      </div>

      {/* TOP ROW: 4 ALLIES (CYAN BORDER) */}
      {allies.length > 0 && (
        <div className="honor-row honor-row-allies">
          {allies.map((p, idx) => renderPlayerCard(p, true, idx))}
        </div>
      )}

      {/* BOTTOM ROW: 5 OPPONENTS (CRIMSON BORDER) */}
      {opponents.length > 0 && (
        <div className="honor-row honor-row-enemies">
          {opponents.map((p, idx) => renderPlayerCard(p, false, allies.length + idx))}
        </div>
      )}

      {/* FOOTER ACTIONS */}
      <div className="honor-stage-footer">
        <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>
          {isPreview
            ? 'Ten ekran pojawia się automatycznie natychmiast po zakończeniu meczu w kliencie LoL.'
            : 'Głos wysyła się bezpośrednio do klienta League of Legends przez LCU API.'}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isPreview ? (
            <button type="button" className="btn btn-sm" onClick={onClosePreview}>
              <X size={13} /> Zamknij podgląd
            </button>
          ) : (
            <button
              type="button"
              className={`btn btn-sm ${votesRemaining < votesTotal ? 'btn-cyan' : ''}`}
              onClick={() => onSkipHonor && onSkipHonor(ballot.gameId)}
            >
              {votesRemaining < votesTotal ? (
                <>
                  <Check size={13} /> Zakończ i przejdź dalej
                </>
              ) : (
                <>Pomiń i przejdź dalej</>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
