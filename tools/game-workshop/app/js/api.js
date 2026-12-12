/* 后端接口封装 */
async function req(path, opt) {
  const r = await fetch(path, opt);
  const json = r.headers.get("content-type")?.includes("application/json");
  const data = json ? await r.json() : r;
  if (!r.ok) {
    const error = new Error((json && data?.error) || `${r.status} ${r.statusText}`);
    error.status = r.status;
    throw error;
  }
  return data;
}
const post = (path, body) =>
  req(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  catalog: () => req("/api/catalog"),
  originalVisibility: () => req("/api/original-visibility"),
  changeOriginalVisibility: (change) => post("/api/original-visibility", change),
  originalCategories: () => req("/api/original-categories"),
  changeOriginalCategories: (change) => post("/api/original-categories", change),
  palettes: () => req("/api/palettes"),
  i18n: () => req("/api/i18n"),
  capabilities: () => req("/api/capabilities"),

  render: (presetId, options) => post("/api/render", { presetId, options }),
  addVfxAudio: (wav) => req("/api/vfx-audio", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav }),
  renderImageAudio: (edit, durations, loop) => post("/api/image-audio", { edit, durations, loop }),
  listSwordAppearances: () => req("/api/sword-appearances"),
  addSwordAppearance: (name, dataUrl) => post("/api/sword-appearances", { name, dataUrl }),
  apply: (project, sourceKey) => post("/api/apply", { project, sourceKey }),
  uploadAsset: (name, frames) => post("/api/assets", { name, frames }),
  listAssets: () => req("/api/assets"),
  export: (kind, project, name) => post("/api/export", { kind, project, name }),

  cache: options => post("/api/cache-manager",options),
  pack: (project,preview) => post("/api/project-package",{project,preview}),
  unpack: file => req("/api/project-package?import",{method:"POST",body:file}),
  projectInfo: file => req("/api/projects/" + encodeURIComponent(file) + "?info"),
  versions: file => req("/api/projects/" + encodeURIComponent(file) + "?history"),
  version: (file,id) => req("/api/projects/" + encodeURIComponent(file) + "?version=" + id),
  saveProject: (file, data, revision) => req("/api/projects/" + encodeURIComponent(file), {
    method:"POST",headers:{"content-type":"application/json","x-revision":revision},body:JSON.stringify(data)
  }),
  listProjects: () => req("/api/projects"),
  loadProject: (file) => req("/api/projects/" + encodeURIComponent(file)),
  deleteProject: (file, revision) => req("/api/projects/" + encodeURIComponent(file), { method: "DELETE", headers: {"x-revision":revision} }),
  listPresets: () => req("/api/user-presets"),
  previewPreset: (id) => req("/api/user-presets/" + encodeURIComponent(id) + "/preview"),
  savePreset: (preset) => post("/api/user-presets", preset),
  deletePreset: (id) => req("/api/user-presets/" + encodeURIComponent(id), { method: "DELETE" }),
};
