export const DATA_QUALITY_OPTIONS = [
  { id: "qualicharge", label: "QualiCharge", description: "Qualité élevée · données suivies par QualiCharge", color: "#3b82f6" },
  { id: "externe", label: "Hors QualiCharge", description: "Qualité correcte · modèle respecté, sans suivi dynamique QualiCharge", color: "#a55800" },
  { id: "incomplete", label: "Données à vérifier", description: "Modèle non respecté · données potentiellement incomplètes", color: "#6b7280" },
] as const;

export type DataQuality = typeof DATA_QUALITY_OPTIONS[number]["id"];
export type ExternalDataQuality = Exclude<DataQuality, "qualicharge">;
export type QualityCounts = Record<DataQuality, number>;

export interface DataQualityMetadata {
  data_quality?: DataQuality;
  missing_fields?: string[];
}

export function getDataQuality(value: DataQualityMetadata): DataQuality {
  return value.data_quality ?? "qualicharge";
}

export function getDataQualityOption(value: DataQualityMetadata) {
  return DATA_QUALITY_OPTIONS.find(({ id }) => id === getDataQuality(value))!;
}
