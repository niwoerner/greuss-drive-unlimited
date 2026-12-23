import * as THREE from 'three'
import type { World } from './scene.ts'

// Static ground visibility affects only diffuse fill. Direct light and shadow
// still track the selected time. Approximate warm interreflection from masonry.
export function applySkylight(world: World, ...materials: THREE.MeshStandardMaterial[]) {
  const { x0, z0, cols, rows } = world.field.info
  const sky = new THREE.DataTexture(new Uint8Array(world.skylight), cols, rows, THREE.RedFormat)
  sky.magFilter = THREE.LinearFilter
  sky.minFilter = THREE.LinearMipmapLinearFilter
  sky.generateMipmaps = true
  sky.needsUpdate = true
  for (const material of materials) {
    const prepare = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => key + ':skylight'
    material.onBeforeCompile = function (shader, renderer) {
      prepare.call(this, shader, renderer)
      shader.uniforms.skyAccess = { value: sky }
      shader.uniforms.skyGrid = { value: new THREE.Vector4(x0 - .5, z0 - .5, cols, rows) }
      shader.vertexShader = 'varying vec2 skyUv; uniform vec4 skyGrid;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nskyUv = (position.xz - skyGrid.xy) / skyGrid.zw;')
      shader.fragmentShader = 'varying vec2 skyUv; uniform sampler2D skyAccess;\n' + shader.fragmentShader
        .replace('#include <lights_fragment_end>', `
          float visibleSky = texture2D(skyAccess, skyUv).r;
          irradiance *= mix(vec3(.39,.31,.26), vec3(1.,1.,1.02), visibleSky);
          #include <lights_fragment_end>`)
    }
  }
}
