import { ImageProcessingConfiguration, Scene } from '@babylonjs/core';

/**
 * Tonemaps the StandardMaterial scene filmically and turns the shadow stage on.
 * Call once after the scene is created.
 */
export function configureCinematicLighting(scene: Scene): void {
  const processing = scene.imageProcessingConfiguration;
  processing.toneMappingEnabled = true;
  processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  processing.exposure = 1.08;
  processing.contrast = 1.06;
  scene.shadowsEnabled = true;
}
