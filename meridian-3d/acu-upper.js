/* 上肢六经 · 臂手导点表（按 Blender Studio 写实男体 HBM 重新标定）
 * 骨度基准（由 posed_L1 网格实测）：腕横纹 W=0.850，肘横纹 E=1.072，腋前纹头 A=1.285
 *   前臂 12 寸 → F=0.0185/寸；上臂 9 寸（腋前纹头至肘横纹）→ U=0.0237/寸
 * 臂段穴位仍用 (y, theta) 定义：theta 为绕肢体轴方位角，0°=正前(+z)，90°=内侧(-x)，180°=正后(-z)，-90°/270°=外侧(+x)
 * 手部、肩胛、胸壁等非圆柱部位改用 pin 直接给体表顶点（由 pose 后网格实测），x 为右侧(+x)，左侧自动镜像。
 */
(function(){
const W=0.850,E=1.072,A=1.285,F=0.0185,U=0.0237;
const up=n=>+(E+n*U).toFixed(4);      // 肘上 n 寸
const dn=n=>+(E-n*F).toFixed(4);      // 肘下 n 寸
const wr=n=>+(W+n*F).toFixed(4);      // 腕上 n 寸

window.MER_INFO={
 LU:{cn:'手太阴肺经',ab:'肺经',short:'太阴',el:'金',color:0x7ee0b0,
     curve:[[1.285,-40],[1.075,-42],[1.00,-45],[0.85,-45]],range:'中府 → 少商',dir:'胸走手'},
 PC:{cn:'手厥阴心包经',ab:'心包经',short:'厥阴',el:'火',color:0xe08fb4,
     curve:[[1.285,0],[1.075,2],[1.00,0],[0.85,0]],range:'天池 → 中冲',dir:'胸走手'},
 HT:{cn:'手少阴心经',ab:'心经',short:'少阴',el:'火',color:0xe27a72,
     curve:[[1.29,45],[1.075,44],[1.00,45],[0.85,45]],range:'极泉 → 少冲',dir:'胸走手'},
 LI:{cn:'手阳明大肠经',ab:'大肠经',short:'阳明',el:'金',color:0xe8c37a,
     curve:[[1.24,-55],[1.075,-72],[1.00,-135],[0.85,-135]],range:'商阳 → 迎香',dir:'手走头'},
 TE:{cn:'手少阳三焦经',ab:'三焦经',short:'少阳',el:'火',color:0xe89a5e,
     curve:[[1.24,-125],[1.075,-150],[1.00,-180],[0.85,-180]],range:'关冲 → 丝竹空',dir:'手走头'},
 SI:{cn:'手太阳小肠经',ab:'小肠经',short:'太阳',el:'火',color:0xd98a6b,
     curve:[[1.26,-185],[1.075,-205],[1.00,-225],[0.85,-225]],range:'少泽 → 听宫',dir:'手走头'}
};

/* view: 选中该穴时跳转的近景视角；off: 标签相对屏幕的偏移 */
window.UPPER_ACU=[
 /* ── 手太阴肺经 11 ── */
 {mer:'LU',code:'LU1',y:1.341,pin:[0.1176,1.3410,0.0756],view:'chest',off:[-72,16]},
 {mer:'LU',code:'LU2',y:1.382,pin:[0.1063,1.3819,0.0331],view:'chest',off:[-74,-14]},
 {mer:'LU',code:'LU3',y:up(6),view:'arm',off:[64,-10],via:[[0.168,1.252,0.052,0.3,0,1,0.08]]},
 {mer:'LU',code:'LU4',y:up(5),view:'arm',off:[64,16]},
 {mer:'LU',code:'LU5',y:E,view:'arm',off:[66,0]},
 {mer:'LU',code:'LU6',y:dn(5),view:'arm',off:[-70,-4]},
 {mer:'LU',code:'LU7',y:wr(1.5),view:'wrist',off:[68,-24]},
 {mer:'LU',code:'LU8',y:wr(1),view:'wrist',off:[-74,-20]},
 {mer:'LU',code:'LU9',y:W,view:'wrist',off:[-74,16]},
 {mer:'LU',code:'LU10',y:0.791,pin:[0.3120,0.7913,0.1357],view:'hand',off:[62,2]},
 {mer:'LU',code:'LU11',y:0.773,pin:[0.3257,0.7731,0.1466],view:'hand',off:[54,22]},

 /* ── 手厥阴心包经 9 ── */
 {mer:'PC',code:'PC1',y:1.216,pin:[0.1067,1.2158,0.1376],view:'chest',off:[-72,20]},
 {mer:'PC',code:'PC2',y:up(7),view:'arm',off:[64,-8],via:[[0.166,1.256,0.056,0.25,0,1,0.08]]},
 {mer:'PC',code:'PC3',y:E,view:'arm',off:[66,4]},
 {mer:'PC',code:'PC4',y:wr(5),view:'wrist',off:[-72,-18]},
 {mer:'PC',code:'PC5',y:wr(3),view:'wrist',off:[-72,0]},
 {mer:'PC',code:'PC6',y:wr(2),view:'wrist',off:[-72,16]},
 {mer:'PC',code:'PC7',y:W,view:'wrist',off:[66,4]},
 {mer:'PC',code:'PC8',y:0.781,pin:[0.2722,0.7812,0.1213],view:'hand',off:[-64,0]},
 {mer:'PC',code:'PC9',y:0.670,pin:[0.2722,0.6712,0.1507],view:'hand',off:[-4,26]},

 /* ── 手少阴心经 9 ── */
 {mer:'HT',code:'HT1',y:1.255,pin:[0.1549,1.2548,0.0637],view:'axilla',off:[-70,-10]},
 {mer:'HT',code:'HT2',y:up(3),view:'arm',off:[64,-8]},
 {mer:'HT',code:'HT3',y:E,view:'arm',off:[66,6]},
 {mer:'HT',code:'HT4',y:wr(1.5),view:'wrist',off:[-72,-18]},
 {mer:'HT',code:'HT5',y:wr(1),view:'wrist',off:[-72,0]},
 {mer:'HT',code:'HT6',y:wr(0.5),view:'wrist',off:[-72,16]},
 {mer:'HT',code:'HT7',y:W,view:'wrist',off:[66,6]},
 {mer:'HT',code:'HT8',y:0.771,pin:[0.2282,0.7710,0.1140],view:'hand',off:[-64,10]},
 {mer:'HT',code:'HT9',y:0.694,pin:[0.2029,0.6943,0.1310],view:'hand',off:[-8,28]},

 /* ── 手阳明大肠经 20（含颈面 4 穴） ── */
 {mer:'LI',code:'LI1',y:0.695,pin:[0.3068,0.6955,0.1454],view:'hand',off:[50,26]},
 {mer:'LI',code:'LI2',y:0.722,pin:[0.3018,0.7218,0.1239],view:'hand',off:[62,14]},
 {mer:'LI',code:'LI3',y:0.734,pin:[0.2967,0.7341,0.1132],view:'hand',off:[66,2]},
 {mer:'LI',code:'LI4',y:0.774,pin:[0.2689,0.7740,0.0881],view:'hand',off:[70,-12]},
 {mer:'LI',code:'LI5',y:0.852,pin:[0.2459,0.8517,0.0565],view:'wrist',off:[66,-14]},
 {mer:'LI',code:'LI6',y:wr(3),view:'wrist',off:[66,6]},
 {mer:'LI',code:'LI7',y:wr(5),view:'wrist',off:[66,22]},
 {mer:'LI',code:'LI8',y:dn(4),view:'arm',off:[68,18]},
 {mer:'LI',code:'LI9',y:dn(3),view:'arm',off:[68,4]},
 {mer:'LI',code:'LI10',y:dn(2),view:'arm',off:[68,-10]},
 {mer:'LI',code:'LI11',y:E,view:'arm',off:[70,-6]},
 {mer:'LI',code:'LI12',y:up(0.5),view:'arm',off:[70,-22]},
 {mer:'LI',code:'LI13',y:up(3),view:'arm',off:[70,10]},
 {mer:'LI',code:'LI14',y:up(7),view:'arm',off:[70,24]},
 {mer:'LI',code:'LI15',y:1.342,pin:[0.1706,1.3415,0.0657],view:'chest',off:[62,-16]},
 {mer:'LI',code:'LI16',y:1.405,pin:[0.1354,1.4046,-0.0205],view:'chest',off:[52,-30]},
 /* 颈面 4 穴：颈段由 (y,θ) 射线取颈表面点，面部为体表定点 */
 {mer:'LI',code:'LI17',y:1.438,pin:[0.0680,1.4380,0.0131],view:'neck',off:[72,-17]},
 {mer:'LI',code:'LI18',y:1.442,pin:[0.0605,1.4420,0.0386],view:'neck',off:[56,22]},
 {mer:'LI',code:'LI19',y:1.518,pin:[0.0098,1.5178,0.1504],view:'face',off:[-64,10]},
 {mer:'LI',code:'LI20',y:1.527,pin:[0.0251,1.5267,0.1374],view:'face',off:[56,-14]},

 /* ── 手少阳三焦经 23（含颈耳头 8 穴） ── */
 {mer:'TE',code:'TE1',y:0.678,pin:[0.2323,0.6781,0.1459],view:'hand',off:[-46,26]},
 {mer:'TE',code:'TE2',y:0.736,pin:[0.2299,0.7362,0.0988],view:'hand',off:[-60,12]},
 {mer:'TE',code:'TE3',y:0.755,pin:[0.2358,0.7548,0.0890],view:'hand',off:[-66,-2]},
 {mer:'TE',code:'TE4',y:0.855,pin:[0.2296,0.8545,0.0482],view:'wrist',off:[-66,-14]},
 {mer:'TE',code:'TE5',y:wr(2),view:'wrist',off:[-66,4]},
 {mer:'TE',code:'TE6',y:wr(3),view:'wrist',off:[-66,20]},
 {mer:'TE',code:'TE7',y:0.907,pin:[0.2027,0.9066,0.0169],view:'wrist',off:[-48,-24]},
 {mer:'TE',code:'TE8',y:wr(4),view:'arm',off:[-68,10]},
 {mer:'TE',code:'TE9',y:wr(5),view:'arm',off:[-68,24]},
 {mer:'TE',code:'TE10',y:up(1),view:'arm',off:[-68,-8]},
 {mer:'TE',code:'TE11',y:up(2),view:'arm',off:[-68,-24]},
 {mer:'TE',code:'TE12',y:up(5),view:'arm',off:[-68,6]},
 {mer:'TE',code:'TE13',y:up(7),view:'arm',off:[-68,20]},
 {mer:'TE',code:'TE14',y:1.347,pin:[0.1679,1.3469,-0.0656],view:'chest',off:[-56,-28]},
 {mer:'TE',code:'TE15',y:1.417,pin:[0.0349,1.4171,-0.0506],view:'back',off:[-40,-24]},
 /* 颈耳头 8 穴：翳风→颅息沿耳后弧排布，耳门/和髎/丝竹空在耳前→眉梢 */
 {mer:'TE',code:'TE16',y:1.486,pin:[0.0610,1.4860,0.0404],view:'neck',off:[-62,-14]},
 {mer:'TE',code:'TE17',y:1.531,pin:[0.0657,1.5309,0.0221],view:'ear',off:[-66,-6]},
 {mer:'TE',code:'TE18',y:1.547,pin:[0.0687,1.5471,0.0146],view:'ear',off:[-58,-18]},
 {mer:'TE',code:'TE19',y:1.576,pin:[0.0737,1.5761,0.0174],view:'ear',off:[-52,-24]},
 {mer:'TE',code:'TE20',y:1.587,pin:[0.0770,1.5866,0.0310],view:'ear',off:[-34,-26]},
 {mer:'TE',code:'TE21',y:1.557,pin:[0.0744,1.5567,0.0503],view:'ear',off:[-60,-11]},
 {mer:'TE',code:'TE22',y:1.572,pin:[0.0735,1.5720,0.0560],view:'ear',off:[-68,-10]},
 {mer:'TE',code:'TE23',y:1.590,pin:[0.0509,1.5900,0.1269],view:'face',off:[46,-26]},

 /* ── 手太阳小肠经 19（含颈面耳 4 穴） ── */
 {mer:'SI',code:'SI1',y:0.693,pin:[0.1890,0.6931,0.1349],view:'hand',off:[-58,24]},
 {mer:'SI',code:'SI2',y:0.720,pin:[0.1945,0.7201,0.1183],view:'hand',off:[-64,8]},
 {mer:'SI',code:'SI3',y:0.735,pin:[0.1994,0.7346,0.1104],view:'hand',off:[-68,-6]},
 {mer:'SI',code:'SI4',y:0.822,pin:[0.2003,0.8219,0.0944],view:'wrist',off:[-68,-18]},
 {mer:'SI',code:'SI5',y:0.853,pin:[0.2181,0.8528,0.0469],view:'wrist',off:[-66,0]},
 {mer:'SI',code:'SI6',y:0.873,pin:[0.2221,0.8729,0.0346],view:'wrist',off:[-64,18]},
 {mer:'SI',code:'SI7',y:wr(5),view:'arm',off:[-68,10]},
 {mer:'SI',code:'SI8',y:E,view:'arm',off:[-70,-4]},
 {mer:'SI',code:'SI9',y:1.267,pin:[0.1516,1.2671,-0.0938],view:'back',off:[-60,-16]},
 {mer:'SI',code:'SI10',y:1.296,pin:[0.1414,1.2961,-0.0947],view:'back',off:[-62,-6]},
 {mer:'SI',code:'SI11',y:1.303,pin:[0.0949,1.3034,-0.1062],view:'back',off:[-30,-8]},
 {mer:'SI',code:'SI12',y:1.374,pin:[0.1034,1.3736,-0.0819],view:'back',off:[-26,-20]},
 {mer:'SI',code:'SI13',y:1.383,pin:[0.0580,1.3831,-0.0817],view:'back',off:[-20,-30]},
 {mer:'SI',code:'SI14',y:1.414,pin:[0.0525,1.4142,-0.0565],view:'back',off:[10,-34]},
 {mer:'SI',code:'SI15',y:1.431,pin:[0.0349,1.4314,-0.0370],view:'back',off:[14,-24]},
 /* 颈面耳 4 穴 */
 {mer:'SI',code:'SI16',y:1.446,pin:[0.0632,1.4460,0.0152],view:'neck',off:[-72,0]},
 {mer:'SI',code:'SI17',y:1.464,pin:[0.0546,1.4640,0.0502],view:'neck',off:[-50,64]},
 {mer:'SI',code:'SI18',y:1.550,pin:[0.0464,1.5496,0.1265],view:'face',off:[58,8]},
 {mer:'SI',code:'SI19',y:1.550,pin:[0.0757,1.5501,0.0513],view:'ear',off:[52,22]}
];
})();
