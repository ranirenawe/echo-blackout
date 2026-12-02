/**
 * The skill tree page.
 */
import { BRANCHES, NODE, RESET_GEMS, TREE, nodeAvailable, siblingTaken } from '../../shared/config/skillTree';
import { PROFILE } from '../core/profile';

export function pageTree(){
  const P = PROFILE, X = (x: number) => (x + 0.5) / 8 * 100, ROWH = 112, TOP = 30;
  const lines = TREE.filter(n => n.p).map(n => { const a = NODE[n.p!], lit = P.nodes.includes(n.id);
    return `<line x1="${X(a.x)*8}" y1="${a.y*ROWH + TOP + 78}" x2="${X(n.x)*8}" y2="${n.y*ROWH + TOP}" stroke="${lit ? '#ffcc4d' : '#2a3040'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`; }).join('');
  const nodes = TREE.map(n => {
    const owned = P.nodes.includes(n.id), av = nodeAvailable(n, P.nodes), blocked = !owned && siblingTaken(n, P.nodes);
    const cls = owned ? 'owned' : blocked ? 'blocked' : av && P.sp > 0 ? 'avail' : '';
    return `<button class="node ${cls}" style="left:${X(n.x)}%;top:${n.y*ROWH + TOP}px" data-act="node" data-id="${n.id}" ${cls === 'avail' ? '' : 'tabindex="-1"'}><b>${n.name}</b><span>${n.desc}</span></button>`; }).join('');
  return `
  <div class="treehead">
    <div><span class="picks">${P.sp}</span>${P.sp === 1 ? 'pick' : 'picks'} to spend. You get one per level. <span class="mut">Under each branch's first upgrade the path splits, and taking one side locks the other.</span></div>
    <button class="ghost" data-act="reset" ${P.gems >= RESET_GEMS && P.nodes.length ? '' : 'disabled'}>Reset tree for <span class="gem">${RESET_GEMS} gems</span></button>
  </div>
  <div class="treescroll"><div class="tree">
    <svg viewBox="0 0 800 600" preserveAspectRatio="none">${lines}</svg>
    ${BRANCHES.map(([n, x]) => `<div class="branch" style="left:${X(x)}%;top:${1*ROWH + TOP - 24}px">${n}</div>`).join('')}
    ${nodes}
  </div></div>`;
}
