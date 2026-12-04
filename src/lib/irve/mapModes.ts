export type MarkerDisplayMode = "markers" | "pricing";
export type MapDisplayMode = MarkerDisplayMode;

export interface MapModeDefinition {
  value: MarkerDisplayMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const MAP_MODES: MapModeDefinition[] = [
  {
    value: "markers",
    label: "Vue stations détaillées",
    shortLabel: "Vue stations détaillées",
    description: "Affiche les stations individuelles, leurs clusters et le détail.",
  },
  {
    value: "pricing",
    label: "Tarification actuelle des stations",
    shortLabel: "Tarification",
    description:
      "Affiche les stations avec leur prix extrait du champ de tarification, quand un tarif exploitable est disponible.",
  },
];
