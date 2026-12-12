import { $, el } from "./state.js";

export const UNCATEGORIZED = "uncategorized";
function categoryDialog({ title, caption, build, save, onSaved }) {
  const dialog = $("#originalCategoryDialog");
  const fields = $("#originalCategoryFields");
  const submit = $("#originalCategorySubmit");
  const cancel = $("#originalCategoryCancel");
  const error = $("#originalCategoryError");
  let saving = false;
  fields.replaceChildren();
  error.textContent = "";
  $("#originalCategoryTitle").textContent = title;
  const setEnabled = (enabled) => { submit.disabled = saving || !enabled; };
  const { value, focus, canSubmit } = build(fields, setEnabled);
  submit.textContent = caption;
  setEnabled(canSubmit());
  cancel.onclick = () => dialog.close();
  dialog.oncancel = (event) => { if (saving) event.preventDefault(); };
  $("#originalCategoryForm").onsubmit = async (event) => {
    event.preventDefault();
    if (saving || !canSubmit()) return;
    saving = true;
    submit.disabled = cancel.disabled = true;
    fields.inert = true;
    error.textContent = "";
    const input = value();
    let data;
    try { data = await save(input); }
    catch (e) { error.textContent = e.message || "保存失败，请重试"; }
    finally {
      saving = false;
      cancel.disabled = fields.inert = false;
      setEnabled(canSubmit());
    }
    if (data) { dialog.close(); onSaved(data, input); }
    else focus.focus();
  };
  dialog.showModal();
  focus.focus();
}

export function createOriginalCategory(save, onSaved) {
  categoryDialog({ title: "添加分类", caption: "创建分类", save, onSaved, build(fields, setEnabled) {
    const input = el("input", "search");
    input.id = "originalCategoryName";
    input.required = true;
    input.maxLength = 48; // 服务端按字符计数，允许最多 24 个代理对字符。
    input.placeholder = "例如：角色动作、元素特效";
    const label = el("label", null, "分类名称");
    label.htmlFor = input.id;
    const canSubmit = () => Boolean(input.value.trim());
    input.oninput = () => setEnabled(canSubmit());
    fields.append(label, input);
    return { value: () => input.value.trim(), focus: input, canSubmit };
  } });
}

export function chooseOriginalsForCategory(category, candidates, save, onSaved) {
  categoryDialog({ title: `添加特效到「${category.name}」`, caption: "添加所选特效", save, onSaved, build(fields, setEnabled) {
    const selected = new Set();
    const canSubmit = () => selected.size > 0;
    const intro = el("p", null, "每个原创特效归入一个分类；已归类的特效会移到这里。");
    const search = el("input", "search");
    search.type = "search";
    search.placeholder = "搜索可添加的特效";
    search.setAttribute("aria-label", search.placeholder);
    const count = el("span", "original-category-count");
    count.setAttribute("role", "status");
    const list = el("div", "original-category-choices");
    const updateCount = () => { count.textContent = `已选 ${selected.size} 个特效`; setEnabled(canSubmit()); };
    const rows = candidates.map(({ id, name, keywords, group }) => {
      const row = el("label", "original-category-choice");
      const input = el("input");
      input.type = "checkbox";
      input.setAttribute("aria-label", name);
      input.onchange = () => {
        if (input.checked) selected.add(id);
        else selected.delete(id);
        updateCount();
      };
      row.append(input, el("span", null, document.createTextNode(name)),
        el("small", null, document.createTextNode(group)));
      return { row, keywords };
    });
    const empty = el("p", "original-category-empty", rows.length ? "没有匹配的特效" : "其他原创特效都已归入此分类。");
    list.append(...rows.map(({ row }) => row), empty);
    const filter = () => {
      const q = search.value.trim().toLowerCase();
      let matches = 0;
      for (const { row, keywords } of rows) {
        row.hidden = !keywords.includes(q);
        if (!row.hidden) matches++;
      }
      empty.hidden = matches > 0;
    };
    search.oninput = filter;
    fields.append(intro, search, count, list);
    filter();
    updateCount();
    return { value: () => [...selected], focus: search, canSubmit };
  } });
}
