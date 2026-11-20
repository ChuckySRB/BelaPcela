import { describe, expect, it } from 'vitest';
import { GraphProjectionService } from '../graph/GraphProjectionService';
import { validateArchive } from '../domain/validation';
import { largeArchive } from './largeArchive';
import { FamilyTreeLayoutService } from '../graph/FamilyTreeLayoutService';


describe('large connected collections', () => {
  it('positions both co-parents together even if they come from distinct branches', async () => {
    const archive = largeArchive(500); archive.parentChildRelationships.push({ id: 'second-parent', parentId: 'p5', childId: 'p10', kind: 'adoptive' });
    const projection = new GraphProjectionService().project(validateArchive(archive), { mode: 'whole', focusPersonId: 'p0', collapsedBranches: [] });
    const { nodes, parentCards } = await new FamilyTreeLayoutService().layout(projection);
    const id = projection.groups.find(group => group.childIds.includes('p10'))!.id;
    const parents = Object.values(parentCards[id]).map(card => nodes.find(node => node.id === card)!);
    expect(parents).toHaveLength(2);
    expect(parents[0].y).toBe(parents[1].y);
    expect(parents.filter(parent => parent.reference)).toHaveLength(1);
    expect(projection.visiblePersonIds).toHaveLength(500);
  });
  it('positions all 1200 people and their hubs with the production large-graph strategy', async () => {
    const projection = new GraphProjectionService().project(largeArchive(1200), { mode: 'whole', focusPersonId: 'p0', collapsedBranches: [] });
    const start = performance.now(); const { nodes: positioned } = await new FamilyTreeLayoutService().layout(projection);
    expect(positioned).toHaveLength(projection.nodes.length);
    expect(positioned.every(node => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true);
    const positions = new Map(positioned.map(node => [node.id, node]));
    expect(projection.edges.every(edge => positions.get(edge.target)!.y >= positions.get(edge.source)!.y + positions.get(edge.source)!.height)).toBe(true);
    console.info(`1200-person family tree layout: ${Math.round(performance.now() - start)} ms`);
  }, 30000);
  for (const count of [10, 100, 500, 1200]) it(`validates, focuses and collapses ${count} people without truncating data`, () => {
    const start = performance.now(); const archive = validateArchive(largeArchive(count)); const service = new GraphProjectionService();
    const projection = service.project(archive, { mode: 'focused', focusPersonId: 'p0', collapsedBranches: [] });
    expect(projection.visiblePersonIds).toHaveLength(count);
    const root = projection.groups.find(group => group.parentIds.includes('p0'))!;
    const collapsed = service.project(archive, { mode: 'focused', focusPersonId: 'p0', collapsedBranches: [root.id] });
    expect(collapsed.visiblePersonIds).toEqual(['p0']); expect(collapsed.hiddenPersonIds).toHaveLength(count - 1);
    expect(archive.people).toHaveLength(count); expect(service.project(archive, { mode: 'whole', focusPersonId: 'p0', collapsedBranches: [] }).visiblePersonIds).toHaveLength(count);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
