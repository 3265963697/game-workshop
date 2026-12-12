import { $, S, el, toast } from "./state.js";
import { api } from "./api.js";
import { openWorkDocument, serialize, confirmProjectSwitch, currentSnapshot } from "./project.js";

function details(title) {
  $("#workDialogTitle").textContent = title;
  const body = $("#workDetails");
  const status = el("p","hint","正在读取…");
  status.setAttribute("role","status");
  body.replaceChildren(status);
  $("#workDialog").showModal();
  return {body,status};
}

export async function showVersions(work,closeWorks) {
  const {body,status} = details("历史版本 · "+work.name);
  try {
    const items = await api.versions(work.file);
    if (!status.isConnected) return;
    status.textContent = items.length ? "按备份时间排列。打开旧版本后可检查内容，保存时再决定是否覆盖。" : "还没有旧版本。覆盖保存时会保留最近 10 份。";
    for (const id of items) {
      const row = el("div","row-inline version-row");
      const when = el("time");
      when.textContent = new Date(Number(id.split("-")[0])).toLocaleString("zh-CN",{hour12:false});
      const open = el("button","ghost","打开副本");
      open.onclick = async () => {
        try {
          const doc = await api.version(work.file,id);
          if (status.isConnected && openWorkDocument(doc,work,true)) {
            $("#workDialog").close();
            closeWorks();
          }
        } catch (e) { status.textContent = e.message; }
      };
      row.append(when,open);
      body.append(row);
    }
  } catch (e) { status.textContent = e.message; }
}

const size = bytes => (bytes/1048576).toFixed(1)+" MB";
function cachePanel() {
  const {body,status} = details("缓存管理");
  const total = el("div","cache-size");
  const input = el("input","search");
  input.type = "number"; input.min = 64; input.max = 32768; input.step = 1;
  input.setAttribute("aria-label","缓存上限 MB");
  const limit = el("div","row-inline");
  const actions = el("div","row-inline");
  const expired = el("button","ghost","清理过期缓存");
  const clear = el("button","ghost","清理闲置缓存");
  const save = el("button","primary","应用上限");
  limit.append("上限",input,"MB",save);
  actions.append(expired,clear);
  body.prepend(total,limit,el("p","hint","启动和应用上限时，优先回收超过一天的旧缓存。手动清理保留当前工程和最近一小时访问的缓存，不影响作品和原始素材。"),actions);
  async function run(action) {
    const buttons = [save,clear,expired];
    buttons.forEach(b=>b.disabled=true);
    try {
      const keep = S.project.layers.flatMap(l=>[l.render?.key,l.composite?.key,l.imageAudio?.imageKey,l.composite?.audioKey]).filter(Boolean);
      const data = await api.cache({action,limit:input.valueAsNumber,keep});
      total.textContent = size(data.bytes);
      input.value = data.limit;
      status.textContent = (action ? "已释放 "+size(data.removed)+" · " : "") + "超过 30 天可清理 "+size(data.stale);
    } catch (e) { status.textContent = e.message; }
    finally { buttons.forEach(b=>b.disabled=false); }
  }
  save.onclick = () => run("limit");
  expired.onclick = () => run("expired");
  clear.onclick = () => { if (confirm("清理可重新生成的缓存？其他窗口可能需要重新加载。")) run("clear"); };
  run();
}

export function initStorage(closeWorks) {
  $("#workDialogClose").onclick = () => $("#workDialog").close();
  $("#cacheSettings").onclick = cachePanel;
  $("#projectPack").onclick = async function() {
    this.disabled = true;
    try {
      const doc = serialize();
      doc.name = $("#projInput").value.trim() || doc.name;
      const stage = $("#stage-canvas");
      const canvas = el("canvas");
      const scale = Math.min(1,480/Math.max(stage.width,stage.height));
      canvas.width = Math.max(1,Math.round(stage.width*scale));
      canvas.height = Math.max(1,Math.round(stage.height*scale));
      canvas.getContext("2d").drawImage(stage,0,0,canvas.width,canvas.height);
      const res = await api.pack(doc,canvas.toDataURL().split(",")[1]);
      const link = el("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = doc.name+".gwork";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      toast("已生成工程包，当前存档未改变","ok");
    } catch (e) { toast(e.message,"err"); }
    finally { this.disabled = false; }
  };
  const input = $("#packageInput");
  $("#workImport").onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    const status = $("#workStatus");
    if (file.size > 128*1048576) { status.textContent = "工程包超过 128 MB"; return; }
    if (!confirmProjectSwitch()) return;
    const approved = currentSnapshot();
    $("#workImport").disabled = true;
    status.textContent = "正在检查并导入工程包…";
    try {
      const doc = await api.unpack(file);
      status.textContent = "";
      if (openWorkDocument(doc,undefined,true,approved)) {
        closeWorks();
        toast("已导入为未保存的工程，点击保存加入我的作品","ok");
      }
    } catch (e) { status.textContent = "导入失败 "+e.message; }
    finally { $("#workImport").disabled = false; }
  };
}
