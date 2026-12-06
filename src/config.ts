import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Config {
  ladder: [string, string][];
  plan: [string, string];
  models: { planner?: [string, string][]; intake?: [string, string][]; lead?: [string, string][]; builder?: [string, string][]; reviewer?: [string, string][] };
  deadlines: { build: number; test: number; review: number; use: number; suite: number; plan: number };
  window_ms: number;
  budget_ms: number;
  budget_tokens: number;
  gates: string[];
  protected: string[];
  release: string[] | null;
  health: string[] | null;
  rollback: string[] | null;
  suite: string[] | null;
}

export type ModelRole = 'planner' | 'intake' | 'lead' | 'builder' | 'reviewer';

export const CONFIG_FILE = 'selfwind.config.json';
export const GATES: readonly string[] = ['merge', 'release'];

const KEYS = ['ladder', 'plan', 'models', 'deadlines', 'window_ms', 'budget_ms', 'budget_tokens', 'gates', 'protected', 'release', 'health', 'rollback', 'suite'];
const DEADLINE_KEYS = ['build', 'test', 'review', 'use', 'suite', 'plan'];
const ROLE_KEYS = ['planner', 'intake', 'lead', 'builder', 'reviewer'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL = /^[A-Za-z0-9._[\]-]+$/;
const MAX_MS = 2147483647;

export function defaults(): Config {
  return {
    ladder: [['haiku','low'],['haiku','high'],['sonnet','medium'],['sonnet','high'],['opus','high']],
    plan: ['claude-fable-5-2', 'xhigh'],
    models: {},
    deadlines: { build: 1200000, test: 120000, review: 600000, use: 300000, suite: 600000, plan: 1800000 },
    window_ms: 18000000,
    budget_ms: 9000000,
    budget_tokens: 16000000,
    gates: [],
    protected: ['.git/', '.selfwind/', '.claude/', 'selfwind.config.json'],
    release: null,
    health: null,
    rollback: null,
    suite: null,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isMs(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_MS;
}

function isStrings(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((s) => typeof s === 'string' && s.length > 0);
}

function isNonEmptyStrings(v: unknown): v is string[] {
  return isStrings(v) && v.length > 0;
}

function isGates(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((g) => typeof g === 'string' && GATES.includes(g));
}

function isLadder(v: unknown): v is [string, string][] {
  return Array.isArray(v) && v.length > 0 && v.every((p) =>
    Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string'
    && MODEL.test(p[0]) && EFFORTS.includes(p[1]));
}

function isPair(v: unknown): v is [string, string] {
  return Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string'
    && MODEL.test(v[0]) && EFFORTS.includes(v[1]);
}

// The list of [model, effort] pairs of a role: its list under `models`, or else what `ladder` and `plan` give.
export function modelsOf(config: Config, role: ModelRole): [string, string][] {
  const own = config.models[role];
  if (own !== undefined) return own;
  if (role === 'intake') return modelsOf(config, 'planner');
  if (role === 'planner') return [config.plan];
  if (role === 'reviewer' && config.ladder.length > 1) return config.ladder.slice(1);
  return config.ladder;
}

export function loadConfig(text: string | null): { config: Config | null; errors: string[] } {
  if (text === null) return { config: defaults(), errors: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { config: null, errors: ['config is not valid JSON'] };
  }
  if (!isObject(raw)) return { config: null, errors: ['config must be a JSON object'] };

  const config = defaults();
  const errors: string[] = [];
  for (const key of Object.keys(raw)) {
    if (!KEYS.includes(key)) errors.push(`unknown key ${key}`);
  }
  const value = (key: string): unknown => raw[key];

  if ('ladder' in raw) {
    if (isLadder(value('ladder'))) config.ladder = value('ladder') as [string, string][];
    else errors.push('ladder must be a non-empty list of [model, effort] pairs');
  }
  if ('plan' in raw) {
    if (isPair(value('plan'))) config.plan = value('plan') as [string, string];
    else errors.push('plan must be a [model, effort] pair');
  }
  if ('models' in raw) {
    const m = value('models');
    if (!isObject(m)) {
      errors.push('models must be an object');
    } else {
      for (const name of Object.keys(m)) {
        const list = m[name];
        if (!ROLE_KEYS.includes(name)) {
          errors.push(`unknown key models.${name}`);
        } else if (!isLadder(list)) {
          errors.push(`models.${name} must be a non-empty list of [model, effort] pairs`);
        } else {
          config.models[name as ModelRole] = list;
        }
      }
    }
  }
  if ('deadlines' in raw) {
    const d = value('deadlines');
    if (!isObject(d)) {
      errors.push('deadlines must be an object');
    } else {
      for (const name of Object.keys(d)) {
        if (!DEADLINE_KEYS.includes(name)) {
          errors.push(`unknown key deadlines.${name}`);
        } else if (!isMs(d[name])) {
          errors.push(`deadlines.${name} must be a whole number from 1 to ${MAX_MS}`);
        } else {
          config.deadlines[name as keyof Config['deadlines']] = d[name];
        }
      }
    }
  }
  if ('window_ms' in raw) {
    if (isMs(value('window_ms'))) config.window_ms = value('window_ms') as number;
    else errors.push(`window_ms must be a whole number from 1 to ${MAX_MS}`);
  }
  if ('budget_ms' in raw) {
    if (isMs(value('budget_ms'))) config.budget_ms = value('budget_ms') as number;
    else errors.push(`budget_ms must be a whole number from 1 to ${MAX_MS}`);
  }
  if ('budget_tokens' in raw) {
    const v = value('budget_tokens');
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= Number.MAX_SAFE_INTEGER) config.budget_tokens = v;
    else errors.push('budget_tokens must be a whole number from 1 to 9007199254740991');
  }
  if ('gates' in raw) {
    if (isGates(value('gates'))) config.gates = value('gates') as string[];
    else errors.push('gates must be a list of "merge" or "release"');
  }
  if ('protected' in raw) {
    if (isStrings(value('protected'))) config.protected = value('protected') as string[];
    else errors.push('protected must be a list of non-empty strings');
  }
  for (const key of ['release', 'health', 'rollback'] as const) {
    if (key in raw) {
      const v = value(key);
      if (v === null || isNonEmptyStrings(v)) config[key] = v as string[] | null;
      else errors.push(`${key} must be null or a non-empty list of non-empty strings`);
    }
  }
  if ('suite' in raw) {
    const v = value('suite');
    if (v === null || isNonEmptyStrings(v)) config.suite = v as string[] | null;
    else errors.push('suite must be null or a non-empty list of non-empty strings');
  }

  if (errors.length > 0) return { config: null, errors };
  return { config, errors };
}

export function readConfig(root: string): { config: Config | null; errors: string[] } {
  const file = join(root, CONFIG_FILE);
  return loadConfig(existsSync(file) ? readFileSync(file, 'utf8') : null);
}
