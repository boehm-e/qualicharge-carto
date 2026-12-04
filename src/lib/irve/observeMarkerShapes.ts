import { getMarkerShape } from "./markerShape";

/** Leaflet can replace an icon after React effects have run. Observe its DOM too. */
export function observeMarkerShapes(container: HTMLElement) {
  const cards = new Set<HTMLElement>();
  const updateShape = (card: HTMLElement, width: number, height: number) => {
    const svg = card.querySelector<SVGSVGElement>(".irve-point-card__shape");
    if (!svg || !width || !height) return;
    const shape = getMarkerShape(width, height);
    svg.setAttribute("viewBox", shape.viewBox);
    svg.querySelectorAll("path").forEach((path) => {
      path.setAttribute("d", path.hasAttribute("data-marker-pointer") ? shape.pointer : shape.outline);
    });
    card.style.visibility = "visible";
  };
  const resizeObserver = new ResizeObserver((entries) => {
    entries.forEach(({ target, contentRect }) => {
      updateShape(target as HTMLElement, contentRect.width, contentRect.height);
    });
  });
  const syncCards = () => {
    cards.forEach((card) => {
      if (!container.contains(card)) {
        resizeObserver.unobserve(card);
        cards.delete(card);
      }
    });
    container.querySelectorAll<HTMLElement>(".irve-point-card").forEach((card) => {
      if (cards.has(card)) return;
      cards.add(card);
      resizeObserver.observe(card);
    });
  };
  const mutationObserver = new MutationObserver(syncCards);
  mutationObserver.observe(container, { childList: true, subtree: true });
  syncCards();
  return () => {
    mutationObserver.disconnect();
    resizeObserver.disconnect();
  };
}
