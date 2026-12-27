import { ALL_AUGMENTS, getChampionById, getItemByNumericId } from '../engine/recommender';
import { getItemIconUrl } from './ddragon';
import { formatDuration } from '../engine/matchHelpers';

const AUG_BY_ID = Object.fromEntries(ALL_AUGMENTS.map((a) => [a.id, a]));

const RARITY_COLOR = {
  Prismatic: '#c084fc',
  Gold: '#fbbf24',
  Silver: '#94a3b8'
};

function loadCorsImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Generates a crisp 920×430 Obsidian Match Summary PNG card and copies it directly
 * to the clipboard for instant Ctrl+V pasting on Discord (falls back to .png download).
 */
export async function copyMatchSummaryCardPng(entry, languageMode = 'pl_dual') {
  if (!entry) return { ok: false, message: 'Brak danych meczu.' };

  const champ = getChampionById(entry.championId);
  const isWin = entry.result === 'Win';
  const isLose = entry.result === 'Lose';
  const accentHex =
    getComputedStyle(document.documentElement).getPropertyValue('--cyan').trim() || '#10b981';
  const resultColor = isWin ? '#34d399' : isLose ? '#f43f5e' : accentHex;
  const resultLabel = isWin ? 'ZWYCIĘSTWO' : isLose ? 'PORAŻKA' : 'PODSUMOWANIE';

  const finalItems = (entry.finalItems || [])
    .filter((id) => Number(id) > 0 && Number(id) !== 2052)
    .slice(0, 6);
  const pickedAugs = (entry.pickedAugmentIds || [])
    .map((id) => AUG_BY_ID[id])
    .filter(Boolean)
    .slice(0, 4);

  const localEog = Array.isArray(entry.eogPlayers)
    ? entry.eogPlayers.find((p) => p.isLocal)
    : null;

  // Load images in parallel with CORS
  const [champImg, ...itemImgs] = await Promise.all([
    loadCorsImage(champ?.icon),
    ...finalItems.map((iid) => loadCorsImage(getItemIconUrl(iid, getItemByNumericId(iid)?.icon || null)))
  ]);

  const W = 920;
  const H = 430;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Obsidian Black Canvas + Subtle Ambient Glow
  ctx.fillStyle = '#060609';
  ctx.fillRect(0, 0, W, H);

  const rad = ctx.createRadialGradient(130, 80, 10, 130, 80, 480);
  rad.addColorStop(0, isWin ? 'rgba(52,211,153,0.16)' : isLose ? 'rgba(244,63,94,0.16)' : 'rgba(16,185,129,0.15)');
  rad.addColorStop(1, 'rgba(6,6,9,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Outer architectural border
  drawRoundedRect(ctx, 14, 14, W - 28, H - 28, 20);
  ctx.fillStyle = '#0c0c12';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.11)';
  ctx.stroke();

  // Top accent strip
  drawRoundedRect(ctx, 14, 14, W - 28, 4, 2);
  ctx.fillStyle = resultColor;
  ctx.fill();

  // 2. Top Brand Row
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('CHAOSHUB · ARAM: MAYHEM', 42, 52);

  // Result pill
  const pillW = 136;
  drawRoundedRect(ctx, W - 42 - pillW, 32, pillW, 28, 8);
  ctx.fillStyle = isWin ? 'rgba(52,211,153,0.18)' : isLose ? 'rgba(244,63,94,0.18)' : 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = resultColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = resultColor;
  ctx.textAlign = 'center';
  ctx.fillText(resultLabel, W - 42 - pillW / 2, 50);
  ctx.textAlign = 'left';

  // 3. Champion Portrait + Headline + Big KDA
  const avaX = 42;
  const avaY = 78;
  const avaS = 96;
  ctx.save();
  drawRoundedRect(ctx, avaX, avaY, avaS, avaS, 18);
  ctx.clip();
  if (champImg) {
    ctx.drawImage(champImg, avaX, avaY, avaS, avaS);
  } else {
    ctx.fillStyle = '#181822';
    ctx.fillRect(avaX, avaY, avaS, avaS);
  }
  ctx.restore();
  drawRoundedRect(ctx, avaX, avaY, avaS, avaS, 18);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = resultColor;
  ctx.stroke();

  ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(champ?.name || entry.championId || 'Bohater', 158, 118);

  ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#a1a1b0';
  const subParts = [entry.buildName || entry.buildId || 'ARAM: Mayhem'];
  if (entry.duration > 0) subParts.push(formatDuration(entry.duration));
  ctx.fillText(subParts.join(' · '), 158, 145);

  // KDA box on the right
  const k = Number(entry.kills ?? 0);
  const d = Number(entry.deaths ?? 0);
  const a = Number(entry.assists ?? 0);
  const ratio = ((k + a) / Math.max(1, d)).toFixed(2);
  drawRoundedRect(ctx, W - 290, 78, 248, 96, 14);
  ctx.fillStyle = '#12121b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(`${k} / ${d} / ${a}`, W - 166, 122);
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#34d399';
  const dmgStr = localEog?.damageToChamps
    ? ` · ${(Number(localEog.damageToChamps) / 1000).toFixed(1)}k DMG`
    : '';
  ctx.fillText(`${ratio} KDA${dmgStr}`, W - 166, 150);
  ctx.textAlign = 'left';

  // 4. Items Row
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#71717a';
  ctx.fillText('EKWIPUNEK KOŃCOWY', 42, 206);

  for (let i = 0; i < 6; i++) {
    const ix = 42 + i * 62;
    const iy = 218;
    const isz = 52;
    drawRoundedRect(ctx, ix, iy, isz, isz, 10);
    ctx.fillStyle = '#14141e';
    ctx.fill();
    if (itemImgs[i]) {
      ctx.save();
      drawRoundedRect(ctx, ix, iy, isz, isz, 10);
      ctx.clip();
      ctx.drawImage(itemImgs[i], ix, iy, isz, isz);
      ctx.restore();
    }
    drawRoundedRect(ctx, ix, iy, isz, isz, 10);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = itemImgs[i] ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)';
    ctx.stroke();
  }

  // 5. Picked Augments Row
  ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#71717a';
  ctx.fillText('WYBRANE KARTY (AUGMENTY)', 42, 304);

  const cardW = 198;
  const cardH = 74;
  for (let i = 0; i < 4; i++) {
    const cx = 42 + i * (cardW + 14);
    const cy = 316;
    const aug = pickedAugs[i];
    const rCol = aug ? RARITY_COLOR[aug.tier] || accentHex : 'rgba(255,255,255,0.08)';
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 12);
    ctx.fillStyle = aug ? '#13131d' : '#0f0f15';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = aug ? rCol : 'rgba(255,255,255,0.06)';
    ctx.stroke();

    if (aug) {
      drawRoundedRect(ctx, cx, cy, 4, cardH, 2);
      ctx.fillStyle = rCol;
      ctx.fill();

      ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = rCol;
      ctx.fillText((aug.tier || '').toUpperCase(), cx + 14, cy + 23);

      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f4f4f6';
      const title = languageMode === 'en_only' ? aug.name : aug.namePl || aug.name;
      const clipped = title.length > 21 ? `${title.slice(0, 20)}…` : title;
      ctx.fillText(clipped, cx + 14, cy + 48);
    } else {
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#52525b';
      ctx.fillText(`Slot #${i + 1}`, cx + 14, cy + 42);
    }
  }

  // Export PNG blob -> Clipboard (Ctrl+V on Discord) or fallback download
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return { ok: false, message: 'Nie udało się wygenerować karty PNG.' };

  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      return { ok: true, message: 'Skopiowano Kartę Meczu PNG do schowka — wklej (Ctrl+V) na Discorda!' };
    }
  } catch (_) {}

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `chaoshub-${(champ?.id || 'match').toLowerCase()}-${k}-${d}-${a}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, message: 'Pobrano Kartę Meczu PNG na dysk!' };
}
