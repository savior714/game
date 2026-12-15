export type TerrainKind = 'crater' | 'terrace' | 'frost' | 'jungle' | 'saturn';

export interface PlanetTheme {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  terrain: TerrainKind;
  /** 표토(윗부분) 기본 색 */
  surface: string;
  /** 표토 어두운 면 */
  surfaceDark: string;
  /** 암반 몸통 */
  rock: string;
  rockDark: string;
  /** 코어 발광 색 */
  core: string;
  /** 악센트(불빛·창문 등) */
  accent: string;
  /** 하늘 그라데이션 (CSS) */
  skyTop: string;
  skyBottom: string;
  /** 별빛 색조 */
  starTint: string;
}

export const PLANETS: readonly PlanetTheme[] = [
  {
    id: 'luna-base',
    index: 0,
    name: '루나 베이스',
    subtitle: '달 크레이터 기지',
    terrain: 'crater',
    surface: '#c7cede',
    surfaceDark: '#8e97ad',
    rock: '#6d7488',
    rockDark: '#484e60',
    core: '#ffb54d',
    accent: '#ffd84d',
    skyTop: '#060b22',
    skyBottom: '#131c3d',
    starTint: '#ffffff',
  },
  {
    id: 'mars-canyon',
    index: 1,
    name: '마스 캐니언',
    subtitle: '화성 붉은 협곡',
    terrain: 'terrace',
    surface: '#c96a35',
    surfaceDark: '#8f4522',
    rock: '#7a3a20',
    rockDark: '#542818',
    core: '#ff8a3c',
    accent: '#7ef0c8',
    skyTop: '#1a0d14',
    skyBottom: '#3a1c17',
    starTint: '#ffd9c0',
  },
  {
    id: 'frost-moon',
    index: 2,
    name: '프로스트 문',
    subtitle: '얼음 크리스탈 위성',
    terrain: 'frost',
    surface: '#bfe3f2',
    surfaceDark: '#7fb0c9',
    rock: '#5d84a0',
    rockDark: '#3a5870',
    core: '#59f2e0',
    accent: '#8ef7ff',
    skyTop: '#04121f',
    skyBottom: '#0e2a44',
    starTint: '#cfefff',
  },
  {
    id: 'verdant-rock',
    index: 3,
    name: '베르단트 록',
    subtitle: '에메랄드 정글 소행성',
    terrain: 'jungle',
    surface: '#3fa858',
    surfaceDark: '#2a6e3c',
    rock: '#4d3a2a',
    rockDark: '#33241a',
    core: '#8d5bff',
    accent: '#ff6ea9',
    skyTop: '#051a12',
    skyBottom: '#123324',
    starTint: '#d6ffd9',
  },
  {
    id: 'saturn-station',
    index: 4,
    name: '새턴 스테이션',
    subtitle: '황금 고리 정거장',
    terrain: 'saturn',
    surface: '#d8b25e',
    surfaceDark: '#a8823c',
    rock: '#6e5426',
    rockDark: '#463416',
    core: '#ffd34d',
    accent: '#ffe98a',
    skyTop: '#0d0a1c',
    skyBottom: '#2b2140',
    starTint: '#ffe9b0',
  },
] as const;

export function getPlanet(index: number): PlanetTheme {
  const clamped = Math.max(0, Math.min(PLANETS.length - 1, index));
  return PLANETS[clamped]!;
}
