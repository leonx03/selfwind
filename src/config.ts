import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Config {
  ladder: [string, string][];
  deadlines: { build: number; test: number; review: number; use: number };
  window_ms: number;
  gates: string[];
  protected: string[];
  release: string[] | null;
  health: string[] | null;
  rollback: string[] | null;
}

export const CONFIG_FILE = 'selfwind.config.json';

const KEYS = ['ladder', 'deadlines', 'window_ms', 'gates', 'protected', 'release', 'health', 'rollback'];
const DEADLINE_KEYS = ['build', 'test', 'review', 'use'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODEL = /^[A-Za-z0-9._[\]-]+$/;
const MAX_MS = 2147483647;

export function defaults(): Config {
  return {
    ladder: [['haiku','low'],['haiku','high'],['sonnet','medium'],['sonnet','high'],['opus','high']],
    deadlines: { build: 1200000, test: 120000, review: 600000, use: 300000 },
    window_ms: 18000000,
    gates: [],
    protected: ['.git/', '.selfwind/', '.claude/', 'selfwind.config.json'],
    release: null,
    health: null,
    rollback: null,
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

function isLadder(v: unknown): v is [string, string][] {
  return Array.isArray(v) && v.length > 0 && v.every((p) =>
    Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string'
    && MODEL.test(p[0]) && EFFORTS.includes(p[1]));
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
  for (const key of ['gates', 'protected'] as const) {
    if (key in raw) {
      if (isStrings(value(key))) config[key] = value(key) as string[];
      else errors.push(`${key} must be a list of non-empty strings`);
    }
  }
  for (const key of ['release', 'health', 'rollback'] as const) {
    if (key in raw) {
      const v = value(key);
      if (v === null || isNonEmptyStrings(v)) config[key] = v as string[] | null;
      else errors.push(`${key} must be null or a non-empty list of non-empty strings`);
    }
  }

  if (errors.length > 0) return { config: null, errors };
  return { config, errors };
}

export function readConfig(root: string): { config: Config | null; errors: string[] } {
  const file = join(root, CONFIG_FILE);
  return loadConfig(existsSync(file) ? readFileSync(file, 'utf8') : null);
}
