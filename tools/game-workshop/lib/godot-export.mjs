// SpriteFrames uses relative durations. With a speed of 1000, each duration
// value is the corresponding number of milliseconds.
export function godotSpriteFrames(meta) {
  const cells = meta.frames.map(({ x, y, w, h }, i) => `[sub_resource type="AtlasTexture" id="Frame_${i}"]
atlas = ExtResource("1")
region = Rect2(${x}, ${y}, ${w}, ${h})
filter_clip = true
`);
  const frames = meta.frames.map(({ duration }, i) =>
    `{ "duration": ${(Number(duration) || 33).toFixed(3)}, "texture": SubResource("Frame_${i}") }`);
  return `[gd_resource type="SpriteFrames" load_steps=${cells.length + 2} format=3]

[ext_resource type="Texture2D" path="sheet.png" id="1"]

${cells.join("\n")}
[resource]
animations = [{
"frames": [${frames.join(",\n")}],
"loop": ${meta.loop !== false},
"name": &"default",
"speed": 1000.0
}]
`;
}
