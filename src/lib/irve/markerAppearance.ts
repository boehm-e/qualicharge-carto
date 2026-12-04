interface PowerTone {
  bg: string;
  text: string;
}

export function getPowerTone(power: number | null | undefined): PowerTone {
  if (!power) return { bg: "#6b7280", text: "#ffffff" };
  if (power >= 350) return { bg: "#447049", text: "#e6feda" }; // sun-425 on 975
  if (power >= 150) return { bg: "#68A532", text: "#e6feda" }; // main-640 on 975
  if (power >= 50)  return { bg: "#95e257", text: "#447049" }; // 850 on sun-425
  if (power >= 22)  return { bg: "#a9fb68", text: "#447049" }; // 925 on sun-425
  if (power >= 7.4) return { bg: "#c9fcac", text: "#447049" }; // 950 on sun-425
  return { bg: "#e6feda", text: "#447049" };                   // 975 on sun-425
}

export function getPricingTone(dimension: string | null | undefined): PowerTone {
  switch (dimension) {
    case "ENERGY":
      return { bg: "#18753c", text: "#ffffff" };
    case "TIME":
      return { bg: "#a55800", text: "#ffffff" };
    case "FLAT":
      return { bg: "#6e445a", text: "#ffffff" };
    default:
      return { bg: "#64748b", text: "#ffffff" };
  }
}


export const POWER_LEGEND = [
  { power: 350, label: "≥ 350 kW" },
  { power: 150, label: "150 à < 350 kW" },
  { power: 50, label: "50 à < 150 kW" },
  { power: 22, label: "22 à < 50 kW" },
  { power: 7.4, label: "7,4 à < 22 kW" },
  { power: 1, label: "< 7,4 kW" },
  { power: null, label: "Puissance inconnue" },
];

export const PRICING_LEGEND = [
  { dimension: "ENERGY", label: "Énergie · par kWh" },
  { dimension: "TIME", label: "Durée · par heure" },
  { dimension: "FLAT", label: "Forfait" },
  { dimension: null, label: "Type non renseigné" },
];
