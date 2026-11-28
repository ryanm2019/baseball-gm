// One-click promotions from the farm director's "Ready for a promotion" list:
// your assistant GM makes whatever roster moves are needed so the player you
// pick can move up (a call-up to the majors, or a promotion to the next level).
import type { League, Level, Player } from './types.ts';
import { assignPlayer, canOption, claimWorth, designate, optionPlayer, posLabel, recallPlayer, selectContract, minStayDays } from './rules.ts';
import { isPitcher, ovr } from './ratings.ts';
import { activeAt, activeLimit, countPitchers, fortyMan, pitcherLimit, pname } from './util.ts';
import { addInbox } from './morale.ts';

const NEXT: Partial<Record<Level, Level>> = { AAA: 'MLB', AA: 'AAA', 'A+': 'AA', A: 'A+', CPX: 'A', DSL: 'CPX' };
export const nextLevel = (p: Player): Level | null => (p.level ? NEXT[p.level] ?? null : null);

// Why he can't move up right now, if anything.
export function cantMoveUp(league: League, p: Player): string | null {
  if (p.orgId !== league.userOrgId) return 'No longer in your organization';
  const to = nextLevel(p);
  if (!to) return p.level === 'MLB' ? 'Already in the majors' : 'Nowhere to move him';
  if (p.il || p.injury) return 'Injured';
  if (p.dfa || p.waivers) return 'Designated / on waivers';
  if (to === 'MLB' && p.on40 && p.optionedOnDay !== null && league.day - p.optionedOnDay < minStayDays(league, p)) {
    const left = minStayDays(league, p) - (league.day - p.optionedOnDay);
    return `Optioned recently: must stay down ${left} more day${left === 1 ? '' : 's'}`;
  }
  return null;
}

// The player to send down (or designate) to open a spot for `p` at `level`:
// the weakest of the same type, never the last two catchers or a Rule 5 pick.
function roomFor(league: League, p: Player, level: Level): Player | null {
  const here = activeAt(league, p.orgId!, level).filter((q) => q.id !== p.id && !q.il);
  const pitcherFull = level === 'MLB' && isPitcher(p) && countPitchers(here) >= pitcherLimit(league);
  const same = here.filter((q) => isPitcher(q) === isPitcher(p));
  const catchers = here.filter((q) => q.pos === 'C').length;
  const pool = (pitcherFull ? here.filter(isPitcher) : same.length ? same : here)
    .filter((q) => !(level === 'MLB' && q.rule5?.season === league.season))
    .filter((q) => !(q.pos === 'C' && p.pos !== 'C' && catchers <= 2));
  pool.sort((a, b) => ovr(a) - ovr(b));
  if (!pool.length) return null;
  // In the majors, rather option a player nearly as weak than designate one
  // and risk losing him on waivers.
  if (level === 'MLB') {
    const optionable = pool.find((q) => ovr(q) <= ovr(pool[0]) + 3 && !canOption(league, q));
    if (optionable) return optionable;
  }
  return pool[0];
}

export function moveUp(league: League, p: Player): { ok: boolean; text: string } {
  const why = cantMoveUp(league, p);
  if (why) return { ok: false, text: why };
  const to = nextLevel(p)!;
  const from = p.level!;
  const moves: string[] = [];
  if (to === 'MLB') {
    // A 40-man spot first.
    if (!p.on40 && fortyMan(league, p.orgId!).length >= league.settings.fortyMax) {
      const cut = fortyMan(league, p.orgId!).filter((q) => q.level !== 'MLB' && !q.il && q.id !== p.id).sort((a, b) => claimWorth(league, a) - claimWorth(league, b))[0];
      if (!cut) return { ok: false, text: 'The 40-man is full and everyone on it is in the majors or hurt: make a move on the Roster Moves page' };
      designate(league, cut);
      moves.push(`designated ${posLabel(cut)} ${pname(cut)} for assignment to open a 40-man spot`);
    }
    // Then a spot on the 26-man (and under the pitcher limit).
    const active = activeAt(league, p.orgId!, 'MLB').filter((q) => !q.il);
    const needSpot = active.length >= activeLimit(league) || (isPitcher(p) && countPitchers(active) >= pitcherLimit(league));
    if (needSpot) {
      const down = roomFor(league, p, 'MLB');
      if (!down) return { ok: false, text: 'No one on the active roster can make room for him: make a move on the Roster Moves page' };
      const noOption = canOption(league, down);
      if (!noOption) {
        optionPlayer(league, down, 'AAA');
        moves.push(`optioned ${posLabel(down)} ${pname(down)} to Triple-A`);
      } else {
        designate(league, down);
        moves.push(`designated ${posLabel(down)} ${pname(down)} for assignment (can't be optioned: ${noOption[0].toLowerCase()}${noOption.slice(1)})`);
      }
    }
    if (p.on40) recallPlayer(league, p);
    else {
      selectContract(league, p);
      moves.push('selected his contract onto the 40-man');
    }
  } else {
    // A minor league promotion: if the next level is full, the weakest player
    // of the same type there swaps down to his old spot.
    if (activeAt(league, p.orgId!, to).length >= league.settings.milbActiveMax[to]) {
      const down = roomFor(league, p, to);
      if (!down) return { ok: false, text: `${to} is full: make a move on the Farm System page` };
      assignPlayer(league, down, from, 'to make room');
      moves.push(`sent ${posLabel(down)} ${pname(down)} down to ${from}`);
    }
    assignPlayer(league, p, to);
  }
  const text = `${to === 'MLB' ? 'Called up' : `Promoted to ${to}:`} ${posLabel(p)} ${pname(p)}${to === 'MLB' ? ` from ${from}` : ''}.${moves.length ? ` Moves: ${moves.map((m) => m[0].toUpperCase() + m.slice(1)).join('; ')}.` : ''}`;
  addInbox(league, { from: 'Assistant GM', kind: 'info', pids: [p.id], link: { page: to === 'MLB' ? 'roster-moves' : 'farm' }, subject: to === 'MLB' ? `${pname(p)} called up` : `${pname(p)} promoted to ${to}`, text });
  return { ok: true, text };
}
