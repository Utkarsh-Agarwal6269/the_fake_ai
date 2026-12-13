export type QualityTier = 1 | 2 | 3;

export interface ConversationMessage {
  role: 'player' | 'echo';
  text: string;
  timestamp: string;
}

export interface PhotoEvidence {
  id: string;
  label: string;
  roomId: string;
  timestamp: string;
  thumbnail?: string;
  anomalyId?: string;
}

export interface GameState {
  currentAct: number;
  quality: QualityTier;
  degradation: number;
  audio: {
    muted: boolean;
    volume: number;
  };
  visitedRooms: string[];
  discoveredEvidenceIds: string[];
  discoveredAnomalyIds: string[];
  unlockedDoorIds: string[];
  photoEvidence: PhotoEvidence[];
  conversationHistory: ConversationMessage[];
  inspectedEvidenceIds: string[];
  metrics: {
    trust: number;
    fear: number;
    curiosity: number;
    compliance: number;
  };
}

const STORAGE_KEY = 'the_fake_ai_save_v1';
const MAX_SAVED_PHOTOS = 12;
const MAX_CONVERSATION_MESSAGES = 50;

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
    currentAct: 1,
    degradation: 0,
    audio: { muted: false, volume: 0.35 },
    visitedRooms: ['sector-01'],
    discoveredEvidenceIds: [],
    discoveredAnomalyIds: [],
    unlockedDoorIds: [],
    photoEvidence: [],
    conversationHistory: [],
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
    const inspectedEvidenceIds = Array.isArray(parsed.inspectedEvidenceIds)
      ? parsed.inspectedEvidenceIds.filter((id): id is string => typeof id === 'string')
      : [];
    const discoveredEvidenceIds = Array.isArray(parsed.discoveredEvidenceIds)
      ? parsed.discoveredEvidenceIds.filter((id): id is string => typeof id === 'string')
      : inspectedEvidenceIds;
    const discoveredAnomalyIds = Array.isArray(parsed.discoveredAnomalyIds)
      ? parsed.discoveredAnomalyIds.filter((id): id is string => typeof id === 'string')
      : [];
    const unlockedDoorIds = Array.isArray(parsed.unlockedDoorIds)
      ? parsed.unlockedDoorIds.filter((id): id is string =>
          id === 'door-01' || id === 'door-02' || id === 'door-03',
        )
      : [];
    const photoEvidence = Array.isArray(parsed.photoEvidence)
      ? parsed.photoEvidence.filter((photo): photo is PhotoEvidence =>
          isRecord(photo)
          && typeof photo.id === 'string'
          && typeof photo.label === 'string'
          && typeof photo.roomId === 'string'
          && typeof photo.timestamp === 'string'
          && (photo.thumbnail === undefined || typeof photo.thumbnail === 'string')
          && (photo.anomalyId === undefined || typeof photo.anomalyId === 'string'),
        ).slice(-MAX_SAVED_PHOTOS)
      : [];
    const conversationHistory = Array.isArray(parsed.conversationHistory)
      ? parsed.conversationHistory.filter((message): message is ConversationMessage =>
          isRecord(message)
          && (message.role === 'player' || message.role === 'echo')
          && typeof message.text === 'string'
          && typeof message.timestamp === 'string',
        ).slice(-MAX_CONVERSATION_MESSAGES)
      : [];

    return {
      currentAct: typeof parsed.currentAct === 'number' && Number.isInteger(parsed.currentAct)
        ? Math.max(1, parsed.currentAct)
        : defaults.currentAct,
      quality: quality === 1 || quality === 2 || quality === 3 ? quality : defaults.quality,
      degradation: typeof parsed.degradation === 'number' && Number.isFinite(parsed.degradation)
        ? Math.min(1, Math.max(0, parsed.degradation))
        : defaults.degradation,
      audio: {
        muted: typeof audio.muted === 'boolean' ? audio.muted : defaults.audio.muted,
        volume: typeof volume === 'number' && Number.isFinite(volume)
          ? Math.min(1, Math.max(0, volume))
          : defaults.audio.volume,
      },
      visitedRooms: Array.isArray(parsed.visitedRooms)
        ? parsed.visitedRooms.filter((id): id is string => typeof id === 'string')
        : defaults.visitedRooms,
      discoveredEvidenceIds,
      discoveredAnomalyIds,
      unlockedDoorIds,
      photoEvidence,
      conversationHistory,
      inspectedEvidenceIds: Array.isArray(parsed.inspectedEvidenceIds)
        ? inspectedEvidenceIds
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
