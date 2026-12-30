(() => {
  const tau = Math.PI * 2;
  const types = Object.freeze(['archimedean', 'logarithmic', 'fermat']);

  function numberInRange(value, name, minimum, maximum, integer = false) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < minimum || number > maximum || (integer && !Number.isInteger(number))) {
      throw new RangeError(`${name} must be between ${minimum} and ${maximum}${integer ? ' as a whole number' : ''}.`);
    }
    return number;
  }

  function radiusAt(type, turn, centerRadius, pitch, growth, turns) {
    if (type === 'archimedean') return centerRadius + pitch * turn;
    if (type === 'logarithmic') return centerRadius * Math.pow(1 + growth, turn);
    return centerRadius + pitch * Math.sqrt(turn * turns);
  }

  function perlinNoise(seed, position, period = 0) {
    const left = Math.floor(position);
    const fraction = position - left;
    const gradient = index => {
      const lattice = period ? ((index % period) + period) % period : index;
      let hash = seed ^ Math.imul(lattice, 0x9e3779b9);
      hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
      hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
      return ((hash ^ (hash >>> 16)) & 1) ? 1 : -1;
    };
    const weight = fraction * fraction * fraction * (fraction * (fraction * 6 - 15) + 10);
    const a = gradient(left) * fraction;
    const b = gradient(left + 1) * (fraction - 1);
    return 2 * (a + (b - a) * weight);
  }

  function colorNoise(seed, turn, arm, mode) {
    const offset = mode === 'perArm' ? arm * 31 : 0;
    return perlinNoise(seed ^ 0x6d2b79f5, turn * 2 + offset + 0.37);
  }

  function lineWidthAt(size, growth, progress) {
    return size * (1 + growth * progress / 100);
  }

  function pathNormals(points) {
    let normal = { x: 0, y: 1 };
    return points.map((point, index) => {
      const before = points[Math.max(0, index - 1)];
      const after = points[Math.min(points.length - 1, index + 1)];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy);
      if (length > 1e-8) normal = { x: -dy / length, y: dx / length };
      return normal;
    });
  }

  function varyColor(hex, amount, noise) {
    const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const baseLightness = (max + min) / 2;
    let hue = 0;
    if (delta) {
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
    }
    const baseSaturation = delta ? delta / (1 - Math.abs(2 * baseLightness - 1)) : 0;
    const strength = amount / 180;
    hue = ((hue * 60 + amount * noise) % 360 + 360) % 360;
    const saturation = baseSaturation === 0 ? 0 : Math.max(0, Math.min(1, baseSaturation + 0.25 * strength * noise));
    const lightness = Math.max(0, Math.min(1, baseLightness + 0.2 * strength * noise));

    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const m = lightness - chroma / 2;
    const sector = Math.floor(hue / 60);
    const components = [[chroma, x, 0], [x, chroma, 0], [0, chroma, x],
      [0, x, chroma], [x, 0, chroma], [chroma, 0, x]][sector];
    const gray = Math.round(255 * (0.2126 * components[0] + 0.7152 * components[1] + 0.0722 * components[2] + m));
    return { hue, saturation: saturation * 100, lightness: lightness * 100, gray };
  }

  function createReferenceMarks(settings, width, height) {
    const styles = ['vortex', 'rings', 'ink', 'geometric'];
    if (!styles.includes(settings.renderMode)) throw new RangeError('Choose a valid drawing style.');
    const turns = numberInRange(settings.turns, 'Turns', 1, 30, true);
    const arms = numberInRange(settings.arms, 'Arms', 1, 8, true);
    const density = numberInRange(settings.density, 'Detail', 1, 5, true);
    const center = numberInRange(settings.center, 'Center radius', 0, 20);
    const seed = numberInRange(settings.noiseSeed, 'Noise seed', 0, 999999, true);
    const lineWidth = numberInRange(settings.lineWidth, 'Line width', 1, 12);
    if (!['clockwise', 'counterclockwise'].includes(settings.direction)) throw new RangeError('Choose a valid spiral direction.');
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new RangeError('Canvas dimensions must be positive.');
    }

    let state = (seed ^ 0x9e3779b9) >>> 0;
    function random() {
      state = (state + 0x6d2b79f5) >>> 0;
      let n = state;
      n = Math.imul(n ^ (n >>> 15), n | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    }
    const shortEdge = Math.min(width, height);
    const outer = Math.hypot(width, height) * 0.57;
    const inner = Math.max(shortEdge * center / 100, shortEdge * 0.003);
    const direction = settings.direction === 'clockwise' ? 1 : -1;
    const widthScale = lineWidth / 3;
    const marks = [];

    if (settings.renderMode === 'geometric') {
      const sides = numberInRange(settings.sides, 'Polygon sides', 3, 12, true);
      const twist = numberInRange(settings.twist, 'Twist', 0, 100);
      const count = turns * (density * 2 + 4);
      for (let layer = 0; layer < count; layer++) {
        const radius = inner + (outer - inner) * (layer + 1) / count;
        const angle = -Math.PI / 2 + direction * layer * (tau / sides) * twist / 100 / (density + 2);
        const strokeWidth = shortEdge * 0.002 * widthScale * (0.65 + random() * 0.8);
        const opacity = 0.5 + random() * 0.5;
        for (let vertex = 0; vertex < sides; vertex++) {
          const a1 = angle + vertex * tau / sides;
          const a2 = angle + (vertex + 1) * tau / sides;
          marks.push({
            kind: 'line', x1: Math.cos(a1) * radius, y1: Math.sin(a1) * radius,
            x2: Math.cos(a2) * radius, y2: Math.sin(a2) * radius,
            width: strokeWidth, opacity
          });
        }
      }
      return marks;
    }

    if (settings.renderMode === 'rings') {
      const count = turns * (density * 2 + 5);
      for (let i = 0; i < count; i++) {
        const radius = inner + (outer - inner) * (i + random()) / count;
        const pieces = 1 + Math.floor(random() * 4);
        for (let piece = 0; piece < pieces; piece++) {
          const start = random() * tau;
          marks.push({
            kind: 'arc', radius, start, end: start + (0.08 + random() * 0.7) * tau,
            width: shortEdge * (0.0007 + Math.pow(random(), 3) * 0.014) * widthScale,
            opacity: 0.3 + random() * 0.7
          });
        }
      }
      return marks;
    }

    const samples = 100 + density * 40;
    const ratio = outer / inner;
    const radiusAtProgress = progress => inner * Math.pow(ratio, progress);
    if (settings.renderMode === 'vortex') {
      for (let arm = 0; arm < arms; arm++) {
        for (let i = 0; i < turns * samples; i++) {
          const progress = (i + random() * 0.2) / (turns * samples);
          if (random() < 0.08) continue;
          const radius = radiusAtProgress(progress);
          const angle = direction * progress * turns * tau + arm * tau / arms;
          const band = radius * (Math.pow(ratio, 1 / (turns * arms)) - 1);
          const length = band * (0.45 + random() * 0.4);
          const offset = (random() - 0.5) * band * 0.24;
          const light = perlinNoise(seed + arm * 101, progress * turns * 1.5 + 0.37);
          marks.push({
            kind: 'line',
            x1: Math.cos(angle) * (radius + offset - length / 2),
            y1: Math.sin(angle) * (radius + offset - length / 2),
            x2: Math.cos(angle) * (radius + offset + length / 2),
            y2: Math.sin(angle) * (radius + offset + length / 2),
            width: Math.max(shortEdge * 0.0004, radius * tau / samples * (0.35 + random() * 0.3)) * widthScale,
            opacity: Math.max(0.25, Math.min(1, 0.65 + light * 0.65 + (random() - 0.5) * 0.2))
          });
        }
      }
    } else {
      const tracks = 4 + density * 6;
      for (let track = 0; track < tracks; track++) {
        const phase = random() * tau;
        const offset = (track - (tracks - 1) / 2) / tracks;
        const thickness = shortEdge * (0.0006 + Math.pow(random(), 2) * 0.014) * widthScale;
        const opacity = 0.45 + random() * 0.55;
        for (let i = 0; i < turns * samples; i++) {
          if (random() < 0.06) continue;
          const p1 = i / (turns * samples);
          const p2 = (i + 1) / (turns * samples);
          const r1 = radiusAtProgress(p1) * (1 + offset * 0.12);
          const r2 = radiusAtProgress(p2) * (1 + offset * 0.12);
          const a1 = direction * p1 * turns * tau + phase;
          const a2 = direction * p2 * turns * tau + phase;
          marks.push({
            kind: 'line', x1: Math.cos(a1) * r1, y1: Math.sin(a1) * r1,
            x2: Math.cos(a2) * r2, y2: Math.sin(a2) * r2,
            width: thickness * Math.min(1, r1 / (shortEdge * 0.06)), opacity
          });
        }
      }
    }
    return marks;
  }

  function createSpiralPaths(settings, width, height) {
    if (!settings || typeof settings !== 'object') throw new TypeError('Spiral settings are required.');
    if (!types.includes(settings.type)) throw new RangeError('Choose a valid spiral type.');
    const turns = numberInRange(settings.turns, 'Turns', 1, 30, true);
    const pitchPercent = numberInRange(settings.pitch, 'Turn spacing', 1, 12);
    const growthPercent = numberInRange(settings.growth, 'Growth per turn', 10, 100);
    const centerPercent = numberInRange(settings.center, 'Center radius', 0, 20);
    const arms = numberInRange(settings.arms, 'Arms', 1, 8, true);
    const rotation = numberInRange(settings.rotation, 'Rotation', 0, 360);
    const direction = settings.direction;
    const wiggle = numberInRange(settings.wiggle ?? 0, 'Wiggle', 0, 25);
    const noiseSeed = numberInRange(settings.noiseSeed ?? 0, 'Noise seed', 0, 999999, true);
    if (direction !== 'clockwise' && direction !== 'counterclockwise') {
      throw new RangeError('Choose a valid spiral direction.');
    }
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new RangeError('Canvas dimensions must be positive.');
    }

    const shortEdge = Math.min(width, height);
    const centerRadius = shortEdge * Math.max(centerPercent / 100, settings.type === 'logarithmic' ? 0.008 : 0);
    const pitch = shortEdge * pitchPercent / 100;
    const growth = growthPercent / 100;
    const outerRadius = radiusAt(settings.type, turns, centerRadius, pitch, growth, turns);
    const wiggleAmount = shortEdge * wiggle / 100;
    const scale = Math.min(1, shortEdge * 0.46 / Math.max(outerRadius + wiggleAmount, 0.001));
    const sampleCount = Math.max(90, Math.ceil(turns * 180));
    const directionSign = direction === 'clockwise' ? 1 : -1;
    const baseRotation = rotation * Math.PI / 180;

    return Array.from({ length: arms }, (_, arm) => {
      const phase = baseRotation + arm * tau / arms;
      return Array.from({ length: sampleCount + 1 }, (_, index) => {
        const turn = turns * index / sampleCount;
        const angle = phase + directionSign * turn * tau;
        const baseRadius = radiusAt(settings.type, turn, centerRadius, pitch, growth, turns);
        const noise = wiggle ? perlinNoise(noiseSeed, turn * 6 + 0.37, settings.wiggleRepeat ? 6 : 0) : 0;
        const radius = Math.max(0, baseRadius + noise * wiggleAmount) * scale;
        return {
          x: width / 2 + Math.cos(angle) * radius,
          y: height / 2 + Math.sin(angle) * radius,
          turn,
          progress: (baseRadius - centerRadius) / Math.max(outerRadius - centerRadius, 0.001)
        };
      });
    });
  }

  globalThis.AhramanSpiral = { types, createSpiralPaths, createReferenceMarks, perlinNoise, colorNoise, lineWidthAt, pathNormals, varyColor };
})();
