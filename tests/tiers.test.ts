import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../shared/config/items';
import { createMatch, startLoop } from '../shared/sim/match';
import { choosePick, drawUpgrades, echoShare, enterPickPhase, MAX_TIER, nextTier, tierLabel } from '../shared/sim/upgrades';

const up = (id: string) => UPGRADES.find(u => u.id === id)!;
const match = () => createMatch({ queue: 'blackout', seed: 5, humans: [{ name: 'YOU', loadout: { nodes: [], gun: 'pistol', skill: 'dash' }, trail: 'none', look: null, slot: 0 }] });
/** Picks one given card for slot 0, as if it had been offered. */
function take(g: ReturnType<typeof match>, id: string){ enterPickPhase(g); g.offers[0] = [up(id)]; choosePick(g, 0, 0); }

describe('card tiers', () => {
  it('go up by one each time you pick the same card, I to IV', () => {
    const g = match();
    expect(nextTier(g.owned[0], 'Armor')).toBe(1);
    take(g, 'armor'); expect(nextTier(g.owned[0], 'Armor')).toBe(2);
    expect(nextTier(g.owned[0], 'Swift')).toBe(1);                       // other cards are separate
    expect(tierLabel('Armor', 4)).toBe('Armor IV');
  });
  it('each tier gives more than the one before', () => {
    const g = match(), hp = [g.stats[0].hp];
    for (let i = 0; i < MAX_TIER; i++){ take(g, 'armor'); hp.push(g.stats[0].hp); }
    const gains = hp.slice(1).map((h, i) => h - hp[i]);
    expect(gains).toEqual([25, 30, 35, 45]);
  });
  it('a card at tier IV is not dealt again', () => {
    const g = match(); g.owned[0] = Array(4).fill('Armor').concat(Array(4).fill('ECHO'));
    for (let i = 0; i < 200; i++){ const c = drawUpgrades(g, 0); expect(c).toHaveLength(3); expect(c.map(u => u.name)).not.toContain('Armor'); expect(c.map(u => u.name)).not.toContain('ECHO'); }
  });
  it('cards you own come back more often', () => {
    const g = match(); g.owned[0] = ['Armor'];
    const seen: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) for (const u of drawUpgrades(g, 0)) seen[u.name] = (seen[u.name] ?? 0) + 1;
    expect(seen.Armor / seen.Swift).toBeGreaterThan(1.5);
    expect(seen.Armor / seen.Swift).toBeLessThan(2.2);
  });
  it('ECHO: three echoes, each pick makes all of them stronger, and tier IV adds strength but no fourth echo', () => {
    const g = match(); startLoop(g);
    const shares = [];
    for (let i = 0; i < 4; i++){ take(g, 'echo'); shares.push(echoShare(g, 0)); }
    expect(shares).toEqual([0.33, 0.38, 0.44, 0.5]);
    expect(g.echoRecs.filter(r => r.slot === 0)).toHaveLength(3);
    startLoop(g);
    expect(g.echoes.filter(e => e.slot === 0).map(e => e.hp)).toEqual([50, 50, 50]);
  });
});
