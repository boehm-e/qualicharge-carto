import { getMarkerShape } from "./markerShape";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function getMarkerCardHtml({
  primaryLabel,
  secondaryLabel,
  toneColor,
  primaryTextColor,
  secondaryTextColor,
  isSelected = false,
  isExternal = false,
}: {
  primaryLabel: string;
  secondaryLabel: string;
  toneColor: string | null;
  primaryTextColor?: string | null;
  secondaryTextColor?: string | null;
  isSelected?: boolean;
  isExternal?: boolean;
}) {
  const shape = getMarkerShape(40, 56);
  return `<div class="irve-point-card${isSelected ? " is-selected" : ""}${isExternal ? " is-external" : ""}" style="visibility:hidden">
    <svg class="irve-point-card__shape" viewBox="${shape.viewBox}" aria-hidden="true">
      <path data-marker-pointer d="${shape.pointer}" fill="#f8fafc" />
      ${isSelected ? `<path d="${shape.outline}" class="irve-point-card__selection" />` : ""}
      <path d="${shape.outline}" class="irve-point-card__outline" />
    </svg>
    <div class="irve-point-card__body">
      <div class="irve-point-card__primary" style="background:${escapeHtml(toneColor ?? "#6b7280")};color:${escapeHtml(primaryTextColor ?? "#ffffff")}">${escapeHtml(primaryLabel)}</div>
      <div class="irve-point-card__secondary" style="color:${escapeHtml(secondaryTextColor ?? "#334155")}">${escapeHtml(secondaryLabel)}</div>
    </div>
  </div>`;
}
