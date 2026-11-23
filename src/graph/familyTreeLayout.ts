import { HUB_SIZE, PORTRAIT_SIZE, type FamilyGroup, type FamilyTreeLayout, type GraphProjection, type PositionedNode } from './types';

const CARD_GAP = 24;
const BRANCH_GAP = 52;
const ROOT_GAP = 100;
const GENERATION_GAP = 112;
const ROW = PORTRAIT_SIZE.height + GENERATION_GAP;

interface Placement {
  width: number;
  anchor: number;
  families: FamilyPlacement[];
}
interface FamilyPlacement {
  id: string;
  x: number;
  parents: PositionedNode[];
  children: { id: string; x: number }[];
  center: number;
}

type GenerationLinks = Map<string, { id: string; offset: number }[]>;

/** Unequal lines of descent can meet in marriage. Keep each set of partners on
 * one level, then place each level below its deepest parent. A partnership
 * between an ancestor and descendant makes even this constraint impossible. */
function relaxedRows(component: string[], links: GenerationLinks): Map<string, number> | undefined {
  const level = new Map<string, string>();
  const children = new Map<string, Set<string>>();
  for (const start of component) {
    if (level.has(start)) continue;
    const queue = [start];
    level.set(start, start);
    children.set(start, new Set());
    for (let i = 0; i < queue.length; i++) {
      for (const edge of links.get(queue[i]) ?? []) {
        if (edge.offset || level.has(edge.id)) continue;
        level.set(edge.id, start);
        queue.push(edge.id);
      }
    }
  }
  const pending = new Map([...children.keys()].map(id => [id, 0]));
  for (const id of component) {
    const descendants = children.get(level.get(id)!)!;
    for (const edge of links.get(id) ?? []) {
      if (edge.offset !== 1) continue;
      const child = level.get(edge.id)!;
      if (descendants.has(child)) continue;
      descendants.add(child);
      pending.set(child, pending.get(child)! + 1);
    }
  }
  const roots = [...pending.keys()].filter(id => !pending.get(id));
  const rank = new Map<string, number>();
  for (let i = 0; i < roots.length; i++) {
    const id = roots[i];
    for (const child of children.get(id)!) {
      rank.set(child, Math.max(rank.get(child) ?? 0, (rank.get(id) ?? 0) + 1));
      pending.set(child, pending.get(child)! - 1);
      if (!pending.get(child)) roots.push(child);
    }
  }
  if (roots.length !== children.size) return undefined;
  return new Map(component.map(id => [id, rank.get(level.get(id)!) ?? 0]));
}

/** Propagate signed generation offsets across households, including across roots.
 * Parents share the family's row and children are one row below it. */
function generationRows(people: ReadonlyMap<string, { id: string }>, families: FamilyGroup[], depth: Map<string, number>) {
  const adjacency: GenerationLinks = new Map();
  function connect(person: string, family: string, offset: number) {
    const from = adjacency.get(person) ?? [];
    const to = adjacency.get(family) ?? [];
    from.push({ id: family, offset: -offset });
    to.push({ id: person, offset });
    adjacency.set(person, from);
    adjacency.set(family, to);
  }
  for (const group of families) {
    for (const id of group.parentIds) connect(people.get(id)!.id, group.id, 0);
    for (const id of group.childIds) {
      const child = people.get(id);
      if (child) connect(child.id, group.id, 1);
    }
  }
  const offsets = new Map<string, number>();
  const rows = new Map<string, number>();
  for (const { id } of people.values()) {
    if (offsets.has(id)) continue;
    const component = [id];
    offsets.set(id, 0);
    let earliest = 0;
    let consistent = true;
    for (let i = 0; i < component.length; i++) {
      const current = offsets.get(component[i])!;
      for (const neighbor of adjacency.get(component[i]) ?? []) {
        const expected = current + neighbor.offset;
        const previous = offsets.get(neighbor.id);
        if (previous === undefined) {
          offsets.set(neighbor.id, expected);
          component.push(neighbor.id);
          earliest = Math.min(earliest, expected);
        } else if (previous !== expected) consistent = false;
      }
    }
    const relaxed = consistent ? undefined : relaxedRows(component, adjacency);
    for (const cardId of component) if (cardId.startsWith('person:')) {
      const personId = cardId.slice(7);
      rows.set(personId, consistent ? offsets.get(cardId)! - earliest : relaxed?.get(cardId) ?? depth.get(personId) ?? 0);
    }
  }
  return rows;
}

/** Build a forest of family units. Each child has one incoming unit, which is
 * attached to its parent with the deepest recorded ancestry. Other parents are
 * seated beside that parent using a linked appearance when they have a branch
 * of their own. This replaces long, crossing edges with local family lines. */
export function familyTreeLayout(projection: GraphProjection): FamilyTreeLayout {
  const people = new Map(projection.nodes.flatMap(node => node.personId ? [[node.personId, node] as const] : []));
  const order = new Map([...people.keys()].map((id, index) => [id, index]));
  const families = projection.groups.filter(group => group.parentIds.every(id => people.has(id)));
  const childrenOf = new Map<string, string[]>();
  const pendingParents = new Map([...people.keys()].map(id => [id, 0]));
  const depth = new Map<string, number>();
  const memberships = new Map<string, number>();

  for (const { parentIds, childIds } of families) {
    for (const id of parentIds) {
      memberships.set(id, (memberships.get(id) ?? 0) + 1);
      let children = childrenOf.get(id);
      if (!children) childrenOf.set(id, children = []);
      for (const childId of childIds) if (people.has(childId)) children.push(childId);
    }
    for (const id of childIds) if (people.has(id)) pendingParents.set(id, parentIds.length);
  }
  const topological = [...people.keys()].filter(id => !pendingParents.get(id));
  for (let i = 0; i < topological.length; i++) {
    const id = topological[i];
    for (const child of childrenOf.get(id) ?? []) {
      depth.set(child, Math.max(depth.get(child) ?? 0, (depth.get(id) ?? 0) + 1));
      const remaining = pendingParents.get(child)! - 1;
      pendingParents.set(child, remaining);
      if (!remaining) topological.push(child);
    }
  }
  if (topological.length !== people.size) throw new Error('Parentage must be acyclic.');
  const rows = generationRows(people, families, depth);

  const byOwner = new Map<string, typeof families>();
  const absorbed = new Set<string>();
  const roster = new Map<string, string[]>();
  for (const group of families) {
    const parents = [...group.parentIds].sort((a, b) => (depth.get(b) ?? 0) - (depth.get(a) ?? 0)
      || memberships.get(b)! - memberships.get(a)! || order.get(a)! - order.get(b)!);
    const owner = parents[0];
    roster.set(group.id, parents);
    const owned = byOwner.get(owner) ?? [];
    owned.push(group);
    byOwner.set(owner, owned);
    // A founder with no other family can use their main card beside the owner.
    for (const id of parents.slice(1)) if (!depth.has(id) && memberships.get(id) === 1) absorbed.add(id);
  }

  const plans = new Map<string, Placement>();
  const parentCards: FamilyTreeLayout['parentCards'] = {};
  const cardWidth = PORTRAIT_SIZE.width;
  // Measure from the leaves upward. Each subtree gets a disjoint horizontal
  // interval, so group rails and descendant subtrees cannot cross one another.
  for (let i = topological.length - 1; i >= 0; i--) {
    const id = topological[i];
    if (absorbed.has(id)) continue;
    const owned = byOwner.get(id) ?? [];
    owned.sort((a, b) => Number(!a.childIds.length) - Number(!b.childIds.length) || b.parentIds.length - a.parentIds.length);
    const plan: Placement = { width: cardWidth, anchor: cardWidth / 2, families: [] };
    let nextFamilyX = 0;
    for (const group of owned) {
      const parents = roster.get(group.id)!;
      const rosterWidth = parents.length * cardWidth + (parents.length - 1) * CARD_GAP;
      const children: FamilyPlacement['children'] = [];
      let width = 0;
      for (const childId of group.childIds) {
        const child = plans.get(childId);
        if (!child) continue;
        const x = children.length ? width + BRANCH_GAP : 0;
        children.push({ id: childId, x });
        width = x + child.width;
      }
      const first = children[0];
      const last = children.at(-1);
      const center = first && last
        ? (first.x + plans.get(first.id)!.anchor + last.x + plans.get(last.id)!.anchor) / 2
        : rosterWidth / 2;
      const rosterLeft = center - rosterWidth / 2;
      const shift = Math.max(0, -rosterLeft);
      const cards = parents.map((personId, index): PositionedNode => {
        const node = people.get(personId)!;
        const reference = index === 0 ? plan.families.length > 0 : !absorbed.has(personId);
        return { ...node, id: reference ? `appearance:${JSON.stringify([group.id, personId])}` : node.id,
          reference, x: rosterLeft + shift + index * (cardWidth + CARD_GAP), y: 0 };
      });
      parentCards[group.id] = Object.fromEntries(cards.map(card => [card.personId!, card.id]));
      if (!plan.families.length) plan.anchor = cards[0].x + cardWidth / 2;
      plan.families.push({ id: group.id, x: nextFamilyX, parents: cards, center: center + shift,
        children: children.map(child => ({ ...child, x: child.x + shift })) });
      plan.width = nextFamilyX + Math.max(width + shift, rosterLeft + shift + rosterWidth);
      nextFamilyX = plan.width + BRANCH_GAP;
    }
    plans.set(id, plan);
  }

  const pending: { id: string; x: number }[] = [];
  let right = 0;
  // Put isolated cards after the populated branches so they do not split the tree.
  const roots = topological.filter(id => !depth.has(id) && !absorbed.has(id));
  roots.sort((a, b) => Number(!byOwner.has(a)) - Number(!byOwner.has(b)));
  for (const id of roots) {
    pending.push({ id, x: right });
    right += plans.get(id)!.width + ROOT_GAP;
  }
  const nodes: PositionedNode[] = [];
  for (let i = 0; i < pending.length; i++) {
    const { id, x } = pending[i];
    const y = rows.get(id)! * ROW;
    const plan = plans.get(id)!;
    if (!plan.families.length) nodes.push({ ...people.get(id)!, x, y });
    for (const family of plan.families) {
      const left = x + family.x;
      nodes.push(...family.parents.map(card => ({ ...card, x: left + card.x, y })));
      nodes.push({ id: family.id, kind: 'family', ...HUB_SIZE, x: left + family.center - HUB_SIZE.width / 2,
        y: y + PORTRAIT_SIZE.height + 36 - HUB_SIZE.height / 2 });
      for (const child of family.children) pending.push({ id: child.id, x: left + child.x });
    }
  }
  return { nodes, parentCards };
}
