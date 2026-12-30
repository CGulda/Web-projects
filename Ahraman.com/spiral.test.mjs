import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const context = {};
runInNewContext(readFileSync(new URL('./spiral.js', import.meta.url), 'utf8'), context);
const { createSpiralPaths, createReferenceMarks, perlinNoise, colorNoise, lineWidthAt, pathNormals, varyColor } = context.AhramanSpiral;

function settings(overrides = {}) {
  return {
    type: 'archimedean',
    turns: 8,
    pitch: 4,
    growth: 35,
    center: 4,
    arms: 1,
    rotation: 0,
    direction: 'clockwise',
    ...overrides
  };
}

test('all spiral methods return deterministic paths within the canvas', () => {
  for (const type of ['archimedean', 'logarithmic', 'fermat']) {
    const options = settings({ type });
    const first = createSpiralPaths(options, 800, 600);
    const second = createSpiralPaths(options, 800, 600);
    assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)));
    assert.equal(first.length, 1);
    assert.ok(first[0].length > options.turns * 100);
    for (const point of first[0]) {
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
      assert.ok(point.x >= 24 && point.x <= 776);
      assert.ok(point.y >= 24 && point.y <= 576);
    }
  }
});

test('spiral methods use distinct radial profiles between turns', () => {
  const midpoint = type => {
    const points = createSpiralPaths(settings({ type }), 800, 600)[0];
    return points[Math.floor(points.length / 2)];
  };
  assert.notDeepEqual(midpoint('archimedean'), midpoint('logarithmic'));
  assert.notDeepEqual(midpoint('archimedean'), midpoint('fermat'));
  assert.notDeepEqual(midpoint('logarithmic'), midpoint('fermat'));
});

test('arm count and direction are reflected in the generated paths', () => {
  const options = settings({ arms: 3, center: 10 });
  const paths = createSpiralPaths(options, 800, 600);
  assert.equal(paths.length, 3);
  assert.notDeepEqual(paths[0][0], paths[1][0]);
  const reverse = createSpiralPaths({ ...options, direction: 'counterclockwise' }, 800, 600);
  assert.deepEqual(paths[0][0], reverse[0][0]);
  assert.notDeepEqual(paths[0][1], reverse[0][1]);
});

test('maximum settings stay inside a small canvas', () => {
  for (const type of ['archimedean', 'logarithmic', 'fermat']) {
    const paths = createSpiralPaths(settings({
      type,
      turns: 30,
      pitch: 12,
      growth: 100,
      center: 20,
      arms: 8,
      wiggle: 25,
      noiseSeed: 42
    }), 320, 240);
    for (const path of paths) {
      for (const point of path) {
        assert.ok(point.x >= 0 && point.x <= 320);
        assert.ok(point.y >= 0 && point.y <= 240);
      }
    }
  }
});

test('seeded Perlin wiggle is smooth, reproducible, and optionally repeats every turn', () => {
  for (const turn of [0.07, 0.31, 0.56, 0.89]) {
    const position = turn * 6 + 0.37;
    assert.ok(Math.abs(perlinNoise(42, position, 6) - perlinNoise(42, position + 6, 6)) < 1e-12);
    assert.ok(Math.abs(perlinNoise(42, position) - perlinNoise(42, position + 0.001)) < 0.01);
  }
  const options = settings({ wiggle: 4, wiggleRepeat: true, noiseSeed: 42 });
  const original = createSpiralPaths(settings(), 800, 600);
  const first = createSpiralPaths(options, 800, 600);
  const repeated = createSpiralPaths(options, 800, 600);
  const changed = createSpiralPaths({ ...options, noiseSeed: 43 }, 800, 600);
  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(repeated)));
  assert.notDeepEqual(first[0][57], original[0][57]);
  assert.notDeepEqual(first[0], changed[0]);
  const continuous = createSpiralPaths({ ...options, wiggleRepeat: false }, 800, 600);
  assert.notDeepEqual(first[0], continuous[0]);
  const radius = point => Math.hypot(point.x - 400, point.y - 300);
  const scale = Math.min(1, 0.46 / (0.04 + 8 * 0.04 + 0.04));
  const oneTurnGrowth = 600 * 0.04 * scale;
  for (const index of [18, 57, 98, 147]) {
    assert.ok(Math.abs(radius(first[0][index + 180]) - radius(first[0][index]) - oneTurnGrowth) < 1e-9);
  }
});

test('noise color can be shared or independent across arms', () => {
  const shared = colorNoise(17, 1.37, 0, 'shared');
  assert.equal(shared, colorNoise(17, 1.37, 2, 'shared'));
  assert.notEqual(colorNoise(17, 1.37, 0, 'perArm'), colorNoise(17, 1.37, 2, 'perArm'));
  assert.equal(shared, colorNoise(17, 1.37, 0, 'shared'));
  assert.notEqual(shared, colorNoise(18, 1.37, 0, 'shared'));
});

test('line width grows smoothly from center to edge', () => {
  assert.equal(lineWidthAt(3, 200, 0), 3);
  assert.equal(lineWidthAt(3, 200, 0.5), 6);
  assert.equal(lineWidthAt(3, 200, 1), 9);
  assert.equal(lineWidthAt(3, 0, 0.5), 3);
});

test('parallel-line normals remain finite at repeated points', () => {
  const normals = pathNormals([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 0 }]);
  assert.equal(normals.length, 4);
  for (const normal of normals) {
    assert.ok(Number.isFinite(normal.x) && Number.isFinite(normal.y));
    assert.ok(Math.abs(Math.hypot(normal.x, normal.y) - 1) < 1e-12);
  }
});

test('color variation changes saturation, lightness, and grayscale while neutral colors stay gray', () => {
  const dark = varyColor('#a98518', 180, -0.75);
  const light = varyColor('#a98518', 180, 0.75);
  assert.notEqual(dark.saturation, light.saturation);
  assert.ok(dark.lightness < light.lightness);
  assert.notEqual(dark.gray, light.gray);
  const neutralDark = varyColor('#888888', 180, -0.75);
  const neutralLight = varyColor('#888888', 180, 0.75);
  assert.equal(neutralDark.saturation, 0);
  assert.equal(neutralLight.saturation, 0);
  assert.ok(neutralDark.gray < neutralLight.gray);
  assert.equal(varyColor('#ffffff', 5, 0).lightness, 100);
  assert.ok(varyColor('#ffffff', 180, -0.5).gray < varyColor('#ffffff', 180, 0.5).gray);
});

test('invalid methods, values, and dimensions are rejected', () => {
  assert.throws(() => createSpiralPaths(settings({ type: 'unknown' }), 800, 600), /valid spiral type/);
  assert.throws(() => createSpiralPaths(settings({ turns: 0 }), 800, 600), /Turns must be/);
  assert.throws(() => createSpiralPaths(settings({ arms: 1.5 }), 800, 600), /Arms must be/);
  assert.throws(() => createSpiralPaths(settings({ wiggle: 25.5 }), 800, 600), /Wiggle must be/);
  assert.throws(() => createSpiralPaths(settings(), 0, 600), /dimensions must be positive/);
});

test('reference styles produce distinct, reproducible artwork and respond to the seed', () => {
  for (const renderMode of ['vortex', 'rings', 'ink']) {
    const options = settings({ renderMode, density: 3, lineWidth: 3, noiseSeed: 42 });
    const marks = createReferenceMarks(options, 800, 600);
    assert.ok(marks.length > 50);
    assert.deepEqual(JSON.parse(JSON.stringify(marks)), JSON.parse(JSON.stringify(createReferenceMarks(options, 800, 600))));
    assert.notDeepEqual(marks[0], createReferenceMarks({ ...options, noiseSeed: 43 }, 800, 600)[0]);
    assert.ok(marks.every(mark => mark.kind === (renderMode === 'rings' ? 'arc' : 'line')));
    assert.ok(marks.every(mark => Number.isFinite(mark.width) && mark.width > 0 && mark.opacity > 0 && mark.opacity <= 1));
  }
});

test('reference detail and direction affect the applicable geometry', () => {
  const options = settings({ renderMode: 'vortex', density: 2, lineWidth: 3, noiseSeed: 5 });
  const marks = createReferenceMarks(options, 800, 600);
  assert.ok(createReferenceMarks({ ...options, density: 5 }, 800, 600).length > marks.length);
  assert.notDeepEqual(createReferenceMarks({ ...options, direction: 'counterclockwise' }, 800, 600), marks);
  assert.throws(() => createReferenceMarks({ ...options, density: 0 }, 800, 600), /Detail must be/);
  assert.throws(() => createReferenceMarks({ ...options, renderMode: 'unknown' }, 800, 600), /valid drawing style/);
});

test('geometric style produces closed polygons with the selected number of equal sides', () => {
  for (const sides of [3, 4, 5, 12]) {
    const options = settings({ renderMode: 'geometric', sides, twist: 65, density: 3, lineWidth: 3, noiseSeed: 42 });
    const marks = createReferenceMarks(options, 800, 600);
    const polygon = marks.slice(0, sides);
    const lengths = polygon.map(mark => Math.hypot(mark.x2 - mark.x1, mark.y2 - mark.y1));
    assert.ok(lengths.every(length => Math.abs(length - lengths[0]) < 1e-9));
    for (let i = 0; i < sides; i++) {
      const next = polygon[(i + 1) % sides];
      assert.ok(Math.hypot(polygon[i].x2 - next.x1, polygon[i].y2 - next.y1) < 1e-9);
    }
    assert.deepEqual(JSON.parse(JSON.stringify(marks)), JSON.parse(JSON.stringify(createReferenceMarks(options, 800, 600))));
  }
});

test('geometric twist, direction, detail, and seed change the artwork', () => {
  const options = settings({ renderMode: 'geometric', sides: 5, twist: 65, density: 3, lineWidth: 3, noiseSeed: 42 });
  const marks = createReferenceMarks(options, 800, 600);
  assert.notDeepEqual(marks, createReferenceMarks({ ...options, twist: 0 }, 800, 600));
  assert.notDeepEqual(marks, createReferenceMarks({ ...options, direction: 'counterclockwise' }, 800, 600));
  assert.notDeepEqual(marks, createReferenceMarks({ ...options, noiseSeed: 43 }, 800, 600));
  assert.ok(createReferenceMarks({ ...options, density: 5 }, 800, 600).length > marks.length);
  assert.throws(() => createReferenceMarks({ ...options, sides: 2 }, 800, 600), /Polygon sides must be/);
  assert.throws(() => createReferenceMarks({ ...options, twist: 101 }, 800, 600), /Twist must be/);
});
