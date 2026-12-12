// 图层的外观参数可以复用。角色、标记和工程位置跟着作品保存。
export function portableOptions(kind, input) {
  const options = structuredClone(input);
  for (const key of ["targetId", "position", "x", "y", "startMs"]) delete options[key];
  if (kind === "trail") {
    for (const key of ["keys", "frameDepths", "swing"]) delete options[key];
  }
  if (kind === "layerfx") {
    delete options.from;
    delete options.to;
  }
  return options;
}
