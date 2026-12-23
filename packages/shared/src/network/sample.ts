import type { BomLine, Item, Network, Site, SiteItem } from './types.js';

/**
 * A fictional e-bike maker.
 *
 * The towns are real industrial towns, because hazards are matched by position.
 * The sites, volumes, prices and stock levels are invented, and sites are named
 * by what they do, never after a company.
 */
const products = [
  // code, name, weekly demand, profit per unit, stock days, unit cost
  ['CITY', 'City', 1900, 310, 6, 890],
  ['FOLD', 'Fold', 880, 260, 8, 760],
  ['TOUR', 'Tour', 1100, 420, 5, 1340],
  ['CARGO', 'Cargo', 520, 890, 7, 2150],
  ['TRAIL', 'Trail', 760, 1050, 8, 2380],
] as const;

const ALL = ['CITY', 'FOLD', 'TOUR', 'CARGO', 'TRAIL'];
const LIGHT = ['CITY', 'FOLD'];
const STRONG = ['TOUR', 'CARGO', 'TRAIL'];

interface PartRow {
  code: string;
  name: string;
  unitCostUsd: number;
  stockDays: number;
  /** Who uses it and how many each. */
  into: readonly (readonly [parents: readonly string[], quantity: number])[];
  /** Site, usual share, most it can make as a share of normal use. */
  from: readonly (readonly [site: string, share: number, most: number])[];
}

const parts: PartRow[] = [
  {
    code: 'FRAME-A', name: 'Alloy frame', unitCostUsd: 58, stockDays: 6,
    into: [[['CITY', 'FOLD', 'TOUR'], 1]],
    from: [['TXG', 0.55, 0.7], ['HPH', 0.45, 0.6]],
  },
  {
    code: 'FRAME-C', name: 'Cargo frame', unitCostUsd: 132, stockDays: 7,
    into: [[['CARGO'], 1]],
    from: [['AGD', 1, 1.2]],
  },
  {
    code: 'FRAME-T', name: 'Trail frame', unitCostUsd: 124, stockDays: 8,
    into: [[['TRAIL'], 1]],
    from: [['TXG', 1, 1.15]],
  },
  {
    code: 'MOTOR-H', name: 'Hub motor', unitCostUsd: 62, stockDays: 5,
    into: [[LIGHT, 1]],
    from: [['SZV', 0.6, 0.75], ['BDG', 0.4, 0.6]],
  },
  {
    code: 'MOTOR-M', name: 'Mid-drive motor', unitCostUsd: 148, stockDays: 5,
    into: [[STRONG, 1]],
    from: [['MAN', 0.7, 0.8], ['STG', 0.3, 0.45]],
  },
  {
    code: 'PACK-S', name: '360 Wh battery', unitCostUsd: 118, stockDays: 4,
    into: [[LIGHT, 1]],
    from: [['DGG', 0.75, 0.95], ['WRO', 0.25, 0.4]],
  },
  {
    code: 'PACK-L', name: '720 Wh battery', unitCostUsd: 214, stockDays: 4,
    into: [[STRONG, 1]],
    from: [['WRO', 0.8, 0.95], ['DGG', 0.2, 0.4]],
  },
  {
    code: 'DRIVE', name: 'Drivetrain', unitCostUsd: 74, stockDays: 12,
    into: [[ALL, 1]],
    from: [['SAK', 0.75, 0.85], ['BTM', 0.25, 0.45]],
  },
  {
    code: 'BRAKE', name: 'Brake set', unitCostUsd: 46, stockDays: 8,
    into: [[ALL, 1]],
    from: [['CHW', 0.6, 0.75], ['BGY', 0.4, 0.6]],
  },
  {
    code: 'WHEEL', name: 'Wheel set', unitCostUsd: 52, stockDays: 5,
    into: [[ALL, 1]],
    from: [['CHW', 0.65, 0.8], ['AGD', 0.35, 0.55]],
  },
  {
    code: 'TYRE', name: 'Tyre', unitCostUsd: 9, stockDays: 12,
    into: [[ALL, 2]],
    from: [['BKS', 0.55, 0.75], ['CBI', 0.45, 0.7]],
  },
  {
    code: 'FORK', name: 'Suspension fork', unitCostUsd: 88, stockDays: 8,
    into: [[STRONG, 1]],
    from: [['TNN', 0.75, 0.9], ['BGY', 0.25, 0.4]],
  },
  {
    code: 'DISPLAY', name: 'Display', unitCostUsd: 24, stockDays: 8,
    into: [[ALL, 1]],
    from: [['PEN', 0.7, 0.9], ['SZX', 0.3, 0.55]],
  },
  {
    code: 'HARNESS', name: 'Wiring harness', unitCostUsd: 12, stockDays: 7,
    into: [[ALL, 1]],
    from: [['CVT', 0.6, 0.8], ['TSR', 0.4, 0.65]],
  },
  {
    code: 'CHARGER', name: 'Charger', unitCostUsd: 17, stockDays: 10,
    into: [[ALL, 1]],
    from: [['SZX', 0.7, 0.9], ['MAA', 0.3, 0.6]],
  },
  {
    code: 'SADDLE', name: 'Saddle', unitCostUsd: 9, stockDays: 9,
    into: [[ALL, 1]],
    from: [['VIC', 1, 1.3]],
  },
  {
    code: 'CELL', name: 'Battery cell', unitCostUsd: 2.6, stockDays: 10,
    into: [[['PACK-S'], 20], [['PACK-L'], 40]],
    from: [['CJJ', 0.65, 0.8], ['DEB', 0.35, 0.5]],
  },
  {
    code: 'BMS', name: 'Battery control board', unitCostUsd: 9.5, stockDays: 6,
    into: [[['PACK-S', 'PACK-L'], 1]],
    from: [['CEB', 0.7, 0.85], ['PEN', 0.3, 0.45]],
  },
  {
    code: 'DRIVER', name: 'Motor control board', unitCostUsd: 21, stockDays: 7,
    into: [[['MOTOR-H', 'MOTOR-M'], 1]],
    from: [['HSZ', 0.55, 0.7], ['CEB', 0.45, 0.6]],
  },
  {
    code: 'MAGNET', name: 'Magnet set', unitCostUsd: 14, stockDays: 18,
    into: [[['MOTOR-H', 'MOTOR-M'], 1]],
    from: [['GZH', 1, 1.1]],
  },
  {
    code: 'TORQUE', name: 'Torque sensor', unitCostUsd: 11, stockDays: 12,
    into: [[['MOTOR-M'], 1]],
    from: [['HSZ', 1, 1.2]],
  },
  {
    code: 'CHIP', name: 'Microcontroller', unitCostUsd: 1.9, stockDays: 14,
    into: [[['BMS', 'DRIVER', 'DISPLAY'], 1]],
    from: [['KMJ', 1, 1.15]],
  },
];

const sites: Site[] = [
  site('KMJ', 'Kumamoto chip plant', 'Kumamoto', 'Japan', 32.89, 130.84, 120),
  site('SAK', 'Sakai drivetrain works', 'Sakai', 'Japan', 34.55, 135.46, 75),
  site('HSZ', 'Hsinchu sensor fab', 'Hsinchu', 'Taiwan', 24.78, 121.0, 90),
  site('TXG', 'Taichung frame works', 'Taichung', 'Taiwan', 24.23, 120.58, 60),
  site('CHW', 'Changhua wheel plant', 'Changhua', 'Taiwan', 24.08, 120.43, 45),
  site('TNN', 'Tainan fork plant', 'Tainan', 'Taiwan', 23.1, 120.27, 50),
  site('CEB', 'Cebu circuit boards', 'Lapu-Lapu', 'Philippines', 10.3, 123.98, 45),
  site('CVT', 'Cavite harness plant', 'Rosario', 'Philippines', 14.41, 120.87, 30),
  site('CJJ', 'Cheonan cell plant', 'Cheonan', 'South Korea', 36.82, 127.15, 120),
  site('SZV', 'Suzhou motor plant', 'Suzhou', 'China', 31.3, 120.72, 50),
  site('GZH', 'Ganzhou magnet works', 'Ganzhou', 'China', 25.85, 114.93, 100),
  site('SZX', 'Shenzhen electronics', 'Shenzhen', 'China', 22.7, 114.2, 30),
  site('DGG', 'Dongguan battery plant', 'Dongguan', 'China', 22.96, 113.75, 60),
  site('HPH', 'Haiphong assembly', 'Haiphong', 'Vietnam', 20.84, 106.69, 40, 3300),
  site('BDG', 'Binh Duong motor plant', 'Thu Dau Mot', 'Vietnam', 11.05, 106.68, 45),
  site('CBI', 'Chonburi tyre plant', 'Chonburi', 'Thailand', 13.35, 101.0, 40),
  site('PEN', 'Penang electronics', 'George Town', 'Malaysia', 5.33, 100.29, 45),
  site('BTM', 'Batam drivetrain plant', 'Batam', 'Indonesia', 1.1, 104.03, 50),
  site('BKS', 'Bekasi tyre plant', 'Bekasi', 'Indonesia', -6.28, 107.15, 40),
  site('MAA', 'Chennai charger plant', 'Chennai', 'India', 12.83, 80.05, 30),
  site('MAN', 'Manisa motor plant', 'Manisa', 'Türkiye', 38.62, 27.35, 80),
  site('BGY', 'Bergamo brake works', 'Bergamo', 'Italy', 45.69, 9.67, 45),
  site('VIC', 'Vicenza saddle works', 'Vicenza', 'Italy', 45.55, 11.54, 20),
  site('STG', 'Stuttgart motor plant', 'Stuttgart', 'Germany', 48.8, 9.25, 60),
  site('WRO', 'Wrocław battery plant', 'Wrocław', 'Poland', 51.06, 16.95, 60),
  site('DEB', 'Debrecen cell plant', 'Debrecen', 'Hungary', 47.53, 21.64, 120),
  site('TSR', 'Timișoara harness plant', 'Timișoara', 'Romania', 45.76, 21.23, 30),
  site('AGD', 'Águeda assembly', 'Águeda', 'Portugal', 40.57, -8.45, 40, 3000),
];

/** Where each bike is built, and its usual split between the two plants. */
const assembly: Record<string, readonly (readonly [string, number])[]> = {
  CITY: [['HPH', 0.6], ['AGD', 0.4]],
  FOLD: [['HPH', 1]],
  TOUR: [['AGD', 0.7], ['HPH', 0.3]],
  CARGO: [['AGD', 1]],
  TRAIL: [['AGD', 0.5], ['HPH', 0.5]],
};

export function sampleNetwork(): Network {
  const items: Item[] = products.map(
    ([code, name, weeklyDemand, unitProfitUsd, stockDays, unitCostUsd]) => ({
      code, name, kind: 'product', stockDays, unitCostUsd, weeklyDemand,
      unitProfitUsd,
    })
  );
  const bom: BomLine[] = [];
  const siteItems: SiteItem[] = [];
  const use = new Map<string, number>(
    products.map(([code, , demand]) => [code, demand])
  );

  for (const [product, plants] of Object.entries(assembly)) {
    const demand = use.get(product)!;
    for (const [plant, share] of plants) {
      // Any line can build more of one bike; the plant's own limit binds first.
      siteItems.push({ site: plant, item: product, share, weeklyMax: Math.round(demand * 1.3) });
    }
  }
  for (const part of parts) {
    items.push({
      code: part.code, name: part.name, kind: 'part', stockDays: part.stockDays,
      unitCostUsd: part.unitCostUsd, weeklyDemand: 0, unitProfitUsd: 0,
    });
    let weekly = 0;
    for (const [parents, quantity] of part.into) {
      for (const parent of parents) {
        bom.push({ parent, child: part.code, quantity });
        weekly += quantity * use.get(parent)!;
      }
    }
    use.set(part.code, weekly);
    for (const [maker, share, most] of part.from) {
      siteItems.push({ site: maker, item: part.code, share, weeklyMax: Math.round(weekly * most) });
    }
  }
  return { sites: sites.map((s) => ({ ...s })), items, bom, siteItems };
}

function site(
  code: string, name: string, place: string, country: string,
  lat: number, lon: number, recoverDays: number, weeklyLimit: number | null = null
): Site {
  return {
    code, name, place, country, lat, lon,
    kind: weeklyLimit === null ? 'supplier' : 'plant',
    recoverDays, weeklyLimit,
  };
}
