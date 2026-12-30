import './wavefuncallapse.js';

export const {
  directions, tiles, tileMask, variants, triangleTiles, triangleDirections, triangleVariants,
  roadPath, randomGenerator, hueNoise, spatialHueNoise, hexDirections, hexTiles, hexVariants, gridSizeForCellSize,
  gridDimensions, viewportDimensions, neighbors, createHueLimiter, generateSteps,   generateViewportSteps, generateGrid,
    rotateMask, symmetricEdit, editTile, conflictingCells, expandDimensions, repairGrid
} = globalThis.AhramanWFC;
