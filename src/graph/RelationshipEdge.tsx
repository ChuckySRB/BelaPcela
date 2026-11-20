import { BaseEdge, type Edge, type EdgeProps } from '@xyflow/react';
import type { VisualEdge } from './types';
import { useGraphActions } from './GraphActions';

export type RelationshipFlowEdge = Edge<{ relation: VisualEdge; highlighted: boolean }, 'relationship'>;
export function RelationshipEdge(props: EdgeProps<RelationshipFlowEdge>) {
  const { relation, highlighted } = props.data!;
  const { inspectFamily } = useGraphActions();
  const { sourceX, sourceY, targetX, targetY } = props;
  // Every member of this family has the same y on its side of the junction.
  // Identical rail heights join the individual drops into a single sibling line.
  const rail = (sourceY + targetY) / 2;
  const sharedPath = `M ${sourceX},${sourceY} V ${rail} H ${targetX}`;
  const drop = `M ${targetX},${rail} V ${targetY}`;
  const dashed = !['biological', 'connection'].includes(relation.kind);
  const open = () => { if (relation.groupId) inspectFamily(relation.groupId); };
  const style = { stroke: highlighted ? 'var(--bp-forest)' : 'var(--bp-edge)', strokeWidth: highlighted ? 2.8 : 1.5 };
  return <g onClick={event => { event.stopPropagation(); open(); }}>
    <BaseEdge id={props.id} path={sharedPath} interactionWidth={16} style={style} />
    <BaseEdge id={`${props.id}:drop`} path={drop} interactionWidth={16}
      label={relation.label} labelX={targetX} labelY={(rail + targetY) / 2}
      labelStyle={{ fill: 'var(--bp-text-muted)', fontSize: 12 }}
      labelBgStyle={{ fill: 'var(--bp-paper)' }} labelBgPadding={[5, 3]}
      style={{ ...style, strokeDasharray: dashed ? '5 4' : undefined }} />
  </g>;
}
