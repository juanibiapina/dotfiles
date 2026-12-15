// The images dialog's zoom and pan, in window px. A view is the image's
// natural size and the viewer's size; zoom counts from the fitted size (1)
// up to MAX_ZOOM, and pan moves the image's centre from the viewer's centre.

export const MAX_ZOOM = 8;
export const ZOOM_STEP = 1.25;

export const FITTED = { zoom: 1, panX: 0, panY: 0 };

const fitScale = (image, viewer) => Math.min(viewer.width / image.width, viewer.height / image.height);

function clampPan(pan, shown, room) {
  const slack = Math.max(0, (shown - room) / 2);
  return Math.min(slack, Math.max(-slack, pan));
}

function clamp(state, image, viewer) {
  const scale = fitScale(image, viewer) * state.zoom;
  return {
    zoom: state.zoom,
    panX: clampPan(state.panX, image.width * scale, viewer.width),
    panY: clampPan(state.panY, image.height * scale, viewer.height),
  };
}

// Where and how big the image draws inside the viewer.
export function placement(state, image, viewer) {
  const scale = fitScale(image, viewer) * state.zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    left: (viewer.width - width) / 2 + state.panX,
    top: (viewer.height - height) / 2 + state.panY,
    width,
    height,
  };
}

// Zooms by factor, keeping the image point under at (viewer px) in place.
export function zoomAt(state, factor, at, image, viewer) {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, state.zoom * factor));
  const before = placement(state, image, viewer);
  const ratio = (fitScale(image, viewer) * zoom) / (fitScale(image, viewer) * state.zoom);
  const left = at.x - (at.x - before.left) * ratio;
  const top = at.y - (at.y - before.top) * ratio;
  const width = before.width * ratio;
  const height = before.height * ratio;
  return clamp({
    zoom,
    panX: left - (viewer.width - width) / 2,
    panY: top - (viewer.height - height) / 2,
  }, image, viewer);
}

export function panBy(state, dx, dy, image, viewer) {
  return clamp({ zoom: state.zoom, panX: state.panX + dx, panY: state.panY + dy }, image, viewer);
}
