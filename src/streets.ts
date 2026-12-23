import * as THREE from 'three'
import type { World } from './scene.ts'
import { meshHeight, terrainMesh } from './world/terrainMesh.ts'

// Paint on the rendered ground itself: no lifted ribbons or terrain poking through on slopes.
export function paintStreets(world: World, material: THREE.MeshStandardMaterial, turf: THREE.Texture, cars: THREE.Vector4[]) {
  const { cols, rows, x0, z0 } = world.field.info
  const width = cols * 2, height = rows * 2
  // Half-metre grid. Road, dirt and footpath edge distances use 5 cm steps with zero at byte 80.
  const data = new Uint8Array(width * height * 4).fill(255)
  function segment(ax: number, az: number, bx: number, bz: number, radius: number, channel: number, insetA = 0, insetB = 0) {
    const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz
    if (!length2) return
    const reach = radius + (channel === 0 ? 6 : 1)
    const left = Math.max(0, Math.floor((Math.min(ax, bx) - reach - x0) * 2))
    const right = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + reach - x0) * 2))
    const top = Math.max(0, Math.floor((Math.min(az, bz) - reach - z0) * 2))
    const bottom = Math.min(height - 1, Math.ceil((Math.max(az, bz) + reach - z0) * 2))
    for (let j = top; j <= bottom; j++) {
      const z = z0 + j / 2 - az
      for (let i = left; i <= right; i++) {
        const x = x0 + i / 2 - ax
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / length2))
        const inset = dx * z > dz * x ? insetA + t * (insetB - insetA) : 0
        const d = Math.sqrt((x - t * dx) ** 2 + (z - t * dz) ** 2) - radius + inset
        // Union before shading, so even the gutter follows the outside of intersections.
        const k = (j * width + i) * 4 + channel
        const encoded = channel === 1 ? d * 16 : 80 + d * 20
        data[k] = Math.min(data[k], Math.max(0, Math.round(encoded)))
      }
    }
  }

  // The assumed 6.5 m width reaches through the front steps. Taper only
  // the house side around the bend, keeping the OSM centreline untouched.
  const insets = new Map<number[], number>()
  for (const { highway, points, width, name } of world.roads) {
    if (name === 'Hauptstraße') {
      for (const point of points) {
        const r = Math.hypot(point[0] + 15.8, point[2] - 76.2)
        if (r < 10) insets.set(point, 1.65 * (1 - THREE.MathUtils.smoothstep(r, 2, 10)))
      }
    }
    const channel = ['track', 'path'].includes(highway) ? 2 : ['footway', 'steps', 'cycleway'].includes(highway) ? 3 : 0
    for (let i = 1; i < points.length; i++) {
      const [ax, , az] = points[i - 1], [bx, , bz] = points[i]
      segment(ax, az, bx, bz, width / 2, channel, insets.get(points[i - 1]), insets.get(points[i]))
    }
  }
  // A vertical wall triangle projects to a line. Its two edges from the first vertex cover it.
  const p = world.triangles
  for (let i = world.roofFloats; i < p.length; i += 9) {
    segment(p[i], p[i + 2], p[i + 3], p[i + 5], 0, 1)
    segment(p[i], p[i + 2], p[i + 6], p[i + 8], 0, 1)
  }
  // Spread wall proximity in two passes instead of searching 15 m around every triangle.
  // At 16 units/m a grid step costs 8 horizontally and about 11 diagonally.
  for (const step of [4, -4]) {
    const row = step * width
    for (let j = 1; j < height - 1; j++) {
      const y = step > 0 ? j : height - 1 - j
      const x = step > 0 ? 1 : width - 2
      let k = (y * width + x) * 4 + 1
      for (let i = 1; i < width - 1; i++, k += step) {
        data[k] = Math.min(data[k], data[k - step] + 8, data[k - row] + 8,
          data[k - row - 4] + 11, data[k - row + 4] + 11)
      }
    }
  }
  const distances = new THREE.DataTexture(data, width, height)
  distances.minFilter = distances.magFilter = THREE.LinearFilter
  distances.needsUpdate = true

  // Filter aggregate at grazing angles instead of sparkling on every distant pixel.
  const pixels = new Uint8Array(512 * 512)
  let seed = 17
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    pixels[i] = seed >>> 24
  }
  const noise = new THREE.DataTexture(pixels, 512, 512, THREE.RedFormat)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.generateMipmaps = true
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.magFilter = THREE.LinearFilter
  noise.needsUpdate = true

  const { asphalt, asphaltNormal, pavers, paversNormal } = world
  asphalt.colorSpace = pavers.colorSpace = THREE.SRGBColorSpace
  for (const map of [asphalt, asphaltNormal, pavers, paversNormal]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.anisotropy = 4
  }
  const previous = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    shader.uniforms.tarMap = { value: asphalt }
    shader.uniforms.tarNormal = { value: asphaltNormal }
    shader.uniforms.settMap = { value: pavers }
    shader.uniforms.settNormal = { value: paversNormal }
    shader.uniforms.turf = { value: turf }
    shader.uniforms.streetDistances = { value: distances }
    shader.uniforms.aggregate = { value: noise }
    shader.uniforms.carPoses = { value: cars }
    shader.uniforms.streetGrid = { value: new THREE.Vector4(x0 - 0.25, z0 - 0.25, cols, rows) }
    shader.vertexShader = 'varying vec2 streetXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetXZ = position.xz;')
    shader.fragmentShader = `
      varying vec2 streetXZ;
      uniform sampler2D streetDistances;
      uniform sampler2D aggregate, turf;
      uniform sampler2D tarMap, tarNormal, settMap, settNormal;
      uniform vec4 streetGrid, carPoses[${cars.length}];
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec4 sampleGrid = texture2D(streetDistances, (streetXZ - streetGrid.xy) / streetGrid.zw);
      vec4 d = sampleGrid * 12.75 - 4.;
      float wall = sampleGrid.g * 255. / 16.;
      float aa = clamp(.5 * fwidth(d.r), .015, .45);
      float footprint = length(fwidth(streetXZ));
      vec3 ground = diffuseColor.rgb;
      // Replace the photographed crown shadows on the planted church bank.
      vec2 bank = (streetXZ - vec2(15.,-20.)) / vec2(7.6,10.);
      float lawn = 1. - smoothstep(.86,1.15,length(bank));
      vec2 dx = dFdx(streetXZ), dy = dFdy(streetXZ);
      // Tangent of the road boundary in plan, independent of the camera.
      vec2 tangent = dy * dFdx(d.r) - dx * dFdy(d.r);
      vec2 p = streetXZ;
      float pit = min(distance(p,vec2(11.6,-35.1))-.68,distance(p,vec2(-7.7,-26.1))-.46);
      float soil = 0., blade = 0., clump = 0.;
      if (lawn > 0. || pit < .1) {
        blade = textureGrad(turf,p/2.7,dx/2.7,dy/2.7).r;
        clump = textureGrad(turf,p.yx/37.,dx.yx/37.,dy.yx/37.).r - .5;
        float dry = textureGrad(turf,p/154.,dx/154.,dy/154.).r - .5;
        float edge = min(p.y + 21.43 + .362*p.x, 26.15 - p.x + .26*p.y);
        float worn = 1. - smoothstep(.0,.32,edge + .2*clump + .08*dry);
        vec3 sod = mix(vec3(.065,.112,.026),vec3(.152,.174,.053),clamp(.42 + 1.7*dry + clump,0.,1.));
        sod *= .32 + 1.55*blade + .55*clump;
        sod = mix(sod,vec3(.098,.067,.034)*(.55+blade),.68*worn);
        ground = mix(ground,sod,lawn);
        soil = 1. - smoothstep(-.04,.025,pit + .07*clump + .045*blade);
      }
      ground = mix(ground, vec3(.27,.22,.135), 1. - smoothstep(-aa,aa,d.b));
      ground = mix(ground, vec3(.28,.255,.22), 1. - smoothstep(-aa,aa,d.a));

      // Only bridge short gaps between a road edge and a facade. Leave open verges alone.
      float village = 1. - smoothstep(12.,14.,wall);
      float apron = clamp(7.5 - wall * .7, 1.65, 5.);
      float verge = village * (1. - smoothstep(apron-aa,apron+aa,d.r));
      float road = 1. - smoothstep(-aa,aa,d.r);
      // DOP20: the living street west of Birkenfelder is pale stone, not tar.
      mat2 axes = mat2(-.946,.324,.324,.946);
      vec2 plaza = axes * (streetXZ - vec2(22.098,-33.557));
      // Follow the bend from Hauptstraße 6 up to the church junction. The road union
      // still defines both edges, including the service entrance on the south side.
      float centre = min(84.2 + .19*min(p.x+43.,0.), min(84.2-.29*(p.x+37.),62.-.86*p.x));
      float haupt = smoothstep(-88.,-77.,p.x) * (1.-smoothstep(9.,16.,p.x))
                  * (1.-smoothstep(7.,10.,abs(p.y-centre)));
      float along = p.x + .31*max(0.,p.x+21.);
      float outskirts = smoothstep(67.,74.,length(p)) * (1.-haupt);
      // On open frontages the 40 cm aerial image includes house shadows and
      // blurred grass banks. Use its hue to retain the lawn/driveway split,
      // with fresh close-up texture underneath the footway's outer edge.
      if (outskirts > 0. && d.r > 0.) {
        float reach = outskirts * (1.-smoothstep(5.,8.,d.r));
        float turfSample = textureGrad(turf,p/2.7,dx/2.7,dy/2.7).r;
        float mottling = textureGrad(turf,p.yx/71.,dx.yx/71.,dy.yx/71.).r - .5;
        float grit = textureGrad(aggregate,p/13.,dx/13.,dy/13.).r - .5;
        float greenery = ground.g - ground.r + .012*mottling;
        float grass = smoothstep(.001,.028,greenery);
        vec3 yard = mix(ground,vec3(.18,.162,.135),.67) * (.93 + .62*grit + .26*mottling);
        vec3 turfColour = mix(vec3(.061,.098,.026),vec3(.146,.159,.05),clamp(.48+1.6*mottling,0.,1.));
        turfColour *= .26 + 1.64*turfSample + .27*grit;
        ground = mix(ground,mix(yard,turfColour,grass),reach);
        // Let grass encroach on the paving beyond the public footway.
        float edgeNoise = .24*mottling + .10*grit;
        verge *= 1. - reach * grass * smoothstep(1.38,1.79,d.r + edgeNoise);
        verge *= mix(1.,1.-smoothstep(apron-.43,apron+.15,d.r+edgeNoise),reach);
      }
      vec2 relief = vec2(0.);
      float polish = 0.;
      if (road + verge > 0.) {
        float chip = textureGrad(aggregate,p/5.1,dx/5.1,dy/5.1).r - .5;
        float sand = textureGrad(aggregate,p/18.,dx/18.,dy/18.).r - .5;
        float stain = textureGrad(aggregate,p/210.,dx/210.,dy/210.).r - .5;
        float repair = textureGrad(aggregate,p/1240.,dx/1240.,dy/1240.).r - .5;
        float fleck = textureGrad(aggregate,p/62.,dx/62.,dy/62.).r - .5;
        float wear = .76*chip + .35*sand + .24*fleck + .29*stain + .22*repair;
        float edge = d.r + .055*stain + .024*sand;
        float track = smoothstep(.12,.48,abs(edge + 1.42));
        vec2 tarUV = p/4.04 + vec2(repair,stain)*.11;
        vec3 tar = textureGrad(tarMap,tarUV,dx/4.04,dy/4.04).rgb;
        tar *= vec3(.38,.42,.46) * (.89 + wear*.52 + .11*track);
        float silt = (1. - smoothstep(.12,.78,abs(edge+.09) + .21*fleck))
                   * smoothstep(-.31,.32,stain + repair + .36*sand);
        tar *= 1. - .13 * smoothstep(.12,.24,repair + .15*stain + .06*sand);
        tar = mix(tar, vec3(.074,.061,.044), .53*silt);

        float square = smoothstep(2.55,2.68,plaza.x) * (1. - smoothstep(54.,54.2,plaza.x))
                     * (1. - smoothstep(5.,7.,abs(plaza.y)));
        // Neutralise the brown scan to match the pale local stone. Keep its joint relief.
        // Lay the roadway across the direction of travel, separately from the pavement.
        mat2 courses = d.r < 0. ? mat2(axes[0].yx,axes[1].yx) : axes;
        vec2 uv = courses*p/2. + .012*vec2(stain,repair);
        vec2 sx = courses*dx/2., sy = courses*dy/2.;
        // Lay the blocks in straight runs. Using distance to the kerb for UVs
        // would stretch the courses where the service entrance meets the bend.
        if (haupt > 0.) {
          courses = p.x < -38.6 ? mat2(.99,-.14,.14,.99) :
                    p.x < -17.6 ? mat2(.956,.293,-.293,.956) : mat2(.756,.655,-.655,.756);
          vec2 scale = vec2(.52,.84);
          uv = (courses*p)*scale + .007*vec2(stain,fleck);
          uv.x += .05*mod(floor(uv.y*10.),2.);
          sx = (courses*dx)*scale;
          sy = (courses*dy)*scale;
        } else if (outskirts > .5 && d.r > 0.) {
          // Lay staggered narrow blocks on the public walk. Private paving
          // behind its border keeps the larger, square module.
          if (d.r < 1.29) {
            courses = abs(tangent.x) > abs(tangent.y) ? mat2(.97,.243,-.243,.97) : mat2(.31,-.95,.95,.31);
            vec2 scale = vec2(.5,.8);
            uv = (courses*p)*scale + .012*vec2(stain,fleck);
            uv.x += .05*mod(floor(uv.y*10.),2.);
            sx = (courses*dx)*scale;
            sy = (courses*dy)*scale;
          }
        }
        vec3 scan = textureGrad(settMap,uv,sx,sy).rgb;
        vec3 cobble = scan * vec3(1.43,1.91,2.48);
        cobble *= 1. + wear*.79;
        cobble *= .66 + .34*smoothstep(.0,.7,wall);
        cobble *= 1. - .31*silt - .07*smoothstep(.55,1.2,-edge)*track;
        float sidewalk = smoothstep(.25-aa,.25+aa,d.r);
        vec3 stone = mix(vec3(.34,.32,.29),cobble,sidewalk);
        stone = mix(vec3(.095,.09,.085),stone,smoothstep(.095-aa,.095+aa,d.r));
        vec3 asphalt = mix(tar, cobble * .89, square);
        vec2 tarSlope = textureGrad(tarNormal,tarUV,dx/4.04,dy/4.04).rg * 2. - 1.;
        vec2 settSlope = transpose(courses) * (textureGrad(settNormal,uv,sx,sy).rg * 2. - 1.);
        relief = mix(settSlope*sidewalk*verge, mix(tarSlope,settSlope,square), road);
        if (haupt > 0.) {
          // Small reddish blocks along the kerb give way to paler private driveways.
          float brick = (1.-smoothstep(1.42-aa,1.42+aa,d.r)) * (1.-smoothstep(-8.,5.,p.x));
          vec3 block = scan * mix(vec3(1.08,1.33,1.66),vec3(.91,.81,.79),brick);
          block *= (.91 + .53*wear - .25*silt) * (.72 + .28*smoothstep(0.,.6,wall));
          stone = mix(stone,block,haupt);

          // Three narrow grey courses run into the kerb. Break joints between rows.
          float cross = (d.r+.36+.014*fleck)/.12;
          vec2 joint = abs(fract(vec2(along*5.4 + floor(cross)*.5,cross))-.5);
          float seam = smoothstep(.422,.5,max(joint.x,joint.y)) * (1.-smoothstep(.025,.13,footprint));
          vec3 granite = vec3(.165,.163,.149)*(.93 + .62*wear - .32*seam - .22*silt);
          float gutter = smoothstep(-.36-aa,-.36+aa,edge);
          // A saw-cut trench follows the straight run west of the service entrance.
          vec3 binder = mix(tar,vec3(.071,.072,.07),.54) * (.73 + .30*wear);
          vec2 cut = mat2(.964,.265,-.265,.964)*(p-vec2(-29.7,83.35));
          float ragged = .055*fleck + .024*sand + .038*stain;
          float trench = max(abs(cut.x+1.)-3.5,abs(cut.y+2.09)-.36) + ragged;
          // The older lateral ends at a small valve in a weathered surround.
          float spur = max(abs(cut.x)-.25,abs(cut.y+1.06)-.67) + ragged;
          float box = max(abs(cut.x)-.49,abs(cut.y)-.39) + .65*ragged;
          float blur = clamp(.36*footprint,.006,.18);
          binder *= 1. + (.105+.16*stain)*(1.-smoothstep(-blur,blur,spur));
          binder *= 1. - (.19+.13*repair)*(1.-smoothstep(-blur,blur,trench));
          float cap = smoothstep(.075-blur,.075+blur,length(cut));
          binder = mix(vec3(.097,.095,.089)*(.9+wear)*(.3+.7*cap),binder,smoothstep(-blur,blur,box));
          // Broken bitumen seal, fading once the joint falls below a pixel.
          float jointDist = min(abs(trench),min(abs(box),abs(spur)));
          float seal = 1.-smoothstep(.008,.032+blur,jointDist);
          binder *= 1. - seal*(.38+.44*fleck+.32*stain)*(.026/(.026+blur));
          asphalt = mix(asphalt,mix(binder,granite,gutter),haupt);
          relief *= 1. - haupt*(.4 + .38*gutter);
        }
        // Tyres polish a pair of diffuse paths roughly 1.5 m apart. Measure
        // from the road union so the bands bend with the street, then break
        // them up as cars wander across the lane and turn at junctions.
        float offset = edge + .14*repair + .06*stain;
        float wheel = min(abs(offset+.79),abs(offset+2.29));
        float swept = (1.-smoothstep(.05,.42,wheel)) * (.67+.5*repair+.21*stain);
        float binderMask = (1.-square) * (1.-haupt);
        asphalt *= 1. - .18*swept + .13*repair;
        polish = road * swept;

        // Intermittent shoulder resurfacing with tar along the saw cut.
        // Fine aggregate chips the boundary. Fade narrow seams at a distance.
        float section = textureGrad(aggregate,p/3120.,dx/3120.,dy/3120.).r - .5;
        float boundary = max(abs(edge+.94+.1*section)-.5, (.18-section)*6.);
        boundary += .04*stain + .021*fleck + .014*sand;
        float blur = clamp(.4*footprint,.006,.22);
        float fill = 1.-smoothstep(-blur,blur,boundary);
        float seal = (1.-smoothstep(.007,.013+blur,abs(boundary))) * min(1.,.017/blur);
        // Sparse frost fractures follow larger fluctuations in the substrate.
        float fault = abs(repair+.14*stain+.044*fleck+.02*sand);
        float fissure = (1.-smoothstep(.001,.006+.35*blur,fault))
                      * smoothstep(.01,.27,-section+.19*stain) * min(1.,.009/blur);
        asphalt *= 1. - binderMask * (.24*fill + max(.46*seal,.56*fissure));
        polish += road * binderMask * (.36*fill + seal);

        // Warm grit and leaf litter collect outside the swept tyre paths.
        float debris = smoothstep(-.44,-.06,edge+.22*fleck+.15*sand)
                     * smoothstep(.02,.4,stain+.55*repair+chip);
        asphalt = mix(asphalt,vec3(.104,.069,.032)*max(.12,.77+wear),.66*debris);
        // Outside the detailed centre, replace the flat pale edge with a
        // weathered concrete kerb, two staggered granite courses and a tar seal.
        // The channel is painted on the same triangles as the road so it
        // stays flush on steep, uneven grades and continues round side turns.
        float approach = outskirts * village * (1.-square);
        if (approach > 0.) {
          float station = abs(tangent.x) > abs(tangent.y) ? p.x : p.y;
          float join = d.r + .012*fleck + .009*sand;
          float across = (join + .32) / .16;
          vec2 cell = vec2(station*4.4 + .5*floor(across),across);
          vec2 toJoint = abs(fract(cell)-.5);
          float seam = smoothstep(.405,.495,max(toJoint.x,toJoint.y)) * (1.-smoothstep(.025,.16,footprint));
          float tint = fract(dot(floor(cell),vec2(.618,.317))) - .5;
          float dirty = clamp(silt+.46*debris,0.,1.);
          vec3 channel = vec3(.145,.141,.129) * (.93 + .65*wear + .25*tint - .32*dirty);
          channel *= (1.-.52*seam) * (.49+.51*smoothstep(.0,.13,-join));
          float lip = smoothstep(-.32-aa,-.32+aa,join);
          float caulk = (1.-smoothstep(.005,.027+aa,abs(join+.32))) * min(1.,.026/aa);
          vec3 binder = mix(asphalt,vec3(.062,.066,.071),.23) * (.83 + .1*section + .09*stain + .10*fleck);
          asphalt = mix(asphalt,mix(binder,channel,lip) * (1.-.56*caulk),approach);
          relief *= 1. - .67*approach*lip;

          // Narrow paved footway, with an older border course and a darker
          // line of dirt where the stones meet the raised lip. Leave the
          // original scan visible on private aprons beyond the footway.
          float path = 1.-smoothstep(1.37-aa,1.37+aa,join);
          float border = 1.-smoothstep(.08-aa,.08+aa,abs(join-1.29));
          float bond = abs(fract(station + .017*sand) - .5);
          float joint = smoothstep(.474,.5,bond) * (1.-smoothstep(.02,.13,footprint));
          vec3 curb = vec3(.194,.183,.165)*(.91+.71*wear-.28*dirty-.46*joint);
          curb *= .43+.57*smoothstep(.0,.075,join);
          vec3 walk = cobble * mix(vec3(.91,.87,.82),vec3(.81,.72,.61),path);
          walk *= 1. + .17*section - .26*border - .46*(1.-smoothstep(.0,.095,abs(join-.19)));
          float moss = (1.-smoothstep(.05,.46,wall+.33*fleck+.16*sand))
                     * smoothstep(-.26,.32,stain + repair + .86*chip);
          walk = mix(walk,vec3(.054,.061,.018)*(.74+wear),.85*moss);
          stone = mix(stone,mix(curb,walk,smoothstep(.19-aa,.19+aa,join)),approach);
        }
        // Flush iron cover with a stone collar, recessed rings and a diamond tread.
        vec2 lid = plaza - vec2(4.85,-.54);
        float r = length(lid);
        float filterWidth = clamp(footprint*.35,.003,.05);
        float rimGap = smoothstep(.008,.022,abs(r-.302));
        vec2 tread = fract(vec2(lid.x+lid.y,lid.x-lid.y)*16.) - .5;
        float stud = smoothstep(.22,.4,max(abs(tread.x),abs(tread.y)));
        float visible = 1. - smoothstep(.015,.06,footprint);
        vec3 iron = vec3(.078,.068,.058) * (.64 + .38*stud*visible + wear + .22*rimGap);
        iron *= .45 + .55*smoothstep(.002,.012,abs(r-.254));
        vec3 cover = mix(iron, vec3(.195,.182,.156)*(.9+wear), smoothstep(.32,.335,r));
        float outside = smoothstep(.37-filterWidth,.37+filterWidth,r);
        relief *= outside;
        ground = mix(ground, stone, verge);
        ground = mix(ground, mix(cover, asphalt, outside), road);
      }
      diffuseColor.rgb = mix(ground,vec3(.105,.068,.037)*(.19+1.4*blade+.45*clump),soil);
      relief *= 1. - soil;
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor -= .23 * polish;
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal + mat3(viewMatrix) * vec3(relief.x,0.,relief.y) * .78);
    `).replace('#include <aomap_fragment>', `
      #include <aomap_fragment>
      // Walls screen the diffuse sky. Keep direct sun separate so lit paving stays bright.
      reflectedLight.indirectDiffuse *= .42 + .58 * smoothstep(0., 4.5, wall);
      // Project ambient shade onto the actual paving, including its crossfall.
      for (int i = 0; i < ${cars.length}; i++) {
        vec4 carPose = carPoses[i];
        vec2 delta = streetXZ - carPose.xy;
        if (dot(carPose.zw,carPose.zw) > .5 && dot(delta,delta) < 9.) {
          vec2 local = mat2(carPose.z,-carPose.w,carPose.w,carPose.z) * delta;
          vec2 q = abs(local - vec2(0.,i == 0 ? .1 : 0.));
          float chassis = length(max(q - vec2(.62,1.66),0.));
          float tyre = length((q - vec2(.79,1.3))*vec2(1.25,1.));
          reflectedLight.indirectDiffuse *= (.22 + .78*smoothstep(.0,.67,chassis)) * (.08 + .92*smoothstep(.09,.38,tyre));
        }
      }
    `)
  }
  return streetEdges(world, data, noise, insets)
}

function streetEdges({ roads, field }: World, data: Uint8Array, noise: THREE.DataTexture, insets: Map<number[], number>) {
  const ground = terrainMesh(field)
  const { x0, z0, cols } = field.info
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = []
  const color = new THREE.Color()
  for (const road of roads) {
    if (!['residential', 'living_street', 'secondary'].includes(road.highway)) continue
    const p = road.points
    for (const side of [-1, 1]) {
      let nextDrain = side > 0 ? 6 : 14
      for (let i = 1; i < p.length; i++) {
        const [ax, , az] = p[i - 1], [bx, , bz] = p[i]
        const haupt = road.name === 'Hauptstraße' && ax >= -82 && ax < 10
        const outer = !haupt && Math.hypot(ax, az) > 70
        if (outer && road.name !== 'Birkenfelder Straße' && road.name !== 'Würzburger Straße') continue
        const length = Math.hypot(bx - ax, bz - az)
        // On the approaches use a simpler kerb profile and paint the gutter
        // directly on the terrain. Combine stones in pairs beyond the village core.
        const n = outer && Math.hypot(ax, az) > 150 ? 1 : Math.ceil(length)
        const a = p[Math.max(0, i - 2)], b = p[Math.min(p.length - 1, i + 1)]
        const na = new THREE.Vector2(a[2] - bz, bx - a[0]).normalize().multiplyScalar(side)
        const nb = new THREE.Vector2(az - b[2], b[0] - ax).normalize().multiplyScalar(side)
        const ra = road.width / 2 - (side > 0 ? insets.get(p[i - 1]) ?? 0 : 0)
        const rb = road.width / 2 - (side > 0 ? insets.get(p[i]) ?? 0 : 0)
        for (let j = 0; j < n; j++) {
          const span = length / n
          nextDrain -= span
          // Test the outer lip against the same union as the shader. Leave side roads open.
          const clear = [-1, 0, .5, 1, 2].map(part => {
            const t = (j + part) / n
            const lip = ra + (rb - ra) * t + .48
            const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * lip
            const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * lip
            const k = 4 * (Math.round((z - z0) * 2) * cols * 2 + Math.round((x - x0) * 2))
            return data[k] >= 82 && data[k + 1] <= 192 && data[k + 3] >= 85
          })
          if (!clear[1] || !clear[2] || !clear[3]) continue
          const drain = nextDrain <= 0 && span > .65
          if (drain) nextDrain = 24
          const variation = Math.sin(i * 67 + side * 37 + j * 7.8)
          const rise = (haupt || road.highway === 'living_street' ? .046 : .102) + .004 * variation
          // Each section follows the actual rendered triangle, including crossfall.
          const strip = (from: number, to: number, profile: number[][], finish: number) => {
            const start = positions.length / 3
            for (const s of [from, to]) {
              const t = (j + s / span) / n
              const ramp = (clear[0] ? 1 : s / span) * (clear[4] ? 1 : 1 - s / span)
              for (const [offset, lift, tone] of profile) {
                const radius = ra + (rb - ra) * t + offset
                const x = ax + (bx - ax) * t + (na.x + (nb.x - na.x) * t) * radius
                const z = az + (bz - az) * t + (na.y + (nb.y - na.y) * t) * radius
                positions.push(x, meshHeight(ground, field, x, z) + (offset > 0 ? lift * ramp : lift), z)
                color.setHex(finish).multiplyScalar(tone * (1 + .13 * variation))
                colors.push(color.r, color.g, color.b)
                uv.push(drain ? -s : s, offset) // negative along-strip UV marks a drain bay
              }
            }
            for (let k = 1; k < profile.length; k++) {
              const u = start + k, v = u + profile.length
              indices.push(u - 1, u, v, u - 1, v, v - 1)
            }
          }
          if (outer) {
            strip(.004, span - .004, [
              [0, -.01, .22], [.014, rise, .81], [.16, rise, 1], [.22, -.01, .32]
            ], 0x918b7f)
          } else strip(.005, span - .005, [
            [0, -.015, .22], [.008, rise - .018, .56], [.027, rise, 1.15],
            [.158, rise, 1], [.18, rise - .012, .7], [.19, -.01, .38]
          ], haupt ? 0x858279 : 0x99968c)
          if (drain) {
            // Keep ribs and slots on one surface so they cannot clip through each other on slopes.
            strip(0, span, [[-.35,.016,.8],[-.32,.016,.9],[-.31,.013,1],[-.04,.013,1],[-.03,.016,1],[0,.016,.9]], 0x594f45)
          } else if (!haupt && !outer) {
            // Two courses of darker granite form the shallow drainage channel.
            strip(0, span, [
              [-.33,.005,.65],[-.18,.012,.91],[-.17,.004,.44],[-.16,.012,.85],[0,.006,.52]
            ], 0x989284)
          }
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, map: noise })
  mat.onBeforeCompile = shader => {
    // Use continuous world coordinates for grime rather than restarting at each kerbstone.
    shader.vertexShader = 'varying vec2 kerbXZ;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nkerbXZ = position.xz;')
    shader.fragmentShader = 'varying vec2 kerbXZ;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      float size = length(fwidth(vMapUv));
      float grit = texture2D(map,kerbXZ/7.).r - .5;
      float stain = texture2D(map,kerbXZ/210.).r - .5;
      float silt = smoothstep(-.2,.42,stain + texture2D(map,kerbXZ/62.).r - .5 + grit*.4);
      float joint = abs(fract(vMapUv.x*4.5 + step(-.17,vMapUv.y)*.5 + .08*grit) - .5);
      float shade = smoothstep(.43,.5,joint) * (1. - smoothstep(.01,.08,size));
      diffuseColor.rgb *= 1. + .62*grit + .26*stain;
      diffuseColor.rgb *= mix(vec3(1.),vec3(.73,.70,.58),silt);
      if (vMapUv.x >= 0. && vMapUv.y < 0.) diffuseColor.rgb *= 1. - .32*shade;
      if (vMapUv.x < 0. && vMapUv.y < -.04 && vMapUv.y > -.31) {
        float slot = smoothstep(.17,.26,abs(fract(vMapUv.x*16.)-.5));
        diffuseColor.rgb *= mix(1.,.09,slot);
      }
    `)
  }
  const edges = new THREE.Mesh(geo, mat)
  edges.receiveShadow = true
  edges.name = 'kerbs and drainage'
  return edges
}
