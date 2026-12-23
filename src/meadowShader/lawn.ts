// Planar sampling for level ground. Blend in vertical projections on banks,
// using the same metres per repeat and unwrapped screen derivatives.
export const lawnFrame = `
  float elevation = cameraPosition.y - dot(viewMatrix[1].xyz,vViewPosition);
  vec2 rise = vec2(dFdx(elevation),dFdy(elevation));
`

export const lawnFinish = `
  float distanceM = length(vViewPosition);
  float cover = smoothstep(.52,.85,grass) * smoothstep(.56,.85,d.b)
              * smoothstep(1.38,1.58,d.r);
  // Use the nearby wall distance on the steep, shadowed Dorfplatz bank
  // where the aerial blends the gable of 434062 into the ground.
  vec2 bankEdge = abs(p-vec2(-33.5,-116.5)) - vec2(12.,9.);
  float dorfBank = 1.-smoothstep(0.,2.5,max(bankEdge.x,bankEdge.y));
  float bankGrass = smoothstep(.56,.85,d.b) * smoothstep(1.38,1.58,d.r)
                  * smoothstep(.12,.52,d.a) * (1.-access) * smoothstep(1.1,4.9,wall);
  float upBank = abs(dot(normalize(vNormal),viewMatrix[1].xyz));
  float flatCover = cover * smoothstep(2.5,4.,wall);
  cover = mix(cover,mix(bankGrass,flatCover,smoothstep(.86,.98,upBank)),dorfBank);
  if (cover > 0. && distanceM < 110.) {
    vec3 n = abs(normalize(vNormal) * mat3(viewMatrix));
    vec3 weights = n*n;
    weights *= weights;
    weights /= dot(weights,vec3(1.));
    float grain = turfSample;
    if (weights.y < .995) {
      float east = textureGrad(turf,vec2(p.y,elevation)/2.7,
                               vec2(dx.y,rise.x)/2.7,vec2(dy.y,rise.y)/2.7).r;
      float south = textureGrad(turf,vec2(p.x,elevation)/2.7,
                                vec2(dx.x,rise.x)/2.7,vec2(dy.x,rise.y)/2.7).r;
      grain = dot(weights,vec3(east,turfSample,south));
    }
    // A pair of opposing 90 cm passes. Bend the runs slowly, and stop
    // mowing on banks and where a pixel spans much of a pass.
    float across = dot(p,vec2(.946,-.324));
    float bend = .24*sin(.14*p.y+.055*p.x);
    float cut = sin(3.49066*(across+bend)) * smoothstep(.88,.99,n.y)
              * (1.-smoothstep(.24,.85,footprint));
    float close = 1.-smoothstep(.035,.18,footprint);
    float textureLight = .94*(grain-.5) + .42*grit + .23*signedEdge;
    textureLight += weights.y*close*(1.14*strand + .72*fine*(shoots.g-.36));
    vec3 leaf = mix(vec3(.052,.098,.027),vec3(.195,.174,.064),
                    clamp(.14+.49*dry+.54*clods+.39*mottling,0.,1.));
    // Keep the darker roadside turf palette at the walk. A pale
    // building or parked car in the aerial is a poor dryness cue here.
    vec3 vergeLeaf = mix(vec3(.048,.085,.023),vec3(.113,.134,.039),
                         clamp(.45+1.25*mottling+.4*clods,0.,1.));
    leaf = mix(vergeLeaf,leaf,meadow);
    leaf *= max(.24,1.+textureLight+.076*cut);
    // Keep baked roof highlights out of grass at driving distances, then
    // return to the registered aerial at the survey rim and in the distance.
    float strength = cover * (outskirts + innerYard) * inland * (1.-smoothstep(60.,110.,distanceM));
    ground = mix(ground,leaf,strength);
    relief = mix(relief,close*weights.y*((blades.ba-.5)+.66*fine*(shoots.ab-.5)),strength);
  }
`
