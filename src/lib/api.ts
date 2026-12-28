// What the views call. Commands go through `ipc.ts`, typed by the generated contract.
import { call } from "./ipc";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { EntryKind } from "../bindings/EntryKind";
import type { Draft } from "../bindings/Draft";
import type { ItemText } from "../bindings/ItemText";
import type { ReviewInput } from "../bindings/ReviewInput";
import type { NewSession } from "../bindings/NewSession";
import type { SessionByHand } from "../bindings/SessionByHand";
import type { SessionLog } from "../bindings/SessionLog";
import type { Settings } from "../bindings/Settings";
import type { Topic } from "../bindings/Topic";
import type { WindowRequest } from "../bindings/WindowRequest";
import type { Repeat } from "../bindings/Repeat";

const changeHandlers = new Set<(topic: Topic) => void>();
let listening: Promise<unknown> | undefined;

export const api = {
  appInfo: () => call("app_info"),
  /** The notice that a copy was opened in place of a damaged database has been read. */
  recoverySeen: () => call("recovery_seen"),
  getSettings: () => call("get_settings"),
  /** Change only these fields; the rest stay as stored. */
  updateSettings: (patch: Partial<Settings>) => call("settings_update", { patch }),

  currentSession: () => call("session_current"),
  startSession: (session: NewSession) => call("session_start", { session }),
  pauseSession: () => call("session_pause"),
  resumeSession: () => call("session_resume"),
  endSession: (abandoned: boolean) => call("session_end", { abandoned }),
  logSession: (id: string, entry: SessionLog) => call("session_log", { id, entry }),
  /** Add one no timer measured, today's or yesterday's. */
  addSessionByHand: (session: SessionByHand) => call("session_add_by_hand", { session }),
  /** One ended session, to correct its log with `logSession`. */
  endedSession: (id: string) => call("session_ended", { id }),
  awaitingLog: () => call("session_awaiting_log"),
  recentSessions: (limit: number) => call("session_recent", { limit }),
  /** Past sessions that mention every one of these words; without any, all of them. */
  lookBack: (words: string) => call("session_look_back", { words }),
  /** Take back an ended session, logged or not. */
  deleteSession: (id: string) => call("session_delete", { id }),
  /** Undo that: the same session, with its log and its urges. */
  restoreSession: (id: string) => call("session_restore", { id }),
  recordDistraction: (note = "") => call("distraction_record", { note }),

  focusContext: () => call("focus_context"),
  /** Where you stopped, on session `sessionId`: open, or just ended and not yet logged. */
  setPauseNote: (sessionId: string, text: string) =>
    call("session_pause_note", { sessionId, text }),
  scoreboard: () => call("scoreboard_load"),
  setGoal: (statement: string) => call("goal_set", { statement }),
  goalHistory: () => call("goal_history"),
  setTarget: (minutes: number, weekOf?: string) =>
    call("target_set", { minutes, weekOf: weekOf ?? null }),

  loadPlan: (date?: string, revision?: number) =>
    call("plan_load", { date: date ?? null, revision: revision ?? null }),
  /** The week `date` (default today) is in. */
  loadWeek: (date?: string) => call("plan_load_week", { date: date ?? null }),
  savePlan: (date: string, blocks: Draft[]) => call("plan_save", { date, blocks }),
  replan: () => call("plan_replan"),
  startBlock: (blockId: string) => call("plan_start_block", { blockId }),
  addBlock: (date: string, block: Draft) => call("plan_add_block", { date, block }),
  removeBlock: (date: string, blockId: string) => call("plan_remove_block", { date, blockId }),

  /** Undo a delete: the same block, with its sessions and its weekly rule. */
  restoreBlock: (date: string, blockId: string) => call("plan_restore_block", { date, blockId }),

  /** Imported timetables (D29). `calendarId` previews or applies an update of that one. */
  calendarList: () => call("calendar_list"),
  calendarPreview: (content: string, fileName: string, calendarId?: string) =>
    call("calendar_preview", { content, fileName, calendarId }),
  calendarImport: (content: string, fileName: string, calendarId?: string) =>
    call("calendar_import", { content, fileName, calendarId }),
  calendarRemove: (id: string) => call("calendar_remove", { id }),
  recurringList: () => call("recurring_list"),
  /** Make a block of `date`'s plan repeat weekly from that day. */
  recurringCreate: (date: string, blockId: string, repeat: Repeat) =>
    call("recurring_create", { date, blockId, repeat }),
  /** Give the rule this block's title, kind and times; upcoming untouched copies follow. */
  recurringUpdate: (id: string, date: string, blockId: string, repeat: Repeat) =>
    call("recurring_update", { id, date, blockId, repeat }),
  /** Stop repeating from `from` on (that day's copy goes too). */
  recurringStop: (id: string, from: string) => call("recurring_stop", { id, from }),

  shutdownState: () => call("shutdown_state"),
  shutdownCheck: (itemId: string, checked: boolean) => call("shutdown_check", { itemId, checked }),
  shutdownComplete: () => call("shutdown_complete"),
  /** Pressed by mistake: possible for `undoMsLeft`, then the day is closed (D61). */
  shutdownUndo: () => call("shutdown_undo"),
  shutdownSetItems: (items: ItemText[]) => call("shutdown_set_items", { items }),

  review: () => call("review_load"),
  saveReview: (input: ReviewInput, complete: boolean) => call("review_save", { input, complete }),
  blockingStatus: () => call("blocking_status"),
  /** Turn the site-blocking helper on; the system asks for the password. */
  helperEnable: () => call("helper_enable"),
  blocklist: () => call("blocklist_list"),
  addBlockEntry: (kind: EntryKind, value: string) => call("blocklist_add", { kind, value }),
  setBlockEntryEnabled: (id: string, enabled: boolean) =>
    call("blocklist_set_enabled", { id, enabled }),
  removeBlockEntry: (id: string) => call("blocklist_remove", { id }),
  exportJson: () => call("data_export_json"),
  exportCsv: () => call("data_export_csv"),
  /** The week `date` is in, for another calendar. */
  exportWeek: (date: string, hideTitles: boolean) => call("data_export_week", { date, hideTitles }),
  importJson: (content: string) => call("data_import_json", { content }),
  /** Which window this page runs in: "main" or "mini". */
  windowLabel: () => getCurrentWindow().label,
  toggleMini: () => call("mini_toggle"),
  miniVisible: () => call("mini_visible"),
  miniHide: () => call("mini_hide"),
  miniDragStart: (x: number, y: number) => call("mini_drag_start", { x, y }),
  miniDragMove: () => call("mini_drag_move"),
  miniDragEnd: () => call("mini_drag_end"),
  showMain: () => call("show_main"),
  /** macOS and Windows: the Releases page, in the browser. */
  openReleases: () => call("open_releases"),
  /** Start at login (D31): an XDG autostart entry, written or removed at once. */
  autostart: () => call("autostart_get"),
  setAutostart: (enabled: boolean) => call("autostart_set", { enabled }),

  /**
   * Subscribe to what the backend changed; returns an unsubscribe function. The window listens
   * once and for good: a subscription of its own takes each screen a moment, and it would miss a
   * save that ends meanwhile and keep showing what was there before.
   */
  onChanged(handler: (topic: Topic) => void): () => void {
    listening ??= listen<Topic>("changed", (e) => {
      for (const h of [...changeHandlers]) h(e.payload);
    });
    changeHandlers.add(handler);
    return () => void changeHandlers.delete(handler);
  },
  /** Subscribe to what the tray, a hotkey or the command line asks the window to do. */
  onRequest(handler: (request: WindowRequest) => void): () => void {
    const pending = listen<WindowRequest>("request", (e) => handler(e.payload));
    return () => void pending.then((stop) => stop());
  },
};
