export type QualityTier = 1 | 2 | 3;

export interface GameState {
  quality: QualityTier;
  audio: {
    muted: boolean;
    volume: number;
  };
  inspectedEvidenceIds: string[];
  metrics: {
    trust: number;
    fear: number;
    curiosity: number;
    compliance: number;
  };
}

const STORAGE_KEY = 'the_fake_ai_save_v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function clampMetric(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function createDefaultGameState(): GameState {
  return {
    quality: 2,
    audio: { muted: false, volume: 0.35 },
    inspectedEvidenceIds: [],
    metrics: { trust: 0, fear: 0, curiosity: 0, compliance: 0 },
  };
}

export function loadGameState(): GameState {
  let stored: string | null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Unable to access the local game save; using default settings.', error);
    return createDefaultGameState();
  }

  if (stored === null) return createDefaultGameState();

  try {
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) throw new Error('Save data must be an object.');
    const defaults = createDefaultGameState();
    const audio = isRecord(parsed.audio) ? parsed.audio : {};
    const metrics = isRecord(parsed.metrics) ? parsed.metrics : {};
    const quality = parsed.quality;
    const volume = audio.volume;

    return {
      quality: quality === 1 || quality === 2 || quality === 3 ? quality : defaults.quality,
      audio: {
        muted: typeof audio.muted === 'boolean' ? audio.muted : defaults.audio.muted,
        volume: typeof volume === 'number' && Number.isFinite(volume)
          ? Math.min(1, Math.max(0, volume))
          : defaults.audio.volume,
      },
      inspectedEvidenceIds: Array.isArray(parsed.inspectedEvidenceIds)
        ? parsed.inspectedEvidenceIds.filter((id): id is string => typeof id === 'string')
        : [],
      metrics: {
        trust: clampMetric(metrics.trust),
        fear: clampMetric(metrics.fear),
        curiosity: clampMetric(metrics.curiosity),
        compliance: clampMetric(metrics.compliance),
      },
    };
  } catch (error) {
    console.warn('Unable to read the local game save; using default settings.', error);
    return createDefaultGameState();
  }
}

export function saveGameState(state: GameState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('Unable to persist the local game save.', error);
  }
}

export function adjustMetric(
  state: GameState,
  metric: keyof GameState['metrics'],
  amount: number,
): void {
  state.metrics[metric] = clampMetric(state.metrics[metric] + amount);
}
