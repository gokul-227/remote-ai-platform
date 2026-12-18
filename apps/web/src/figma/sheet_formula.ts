/**
 * Spreadsheet formula engine for the built-in Sheets app.
 *
 * Supports numbers, text, cell references (A1, $B$2), ranges (A1:C3), + - * / ^ & (concat),
 * comparisons (= <> < <= > >=), parentheses and the functions in FUNCTIONS. References may name
 * another tab of the workbook (Sheet2!A1, 'My data'!A1:B3), as in Excel. A pure
 * evaluator: no code is ever executed from cell contents, and cycles return #CYCLE!.
 */

export type Cells = Record<string, string>;
type Val = number | string | boolean;
/** Values of a range, row by row; `w` is how many columns it has. */
type Arg = Val | (Val[] & { w?: number });

export const colName = (i: number): string => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

export const colIndex = (name: string): number =>
  name.split("").reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1;

export function parseRef(ref: string): { c: number; r: number } | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,6})$/.exec(ref.toUpperCase());
  return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null;
}

/** Excel quoting: names that are not plain identifiers (or look like a cell) need 'single quotes'. */
export const quoteSheet = (name: string): string =>
  /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;

const SHEET_PREFIX = /^('(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!/;
const REF_OR_RANGE = /^\$?[A-Za-z]{1,3}\$?\d{1,6}(:\$?[A-Za-z]{1,3}\$?\d{1,6})?/;
const unquote = (s: string) => (s.startsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s);

/** "Sheet2!A1:B3" -> { sheet: "Sheet2", range: "A1:B3" }; unqualified -> sheet null. */
export function splitQualified(raw: string): { sheet: string | null; range: string } {
  const t = raw.trim();
  const m = SHEET_PREFIX.exec(t);
  return m ? { sheet: unquote(m[1]), range: t.slice(m[0].length) } : { sheet: null, range: t };
}

/** Rewrite references to a renamed tab inside a formula or range (text in "quotes" is left alone). */
export function renameSheetRefs(src: string, from: string, to: string): string {
  return src
    .split(/("[^"]*")/)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/('(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!/g, (m, name: string) =>
            unquote(name).toUpperCase() === from.toUpperCase() ? `${quoteSheet(to)}!` : m,
          ),
    )
    .join("");
}

class FormulaError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const num = (v: Val): number => {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v.trim() === "") return 0;
  const n = Number(v);
  if (Number.isNaN(n)) throw new FormulaError("#VALUE!");
  return n;
};

const flat = (args: Arg[]): Val[] => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
const nums = (args: Arg[]): number[] =>
  flat(args)
    .filter((v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))))
    .map(num);

const FUNCTIONS: Record<string, (args: Arg[]) => Val> = {
  SUM: (a) => nums(a).reduce((x, y) => x + y, 0),
  AVERAGE: (a) => {
    const n = nums(a);
    if (!n.length) throw new FormulaError("#DIV/0!");
    return n.reduce((x, y) => x + y, 0) / n.length;
  },
  MIN: (a) => (nums(a).length ? Math.min(...nums(a)) : 0),
  MAX: (a) => (nums(a).length ? Math.max(...nums(a)) : 0),
  COUNT: (a) => nums(a).length,
  COUNTA: (a) => flat(a).filter((v) => v !== "").length,
  ROUND: (a) => {
    const f = 10 ** num(flat([a[1] ?? 0])[0]);
    return Math.round(num(flat([a[0]])[0]) * f) / f;
  },
  ABS: (a) => Math.abs(num(flat([a[0]])[0])),
  IF: (a) => {
    const [cond, yes, no] = a.map((x) => (Array.isArray(x) ? x[0] : x));
    return truthy(cond) ? (yes ?? true) : (no ?? false);
  },
  AND: (a) => flat(a).every(truthy),
  OR: (a) => flat(a).some(truthy),
  NOT: (a) => !truthy(flat([a[0]])[0]),
  CONCAT: (a) => flat(a).map(String).join(""),
  LEN: (a) => String(flat([a[0]])[0] ?? "").length,
  UPPER: (a) => String(flat([a[0]])[0] ?? "").toUpperCase(),
  LOWER: (a) => one(a[0]).toLowerCase(),
  PROPER: (a) =>
    one(a[0])
      .toLowerCase()
      .replace(/(^|[^\p{L}'’])\p{L}/gu, (m) => m.toUpperCase()),
  TRIM: (a) => one(a[0]).trim().replace(/ +/g, " "),
  LEFT: (a) => one(a[0]).slice(0, a[1] === undefined ? 1 : Math.max(0, numOf(a[1]))),
  RIGHT: (a) => {
    const n = a[1] === undefined ? 1 : Math.max(0, numOf(a[1]));
    return n ? one(a[0]).slice(-n) : "";
  },
  MID: (a) => one(a[0]).slice(Math.max(0, numOf(a[1]) - 1), Math.max(0, numOf(a[1]) - 1) + Math.max(0, numOf(a[2]))),
  SUBSTITUTE: (a) => (one(a[1]) ? one(a[0]).split(one(a[1])).join(one(a[2])) : one(a[0])),
  TEXTJOIN: (a) =>
    flat(a.slice(2))
      .filter((v) => v !== "" || !truthy(flat([a[1]])[0]))
      .map(String)
      .join(one(a[0])),
  PRODUCT: (a) => (nums(a).length ? nums(a).reduce((x, y) => x * y, 1) : 0),
  MEDIAN: (a) => {
    const n = nums(a).sort((x, y) => x - y);
    if (!n.length) throw new FormulaError("#NUM!");
    return (n[Math.floor((n.length - 1) / 2)] + n[Math.ceil((n.length - 1) / 2)]) / 2;
  },
  MOD: (a) => {
    const d = numOf(a[1]);
    if (!d) throw new FormulaError("#DIV/0!");
    return numOf(a[0]) - d * Math.floor(numOf(a[0]) / d);
  },
  POWER: (a) => numOf(a[0]) ** numOf(a[1]),
  SQRT: (a) => {
    if (numOf(a[0]) < 0) throw new FormulaError("#NUM!");
    return Math.sqrt(numOf(a[0]));
  },
  INT: (a) => Math.floor(numOf(a[0])),
  ROUNDUP: (a) => roundTo(a, (n) => Math.sign(n) * Math.ceil(Math.abs(n) - 1e-9)),
  ROUNDDOWN: (a) => roundTo(a, (n) => Math.sign(n) * Math.floor(Math.abs(n) + 1e-9)),
  COUNTBLANK: (a) => flat(a).filter((v) => v === "").length,
  COUNTIF: (a) => matching(a[0], a[1]).length,
  SUMIF: (a) => nums([picked(a)]).reduce((x, y) => x + y, 0),
  AVERAGEIF: (a) => {
    const n = nums([picked(a)]);
    if (!n.length) throw new FormulaError("#DIV/0!");
    return n.reduce((x, y) => x + y, 0) / n.length;
  },
  MATCH: (a) => {
    const i = lookup(flat([a[1]]), a[0], a[2] !== undefined && numOf(a[2]) === 0);
    if (i < 0) throw new FormulaError("#N/A");
    return i + 1;
  },
  INDEX: (a) => {
    const list = Array.isArray(a[0]) ? a[0] : [a[0]];
    const w = (Array.isArray(a[0]) && a[0].w) || 1;
    const h = list.length / w;
    // One row or one column needs a single position.
    const [r, c] =
      a[2] === undefined && h === 1 ? [1, numOf(a[1])] : [numOf(a[1]), a[2] === undefined ? 1 : numOf(a[2])];
    if (r < 1 || c < 1 || r > h || c > w) throw new FormulaError("#REF!");
    return list[(r - 1) * w + c - 1];
  },
  VLOOKUP: (a) => {
    const list = Array.isArray(a[1]) ? a[1] : [a[1]];
    const w = (Array.isArray(a[1]) && a[1].w) || 1;
    const c = numOf(a[2]);
    if (c < 1 || c > w) throw new FormulaError("#REF!");
    const i = lookup(
      list.filter((_, k) => k % w === 0),
      a[0],
      a[3] !== undefined && !truthy(flat([a[3]])[0]),
    );
    if (i < 0) throw new FormulaError("#N/A");
    return list[i * w + c - 1];
  },
  TODAY: () => new Date().toLocaleDateString("en-CA"),
  DAYS: (a) => {
    const [end, start] = [one(a[0]), one(a[1])].map((d) => Date.parse(`${d}T00:00:00Z`));
    if (Number.isNaN(end) || Number.isNaN(start)) throw new FormulaError("#VALUE!");
    return Math.round((end - start) / 86_400_000);
  },
};

const one = (a: Arg | undefined): string => String(flat([a ?? ""])[0] ?? "");
const numOf = (a: Arg | undefined): number => num(flat([a ?? 0])[0] ?? 0);
const roundTo = (a: Arg[], f: (n: number) => number): number => {
  const k = 10 ** numOf(a[1]);
  return f(numOf(a[0]) * k) / k;
};
/** Positions in a range that meet a condition such as 5, "Done", ">10" or "<>x" (* stands for any text). */
function matching(range: Arg, condition: Arg): number[] {
  const m = /^(<>|<=|>=|=|<|>)?([\s\S]*)$/.exec(one(condition))!;
  const [op, want] = [m[1] ?? "=", m[2].trim()];
  const wantNum = want !== "" && !Number.isNaN(Number(want)) ? Number(want) : null;
  const like = want.includes("*")
    ? new RegExp(
        `^${want
          .split("*")
          .map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*")}$`,
        "i",
      )
    : null;
  const hit = (v: Val) => {
    if (op === "=" || op === "<>") {
      const same = like
        ? like.test(String(v))
        : wantNum !== null
          ? v !== "" && Number(v) === wantNum
          : String(v).toUpperCase() === want.toUpperCase();
      return same === (op === "=");
    }
    if (wantNum === null || typeof v !== "number") return false;
    return op === "<" ? v < wantNum : op === "<=" ? v <= wantNum : op === ">" ? v > wantNum : v >= wantNum;
  };
  return flat([range]).flatMap((v, i) => (hit(v) ? [i] : []));
}
const picked = (a: Arg[]): Val[] => {
  const from = flat([a[2] ?? a[0]]);
  return matching(a[0], a[1]).map((i) => from[i] ?? "");
};
/** Exact position, or (as in Excel) the last value not above the one looked for in a sorted list. */
function lookup(list: Val[], want: Arg, exact: boolean): number {
  const w = flat([want])[0] ?? "";
  const same = (v: Val) =>
    typeof v === "number" && typeof w === "number" ? v === w : String(v).toUpperCase() === String(w).toUpperCase();
  if (exact) return list.findIndex(same);
  let at = -1;
  list.forEach((v, i) => {
    if (v === "" || typeof v !== typeof w) return;
    if (typeof v === "number" ? v <= (w as number) : String(v).toUpperCase() <= String(w).toUpperCase()) at = i;
  });
  return at;
}

export const FUNCTION_NAMES = Object.keys(FUNCTIONS);

function truthy(v: Val | undefined): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return v !== undefined && v !== "" && v.toUpperCase() !== "FALSE";
}

type Tok = { t: "num" | "str" | "ref" | "range" | "id" | "op" | "(" | ")" | ","; v: string; s?: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"') {
      const end = src.indexOf('"', i + 1);
      if (end < 0) throw new FormulaError("#ERROR!");
      out.push({ t: "str", v: src.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const q = SHEET_PREFIX.exec(src.slice(i));
    if (q) {
      const qr = REF_OR_RANGE.exec(src.slice(i + q[0].length));
      if (!qr) throw new FormulaError("#REF!");
      out.push({ t: qr[1] ? "range" : "ref", v: qr[0].toUpperCase(), s: unquote(q[1]) });
      i += q[0].length + qr[0].length;
      continue;
    }
    const n = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (n) {
      out.push({ t: "num", v: n[0] });
      i += n[0].length;
      continue;
    }
    const r = /^\$?[A-Za-z]{1,3}\$?\d{1,6}(:\$?[A-Za-z]{1,3}\$?\d{1,6})?/.exec(src.slice(i));
    if (r && !/^[A-Za-z]+\(/.test(src.slice(i))) {
      out.push({ t: r[1] ? "range" : "ref", v: r[0].toUpperCase() });
      i += r[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      out.push({ t: "id", v: id[0].toUpperCase() });
      i += id[0].length;
      continue;
    }
    const op = /^(<>|<=|>=|[-+*/^&=<>])/.exec(src.slice(i));
    if (op) {
      out.push({ t: "op", v: op[0] });
      i += op[0].length;
      continue;
    }
    if ("(),".includes(ch)) {
      out.push({ t: ch as "(" | ")" | ",", v: ch });
      i++;
      continue;
    }
    throw new FormulaError("#ERROR!");
  }
  return out;
}

const PREC: Record<string, number> = {
  "=": 1,
  "<>": 1,
  "<": 1,
  "<=": 1,
  ">": 1,
  ">=": 1,
  "&": 2,
  "+": 3,
  "-": 3,
  "*": 4,
  "/": 4,
  "^": 5,
};

export function evaluateAll(cells: Cells): Record<string, string> {
  return evaluateBook([{ name: "Sheet1", cells }]).Sheet1;
}

/** Evaluate every tab of a workbook; results are keyed by tab name, then cell. */
export function evaluateBook(sheets: { name: string; cells: Cells }[]): Record<string, Record<string, string>> {
  const byName = new Map(sheets.map((s) => [s.name.toUpperCase(), s]));
  const cache = new Map<string, Val>();
  const visiting = new Set<string>();
  const keyOf = (sheet: string, ref: string) => `${sheet.toUpperCase()}\u0000${ref}`;

  const cellValue = (sheet: string, ref: string): Val => {
    const tab = byName.get(sheet.toUpperCase());
    if (!tab) throw new FormulaError("#REF!");
    const key = keyOf(tab.name, ref);
    if (cache.has(key)) return cache.get(key)!;
    if (visiting.has(key)) throw new FormulaError("#CYCLE!");
    const raw = tab.cells[ref] ?? "";
    let v: Val;
    if (raw.startsWith("=")) {
      visiting.add(key);
      try {
        v = evalFormula(raw.slice(1), tab.name);
      } finally {
        visiting.delete(key);
      }
    } else if (raw.trim() !== "" && !Number.isNaN(Number(raw))) v = Number(raw);
    else v = raw;
    cache.set(key, v);
    return v;
  };

  const rangeValues = (sheet: string, range: string): Val[] & { w?: number } => {
    const [a, b] = range.split(":").map(parseRef);
    if (!a || !b) throw new FormulaError("#REF!");
    if ((Math.abs(a.r - b.r) + 1) * (Math.abs(a.c - b.c) + 1) > 100_000) throw new FormulaError("#RANGE!");
    const vals: Val[] & { w?: number } = [];
    for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++)
      for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++)
        vals.push(cellValue(sheet, `${colName(c)}${r + 1}`));
    vals.w = Math.abs(a.c - b.c) + 1;
    return vals;
  };

  const evalFormula = (src: string, sheet: string): Val => {
    const toks = tokenize(src);
    let pos = 0;
    const peek = () => toks[pos];
    const parseArg = (): Arg => {
      if (peek()?.t !== "range") return parseExpr(0);
      const tok = toks[pos++];
      return rangeValues(tok.s ?? sheet, tok.v.replace(/\$/g, ""));
    };
    /** Step over one argument without working it out. */
    const skipArg = () => {
      for (let depth = 0; pos < toks.length; pos++) {
        const t = toks[pos].t;
        if (depth === 0 && (t === "," || t === ")")) return;
        if (t === "(") depth++;
        if (t === ")") depth--;
      }
    };
    /** IF and IFERROR only work out the side they return, so =IF(B1=0,"",A1/B1) is safe. */
    const choose = (name: string): Val => {
      if (toks[pos++]?.t !== "(") throw new FormulaError("#ERROR!");
      const first = () => {
        const v = parseArg();
        return Array.isArray(v) ? (v[0] ?? "") : v;
      };
      let result: Val = false;
      if (name === "IF") {
        const yes = truthy(first());
        if (yes) result = true;
        for (const want of [true, false]) {
          if (peek()?.t !== ",") break;
          pos++;
          if (want === yes) result = first();
          else skipArg();
        }
      } else {
        const start = pos;
        try {
          result = first();
          if (peek()?.t !== ",") throw new FormulaError("#ERROR!");
          pos++;
          skipArg();
        } catch (e) {
          if (!(e instanceof FormulaError)) throw e;
          pos = start;
          skipArg();
          if (toks[pos++]?.t !== ",") throw new FormulaError("#ERROR!");
          result = first();
        }
      }
      if (toks[pos++]?.t !== ")") throw new FormulaError("#ERROR!");
      return result;
    };
    const parsePrimary = (): Val => {
      const tok = toks[pos++];
      if (!tok) throw new FormulaError("#ERROR!");
      if (tok.t === "num") return Number(tok.v);
      if (tok.t === "str") return tok.v;
      if (tok.t === "ref") return cellValue(tok.s ?? sheet, tok.v.replace(/\$/g, ""));
      if (tok.t === "op" && tok.v === "-") return -num(parsePrimary());
      if (tok.t === "op" && tok.v === "+") return num(parsePrimary());
      if (tok.t === "(") {
        const v = parseExpr(0);
        if (toks[pos++]?.t !== ")") throw new FormulaError("#ERROR!");
        return v;
      }
      if (tok.t === "id") {
        if (tok.v === "TRUE" || tok.v === "FALSE") return tok.v === "TRUE";
        if (tok.v === "IF" || tok.v === "IFERROR") return choose(tok.v);
        const fn = FUNCTIONS[tok.v];
        if (!fn || toks[pos++]?.t !== "(") throw new FormulaError("#NAME?");
        const args: Arg[] = [];
        if (peek()?.t !== ")") {
          args.push(parseArg());
          while (peek()?.t === ",") {
            pos++;
            args.push(parseArg());
          }
        }
        if (toks[pos++]?.t !== ")") throw new FormulaError("#ERROR!");
        return fn(args);
      }
      throw new FormulaError("#ERROR!");
    };
    const parseExpr = (minPrec: number): Val => {
      let left = parsePrimary();
      while (peek()?.t === "op" && PREC[peek().v] >= minPrec) {
        const op = toks[pos].v;
        const prec = PREC[op];
        pos++;
        const right = parseExpr(op === "^" ? prec : prec + 1);
        left = apply(op, left, right);
      }
      return left;
    };
    const v = parseExpr(0);
    if (pos !== toks.length) throw new FormulaError("#ERROR!");
    return v;
  };

  const result: Record<string, Record<string, string>> = {};
  for (const tab of sheets) {
    const out: Record<string, string> = {};
    for (const ref of Object.keys(tab.cells)) {
      try {
        const v = cellValue(tab.name, ref);
        out[ref] =
          typeof v === "number"
            ? String(Number.isInteger(v) ? v : Math.round(v * 1e10) / 1e10)
            : typeof v === "boolean"
              ? v
                ? "TRUE"
                : "FALSE"
              : v;
      } catch (e) {
        out[ref] = e instanceof FormulaError ? e.code : "#ERROR!";
        cache.delete(keyOf(tab.name, ref));
      }
    }
    result[tab.name] = out;
  }
  return result;
}

function apply(op: string, a: Val, b: Val): Val {
  switch (op) {
    case "+":
      return num(a) + num(b);
    case "-":
      return num(a) - num(b);
    case "*":
      return num(a) * num(b);
    case "/":
      if (num(b) === 0) throw new FormulaError("#DIV/0!");
      return num(a) / num(b);
    case "^":
      return num(a) ** num(b);
    case "&":
      return String(a) + String(b);
    case "=":
      return a === b || String(a) === String(b);
    case "<>":
      return !(a === b || String(a) === String(b));
    case "<":
      return num(a) < num(b);
    case "<=":
      return num(a) <= num(b);
    case ">":
      return num(a) > num(b);
    case ">=":
      return num(a) >= num(b);
  }
  throw new FormulaError("#ERROR!");
}
