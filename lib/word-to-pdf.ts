// Word (.docx) contracts → PDF, so they can be signed like an uploaded PDF.
//
// Keeps what a contract depends on: every word, clause numbering as Word
// shows it (1.1, (a), iv.), bold/italic/underline, alignment, indents, tabs
// and blanks, tables, pictures, page breaks and the letterhead. Line and page
// breaks can differ slightly from Word, so the owner checks the pages before
// signing. Content this can't reproduce is refused with a reason instead of
// being dropped: a clause must never disappear from a contract unnoticed.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { DOMParser, type Element as XElement } from "@xmldom/xmldom";
import JSZip from "jszip";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { ContractPdfError, MAX_CONTRACT_PAGES } from "@/lib/contract-pdf";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MAX_UNZIPPED = 40 * 1024 * 1024;
/** The signature band sits at the foot of the page; text stays above it. */
const SIGNATURE_SPACE = 70;
const SAVE_AS_PDF = "In Word, use File › Save As › PDF and upload that instead.";
const refuse = (what: string) => new ContractPdfError(`This Word file has ${what}, which can't be converted exactly. ${SAVE_AS_PDF}`);

// ─── XML helpers ─────────────────────────────────────────────────────────────

type El = XElement;
const kids = (el: El | null | undefined): El[] => {
  const out: El[] = [];
  for (let n = el?.firstChild ?? null; n; n = n.nextSibling) if (n.nodeType === 1) out.push(n as unknown as El);
  return out;
};
const local = (el: El) => el.localName ?? el.nodeName;
const kid = (el: El | null | undefined, name: string) => kids(el).find((k) => local(k) === name) ?? null;
const attr = (el: El | null | undefined, name: string): string | null => {
  if (!el) return null;
  return el.getAttributeNS(W_NS, name) || el.getAttribute(`w:${name}`) || null;
};
const num = (v: string | null): number | null => (v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const tw = (v: string | null): number | null => { const n = num(v); return n == null ? null : n / 20; }; // twips → points
const all = (el: El, name: string): El[] => Array.from(el.getElementsByTagName(name)) as unknown as El[];
/** <w:b/> is on; <w:b w:val="0"/> is off; missing inherits. */
const toggle = (el: El | null): boolean | undefined => (el ? !["0", "false", "off", "none"].includes(attr(el, "val") ?? "1") : undefined);

// ─── Formatting ──────────────────────────────────────────────────────────────

interface RunFmt { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; caps?: boolean; hidden?: boolean; size?: number; font?: string; color?: string; raise?: "superscript" | "subscript" }
interface Tab { pos: number; kind: string; leader: string | null }
interface ParaFmt { align?: string; left?: number; right?: number; first?: number; before?: number; after?: number; line?: number; lineRule?: string; contextual?: boolean; pageBreakBefore?: boolean; numId?: string; ilvl?: number; tabs?: Tab[]; ruleAbove?: boolean; ruleBelow?: boolean }

const merge = <T extends object>(...parts: (T | undefined)[]): T => {
  const out = {} as Record<string, unknown>;
  for (const p of parts) for (const [k, v] of Object.entries(p ?? {})) if (v !== undefined) out[k] = v;
  return out as T;
};

function runFmt(rPr: El | null, theme: Record<string, string>): RunFmt {
  if (!rPr) return {};
  const fonts = kid(rPr, "rFonts");
  const themed = attr(fonts, "asciiTheme");
  const u = kid(rPr, "u");
  const size = num(attr(kid(rPr, "sz"), "val"));
  const color = attr(kid(rPr, "color"), "val");
  const raise = attr(kid(rPr, "vertAlign"), "val");
  const caps = toggle(kid(rPr, "caps")) ?? toggle(kid(rPr, "smallCaps"));
  return {
    bold: toggle(kid(rPr, "b")), italic: toggle(kid(rPr, "i")), underline: toggle(u),
    strike: toggle(kid(rPr, "strike")) ?? toggle(kid(rPr, "dstrike")), caps, hidden: toggle(kid(rPr, "vanish")),
    size: size ? size / 2 : undefined,
    font: (themed ? theme[themed.startsWith("major") ? "major" : "minor"] : null) ?? attr(fonts, "ascii") ?? attr(fonts, "hAnsi") ?? undefined,
    color: color && /^[0-9a-f]{6}$/i.test(color) ? color : undefined,
    raise: raise === "superscript" || raise === "subscript" ? raise : undefined,
  };
}

function paraFmt(pPr: El | null): ParaFmt {
  if (!pPr) return {};
  const ind = kid(pPr, "ind");
  const sp = kid(pPr, "spacing");
  const numPr = kid(pPr, "numPr");
  const hanging = tw(attr(ind, "hanging"));
  const tabs = kid(pPr, "tabs");
  const bdr = kid(pPr, "pBdr");
  const rule = (side: string) => { const b = kid(bdr, side); return b ? !["nil", "none"].includes(attr(b, "val") ?? "none") : undefined; };
  return {
    align: attr(kid(pPr, "jc"), "val") ?? undefined,
    left: tw(attr(ind, "left") ?? attr(ind, "start")) ?? undefined,
    right: tw(attr(ind, "right") ?? attr(ind, "end")) ?? undefined,
    first: hanging != null ? -hanging : tw(attr(ind, "firstLine")) ?? undefined,
    before: tw(attr(sp, "before")) ?? undefined,
    after: tw(attr(sp, "after")) ?? undefined,
    line: num(attr(sp, "line")) ?? undefined,
    lineRule: attr(sp, "line") ? attr(sp, "lineRule") ?? "auto" : undefined,
    contextual: toggle(kid(pPr, "contextualSpacing")),
    pageBreakBefore: toggle(kid(pPr, "pageBreakBefore")),
    numId: attr(kid(numPr, "numId"), "val") ?? undefined,
    ilvl: num(attr(kid(numPr, "ilvl"), "val")) ?? undefined,
    ruleAbove: rule("top"), ruleBelow: rule("bottom"),
    tabs: tabs ? kids(tabs).map((t) => ({ pos: tw(attr(t, "pos")) ?? 0, kind: attr(t, "val") ?? "left", leader: attr(t, "leader") })) : undefined,
  };
}

// ─── Numbering ───────────────────────────────────────────────────────────────

interface Level { fmt: string; text: string; start: number; suff: string; para: ParaFmt; run: RunFmt; style: string | null; legal: boolean }

function roman(n: number): string {
  let out = "";
  for (const [v, s] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) while (n >= v) { out += s; n -= v; }
  return out;
}
const ones = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const ordinals = ["zeroth", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth"];
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One list number the way Word writes it. Exported for tests. */
export function formatNumber(n: number, fmt: string): string {
  switch (fmt) {
    case "decimal": return String(n);
    case "decimalZero": return String(n).padStart(2, "0");
    case "lowerRoman": return roman(n);
    case "upperRoman": return roman(n).toUpperCase();
    case "lowerLetter": case "upperLetter": {
      if (n < 1) return String(n);
      const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
      return fmt === "upperLetter" ? s.toUpperCase() : s;
    }
    case "ordinal": return `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
    case "cardinalText": if (ones[n]) return title(ones[n]); break;
    case "ordinalText": if (ordinals[n]) return title(ordinals[n]); break;
    case "none": return "";
  }
  throw refuse(`a list numbering style ("${fmt}")`);
}

// ─── Document model ──────────────────────────────────────────────────────────

type Atom =
  | { t: "text"; s: string; f: RunFmt }
  | { t: "tab"; f: RunFmt }
  | { t: "br" }
  | { t: "page" }
  | { t: "img"; img: PDFImage; w: number; h: number };
interface Para { kind: "p"; fmt: ParaFmt; atoms: Atom[]; base: RunFmt; style: string | null }
interface Cell { blocks: Block[]; span: number; merged: boolean; continues: boolean }
interface Table { kind: "t"; cols: number[]; rows: { cells: Cell[]; minH: number; skip: number }[]; borders: boolean; indent: number; align: string | null }
type Block = Para | Table | { kind: "break" };

/** One unbreakable strip of the page: a line of text, or a table row. */
interface Box { h: number; before: number; draw: (page: PDFPage, x: number, top: number) => void; newPage?: boolean }

const SYMBOLS: Record<string, string> = { F0B7: "•", F0A7: "▪", F0A8: "☐", F06F: "☐", F071: "☐", F0FE: "☑", F0FD: "☒", F0FC: "[x]", F0D8: "›", F076: "•", F02D: "-" };
/** Characters drawn as plain text because ordinary text fonts don't have them. */
const STAND_IN: Record<string, string> = { "☐": "[  ]", "☑": "[x]", "☒": "[x]", "✓": "[x]", "✔": "[x]", "\u2011": "-", "\u00A0": "\u00A0", "\uF0B7": "•", "\uF0A7": "▪", "\uF0A8": "[  ]" };
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

class Converter {
  private notes = new Set<string>();
  private theme: Record<string, string> = { major: "Calibri", minor: "Calibri" };
  private docRun: RunFmt = {};
  private docPara: ParaFmt = {};
  private styles = new Map<string, { basedOn: string | null; para: ParaFmt; run: RunFmt; type: string | null; borders: boolean }>();
  private defaultStyle: string | null = null;
  private nums = new Map<string, { abstract: string; levels: Level[]; restarts: Map<number, number> }>();
  private counters = new Map<string, number[]>();
  private started = new Set<string>();
  private fonts = new Map<string, { font: PDFFont; has: Set<number> }>();
  private fontFiles = new Map<string, Promise<Buffer>>();

  constructor(private zip: JSZip, private pdf: PDFDocument) {}

  private async xml(path: string): Promise<El | null> {
    const f = this.zip.file(path);
    if (!f) return null;
    const doc = new DOMParser({ onError: (level, msg) => { if (level !== "warning") throw new Error(msg); } }).parseFromString(await f.async("string"), "text/xml");
    return doc.documentElement as unknown as El;
  }

  private async rels(part: string): Promise<Map<string, string>> {
    const root = await this.xml(part.replace(/([^/]+)$/, "_rels/$1.rels"));
    const out = new Map<string, string>();
    for (const r of kids(root)) {
      if (r.getAttribute("TargetMode") === "External") continue;
      const target = r.getAttribute("Target") ?? "";
      out.set(r.getAttribute("Id") ?? "", target.startsWith("/") ? target.slice(1) : `word/${target}`);
    }
    return out;
  }

  private async loadStyles() {
    const theme = await this.xml("word/theme/theme1.xml");
    if (theme) for (const k of ["major", "minor"] as const) {
      const latin = kid(all(theme, `a:${k}Font`)[0], "latin")?.getAttribute("typeface");
      if (latin) this.theme[k] = latin;
    }
    const root = await this.xml("word/styles.xml");
    const defaults = kid(root, "docDefaults");
    this.docRun = runFmt(kid(kid(defaults, "rPrDefault"), "rPr"), this.theme);
    this.docPara = paraFmt(kid(kid(defaults, "pPrDefault"), "pPr"));
    for (const s of kids(root)) {
      if (local(s) !== "style") continue;
      const id = attr(s, "styleId") ?? "";
      const type = attr(s, "type");
      if (type === "paragraph" && attr(s, "default") === "1") this.defaultStyle = id;
      this.styles.set(id, { basedOn: attr(kid(s, "basedOn"), "val"), para: paraFmt(kid(s, "pPr")), run: runFmt(kid(s, "rPr"), this.theme), type, borders: hasBorders(kid(kid(s, "tblPr"), "tblBorders")) });
    }
  }

  private chain(id: string | null) {
    const out: { para: ParaFmt; run: RunFmt; borders: boolean }[] = [];
    const seen = new Set<string>();
    for (let cur = id; cur && !seen.has(cur); cur = this.styles.get(cur)?.basedOn ?? null) {
      seen.add(cur);
      const s = this.styles.get(cur);
      if (s) out.unshift(s);
    }
    return out;
  }

  private async loadNumbering() {
    const root = await this.xml("word/numbering.xml");
    if (!root) return;
    const level = (l: El): Level => {
      // Newer number formats are wrapped with a fallback for older programs.
      const fmtEl = kid(l, "numFmt") ?? all(l, "w:numFmt")[0] ?? null;
      return {
        fmt: attr(fmtEl, "val") ?? "decimal", text: attr(kid(l, "lvlText"), "val") ?? "", start: num(attr(kid(l, "start"), "val")) ?? 0,
        suff: attr(kid(l, "suff"), "val") ?? "tab", para: paraFmt(kid(l, "pPr")), run: runFmt(kid(l, "rPr"), this.theme),
        style: attr(kid(l, "pStyle"), "val"), legal: toggle(kid(l, "isLgl")) ?? false,
      };
    };
    const abstracts = new Map<string, { levels: Level[]; link: string | null; def: string | null }>();
    for (const a of kids(root)) if (local(a) === "abstractNum") {
      const levels: Level[] = [];
      for (const l of kids(a)) if (local(l) === "lvl") levels[num(attr(l, "ilvl")) ?? 0] = level(l);
      abstracts.set(attr(a, "abstractNumId") ?? "", { levels, link: attr(kid(a, "numStyleLink"), "val"), def: attr(kid(a, "styleLink"), "val") });
    }
    for (const n of kids(root)) if (local(n) === "num") {
      let abstract = attr(kid(n, "abstractNumId"), "val") ?? "";
      const link = abstracts.get(abstract)?.link;
      if (link) abstract = [...abstracts].find(([, a]) => a.def === link)?.[0] ?? abstract;
      const levels = [...(abstracts.get(abstract)?.levels ?? [])];
      const restarts = new Map<number, number>();
      for (const o of kids(n)) if (local(o) === "lvlOverride") {
        const i = num(attr(o, "ilvl")) ?? 0;
        const own = kid(o, "lvl");
        if (own) levels[i] = level(own);
        const s = num(attr(kid(o, "startOverride"), "val"));
        if (s != null) restarts.set(i, s);
      }
      this.nums.set(attr(n, "numId") ?? "", { abstract, levels, restarts });
    }
  }

  /** Advance the list and return this paragraph's label, e.g. "3.2" or "(b)". */
  private label(numId: string, ilvl: number): string {
    const n = this.nums.get(numId)!;
    const c = this.counters.get(n.abstract) ?? [];
    this.counters.set(n.abstract, c);
    if (!this.started.has(numId)) {
      this.started.add(numId);
      for (const [i, s] of n.restarts) { c[i] = s - 1; c.length = Math.max(c.length, i + 1); }
    }
    for (let i = 0; i < ilvl; i++) c[i] ??= n.levels[i]?.start ?? 1;
    c[ilvl] = c[ilvl] == null ? n.levels[ilvl].start : c[ilvl] + 1;
    c.length = ilvl + 1; // deeper levels start over
    const lvl = n.levels[ilvl];
    if (lvl.fmt === "bullet") return lvl.text ? STAND_IN[lvl.text] ?? (/[\uE000-\uF8FF]/.test(lvl.text) ? "•" : lvl.text) : "";
    return lvl.text.replace(/%([1-9])/g, (_, d) => {
      const i = Number(d) - 1;
      const l = n.levels[i];
      return l ? formatNumber(c[i] ?? l.start, lvl.legal && l.fmt !== "none" ? "decimal" : l.fmt) : "";
    });
  }

  // ── Reading ──

  private checkSupported(root: El, main: boolean) {
    const has = (n: string) => all(root, n).length > 0;
    if (["w:ins", "w:del", "w:moveFrom", "w:moveTo"].some(has)) throw new ContractPdfError("This Word file still has tracked changes. Accept or reject them in Word (Review › Accept All), save, and upload it again.");
    if (has("w:txbxContent")) throw refuse("text boxes");
    if (has("w:footnoteReference") || has("w:endnoteReference")) throw refuse("footnotes or endnotes");
    if (has("m:oMath")) throw refuse("equations");
    if (has("w:object") || has("w:altChunk") || has("w:subDoc")) throw refuse("embedded objects");
    if (main && has("w:framePr")) throw refuse("text frames");
  }

  private async blocks(parent: El, rels: Map<string, string>): Promise<Block[]> {
    const out: Block[] = [];
    for (const el of kids(parent)) {
      switch (local(el)) {
        case "p": {
          out.push(await this.para(el, rels));
          const sect = kid(kid(el, "pPr"), "sectPr");
          if (sect && attr(kid(sect, "type"), "val") !== "continuous") out.push({ kind: "break" });
          break;
        }
        case "tbl": out.push(await this.table(el, rels)); break;
        case "sdt": out.push(...(await this.blocks(kid(el, "sdtContent") ?? el, rels))); break;
        case "customXml": case "smartTag": out.push(...(await this.blocks(el, rels))); break;
      }
    }
    return out;
  }

  private async para(p: El, rels: Map<string, string>): Promise<Para> {
    const pPr = kid(p, "pPr");
    const style = attr(kid(pPr, "pStyle"), "val") ?? this.defaultStyle;
    const chain = this.chain(style);
    const direct = paraFmt(pPr);
    const styled = merge<ParaFmt>(this.docPara, ...chain.map((s) => s.para));
    const base = merge<RunFmt>(this.docRun, ...chain.map((s) => s.run));
    const numId = direct.numId ?? styled.numId;
    const atoms: Atom[] = [];
    let fmt = merge<ParaFmt>(styled, direct);
    const n = numId && numId !== "0" ? this.nums.get(numId) : undefined;
    if (n) {
      const byStyle = direct.numId == null ? n.levels.findIndex((l) => l && l.style && l.style === style) : -1;
      const ilvl = direct.ilvl ?? (byStyle >= 0 ? byStyle : styled.ilvl ?? 0);
      const lvl = n.levels[ilvl];
      if (lvl) {
        // The list's indent beats the style's when the list is applied directly.
        fmt = direct.numId != null ? merge<ParaFmt>(styled, lvl.para, direct) : merge<ParaFmt>(this.docPara, lvl.para, ...chain.map((s) => s.para), direct);
        const text = this.label(numId!, ilvl);
        if (text) {
          const markFmt = merge<RunFmt>(base, runFmt(kid(pPr, "rPr"), this.theme), lvl.run, { underline: lvl.run.underline ?? false });
          if (lvl.fmt === "bullet") markFmt.font = base.font;
          atoms.push({ t: "text", s: text, f: markFmt });
          if (lvl.suff === "tab") atoms.push({ t: "tab", f: {} });
          else if (lvl.suff === "space") atoms.push({ t: "text", s: " ", f: base });
        }
      }
    }
    await this.inline(p, base, rels, atoms);
    return { kind: "p", fmt, atoms, base: merge<RunFmt>(base, runFmt(kid(pPr, "rPr"), this.theme)), style };
  }

  private async inline(parent: El, base: RunFmt, rels: Map<string, string>, out: Atom[]) {
    for (const el of kids(parent)) {
      switch (local(el)) {
        case "r": {
          const rPr = kid(el, "rPr");
          const f = merge<RunFmt>(base, ...this.chain(attr(kid(rPr, "rStyle"), "val")).map((s) => s.run), runFmt(rPr, this.theme));
          if (!f.hidden) await this.run(el, f, rels, out);
          break;
        }
        case "hyperlink": case "smartTag": case "fldSimple": case "customXml": case "dir": case "bdo":
          await this.inline(el, base, rels, out); break;
        case "sdt": await this.inline(kid(el, "sdtContent") ?? el, base, rels, out); break;
      }
    }
  }

  private async run(r: El, f: RunFmt, rels: Map<string, string>, out: Atom[]) {
    for (const el of kids(r)) {
      switch (local(el)) {
        case "t": {
          const s = (el.textContent ?? "").replace(INVISIBLE, "").replace(/[\r\n\t]/g, " ");
          if (s) out.push({ t: "text", s: f.caps ? s.toUpperCase() : s, f });
          break;
        }
        case "tab": case "ptab": out.push({ t: "tab", f }); break;
        case "br": out.push({ t: attr(el, "type") === "page" ? "page" : "br" }); break;
        case "cr": out.push({ t: "br" }); break;
        case "noBreakHyphen": out.push({ t: "text", s: "-", f }); break;
        case "sym": {
          const s = SYMBOLS[(attr(el, "char") ?? "").toUpperCase()];
          if (!s) throw refuse("special symbols");
          out.push({ t: "text", s, f });
          break;
        }
        case "drawing": case "pict": await this.picture(el, rels, out); break;
        case "AlternateContent": {
          const pick = kids(el).find((k) => local(k) === "Choice") ?? kid(el, "Fallback");
          if (pick) await this.run(pick, f, rels, out);
          break;
        }
      }
    }
  }

  private async picture(el: El, rels: Map<string, string>, out: Atom[]) {
    const blips = all(el, "a:blip");
    if (blips.length === 0) {
      if (all(el, "v:imagedata").length) throw refuse("an old-style picture");
      if (all(el, "c:chart").length || all(el, "dgm:relIds").length) throw refuse("a chart or diagram");
      this.notes.add("Drawn lines or shapes weren't copied.");
      return;
    }
    if (blips.length > 1) throw refuse("grouped pictures");
    const target = rels.get(blips[0].getAttribute("r:embed") ?? "");
    const file = target ? this.zip.file(target) : null;
    if (!file) throw refuse("a linked picture");
    const bytes = await file.async("uint8array");
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!png && !jpg) throw refuse("a picture that isn't JPG or PNG");
    const img = png ? await this.pdf.embedPng(bytes) : await this.pdf.embedJpg(bytes);
    const ext = all(el, "wp:extent")[0];
    const emu = (a: string) => (num(ext?.getAttribute(a) ?? null) ?? 0) / 12700;
    out.push({ t: "img", img, w: emu("cx") || img.width * 0.75, h: emu("cy") || img.height * 0.75 });
  }

  private async table(tbl: El, rels: Map<string, string>): Promise<Table> {
    const pr = kid(tbl, "tblPr");
    const own = kid(pr, "tblBorders");
    const borders = own ? hasBorders(own) : this.chain(attr(kid(pr, "tblStyle"), "val")).some((s) => s.borders) || all(tbl, "w:tcBorders").some(hasBorders);
    const cols = kids(kid(tbl, "tblGrid")).map((g) => tw(attr(g, "w")) ?? 0);
    const rows: Table["rows"] = [];
    const rowEls = kids(tbl).flatMap((k) => (local(k) === "tr" ? [k] : local(k) === "sdt" ? kids(kid(k, "sdtContent")).filter((x) => local(x) === "tr") : []));
    for (const tr of rowEls) {
      const trPr = kid(tr, "trPr");
      const cells: Cell[] = [];
      for (const tc of kids(tr).flatMap((k) => (local(k) === "tc" ? [k] : local(k) === "sdt" ? kids(kid(k, "sdtContent")).filter((x) => local(x) === "tc") : []))) {
        const tcPr = kid(tc, "tcPr");
        const vm = kid(tcPr, "vMerge");
        if (kid(tcPr, "textDirection")) throw refuse("sideways text in a table");
        cells.push({ blocks: await this.blocks(tc, rels), span: num(attr(kid(tcPr, "gridSpan"), "val")) ?? 1, merged: !!vm && attr(vm, "val") !== "restart", continues: false });
      }
      rows.push({ cells, minH: tw(attr(kid(trPr, "trHeight"), "val")) ?? 0, skip: num(attr(kid(trPr, "gridBefore"), "val")) ?? 0 });
    }
    const width = Math.max(cols.length, ...rows.map((r) => r.skip + r.cells.reduce((s, c) => s + c.span, 0)));
    while (cols.length < width) cols.push(0);
    if (cols.some((c) => c <= 0)) cols.fill(100);
    // A merged cell has no line between it and the one it continues into.
    const startOf = (r: Table["rows"][number], i: number) => r.skip + r.cells.slice(0, i).reduce((s, c) => s + c.span, 0);
    rows.forEach((r, ri) => r.cells.forEach((c, ci) => {
      const next = rows[ri + 1];
      c.continues = !!next?.cells.some((d, di) => d.merged && startOf(next, di) === startOf(r, ci));
    }));
    return { kind: "t", cols, rows, borders, indent: tw(attr(kid(pr, "tblInd"), "w")) ?? 0, align: attr(kid(pr, "jc"), "val") };
  }

  // ── Fonts ──

  private async font(f: RunFmt) {
    const name = f.font ?? "Times New Roman";
    const family = /calibri|carlito|aptos|candara|corbel/i.test(name) ? "Carlito"
      : /times|(?<!sans.?)serif|georgia|garamond|cambria|book|palatino|century|roman|constantia/i.test(name) ? "LiberationSerif" : "LiberationSans";
    const key = `${family}-${f.bold ? (f.italic ? "BoldItalic" : "Bold") : f.italic ? "Italic" : "Regular"}`;
    let hit = this.fonts.get(key);
    if (!hit) {
      if (!this.fontFiles.has(key)) this.fontFiles.set(key, readFile(join(process.cwd(), "lib", "word-fonts", `${key}.ttf`)));
      // Embedded whole: the library's subsetting drops letters from some fonts
      // (they still copy as text but don't show), which a contract can't risk.
      const font = await this.pdf.embedFont(await this.fontFiles.get(key)!, { subset: false, features: { liga: false, clig: false } });
      hit = { font, has: new Set(font.getCharacterSet()) };
      this.fonts.set(key, hit);
    }
    return hit;
  }

  private printable(s: string, has: Set<number>): string {
    let out = "";
    for (const ch of s) {
      const c = STAND_IN[ch] ?? ch;
      for (const x of c) {
        if (!has.has(x.codePointAt(0)!)) {
          if (/\s/.test(x)) { out += " "; continue; }
          throw refuse(`characters that aren't available here (${x})`);
        }
        out += x;
      }
    }
    return out;
  }

  // ── Layout ──

  private async layout(blocks: Block[], width: number): Promise<Box[]> {
    const boxes: Box[] = [];
    let gap = 0;
    let prev: Para | null = null;
    let breakNext = false;
    for (const b of blocks) {
      if (b.kind === "break") { breakNext = true; continue; }
      let made: Box[];
      if (b.kind === "p") {
        made = await this.layoutPara(b, width);
        const same = prev && b.fmt.contextual && prev.style === b.style;
        const before = same ? 0 : b.fmt.before ?? 0;
        if (made[0]) made[0].before = Math.max(before, prev && prev.fmt.contextual && prev.style === b.style ? 0 : gap);
        if (b.fmt.pageBreakBefore && made[0]) made[0].newPage = true;
        gap = b.fmt.after ?? 0;
        prev = b;
      } else {
        made = await this.layoutTable(b, width);
        if (made[0]) made[0].before = gap;
        gap = 0;
        prev = null;
      }
      if (breakNext && made[0]) { made[0].newPage = true; breakNext = false; }
      boxes.push(...made);
    }
    return boxes;
  }

  private async layoutPara(p: Para, width: number): Promise<Box[]> {
    type Piece = { w: number; h: number; up: number; space: boolean; s?: string; font?: PDFFont; size?: number; f?: RunFmt; img?: PDFImage; tab?: string | null };
    const left = p.fmt.left ?? 0;
    const right = p.fmt.right ?? 0;
    const first = p.fmt.first ?? 0;
    const baseSize = p.base.size ?? 10;
    const baseFont = (await this.font(p.base)).font;

    // Split into words, spaces, tabs and breaks.
    const items: (Piece | "br" | "page")[] = [];
    for (const a of p.atoms) {
      if (a.t === "br" || a.t === "page") { items.push(a.t); continue; }
      if (a.t === "img") {
        const s = Math.min(1, (width - left - right) / a.w);
        items.push({ w: a.w * s, h: a.h * s, up: 0, space: false, img: a.img });
        continue;
      }
      const f = merge<RunFmt>(p.base, a.f);
      const { font, has } = await this.font(f);
      const size = (f.size ?? 10) * (f.raise ? 0.65 : 1);
      const h = font.heightAtSize(f.size ?? 10);
      if (a.t === "tab") { items.push({ w: 0, h, up: 0, space: false, font, size, f, tab: null }); continue; }
      for (const s of this.printable(a.s, has).split(/( +)/)) {
        if (s) items.push({ w: font.widthOfTextAtSize(s, size), h, up: f.raise === "superscript" ? size * 0.5 : f.raise === "subscript" ? -size * 0.2 : 0, space: s.trim() === "" && !s.includes("\u00A0"), s, font, size, f });
      }
    }

    const stops = (p.fmt.tabs ?? []).filter((t) => t.kind !== "clear" && t.kind !== "bar").sort((a, b) => a.pos - b.pos);
    const lines: { pieces: Piece[]; x: number; last: boolean; page: boolean }[] = [];
    let cur: Piece[] = [];
    let start = left + first;
    let x = start;
    let pageNext = false;
    const limit = width - right;
    const finish = (last: boolean) => {
      while (!last && cur.length && cur[cur.length - 1].space) cur.pop();
      lines.push({ pieces: cur, x: start, last, page: pageNext });
      pageNext = false;
      cur = [];
      start = left;
      x = left;
    };
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it === "br") { finish(true); continue; }
      if (it === "page") { if (cur.length || lines.length) finish(true); pageNext = true; continue; }
      if (it.tab !== undefined) {
        let stop = stops.find((t) => t.pos > x + 0.5) ?? null;
        // A hanging indent acts as a tab stop: it's where a clause's text starts.
        if (first < 0 && left > x + 0.1 && (!stop || stop.pos > left)) stop = { pos: left, kind: "left", leader: null };
        let pos = stop?.pos ?? (Math.floor((x + 0.5) / 36) + 1) * 36;
        if (stop && ["center", "right", "end", "decimal"].includes(stop.kind)) {
          let after = 0;
          for (let j = i + 1; j < items.length; j++) { const n = items[j]; if (typeof n === "string" || n.tab !== undefined) break; after += n.w; }
          pos -= stop.kind === "center" ? after / 2 : after;
        }
        if (pos > limit && x > start) { if (!stop) { finish(false); pos = 36 > left ? 36 : left + 36; } else pos = Math.max(x, Math.min(pos, limit)); }
        const w = Math.max(0, pos - x);
        cur.push({ ...it, w, tab: stop?.leader ?? null });
        x += w;
        continue;
      }
      if (it.space) { cur.push(it); x += it.w; continue; }
      // Keep a word together even when its formatting changes halfway.
      const word: Piece[] = [it];
      while (i + 1 < items.length) { const n = items[i + 1]; if (typeof n === "string" || n.space || n.tab !== undefined || n.img || it.img) break; word.push(n); i++; }
      const w = word.reduce((s, q) => s + q.w, 0);
      if (x + w > limit + 0.01 && cur.some((q) => !q.space)) finish(false);
      if (x + w <= limit + 0.01 || !it.s) { cur.push(...word); x += w; continue; }
      // Longer than a whole line (long blanks, web addresses): break it.
      for (const q of word) {
        let chunk = "";
        for (const ch of q.s!) {
          const cw = q.font!.widthOfTextAtSize(chunk + ch, q.size!);
          if (chunk && x + cw > limit) {
            cur.push({ ...q, s: chunk, w: q.font!.widthOfTextAtSize(chunk, q.size!) });
            finish(false);
            chunk = ch;
          } else chunk += ch;
        }
        const rest = q.font!.widthOfTextAtSize(chunk, q.size!);
        cur.push({ ...q, s: chunk, w: rest });
        x += rest;
      }
    }
    if (cur.length || lines.length === 0 || items[items.length - 1] === "br" || pageNext) finish(true);

    return lines.map((ln, li): Box => {
      const textH = Math.max(0, ...ln.pieces.filter((q) => !q.img).map((q) => q.h)) || baseFont.heightAtSize(baseSize);
      const imgH = Math.max(0, ...ln.pieces.filter((q) => q.img).map((q) => q.h));
      const spec = p.fmt.line;
      let h = textH * 1.02;
      if (spec && p.fmt.lineRule === "auto") h *= spec / 240;
      else if (spec && p.fmt.lineRule === "exact") h = spec / 20;
      else if (spec) h = Math.max(h, spec / 20);
      h = Math.max(h, imgH + (imgH ? textH * 0.25 : 0));
      const used = ln.pieces.reduce((s, q) => s + q.w, 0);
      const room = width - right - ln.x - used;
      // Justified lines stretch only after the last tab, so tabbed text stays put.
      const fromTab = ln.pieces.reduce((at, q, k) => (q.tab !== undefined ? k + 1 : at), 0);
      const align = p.fmt.align;
      const gaps = ln.pieces.filter((q, k) => q.space && k >= fromTab).length;
      const stretch = (align === "both" || align === "distribute") && !ln.last && gaps ? Math.max(0, room) / gaps : 0;
      const shift = align === "center" ? room / 2 : align === "right" || align === "end" ? room : 0;
      const descent = textH * 0.23;
      return {
        h, before: 0, newPage: ln.page || undefined,
        draw: (page, ox, top) => {
          // Lines typed as a paragraph border (often a signature line).
          const edge = (ey: number) => page.drawLine({ start: { x: ox + left, y: ey }, end: { x: ox + width - right, y: ey }, thickness: 0.6, color: rgb(0, 0, 0) });
          if (p.fmt.ruleAbove && li === 0) edge(top + 1);
          if (p.fmt.ruleBelow && li === lines.length - 1) edge(top - h - 1);
          let px = ox + ln.x + shift;
          const y = top - h + descent + Math.max(0, (Math.min(h, textH * 1.02) - textH) / 2);
          for (const [k, q] of ln.pieces.entries()) {
            const w = q.w + (q.space && k >= fromTab ? stretch : 0);
            const c = q.f?.color ? parseInt(q.f.color, 16) : 0;
            const [r, g, b] = [(c >> 16) & 255, (c >> 8) & 255, c & 255];
            // Very pale text would vanish on white paper; print it in black.
            const color = r * 0.3 + g * 0.59 + b * 0.11 > 200 ? rgb(0, 0, 0) : rgb(r / 255, g / 255, b / 255);
            if (q.img) page.drawImage(q.img, { x: px, y, width: q.w, height: q.h });
            else if (q.s && q.s.trim()) page.drawText(q.s, { x: px, y: y + q.up, size: q.size, font: q.font, color });
            const size = q.size ?? baseSize;
            const rule = (dy: number, dash?: number[]) => page.drawLine({ start: { x: px, y: y + dy }, end: { x: px + w, y: y + dy }, thickness: Math.max(0.5, size / 18), color, dashArray: dash });
            if (q.f?.underline && !q.img) rule(-size * 0.11);
            else if (q.tab === "underscore" || q.tab === "heavy") rule(-size * 0.11);
            else if (q.tab === "dot" || q.tab === "middleDot") rule(0, [0.8, 2.4]);
            else if (q.tab === "hyphen") rule(size * 0.25, [3, 2]);
            if (q.f?.strike && q.s) rule(size * 0.28);
            px += w;
          }
        },
      };
    });
  }

  private async layoutTable(t: Table, width: number): Promise<Box[]> {
    const total = t.cols.reduce((s, c) => s + c, 0);
    const scale = Math.min(1, (width - Math.max(0, t.indent)) / total);
    const cols = t.cols.map((c) => c * scale);
    const tableW = total * scale;
    const offset = t.align === "center" ? (width - tableW) / 2 : t.align === "right" || t.align === "end" ? width - tableW : Math.max(0, t.indent);
    const pad = 5.4;
    const out: Box[] = [];
    for (const r of t.rows) {
      let col = r.skip;
      let cx = offset + cols.slice(0, r.skip).reduce((s, c) => s + c, 0);
      const cells: { x: number; w: number; boxes: Box[]; top: boolean; bottom: boolean }[] = [];
      let h = r.minH;
      for (const c of r.cells) {
        const w = cols.slice(col, col + c.span).reduce((s, v) => s + v, 0);
        const boxes = await this.layout(c.blocks, Math.max(10, w - pad * 2));
        h = Math.max(h, boxes.reduce((s, b) => s + b.before + b.h, 0) + 3);
        cells.push({ x: cx, w, boxes, top: !c.merged, bottom: !c.continues });
        cx += w;
        col += c.span;
      }
      out.push({
        h, before: 0,
        draw: (page, ox, top) => {
          for (const c of cells) {
            let y = top - 1;
            for (const b of c.boxes) { y -= b.before; b.draw(page, ox + c.x + pad, y); y -= b.h; }
            if (!t.borders) continue;
            const line = (x1: number, y1: number, x2: number, y2: number) => page.drawLine({ start: { x: ox + x1, y: y1 }, end: { x: ox + x2, y: y2 }, thickness: 0.5, color: rgb(0, 0, 0) });
            if (c.top) line(c.x, top, c.x + c.w, top);
            if (c.bottom) line(c.x, top - h, c.x + c.w, top - h);
            line(c.x, top, c.x, top - h);
            line(c.x + c.w, top, c.x + c.w, top - h);
          }
        },
      });
    }
    return out;
  }

  // ── Whole document ──

  async convert(): Promise<{ notes: string[] }> {
    const root = await this.xml("word/document.xml");
    const body = kid(root, "body");
    if (!body) throw new ContractPdfError(`This Word file couldn't be read. ${SAVE_AS_PDF}`);
    this.checkSupported(body, true);
    await this.loadStyles();
    await this.loadNumbering();
    const rels = await this.rels("word/document.xml");

    const sects = all(body, "w:sectPr");
    const sect = sects[sects.length - 1] ?? null;
    const size = kid(sect, "pgSz");
    const mar = kid(sect, "pgMar");
    const W = tw(attr(size, "w")) ?? 612;
    const H = tw(attr(size, "h")) ?? 792;
    const m = (n: string) => Math.abs(tw(attr(mar, n)) ?? 72);
    const left = m("left") + (tw(attr(mar, "gutter")) ?? 0);
    const width = W - left - m("right");
    if (width < 72) throw refuse("unusual page margins");

    // Letterhead and page footer (the first section that has them).
    const part = async (kind: "headerReference" | "footerReference") => {
      for (const s of sects) {
        const refs = kids(s).filter((k) => local(k) === kind);
        const pick = refs.find((k) => attr(k, "type") === "default") ?? null;
        const firstPage = kid(s, "titlePg") ? refs.find((k) => attr(k, "type") === "first") ?? null : null;
        if (!pick && !firstPage) continue;
        const load = async (ref: El | null) => {
          const path = ref ? rels.get(ref.getAttribute("r:id") ?? "") : null;
          const el = path ? await this.xml(path) : null;
          return el && path ? { el, path } : null;
        };
        const def = await load(pick);
        return { first: kid(s, "titlePg") ? await load(firstPage) : def, rest: def };
      }
      return { first: null, rest: null };
    };
    const hasContent = (el: El) => (el.textContent ?? "").trim() !== "" || all(el, "a:blip").length > 0;
    const header = await part("headerReference");
    const headerBoxes = async (h: { el: El; path: string } | null): Promise<Box[]> => {
      if (!h || !hasContent(h.el)) return [];
      if (/\b(NUM)?PAGES?\b/.test(all(h.el, "w:instrText").map((i) => i.textContent).join(" ") + all(h.el, "w:fldSimple").map((i) => attr(i, "instr")).join(" "))) {
        this.notes.add("The page header (with page numbers) wasn't copied.");
        return [];
      }
      this.checkSupported(h.el, false);
      return this.layout(await this.blocks(h.el, await this.rels(h.path)), width);
    };
    const firstHeader = await headerBoxes(header.first);
    const restHeader = header.rest === header.first ? firstHeader : await headerBoxes(header.rest);
    const footer = await part("footerReference");
    const words = [footer.first, footer.rest].map((x) => (x?.el.textContent ?? "").replace(/\b(PAGE|NUMPAGES|MERGEFORMAT|Arabic|Page|of)\b|[\s\d\\*|/–-]/gi, "")).join("");
    if (words) this.notes.add("The page footer wasn't copied, because the signatures go there.");

    const boxes = await this.layout(await this.blocks(body, rels), width);
    if (!/\S/.test(body.textContent ?? "") && all(body, "a:blip").length === 0) throw new ContractPdfError("This Word file is empty.");

    const headTop = H - m("header");
    const tall = (b: Box[]) => b.reduce((s, x) => s + x.before + x.h, 0);
    const topOf = (b: Box[]) => Math.min(H - m("top"), b.length ? headTop - tall(b) - 6 : H);
    const bottom = Math.max(m("bottom"), SIGNATURE_SPACE);
    let page!: PDFPage;
    let y = 0;
    let pages = 0;
    let fresh = true;
    const open = () => {
      if (++pages > MAX_CONTRACT_PAGES) throw new ContractPdfError(`This contract is longer than ${MAX_CONTRACT_PAGES} pages.`);
      page = this.pdf.addPage([W, H]);
      const head = pages === 1 ? firstHeader : restHeader;
      let hy = headTop;
      for (const b of head) { hy -= b.before; b.draw(page, left, hy); hy -= b.h; }
      y = topOf(head);
      fresh = true;
    };
    open();
    for (const b of boxes) {
      const before = fresh ? 0 : b.before;
      if ((b.newPage && !fresh) || y - before - b.h < bottom) {
        if (!fresh) open();
        if (y - b.h < bottom) throw refuse("a table row or picture taller than a page");
        b.draw(page, left, y);
        y -= b.h;
      } else {
        b.draw(page, left, y - before);
        y -= before + b.h;
      }
      fresh = false;
    }
    return { notes: [...this.notes] };
  }
}

function hasBorders(el: El | null): boolean {
  return kids(el).some((b) => !["nil", "none"].includes(attr(b, "val") ?? "none"));
}

/** Converts a .docx to a PDF, or throws ContractPdfError saying what to do instead. */
export async function wordToPdf(bytes: Uint8Array): Promise<{ pdf: Uint8Array; notes: string[] }> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new ContractPdfError(`This Word file couldn't be opened. ${SAVE_AS_PDF}`);
  }
  const unzipped = Object.values(zip.files).reduce((s, f) => s + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0), 0);
  if (unzipped > MAX_UNZIPPED) throw new ContractPdfError("This Word file is too large once opened. Use smaller pictures, or upload it as a PDF.");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  try {
    const { notes } = await new Converter(zip, pdf).convert();
    return { pdf: await pdf.save(), notes };
  } catch (err) {
    if (err instanceof ContractPdfError) throw err;
    console.error("[word-to-pdf] conversion failed:", err);
    throw new ContractPdfError(`This Word file couldn't be converted. ${SAVE_AS_PDF}`);
  }
}
