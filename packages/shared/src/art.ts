export type ArtKind = 'pet' | 'item';
export type ArtSource = 'default' | 'hand' | 'ai' | 'mixed';
export interface Drawing {
  pixels: number[];
  source: ArtSource;
}
export interface ArtTask {
  id: string;
  kind: ArtKind;
  prompt: string;
  status: 'pending' | 'locked' | 'done' | 'failed' | 'cancelled';
  results: number[][];
}
export interface StudioState {
  jobs: ArtTask[];
  free: boolean;
  left: number;
}
export const ART_COST = 20;
export const ART_DAILY = 5;
/** 每个账号每天最多正式保存多少张画，防止刷满存储。 */
export const ART_SAVES_DAILY = 200;
export const CLEAR = 255;
