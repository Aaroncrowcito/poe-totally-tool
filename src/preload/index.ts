import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Settings, PanelId } from '../shared/settings'
import type { LevelingState } from '../shared/leveling'
import type { UpdateStatus } from '../shared/update'
import type { RewardPayload } from '../shared/rewardPrices'
import type { GameId } from '../shared/games'
import type { PobCalcs, PobWhatIf, PobUniqueAdvice, PobRuneOptions, PobGemInsights, PobClassInfo, PobConfigSection, PobEditOp, PobEditResult, PobEngineStatus, PobGemInfo, PobItemCompare, PobKpi, PobNodePreview, PobRecommend, PobSummary, PobTreeGeometry } from '../shared/pob'
import type { RuneData } from '../shared/augments'
import type { CraftData } from '../shared/craft'
import type { PlanSet } from '../shared/gemPlan'
import type { MarketOverview } from '../shared/market'
import type { PlanGroup, PlanPatch, PlanPrompt, PlansState, VersionDetail } from '../shared/buildPlan'

function on<T>(channel: string, cb: (payload: T) => void) {
  const listener = (_e: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api = {
  getSettings: (): Promise<Settings> => ipcRenderer.invoke('settings:get'),
  setSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('settings:set', patch),
  resetLeveling: (): Promise<LevelingState> => ipcRenderer.invoke('leveling:reset'),
  setGuidePage: (i: number): Promise<LevelingState> => ipcRenderer.invoke('leveling:setPage', i),
  stepGuide: (dir: 1 | -1): Promise<LevelingState> => ipcRenderer.invoke('leveling:step', dir),
  speedrun: (a: { on?: boolean; mode?: 'zone' | 'boss' | 'act'; streamer?: boolean; pause?: boolean; start?: boolean; clearPb?: boolean }): Promise<LevelingState> =>
    ipcRenderer.invoke('leveling:speedrun', a),
  setGuideOptions: (o: { leagueStart?: boolean; optionals?: boolean }): Promise<LevelingState> =>
    ipcRenderer.invoke('leveling:options', o),
  setHitRegions: (r: { x: number; y: number; width: number; height: number }[]) => ipcRenderer.invoke('overlay:regions', r),
  holdInteractive: (on: boolean) => ipcRenderer.invoke('overlay:hold', on),
  logStatus: (): Promise<{ path: string | null }> => ipcRenderer.invoke('log:status'),
  busyHotkeys: (): Promise<string[]> => ipcRenderer.invoke('hotkeys:busy'),
  onBusyHotkeys: (cb: (busy: string[]) => void) => on('hotkeys:busy', cb),
  onRewards: (cb: (p: RewardPayload) => void) => on('rewards:show', cb),
  gameStatus: (): Promise<{ attached: boolean }> => ipcRenderer.invoke('game:status'),

  trade: {
    leagues: () => ipcRenderer.invoke('trade:leagues'),
    stats: () => ipcRenderer.invoke('trade:stats'),
    static: () => ipcRenderer.invoke('trade:static'),
    items: () => ipcRenderer.invoke('trade:items'),
    /** Segundos que faltan para poder buscar otra vez sin pasarse del límite de GGG. */
    wait: (): Promise<number> => ipcRenderer.invoke('trade:wait'),
    search: (league: string, body: unknown) => ipcRenderer.invoke('trade:search', league, body),
    fetch: (ids: string[], queryId: string) => ipcRenderer.invoke('trade:fetch', ids, queryId),
    exchange: (league: string, body: unknown) => ipcRenderer.invoke('trade:exchange', league, body),
  },

  pob: {
    status: (): Promise<PobEngineStatus> => ipcRenderer.invoke('pob:status'),
    install: (force?: boolean): Promise<PobEngineStatus> => ipcRenderer.invoke('pob:install', force),
    resolve: (input: string): Promise<{ xml: string; label: string; source: string }> => ipcRenderer.invoke('pob:resolve', input),
    summary: (xml: string): Promise<PobSummary> => ipcRenderer.invoke('pob:summary', xml),
    compareItem: (xml: string, itemText: string): Promise<PobItemCompare> => ipcRenderer.invoke('pob:compareItem', xml, itemText),
    encode: (xml: string): Promise<string> => ipcRenderer.invoke('pob:encode', xml),
    tree: (xml: string, version: string): Promise<PobTreeGeometry> => ipcRenderer.invoke('pob:tree', xml, version),
    recommend: (xml: string, kpi: PobKpi, guideItems: { slot: string; raw: string }[]): Promise<PobRecommend> => ipcRenderer.invoke('pob:recommend', xml, kpi, guideItems),
    runeList: (): Promise<RuneData[]> => ipcRenderer.invoke('pob:runeList'),
    craftData: (): Promise<CraftData> => ipcRenderer.invoke('pob:craftData'),
    edit: (xml: string, ops: PobEditOp[]): Promise<PobEditResult> => ipcRenderer.invoke('pob:edit', xml, ops),
    blank: (className: string, ascendancy?: string, level?: number): Promise<PobEditResult> => ipcRenderer.invoke('pob:blank', className, ascendancy, level),
    uniqueAdvisor: (xml: string, slot: string): Promise<PobUniqueAdvice[]> => ipcRenderer.invoke('pob:uniqueAdvisor', xml, slot),
    runeOptions: (xml: string, slot: string, index: number): Promise<PobRuneOptions> => ipcRenderer.invoke('pob:runeOptions', xml, slot, index),
    gemInsights: (xml: string): Promise<PobGemInsights> => ipcRenderer.invoke('pob:gemInsights', xml),
    captureRect: (rect: { x: number; y: number; width: number; height: number }, mode: 'copy' | 'save', name?: string): Promise<boolean | string> =>
      ipcRenderer.invoke('win:captureRect', rect, mode, name),
    calcs: (xml: string): Promise<PobCalcs> => ipcRenderer.invoke('pob:calcs', xml),
    whatIf: (xml: string): Promise<PobWhatIf> => ipcRenderer.invoke('pob:whatIf', xml),
    nodePreview: (xml: string, id: number, mode = 0): Promise<PobNodePreview> => ipcRenderer.invoke('pob:nodePreview', xml, id, mode),
    gemList: (): Promise<PobGemInfo[]> => ipcRenderer.invoke('pob:gemList'),
    classes: (): Promise<PobClassInfo[]> => ipcRenderer.invoke('pob:classes'),
    configOptions: (xml: string): Promise<PobConfigSection[]> => ipcRenderer.invoke('pob:configOptions', xml),
    gemPlan: (xml: string): Promise<PlanSet[]> => ipcRenderer.invoke('pob:gemPlan', xml),
    /** Precios en exaltadas de poe.ninja (orbes, omens, esencias, huesos). */
    prices: (league: string): Promise<Record<string, number>> => ipcRenderer.invoke('ninja:prices', league),
    scoreItems: (xml: string, kpi: PobKpi, slot: string, items: string[]): Promise<(number | false)[]> => ipcRenderer.invoke('pob:scoreItems', xml, kpi, slot, items),
    onStatus: (cb: (s: PobEngineStatus) => void) => on('pob:status', cb),
  },

  /** Precios de poe.ninja de una categoría de Economía (en divinas). */
  /** Categoría de poe.ninja de cada objeto de intercambio (para saber de qué tipo es cada pestaña). */
  marketCategories: (league: string): Promise<Record<string, string>> => ipcRenderer.invoke('ninja:categories', league),
  market: (league: string, type: string, force = false): Promise<MarketOverview> => ipcRenderer.invoke('ninja:overview', league, type, force),

  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  openPanel: (panel: PanelId) => ipcRenderer.invoke('panel:open', panel),
  selectGame: (id: GameId): Promise<Settings> => ipcRenderer.invoke('game:select', id),
  covers: (): Promise<Partial<Record<GameId, string>>> => ipcRenderer.invoke('cover:get'),
  pickCover: (id: GameId): Promise<boolean> => ipcRenderer.invoke('cover:pick', id),
  resetCover: (id: GameId) => ipcRenderer.invoke('cover:reset', id),
  pasteRegex: (text: string) => ipcRenderer.invoke('regex:paste', text),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),

  plans: {
    state: (): Promise<PlansState> => ipcRenderer.invoke('plans:state'),
    scan: (): Promise<(PlanGroup & { imported: boolean })[]> => ipcRenderer.invoke('plans:scan'),
    create: (key: string): Promise<PlansState> => ipcRenderer.invoke('plans:create', key),
    importFiles: (): Promise<{ state: PlansState; added: number; skipped: number }> => ipcRenderer.invoke('plans:importFiles'),
    setVersion: (id: string, index: number): Promise<PlansState> => ipcRenderer.invoke('plans:setVersion', id, index),
    update: (id: string, patch: PlanPatch): Promise<PlansState> => ipcRenderer.invoke('plans:update', id, patch),
    track: (id: string | null): Promise<PlansState> => ipcRenderer.invoke('plans:track', id),
    storeOriginals: (id: string): Promise<PlansState> => ipcRenderer.invoke('plans:storeOriginals', id),
    restoreOriginals: (id: string): Promise<PlansState> => ipcRenderer.invoke('plans:restoreOriginals', id),
    remove: (id: string): Promise<PlansState> => ipcRenderer.invoke('plans:remove', id),
    detail: (id: string, index: number): Promise<VersionDetail | null> => ipcRenderer.invoke('plans:detail', id, index),
    answer: (accept: boolean): Promise<PlansState> => ipcRenderer.invoke('plans:answer', accept),
    openFolder: () => ipcRenderer.invoke('plans:openFolder'),
    openLibrary: () => ipcRenderer.invoke('plans:openLibrary'),
    exportPob: (xml: string, name: string, link?: string): Promise<{ file: string; existed: boolean; skipped: { passives: number; gems: number; items: number }; passives: number; skills: number; items: number }> =>
      ipcRenderer.invoke('plans:exportPob', xml, name, link),
  },
  onPlansChanged: (cb: (s: PlansState) => void) => on('plans:changed', cb),
  onPlanPrompt: (cb: (p: PlanPrompt | null) => void) => on('plans:prompt', cb),
  onPanelShow: (cb: (p: { panel: PanelId; payload?: any }) => void) => on('panel:show', cb),
  onPanelHide: (cb: () => void) => on('panel:hide', cb),
  onLevelingState: (cb: (s: LevelingState) => void) => on('leveling:state', cb),
  onSettingsChanged: (cb: (s: Settings) => void) => on('settings:changed', cb),
  onGameStatus: (cb: (s: { attached: boolean }) => void) => on('game:status', cb),
  updateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:status'),
  checkUpdate: (): Promise<UpdateStatus> => ipcRenderer.invoke('update:check'),
  applyUpdate: () => ipcRenderer.invoke('update:apply'),
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => on('update:status', cb),
  onLogStatus: (cb: (s: { path: string | null }) => void) => on('log:status', cb),
}

export type Poe2Api = typeof api

contextBridge.exposeInMainWorld('poe2', api)
