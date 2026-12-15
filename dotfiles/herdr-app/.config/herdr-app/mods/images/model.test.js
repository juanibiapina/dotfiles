import assert from "node:assert/strict";
import { test } from "node:test";
import { FITTED, MAX_ZOOM, panBy, placement, zoomAt } from "./model.js";

const image = { width: 1000, height: 500 };
const viewer = { width: 500, height: 500 };

test("fitted, the image fills the viewer's width and is centred", () => {
  assert.deepEqual(placement(FITTED, image, viewer), { left: 0, top: 125, width: 500, height: 250 });
});

test("zooming keeps the point under the pointer in place", () => {
  const at = { x: 100, y: 200 };
  const zoomed = zoomAt(FITTED, 4, at, image, viewer);
  const before = placement(FITTED, image, viewer);
  const after = placement(zoomed, image, viewer);
  const imageX = (at.x - before.left) / before.width;
  const imageY = (at.y - before.top) / before.height;
  assert.equal(after.left + imageX * after.width, at.x);
  assert.equal(after.top + imageY * after.height, at.y);
});

test("zoom stays between the fitted size and the maximum", () => {
  const centre = { x: 250, y: 250 };
  assert.equal(zoomAt(FITTED, 0.5, centre, image, viewer).zoom, 1);
  assert.equal(zoomAt(FITTED, 100, centre, image, viewer).zoom, MAX_ZOOM);
});

test("panning stops at the image's edges and does nothing along a side that fits", () => {
  const zoomed = zoomAt(FITTED, 2, { x: 250, y: 250 }, image, viewer);
  const far = panBy(zoomed, 10_000, 10_000, image, viewer);
  const shown = placement(far, image, viewer);
  assert.equal(shown.left, 0);
  assert.equal(shown.top, 0);
  assert.equal(panBy(FITTED, 0, 80, image, viewer).panY, 0);
});

test("zooming out brings the image back inside the viewer", () => {
  const zoomed = panBy(zoomAt(FITTED, 4, { x: 0, y: 0 }, image, viewer), -10_000, -10_000, image, viewer);
  assert.deepEqual(placement(zoomAt(zoomed, 0.1, { x: 0, y: 0 }, image, viewer), image, viewer), placement(FITTED, image, viewer));
});
