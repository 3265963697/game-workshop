import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { decodePng, encodePng } from "../lib/png.mjs";
import { startWorkshop, solidLayer, unzip, swordPng } from "./fixture.mjs";

const installedChrome = [
  process.env.WORKSHOP_CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find((p) => p && existsSync(p));

async function browserFor(t) {
  const browser = await chromium.launch({ executablePath: installedChrome, headless: true });
  t.after(() => browser.close());
  return browser;
}

async function openSaved(page, name) {
  await page.getByRole("button", { name: "我的作品", exact: true }).click();
  await page.locator("#workList .work-card").filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("button", { name: "打开编辑", exact: true }).click();
  await page.waitForFunction((n) => window.__VF?.S.project.name === n, name);
}

test("flying sword picker uploads an appearance, previews the combination and remembers the selection", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1154, height: 765 }, reducedMotion: "reduce" });
  await page.goto(ws.url);
  await page.getByRole("button", { name: /^◆?\s*飞剑$/ }).click();
  const picker = page.getByRole("dialog", { name: "选择飞剑" });
  assert((await picker.locator(".sword-shelf").boundingBox()).y < (await picker.locator(".picker-sec").boundingBox()).y);
  await picker.getByRole("button", { name: "剑雨", exact: true }).click();
  await picker.getByRole("button", { name: /新增飞剑外观/ }).click();
  const upload = page.getByRole("dialog", { name: "新增飞剑外观" });
  await upload.getByLabel("剑体 PNG").setInputFiles({ name: "test.png", mimeType: "image/png", buffer: swordPng() });
  await upload.getByLabel("外观名称").fill("试飞紫锋");
  const request = page.waitForRequest((r) => r.url().endsWith("/api/render") && !!r.postDataJSON().options.swordAppearance);
  await upload.getByRole("button", { name: "新增并选用" }).click();
  const { presetId, options } = (await request).postDataJSON();
  assert.equal(presetId, "swords/sword-rain");
  await picker.getByRole("img", { name: "所选外观的飞剑特效预览" }).waitFor();
  assert.equal(await picker.getByRole("button", { name: "试飞紫锋", exact: true }).getAttribute("aria-pressed"), "true");
  await picker.getByRole("button", { name: "添加到画布" }).click();
  await page.waitForFunction((id) => window.__VF?.S.project.layers.some((l) => l.options.swordAppearance === id && l.render && !l.pending), options.swordAppearance);
  const before = await page.evaluate(() => window.__VF.S.project.layers[0].render.key);
  const inspector = page.locator("#inspector");
  await inspector.getByRole("button", { name: "余烬", exact: true }).click();
  const count = inspector.getByRole("slider", { name: /剑数|数量/ });
  await count.focus();
  await count.press("ArrowRight");
  await page.waitForFunction(({ id, before }) => {
    const l = window.__VF.S.project.layers[0];
    return l.options.swordAppearance === id && l.options.palette === "ember" && l.options.params.count === 21
      && l.render?.key !== before && l.renderSignature?.includes('"count":21') && !l.pending && !l.error;
  }, { id: options.swordAppearance, before });
  await page.getByRole("button", { name: "更换剑体外观" }).click();
  const replace = page.getByRole("dialog", { name: "更换飞剑" });
  assert.equal(await replace.getByRole("button", { name: "剑雨", exact: true }).getAttribute("aria-pressed"), "true");
  await page.reload();
  await page.getByRole("button", { name: /^◆?\s*飞剑$/ }).click();
  await picker.getByRole("button", { name: "试飞紫锋", exact: true }).waitFor();
});

test("My Works reuses independent works without switching the canvas and opens dependent projects intact", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const [canvasLayer, bird, catalog] = await Promise.all([
    solidLayer(ws, "existing", 4, 3, [[[210, 22, 22, 255], 85]]),
    solidLayer(ws, "bird", 3, 2, [[[22, 210, 22, 255], 35], [[22, 22, 210, 255], 140]]),
    ws.json("/api/catalog"),
  ]);
  const water = catalog.find((p) => p.id === "vfxgen/water-tornado");
  const defaultLayer = { id: "water", type: "vfxgen", name: water.nameZh, presetId: water.id, options: water.defaults };
  const tuned = { ...defaultLayer, name: "调好的水龙卷", options: { ...water.defaults, direction: "counterclockwise" } };
  const dependent = { id: "glow", type: "glow", name: "发光", presetId: "layerfx/glow", targetId: canvasLayer.id, options: { fxId: "glow", params: {} } };
  const canvas = { w: 7, h: 6, ox: -1, oy: -2, auto: false };
  const projects = [
    { name: "原有画布", layers: [canvasLayer], canvas, base: { w: 4, h: 3 } },
    { name: "飞鸟作品", layers: [bird] },
    { name: "水龙卷示例", layers: [defaultLayer] },
    { name: "调好的水龙卷", layers: [tuned] },
    { name: "组合工程", layers: [canvasLayer, dependent] },
  ];
  await Promise.all(projects.map((doc) => ws.json("/api/projects/" + encodeURIComponent(doc.name), doc)));

  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 960, height: 800 } });
  const library = page.getByRole("dialog", { name: "我的作品", exact: true });
  const search = library.getByRole("searchbox", { name: "搜索作品" });
  const card = (n) => library.locator(".work-card").filter({ has: page.getByRole("heading", { name: n, exact: true }) });
  const open = (n) => card(n).getByRole("button", { name: "打开编辑", exact: true });
  const add = (n) => card(n).getByRole("button", { name: "添加到当前工程", exact: true });
  const libraryButton = page.getByRole("button", { name: "我的作品", exact: true });

  await page.goto(ws.url + "/#works");
  await search.fill("水龙卷");
  assert.equal(await library.locator(".work-card").count(), 2, "only the two saved projects appear");
  await search.fill("原有画布");
  await open("原有画布").click();
  await libraryButton.click();
  await add("飞鸟作品").click();
  await libraryButton.click();
  await add("调好的水龙卷").click();
  const current = await page.evaluate(() => {
    const { name, canvas, layers } = window.__VF.S.project;
    return { name, canvas, layers: layers.map(({ id, name, srcFrames, options }) => ({ id, name, srcFrames, options })) };
  });
  assert.equal(current.name, "原有画布");
  assert.deepEqual(current.canvas, canvas);
  assert.equal(current.layers[0].id, canvasLayer.id);
  assert.notEqual(current.layers[1].id, bird.id);
  assert.deepEqual(current.layers[1].srcFrames, bird.srcFrames);
  assert.notEqual(current.layers[2].id, tuned.id);
  assert.deepEqual(current.layers[2].options, tuned.options);

  await libraryButton.click();
  await card("组合工程").waitFor();
  assert.equal(await add("组合工程").count(), 1);
  page.once("dialog", (dialog) => dialog.dismiss());
  await open("组合工程").click();
  assert.equal(await page.locator("#projName").textContent(), "原有画布 •");
  await page.keyboard.press("Escape");
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("新的组合");
  await page.locator("#projSave").click();
  await page.getByRole("dialog", { name: "保存作品" }).waitFor({ state: "hidden" });
  await libraryButton.click();
  await card("新的组合").waitFor();
  await open("组合工程").click();
  assert.deepEqual(await page.evaluate(() => window.__VF.S.project.layers.map((l) => [l.id, l.targetId])),
    [[canvasLayer.id, undefined], [dependent.id, canvasLayer.id]]);

  await libraryButton.click();
  await search.fill("陨石坠击");
  assert.equal(await library.locator(".work-card").count(), 0, "built-in effects are not listed as my works");
  assert.deepEqual((await ws.json("/api/projects/" + encodeURIComponent("飞鸟作品"))).layers[0], bird);
});

test("a personal preset survives reload and adds an adjustable copy without changing factory settings", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1200, height: 840 } });
  page.setDefaultTimeout(7000);
  const openPicker = () => page.locator("#tabs").getByRole("button", { name: "特效", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "添加特效", exact: true });
  const card = (name) => picker.locator(".card").filter({ has: page.getByText(name, { exact: true }) });
  const addSelection = () => picker.getByRole("button", { name: "添加到画布", exact: true }).click();
  const petals = page.getByRole("slider", { name: "花瓣数", exact: true });
  const personal = "我的多瓣小花";

  await page.goto(ws.url);
  const openOriginals = () => page.locator("#tabs").getByRole("button", { name: /工坊原创/ }).click();
  const originals = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const addOriginal = async () => {
    await openOriginals();
    await originals.locator("#pickerSearch").fill("小花");
    await originals.locator('.card[data-pid="vfxgen/flower-bloom"]').click();
    await originals.getByRole("button", { name: "添加到画布", exact: true }).click();
  };
  await addOriginal();
  const factoryPetals = await petals.inputValue();
  await petals.press("End");
  const savedValue = await petals.inputValue();
  assert.notEqual(savedValue, factoryPetals);
  const offset = page.locator("#layerPositionX");
  await offset.fill("19");
  await offset.press("Enter");
  await page.getByRole("button", { name: "存为预设", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "存为预设", exact: true });
  await dialog.getByRole("textbox", { name: "预设名称" }).fill(personal);
  await dialog.getByRole("button", { name: "保存预设", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const [record] = await ws.json("/api/user-presets");
  assert.equal(record.presetId, "vfxgen/flower-bloom");
  assert.equal(record.options.petals, Number(savedValue));
  assert.equal(record.options.position, undefined);
  assert.deepEqual(await ws.json("/api/projects"), [], "saving a preset does not create a work");
  await ws.json("/api/user-presets", { name: "我的残影", presetId: "afterimage/smear", options: {} });

  page.once("dialog", (d) => d.accept());
  await page.reload();
  await openPicker();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 0);
  await picker.getByRole("button", { name: "我存的预设" }).click();
  await card("我的残影").click();
  await picker.getByRole("button", { name: "应用到所选图层", exact: true }).click();
  assert.equal(await picker.isVisible(), true, "an attached preset requires a target layer");
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 0);

  await card(personal).click();
  assert.equal(await picker.locator("#pickerCarrier").isVisible(), false);
  await picker.locator("#pickerPreview canvas.preset-thumb").waitFor();
  await addSelection();
  await page.waitForFunction(() => window.__VF.S.project.layers[0]?.render?.frames.length > 0);
  assert.equal(await petals.inputValue(), savedValue);
  assert.equal(await page.locator("#layerPositionX").inputValue(), "0");
  await petals.press("Home");
  assert.notEqual(await petals.inputValue(), savedValue);
  assert.equal((await ws.json("/api/user-presets")).find((p) => p.id === record.id).options.petals, Number(savedValue));

  await addOriginal();
  assert.equal(await petals.inputValue(), factoryPetals);
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 2);

  const targetId = await page.evaluate(() => window.__VF.S.project.activeId);
  await openPicker();
  await picker.getByRole("button", { name: "我存的预设" }).click();
  await card("我的残影").dblclick();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.at(-1).targetId), targetId);
});

test("a freeze preset saves its source, animates the actual result on hover and adds both editable layers", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const carrier = await solidLayer(ws, "source", 10, 8,
    [[[177, 55, 22, 255], 140], [[52, 144, 71, 255], 150], [[22, 77, 190, 255], 160]]);
  const freeze = {
    id: "freeze", type: "layerfx", targetId: carrier.id, visible: true, name: "冰冻测试", presetId: "layerfx/freeze",
    options: { fxId: "freeze", params: { frost: 0.7 }, from: 1, to: 2, hold: true },
  };
  await ws.json("/api/projects/freeze-source", { name: "freeze-source", layers: [carrier, freeze], activeId: freeze.id });
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page, "freeze-source");
  await page.getByRole("button", { name: "存为预设", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "存为预设", exact: true });
  assert.equal(await dialog.getByRole("checkbox", { name: /同时保存来源图层/ }).isChecked(), true);
  await dialog.getByRole("button", { name: "保存预设", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const [record] = await ws.json("/api/user-presets");
  assert.equal(record.source.layer.assetId, carrier.assetId);
  assert.equal(record.source.options.from, 1);
  assert.equal(record.options.from, undefined);

  await page.reload();
  await page.locator("#tabs").getByRole("button", { name: "特效", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "添加特效", exact: true });
  await picker.getByRole("button", { name: "我存的预设" }).click();
  const thumb = picker.locator(".card .preset-thumb");
  await thumb.waitFor();
  const poster = await thumb.evaluate((canvas) => canvas.toDataURL());
  assert.equal(await thumb.evaluate((c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0)), true);
  await thumb.hover();
  await page.waitForFunction((poster) => document.querySelector(".card .preset-thumb")?.toDataURL() !== poster, poster);
  assert.equal(await picker.locator("#pickerCarrier").isVisible(), false);
  await picker.getByRole("button", { name: "添加到画布", exact: true }).click();
  await page.waitForFunction(() => window.__VF.S.project.layers[0]?.composite);
  const [source, effect] = await page.evaluate(() => window.__VF.S.project.layers);
  assert.notEqual(source.id, carrier.id);
  assert.equal(source.assetId, carrier.assetId);
  assert.equal(effect.targetId, source.id);
  assert.equal(effect.options.from, 1);
  assert.equal(effect.options.params.frost, 0.7);
  const { url, frames } = await ws.json(`/api/user-presets/${record.id}/preview`);
  assert.deepEqual(frames, source.composite.frames);
  assert.deepEqual(await ws.bytes(url), await ws.bytes(source.composite.url), "preview and canvas show the same rendered animation");
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 0);
});

test("deleting a preset or removing an original from the picker keeps existing works usable", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const catalog = await ws.json("/api/catalog");
  const effect = catalog.find((p) => p.id === "vfxgen/water-tornado");
  const personal = "我调好的水龙卷";
  const options = { ...effect.defaults, direction: "counterclockwise" };
  await ws.json("/api/user-presets", { name: personal, presetId: effect.id, options });
  const work = { name: "水龙卷原作", layers: [{ id: "saved", type: "vfxgen", name: "保存的水龙卷", presetId: effect.id, options }] };
  await ws.json("/api/projects/" + encodeURIComponent(work.name), work);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1200, height: 840 } });
  const picker = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const open = () => page.locator("#tabs").getByRole("button", { name: /工坊原创/ }).click();
  const search = () => picker.locator("#pickerSearch").fill(effect.id);
  const card = (id) => picker.locator(`.card[data-pid="${id}"]`);
  const original = card(effect.id);
  const removeOriginal = original.getByRole("button", { name: `删除原创「${work.name}」`, exact: true });
  const removed = picker.getByRole("button", { name: /已删除原创/ });

  await page.goto(ws.url);
  await open();
  await picker.locator("#pickerSearch").fill(effect.nameZh);
  await original.waitFor();
  assert.equal(await picker.locator(".card").count(),1);
  await search();
  page.once("dialog", (d) => d.dismiss());
  await removeOriginal.click();
  assert.equal(await original.isVisible(), true);
  page.once("dialog", (d) => d.accept());
  await removeOriginal.click();
  await original.waitFor({ state: "hidden" });
  await page.reload();
  await open();
  await search();
  assert.equal(await original.count(), 0);
  await picker.getByRole("button", { name: "我存的预设", exact: true }).click();
  const record = picker.locator(".card").filter({ has: page.getByText(personal, { exact: true }) });
  await record.waitFor();
  await picker.getByRole("button", { name: "关闭特效选择", exact: true }).click();
  await openSaved(page, work.name);
  await page.waitForFunction(() => window.__VF.S.project.layers[0]?.render?.frames.length > 0);

  await open();
  await removed.click();
  await original.dblclick();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 1);
  await original.getByRole("button", { name: `恢复「${work.name}」`, exact: true }).click();
  await removed.waitFor({ state: "hidden" });
  await original.waitFor();
  const stale = await ws.json("/api/original-visibility", { action: "migrate", removed: [effect.id], cleared: [] });
  assert.deepEqual(stale, { removed: [], cleared: [] }, "old browser data cannot undo an explicit restore");
  await picker.getByRole("button", { name: "我存的预设", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await record.getByRole("button", { name: `删除预设「${personal}」`, exact: true }).click();
  await record.waitFor({ state: "hidden" });
  assert.deepEqual(await ws.json("/api/user-presets"), []);
  assert.notEqual(await page.evaluate(() => window.__VF.S.project.layers[0]?.render), undefined);
  assert.deepEqual((await ws.json("/api/projects/" + encodeURIComponent(work.name))).layers, work.layers);
});

test("original effect cards and their detail preview play real frames only on hover", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1309, height: 858 } });
  const id = "vfxgen/thunder-breath-first-form";
  let previewRequests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/render") && request.postDataJSON()?.presetId === id) previewRequests++;
  });
  await page.goto(ws.url);
  await page.locator("#tabs").getByRole("button", { name: "工坊原创", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const search = picker.locator("#pickerSearch");
  await search.fill(id);
  const card = picker.locator(`.card[data-pid="${id}"]`);
  await card.locator(".thumb img").waitFor();
  await page.waitForFunction(() => document.querySelector("#pickerGroups .thumb img")?.naturalWidth > 0);
  assert.equal(previewRequests, 1, "poster and hover share the actual render");

  const assertAnimated = async (selector) => {
    const animated = picker.locator(`${selector} .original-preview-frames`);
    await animated.waitFor();
    const startingFrame = await animated.evaluate((canvas) => canvas.toDataURL());
    await page.waitForFunction(({ selector, startingFrame }) => {
      const canvas = document.querySelector(`${selector} .original-preview-frames`);
      return canvas && canvas.toDataURL() !== startingFrame;
    }, { selector, startingFrame });
    return animated;
  };
  await card.locator(":scope > span").hover();
  const animatedCard = await assertAnimated("#pickerGroups .card");
  await search.hover();
  await animatedCard.waitFor({ state: "detached" });
  assert.equal(await card.locator(".thumb img").isVisible(), true);

  await picker.locator("#pickerPreview .pv-thumb").hover();
  await assertAnimated("#pickerPreview");
  assert.equal(previewRequests, 1, "the card and preview share a cached animation");
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 0);
});

test("originals stay usable when categories are unavailable and retry recovers saved groups", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const id = "vfxgen/water-tornado";
  const name = "元素特效";
  const { categories: [category] } = await ws.json("/api/original-categories", { action: "create", name });
  await ws.json("/api/original-categories", { action: "assign", categoryId: category.id, ids: [id] });
  const browser = await browserFor(t);
  const page = await browser.newPage();
  let status = 404;
  await page.route("**/api/original-categories", (route) => status ? route.fulfill({ status, json: { error: "unavailable" } }) : route.continue());
  await page.goto(ws.url);
  const open = () => page.locator("#tabs").getByRole("button", { name: "工坊原创", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const card = picker.locator(`.card[data-pid="${id}"]`);
  const create = picker.getByRole("button", { name: /添加分类/ });
  const retry = picker.getByRole("button", { name: "重试分类" });

  await open();
  await picker.getByText(/当前地址运行的是旧版工坊服务/).waitFor();
  await card.waitFor();
  assert.equal(await create.isDisabled(), true);
  assert.equal(await retry.isVisible(), false);
  assert.equal(await picker.getByRole("group", { name: "特效分类" }).isVisible(), false);
  assert.equal(await picker.getByRole("heading", { name: /未分类/ }).count(), 0);
  await picker.getByRole("button", { name: "关闭特效选择" }).click();

  status = 503;
  await open();
  await retry.waitFor();
  assert.equal(await create.isDisabled(), true);
  status = 0;
  await retry.click();
  await picker.getByRole("button", { name, exact: true }).click();
  await card.waitFor();
  assert.equal(await create.isEnabled(), true);
  assert.equal(await retry.isVisible(), false);
  assert.equal(await picker.getByLabel("所属分类").inputValue(), category.id);
});

test("original categories organize existing effects without changing how they add to the canvas", { timeout: 45_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1309, height: 858 } });
  const ids = ["vfxgen/water-tornado", "vfxgen/flower-bloom"];
  const title = "元素特效";
  const { nameZh: water } = (await ws.json("/api/catalog")).find(({ id }) => id === ids[0]);
  const { nameZh: flower } = (await ws.json("/api/catalog")).find(({ id }) => id === ids[1]);
  const originals = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const card = (id) => originals.locator(`.card[data-pid="${id}"]`);
  const category = (name) => originals.getByRole("group", { name: "特效分类" }).getByRole("button", { name, exact: true });
  const close = (picker) => picker.getByRole("button", { name: "关闭特效选择" }).click();
  const tabs = page.locator("#tabs");

  await page.goto(ws.url);
  await tabs.getByRole("button", { name: "特效", exact: true }).click();
  const builtins = page.getByRole("dialog", { name: "添加特效", exact: true });
  assert.equal(await builtins.locator('.card[data-pid^="vfxgen/"]').count(), 0);
  await close(builtins);

  const originalTab = tabs.getByRole("button", { name: /工坊原创/ });
  await originalTab.click();
  await category("未分类").click();
  await card(ids[0]).waitFor();
  const create = originals.getByRole("button", { name: /添加分类/ });
  await create.click();
  const createDialog = page.getByRole("dialog", { name: "添加分类", exact: true });
  await createDialog.getByRole("textbox", { name: "分类名称" }).fill(title);
  await createDialog.getByRole("button", { name: "创建分类" }).click();
  await createDialog.waitFor({ state: "hidden" });
  assert.equal(await category(title).getAttribute("aria-pressed"), "true");
  assert.equal(await originals.locator(".card").count(), 0);

  await create.click();
  await createDialog.getByRole("textbox", { name: "分类名称" }).fill(` ${title} `);
  await createDialog.getByRole("button", { name: "创建分类" }).click();
  await createDialog.getByRole("alert").getByText("已有同名分类，请换一个名称").waitFor();
  await page.keyboard.press("Escape");
  await createDialog.waitFor({ state: "hidden" });

  await originals.getByRole("button", { name: /添加特效到分类/ }).click();
  const choose = page.getByRole("dialog", { name: `添加特效到「${title}」` });
  const search = choose.getByRole("searchbox");
  await search.fill(ids[0]);
  await choose.getByRole("checkbox", { name: water, exact: true }).check();
  await search.fill(ids[1]);
  await choose.getByRole("checkbox", { name: flower, exact: true }).check();
  assert.equal(await choose.getByRole("status").textContent(), "已选 2 个特效");
  await choose.getByRole("button", { name: "添加所选特效" }).click();
  await choose.waitFor({ state: "hidden" });
  await card(ids[0]).waitFor();
  await card(ids[1]).waitFor();
  assert.equal(await originals.locator(".card").count(), 2);
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 0, "classifying does not add canvas layers");
  await category("未分类").click();
  assert.equal(await card(ids[0]).count(), 0);
  await category(title).click();
  await card(ids[1]).click();
  await originals.getByRole("button", { name: "添加到画布", exact: true }).click();
  await page.waitForFunction((id) => window.__VF.S.project.layers.some((layer) => layer.presetId === id && layer.render), ids[1]);

  await ws.restart();
  await page.goto(ws.url);
  await originalTab.click();
  await category(title).click();
  await card(ids[0]).waitFor();
  await card(ids[1]).waitFor();
  await card(ids[0]).click();
  await originals.getByLabel("所属分类").selectOption({ label: "未分类" });
  await card(ids[0]).waitFor({ state: "hidden" });
  await category("未分类").click();
  await card(ids[0]).waitFor();
  assert.equal(await card(ids[1]).count(), 0);
});

test("legacy original deletions migrate and trash stays cleared across browsers and server restarts", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  const ids = ["vfxgen/water-tornado", "vfxgen/flower-bloom"];
  const previouslyCleared = "vfxgen/meteor";
  await page.evaluate((legacy) => localStorage.setItem("game-workshop-removed-originals-v1", JSON.stringify(legacy)),
    { removed: ids, cleared: [previouslyCleared] });
  const open = (target = page) => target.locator("#tabs").getByRole("button", { name: /工坊原创/ }).click();
  const picker = page.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
  const search = picker.locator("#pickerSearch");
  const removed = picker.getByRole("button", { name: /^已删除原创/ });
  const clear = picker.getByRole("button", { name: "清空回收区", exact: true });
  await open();
  await removed.click();
  assert.deepEqual(await ws.json("/api/original-visibility"), { removed: ids, cleared: [previouslyCleared] });
  assert.equal(await page.evaluate(() => localStorage.getItem("game-workshop-removed-originals-v1")), null);
  await search.fill(ids[0]);
  assert.equal(await picker.locator(".card").count(), 1);
  page.once("dialog", (d) => d.dismiss());
  await clear.click();
  assert.equal(await clear.isVisible(), true);
  let confirmation;
  page.once("dialog", (d) => { confirmation = d.message(); return d.accept(); });
  await clear.click();
  assert.match(confirmation, /2 个特效/);
  await removed.waitFor({ state: "hidden" });

  async function checkCleanBrowser() {
    const other = await browser.newPage();
    await other.goto(ws.url);
    await open(other);
    const dialog = other.getByRole("dialog", { name: "添加工坊原创特效", exact: true });
    const find = dialog.locator("#pickerSearch");
    await find.fill("vfxgen/celestial-verdict");
    await dialog.locator('.card[data-pid="vfxgen/celestial-verdict"]').waitFor();
    assert.equal(await dialog.getByRole("button", { name: /^已删除原创/ }).isVisible(), false);
    for (const id of [...ids, previouslyCleared]) {
      await find.fill(id);
      assert.equal(await dialog.locator(`.card[data-pid="${id}"]`).count(), 0, `${id} stays out of the catalog`);
    }
    await other.close();
  }
  await checkCleanBrowser();
  await ws.restart();
  await checkCleanBrowser();
});

test("an attack trail preset preserves its style but creates marks for the new carrier", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const a = await solidLayer(ws, "saved-carrier", 4, 3, [[[10, 20, 30, 255], 40], [[80, 100, 120, 255], 80]]);
  const b = await solidLayer(ws, "new-carrier", 8, 8, [[[10, 50, 70, 255], 40], [[40, 40, 40, 255], 80]]);
  const trail = {
    id: "t", type: "trail", targetId: a.id, visible: true, name: "血月刀光", presetId: "trail/bloodMoon",
    options: { skin: "bloodMoon", width: 14, keys: [{ index: 0, stick: { ax: 110, ay: 110, bx: 160, by: 160 } }], frameDepths: ["back"] },
  };
  await ws.json("/api/projects/trail-source", { name: "trail-source", layers: [a, trail], activeId: trail.id });
  await ws.json("/api/projects/trail-target", { name: "trail-target", layers: [b], activeId: b.id });
  const browser = await browserFor(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(ws.url);
  await openSaved(page, "trail-source");
  await page.getByRole("button", { name: "存为预设", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "存为预设", exact: true });
  await dialog.getByRole("button", { name: "保存预设", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  const [record] = await ws.json("/api/user-presets");
  assert.equal(record.options.width, 14);
  assert.equal(record.options.keys, undefined);
  assert.equal(record.options.frameDepths, undefined);
  const acceptChange = (d) => d.accept();
  page.on("dialog", acceptChange);
  await openSaved(page, "trail-target");
  page.off("dialog", acceptChange);
  await page.locator("#tabs").getByRole("button", { name: /攻击拖尾/ }).click();
  const picker = page.getByRole("dialog", { name: "选择刀光外观", exact: true });
  await picker.getByRole("button", { name: "我存的预设" }).click();
  await picker.locator(".card").filter({ hasText: "血月刀光" }).click();
  await picker.getByRole("button", { name: "应用到所选图层", exact: true }).click();
  const added = await page.evaluate(() => {
    const { targetId, options } = window.__VF.S.project.layers.at(-1);
    return { targetId, width: options.width, keys: options.keys };
  });
  assert.equal(added.targetId, b.id);
  assert.equal(added.width, 14);
  assert.equal(added.keys.length, 2);
  assert.notDeepEqual(added.keys, trail.options.keys);
});

test("generated animation accepts live effects, exports the preview and reopens with editable source settings", { timeout: 45_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const catalog = await ws.json("/api/catalog");
  const flower = catalog.find((p) => p.id === "vfxgen/flower-bloom");
  const layer = { id: "flower", type: "vfxgen", name: "测试小花", presetId: flower.id, options: flower.defaults };
  const other = await solidLayer(ws, "other", 240, 240, [[[0, 0, 0, 0], 60]]);
  const name = "测试叠加效果";
  await ws.json("/api/projects/" + encodeURIComponent(name), { name, layers: [layer, other], activeId: layer.id });
  const browser = await browserFor(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const ids = (type) => page.evaluate((t) => window.__VF.S.project.layers.filter((l) => l.type === t).map((l) => l.targetId), type);
  const ready = (effectCount) => page.waitForFunction((count) => {
    const { layers } = window.__VF.S.project;
    const f = layers.find((l) => l.id === "flower");
    if (f?.error) throw new Error(f.error);
    return f?.render && !f.pending && layers.filter((l) => l.targetId === f.id).length === count && (!count || f.composite);
  }, effectCount);
  const current = () => page.evaluate(() => {
    const { render, composite } = window.__VF.S.project.layers[0];
    return { render: render.key, composite: composite?.key, loop: composite?.loop, durations: composite?.frames.map((f) => f.duration) };
  });
  const selectFlower = () => page.locator("#layerList .layer").filter({ has: page.getByText(layer.name, { exact: true }) }).click();
  const tab = (label) => page.locator("#tabs").getByRole("button", { name: label });
  const add = (picker) => picker.getByRole("button", { name: "应用到所选图层", exact: true }).click();
  await page.goto(ws.url);
  await openSaved(page, name);
  await ready(0);

  await tab(/发光/).click();
  await ready(1);
  assert.deepEqual(await ids("glow"), [layer.id]);
  const withGlow = await current();
  assert.notEqual(withGlow.composite, withGlow.render);

  await page.locator("#layerList .layer").filter({ has: page.getByText(other.name, { exact: true }) }).click();
  await tab(/残影/).click();
  const afterimage = page.getByRole("dialog", { name: "选择残影外观" });
  await afterimage.getByRole("button", { name: "从画布选择" }).click();
  await afterimage.locator("#pickerCarrierList").getByRole("button", { name: /测试小花/ }).click();
  await add(afterimage);
  await ready(2);
  assert.deepEqual(await ids("afterimage"), [layer.id]);
  assert.notEqual((await current()).composite, withGlow.composite);

  await tab(/图层特效/).click();
  const layerfx = page.getByRole("dialog", { name: "添加图层特效" });
  await layerfx.locator('.card[data-pid="layerfx/hit-flash"]').click();
  await add(layerfx);
  await ready(3);
  assert.deepEqual(await ids("layerfx"), [layer.id]);

  await selectFlower();
  const before = await current();
  const petals = page.getByRole("slider", { name: "花瓣数", exact: true });
  await petals.press("End");
  const updatedPetals = await petals.inputValue();
  await page.waitForFunction(({ render, composite }) => {
    const f = window.__VF.S.project.layers[0];
    if (f.error) throw new Error(f.error);
    return !f.pending && f.render?.key !== render && f.composite?.key !== composite;
  }, before);
  const updated = await current();
  assert.equal(updated.loop, before.loop);
  assert.deepEqual(updated.durations, before.durations);

  await page.locator("#btn-export").click();
  await page.getByRole("button", { name: /导出选中图层/ }).click();
  const response = page.waitForResponse((r) => r.url().endsWith("/api/export"));
  await page.locator('#exportList [data-kind="png-frames"]').click();
  const reply = await response;
  assert.equal(reply.status(), 200);
  const { zip } = await reply.json();
  const files = unzip(await ws.bytes(zip));
  const manifest = JSON.parse(files["frames.json"]);
  assert.deepEqual(manifest.durations, updated.durations);
  const sampleIndex = Math.floor(updated.durations.length * 0.65);
  const exported = decodePng(files[`frames/${String(sampleIndex).padStart(3, "0")}.png`]);
  const { f, url, x, y } = await page.evaluate((i) => {
    const { layers, base, canvas } = window.__VF.S.project;
    const { frames, url } = layers[0].composite;
    const f = frames[i];
    return { f, url, x: Math.round((base.w - f.w) / 2) - canvas.ox, y: Math.round((base.h - f.h) / 2) - canvas.oy };
  }, sampleIndex);
  const atlas = decodePng(await ws.bytes(url));
  for (let py = 0; py < exported.h; py++) for (let px = 0; px < exported.w; px++) {
    const sx = px - x, sy = py - y;
    const pixel = exported.data.readUInt32LE((py * exported.w + px) * 4);
    const sample = sx < 0 || sy < 0 || sx >= f.w || sy >= f.h ? 0 : atlas.data.readUInt32LE(((f.y + sy) * atlas.w + f.x + sx) * 4);
    assert.equal(pixel, sample >>> 24 ? sample : 0);
  }
  await page.locator("#exportClose").click();

  await page.locator("#btn-save").click();
  page.once("dialog", async d => { assert.match(d.message(), /覆盖/); await d.accept(); });
  await page.locator("#projSave").click();
  await page.getByRole("dialog", { name: "保存作品" }).waitFor({ state: "hidden" });
  await page.reload();
  await openSaved(page, name);
  await ready(3);
  assert.deepEqual(await current(), updated);
  assert.equal(await petals.inputValue(), updatedPetals);
});

test("reference flame tiger can open as an editable project and redraw a different impact", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const project = JSON.parse(await readFile(new URL("../projects/示例-炎虎原像素扑击.json", import.meta.url), "utf8"));
  await ws.json("/api/projects/" + encodeURIComponent(project.name), project);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page, project.name);
  await page.waitForFunction(() => document.querySelector("#vfxgenStatus")?.textContent === "360×176 · 42 帧 · 1400 ms · 单次播放");
  assert.equal(await page.getByRole("button", { name: "原图 32 色", exact: true }).getAttribute("aria-pressed"), "true");
  const current = await page.evaluate(() => window.__VF.S.project.layers[0].render.url);
  await page.getByRole("combobox", { name: "落点表现", exact: true }).selectOption("wave");
  await page.waitForFunction((old) => {
    const { options, render, pending } = window.__VF.S.project.layers[0];
    return options.impactStyle === "wave" && render?.url !== old && !pending && render.frames.length === 42;
  }, current);
});

test("water tornado opens as a loop and redraws after reversing direction", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const project = JSON.parse(await readFile(new URL("../projects/示例-原地水龙卷.json", import.meta.url), "utf8"));
  await ws.json("/api/projects/" + encodeURIComponent(project.name), project);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page, project.name);
  await page.waitForFunction(() => document.querySelector("#vfxgenStatus")?.textContent === "224×208 · 54 帧 · 1800 ms · 循环");
  const current = await page.evaluate(() => window.__VF.S.project.layers[0].render.url);
  await page.getByRole("combobox", { name: "旋转方向（俯视）", exact: true }).selectOption("counterclockwise");
  await page.waitForFunction((old) => {
    const { options, render, pending } = window.__VF.S.project.layers[0];
    return options.direction === "counterclockwise" && render?.url !== old && !pending && render.frames.length === 54;
  }, current);
});

test("image to pixel art crops a screenshot, exports the edited palette and adds a real PNG layer", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ acceptDownloads: true });
  page.setDefaultTimeout(8_000);
  const w = 160, h = 96, data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const checker = ((x >> 3) + (y >> 3)) % 2 ? [42, 47, 64, 255] : [34, 38, 52, 255];
    const pose = x >= 90 && x < 130 && y >= 24 && y < 72 && (y < 40 || x >= 100 && x < 120);
    data.set(x < 20 ? [210, 205, 180, 255] : pose ? [240, 45, 36, 255] : checker, (y * w + x) * 4);
  }
  const entry = page.getByRole("button", { name: "图片转像素", exact: true });
  const { promise: catalogReady, resolve: releaseCatalog } = Promise.withResolvers();
  await page.route("**/api/catalog", async (route) => {
    await catalogReady;
    await route.continue();
  }, { times: 1 });
  try {
    await page.goto(ws.url);
    assert(await entry.isDisabled(), "pixel tool must wait for editor startup");
  } finally {
    releaseCatalog();
  }
  await entry.click();
  await page.getByRole("dialog").waitFor();
  await page.locator("#spriteFile").setInputFiles({ name: "pose.png", mimeType: "image/png", buffer: encodePng({ w, h, data }) });
  await page.getByRole("button", { name: "框选裁剪" }).click();
  const src = await page.locator("#spriteSource").boundingBox();
  await page.mouse.move(src.x + src.width * 78.5 / w, src.y + src.height * 14.5 / h);
  await page.mouse.down();
  await page.mouse.move(src.x + src.width * 143.5 / w, src.y + src.height * 81.5 / h);
  await page.mouse.up();
  await page.locator("#spriteHeight").fill("12");
  await page.waitForFunction(() => document.querySelector("#spriteOutputInfo").textContent === "10 × 12 px · 1 色 · 含透明像素");
  assert.match(await page.locator("#spriteStatus").textContent(), /已识别棋盘背景/);
  await page.getByRole("button", { name: "完成裁剪" }).click();
  assert.equal(await page.locator("#spriteCropValues").isVisible(), false);
  assert.equal(await page.locator("#spriteSourceCrop").isVisible(), true);
  assert.equal(await page.locator("#spriteSourceCrop").evaluate((c) => c.getContext("2d").getImageData(0, 0, 1, 1).data[3]), 255);
  await page.locator("#spritePalette input").first().fill("#00ff44");
  await page.getByRole("button", { name: "1× 原寸" }).click();
  assert.equal(await page.locator("#spriteOutput").evaluate((canvas) => canvas.getBoundingClientRect().width), 10);
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "导出 PNG" }).click(),
  ]);
  const png = decodePng(await readFile(await download.path()));
  assert.deepEqual([png.w, png.h], [10, 12]);
  assert.deepEqual([...png.data.subarray(0, 4)], [0, 255, 68, 255]);
  assert.equal(png.data.at(-1), 0);
  await page.getByRole("button", { name: "加入工坊图层" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const [layer] = await page.evaluate(() => window.__VF.S.project.layers);
  assert.equal(layer.name, "pose-10x12");
  assert.equal(layer.srcFrames.length, 1);
  assert.deepEqual(decodePng(await ws.bytes(layer.srcFrames[0].url)).data, png.data);
});

test("dragon preview uses the audio clock, pauses and resumes muted", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(`${ws.url}/?demo=vfxgen%2Fz-dragon-slash-ice`);
  const sound = page.locator("#btn-sound");
  await sound.waitFor();
  assert.equal(await sound.getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page.waitForFunction(() => {
    const { S } = window.__VF;
    const now = document.querySelector("#vfx-audio").currentTime;
    const frames = S.project.layers[0].render.frames;
    const start = frames.slice(0, S.frame).reduce((time, frame) => time + frame.duration, 0);
    return S.playing && now > 0.5 && Math.abs(start - now * 1000) < 85;
  });
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  const pausedAt = await page.locator("#vfx-audio").evaluate(media => {
    if (!media.paused) throw new Error("audio continued during pause");
    return media.currentTime;
  });
  await sound.click();
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  await page.getByRole("button", { name: "播放", exact: true }).click();
  await page.waitForFunction((time) => {
    const media = document.querySelector("#vfx-audio");
    return !media.paused && media.muted && media.currentTime > time + 0.12;
  }, pausedAt);
  await page.getByRole("button", { name: "回到首帧" }).click();
  assert(await page.locator("#vfx-audio").evaluate(media => media.paused));
  assert.equal(await page.evaluate(() => window.__VF.S.frame), 0);
  const source = await page.locator("#vfx-audio").getAttribute("src");
  await page.getByRole("combobox", { name: "主体材质", exact: true }).selectOption("glass");
  await page.getByRole("combobox", { name: "元素音色", exact: true }).selectOption("thunder");
  await page.waitForFunction((old) => {
    const { audio } = window.__VF.S.project.layers[0].render;
    return audio.url !== old && audio.material === "glass" && audio.element === "thunder"
      && document.querySelector("#vfx-audio").getAttribute("src") === audio.url;
  }, source);
});

test("audio review plays the canvas and sound together and respects removed originals", { timeout: 25_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const id = "vfxgen/flame-tiger-reference-pounce-no-slash";
  const removed = "vfxgen/meteor";
  await ws.json("/api/original-visibility", { action: "remove", id: removed });
  await ws.json("/api/original-visibility", { action: "clear", ids: [removed] });
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  await page.locator("#tabs").getByRole("button", { name: /工坊原创/ }).click();
  const audition = page.getByRole("link", { name: "音效试听", exact: true });
  assert(await audition.isVisible());
  assert.equal(await audition.getAttribute("href"), "/audio-review.html");
  await page.goto(ws.url + "/audio-review.html?preset=" + encodeURIComponent(id));
  await page.getByRole("heading", { name: /原像素扑击（无刀光）/ }).waitFor();
  const paw = page.getByRole("button", { name: /兽爪轻踏/ });
  await paw.waitFor();
  assert.equal(await page.locator("#preset option").count(), (await ws.json("/api/catalog")).filter(p => p.kind === "vfxgen").length - 1);
  assert.match(await page.getByRole("link", { name: "在工坊打开并编辑" }).getAttribute("href"), /demo=vfxgen%2Fflame-tiger/);
  assert.equal(await page.getByRole("button", { name: /刀锋挥扫|火焰掠过/ }).count(), 0);
  const canvas = page.locator("#preview");
  const first = await canvas.evaluate(c => c.toDataURL());
  await page.getByRole("button", { name: "从头播放" }).click();
  await page.waitForFunction(() => document.querySelector("#track").currentTime > .25);
  assert.notEqual(await canvas.evaluate(c => c.toDataURL()), first);
  await page.locator("#track").evaluate(audio => audio.pause());
  await paw.click();
  await page.waitForFunction(() => {
    const audio = document.querySelector("#track");
    return !audio.seeking && Math.abs(audio.currentTime - .2) < .002;
  });
  await page.locator("#preset").selectOption("vfxgen/poison-fog");
  await page.getByRole("button", { name: /雾气底声/ }).waitFor();
  assert(await page.locator("#track").evaluate(audio => audio.loop));
});

test("audio panel edits cue timing, persists it, and exports the same mix or an imported WAV", { timeout: 40_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const presetId = "vfxgen/thunder-breath-first-form";
  await page.goto(`${ws.url}/?demo=${encodeURIComponent(presetId)}`);
  const panel = page.getByRole("region", { name: "图层音效" });
  const edit = page.getByRole("button", { name: "编辑音效", exact: true });
  await edit.click();
  assert(await panel.evaluate(node => node === document.activeElement));
  const hit = panel.locator(".audio-cue").filter({ has: page.getByRole("button", { name: "试听落点雷鸣" }) });
  await hit.getByRole("button", { name: "第 14 帧 · 433 ms" }).click();
  assert.equal(await page.evaluate(() => window.__VF.S.frame), 13);
  assert.equal(await page.locator("#strip .cell.on .sound-cue-marker").getAttribute("title"), "落点雷鸣");
  const [solo] = await Promise.all([
    page.waitForResponse(r => r.ok() && r.url().endsWith(".sfx-electric-crack.wav")),
    hit.getByRole("button", { name: "试听落点雷鸣" }).click(),
  ]);
  assert.equal(solo.headers()["content-type"], "audio/wav");
  await hit.locator("summary").click();
  await hit.getByLabel("替换落点雷鸣").selectOption("ground-hit");
  const timing = hit.getByLabel("落点雷鸣偏移 (ms)");
  await timing.fill("100");
  await timing.press("Enter");
  await hit.getByRole("button", { name: "第 17 帧 · 533 ms" }).waitFor();
  const gain = panel.getByLabel("整段音量 (%)");
  await gain.fill("60");
  await gain.press("Enter");
  await page.waitForFunction(() => {
    const layer = window.__VF.S.project.layers[0];
    return !layer.pending && (layer.render?.audio.events.find(e => e.clipId === "electric-crack")?.gain ?? 1) < .8;
  });
  const preview = await page.evaluate(() => window.__VF.S.project.layers[0].render);
  assert.deepEqual(preview.audio.events.find(e => e.clipId === "electric-crack").replacement, "ground-hit");
  const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("link", { name: "下载 WAV" }).click()]);
  assert.deepEqual(await readFile(await download.path()), await ws.bytes(preview.audio.url));
  await page.getByRole("button", { name: "导出 ▾", exact: true }).click();
  await page.getByRole("button", { name: /导出选中图层/ }).click();
  const [job] = await Promise.all([
    page.waitForResponse(r => r.ok() && r.url().endsWith("/api/export")),
    page.locator('#exportList [data-kind="sheet"]').click(),
  ]);
  const pkg = unzip(await ws.bytes((await job.json()).zip));
  assert.deepEqual(pkg["sfx.wav"], await ws.bytes(preview.audio.url));
  assert.equal(JSON.parse(pkg["sfx.json"]).events.at(-1).timeMs, 533);
  await page.locator("#exportClose").click();

  // An ordinary 48 kHz mono WAV is converted by the browser before local storage.
  const samples = 14400;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(9000 * Math.sin(i * .07)), 44 + i * 2);
  await panel.locator("input.audio-file").setInputFiles({ name: "我的雷声.wav", mimeType: "audio/wav", buffer: wav });
  await panel.getByText("替换音轨：我的雷声.wav").waitFor();
  const replacement = await page.evaluate(() => window.__VF.S.project.layers[0].render);
  assert.equal(replacement.audio.source, "imported");
  const replacedWave = await ws.bytes(replacement.audio.url);
  assert.equal(replacedWave.readUInt16LE(22), 2);
  assert.equal(replacedWave.length, 44 + 4 * 48510);
  assert(!replacedWave.equals(pkg["sfx.wav"]));
  const replacedZip = await ws.json("/api/export", { name: "替换音轨", kind: "godot-baked", project: {
    presetId, options: await page.evaluate(() => window.__VF.S.project.layers[0].options),
  } });
  assert.deepEqual(unzip(await ws.bytes(replacedZip.zip))["sfx.wav"], replacedWave);
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("已换音轨");
  await page.locator("#projSave").click();
  await page.waitForFunction(() => !localStorage.getItem("game-workshop-draft-v1") && window.__VF.S.project.name === "已换音轨");
  const doc = await ws.json("/api/projects/" + encodeURIComponent("已换音轨") + ".json");
  const saved = doc.layers[0].options.audioEdit;
  assert.equal(saved.asset.name, "我的雷声.wav");
  assert.equal(saved.cues["electric-crack"].offsetMs, 100);
  await page.goto(ws.url);
  await openSaved(page, "已换音轨");
  await panel.getByText("替换音轨：我的雷声.wav").waitFor();
  await panel.getByRole("button", { name: "恢复自动音轨" }).click();
  await hit.getByRole("button", { name: "第 17 帧 · 533 ms" }).waitFor();
  assert.equal(await panel.getByLabel("整段音量 (%)").inputValue(), "60");
});

test("dragon appearance can be mixed, undone and reopened from a saved project", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const name = "dragon-mix";
  const presetId = "vfxgen/z-dragon-slash-ice";
  const layer = { id: "dragon", name: "Dragon", type: "vfxgen", presetId, visible: true, options: { diveStop: 4 } };
  await ws.json("/api/projects/" + name, { name, version: 2, layers: [layer], activeId: layer.id });
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page, name);
  const status = page.locator("#vfxgenStatus");
  await page.waitForFunction(() => document.querySelector("#vfxgenStatus")?.textContent.includes("单次播放"));
  const timing = await status.textContent();
  const select = (label) => page.getByRole("combobox", { name: label, exact: true });
  const combo = [["挥斩刀光", "crescent"], ["落地粒子", "sparks"], ["命中修饰", "ripple"]];
  const palette = (name) => page.getByRole("group", { name: "自定义特效配色板" }).getByRole("button", { name, exact: true });
  assert.equal(await palette("冰霜").getAttribute("aria-pressed"), "true");
  await palette("紫焰").click();
  assert.equal(await select("挥斩刀光").inputValue(), "twin");
  for (const [label, value] of combo) await select(label).selectOption(value);
  await page.locator("#btn-undo").click();
  assert.equal(await select("命中修饰").inputValue(), "burst");
  assert.equal(await select("落地粒子").inputValue(), "sparks");
  await page.locator("#btn-redo").click();
  assert.equal(await select("命中修饰").inputValue(), "ripple");

  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("dragon-mix-saved");
  await page.locator("#projSave").click();
  await page.waitForFunction(() => !localStorage.getItem("game-workshop-draft-v1")
    && window.__VF?.S.project.name === "dragon-mix-saved");
  assert.deepEqual((await ws.json("/api/projects/dragon-mix-saved.json")).layers[0].options, {
    diveStop: 4, palette: "violet", bladeStyle: "crescent", particleStyle: "sparks", impactStyle: "ripple",
  });
  await page.reload();
  await openSaved(page, "dragon-mix-saved");
  assert.equal(await palette("紫焰").getAttribute("aria-pressed"), "true");
  for (const [label, value] of combo) assert.equal(await select(label).inputValue(), value);
  await page.waitForFunction((value) => document.querySelector("#vfxgenStatus")?.textContent === value, timing);
});

test("a custom effect can start from a shared swatch and keep edited colors after reload", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const presetId = "vfxgen/water-breath-water-wheel-3d";
  const layer = { id: "wheel", name: "Water wheel", type: "vfxgen", presetId, visible: true, options: {} };
  await ws.json("/api/projects/palette-seed", { name: "palette-seed", version: 2, layers: [layer], activeId: layer.id });
  const page = await browser.newPage();
  const { promise: catalogReady, resolve: releaseCatalog } = Promise.withResolvers();
  await page.route("**/api/catalog", async (route) => {
    await catalogReady;
    await route.continue();
  }, { times: 1 });
  try {
    await page.goto(ws.url);
    assert(await page.locator("#btn-save").isDisabled());
    assert(await page.locator("#btn-works").isDisabled());
  } finally {
    releaseCatalog();
  }
  await openSaved(page, "palette-seed");
  const swatches = page.getByRole("group", { name: "自定义特效配色板" });
  assert.equal(await swatches.getByRole("button").count(), 28);
  assert.equal(await swatches.getByRole("button", { name: "水之呼吸", exact: true }).getAttribute("aria-pressed"), "true");
  const shared = swatches.getByRole("button", { name: "工坊 · ", exact: false }).first();
  await shared.click();
  await page.getByText("编辑色阶", { exact: true }).click();
  const color = page.getByLabel("第 5 阶颜色", { exact: true });
  const before = await color.inputValue();
  await color.fill("#de31a0");
  assert.equal(await color.inputValue(), "#de31a0");
  await page.getByRole("button", { name: "还原当前色板", exact: true }).click();
  assert.equal(await color.inputValue(), before);
  await color.fill("#de31a0");
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("palette-saved");
  await page.locator("#projSave").click();
  await page.waitForFunction(() => window.__VF?.S.project.name === "palette-saved");
  const saved = (await ws.json("/api/projects/palette-saved.json")).layers[0].options;
  assert.match(saved.palette, /^workshop:/);
  assert.equal(saved.paletteColors[4], "#de31a0");
  await page.reload();
  await openSaved(page, "palette-saved");
  await page.getByText("编辑色阶", { exact: true }).click();
  assert.equal(await color.inputValue(), "#de31a0");
  await page.getByRole("button", { name: "恢复预设原色", exact: true }).click();
  assert.equal(await swatches.getByRole("button", { name: "水之呼吸", exact: true }).getAttribute("aria-pressed"), "true");
});

test("browser canvas preview, scoped export and draft recovery follow actual editor actions", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const base = await solidLayer(ws, "base", 4, 3, [
    [[255, 0, 0, 255], 80], [[0, 255, 0, 255], 240], [[255, 255, 255, 255], 120],
  ]);
  const overlay = await solidLayer(ws, "overlay", 2, 1, [[[0, 0, 255, 255], 50]]);
  const hidden = await solidLayer(ws, "hidden", 4, 3, [[[255, 255, 0, 255], 20]]);
  hidden.visible = false;
  await ws.json("/api/projects/browser-seed", { name: "browser-seed", app: "meowa-vfx-local", version: 2,
    layers: [base, overlay, hidden], activeId: base.id, base: { w: 4, h: 3 }, canvas: { w: 3, h: 3, ox: 1, oy: 0, auto: false } });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(ws.url);
  assert.equal(await page.title(), "游戏工坊 · 本地版");
  assert.equal(await page.locator(".brand-name").textContent(), "游戏工坊");
  await openSaved(page, "browser-seed");
  const blue = [0, 0, 255, 255];
  await page.waitForFunction((rgba) => {
    const cv = document.querySelector("#stage-canvas"), zoom = window.__VF.S.zoom;
    return [...cv.getContext("2d").getImageData(0, zoom, 1, 1).data].join() === rgba.join();
  }, blue);
  const exportPixels = async (scope) => {
    await page.locator("#btn-export").click();
    await page.getByRole("button", { name: scope, exact: false }).click();
    const response = page.waitForResponse((r) => r.url().endsWith("/api/export") && r.request().method() === "POST");
    await page.locator("#exportList [data-kind='png-frames']").click();
    const res = await response;
    assert.equal(res.status(), 200);
    const { zip } = await res.json();
    await page.locator("#exportOut a[download]").waitFor();
    await page.locator("#exportClose").click();
    return decodePng(unzip(await ws.bytes(zip))["frames/000.png"]);
  };
  const full = await exportPixels("导出整个画布");
  const single = await exportPixels("导出选中图层");
  assert.deepEqual([full.w, full.h], [3, 3]);
  assert.deepEqual([...full.data.subarray(12, 16)], blue);
  assert.deepEqual([...single.data.subarray(12, 16)], [255, 0, 0, 255]);

  const count = () => page.evaluate(() => window.__VF.S.project.layers.find((l) => l.id === "base")?.srcFrames.length);
  await page.locator("#btn-del-frame").click();
  assert.equal(await count(), 2);
  await page.locator("#btn-undo").click();
  assert.equal(await count(), 3);
  await page.locator("#btn-redo").click();
  assert.equal(await count(), 2);
  await page.locator("#inspector input[type=range]").press("End");
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers[0].srcFrames[0].duration), 500);
  await page.locator("#btn-undo").click();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers[0].srcFrames[0].duration), 240);
  await page.waitForFunction(() => Boolean(localStorage.getItem("game-workshop-draft-v1")));
  await page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem("game-workshop-draft-v1"));
    draft.project.app = "meowa-vfx-local";
    const saved = JSON.parse(draft.saved);
    saved.app = "meowa-vfx-local";
    draft.saved = JSON.stringify(saved);
    localStorage.setItem("meowa-workshop-draft-v1", JSON.stringify(draft));
    localStorage.removeItem("game-workshop-draft-v1");
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await page.locator("#draftRestore").click();
  assert.deepEqual(await page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem("game-workshop-draft-v1"));
    return [draft.project.app, JSON.parse(draft.saved).app, localStorage.getItem("meowa-workshop-draft-v1")];
  }), ["game-workshop-local", "game-workshop-local", null]);
  assert.equal(await count(), 2);
  assert.match(await page.locator("#projName").textContent(), /•/);
  await page.locator("#layerList .layer").filter({ hasText: "overlay" }).locator(".act").click();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 2);
  await page.locator("#btn-undo").click();
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers.length), 3);

  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("browser-saved");
  await page.locator("#projSave").click();
  await page.waitForFunction(() => !localStorage.getItem("game-workshop-draft-v1"));
  await page.reload();
  await openSaved(page, "browser-saved");
  assert.equal((await ws.json("/api/projects/browser-saved.json")).app, "game-workshop-local");
  assert.equal(await count(), 2);
  assert.deepEqual(errors, []);
});

test("effect layer positions follow drag and pixel inputs through undo, crop, export and reload", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const name = "effect-positions";
  const layers = ["长枪横扫", "回旋斩"].map((label, i) => ({
    id: `effect-${i}`, name: label, type: "pixelfx", visible: true,
    presetId: ["melee/spear-sweep", "melee/spin-slash"][i], options: { frameCount: 3 },
  }));
  const base = { w: 260, h: 150 };
  await ws.json(`/api/projects/${name}`, { name, version: 2, layers, activeId: layers[1].id,
    base, canvas: { ...base, ox: 0, oy: 0, auto: false } });
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page, name);
  await page.waitForFunction(() => window.__VF.S.project.layers.every((layer) => layer.render && !layer.pending));

  const x = page.getByRole("spinbutton", { name: "X", exact: true });
  const y = page.getByRole("spinbutton", { name: "Y", exact: true });
  const reset = page.getByRole("button", { name: "重置位置" });
  const expectPosition = async (px, py) => {
    assert.deepEqual([await x.inputValue(), await y.inputValue()], [String(px), String(py)]);
  };
  await expectPosition(0, 0);
  assert(await reset.isDisabled());
  await x.fill("-12");
  await x.press("Enter");
  await y.fill("6");
  await y.press("Tab");
  await expectPosition(-12, 6);

  const canvas = page.locator("#stage-canvas");
  const before = await canvas.evaluate((c) => c.toDataURL());
  const box = await canvas.boundingBox();
  const zoom = await page.evaluate(() => window.__VF.S.zoom);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 7 * zoom, box.y + box.height / 2 - 3 * zoom, { steps: 3 });
  assert.notEqual(await canvas.evaluate((c) => c.toDataURL()), before);
  await page.mouse.up();
  await expectPosition(-5, 3);
  await page.locator("#btn-undo").click();
  await expectPosition(-12, 6);
  await page.locator("#btn-redo").click();
  await expectPosition(-5, 3);
  await page.locator("#layerList .layer").filter({ hasText: "长枪横扫" }).click();
  await expectPosition(0, 0);
  await page.locator("#layerList .layer").filter({ hasText: "回旋斩" }).click();
  await reset.click();
  await expectPosition(0, 0);
  await page.locator("#btn-undo").click();
  await expectPosition(-5, 3);

  await page.getByRole("button", { name: "裁剪空白" }).click();
  const geometry = await page.evaluate(() => {
    const { base, canvas, layers } = window.__VF.S.project;
    return { base, canvas, frames: layers.map((layer) => layer.render.frames[0]) };
  });
  const expectExport = async (scope) => {
    await page.locator("#btn-export").click();
    await page.getByRole("button", { name: scope }).click();
    const response = page.waitForResponse((r) => r.url().endsWith("/api/export") && r.request().method() === "POST");
    await page.locator("#exportList [data-kind='png-frames']").click();
    const res = await response;
    assert.equal(res.status(), 200);
    const { zip } = await res.json();
    await page.locator("#exportOut a[download]").waitFor();
    await page.locator("#exportClose").click();
    return { request: res.request().postDataJSON().project, png: decodePng(unzip(await ws.bytes(zip))["frames/000.png"]) };
  };
  const { canvas: crop, frames } = geometry;
  assert(crop.w < base.w && crop.h < base.h);
  const pos = frames.map((frame, i) => [Math.round((base.w - frame.w) / 2) - crop.ox - 5 * i,
    Math.round((base.h - frame.h) / 2) - crop.oy + 3 * i]);
  const full = await expectExport("导出整个画布");
  const single = await expectExport("导出选中图层");
  assert.deepEqual(full.request.composition.tracks.map(([f]) => [f.x, f.y]), pos);
  assert.deepEqual([single.request.canvas.ox, single.request.canvas.oy], pos[1].map((n) => -n));
  for (const { png } of [full, single]) {
    assert.deepEqual([png.w, png.h], [crop.w, crop.h]);
    assert(png.data.some((value, i) => i % 4 === 3 && value > 0));
  }

  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill(`${name}-saved`);
  await page.locator("#projSave").click();
  await page.waitForFunction(() => !localStorage.getItem("game-workshop-draft-v1"));
  assert.deepEqual((await ws.json(`/api/projects/${name}-saved.json`)).layers[1].position, { x: -5, y: 3 });
  await page.reload();
  await openSaved(page, `${name}-saved`);
  await expectPosition(-5, 3);
});

test("merge bakes only the chosen effect and undo restores both original mounts and source frames", { timeout: 30_000 }, async (t) => {
  const ws = await startWorkshop(t);
  const browser = await browserFor(t);
  const base = await solidLayer(ws, "model", 4, 4, [[[255, 0, 0, 255], 80], [[0, 255, 0, 255], 80]]);
  const effect = (id, type, fxId) => ({
    id, type, name: id, presetId: "layerfx/" + fxId, targetId: base.id, visible: true,
    options: { fxId, params: fxId === "glow" ? { intensity: 1 } : {}, from: 0, to: null, reverse: false, hold: true },
  });
  const flash = effect("flash-test", "layerfx", "hit-flash");
  const glow = effect("glow-test", "glow", "glow");
  await ws.json("/api/projects/merge-seed", { name: "merge-seed", version: 2, layers: [base, flash, glow], activeId: flash.id });
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const applied = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/apply")) applied.push(r.postDataJSON().project.effects.map((f) => f.fxId));
  });
  await page.goto(ws.url);
  await openSaved(page, "merge-seed");
  await page.waitForFunction(() => {
    const layer = window.__VF?.S.project.layers[0];
    return layer && !layer.pending && (layer.composite || layer.error);
  });
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers[0].error), null);
  // The library may already have requested the same composite for its poster.
  assert.deepEqual(applied.at(-1), ["hit-flash","glow"]);
  applied.length = 0;
  await page.getByRole("button", { name: "合并到图层" }).click();
  await page.waitForFunction(() => window.__VF.S.project.layers.length === 2 && !window.__VF.S.project.layers[0].pending);
  assert.deepEqual(applied, [["hit-flash"], ["glow"]]);
  assert.notEqual(await page.evaluate(() => window.__VF.S.project.layers[0].assetId), base.assetId);
  await page.locator("#btn-undo").click();
  assert.deepEqual(await page.evaluate(() => window.__VF.S.project.layers.map((l) => l.id)), [base.id, flash.id, glow.id]);
  assert.equal(await page.evaluate(() => window.__VF.S.project.layers[0].assetId), base.assetId);
});

test("storage controls protect saves, open history, round-trip a package and manage cache", {timeout:30000}, async t=>{
  const ws = await startWorkshop(t);
  const layer = await solidLayer(ws,"sample",4,4,[[[10,20,30,255],40],[[30,50,70,255],80]]);
  const doc = {name:"work",layers:[layer],activeId:layer.id};
  await ws.json("/api/projects/work",doc);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(ws.url);
  await openSaved(page,"work");
  await page.locator("#strip .cell").first().click();
  await page.locator("#btn-del-frame").click();
  await page.locator("#btn-save").click();
  const dismiss = page.waitForEvent("dialog").then(d=>d.dismiss());
  await page.locator("#projSave").click();
  await dismiss;
  await page.waitForFunction(()=>!document.querySelector("#projSave").disabled);
  assert.equal((await ws.json("/api/projects/work")).layers[0].srcFrames.length,2);
  page.once("dialog",d=>d.accept());
  await page.locator("#projSave").click();
  await page.locator("#projectMask").waitFor({state:"hidden"});
  assert.equal((await ws.json("/api/projects/work")).layers[0].srcFrames.length,1);
  await page.locator("#btn-works").click();
  await page.locator("#cacheSettings").click();
  await page.locator("#workDetails .cache-size").filter({hasText:"MB"}).waitFor();
  await page.locator("#workDialogClose").click();
  await page.getByRole("button",{name:"历史",exact:true}).click();
  await page.getByRole("button",{name:"打开副本"}).click();
  await page.waitForFunction(()=>window.__VF.S.project.layers[0].srcFrames.length===2);
  assert.match(await page.locator("#projName").textContent(),/•/);
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill("work copy");
  await page.locator("#projCopy").click();
  await page.locator("#projectMask").waitFor({state:"hidden"});
  assert.equal((await ws.json("/api/projects/work%20copy")).layers[0].srcFrames.length,2);
  await page.locator("#btn-save").click();
  const download = page.waitForEvent("download");
  await page.locator("#projectPack").click();
  const packagePath = await (await download).path();
  await page.locator("#projectClose").click();
  await page.locator("#btn-works").click();
  await page.locator("#packageInput").setInputFiles({name:"work.gwork",mimeType:"application/zip",buffer:await readFile(packagePath)});
  await page.locator("#workMask").waitFor({state:"hidden"});
  assert.notEqual(await page.evaluate(()=>window.__VF.S.project.layers[0].assetId),layer.assetId);
  assert.deepEqual(errors,[]);
});

test("deleting frame two of the saved trail demo keeps the final pose renderable", {timeout:25000}, async t=>{
  const ws = await startWorkshop(t);
  const {cp} = await import("node:fs/promises");
  const project = JSON.parse(await readFile(new URL("../projects/演示-挥剑拖尾.json",import.meta.url)));
  const image = project.layers.find(l=>l.type==="image");
  project.activeId = image.id;
  await cp(new URL("../assets/"+image.assetId,import.meta.url),ws.root+"/assets/"+image.assetId,{recursive:true});
  await ws.json("/api/projects/"+encodeURIComponent(project.name),project);
  const browser = await browserFor(t);
  const page = await browser.newPage();
  await page.goto(ws.url);
  await openSaved(page,project.name);
  const ready = () => page.waitForFunction(()=>window.__VF.S.project.layers.every(l=>!l.pending));
  await ready();
  await page.locator("#strip .cell").nth(1).click();
  await page.locator("#btn-del-frame").click();
  await ready();
  const pose = () => page.evaluate(()=>window.__VF.S.project.layers.find(l=>l.type==="trail").options.keys.map(k=>k.index));
  assert.deepEqual(await pose(),[11,12,13,14,15,16,17,18,19]);
  assert.equal(await page.evaluate(()=>window.__VF.S.project.layers.find(l=>l.type==="image").composite?.frames.length),31);
  await page.locator("#btn-undo").click();
  await ready();
  assert.deepEqual(await pose(),[12,13,14,15,16,17,18,19,20]);
});

test("saved composites share posters, originals, mount bindings and deletion state", {timeout:35000}, async t=>{
  const ws=await startWorkshop(t);
  const layer=await solidLayer(ws,"base",8,8,[[[255,0,0,255],60],[[0,0,0,0],60],[[0,0,255,255],60]]);
  layer.position={x:1,y:-1};
  const effect={id:"halo",name:"发光",type:"glow",targetId:layer.id,presetId:"layerfx/glow",options:{fxId:"glow",params:{}}};
  const doc={name:"组合样本",layers:[layer,effect],activeId:layer.id};
  const file="/api/projects/"+encodeURIComponent(doc.name);
  await ws.json(file,doc);
  const browser=await browserFor(t);
  const page=await browser.newPage();
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(ws.url+"/#works");
  const card=page.locator(".work-card");
  await page.waitForFunction(()=>document.querySelector(".work-mark img")?.naturalWidth);
  const poster=await card.locator("img").getAttribute("src");
  assert(decodePng(Buffer.from(poster.split(",")[1],"base64")).data.some((n,i)=>i%4===3 && n));
  await card.hover();
  await card.locator("canvas").waitFor();
  await page.locator("#workClose").click();
  const open=async()=>{
    await page.locator("#tabs").getByRole("button",{name:"工坊原创",exact:true}).click();
    await page.locator("#pickerSearch").fill(doc.name);
    await page.waitForFunction(()=>window.__VF.S.picker.originalsStatus==="ready");
  };
  await open();
  const item=page.locator("#pickerGroups .card");
  assert.equal(await item.count(),1);
  const id=await item.getAttribute("data-pid");
  await page.waitForFunction(()=>document.querySelector("#pickerGroups .thumb img")?.naturalWidth);
  assert.equal(await item.locator("img").getAttribute("src"),poster);
  const categories=await ws.json("/api/original-categories",{action:"create",name:"收藏"});
  await ws.json("/api/original-categories",{action:"assign",categoryId:categories.categories[0].id,ids:[id]});
  await item.dblclick();
  await open();
  await item.dblclick();
  const layers=await page.evaluate(()=>window.__VF.S.project.layers.map(({id,targetId,position})=>({id,targetId,position})));
  assert.equal(layers.length,4);
  assert.equal(new Set(layers.map(l=>l.id)).size,4);
  assert.equal(layers[1].targetId,layers[0].id);
  assert.equal(layers[3].targetId,layers[2].id);
  assert.deepEqual(layers[2].position,layer.position);
  await open();
  page.once("dialog",d=>d.accept());
  await item.getByRole("button",{name:/删除原创/}).click();
  await item.waitFor({state:"detached"});
  await page.locator("#pickerClose").click();
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill(doc.name);
  page.once("dialog",d=>d.accept());
  await page.locator("#projSave").click();
  await page.locator("#projectMask").waitFor({state:"hidden"});
  assert.equal((await ws.json(file)).originalId,id);
  await open();
  assert.equal(await item.count(),0);
  await page.locator("#pickerClose").click();
  await page.locator("#btn-save").click();
  await page.locator("#projInput").fill(doc.name+"副本");
  await page.locator("#projCopy").click();
  await page.locator("#projectMask").waitFor({state:"hidden"});
  await open();
  assert.equal(await item.count(),1);
  assert.notEqual(await item.getAttribute("data-pid"),id);
  assert.deepEqual(errors,[]);
});
