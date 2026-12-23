/**
 * Factory stops after real earthquakes, from company statements and news.
 *
 * Days run from the stop, or from the earthquake where no stop is dated, to full
 * production. Two numbers mean the source narrows it down no further. What
 * counts as full differs: most chip plants count wafers started, not shipped.
 */
export const OUTAGE_ROWS: readonly (readonly [
  who: string, where: string, lon: number, lat: number, quake: string,
  daysLow: number, daysHigh: number, url: string,
])[] = [
  ['Renesas', 'Kumamoto', 130.681, 32.748, 'us20005iis', 38, 38,
    'https://www.renesas.com/en/about/newsroom/update-8-final-impact-2016-kumamoto-earthquake-renesas-electronics-operations'],
  ['Renesas', 'Kumamoto', 130.681, 32.748, 'us6000tgb9', 26, 26,
    'https://www.renesas.com/en/about/newsroom/update-5-final-impact-2026-kumamoto-earthquake-renesas-operations'],
  ['Renesas', 'Nishiki', 130.842, 32.196, 'us6000tgb9', 3, 3,
    'https://www.renesas.com/en/about/newsroom/impact-26-earthquake-kumamoto-3'],
  ['Renesas', 'Naka', 140.517, 36.397, 'us10007b88', 3, 3,
    'https://www.renesas.com/en/about/newsroom/update-impact-november-22-earthquake-coast-fukushima-renesas-electronics-operation'],
  ['Renesas', 'Naka', 140.517, 36.397, 'us10007naf', 4, 4,
    'https://www.renesas.com/en/about/newsroom/update-impact-december-28-earthquake-north-part-ibaraki-prefecture-renesas-electronics-operation'],
  ['Renesas', 'Naka', 140.517, 36.397, 'us6000dher', 8, 8,
    'https://www.renesas.com/en/about/newsroom/final-update-impact-february-13-earthquake-coast-fukushima-prefecture-renesas-electronics-operation'],
  ['Renesas', 'Naka', 140.517, 36.397, 'us6000h519', 10, 10,
    'https://www.renesas.com/en/about/newsroom/update-4-final-impact-march-16-earthquake-coast-fukushima-prefecture-renesas-operation-1'],
  ['Renesas', 'Takasaki', 139.07, 36.333, 'us6000h519', 7, 7,
    'https://www.renesas.com/en/about/newsroom/update-3-impact-march-16-earthquake-coast-fukushima-prefecture-renesas-operation'],
  ['Renesas', 'Yonezawa', 140.128, 37.928, 'us6000h519', 4, 4,
    'https://www.renesas.com/en/about/newsroom/update-3-impact-march-16-earthquake-coast-fukushima-prefecture-renesas-operation'],
  ['Mitsubishi Electric', 'Koshi', 130.754, 32.897, 'us20005iis', 47, 47,
    'https://www.mitsubishielectric.co.jp/notice/2016/corporate/kumamoto/index.html'],
  ['Mitsubishi Electric', 'Kikuchi', 130.818, 32.927, 'us20005iis', 74, 74,
    'https://www.mitsubishielectric.co.jp/notice/2016/corporate/kumamoto/index.html'],
  ['Honda', 'Ozu', 130.867, 32.899, 'us20005iis', 130, 130,
    'https://global.honda/en/newsroom/news/2016/c160824eng.html'],
  ['TSMC', 'Kikuyo', 130.843, 32.887, 'us6000tgb9', 6, 6,
    'https://biz.heraldcorp.com/article/10829854'],
  ['Tokyo Electron', 'Koshi and Ozu', 130.83, 32.888, 'us6000tgb9', 6, 6,
    'https://biz.heraldcorp.com/article/10829854'],
  ['Sony', 'Kikuyo', 130.839, 32.891, 'us20005iis', 91, 108,
    'https://www.sec.gov/Archives/edgar/data/313838/000090342316001190/sony-6k_0803.htm'],
  ['Sony', 'Kikuyo', 130.839, 32.891, 'us6000tgb9', 7, 24,
    'https://petapixel.com/2026/08/21/sonys-sensor-factory-is-back-to-full-operation-after-major-earthquake/'],
  ['TSMC', 'Hsinchu', 121.013, 24.773, 'us7000m9g4', 2, 3,
    'https://www.sec.gov/Archives/edgar/data/1046179/000104617924000050/a20240418.htm'],
  ['UMC and Innolux', 'Tainan', 120.28, 23.106, 'us7000m9g4', 0, 1,
    'https://www.trendforce.com/news/2024/04/05/news-after-taiwans-strong-earthquake-latest-recovery-progress-of-major-foundries/'],
  ['UMC', 'Hsinchu', 121.02, 24.77, 'usp0009eq0', 10, 11,
    'https://www.taipeitimes.com/News/twbiz/archives/1999/10/06/0000005406'],
  ['Innolux', 'Tainan', 120.28, 23.106, 'us20004y6h', 8, 54,
    'https://www.digitimes.com/news/a20160222PD206.html'],
  ['Toshiba', 'Nomi', 136.57, 36.444, 'us6000m0xl', 31, 40,
    'https://toshiba.semicon-storage.com/ap-en/company/news/news-topics/2024/01/corporate-20240126-1.html'],
  ['Japan Display', 'Kawakita', 136.558, 36.467, 'us6000m0xl', 29, 30,
    'https://eetimes.itmedia.co.jp/ee/articles/2402/01/news095.html'],
  ['Sanken', 'Shika', 136.778, 37.006, 'us6000m0xl', 80, 90,
    'https://eetimes.itmedia.co.jp/ee/articles/2410/18/news179.html'],
  ['Sanken', 'Horimatsu', 136.792, 37.038, 'us6000m0xl', 52, 90,
    'https://eetimes.itmedia.co.jp/ee/articles/2410/18/news179.html'],
  ['Sanken', 'Noto', 137.209, 37.351, 'us6000m0xl', 52, 90,
    'https://eetimes.itmedia.co.jp/ee/articles/2410/18/news179.html'],
  ['Mitsubishi Electric', 'Koshi and Kikuchi', 130.754, 32.897, 'us6000tgb9', 7, 29,
    'https://www.mitsubishielectric.com/en/notice/2026/0729/'],
  ['İsdemir', 'İskenderun', 36.206, 36.737, 'us6000jllz', 32, 77,
    'https://www.bloomberght.com/isdemir-den-uretim-aciklamasi-2330274'],
];

/** Their earthquakes, from the USGS catalogue. */
export const OUTAGE_QUAKES: Readonly<
  Record<
    string,
    { name: string; lon: number; lat: number; magnitude: number; depthKm: number }
  >
> = {
  us20005iis: { name: 'Kumamoto, April 2016', lon: 130.7543, lat: 32.7906, magnitude: 7, depthKm: 10 },
  us6000tgb9: { name: 'Kumamoto, July 2026', lon: 130.6601, lat: 32.6177, magnitude: 6.8, depthKm: 8 },
  us10007b88: { name: 'Fukushima, November 2016', lon: 141.387, lat: 37.3931, magnitude: 6.9, depthKm: 9 },
  us10007naf: { name: 'Ibaraki, December 2016', lon: 140.4421, lat: 36.8604, magnitude: 5.9, depthKm: 7 },
  us6000dher: { name: 'Fukushima, February 2021', lon: 141.7751, lat: 37.7265, magnitude: 7.1, depthKm: 43.98 },
  us6000h519: { name: 'Fukushima, March 2022', lon: 141.5793, lat: 37.7132, magnitude: 7.3, depthKm: 41 },
  us7000m9g4: { name: 'Hualien, April 2024', lon: 121.5976, lat: 23.8356, magnitude: 7.4, depthKm: 40 },
  usp0009eq0: { name: 'Chi-Chi, September 1999', lon: 120.982, lat: 23.772, magnitude: 7.7, depthKm: 33 },
  us20004y6h: { name: 'Meinong, February 2016', lon: 120.6014, lat: 22.9375, magnitude: 6.4, depthKm: 23 },
  us6000m0xl: { name: 'Noto, January 2024', lon: 137.271, lat: 37.4874, magnitude: 7.5, depthKm: 10 },
  us6000jllz: { name: 'Kahramanmaraş, February 2023', lon: 37.0143, lat: 37.2256, magnitude: 7.8, depthKm: 10 },
};
