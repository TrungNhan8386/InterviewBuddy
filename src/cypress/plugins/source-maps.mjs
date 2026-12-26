// Source map helpers for the system test coverage (SCRUM-288). Owner: Tài.
//
// Turbopack writes "index" source maps: { sections: [{ offset: { line, column }, map }] }.
// The coverage tool expects one flat map per script, so flatten() merges the sections into a
// single map (version 3, one "mappings" string). Plain maps are returned as they are.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

/** Decodes a "mappings" string into lines of segments [col, src, srcLine, srcCol, name?] (absolute values). */
export function decodeMappings(mappings) {
  const lines = [];
  let src = 0;
  let srcLine = 0;
  let srcCol = 0;
  let name = 0;
  for (const lineText of mappings.split(';')) {
    const line = [];
    let col = 0;
    if (lineText) {
      for (const segText of lineText.split(',')) {
        if (!segText) continue;
        const values = [];
        let value = 0;
        let shift = 0;
        for (const ch of segText) {
          const digit = B64_INDEX.get(ch);
          if (digit === undefined) throw new Error(`Bad base64 character in source map: ${ch}`);
          value += (digit & 31) << shift;
          if (digit & 32) {
            shift += 5;
          } else {
            values.push(value & 1 ? -(value >>> 1) : value >>> 1);
            value = 0;
            shift = 0;
          }
        }
        col += values[0];
        const seg = [col];
        if (values.length >= 4) {
          src += values[1];
          srcLine += values[2];
          srcCol += values[3];
          seg.push(src, srcLine, srcCol);
          if (values.length >= 5) {
            name += values[4];
            seg.push(name);
          }
        }
        line.push(seg);
      }
    }
    lines.push(line);
  }
  return lines;
}

function encodeValue(value) {
  let vlq = value < 0 ? (-value << 1) | 1 : value << 1;
  let out = '';
  do {
    let digit = vlq & 31;
    vlq >>>= 5;
    if (vlq > 0) digit |= 32;
    out += B64[digit];
  } while (vlq > 0);
  return out;
}

/** Encodes lines of absolute segments back into a "mappings" string. */
export function encodeMappings(lines) {
  let src = 0;
  let srcLine = 0;
  let srcCol = 0;
  let name = 0;
  return lines
    .map((line) => {
      let col = 0;
      return [...line]
        .sort((a, b) => a[0] - b[0])
        .map((seg) => {
          let text = encodeValue(seg[0] - col);
          col = seg[0];
          if (seg.length >= 4) {
            text += encodeValue(seg[1] - src) + encodeValue(seg[2] - srcLine) + encodeValue(seg[3] - srcCol);
            src = seg[1];
            srcLine = seg[2];
            srcCol = seg[3];
            if (seg.length >= 5) {
              text += encodeValue(seg[4] - name);
              name = seg[4];
            }
          }
          return text;
        })
        .join(',');
    })
    .join(';');
}

/** Returns a flat version 3 source map. Index maps (with "sections") are merged; plain maps are returned unchanged. */
export function flatten(map) {
  if (!map || !Array.isArray(map.sections)) return map;
  const sources = [];
  const sourcesContent = [];
  const names = [];
  const sourceIndex = new Map();
  const nameIndex = new Map();
  const lines = [];
  for (const section of map.sections) {
    const part = flatten(section.map);
    if (!part || typeof part.mappings !== 'string') continue;
    const root = part.sourceRoot ? part.sourceRoot.replace(/\/?$/, '/') : '';
    const srcMap = (part.sources ?? []).map((s, i) => {
      const key = `${root}${s ?? ''}`;
      if (!sourceIndex.has(key)) {
        sourceIndex.set(key, sources.length);
        sources.push(key);
        sourcesContent.push(part.sourcesContent?.[i] ?? null);
      }
      return sourceIndex.get(key);
    });
    const nameMap = (part.names ?? []).map((n) => {
      if (!nameIndex.has(n)) {
        nameIndex.set(n, names.length);
        names.push(n);
      }
      return nameIndex.get(n);
    });
    const offsetLine = section.offset?.line ?? 0;
    const offsetCol = section.offset?.column ?? 0;
    decodeMappings(part.mappings).forEach((segs, i) => {
      const target = offsetLine + i;
      while (lines.length <= target) lines.push([]);
      for (const seg of segs) {
        const out = [seg[0] + (i === 0 ? offsetCol : 0)];
        if (seg.length >= 4) out.push(srcMap[seg[1]], seg[2], seg[3]);
        if (seg.length >= 5) out.push(nameMap[seg[4]]);
        lines[target].push(out);
      }
    });
  }
  const flat = { version: 3, file: map.file, sources, names, mappings: encodeMappings(lines) };
  if (sourcesContent.some((c) => c !== null)) flat.sourcesContent = sourcesContent;
  return flat;
}

/** The value of the last sourceMappingURL comment of a script, or null. */
export function sourceMappingUrl(source) {
  const matches = [...source.matchAll(/\/\/[#@]\s*sourceMappingURL=([^\s'"]+)\s*$/gm)];
  return matches.length ? matches[matches.length - 1][1] : null;
}

/** Decodes an inline data: URL source map, or returns null. */
export function inlineMap(ref) {
  const m = /^data:application\/json[^,]*?(;base64)?,(.*)$/s.exec(ref);
  if (!m) return null;
  const text = m[1] ? Buffer.from(m[2], 'base64').toString('utf8') : decodeURIComponent(m[2]);
  return JSON.parse(text);
}

/**
 * Turns a path from a source map (Turbopack: "turbopack:///[project]/components/x.tsx",
 * webpack: "webpack://_N_E/./components/x.tsx") or a file path into a path relative to src/,
 * e.g. "components/x.tsx". Returns the cleaned path; scope checks are done by inScope().
 */
export function normalizeSourcePath(path) {
  let p = String(path).replace(/\\/g, '/');
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep as is */
  }
  p = p.replace(/^[a-z][\w+.-]*:\/\/\/?/i, ''); // turbopack:///, webpack://, file:///
  p = p.replace(/^_N_E\//, '');
  p = p.replace(/^.*?\[project\]\//, '');
  p = p.replace(/^(\.\/)+/, '');
  // Dependencies (next, @supabase/auth-js ... also have src/lib folders) are never application code.
  if (/(^|\/)node_modules\//.test(p)) return p.slice(p.indexOf('node_modules/'));
  // An absolute path on disk: keep what follows the src folder of the repository.
  const abs = /(?:^|\/)src\/((?:app|components|lib)\/.*|proxy\.ts)$/.exec(p);
  if (abs) return abs[1];
  return p.replace(/^src\//, '');
}

const EXCLUDED = [
  /^app\/ui-demo\//, // design review page, not a product page
  /^app\/api\/test-coverage\//, // the coverage hook itself
  /(^|\/)mock\.ts$/, // sample data for ?demo=… views
  /\.d\.m?ts$/,
  /\.test\.m?[jt]sx?$/,
];

/** True for application code measured by the system tests: app/, components/, lib/ and proxy.ts. */
export function inScope(path) {
  const p = normalizeSourcePath(path);
  if (!/^(app|components|lib)\/.+\.(m?[jt]sx?)$/.test(p) && p !== 'proxy.ts') return false;
  return !EXCLUDED.some((re) => re.test(p));
}
