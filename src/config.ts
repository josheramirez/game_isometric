// Game-wide constants and the data that defines both factions.

export const TILE_W = 64;
export const TILE_H = 32;
export const MAP_SIZE = 56;
export const MAX_POP = 100;
export const CARRY_CAP = 10;
/** DEV ONLY: multiplier on all damage dealt by the conqueror faction (units and buildings). 0.3 = 70% less. Set to 1 to restore. */
export const DEV_CONQUEROR_DAMAGE = 0.3;

export type Team = 0 | 1; // 0 = human player, 1 = AI
export type Faction = 'native' | 'conqueror';
export type ResType = 'food' | 'wood' | 'gold';
export type Cost = Partial<Record<ResType, number>>;
export type UnitKind = 'villager' | 'melee' | 'ranged' | 'cavalry';
export type BuildingKind = 'center' | 'house' | 'camp' | 'farm' | 'barracks' | 'stable' | 'tower';
export type GatherKey = 'bush' | 'bison' | 'tree' | 'gold' | 'farm';
export type Difficulty = 'easy' | 'normal' | 'hard';

export const TEAM_COLORS = [0x2f6fe0, 0xd63a2f];
export const TEAM_CSS = ['#5b95ff', '#ff6a5a'];

export interface UnitDef {
  name: string;
  desc: string;
  cost: Cost;
  hp: number;
  attack: number;
  range: number; // tiles
  cooldown: number; // seconds
  speed: number; // tiles / second
  sight: number;
  armor: number;
  trainTime: number;
  bonus?: Partial<Record<UnitKind | 'building', number>>;
  projectile?: 'arrow' | 'bullet';
}

export interface BuildingDef {
  name: string;
  desc: string;
  cost: Cost;
  hp: number;
  size: number;
  buildTime: number;
  sight: number;
  pop: number;
  trains: UnitKind[];
  dropoff: ResType[];
  attack?: number;
  range?: number;
  cooldown?: number;
  projectile?: 'arrow' | 'bullet';
  walkable?: boolean;
  requires?: BuildingKind;
}

export interface FactionDef {
  id: Faction;
  name: string;
  tagline: string;
  bonus: string;
  units: Record<UnitKind, UnitDef>;
  buildings: Record<BuildingKind, BuildingDef>;
  gather: Record<GatherKey, number>; // resources per second
}

export const BUILD_MENU: BuildingKind[] = ['house', 'camp', 'farm', 'barracks', 'stable', 'tower'];

const NATIVE: FactionDef = {
  id: 'native',
  name: 'First Nations Alliance',
  tagline: 'Defend the homeland of your ancestors.',
  bonus: 'Fast units, cheap buildings, skilled hunters and foragers.',
  gather: { bush: 1.0, bison: 1.25, farm: 0.62, tree: 0.7, gold: 0.55 },
  units: {
    villager: {
      name: 'Gatherer', desc: 'Gathers food, wood and gold. Builds structures.',
      cost: { food: 50 }, hp: 30, attack: 3, range: 0.8, cooldown: 1.5, speed: 2.3, sight: 5, armor: 0, trainTime: 12,
    },
    melee: {
      name: 'Warrior', desc: 'Fast tomahawk fighter. Strong against ranged units, decent against horses.',
      cost: { food: 50, wood: 25 }, hp: 60, attack: 8, range: 0.8, cooldown: 1.2, speed: 2.6, sight: 5, armor: 0, trainTime: 15,
      bonus: { ranged: 1.6, cavalry: 1.4, building: 1.3 },
    },
    ranged: {
      name: 'Bowman', desc: 'Archer with long range. Strong against infantry and cavalry.',
      cost: { food: 30, wood: 45 }, hp: 38, attack: 6, range: 5.5, cooldown: 1.4, speed: 2.4, sight: 7, armor: 0, trainTime: 16,
      bonus: { melee: 1.5, cavalry: 1.6, building: 0.3 }, projectile: 'arrow',
    },
    cavalry: {
      name: 'Horse Rider', desc: 'Swift mounted raider. Strong against ranged units and gatherers.',
      cost: { food: 70, gold: 45 }, hp: 95, attack: 9, range: 0.9, cooldown: 1.3, speed: 3.9, sight: 7, armor: 1, trainTime: 22,
      bonus: { ranged: 2, villager: 1.5, building: 0.8 },
    },
  },
  buildings: {
    center: {
      name: 'Great Lodge', desc: 'Heart of your nation. Trains gatherers and stores all resources. If it falls, you lose.',
      cost: {}, hp: 2000, size: 3, buildTime: 120, sight: 8, pop: 10, trains: ['villager'], dropoff: ['food', 'wood', 'gold'],
      attack: 5, range: 6, cooldown: 2, projectile: 'arrow',
    },
    house: {
      name: 'Ruka', desc: 'Shelter for 5 more people.',
      cost: { wood: 25 }, hp: 450, size: 2, buildTime: 18, sight: 4, pop: 5, trains: [], dropoff: [],
    },
    camp: {
      name: 'Cache', desc: 'Drop-off point for food, wood and gold.',
      cost: { wood: 50 }, hp: 500, size: 2, buildTime: 22, sight: 4, pop: 0, trains: [], dropoff: ['food', 'wood', 'gold'],
    },
    farm: {
      name: 'Three Sisters Field', desc: 'Corn, beans and squash: never-ending food. One gatherer works it.',
      cost: { wood: 55 }, hp: 300, size: 3, buildTime: 16, sight: 2, pop: 0, trains: [], dropoff: [], walkable: true,
    },
    barracks: {
      name: 'War Lodge', desc: 'Trains warriors and bowmen.',
      cost: { wood: 140 }, hp: 1100, size: 3, buildTime: 38, sight: 5, pop: 0, trains: ['melee', 'ranged'], dropoff: [],
    },
    stable: {
      name: 'Horse Corral', desc: 'Trains horse riders. Needs a War Lodge.',
      cost: { wood: 150, gold: 30 }, hp: 1000, size: 3, buildTime: 42, sight: 5, pop: 0, trains: ['cavalry'], dropoff: [],
      requires: 'barracks',
    },
    tower: {
      name: 'Lookout', desc: 'Watch post that shoots arrows at enemies.',
      cost: { wood: 110, gold: 40 }, hp: 800, size: 2, buildTime: 40, sight: 9, pop: 0, trains: [], dropoff: [],
      attack: 6, range: 7, cooldown: 1.8, projectile: 'arrow',
    },
  },
};

const CONQUEROR: FactionDef = {
  id: 'conqueror',
  name: 'Colonial Expedition',
  tagline: 'Foreign conquerors seeking gold and land.',
  bonus: 'Armored troops, firearms, sturdy stone buildings, efficient miners.',
  gather: { bush: 0.85, bison: 1.0, farm: 0.7, tree: 0.72, gold: 0.7 },
  units: {
    villager: {
      name: 'Settler', desc: 'Gathers food, wood and gold. Builds structures.',
      cost: { food: 50 }, hp: 35, attack: 3, range: 0.8, cooldown: 1.5, speed: 2.0, sight: 5, armor: 0, trainTime: 12,
    },
    melee: {
      name: 'Pikeman', desc: 'Armored infantry. Deadly against cavalry.',
      cost: { food: 50, gold: 20 }, hp: 75, attack: 7, range: 0.9, cooldown: 1.5, speed: 1.9, sight: 5, armor: 2, trainTime: 16,
      bonus: { cavalry: 3, building: 1.3 },
    },
    ranged: {
      name: 'Musketeer', desc: 'Slow to reload but each shot hits hard.',
      cost: { food: 50, gold: 45 }, hp: 45, attack: 15, range: 6, cooldown: 3.2, speed: 1.9, sight: 7, armor: 1, trainTime: 19,
      bonus: { cavalry: 1.3, building: 0.6 }, projectile: 'bullet',
    },
    cavalry: {
      name: 'Lancer', desc: 'Heavy armored cavalry. Strong against ranged units.',
      cost: { food: 80, gold: 75 }, hp: 140, attack: 12, range: 0.9, cooldown: 1.6, speed: 3.2, sight: 7, armor: 3, trainTime: 26,
      bonus: { ranged: 2, building: 0.8 },
    },
  },
  buildings: {
    center: {
      name: 'Fort', desc: 'Colonial stronghold. Trains settlers and stores all resources. If it falls, you lose.',
      cost: {}, hp: 2400, size: 3, buildTime: 120, sight: 8, pop: 10, trains: ['villager'], dropoff: ['food', 'wood', 'gold'],
      attack: 8, range: 6, cooldown: 2.6, projectile: 'bullet',
    },
    house: {
      name: 'Cabin', desc: 'Housing for 5 more people.',
      cost: { wood: 35 }, hp: 600, size: 2, buildTime: 20, sight: 4, pop: 5, trains: [], dropoff: [],
    },
    camp: {
      name: 'Storehouse', desc: 'Drop-off point for food, wood and gold.',
      cost: { wood: 60 }, hp: 650, size: 2, buildTime: 24, sight: 4, pop: 0, trains: [], dropoff: ['food', 'wood', 'gold'],
    },
    farm: {
      name: 'Wheat Farm', desc: 'Never-ending food. One settler works it.',
      cost: { wood: 60 }, hp: 350, size: 3, buildTime: 16, sight: 2, pop: 0, trains: [], dropoff: [], walkable: true,
    },
    barracks: {
      name: 'Barracks', desc: 'Trains pikemen and musketeers.',
      cost: { wood: 150 }, hp: 1400, size: 3, buildTime: 40, sight: 5, pop: 0, trains: ['melee', 'ranged'], dropoff: [],
    },
    stable: {
      name: 'Stable', desc: 'Trains lancers. Needs Barracks.',
      cost: { wood: 160, gold: 40 }, hp: 1300, size: 3, buildTime: 45, sight: 5, pop: 0, trains: ['cavalry'], dropoff: [],
      requires: 'barracks',
    },
    tower: {
      name: 'Watchtower', desc: 'Stone tower with marksmen.',
      cost: { wood: 100, gold: 60 }, hp: 1100, size: 2, buildTime: 45, sight: 9, pop: 0, trains: [], dropoff: [],
      attack: 10, range: 7, cooldown: 2.6, projectile: 'bullet',
    },
  },
};

export const FACTIONS: Record<Faction, FactionDef> = { native: NATIVE, conqueror: CONQUEROR };

export const DIFFICULTY: Record<Difficulty, {
  label: string; gather: number; villagers: number; firstAttack: number; wave: number; waveGrow: number; attackEvery: number; startBonus: number;
}> = {
  easy: { label: 'Easy', gather: 0.75, villagers: 12, firstAttack: 600, wave: 5, waveGrow: 2, attackEvery: 220, startBonus: 0 },
  normal: { label: 'Normal', gather: 1.0, villagers: 18, firstAttack: 420, wave: 7, waveGrow: 3, attackEvery: 170, startBonus: 0 },
  hard: { label: 'Hard', gather: 1.3, villagers: 24, firstAttack: 300, wave: 8, waveGrow: 4, attackEvery: 130, startBonus: 150 },
};

export const START_RES = { food: 200, wood: 250, gold: 100 };

export function costText(c: Cost): string {
  const parts: string[] = [];
  if (c.food) parts.push(`${c.food}F`);
  if (c.wood) parts.push(`${c.wood}W`);
  if (c.gold) parts.push(`${c.gold}G`);
  return parts.join(' ');
}
