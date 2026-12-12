export const planetSize = 168;
export const planetDuration = 3;
export const planetFps = 24;

// Sized for legibility at native scale, independent of the planets' true diameters.
export const solarPlanets = {
  mercury: {
    label: "水星", feature: "灰褐岩面、大型撞击坑和明亮辐射纹",
    paletteLabel: "银灰岩面", palette: ["#404149", "#8b8883", "#d9d3ca"],
    radius: 59, startLongitude: 175, latitude: 9, tilt: -4, atmosphere: 0, ambient: .52, diffuse: .64,
  },
  venus: {
    label: "金星", feature: "淡金色云层缓缓逆向转过球面",
    paletteLabel: "暖白与淡金", palette: ["#816b49", "#dcb77b", "#fff1d2"],
    radius: 69, startLongitude: 15, latitude: 4, tilt: 3, atmosphere: .77, direction: -1, ambient: .64, diffuse: .42,
  },
  mars: {
    label: "火星", feature: "铁锈红沙地、深色地貌和浅色极冠",
    paletteLabel: "赤土与极冠白", palette: ["#603124", "#bb633c", "#f4d6b9"],
    radius: 64, startLongitude: 19, latitude: 10, tilt: -21, atmosphere: .28, ambient: .61, diffuse: .47,
  },
  jupiter: {
    label: "木星", feature: "赭白云带和大红斑一起转动",
    paletteLabel: "奶白与浅赭", palette: ["#6d6254", "#ad9172", "#fff0d7"],
    radius: 75, startLongitude: -46, latitude: -6, tilt: -3, atmosphere: .28, polarRatio: .935, ambient: .65, diffuse: .40,
  },
  saturn: {
    label: "土星", feature: "蜂蜜色云带、完整光环与前后遮挡",
    paletteLabel: "淡沙金与冰环", palette: ["#766752", "#d3b579", "#fff0d3"],
    radius: 35, startLongitude: -30, latitude: 28, tilt: 18, atmosphere: .24, polarRatio: .9, ring: true, ambient: .64, diffuse: .43,
  },
  uranus: {
    label: "天王星", feature: "青绿色云带伴着近乎横躺的自转轴",
    paletteLabel: "薄荷青与冰蓝", palette: ["#3e737c", "#8bd4d7", "#d9f8f8"],
    radius: 67, startLongitude: -18, latitude: 9, tilt: -82, atmosphere: .47, direction: -1, polarRatio: .978, ambient: .66, diffuse: .37,
  },
  neptune: {
    label: "海王星", feature: "蓝色大气、浅色风带和暗斑",
    paletteLabel: "深海蓝", palette: ["#354b81", "#678fcb", "#c4e7fb"],
    radius: 66, startLongitude: 20, latitude: -8, tilt: -26, atmosphere: .48, polarRatio: .983, ambient: .63, diffuse: .43,
  },
};
