// Accurate ARAM skill max orders for all 173 champions + build-specific overrides
// Format: [max1, max2, max3] (R is always taken at 6/11/16 unless in SPECIAL_ULT_CHAMPS)

const DEFAULT_SKILL_PRIORITY = {
  Aatrox: ['Q', 'E', 'W'],
  Ahri: ['Q', 'W', 'E'],
  Akali: ['Q', 'E', 'W'],
  Akshan: ['Q', 'E', 'W'],
  Alistar: ['Q', 'W', 'E'],
  Ambessa: ['Q', 'E', 'W'],
  Amumu: ['E', 'Q', 'W'],
  Anivia: ['E', 'Q', 'W'],
  Annie: ['Q', 'W', 'E'],
  Aphelios: ['Q', 'E', 'W'], // Stat rank-ups: AD (Q) > Lethality (E) > AS (W)
  Ashe: ['W', 'Q', 'E'],
  AurelionSol: ['Q', 'E', 'W'],
  Aurora: ['Q', 'E', 'W'],
  Azir: ['Q', 'W', 'E'],
  Bard: ['Q', 'W', 'E'],
  Belveth: ['Q', 'E', 'W'],
  Blitzcrank: ['Q', 'E', 'W'],
  Brand: ['W', 'E', 'Q'],
  Braum: ['Q', 'E', 'W'],
  Briar: ['W', 'Q', 'E'],
  Caitlyn: ['Q', 'W', 'E'],
  Camille: ['Q', 'E', 'W'],
  Cassiopeia: ['E', 'Q', 'W'],
  Chogath: ['Q', 'W', 'E'],
  Corki: ['Q', 'E', 'W'],
  Darius: ['Q', 'E', 'W'],
  Diana: ['Q', 'W', 'E'],
  DrMundo: ['Q', 'E', 'W'],
  Draven: ['Q', 'W', 'E'],
  Ekko: ['Q', 'E', 'W'],
  Elise: ['Q', 'W', 'E'],
  Evelynn: ['Q', 'E', 'W'],
  Ezreal: ['Q', 'E', 'W'],
  Fiddlesticks: ['W', 'Q', 'E'],
  Fiora: ['Q', 'E', 'W'],
  Fizz: ['E', 'W', 'Q'],
  Galio: ['Q', 'W', 'E'],
  Gangplank: ['Q', 'E', 'W'],
  Garen: ['E', 'Q', 'W'],
  Gnar: ['Q', 'W', 'E'],
  Gragas: ['Q', 'E', 'W'],
  Graves: ['Q', 'E', 'W'],
  Gwen: ['Q', 'E', 'W'],
  Hecarim: ['Q', 'W', 'E'],
  Heimerdinger: ['Q', 'W', 'E'],
  Hwei: ['Q', 'E', 'W'],
  Illaoi: ['E', 'Q', 'W'],
  Irelia: ['Q', 'W', 'E'],
  Ivern: ['E', 'Q', 'W'],
  Janna: ['E', 'W', 'Q'],
  JarvanIV: ['Q', 'E', 'W'],
  Jax: ['W', 'Q', 'E'],
  Jayce: ['Q', 'W', 'E'],
  Jhin: ['Q', 'W', 'E'],
  Jinx: ['Q', 'W', 'E'],
  KSante: ['Q', 'W', 'E'],
  Kaisa: ['Q', 'E', 'W'],
  Kalista: ['E', 'Q', 'W'],
  Karma: ['Q', 'E', 'W'],
  Karthus: ['Q', 'E', 'W'],
  Kassadin: ['E', 'Q', 'W'],
  Katarina: ['Q', 'E', 'W'],
  Kayle: ['E', 'Q', 'W'],
  Kayn: ['Q', 'W', 'E'],
  Kennen: ['Q', 'W', 'E'],
  Khazix: ['Q', 'W', 'E'],
  Kindred: ['Q', 'W', 'E'],
  Kled: ['Q', 'W', 'E'],
  KogMaw: ['W', 'Q', 'E'],
  Leblanc: ['W', 'Q', 'E'],
  LeeSin: ['Q', 'W', 'E'],
  Leona: ['W', 'E', 'Q'],
  Lillia: ['Q', 'W', 'E'],
  Lissandra: ['Q', 'W', 'E'],
  Locke: ['Q', 'W', 'E'],
  Lucian: ['Q', 'E', 'W'],
  Lulu: ['E', 'W', 'Q'],
  Lux: ['E', 'Q', 'W'],
  Malphite: ['Q', 'E', 'W'],
  Malzahar: ['E', 'Q', 'W'],
  Maokai: ['Q', 'W', 'E'],
  MasterYi: ['Q', 'E', 'W'],
  Mel: ['Q', 'E', 'W'],
  Milio: ['E', 'W', 'Q'],
  MissFortune: ['Q', 'W', 'E'],
  Mordekaiser: ['Q', 'E', 'W'],
  Morgana: ['W', 'Q', 'E'],
  Naafiri: ['Q', 'E', 'W'],
  Nami: ['W', 'E', 'Q'],
  Nasus: ['Q', 'W', 'E'],
  Nautilus: ['W', 'Q', 'E'],
  Neeko: ['Q', 'E', 'W'],
  Nidalee: ['Q', 'E', 'W'],
  Nilah: ['Q', 'E', 'W'],
  Nocturne: ['Q', 'E', 'W'],
  Nunu: ['Q', 'E', 'W'],
  Olaf: ['Q', 'E', 'W'],
  Orianna: ['Q', 'W', 'E'],
  Ornn: ['W', 'Q', 'E'],
  Pantheon: ['Q', 'E', 'W'],
  Poppy: ['Q', 'E', 'W'],
  Pyke: ['Q', 'E', 'W'],
  Qiyana: ['Q', 'E', 'W'],
  Quinn: ['Q', 'W', 'E'],
  Rakan: ['W', 'E', 'Q'],
  Rammus: ['Q', 'E', 'W'],
  RekSai: ['Q', 'E', 'W'],
  Rell: ['W', 'Q', 'E'],
  Renata: ['E', 'W', 'Q'],
  Renekton: ['Q', 'E', 'W'],
  Rengar: ['Q', 'W', 'E'],
  Riven: ['Q', 'E', 'W'],
  Rumble: ['Q', 'E', 'W'],
  Ryze: ['Q', 'E', 'W'],
  Samira: ['Q', 'E', 'W'],
  Sejuani: ['W', 'Q', 'E'],
  Senna: ['Q', 'W', 'E'],
  Seraphine: ['Q', 'E', 'W'],
  Sett: ['W', 'Q', 'E'],
  Shaco: ['E', 'W', 'Q'],
  Shen: ['Q', 'E', 'W'],
  Shyvana: ['E', 'W', 'Q'],
  Singed: ['Q', 'E', 'W'],
  Sion: ['Q', 'W', 'E'],
  Sivir: ['Q', 'W', 'E'],
  Skarner: ['Q', 'W', 'E'],
  Smolder: ['Q', 'W', 'E'],
  Sona: ['Q', 'W', 'E'],
  Soraka: ['W', 'Q', 'E'],
  Swain: ['Q', 'W', 'E'],
  Sylas: ['W', 'Q', 'E'],
  Syndra: ['Q', 'E', 'W'],
  TahmKench: ['Q', 'W', 'E'],
  Taliyah: ['Q', 'E', 'W'],
  Talon: ['W', 'Q', 'E'],
  Taric: ['Q', 'E', 'W'],
  Teemo: ['E', 'Q', 'W'],
  Thresh: ['Q', 'E', 'W'],
  Tristana: ['E', 'Q', 'W'],
  Trundle: ['Q', 'W', 'E'],
  Tryndamere: ['Q', 'E', 'W'],
  TwistedFate: ['Q', 'W', 'E'],
  Twitch: ['E', 'Q', 'W'],
  Udyr: ['R', 'W', 'E'], // Udyr Phoenix ARAM default: R > W > E (Q for AD)
  Urgot: ['W', 'Q', 'E'],
  Varus: ['Q', 'W', 'E'],
  Vayne: ['W', 'Q', 'E'],
  Veigar: ['Q', 'W', 'E'],
  Velkoz: ['Q', 'W', 'E'],
  Vex: ['Q', 'E', 'W'],
  Vi: ['Q', 'E', 'W'],
  Viego: ['Q', 'W', 'E'],
  Viktor: ['E', 'Q', 'W'],
  Vladimir: ['Q', 'E', 'W'],
  Volibear: ['W', 'Q', 'E'],
  Warwick: ['Q', 'W', 'E'],
  MonkeyKing: ['Q', 'E', 'W'],
  Xayah: ['E', 'W', 'Q'],
  Xerath: ['Q', 'W', 'E'],
  XinZhao: ['W', 'Q', 'E'],
  Yasuo: ['Q', 'E', 'W'],
  Yone: ['Q', 'E', 'W'],
  Yorick: ['Q', 'E', 'W'],
  Yunara: ['Q', 'E', 'W'],
  Yuumi: ['E', 'Q', 'W'],
  Zaahen: ['Q', 'E', 'W'],
  Zac: ['E', 'W', 'Q'],
  Zed: ['Q', 'E', 'W'],
  Zeri: ['Q', 'E', 'W'],
  Ziggs: ['Q', 'E', 'W'],
  Zilean: ['Q', 'W', 'E'],
  Zoe: ['Q', 'E', 'W'],
  Zyra: ['Q', 'E', 'W']
};

// Build-specific skill priority overrides (e.g., AP Kai'Sa maxes W, Tank Malphite maxes E/W, Enchanter Seraphine maxes W!)
const BUILD_SKILL_OVERRIDES = {
  Kaisa: { ap: ['W', 'Q', 'E'] },
  MissFortune: { ap: ['E', 'Q', 'W'], burn: ['E', 'Q', 'W'] },
  Malphite: { tank: ['E', 'W', 'Q'] },
  Seraphine: { enchanter: ['W', 'E', 'Q'] },
  Sona: { enchanter: ['W', 'E', 'Q'] },
  Karma: { enchanter: ['E', 'Q', 'W'] },
  Nasus: { ap: ['E', 'W', 'Q'], burn: ['E', 'W', 'Q'] },
  KogMaw: { ap: ['E', 'Q', 'W'] },
  Shaco: { ap: ['W', 'E', 'Q'], burn: ['W', 'E', 'Q'] },
  Maokai: { ap: ['E', 'Q', 'W'], burn: ['E', 'Q', 'W'] },
  Lucian: { ap: ['W', 'E', 'Q'] },
  Twitch: { ap: ['E', 'W', 'Q'] },
  Varus: { onhit: ['W', 'Q', 'E'], ap: ['W', 'Q', 'E'] },
  Udyr: { ad: ['Q', 'W', 'E'] },
  Ezreal: { ap: ['W', 'E', 'Q'] },
  Ashe: { crit: ['Q', 'W', 'E'], onhit: ['Q', 'W', 'E'] },
  Tristana: { ap: ['E', 'W', 'Q'] },
  Nunu: { ap: ['W', 'E', 'Q'] },
  Blitzcrank: { ap: ['Q', 'E', 'W'] },
  Zac: { ap: ['E', 'Q', 'W'] },
  Sion: { lethality: ['Q', 'W', 'E'] },
  Volibear: { ap: ['E', 'W', 'Q'] },
  Shyvana: { ad: ['Q', 'W', 'E'], bruiser: ['Q', 'W', 'E'] }
};

// Champions with free rank-1 ultimate or 6-rank abilities
const FREE_R_AT_LV1 = new Set(['Jayce', 'Elise', 'Nidalee', 'Karma']);
const SIX_RANK_BASICS = new Set(['Jayce', 'Udyr']);

export function getSkillPriority(championId, buildTemplate) {
  const base = DEFAULT_SKILL_PRIORITY[championId] || ['Q', 'W', 'E'];
  const overrides = BUILD_SKILL_OVERRIDES[championId];
  if (overrides && buildTemplate) {
    const bid = (buildTemplate.id || '').toLowerCase();
    const dmg = (buildTemplate.damageType || '').toLowerCase();
    for (const [key, prio] of Object.entries(overrides)) {
      if (bid.includes(key) || dmg === key) {
        return prio.filter((s) => s !== 'R').length === 3 ? prio : base;
      }
    }
  }
  return base;
}

/**
 * Generates an 18-level ARAM skill schedule (starting with Q/W/E unlocked at level 3).
 */
export function buildSkillSchedule(championId, buildTemplate) {
  const prio = getSkillPriority(championId, buildTemplate);
  const isUdyr = championId === 'Udyr';
  const isJayce = championId === 'Jayce';
  const maxBasic = SIX_RANK_BASICS.has(championId) ? 6 : 5;
  const ranks = { Q: 0, W: 0, E: 0, R: FREE_R_AT_LV1.has(championId) ? 1 : 0 };
  const schedule = [];

  for (let lv = 1; lv <= 18; lv++) {
    let pick = null;

    if (isUdyr) {
      // Udyr has 4 6-rank stances, no traditional 6/11/16 R gate
      const udyrOrder = prio.includes('R') ? ['R', 'W', 'E', 'Q'] : ['Q', 'W', 'E', 'R'];
      if (lv <= 3) {
        pick = udyrOrder[lv - 1];
      } else {
        for (const s of udyrOrder) {
          if (ranks[s] < maxBasic && lv >= ranks[s] * 2 + 1) {
            pick = s;
            break;
          }
        }
      }
    } else if (isJayce) {
      // Jayce has R rank 1 automatically and levels Q/W/E up to 6 each
      if (lv <= 3) {
        pick = prio[lv - 1];
      } else {
        for (const s of prio) {
          if (ranks[s] < 6) {
            pick = s;
            break;
          }
        }
      }
    } else {
      // Standard champion: R at 6/11/16 (max 3), unless FREE_R_AT_LV1 (Elise/Nidalee/Karma max 4 at 6/11/16)
      const maxR = FREE_R_AT_LV1.has(championId) ? 4 : 3;
      const rUnlockedAt = FREE_R_AT_LV1.has(championId)
        ? ranks.R === 1 ? 6 : ranks.R === 2 ? 11 : ranks.R === 3 ? 16 : 99
        : ranks.R === 0 ? 6 : ranks.R === 1 ? 11 : ranks.R === 2 ? 16 : 99;

      if (lv >= rUnlockedAt && ranks.R < maxR) {
        pick = 'R';
      } else if (lv <= 3) {
        // ARAM starts at level 3: unlock all 3 basic abilities first
        const unlearned = prio.find((s) => ranks[s] === 0);
        pick = unlearned || prio[0];
      } else {
        for (const s of prio) {
          const maxForLv = Math.min(maxBasic, Math.ceil(lv / 2));
          if (ranks[s] < maxForLv) {
            pick = s;
            break;
          }
        }
      }
    }

    if (!pick) {
      pick = prio.find((s) => ranks[s] < maxBasic) || prio[0];
    }
    ranks[pick] = (ranks[pick] || 0) + 1;
    schedule.push(pick);
  }

  return {
    priority: isUdyr
      ? (prio.includes('R') ? ['R', 'W', 'E', 'Q'] : ['Q', 'W', 'E', 'R'])
      : isJayce
      ? prio
      : ['R', ...prio],
    basicPriority: prio,
    schedule
  };
}

/**
 * Computes the EXACT next skill (Q / W / E / R) to level up live in-game from Riot Live Client API!
 */
export function getNextSkillRecommendation(championId, buildTemplate, liveAbilities) {
  const info = buildSkillSchedule(championId, buildTemplate);
  if (!liveAbilities || !liveAbilities.level || liveAbilities.level <= 0) {
    return {
      ...info,
      nextSkill: info.basicPriority[0],
      unspentPoints: 0,
      ranks: { Q: 0, W: 0, E: 0, R: 0 },
      level: 0
    };
  }

  const lv = Number(liveAbilities.level) || 1;
  const ranks = {
    Q: Number(liveAbilities.q || 0),
    W: Number(liveAbilities.w || 0),
    E: Number(liveAbilities.e || 0),
    R: Number(liveAbilities.r || 0)
  };

  const isUdyr = championId === 'Udyr';
  const isJayce = championId === 'Jayce';
  const freeR = FREE_R_AT_LV1.has(championId);
  const maxBasic = SIX_RANK_BASICS.has(championId) ? 6 : 5;
  const maxR = isUdyr ? 6 : freeR ? 4 : 3;

  // Effective skill points spent vs available (Superfans lv 19-21 caps skill points at 18!)
  const spent = ranks.Q + ranks.W + ranks.E + (freeR ? Math.max(0, ranks.R - 1) : ranks.R);
  const totalAvailable = Math.min(18, lv);
  const unspentPoints = Math.max(0, totalAvailable - spent);

  if (unspentPoints === 0) {
    return {
      ...info,
      nextSkill: null,
      unspentPoints: 0,
      ranks,
      level: lv
    };
  }

  let nextSkill = null;
  const prio = info.basicPriority;

  if (isUdyr) {
    const order = info.priority;
    for (const s of order) {
      if (ranks[s] < maxBasic && lv >= ranks[s] * 2 + 1) {
        nextSkill = s;
        break;
      }
    }
  } else if (isJayce) {
    const unlearned = prio.find((s) => ranks[s] === 0);
    if (unlearned) {
      nextSkill = unlearned;
    } else {
      for (const s of prio) {
        if (ranks[s] < 6) {
          nextSkill = s;
          break;
        }
      }
    }
  } else {
    const allowedR = freeR
      ? lv >= 16 ? 4 : lv >= 11 ? 3 : lv >= 6 ? 2 : 1
      : lv >= 16 ? 3 : lv >= 11 ? 2 : lv >= 6 ? 1 : 0;

    if (ranks.R < allowedR && ranks.R < maxR) {
      nextSkill = 'R';
    } else {
      // Unlock all 3 basic abilities first in ARAM (level 3 start)
      const unlearned = prio.find((s) => ranks[s] === 0);
      if (unlearned) {
        nextSkill = unlearned;
      } else {
        const maxForLv = Math.min(maxBasic, Math.ceil(lv / 2));
        for (const s of prio) {
          if (ranks[s] < maxForLv) {
            nextSkill = s;
            break;
          }
        }
      }
    }
  }

  if (!nextSkill) {
    nextSkill = prio.find((s) => ranks[s] < maxBasic) || null;
  }

  return {
    ...info,
    nextSkill,
    unspentPoints,
    ranks,
    level: lv
  };
}
