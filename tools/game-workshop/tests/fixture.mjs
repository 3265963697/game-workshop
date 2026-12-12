import { once } from "node:events";
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import assert from "node:assert/strict";
import { encodePng } from "../lib/png.mjs";

const source = fileURLToPath(new URL("../", import.meta.url));

export async function startWorkshop(t) {
  const base = await realpath(tmpdir());
  const temp = await mkdtemp(path.join(base, "game-workshop-test-"));
  const root = path.join(temp, "game-workshop");
  let server;
  async function stopServer() {
    if (server && server.exitCode === null && server.signalCode === null) {
      const done = once(server, "exit");
      server.kill();
      await done;
    }
  }
  t.after(async () => {
    await stopServer();
    const target = await realpath(temp);
    assert.equal(path.dirname(target), base);
    assert(path.basename(target).startsWith("game-workshop-test-"));
    await rm(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  });
  await mkdir(root);
  await Promise.all([
    ...["app", "lib", "server.mjs", "cli.cjs", "package.json", "godot-sources.zip"].map((f) =>
      cp(path.join(source, f), path.join(root, f), { recursive: true })),
    ...["core", "foley", "fx", "lib", "recipes", "tools"].map((f) =>
      cp(path.resolve(source, "../vfx-gen", f), path.join(temp, "vfx-gen", f), { recursive: true })),
  ]);
  function launchServer() {
    server = spawn(process.execPath, ["server.mjs", "--host", "127.0.0.1", "--port", "0"], { cwd: root, windowsHide: true });
    return new Promise((resolve, reject) => {
      let out = "", errors = "";
      const timeout = setTimeout(() => reject(new Error("Workshop did not start: " + errors)), 8000);
      server.stderr.on("data", (b) => { errors += b; });
      server.once("error", (error) => { clearTimeout(timeout); reject(error); });
      server.once("exit", (code) => { clearTimeout(timeout); reject(new Error(`Workshop exited ${code}: ${errors}`)); });
      server.stdout.on("data", (b) => {
        out += b;
        const match = out.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timeout); resolve(match[0]); }
      });
    });
  }
  let url = await launchServer();
  const req = (route, data) => fetch(url + route, data === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
  });
  const json = async (route, data) => {
    const res = await req(route, data);
    const body = await res.json();
    assert(res.ok, `${route}: ${res.status} ${body.error || ""}`);
    return body;
  };
  const bytes = async (route) => {
    const res = await req(route);
    assert(res.ok, route);
    return Buffer.from(await res.arrayBuffer());
  };
  return {
    get url() { return url; },
    root, req, json, bytes,
    async restart() { await stopServer(); url = await launchServer(); },
  };
}

export function unzip(buf) {
  const files = {};
  for (let i = 0; buf.readUInt32LE(i) === 0x04034b50;) {
    const method = buf.readUInt16LE(i + 8), size = buf.readUInt32LE(i + 18);
    const len = buf.readUInt16LE(i + 26), extra = buf.readUInt16LE(i + 28);
    const name = buf.toString("utf8", i + 30, i + 30 + len);
    const start = i + 30 + len + extra;
    const data = buf.subarray(start, start + size);
    files[name] = method === 0 ? data : inflateRawSync(data);
    i = start + size;
  }
  return files;
}

export function swordPng() {
  const w = 14, h = 37;
  const data = Buffer.alloc(w * h * 4);
  for (let y = 2; y <= 34; y++) {
    const half = y === 28 ? 5 : y > 28 || y < 5 ? 1 : 2;
    for (let x = 7 - half; x <= 7 + half; x++) data.set([251, 9, 208, 255], (y * w + x) * 4);
  }
  return encodePng({ w, h, data });
}

export async function solidLayer(workshop, name, w, h, frames) {
  const uploaded = await workshop.json("/api/assets", {
    name, frames: frames.map(([rgba, duration]) => {
      const data = Buffer.alloc(w * h * 4).fill(Buffer.from(rgba));
      return { dataUrl: "data:image/png;base64," + encodePng({ w, h, data }).toString("base64"), duration };
    }),
  });
  return {
    id: name, assetId: uploaded.id, name, type: "image", visible: true,
    srcFrames: uploaded.frames.map((f) => ({ ...f, url: "/" + f.path })),
  };
}
