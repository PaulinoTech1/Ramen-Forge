// Local, deterministic natural-language interpreter. It turns requests like
// "make the crest taller and the beak slightly shorter, recolor the wings
// crimson" into validated Ops. It never executes code. Anything it cannot map
// is returned as `unhandled` so the UI can say so (or route it to an optional
// configured language-model provider that emits the same Op schema).
import type { AssetDoc, MaterialDoc, PartDoc } from './doc';
import type { Op } from './ops';
import { resolveParts } from './resolve';
import { TEMPLATES, type ParamSpec } from './templates';

export interface NlResult { ops: Op[]; notes: string[]; unhandled: string[]; intents: string[] }

export const COLORS: Record<string, [number, number, number]> = {
  red: [0.85, 0.12, 0.1], crimson: [0.7, 0.05, 0.12], scarlet: [0.9, 0.15, 0.08], orange: [1, 0.5, 0.1], amber: [0.95, 0.62, 0.1],
  yellow: [0.98, 0.85, 0.15], gold: [0.96, 0.72, 0.18], golden: [0.96, 0.72, 0.18], green: [0.25, 0.7, 0.3], lime: [0.6, 0.9, 0.2],
  teal: [0.1, 0.6, 0.6], cyan: [0.2, 0.85, 0.9], blue: [0.15, 0.4, 0.85], navy: [0.08, 0.12, 0.35], 'dark blue': [0.1, 0.16, 0.4],
  purple: [0.5, 0.2, 0.7], violet: [0.55, 0.3, 0.85], pink: [0.95, 0.5, 0.65], magenta: [0.85, 0.15, 0.6], brown: [0.45, 0.28, 0.15],
  tan: [0.82, 0.68, 0.5], beige: [0.88, 0.82, 0.68], cream: [0.95, 0.91, 0.8], white: [0.97, 0.97, 0.95], black: [0.06, 0.06, 0.07],
  gray: [0.5, 0.5, 0.52], grey: [0.5, 0.5, 0.52], silver: [0.78, 0.8, 0.83], bronze: [0.7, 0.45, 0.2], copper: [0.78, 0.42, 0.25],
  jade: [0.3, 0.65, 0.45], ivory: [0.96, 0.94, 0.86], charcoal: [0.16, 0.16, 0.18], ruby: [0.75, 0.06, 0.18], emerald: [0.1, 0.62, 0.35],
};
const UP = ['bigger', 'larger', 'increase', 'more', 'taller', 'longer', 'wider', 'broaden', 'broader', 'raise', 'higher', 'thicker', 'grow', 'enlarge', 'extend', 'puff', 'up'];
const DOWN = ['smaller', 'reduce', 'decrease', 'less', 'shorter', 'narrow', 'narrower', 'lower', 'thinner', 'shrink', 'slimmer', 'tighter', 'down', 'flatter', 'tone down'];
const SLIGHT = ['slightly', 'a bit', 'a little', 'a touch', 'somewhat', 'subtly', 'barely'];
const MUCH = ['much', 'a lot', 'way', 'very', 'significantly', 'dramatically', 'hugely', 'really', 'massively'];

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9.%\- ]+/g, ' ');
const has = (text: string, w: string) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?([^a-z]|$)`).test(text);

function amount(c: string): number {
  const pct = c.match(/(\d+(?:\.\d+)?)\s*%/); if (pct) return Number(pct[1]) / 100;
  if (SLIGHT.some(w => has(c, w))) return 0.1;
  if (MUCH.some(w => has(c, w))) return 0.5;
  return 0.25;
}
function direction(c: string, spec?: ParamSpec): 1 | -1 | 0 {
  if (spec?.downWords?.some(w => has(c, w))) return -1;
  if (spec?.upWords?.some(w => has(c, w))) return 1;
  // "less X" / "reduce" etc. win over generic up words in the same clause
  if (DOWN.some(w => has(c, w))) return -1;
  if (UP.some(w => has(c, w))) return 1;
  return 0;
}

function splitClauses(text: string): string[] {
  return text.split(/(?:[.;!?\n]+|,\s*(?:and\s+)?|\s+and\s+(?=(?:make|give|change|add|remove|set|recolou?r|paint|turn|move|rotate|hide|show|lower|raise|reduce|increase)\b)|\s+and\s+(?=(?:the|his|her|its|their|a|an|make)\b)|\s+then\s+)/i).map(s => s.trim()).filter(Boolean);
}

function findParam(c: string, params: ParamSpec[]): ParamSpec | undefined {
  let best: ParamSpec | undefined; let bestLen = 0;
  for (const p of params) for (const w of [p.key.toLowerCase(), p.label.toLowerCase(), ...(p.synonyms ?? []), ...(p.upWords ?? []), ...(p.downWords ?? [])]) {
    if (has(c, w) && w.length > bestLen) { best = p; bestLen = w.length; }
  }
  return best;
}

function findParts(c: string, doc: AssetDoc, parts: PartDoc[]): PartDoc[] {
  const t = doc.template ? TEMPLATES[doc.template.id] : undefined;
  let bestLen = 0; let hits: PartDoc[] = [];
  const consider = (w: string, ps: PartDoc[]) => { if (ps.length && has(c, w) && w.length >= bestLen) { if (w.length > bestLen) hits = []; bestLen = w.length; hits.push(...ps.filter(p => !hits.includes(p))); } };
  for (const [role, ws] of Object.entries(t?.aliases ?? {})) for (const w of ws) consider(w, parts.filter(p => p.role === role || p.id === role || p.id.startsWith(role + '_')));
  for (const p of parts) { consider(p.name.toLowerCase(), [p]); consider(p.id.toLowerCase().replace(/_/g, ' '), [p]); }
  return hits;
}

function findColor(c: string): [string, [number, number, number]] | undefined {
  let best: [string, [number, number, number]] | undefined;
  for (const [k, v] of Object.entries(COLORS)) if (has(c, k) && (!best || k.length > best[0].length)) best = [k, v];
  if (!best) return undefined;
  let [name, col] = best;
  if (has(c, 'dark') && !name.startsWith('dark')) { col = col.map(x => x * 0.55) as any; name = 'dark ' + name; }
  else if (has(c, 'light') || has(c, 'pale') || has(c, 'pastel')) { col = col.map(x => x + (1 - x) * 0.45) as any; name = 'light ' + name; }
  return [name, col];
}

const round = (x: number) => Math.round(x * 1000) / 1000;

export function interpret(text: string, doc: AssetDoc, selection: string[] = []): NlResult {
  const res: NlResult = { ops: [], notes: [], unhandled: [], intents: [] };
  const t = doc.template ? TEMPLATES[doc.template.id] : undefined;
  const params = t?.params ?? [];
  const parts = resolveParts(doc);
  const cur: Record<string, number> = { ...(t?.defaults ?? {}), ...(doc.template?.params as any ?? {}) };
  const ovr = (id: string) => doc.overrides[id] ?? {};
  const newMats: Record<string, MaterialDoc> = {};
  const matOf = (id: string) => newMats[id] ?? doc.materials[id];

  for (const raw of splitClauses(text)) {
    const c = words(raw); let handled = false;
    let targets = findParts(c, doc, parts);
    const pronoun = /\b(it|this|that|him|her|them|selected|selection)\b/.test(c);
    if (!targets.length && (pronoun || selection.length) && selection.length) targets = parts.filter(p => selection.includes(p.id));

    // --- remove / hide, add / show
    if (/\b(remove|hide|delete|drop|without|get rid of|no more)\b/.test(c)) {
      const toggle = params.find(p => p.step === 1 && p.max === 1 && (p.synonyms ?? []).some(w => has(c, w)));
      if (toggle) { res.ops.push({ op: 'set', path: ['template', 'params', toggle.key], value: 0 }); res.intents.push(`turn off ${toggle.label}`); handled = true; }
      else if (targets.length) { for (const p of targets) res.ops.push({ op: 'set', path: ['overrides', p.id, 'hidden'], value: true }); res.intents.push(`hide ${targets.map(p => p.name).join(', ')}`); handled = true; }
    } else if (/\b(add|show|give|restore|bring back|with)\b/.test(c) && !findColor(c)) {
      const toggle = params.find(p => p.step === 1 && (p.synonyms ?? []).some(w => has(c, w)));
      if (toggle) { res.ops.push({ op: 'set', path: ['template', 'params', toggle.key], value: toggle.max === 1 ? 1 : Math.min(toggle.max, (cur[toggle.key] ?? 0) + 1) }); res.intents.push(`add ${toggle.label}`); handled = true; }
      else if (targets.some(p => p.hidden)) { for (const p of targets) res.ops.push({ op: 'set', path: ['overrides', p.id, 'hidden'], value: undefined }); res.intents.push(`show ${targets.map(p => p.name).join(', ')}`); handled = true; }
    }

    // --- colour
    const color = findColor(c);
    if (color && !handled) {
      const tg = targets.length ? targets : parts;
      const mats = [...new Set(tg.map(p => p.material))];
      if (!targets.length && !pronoun) { res.notes.push(`"${raw}": no part named; recolouring needs a target (select a part or name it).`); }
      else {
        // a recolour of a shared material only for some of its parts creates a new material
        for (const m of mats) {
          const users = parts.filter(p => p.material === m);
          const subset = tg.filter(p => p.material === m);
          if (subset.length < users.length) {
            const id = `${m}_${color[0].replace(/\s+/g, '_')}`.slice(0, 40);
            if (!matOf(id)) { newMats[id] = { ...doc.materials[m], id, name: `${doc.materials[m].name} (${color[0]})`, color: color[1] }; res.ops.push({ op: 'addMaterial', material: newMats[id] }); }
            for (const p of subset) res.ops.push({ op: 'set', path: ['overrides', p.id, 'material'], value: id });
          } else res.ops.push({ op: 'set', path: ['materials', m, 'color'], value: color[1] });
        }
        res.intents.push(`recolour ${tg.map(p => p.name).join(', ')} ${color[0]}`); handled = true;
      }
    }

    // --- material qualities
    const matQual: [RegExp, Partial<MaterialDoc>, string][] = [
      [/\b(metallic|metal|chrome)\b/, { metalness: 0.8, roughness: 0.35 }, 'metallic'], [/\b(shiny|glossy|polished|gloss)\b/, { roughness: 0.2 }, 'glossy'],
      [/\b(matte|rough|dull|flat finish)\b/, { roughness: 0.95, metalness: 0 }, 'matte'], [/\b(glow|glowing|emissive|luminous)\b/, { emissive: 0.7 }, 'glowing'],
      [/\b(transparent|translucent|see-through)\b/, { opacity: 0.5 }, 'transparent'],
    ];
    const texWords: [RegExp, MaterialDoc['texture']][] = [[/\bbrick\b/, 'brick'], [/\bstone\b/, 'stone'], [/\bwood(en)?\b/, 'wood'], [/\b(metal plate|brushed)\b/, 'metal'], [/\bfoliage|leafy\b/, 'foliage'], [/\bglass\b/, 'glass'], [/\b(untextured|flat colou?r|no texture)\b/, 'flat']];
    if (targets.length && /\b(make|look|be|turn|texture|material|finish|surface)\b/.test(c)) {
      for (const [re, patch, label] of matQual) if (re.test(c)) {
        for (const m of new Set(targets.map(p => p.material))) for (const [k, v] of Object.entries(patch)) res.ops.push({ op: 'set', path: ['materials', m, k], value: v });
        res.intents.push(`${label} ${targets.map(p => p.name).join(', ')}`); handled = true;
        if (label === 'glowing' || label === 'transparent') res.notes.push(`The engine cannot render ${label} materials; the export report will flag it.`);
      }
      for (const [re, tex] of texWords) if (re.test(c) && /\b(texture|textured|material|made of|look like)\b/.test(c)) {
        for (const m of new Set(targets.map(p => p.material))) res.ops.push({ op: 'set', path: ['materials', m, 'texture'], value: tex });
        res.intents.push(`texture ${tex}`); handled = true;
      }
    }

    // --- polygon budget
    if (/\b(poly(gon)? count|low[- ]?poly|optimi[sz]e|fewer (triangles|polygons)|lower detail|less detail|more detail|higher detail|smoother)\b/.test(c)) {
      const detail = params.find(p => p.key === 'detail');
      if (detail) {
        const dir = /\b(more|higher|smoother)\b/.test(c) ? 1 : -1;
        const v = Math.min(detail.max, Math.max(detail.min, (cur.detail ?? 1) * (1 + dir * amount(c))));
        res.ops.push({ op: 'set', path: ['template', 'params', 'detail'], value: round(v) }); cur.detail = v;
        res.intents.push(`${dir > 0 ? 'raise' : 'lower'} detail to ${round(v)}`); handled = true;
      } else res.notes.push('This asset has no detail parameter; use the export LOD factor.');
    }

    // --- move / rotate a part
    const mv = c.match(/\b(move|shift|nudge|raise|lower|push)\b.*?\b(up|down|forward|back(?:ward)?|left|right|higher|lower)\b(?:.*?(\d+(?:\.\d+)?))?/);
    if (!handled && mv && targets.length && /\b(move|shift|nudge|push)\b/.test(c)) {
      const d = mv[3] ? Number(mv[3]) : amount(c) * 0.4; const dirW = mv[2];
      const axis = /up|down|higher|lower/.test(dirW) ? 1 : /forward|back/.test(dirW) ? 2 : 0;
      const sign = /up|higher|forward|right/.test(dirW) ? 1 : -1;
      for (const p of targets) { const tt = [...(ovr(p.id).transform?.t ?? p.transform.t)] as [number, number, number]; tt[axis] = round(tt[axis] + sign * d); res.ops.push({ op: 'set', path: ['overrides', p.id, 'transform', 't'], value: tt }); }
      res.intents.push(`move ${targets.map(p => p.name).join(', ')} ${dirW}`); handled = true;
    }
    const rot = c.match(/\b(rotate|turn|tilt|spin)\b.*?(-?\d+(?:\.\d+)?)\s*(deg|degrees|°)?/);
    if (!handled && rot && targets.length) {
      const deg = Number(rot[2]); const axis = /\b(tilt|pitch|forward|backward)\b/.test(c) ? 0 : /\b(roll|sideways)\b/.test(c) ? 2 : 1;
      for (const p of targets) { const r = [...(ovr(p.id).transform?.r ?? p.transform.r)] as [number, number, number]; r[axis] = round(r[axis] + deg); res.ops.push({ op: 'set', path: ['overrides', p.id, 'transform', 'r'], value: r }); }
      res.intents.push(`rotate ${targets.map(p => p.name).join(', ')} ${deg}°`); handled = true;
    }

    // --- semantic template parameter
    if (!handled) {
      const spec = findParam(c, params);
      const setTo = c.match(/\b(?:to|=|at)\s*(-?\d+(?:\.\d+)?)\b/);
      if (spec) {
        let v = cur[spec.key] ?? spec.min;
        const dir = direction(c, spec);
        if (setTo) v = Number(setTo[1]);
        else if (dir !== 0) {
          const span = spec.max - spec.min; const a = amount(c);
          v = spec.max <= 1 && spec.min >= 0 ? v + dir * a * span * 1.2 : v * (1 + dir * a);
          if (spec.step === 1) v = Math.round(v + dir * 0.0001);
        } else if ((spec.upWords ?? []).some(w => has(c, w))) v = v * (1 + amount(c));
        else if (spec.step === 1) v = spec.max;
        else { res.unhandled.push(raw); continue; }
        v = round(Math.min(spec.max, Math.max(spec.min, v)));
        if (v === round(cur[spec.key] ?? NaN)) res.notes.push(`${spec.label} is already at its ${dir > 0 ? 'maximum' : dir < 0 ? 'minimum' : 'value'} (${v}).`);
        res.ops.push({ op: 'set', path: ['template', 'params', spec.key], value: v }); cur[spec.key] = v;
        res.intents.push(`${spec.label} → ${v}`); handled = true;
      } else if (targets.length && direction(c) !== 0) {
        // no semantic parameter: scale the named part(s)
        const dir = direction(c); const k = 1 + dir * amount(c);
        const axis = /\b(taller|shorter|height|tall)\b/.test(c) ? [1] : /\b(wider|narrow|broad|width)\b/.test(c) ? [0] : /\b(longer|deeper|length)\b/.test(c) ? [2] : [0, 1, 2];
        for (const p of targets) {
          const s = [...(ovr(p.id).transform?.s ?? p.transform.s)] as [number, number, number];
          for (const a of axis) s[a] = round(s[a] * k);
          res.ops.push({ op: 'set', path: ['overrides', p.id, 'transform', 's'], value: s });
        }
        res.intents.push(`scale ${targets.map(p => p.name).join(', ')} ×${round(k)}`); handled = true;
      }
    }
    if (!handled) res.unhandled.push(raw);
  }
  return res;
}
