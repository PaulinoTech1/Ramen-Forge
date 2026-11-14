// AI provider abstraction. Providers declare capabilities; a text model can
// only propose structured ops (it never gets geometry-generation or command
// execution rights). Remote providers are opt-in per provider AND per job.
import * as fs from 'node:fs';

export interface ProviderCapabilities { structuredEdits: boolean; meshGeneration: boolean; rigging: boolean; imageGeneration: boolean; runsLocally: boolean }
export interface ProviderConfig {
  id: string; label: string; kind: 'rules' | 'openai-compatible';
  baseUrl?: string; model?: string; apiKeyEnv?: string; // the key is read from an environment variable, never stored
  enabled: boolean; allowRemote: boolean;
  limits: { maxTokens: number; maxCallsPerSession: number; maxRetries: number; timeoutMs: number; maxCostUsdPerSession: number; costPer1kTokensUsd: number };
}
export interface ProviderInfo extends ProviderConfig { capabilities: ProviderCapabilities; isRemote: boolean; callsThisSession: number; estCostThisSession: number }

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  { id: 'rules', label: 'Built-in interpreter (local, deterministic)', kind: 'rules', enabled: true, allowRemote: false, limits: { maxTokens: 0, maxCallsPerSession: Infinity, maxRetries: 0, timeoutMs: 0, maxCostUsdPerSession: 0, costPer1kTokensUsd: 0 } },
  { id: 'lmstudio', label: 'LM Studio (local OpenAI-compatible)', kind: 'openai-compatible', baseUrl: 'http://127.0.0.1:1234/v1', model: 'local-model', enabled: false, allowRemote: false, limits: { maxTokens: 1200, maxCallsPerSession: 200, maxRetries: 1, timeoutMs: 120_000, maxCostUsdPerSession: 0, costPer1kTokensUsd: 0 } },
  { id: 'ollama', label: 'Ollama (local OpenAI-compatible)', kind: 'openai-compatible', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1', enabled: false, allowRemote: false, limits: { maxTokens: 1200, maxCallsPerSession: 200, maxRetries: 1, timeoutMs: 120_000, maxCostUsdPerSession: 0, costPer1kTokensUsd: 0 } },
  { id: 'remote', label: 'Remote OpenAI-compatible API (opt-in, paid)', kind: 'openai-compatible', baseUrl: 'https://api.example.com/v1', model: '', apiKeyEnv: 'FORGE_REMOTE_API_KEY', enabled: false, allowRemote: false, limits: { maxTokens: 1500, maxCallsPerSession: 20, maxRetries: 1, timeoutMs: 60_000, maxCostUsdPerSession: 1, costPer1kTokensUsd: 0.01 } },
];

const isLocalUrl = (u: string) => { try { const h = new URL(u).hostname; return h === '127.0.0.1' || h === 'localhost' || h === '::1'; } catch { return false; } };

export class ProviderRegistry {
  configs: ProviderConfig[];
  calls = new Map<string, number>(); cost = new Map<string, number>();
  constructor(private file: string) {
    let saved: ProviderConfig[] = [];
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
    this.configs = DEFAULT_PROVIDERS.map(d => ({ ...d, ...(saved.find(s => s.id === d.id) ?? {}), limits: { ...d.limits, ...(saved.find(s => s.id === d.id)?.limits ?? {}) } }));
  }
  persist() { fs.writeFileSync(this.file, JSON.stringify(this.configs.map(c => ({ ...c, limits: { ...c.limits, maxCallsPerSession: Number.isFinite(c.limits.maxCallsPerSession) ? c.limits.maxCallsPerSession : 1e9 } })), null, 1)); }
  list(): ProviderInfo[] {
    return this.configs.map(c => ({ ...c, isRemote: c.kind !== 'rules' && !isLocalUrl(c.baseUrl ?? ''), callsThisSession: this.calls.get(c.id) ?? 0, estCostThisSession: this.cost.get(c.id) ?? 0,
      capabilities: { structuredEdits: true, meshGeneration: false, rigging: false, imageGeneration: false, runsLocally: c.kind === 'rules' || isLocalUrl(c.baseUrl ?? '') } }));
  }
  update(id: string, patch: Partial<ProviderConfig>) {
    const c = this.configs.find(x => x.id === id); if (!c) throw new Error('unknown provider');
    const { id: _i, kind: _k, ...rest } = patch as any;
    Object.assign(c, rest, { limits: { ...c.limits, ...(patch.limits ?? {}) } });
    this.persist();
  }
  revoke(id: string) { this.update(id, { enabled: false, allowRemote: false }); }

  /** One chat-completion call. `jobApprovedRemote` must be true for a remote endpoint (per-job consent). */
  async complete(id: string, system: string, user: string, jobApprovedRemote: boolean): Promise<{ text: string; tokens: number; estCost: number }> {
    const c = this.configs.find(x => x.id === id);
    if (!c || c.kind !== 'openai-compatible') throw new Error('Provider is not a language model');
    if (!c.enabled) throw new Error(`${c.label} is disabled`);
    const remote = !isLocalUrl(c.baseUrl ?? '');
    if (remote && !(c.allowRemote && jobApprovedRemote)) throw new Error('Remote provider requires both provider opt-in and approval for this job.');
    const used = this.calls.get(id) ?? 0;
    if (used >= c.limits.maxCallsPerSession) throw new Error('Session call limit reached for this provider');
    const estIn = Math.ceil((system.length + user.length) / 4);
    const estCost = ((estIn + c.limits.maxTokens) / 1000) * c.limits.costPer1kTokensUsd;
    if ((this.cost.get(id) ?? 0) + estCost > c.limits.maxCostUsdPerSession + 1e-9 && c.limits.costPer1kTokensUsd > 0) throw new Error('Session spending limit would be exceeded');
    const key = c.apiKeyEnv ? process.env[c.apiKeyEnv] : undefined;
    let lastErr: unknown;
    for (let attempt = 0; attempt <= c.limits.maxRetries; attempt++) {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), c.limits.timeoutMs);
      try {
        this.calls.set(id, (this.calls.get(id) ?? 0) + 1);
        const res = await fetch(`${c.baseUrl!.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
          body: JSON.stringify({ model: c.model, max_tokens: c.limits.maxTokens, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
        const j: any = await res.json();
        const text = String(j?.choices?.[0]?.message?.content ?? '');
        const tokens = Number(j?.usage?.total_tokens ?? estIn);
        const cost = (tokens / 1000) * c.limits.costPer1kTokensUsd;
        this.cost.set(id, (this.cost.get(id) ?? 0) + cost);
        return { text, tokens, estCost: cost };
      } catch (e) { lastErr = e; } finally { clearTimeout(timer); }
    }
    throw new Error(`Provider failed: ${String((lastErr as any)?.message ?? lastErr)}`);
  }
}
