export type DetailLevel = 'near' | 'medium' | 'far';
export const detailLevel = (zoom: number): DetailLevel => zoom < 0.45 ? 'far' : zoom < 0.8 ? 'medium' : 'near';
