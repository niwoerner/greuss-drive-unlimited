// GREUSS_CHROME=... bun tools/check-audio.ts [--name audio] [--original]
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { arg, root } from '../evals/lib.ts'
import { chromePath } from './capture.ts'

const original = process.argv.includes('--original')
const out = `${root}/evals/runs/${arg('--name', original ? 'audio-before' : 'audio-after')}`
mkdirSync(out, { recursive: true })
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 5174, strictPort: true } })
await server.listen()
try {
  const browser = await chromium.launch({ executablePath: chromePath() })
  try {
    const page = await browser.newPage()
    await page.route('**/listen.html', route => route.fulfill({ contentType: 'text/html', body: '<title>Audio test</title>' }))
    await page.goto(server.resolvedUrls!.local[0] + 'listen.html')
    // The original motor has only a type import. Serve it from Git without
    // switching the worktree or exposing a second Vite server.
    if (original) {
      const source = await Bun.$`git show 3e6062b:src/motor.ts`.text()
      const body = new Bun.Transpiler({ loader: 'ts' }).transformSync(source)
      await page.route('**/src/motor.ts', route => route.fulfill({ contentType: 'text/javascript', body }))
    }
    const results = []
    let first: Buffer | undefined
    let repeatLsb = 0
    for (const fps of [60, 30, 120, 60]) {
      const { pcm, ...stats } = await page.evaluate(async fps => {
        const path = '/src/motor.ts'
        const { motor, instruments }: typeof import('../src/motor.ts') = await import(path)
        const rate = 48000, seconds = 12
        const ctx = new OfflineAudioContext(1, rate*seconds, rate)
        const update = motor(ctx), read = instruments()
        const car = { r: 0, delta: 0, ax: 0, impact: null } as import('../src/sim/car.ts').Car
        // Suspend at each display frame so production code observes the
        // audio clock, including its 128-sample render quantum.
        const frames = Array.from({ length: seconds*fps }, (_, i) => ctx.suspend(i/fps))
        const rendering = ctx.startRendering()
        for (const [i, paused] of frames.entries()) {
          await paused
          const t = i/fps
          car.ticks = Math.round(t*120)
          car.u = Math.max(0, Math.min(30, (t-1)*6, (11-t)*15))
          car.v = t >= 8 && t < 9.2 ? 3 : 0
          car.ax = t >= 9 && t < 11 ? -15 : 0
          car.grip = t >= 7 && t < 8 ? .57 : 1
          if (i === 9*fps || i === 9*fps + fps/10) {
            car.impact = { tick: car.ticks, speed: 15, forward: 0, right: 1 }
          }
          update(car,read(car,t >= 1 && t < 6,1/fps),t >= 5 && t < 7)
          await ctx.resume()
        }
        const data = (await rendering).getChannelData(0)
        let peak = 0, step = 0, clipped = 0, energy = 0
        const rms = [], bytes = new DataView(new ArrayBuffer(data.length*2))
        for (let i=0; i<data.length; i++) {
          const x = data[i]
          if (!Number.isFinite(x)) throw Error('Non-finite audio')
          peak = Math.max(peak,Math.abs(x))
          step = Math.max(step,Math.abs(x-(data[i-1] ?? 0)))
          if (Math.abs(x) >= 1) clipped++
          energy += x*x
          if ((i+1)%rate === 0) {
            rms.push(Math.sqrt(energy/rate))
            energy = 0
          }
          // Fade only the exported sample's cut, after measuring the raw mix.
          bytes.setInt16(i*2,Math.round(32767*Math.max(-1,Math.min(1,x))*Math.min(1,(data.length-i)/960)),true)
        }
        let raw = ''
        for (let i=0; i<bytes.byteLength; i+=8192) {
          raw += String.fromCharCode(...new Uint8Array(bytes.buffer,i,Math.min(8192,bytes.byteLength-i)))
        }
        // At 48 kHz the first hit lands exactly on a render quantum.
        const impactStep = Math.abs(data[9*rate]-data[9*rate-1])
        return { fps, peak, step, impactStep, clipped, rms, pcm: btoa(raw) }
      }, fps)
      if (!first) {
        const samples = Buffer.from(pcm,'base64')
        first = samples
        const header = Buffer.alloc(44)
        header.write('RIFF')
        header.writeUInt32LE(36+samples.length,4)
        header.write('WAVEfmt ',8)
        header.writeUInt32LE(16,16)
        header.writeUInt16LE(1,20)
        header.writeUInt16LE(1,22)
        header.writeUInt32LE(48000,24)
        header.writeUInt32LE(96000,28)
        header.writeUInt16LE(2,32)
        header.writeUInt16LE(16,34)
        header.write('data',36)
        header.writeUInt32LE(samples.length,40)
        writeFileSync(out+'/drive.wav',Buffer.concat([header,samples]))
      } else if (fps === 60) {
        const repeat = Buffer.from(pcm,'base64')
        for (let i=0; i<first.length; i+=2) {
          repeatLsb = Math.max(repeatLsb,Math.abs(first.readInt16LE(i)-repeat.readInt16LE(i)))
        }
      }
      results.push(stats)
    }
    const reference = results[0].rms
    const driftDb = Math.max(...results.flatMap(r => r.rms.map((v,i) => Math.abs(20*Math.log10(v/reference[i])))))
    const report = { chrome: browser.version(), original, repeatLsb, driftDb, results }
    writeFileSync(out+'/audio.json',JSON.stringify(report,null,2))
    console.log(report)
    // Largest adjacent sample jump is a click proxy, not a perceptual test.
    // Chrome's filter arithmetic can vary by a PCM quantization step.
    if (repeatLsb > 1 || !(driftDb < 1) ||
      results.some(r => r.clipped || r.peak > .9 || (!original && (r.step > .15 || r.impactStep > .06)))) throw Error('Audio regression')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
