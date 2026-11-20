import type { Kinship } from '../domain/kinship';
import { createContext, useContext } from 'react';
import type { FamilyArchive } from '../domain/model';

export interface GraphActions {
  archive: FamilyArchive;
  kinships?: Map<string, Kinship>;
  selectPerson: (id: string) => void;
  jumpToAppearance: (id: string, keyboard: boolean) => void;
  completeAppearanceFocus: () => void;
  focusPerson: (id: string) => void;
  openProfile: (id: string) => void;
  addRelative: (id: string) => void;
  inspectFamily: (id: string) => void;
  toggleBranch: (id: string) => void;
}
export const GraphActionsContext = createContext<GraphActions | null>(null);
export function useGraphActions() {
  const actions = useContext(GraphActionsContext);
  if (!actions) throw new Error('Graph actions provider is missing.');
  return actions;
}
