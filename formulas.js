// Stage 1 (0-6m) formulas sold in HK/Macau. Values per 100ml prepared; null = not verified, never invented.
// note: 'hk' = HK official label, 'can' = user's can label, 'canref' = vit A/D from user's can + rest overseas reference,
// 'ref' = overseas same-series label (reference only, HK can prevails).
// Researched 2026-12-29; HiPP/Friso gaps filled with labelled overseas reference 2026-12-30.
export const FORMULAS = [
  // HiPP: vit A/D from user's HK can label photo (49/1.2); HK retailers/brand publish no full table.
  // Other nutrients: UK/EU 800g Organic Combiotic 1 reference (HiPP UK HCP datasheet Feb 2025; its A54/D1.5
  // differ from HK can, so formulation differs — reference only).
  // https://cdn.sanity.io/files/2xwg8lcu/production/e94d8bf5ac6c7abfa7c74b7c6653b054f4eecd27.pdf
  { id: 'hipp1', name: 'HiPP 喜寶有機雙益 HMP 1號', brand: 'HiPP 喜寶', note: 'canref', src: 'https://cdn.sanity.io/files/2xwg8lcu/production/e94d8bf5ac6c7abfa7c74b7c6653b054f4eecd27.pdf',
    per100: { kcal: 66, protein: 1.28, vitA: 49, vitD: 1.2, calcium: 51, iron: 0.5, zinc: 0.5, dha: 13.2 } },
  // Similac HK official: https://www.proconnect.abbott/hk/en/home/pediatric/products/similac-5hmo-1.html
  { id: 'similac1', name: 'Similac 雅培心美力 5HMO 1號', brand: 'Similac 雅培', note: 'hk', src: 'https://www.proconnect.abbott/hk/en/home/pediatric/products/similac-5hmo-1.html',
    per100: { kcal: 65, protein: 1.34, vitA: 57, vitD: 0.93, calcium: 38, iron: 0.55, zinc: 0.45, dha: 7 } },
  // Aptamil: German Profutura DuoAdvance 1 label (HK Platinum made in Germany, no HK table published)
  // https://www.mondseeland-apotheke.at/Aptamil-Profutura-Duoadvance-1-Anfangsmilch-Pulver/4351452
  { id: 'aptamil1', name: 'Aptamil 愛他美珀金 1段', brand: 'Aptamil 愛他美', note: 'ref', src: 'https://www.mondseeland-apotheke.at/Aptamil-Profutura-Duoadvance-1-Anfangsmilch-Pulver/4351452',
    per100: { kcal: 68, protein: 1.4, vitA: 59, vitD: 1.5, calcium: 62, iron: 0.55, zinc: 0.5, dha: 17 } },
  // Enfamil: HK Consumer Council 2020 label (older formulation)
  // https://www.consumer.org.hk/f/article_tab/400767/408909/526-milk-formula-Table-N-Sample-004.pdf
  { id: 'enfamil1', name: 'Enfamil A+ 美贊臣智睿 1號', brand: 'Enfamil 美贊臣', note: 'ref', src: 'https://www.consumer.org.hk/f/article_tab/400767/408909/526-milk-formula-Table-N-Sample-004.pdf',
    per100: { kcal: 66, protein: 1.39, vitA: 60, vitD: 0.93, calcium: 50, iron: 0.66, zinc: 0.59, dha: 11.2 } },
  // Friso: current HK/Macau label not published online (HK official table is old formulation, DHA 8.2).
  // Values: European Frisolac Gold 1 800g label (DHA 17 matches current), reference only.
  // https://www.varle.lt/maisto-papildai-vitaminai-mineralai/pradinio-maitinimo-misinys-frisolac-gold-1-0-6-men--47215209.html
  { id: 'friso1', name: 'Friso 美素佳兒金裝 1號', brand: 'Friso 美素佳兒', note: 'ref', src: 'https://www.varle.lt/maisto-papildai-vitaminai-mineralai/pradinio-maitinimo-misinys-frisolac-gold-1-0-6-men--47215209.html',
    per100: { kcal: 66, protein: 1.4, vitA: 59, vitD: 1.5, calcium: 50, iron: 0.33, zinc: 0.43, dha: 17 } },
  // S-26: UAE retail label, Singapore-made
  // https://minutes.noon.com/uae-en/now-product/Z06A581EF1A167E5A9D17Z-1/
  { id: 's26-1', name: 'Wyeth S-26 惠氏金裝 1號', brand: 'S-26 惠氏', note: 'ref', src: 'https://minutes.noon.com/uae-en/now-product/Z06A581EF1A167E5A9D17Z-1/',
    per100: { kcal: 65, protein: 1.3, vitA: 58, vitD: 1.4, calcium: 42, iron: 0.7, zinc: 0.5, dha: 15 } },
  // illuma: UAE Stage 1 label (older HMO combo, not HK LUXA)
  // https://minutes.noon.com/uae-en/now-product/ZCC718C039230C6B3FA33Z-1/
  { id: 'illuma1', name: 'illuma 啟賦 LUXA 1號', brand: 'illuma 啟賦', note: 'ref', src: 'https://minutes.noon.com/uae-en/now-product/ZCC718C039230C6B3FA33Z-1/',
    per100: { kcal: 66, protein: 1.35, vitA: 60.5, vitD: 1.48, calcium: 43.9, iron: 0.69, zinc: 0.55, dha: 16.5 } },
  // NAN: Philippines Nestlé official table (6 HMOs vs HK 7 HMOs); vit A 210IU/3.33, vit D 34IU/40
  // https://www.parenteam.com.ph/products/nankid/nan-infinipro-ha-one
  { id: 'nan1', name: 'NAN 能恩全護 1號', brand: 'NAN 能恩', note: 'ref', src: 'https://www.parenteam.com.ph/products/nankid/nan-infinipro-ha-one',
    per100: { kcal: 67, protein: 1.3, vitA: 63.1, vitD: 0.85, calcium: 43.3, iron: 0.81, zinc: 0.77, dha: 10.2 } },
  // Cow & Gate: UK First Infant Milk label (HK Happy Tummy A2 differs)
  // https://de.mcgrocer.com/products/cow-gate-1-first-infant-milk-formula-powder-1-2kg-324500
  { id: 'cowgate1', name: 'Cow & Gate 牛欄牌 1號', brand: 'Cow & Gate 牛欄牌', note: 'ref', src: 'https://de.mcgrocer.com/products/cow-gate-1-first-infant-milk-formula-powder-1-2kg-324500',
    per100: { kcal: 66, protein: 1.3, vitA: 58, vitD: 1.45, calcium: 53, iron: 0.53, zinc: 0.48, dha: 17 } },
  // Bellamy's AU official (281kJ/4.184=67.2kcal): https://bellamysorganic.com.au/products/step-1-infant-formula-2-0
  { id: 'bellamys1', name: "Bellamy's 貝拉米有機 1號", brand: "Bellamy's 貝拉米", note: 'ref', src: 'https://bellamysorganic.com.au/products/step-1-infant-formula-2-0',
    per100: { kcal: 67.2, protein: 1.4, vitA: 69, vitD: 1.0, calcium: 59, iron: 0.77, zinc: 0.75, dha: 10.1 } },
  // Kabrita: Dutch/EU Stage 1 (HK 金裝 differs): https://formuland.com/zh-intl/products/kabrita-infant-formula-stage-1-goat-milk-800g-dutch-version-us-stock
  { id: 'kabrita1', name: 'Kabrita 佳貝艾特羊奶 1段', brand: 'Kabrita 佳貝艾特', note: 'ref', src: 'https://formuland.com/zh-intl/products/kabrita-infant-formula-stage-1-goat-milk-800g-dutch-version-us-stock',
    per100: { kcal: 67, protein: 1.3, vitA: 59, vitD: 1.5, calcium: 49, iron: 0.5, zinc: 0.5, dha: 15 } },
  // Bubs AU official (287kJ/4.184=68.6kcal): https://www.bubsaustralia.com/products/bubs-goat-milk-infant-formula-s1-800g
  { id: 'bubs1', name: 'Bubs 羊奶 1號', brand: 'Bubs', note: 'ref', src: 'https://www.bubsaustralia.com/products/bubs-goat-milk-infant-formula-s1-800g',
    per100: { kcal: 68.6, protein: 1.5, vitA: 83, vitD: 1.1, calcium: 49, iron: 0.78, zinc: 0.52, dha: 8.8 } },
];

// Reference intakes 0-6m (US National Academies DRI, AI; NIH ODS fact sheets) + HK Dept of Health vit D guidance.
// https://ods.od.nih.gov/factsheets/VitaminA-Consumer/ https://www.fhs.gov.hk/tc_chi/health_info/child/30078.html
export const NUTRIENTS = [
  { key: 'vitA', zh: '維他命 A', en: 'Vitamin A', unit: 'µg', ref: 400, ul: 600, dec: 0 },
  { key: 'vitD', zh: '維他命 D', en: 'Vitamin D', unit: 'µg', ref: 10, ul: 25, dec: 1, iu: true },
  { key: 'calcium', zh: '鈣', en: 'Calcium', unit: 'mg', ref: 200, ul: 1000, dec: 0 },
  { key: 'iron', zh: '鐵', en: 'Iron', unit: 'mg', ref: 0.27, ul: 40, dec: 2 },
  { key: 'zinc', zh: '鋅', en: 'Zinc', unit: 'mg', ref: 2, ul: 4, dec: 1 },
  { key: 'protein', zh: '蛋白質', en: 'Protein', unit: 'g', ref: null, dec: 1 },
  { key: 'dha', zh: 'DHA', en: 'DHA', unit: 'mg', ref: null, dec: 0 },
  { key: 'kcal', zh: '能量', en: 'Energy', unit: 'kcal', ref: null, dec: 0 },
];
