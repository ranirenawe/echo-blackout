import { describe, expect, it } from 'vitest';
import { UPGRADES } from '../shared/config/items';
import { buildStats } from '../shared/stats';
import { CARD_ART, cardsHTML, statChange } from '../client/ui/cards';

const stats = buildStats([], 'pistol');
const up = (id: string) => UPGRADES.find(u => u.id === id)!;

describe('upgrade cards', () => {
  it('every upgrade has its own picture', () => {
    for (const u of UPGRADES) expect(CARD_ART[u.id], u.id).toMatch(/<svg/);
    expect(new Set(UPGRADES.map(u => CARD_ART[u.id])).size).toBe(UPGRADES.length);
  });
  it('shows your real numbers before and after, without changing your stats', () => {
    const hp = stats.hp;
    expect(statChange('armor', stats)).toEqual({ from: String(hp), to: String(hp + 25), unit: 'HP' });
    expect(stats.hp).toBe(hp);
    for (const u of UPGRADES) if (u.id !== 'echo'){ const c = statChange(u.id, stats)!; expect(c.from, u.id).not.toBe(c.to); }
  });
  it('shows the tier you would get: filled for what you have, pulsing for this pick', () => {
    const html = cardsHTML([up('armor')], stats, ['ECHO', 'Armor', 'Armor']);
    expect(html).toContain('Armor III'); expect(html).toContain('t3');
    expect(html.match(/class="pip on"/g)).toHaveLength(2);
    expect(html.match(/class="pip next"/g)).toHaveLength(1);
    expect(html).toContain(String(stats.hp + 35));                       // tier III gives 35
  });
  it('ECHO shows how strong your echoes become, and says tier IV adds no fourth echo', () => {
    expect(statChange('echo', stats)).toBeNull();
    const html = cardsHTML([up('echo')], stats, ['ECHO', 'ECHO', 'ECHO']);
    expect(html).toContain('44%'); expect(html).toContain('50%'); expect(html).toContain('No new echo');
  });
  it('says when an upgrade is already at its limit', () => {
    const maxed = { ...stats, half: 1.3 };
    expect(cardsHTML([up('wide')], maxed, [])).toContain('Already at the maximum');
  });
  it('makes one button per card, numbered for the 1-3 keys', () => {
    const html = cardsHTML([up('wide'), up('echo'), up('armor')], stats, []);
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).toContain('data-i="2"');
  });
});
