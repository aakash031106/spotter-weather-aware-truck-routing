import "@testing-library/jest-dom";
import { vi } from "vitest";

HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
  setTransform: vi.fn(),
  clearRect: vi.fn(),
  createRadialGradient: vi.fn(() => ({
    addColorStop: vi.fn(),
  })),
  beginPath: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
});

vi.mock("leaflet", () => {
  class MockLayer {
    _map: unknown = null;
    addTo(map: unknown) {
      this._map = map;
      return this;
    }
    remove() {
      return this;
    }
  }

  const makeChainable = () => {
    const obj: Record<string, unknown> = {
      addTo: () => obj,
      on: () => obj,
      off: () => obj,
      bindTooltip: () => obj,
      bindPopup: () => obj,
      openPopup: () => obj,
      clearLayers: () => obj,
      remove: () => obj,
    };
    return obj;
  };

  const L = {
    Layer: MockLayer,
    DomUtil: {
      create: (tag: string) => document.createElement(tag),
      setPosition: vi.fn(),
    },
    map: vi.fn(() => ({
      fitBounds: vi.fn(),
      remove: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      getSize: () => ({ x: 800, y: 480 }),
      getZoom: () => 6,
      getPanes: () => ({ overlayPane: document.createElement("div") }),
      containerPointToLayerPoint: () => ({ x: 0, y: 0 }),
      latLngToContainerPoint: () => ({ x: 100, y: 100 }),
    })),
    tileLayer: vi.fn(() => makeChainable()),
    layerGroup: vi.fn(() => makeChainable()),
    polyline: vi.fn(() => makeChainable()),
    circleMarker: vi.fn(() => makeChainable()),
    marker: vi.fn(() => makeChainable()),
    divIcon: vi.fn(() => ({})),
    latLngBounds: vi.fn(() => {
      let hasPoints = false;
      return {
        extend: () => {
          hasPoints = true;
        },
        isValid: () => hasPoints,
      };
    }),
  };

  return { default: L, ...L };
});
