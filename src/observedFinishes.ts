import * as THREE from 'three'
import type { World } from './scene.ts'

// Hand-selected sRGB swatches interpreting survey descriptions. They are
// not measured RGB samples. Restrict each finish to its recorded wall.
// Source keys below resolve to author, URL, date and licence in
// data/survey/evidence*.json. See data/survey/README.md.
// Commons: Tilman2007, CC BY-SA 3.0/4.0. Mapillary: ramap, zoegglmeyr1,
// bufonto and Planungsgesellschaft_RV-K, CC BY-SA 4.0. No image pixels.
export const finishStyle = {
  Plain: 1, Roller: 2, Lower: 3, Closed: 4, Partial: 5, Stone: 6,
  RedStone: 7, DarkFrame: 8, BrownFrame: 9, Brick: 10
} as const
const s = finishStyle
// Survey façade, original slice index (-1 if absent), start and end (x,z), render,
// plinth (zero retains inferred stone), style, roof tint, low confidence.
type Finish = [string,number,number,number,number,number,number,number,number,number,boolean]
// Use medium evidence in preference to conflicting low-confidence claims.
// A roof observation belongs to the whole building, listed once per ID.
export const observed: Finish[] = [
  ['DEBY_LOD2_107690637-0',888,-292.55,-129.53,-290.97,-119.31,0xf7f5ef,0,s.DarkFrame,0x575452,false], // res-map-290256726129833
  ['DEBY_LOD2_108202199-0',923,-126.93,-63.64,-130.17,-74.12,0xf4f2eb,0xbdbbb4,s.Plain,0,false], // res-map-277118160762975
  ['DEBY_LOD2_108202199-7',923,-118.76,-65.83,-126.93,-63.64,0xf4f2eb,0xb49465,s.Plain,0,false], // res-map-277118160762975
  ['DEBY_LOD2_21551170-0',827,-210.74,-123.18,-212.72,-131.09,0xf4f2ea,0,s.Plain,0x873b2c,false], // res-map-191735459478155 + res-map-789454691939667
  ['DEBY_LOD2_21551170-3',827,-201.08,-125.59,-210.74,-123.18,0xf4f2ea,0,s.Partial,0,false], // res-map-789454691939667
  ['DEBY_LOD2_428462-3',-1,-972.925,757.947,-971.434,746.256,0xf6f5f0,0,s.Plain,0x575452,false], // mly-main-678389616573346
  ['DEBY_LOD2_428500-18',2,-284.076,103.334,-289.705,105.119,0xc5d7b0,0,s.Plain,0x7f4030,false], // mly-main-3914430055339817
  ['DEBY_LOD2_428500-2',2,-289.108,107.055,-295.663,109.2,0xc5d7b0,0,s.Plain,0,false], // mly-main-3914430055339817
  ['DEBY_LOD2_428502-4',4,-262.178,128.809,-266.78,115.749,0xebce88,0,s.Brick,0xa4492b,false], // mly-main-318270953238145
  ['DEBY_LOD2_428503-2',5,-284.59,153.104,-287.616,139.188,0xf5f5ee,0,s.Plain,0x873b2c,false], // mly-main-340992344340835
  ['DEBY_LOD2_428505-4',7,-274.43,-128.571,-276.532,-138.369,0xf0d997,0,s.Plain,0x7f4030,false], // res-map-290256726129833
  ['DEBY_LOD2_428507-2',9,-317.27,-204.45,-327.99,-203.73,0xcd8979,0,s.DarkFrame,0,false], // res-map-508476716971434
  ['DEBY_LOD2_428508-0',10,-306.088,-200.378,-308.145,-208.797,0xf4f3ed,0,s.Lower,0xa4492b,false], // res-map-4259051790799467
  ['DEBY_LOD2_428509-0',11,-271.174,-200.13,-274.392,-210.352,0xf4d98d,0,s.Partial,0,false], // res-map-527949708577974
  ['DEBY_LOD2_428509-6',11,-261.91,-203.06,-271.174,-200.13,0xf2dc96,0,s.Plain,0,false], // res-map-383486726331218
  ['DEBY_LOD2_428535-4',14,-288.52,-80.27,-277.67,-82.23,0xf5f3ef,0,s.Plain,0x7f4030,false], // res-map-214364260309724
  ['DEBY_LOD2_428535-6',14,-277.67,-82.23,-276,-72.8,0xf5f3ef,0,s.Plain,0,false], // res-map-214364260309724
  ['DEBY_LOD2_428536-6',15,-299.039,-155.33,-296.432,-143.124,0xd8d3c8,0,s.Plain,0x7f4030,false], // res-map-4080392258703274
  ['DEBY_LOD2_428544-8',21,-269.727,-45.128,-267.931,-37.019,0xf4f3ec,0,s.Plain,0,false], // res-map-1998528083637426
  ['DEBY_LOD2_428545-3',22,-271.406,-17.998,-259.531,-20.141,0xf4e0a6,0x999896,s.Roller,0x714b39,false], // res-map-517098523059283
  ['DEBY_LOD2_428545-4',22,-259.531,-20.141,-257.694,-9.775,0xf4e0a6,0x999896,s.Lower,0,false], // res-map-318705469648854
  ['DEBY_LOD2_428564-10',31,-333.524,118.397,-330.476,126.297,0xf4f4ee,0,s.Plain,0x873b2c,false], // mly-main-485852752644472
  ['DEBY_LOD2_428760-4',101,-329.681,127.165,-328.639,134.674,0xf4e2aa,0,s.Plain,0,false], // mly-main-308936574135989
  ['DEBY_LOD2_433882-6',142,-210.42,81.541,-211.413,71.942,0xefece2,0,s.Plain,0x533830,false], // res-map-1830346330465611 + res-map-222549126064615
  ['DEBY_LOD2_433882-9',142,-211.413,71.942,-200.238,70.802,0xeeeade,0x614434,s.Plain,0,false], // res-map-221474966184564
  ['DEBY_LOD2_433883-5',143,-200.238,70.802,-192.146,70.585,0xf3efe3,0,s.BrownFrame,0,false], // mly-main-2543772375977555
  ['DEBY_LOD2_433884-5',144,-188.057,77.791,-179.604,77.1,0xefdcb9,0,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_433885-3',145,-172.399,75.469,-163.884,74.578,0xefc4b8,0xb4a590,s.Stone,0xa4492b,false], // mly-main-1556621439031467
  ['DEBY_LOD2_433890-3',150,-116.361,70.014,-109.497,71.44,0x94a9bb,0,s.Plain,0,false], // mly-main-776420043008865
  ['DEBY_LOD2_433893-7',152,-76.391,79.921,-69.334,82.118,0xe2cfb1,0x896448,s.Plain,0,true], // mly-main-2975563092724052
  ['DEBY_LOD2_433895-7',154,-65.633,83.13,-61.578,84.257,0xc9cccb,0,s.Plain,0,true], // mly-main-2975563092724052
  ['DEBY_LOD2_433897-0',156,-30.77,91.26,-20.66,90.76,0xf2c8bc,0,s.Plain,0xa4492b,false], // mly-main-2975563092724052
  ['DEBY_LOD2_433898-1',157,-14.086,88.732,-16.062,79.87,0xeedcbd,0x918f8e,s.Roller,0,false], // mly-main-588408399219607
  ['DEBY_LOD2_433899-2',158,-34.281,62.158,-41.526,63.81,0xb7d9bb,0,s.Plain,0,false], // mly-main-374337917256474
  ['DEBY_LOD2_433900-1',159,-29.317,76.297,-33.308,64.988,0xc3d8e6,0x999693,s.Partial,0,false], // mly-main-374337917256474
  ['DEBY_LOD2_433900-5',159,-24.824,62.069,-20.855,73.3,0x89add4,0x647fa5,s.Plain,0,false], // mly-main-224352002391231
  ['DEBY_LOD2_433900-6',159,-20.855,73.3,-29.317,76.297,0x87aadb,0x637da3,s.Roller,0,false], // mly-main-372766650779943
  ['DEBY_LOD2_433901-8',160,-56.323,77.146,-62.577,76.817,0xc3d8e6,0x955440,s.Plain,0,true], // mly-main-489058502340793
  ['DEBY_LOD2_433902-2',161,-62.62,77.729,-70.401,75.472,0xf2dc96,0xc79b70,s.Plain,0,false], // mly-main-2926580970962959
  ['DEBY_LOD2_433903-2',162,-82.896,65.002,-90.694,68.233,0xb4dec8,0x999996,s.Lower,0,false], // mly-main-733708183970392
  ['DEBY_LOD2_433903-3',162,-90.694,68.233,-94.179,59.684,0xbed4ac,0xbcbab5,s.Plain,0,false], // mly-main-776420043008865
  ['DEBY_LOD2_433909-32',167,9.619,56.925,17.73,54.927,0xf3efe5,0,s.RedStone,0,false], // commons-2022-0038
  ['DEBY_LOD2_433911-6',169,29.171,53.696,44.207,53.317,0xe4ebee,0xb3b2b1,s.Plain,0,false], // mly-main-1570634936466498
  ['DEBY_LOD2_433919-5',177,64.734,116.449,64.733,107.709,0xc9b6b0,0,s.Plain,0,false], // mly-main-909775873088479
  ['DEBY_LOD2_433919-6',177,64.733,107.709,77.137,105.543,0xc9b6b0,0,s.Plain,0,false], // mly-main-4331439266973590
  ['DEBY_LOD2_433920-3',178,81.836,104.015,89.468,101.571,0xf6f4f0,0,s.Plain,0,false], // mly-main-4331439266973590
  ['DEBY_LOD2_433921-4',179,96.279,99.517,103.024,97.525,0xeee2c1,0x665950,s.Roller,0,false], // mly-main-149094120519945
  ['DEBY_LOD2_433922-3',180,108.41,95.72,114.77,94.06,0x758eaa,0,s.Plain,0,false], // mly-main-210888030608561
  ['DEBY_LOD2_433922-4',180,114.77,94.06,117.53,104.36,0x7c9fbe,0,s.Plain,0,false], // mly-main-232778501517063
  ['DEBY_LOD2_433924-0',182,53.58,51.4,51.56,41.71,0x98af8e,0,s.Plain,0xa4492b,false], // mly-main-130984092407252 + mly-main-285453056544978
  ['DEBY_LOD2_433925-1',183,65.181,96.42,62.86,87.862,0xc4dbae,0,s.Plain,0,false], // mly-main-296427358767528
  ['DEBY_LOD2_433925-12',183,77.317,93.793,65.181,96.42,0xc4dbae,0,s.Plain,0,false], // mly-main-1989663851200430
  ['DEBY_LOD2_433928-11',186,116.81,85.44,110.76,86.75,0xe39b82,0,s.Roller,0,false], // mly-main-1492898704382464 + mly-main-210888030608561
  ['DEBY_LOD2_433931-0',188,144.244,45.124,142.918,37.466,0xf5f3ee,0,s.Plain,0,false], // mly-main-233141288147997
  ['DEBY_LOD2_433932-8',189,158.064,45.183,165.265,41.286,0xf2e6c5,0,s.Plain,0,false], // mly-main-945463679620808
  ['DEBY_LOD2_433935-3',192,175.579,81.522,171.366,73.228,0xf3cbb1,0,s.Plain,0,false], // mly-main-213632800297118
  ['DEBY_LOD2_433941-1',198,162.614,35.722,155.98,26.825,0xe9b291,0xe4cf98,s.Plain,0,false], // mly-main-746170359385241
  ['DEBY_LOD2_433942-15',199,135.213,10.689,136.05,25.808,0xf3f2ed,0,s.Plain,0,false], // mly-main-538260413853755
  ['DEBY_LOD2_433942-16',199,136.05,25.808,130.031,26.107,0xf4f3ec,0x945b4c,s.Plain,0,false], // mly-main-492238595191190
  ['DEBY_LOD2_433946-4',203,39.271,16.502,37.128,5.189,0xf6f2ec,0xb68958,s.Partial,0,false], // mapillary-1723547694514042
  ['DEBY_LOD2_433947-2',204,59.631,33.945,50.684,36.286,0xeac77f,0xbe8980,s.Plain,0x7f4030,false], // mapillary-297730881835808
  ['DEBY_LOD2_433947-4',204,50.684,36.286,46.845,21.529,0xf5e0a3,0xb28480,s.Plain,0,false], // mapillary-297730881835808
  ['DEBY_LOD2_433948-0',205,12,34.85,9.66,23.59,0xf6df9f,0,s.RedStone,0,false], // commons-2022-0037
  ['DEBY_LOD2_433948-12',205,30.59,14.25,34.02,30.17,0xeadfbe,0xcd9d97,s.Plain,0,false], // mapillary-468627664205987
  ['DEBY_LOD2_433950-0',207,27.883,-21.673,25.996,-31.379,0xdcd5c7,0,s.Plain,0x575452,false], // mapillary-320396643125818 + mapillary-772734070106156
  ['DEBY_LOD2_433951-3',208,40.062,-33.023,51.232,-35.06,0xe7c479,0x928e88,s.Plain,0,false], // mly-main-958489438230156
  ['DEBY_LOD2_433952-0',209,34.953,-0.905,33.446,-10.335,0xf4dad7,0xeddfbd,s.Plain,0x714b39,false], // mapillary-328228938901788 + mapillary-968231523946755
  ['DEBY_LOD2_433954-6',210,81.26,-37.691,91.18,-36.2,0xefece4,0x918b84,s.Lower,0,false], // mly-main-947929375967099
  ['DEBY_LOD2_433954-7',210,91.18,-36.2,91.269,-30.215,0xefebe2,0,s.Plain,0,false], // mly-main-481229859807615
  ['DEBY_LOD2_433956-8',212,132.871,-19.702,133.931,-5.892,0xe6dac6,0,s.Plain,0,false], // mly-main-796007657710224
  ['DEBY_LOD2_433956-9',212,133.931,-5.892,126.517,-5.976,0xefece4,0,s.Plain,0,false], // mly-main-475060677117728
  ['DEBY_LOD2_433959-0',215,138.112,-23.201,130.083,-26.9,0xf4f0e9,0x703934,s.Plain,0x7f4030,false], // mly-main-624860575555439 + mly-main-796007657710224
  ['DEBY_LOD2_433964-5',218,22.264,-38.459,18.781,-49.548,0xf3e6c6,0x9f7167,s.Partial,0,false], // mapillary-810337179607727
  ['DEBY_LOD2_433964-9',218,18.781,-49.548,15.005,-61.918,0xefe2be,0xbf8781,s.Plain,0,false], // mapillary-1406999649658789
  ['DEBY_LOD2_433973-2',227,6.923,-89.626,2.377,-112.596,0xe2e4ae,0x788376,s.Stone,0,false], // mapillary-589827948628100
  ['DEBY_LOD2_433974-7',228,-17.62,-83.129,-4.998,-87.375,0xdaa651,0x6f4835,s.Roller,0,false], // res-map-821611551791073
  ['DEBY_LOD2_433975-10',229,4.444,-60.742,7.543,-50.997,0xf4e7c6,0,s.Partial,0x533830,false], // mapillary-1406999649658789
  ['DEBY_LOD2_433976-10',230,10.939,-37.786,0.256,-35.078,0xf3e6a1,0,s.Plain,0x873b2c,false], // mapillary-153874410049626 + mapillary-972236643543361
  ['DEBY_LOD2_433976-9',230,7.634,-50.721,10.939,-37.786,0xf4e5ac,0,s.Plain,0,false], // mapillary-772734070106156
  ['DEBY_LOD2_433977-16',231,-10.259,-26.655,-23.072,-21.934,0xe8a08c,0xb9ae9d,s.Plain,0x575452,false], // mapillary-1178710605892605
  ['DEBY_LOD2_433978-12',232,-72.386,-59.994,-57.943,-65.171,0xeeece4,0x4f4b4a,s.DarkFrame,0x575452,false], // res-map-936245760261357
  ['DEBY_LOD2_433978-17',232,-57.943,-65.171,-54.718,-56.098,0xf3cbc4,0,s.Plain,0,false], // res-map-172675858194171
  ['DEBY_LOD2_433979-13',233,-102.725,-65.739,-86.336,-69.847,0xa5a39e,0xbdbbb8,s.Plain,0,false], // res-map-1100626890425058
  ['DEBY_LOD2_433979-17',233,-81.317,-70.658,-77.482,-63.82,0xe7e7e2,0,s.Plain,0,false], // res-map-1240031873103712
  ['DEBY_LOD2_433980-0',234,-123.154,-46.645,-127.186,-57.965,0xdad5cc,0xb78353,s.Plain,0,false], // res-map-277118160762975
  ['DEBY_LOD2_433980-3',234,-127.186,-57.965,-117.001,-60.855,0xdad5cc,0xad784d,s.Lower,0,false], // res-map-277118160762975
  ['DEBY_LOD2_433982-12',236,-154.739,-17.088,-163.457,-12.79,0xf2eee4,0xc7ae84,s.Plain,0,false], // res-map-281132023708449
  ['DEBY_LOD2_433983-12',237,-179.22,-43.611,-166.374,-47.238,0xf5e6bf,0x916043,s.Plain,0x7f4030,false], // res-map-1183906382070152 + res-map-872417700011652
  ['DEBY_LOD2_433984-6',238,-177.839,-21.274,-173.463,-9.92,0xf0e4bf,0xd9cdb5,s.Plain,0x353333,false], // res-map-1132874370518383 + res-map-3165472383687346
  ['DEBY_LOD2_433984-7',238,-173.463,-9.92,-180.944,-6.949,0xf6e9bd,0xeae7df,s.Plain,0,false], // res-map-3165472383687346
  ['DEBY_LOD2_433985-6',239,-191.929,-11.028,-188.868,-3.052,0xece9df,0x928d84,s.Plain,0x533830,false], // res-map-3607046012853755
  ['DEBY_LOD2_433985-8',239,-188.868,-3.052,-200.402,1.338,0xece9df,0xa79e8f,s.Partial,0,false], // res-map-319445319782423
  ['DEBY_LOD2_433986-18',240,-202.484,2.04,-221.709,6.681,0xf5e8c8,0xae645a,s.Plain,0,false], // res-map-573249767417717
  ['DEBY_LOD2_433987-8',241,-199.598,8.404,-191.803,6.024,0xf6cfb4,0xa39e92,s.Plain,0x7f4030,false], // res-map-319445319782423
  ['DEBY_LOD2_433990-6',244,-159.795,-8.515,-151.376,-12.541,0xdba453,0,s.Plain,0x575452,false], // res-map-1534462973552387 + res-map-281132023708449
  ['DEBY_LOD2_433995-12',249,-23.04,-11.12,-20.25,-2.03,0xeeeae1,0x787472,s.Plain,0,false], // mapillary-219599239739045
  ['DEBY_LOD2_433996-5',250,-14.072,21.07,-27.056,24.66,0xf3e3b7,0,s.RedStone,0,false], // mapillary-948640995962642
  ['DEBY_LOD2_434002-10',256,-123.052,59.189,-131.669,61.743,0xe9aa98,0,s.Roller,0,true], // mly-main-942906399827389
  ['DEBY_LOD2_434006-22',260,-148.081,62.09,-154.176,62.753,0xbcb9af,0x87817d,s.Plain,0,true], // mly-main-231146238812727
  ['DEBY_LOD2_434007-12',261,-159.37,62.65,-166.611,62.389,0xeac16f,0x805d46,s.Roller,0,false], // mly-main-304956354458465
  ['DEBY_LOD2_434008-12',262,-211.418,34.719,-212.547,21.712,0xeedeb5,0x948e88,s.Plain,0,false], // res-map-821687655437055
  ['DEBY_LOD2_434011-6',265,-211.83,63.235,-226.945,64.01,0x9e503d,0x694d41,s.Brick,0,false], // mly-main-488337742275408
  ['DEBY_LOD2_434012-2',266,-230.729,103.927,-219.822,101.707,0xcccbc7,0,s.Plain,0,false], // res-map-315756056658685
  ['DEBY_LOD2_434013-5',267,-225.638,83.69,-227.244,77.754,0xd8c5a5,0x918373,s.Plain,0x7f4030,true], // mly-main-777723113132986 + res-map-315756056658685
  ['DEBY_LOD2_434013-7',267,-227.244,77.754,-221.727,76.234,0xd3cbbd,0x5d5854,s.Plain,0,false], // res-map-222549126064615
  ['DEBY_LOD2_434017-0',270,117.49,96.47,125.29,94.76,0x973f32,0,s.Plain,0,false], // mly-main-905962783297645
  ['DEBY_LOD2_434018-2',271,134.771,89.977,145.576,87.747,0xc9c9c4,0x645955,s.Plain,0,false], // mly-main-1116186165553775
  ['DEBY_LOD2_434020-2',273,239.908,145.869,235.1,143.971,0xf4e2aa,0,s.Plain,0,false], // mly-main-518789062482852
  ['DEBY_LOD2_434020-9',273,238.777,126.85,245.884,130.674,0xf2dfa7,0,s.Plain,0,false], // mly-main-838299170101477
  ['DEBY_LOD2_434021-1',274,247.93,121.68,243.17,119.17,0xf3f2ea,0,s.Plain,0,false], // mly-main-135686031914464
  ['DEBY_LOD2_434022-2',275,232.376,113.096,226.391,109.764,0xc7c8c3,0x9c9284,s.Plain,0xa4492b,false], // mly-main-2039926596147593 + mly-main-288291563009945 + mly-main-292311712377596
  ['DEBY_LOD2_434022-4',275,226.391,109.764,229.664,103.763,0xa4a5a2,0,s.Roller,0,false], // mly-main-292311712377596
  ['DEBY_LOD2_434023-5',276,207.709,115.088,210.653,109.71,0x81909d,0,s.Plain,0xa4492b,false], // mly-main-292311712377596
  ['DEBY_LOD2_434023-6',276,210.653,109.71,218.151,113.833,0x81909d,0x514d4d,s.Plain,0,false], // mly-main-292311712377596
  ['DEBY_LOD2_434024-5',277,218.151,113.833,225.568,117.968,0xd49382,0,s.Plain,0x575452,false], // mly-main-292311712377596
  ['DEBY_LOD2_434026-5',279,183.13,94.27,190.61,98.64,0xd9a45b,0xe4d5ba,s.Plain,0,false], // mly-main-613272739630037
  ['DEBY_LOD2_434027-0',280,210.755,99.535,204.371,95.948,0xeeeae2,0,s.Plain,0x575452,false], // mly-main-292311712377596 + mly-main-613272739630037
  ['DEBY_LOD2_434027-2',280,204.371,95.948,209.685,86.492,0xf2e6c4,0xad9c89,s.Lower,0,false], // mly-main-613272739630037
  ['DEBY_LOD2_434049-2',301,336.75,118.93,329.13,110.9,0xf2e2aa,0,s.Plain,0,false], // mly-main-170784004987625
  ['DEBY_LOD2_434050-4',302,313.968,144.076,308.825,138.52,0xf2f2eb,0,s.Plain,0,false], // mly-main-170784004987625
  ['DEBY_LOD2_434053-10',303,11.081,-272.176,10.442,-281.172,0xe5e5e0,0,s.Partial,0x714b39,false], // mapillary-1419156988449916 + mapillary-514521593014915
  ['DEBY_LOD2_434055-5',304,12.839,-231.034,9.528,-241.051,0xf5f3ed,0,s.Plain,0,false], // mapillary-329553185288650
  ['DEBY_LOD2_434056-5',305,3.502,-178.71,1.15,-181.005,0xebc9d9,0,s.Closed,0x714b39,false], // mapillary-244112184176561 + mapillary-786906075552110
  ['DEBY_LOD2_434058-3',307,3.285,-130.606,3.031,-136.927,0x8fa9c1,0,s.Plain,0x714b39,false], // res-map-232482588216590
  ['DEBY_LOD2_434059-3',308,2.01,-137.677,1.917,-146.745,0xf4f2ea,0xa3946a,s.Roller,0,false], // res-map-232482588216590
  ['DEBY_LOD2_434060-0',309,1.975,-156.578,1.369,-163.243,0xf5f3ed,0xe6dfcf,s.DarkFrame,0x714b39,false], // mapillary-515881202938294 + mapillary-824957491792938
  ['DEBY_LOD2_434060-13',309,12.061,-157.682,1.975,-156.578,0xf5f3ed,0,s.Plain,0,false], // mapillary-515881202938294
  ['DEBY_LOD2_434061-10',310,-9.024,-139.757,-26.073,-138.692,0xefccc4,0xc4ab85,s.Lower,0,false], // res-map-171338158262051
  ['DEBY_LOD2_434061-9',310,-9.779,-152.878,-9.024,-139.757,0xeec5bd,0xc9ae88,s.Partial,0,false], // mapillary-824957491792938
  ['DEBY_LOD2_434062-4',311,-59.55,-90.26,-62.82,-102.05,0xf5f1e7,0xc4c2bd,s.Plain,0,true], // commons-2022-0043
  ['DEBY_LOD2_434064-17',313,-80.695,-87.606,-78.523,-82.053,0xecbc95,0x6b4439,s.Plain,0,false], // res-map-172675858194171
  ['DEBY_LOD2_434064-7',313,-85.793,-73.52,-93.422,-72.194,0xf1c7ac,0x965d4f,s.Plain,0,false], // res-map-1100626890425058
  ['DEBY_LOD2_434066-12',315,-97.39,-71.38,-105.41,-69.47,0xf6eacb,0xc6bcaa,s.Plain,0,false], // res-map-232952251500620
  ['DEBY_LOD2_434068-14',316,-154.297,-56.09,-162.725,-53.784,0xdee0ab,0xbfbbb1,s.Plain,0,false], // res-map-204828084810499
  ['DEBY_LOD2_434069-9',317,-167.34,-52.53,-173.68,-50.83,0xf2f0eb,0xbeb29d,s.Plain,0x533830,false], // res-map-1183906382070152 + res-map-237561384805776
  ['DEBY_LOD2_434070-8',318,-191.779,-45.545,-197.672,-43.85,0xd4988d,0xae9d87,s.Plain,0,false], // res-map-335073874758096
  ['DEBY_LOD2_434073-10',321,-227.748,-96.324,-216.005,-98.805,0xf5f3ed,0,s.Plain,0x7f4030,false], // res-map-158885952803123 + res-map-824817288443225
  ['DEBY_LOD2_434073-7',321,-224.592,-81.152,-227.748,-96.324,0xece8dc,0,s.Plain,0,false], // res-map-158885952803123
  ['DEBY_LOD2_434074-4',322,-204.288,-91.623,-207.446,-104.368,0xe4e4df,0,s.Plain,0x533830,false], // res-map-181966820385405 + res-map-191735459478155
  ['DEBY_LOD2_434074-7',322,-207.446,-104.368,-196.296,-107.133,0xeeebe2,0,s.DarkFrame,0,false], // res-map-265839311954730
  ['DEBY_LOD2_434075-4',323,-185.413,-101.577,-187.304,-109.362,0xdce2ae,0,s.Plain,0x533830,false], // res-map-636129014013017
  ['DEBY_LOD2_434075-9',323,-182.694,-109.146,-175.325,-110.94,0xf3e3b2,0x675951,s.Plain,0,false], // res-map-525049308522196
  ['DEBY_LOD2_434076-2',324,-162.985,-115.476,-157.916,-116.751,0xb66344,0,s.Plain,0,false], // res-map-143958611112351
  ['DEBY_LOD2_434076-4',324,-157.606,-115.513,-150.549,-117.328,0xb66344,0,s.Plain,0,false], // res-map-207014884588081
  ['DEBY_LOD2_434077-2',325,-137.373,-120.963,-125.706,-124.039,0xf6e6ae,0x595652,s.Plain,0x533830,false], // res-map-167156405370626 + res-map-313266020291555
  ['DEBY_LOD2_434078-14',326,-120.67,-145.15,-130.93,-142.64,0xf6f4ed,0,s.Plain,0x7f4030,false], // res-map-313266020291555
  ['DEBY_LOD2_434079-1',327,-147.397,-137.436,-152.111,-136.298,0xf0c5ba,0,s.Roller,0,false], // res-map-272220401353471
  ['DEBY_LOD2_434079-10',327,-140.826,-140.428,-147.71,-138.754,0xe5b496,0,s.Plain,0,false], // res-map-167156405370626
  ['DEBY_LOD2_434079-2',327,-152.111,-136.298,-155.585,-150.388,0xf0c5ba,0,s.Roller,0,false], // res-map-207014884588081
  ['DEBY_LOD2_434080-7',328,-167.517,-139.536,-175.37,-137.601,0xf3f1ec,0,s.Plain,0x575452,false], // res-map-1386746445028053
  ['DEBY_LOD2_434081-23',329,-233.153,-116.687,-237.7,-115.818,0xf3f1eb,0,s.Plain,0,false], // res-map-158885952803123
  ['DEBY_LOD2_434082-3',330,-217.821,-147.74,-223.25,-146.383,0xf5f3ed,0xb88b50,s.Roller,0,false], // res-map-3877414709029906
  ['DEBY_LOD2_434083-2',331,-196.171,-156.445,-202.348,-154.888,0xf4f4ee,0,s.Plain,0,false], // res-map-175256461088218
  ['DEBY_LOD2_434086-0',334,-134.61,-211.05,-133.38,-206.5,0xf3f2ed,0,s.Plain,0x533830,false], // res-map-320558179455506 + res-map-325413589204650
  ['DEBY_LOD2_434086-10',334,-147.39,-209.3,-140.45,-211.14,0xf3f2ed,0,s.Plain,0,false], // res-map-320558179455506
  ['DEBY_LOD2_434088-15',336,-208.377,-194.638,-195.504,-198.095,0xf5f4ed,0,s.Plain,0x533830,false], // res-map-301656274833867
  ['DEBY_LOD2_434089-4',337,-232.877,-188.045,-221.608,-191.107,0xefe9db,0,s.BrownFrame,0x533830,false], // res-map-4269159293164608
  ['DEBY_LOD2_434093-2',339,-41.248,-232.093,-32.163,-232.989,0xd7d1c7,0,s.Roller,0x643f32,false], // res-map-1163786170731571
  ['DEBY_LOD2_434094-9',340,-52.632,-257.197,-50.552,-246.919,0xbcc6ba,0,s.Plain,0,false], // res-map-1565279780344854
  ['DEBY_LOD2_434096-6',342,-126.074,-236.348,-130.312,-235.349,0xd8d8d4,0,s.Plain,0x7f4030,false], // res-map-502787204303585
  ['DEBY_LOD2_434097-41',343,-98.469,-243.325,-105.636,-241.646,0xf5f4ed,0,s.Plain,0,false], // res-map-982485155857242
  ['DEBY_LOD2_434098-20',344,-74.383,-243.808,-83.119,-241.939,0xf6f5ee,0,s.Roller,0x6e5d50,false], // res-map-528271275010214
  ['DEBY_LOD2_434099-5',345,-232.335,-207.76,-242.614,-204.489,0xf6f5f0,0,s.DarkFrame,0,false], // res-map-4269159293164608
  ['DEBY_LOD2_434100-2',346,-213.116,-220.042,-222.437,-217.057,0xf4f4ed,0,s.DarkFrame,0,false], // res-map-943925003034041
  ['DEBY_LOD2_434101-1',347,-185.032,-222.413,-195.057,-219.212,0xf4f4ed,0,s.DarkFrame,0,false], // res-map-877176046170118
  ['DEBY_LOD2_434104-6',349,-244.446,54.797,-242.483,64.8,0xdfdacf,0xbc928b,s.Plain,0x7f4030,false], // res-map-330085898475214 + res-map-397364281262601
  ['DEBY_LOD2_434104-8',349,-242.483,64.8,-256.442,65.657,0xc6cec2,0,s.Plain,0,false], // res-map-397364281262601
  ['DEBY_LOD2_434105-4',350,-249.721,91.132,-243.494,88.794,0xd7a86c,0,s.Plain,0x714b39,false], // res-map-321749639341460
  ['DEBY_LOD2_434106-2',351,-257.152,-46.27,-259.365,-55.083,0xf6f5f0,0,s.DarkFrame,0x533830,false], // res-map-1872434549586052
  ['DEBY_LOD2_434106-5',351,-259.365,-55.083,-249.89,-57.491,0xf6f5f0,0,s.Plain,0,false], // res-map-1872434549586052
  ['DEBY_LOD2_434107-12',352,-262.343,-88.579,-257.717,-89.665,0xf3f1ea,0,s.Plain,0x575452,false], // res-map-214364260309724
  ['DEBY_LOD2_434107-9',352,-260.101,-79.026,-262.343,-88.579,0xf3f1ea,0,s.Plain,0,false], // res-map-214364260309724
  ['DEBY_LOD2_434108-10',353,-244.44,-185.13,-239.3,-186.46,0xf4f3ed,0x645955,s.Plain,0x575452,false], // res-map-312150387035820
  ['DEBY_LOD2_434108-6',353,-261.38,-181.91,-250.22,-184.61,0xf4f3ed,0x645955,s.Plain,0,false], // res-map-383486726331218
  ['DEBY_LOD2_434108-8',353,-250.09,-184.13,-244.56,-185.59,0xf4f3ed,0,s.Plain,0,false], // res-map-312150387035820
  ['DEBY_LOD2_434118-3',363,-186.136,70.073,-183.496,70.086,0xf5f5ee,0x969593,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_434166-0',410,-76.935,73.573,-83.882,71.57,0xf0d998,0x996844,s.Plain,0,false], // mly-main-467753391001043
  ['DEBY_LOD2_434166-7',410,-74.769,64.757,-76.935,73.573,0xebc867,0x996844,s.Plain,0,false], // mly-main-300293078474646
  ['DEBY_LOD2_434212-1',453,57.385,67.19,55.61,59.351,0xdce0a7,0,s.Plain,0,false], // mly-main-297122472015862
  ['DEBY_LOD2_434228-4',466,141.51,30.281,140.814,23.908,0xefebe1,0xc7beaa,s.Plain,0,false], // mly-main-492238595191190
  ['DEBY_LOD2_434273-4',508,100.545,-34.094,108.635,-32.106,0x8faec5,0,s.Plain,0,false], // mly-main-476962883593407
  ['DEBY_LOD2_434281-1',516,126.289,-28.708,115.066,-33.895,0xf4f1ed,0x703934,s.Plain,0,false], // mly-main-377555473682989
  ['DEBY_LOD2_434293-10',526,80.852,-42.154,72.223,-41.597,0xe0c9a5,0xc0beba,s.Plain,0x7f4030,false], // mly-main-947929375967099 + mly-main-968017693972667
  ['DEBY_LOD2_434293-9',526,80.057,-53.32,80.852,-42.154,0xf5e3a8,0,s.Plain,0,false], // mly-main-947929375967099
  ['DEBY_LOD2_434310-0',541,2.439,-117.289,2.299,-123.785,0xe6dfca,0x935948,s.Plain,0,false], // res-map-232482588216590
  ['DEBY_LOD2_434310-2',541,2.299,-123.785,13.243,-126.684,0xaca27a,0,s.Plain,0,false], // res-map-232482588216590
  ['DEBY_LOD2_434314-7',545,-27.601,-76.911,-21.523,-78.694,0xecc26b,0x6c5a4b,s.Plain,0x533830,false], // res-map-2140159749458219
  ['DEBY_LOD2_434401-2',625,-171.305,62.056,-177.54,61.687,0xc6baab,0,s.Plain,0,false], // mly-main-1556621439031467
  ['DEBY_LOD2_434404-1',628,-208.587,50.029,-211.382,35.117,0xf5f3ec,0x8e8d88,s.Plain,0,false], // res-map-1373384323061323
  ['DEBY_LOD2_434405-11',629,-196.286,62.57,-205.301,62.983,0xf5f3ed,0x938172,s.Plain,0,false], // res-map-602817094454424
  ['DEBY_LOD2_434405-3',629,-206.314,62.153,-208.587,50.029,0xf5f3ed,0x999993,s.Plain,0,false], // res-map-1830346330465611
  ['DEBY_LOD2_434407-1',631,-185.106,62.051,-196.286,62.57,0xf3f0e5,0x886044,s.Plain,0,false], // mly-main-306689597660916
  ['DEBY_LOD2_434429-5',647,233.522,153.516,224.427,156.218,0xf4f3ed,0,s.Roller,0x714b39,false], // mly-main-167884831947069
  ['DEBY_LOD2_434438-12',655,212.967,152.584,201.068,156.308,0xc9c9c7,0,s.Plain,0,false], // mly-main-1144121369407785
  ['DEBY_LOD2_434543-8',730,-134.943,-61.425,-142.942,-59.174,0xd9dbaa,0,s.Plain,0xa4492b,false], // res-map-295084385655735
  ['DEBY_LOD2_434553-5',740,-214.408,-45.473,-212.771,-39.548,0xf4f3ee,0,s.Plain,0,false], // res-map-1597883633755037
  ['DEBY_LOD2_434562-2',749,-149.322,-118.917,-142.61,-120.614,0xa25d47,0,s.Plain,0x575452,false], // res-map-272220401353471
  ['DEBY_LOD2_434564-11',751,-130.268,-141.489,-136.136,-140.175,0xf4f1ed,0,s.Plain,0,false], // res-map-313266020291555
  ['DEBY_LOD2_434589-3',775,-15.586,-233.109,-11.261,-233.491,0xf4f3ec,0x95928e,s.Plain,0,false], // res-map-337038184504997
  ['DEBY_LOD2_434590-0',776,-49.14,-232.03,-44.86,-232.71,0xeeeae4,0,s.Plain,0x575452,false], // res-map-1565279780344854
  ['DEBY_LOD2_434599-5',783,-113.113,-237.465,-119.442,-235.982,0xd4d4cd,0,s.Plain,0,false], // res-map-502787204303585
  ['DEBY_LOD2_434600-12',784,-104.796,-239.41,-113.113,-237.465,0xf4f3ed,0,s.Plain,0,false], // res-map-1049090655496831
  ['DEBY_LOD2_434603-3',786,-225.081,-211.93,-230.672,-210.186,0xf5f4ed,0,s.Plain,0,false], // res-map-538620974210463
  ['DEBY_LOD2_8141516-4',809,-49.829,87.936,-38.949,89.497,0xc7d7a5,0,s.Plain,0,false], // mly-main-181302320522339
  ['DEBY_LOD2_8141517-3',810,-15.764,31.477,-7.544,29.487,0xe99d88,0xa29d96,s.Plain,0,false], // mapillary-916905852481362
  ['DEBY_LOD2_8141525-5',818,-138.743,61.446,-146.931,63.344,0xddd9ce,0,s.Plain,0,true], // mly-main-231146238812727
]

// Older manifests omit external IDs. Their local indices are valid only
// for this exact release. Larger and reordered worlds always join by ID.
export function observedWalls(world: World) {
  const { buildings, worldHash } = world.manifest
  const indices = new Map<string,number>()
  const ids = buildings.ids as string[] | undefined
  ids?.forEach((key,i) => indices.set(key,i))
  const original = worldHash === 'dac424a7718bae606fca489ed894e590d34cafe36cfc82a4214e332ba9093df5'
  const table = new Map<number,Finish[]>()
  for (const record of observed) {
    const id = record[0].split('-')[0]
    const index = ids ? indices.get(id) : original && record[1] >= 0 ? record[1] : undefined
    if (index !== undefined) table.set(index,[...(table.get(index) ?? []), record])
  }
  return table
}

// A surveyed frontage may span several coplanar LoD2 triangles. Require
// all three corners to lie inside its span, even on a merged wall.
export function paintObserved(geo: THREE.BufferGeometry, world: World, table: ReturnType<typeof observedWalls>,
    walls: {i:number, end:number}[]) {
  const p = geo.getAttribute('position')
  const paint = geo.getAttribute('color')
  const data = new THREE.Uint8BufferAttribute(new Uint8Array(p.count*4),4)
  const tint = new THREE.Color(), plinth = new THREE.Color()
  for (const { i, end } of walls) {
    const candidates = table.get(world.ids[i/3])
    if (!candidates) continue
    for (const [, ,x,z,a,b,render,base,style,,weak] of candidates) {
      const dx=a-x, dz=b-z, len=Math.hypot(dx,dz)
      const fits = (j:number) => {
        const x1=p.getX(j), z1=p.getZ(j)
        const along=((x1-x)*dx+(z1-z)*dz)/len
        const across=((x1-x)*dz-(z1-z)*dx)/len
        return along>=-.04 && along<=len+.04 && Math.abs(across)<.04
      }
      tint.setHex(render)
      plinth.setHex(base).multiplyScalar(255)
      if (weak) tint.lerp(new THREE.Color().fromBufferAttribute(paint,i),.34)
      for (let tri=i; tri<end; tri+=3) {
        if (!fits(tri) || !fits(tri+1) || !fits(tri+2)) continue
        for (let j=tri; j<tri+3; j++) {
          paint.setXYZ(j,tint.r,tint.g,tint.b)
          data.setXYZW(j,Math.round(plinth.r),Math.round(plinth.g),Math.round(plinth.b),style)
        }
      }
    }
  }
  geo.setAttribute('observed',data)
}
