import { DouZeroModel, DouZeroRole, parseDouZeroModel } from './douzeroModel';

export interface NeuralWarmupStatus {
  ready: boolean;
  loadedRoles: DouZeroRole[];
  loadMs: number;
  error?: string;
}

const ALL_ROLES: DouZeroRole[] = ['landlord', 'landlord_up', 'landlord_down'];

const modelCache = new Map<DouZeroRole, DouZeroModel>();
const inflightFetches = new Map<DouZeroRole, Promise<DouZeroModel | null>>();
let configuredBaseUrl = '';

function normalizeBaseUrl(url: string): string {
  if (!url) return '';
  return url.endsWith('/') ? url : `${url}/`;
}

export function configureDouZeroBaseUrl(baseUrl: string): void {
  const normalized = normalizeBaseUrl(baseUrl.trim());
  if (normalized) {
    configuredBaseUrl = normalized;
  }
}

export function getDouZeroBaseUrl(): string {
  return configuredBaseUrl;
}

export function getLoadedDouZeroModel(role: DouZeroRole): DouZeroModel | null {
  return modelCache.get(role) ?? null;
}

export function isDouZeroReady(): boolean {
  return ALL_ROLES.every((r) => modelCache.has(r));
}

export function getLoadedDouZeroRoles(): DouZeroRole[] {
  return ALL_ROLES.filter((r) => modelCache.has(r));
}

export function registerDouZeroModel(role: DouZeroRole, model: DouZeroModel): void {
  modelCache.set(role, model);
}

export function clearDouZeroModels(): void {
  modelCache.clear();
  inflightFetches.clear();
}

/**
 * Fetch and cache a `.df16` DouZero model in memory. Safe in Worker and browser; never throws.
 */
export async function ensureDouZeroModel(
  role: DouZeroRole,
  baseUrl?: string,
  timeoutMs = 15000,
): Promise<DouZeroModel | null> {
  const existing = modelCache.get(role);
  if (existing) return existing;

  if (baseUrl) configureDouZeroBaseUrl(baseUrl);
  const resolvedBase = configuredBaseUrl;
  if (!resolvedBase || typeof fetch !== 'function') {
    return null;
  }

  const inflight = inflightFetches.get(role);
  if (inflight) return inflight;

  const task = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && timeoutMs > 0
        ? setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
      const response = await fetch(`${resolvedBase}${role}.df16`, {
        signal: controller?.signal,
      });
      if (!response.ok) {
        return null;
      }
      const buffer = await response.arrayBuffer();
      const parsed = parseDouZeroModel(buffer);
      modelCache.set(role, parsed);
      return parsed;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
      inflightFetches.delete(role);
    }
  })();

  inflightFetches.set(role, task);
  return task;
}

export async function warmupDouZeroModels(baseUrl?: string): Promise<NeuralWarmupStatus> {
  const t0 = Date.now();
  if (baseUrl) configureDouZeroBaseUrl(baseUrl);

  try {
    for (const role of ALL_ROLES) {
      await ensureDouZeroModel(role);
    }
    const loadedRoles = getLoadedDouZeroRoles();
    return {
      ready: loadedRoles.length === ALL_ROLES.length,
      loadedRoles,
      loadMs: Date.now() - t0,
    };
  } catch (err) {
    return {
      ready: false,
      loadedRoles: getLoadedDouZeroRoles(),
      loadMs: Date.now() - t0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
