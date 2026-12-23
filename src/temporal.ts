import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Driving preview only. Reproject the last linear HDR frame into the current
// view. Store view distance in alpha so newly visible surfaces reject history.
export function temporalResolve(camera: THREE.PerspectiveCamera, finish: FullScreenQuad) {
  const target = () => new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: THREE.HalfFloatType, depthBuffer: false
  })
  let history = target(), next = target()
  const previous = new THREE.Matrix4()
  const toHistory = new THREE.Matrix4()
  const shader = finish.material as THREE.ShaderMaterial
  const uniforms = {
    historyFrame: { value: history.texture },
    toHistory: { value: toHistory },
    weight: { value: 0 },
    rotation: { value: 0 }
  }
  Object.assign(shader.uniforms, uniforms)
  shader.fragmentShader = `
    uniform sampler2D historyFrame;
    uniform mat4 toHistory;
    uniform float weight, rotation;
  ` + shader.fragmentShader.replace('float phase = 6.283185', 'float phase = rotation + 6.283185')
    .replace('gl_FragColor = vec4(rgb,1.);', `
      vec4 clip = toHistory * vec4(p,1.);
      if (weight > 0. && clip.w > .3 && -p.z < 600.) {
        vec2 past = .5 + .5 * clip.xy / clip.w;
        vec4 old = texture2D(historyFrame, past);
        float err = abs(old.a - clip.w);
        if (all(lessThan(abs(past-.5), vec2(.5))) && err < .028*clip.w) {
          // Limit ghosts around moving silhouettes and high-contrast trim.
          vec3 a = texture2D(image, uv+vec2(pixel.x,0.)).rgb;
          vec3 b = texture2D(image, uv-vec2(pixel.x,0.)).rgb;
          vec3 c = texture2D(image, uv+vec2(0.,pixel.y)).rgb;
          vec3 d = texture2D(image, uv-vec2(0.,pixel.y)).rgb;
          vec3 lo = min(rgb,min(min(a,b),min(c,d)));
          vec3 hi = max(rgb,max(max(a,b),max(c,d)));
          vec3 pastColor = clamp(old.rgb, lo-.008, hi+.008);
          float trust = 1.-smoothstep(.012,.065,length(past-uv));
          rgb = mix(rgb, pastColor, weight*trust);
        }
      }
      gl_FragColor = vec4(rgb,-p.z);`)
  shader.needsUpdate = true
  const display = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { resolved: { value: next.texture } },
    vertexShader: shader.vertexShader,
    depthTest: false, depthWrite: false,
    fragmentShader: `
      uniform sampler2D resolved;
      void main() {
        gl_FragColor = vec4(texelFetch(resolved,ivec2(gl_FragCoord.xy),0).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  let valid = false
  return {
    reset() { valid = false },
    render(renderer: THREE.WebGLRenderer) {
      const { width, height } = renderer.domElement
      if (next.width !== width || next.height !== height) {
        next.setSize(width, height)
        history.setSize(width, height)
        valid = false
      }
      toHistory.multiplyMatrices(previous, camera.matrixWorld)
      uniforms.historyFrame.value = history.texture
      uniforms.weight.value = valid ? .63 : 0
      uniforms.rotation.value = valid ? (uniforms.rotation.value + 2.4) % (2 * Math.PI) : 0
      renderer.setRenderTarget(next)
      finish.render(renderer)
      renderer.setRenderTarget(null)
      ;(display.material as THREE.ShaderMaterial).uniforms.resolved.value = next.texture
      display.render(renderer)
      previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      valid = true
      const old = history
      history = next
      next = old
    }
  }
}
