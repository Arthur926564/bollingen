import { useEffect, useState } from "react";
import type { Settings } from "../bindings/Settings";
import { DataSection } from "../components/DataSection";
import { TimetableSection } from "../components/TimetableSection";
import { ErrorNote, Page } from "../components/Page";
import { api } from "../lib/api";
import { WEEKDAYS } from "../lib/dates";
import { COMMANDS, desktopHelp, type DesktopHelp } from "../lib/desktop";
import { errorMessage } from "../lib/errors";
import { changedFields, sameValue } from "../lib/settings";
import { THEMES, useTheme } from "../lib/theme";
import { useChanged } from "../lib/useChanged";
import { useQuery } from "../lib/useQuery";
import type { Theme } from "../bindings/Theme";
import { PLATFORM } from "../lib/platform";

export function SettingsView({
  section,
  onSectionShown,
}: {
  /** The id of a section to scroll to, once. */
  section?: string;
  onSectionShown?: () => void;
} = {}) {
  const settings = useQuery(api.getSettings);
  // The theme picker, the Blocking page and imports change settings too.
  useChanged(["settings"], settings.reload);
  const info = useQuery(api.appInfo);
  // Once the form above has loaded, so the section doesn't move after the scroll.
  const loaded = settings.data !== undefined;
  useEffect(() => {
    if (!section || !loaded) return;
    document.getElementById(section)?.scrollIntoView({ block: "start" });
    onSectionShown?.();
  }, [section, loaded, onSectionShown]);
  return (
    <Page title="Settings">
      <ErrorNote message={settings.error ?? info.error} />
      <ThemePicker />
      {/* Linux's autostart entry; macOS and Windows get theirs in a later stage (D32). */}
      {PLATFORM === "linux" && <StartAtLogin help={desktopHelp(info.data?.desktop)} />}
      {settings.data && (
        <SettingsForm stored={settings.data} help={desktopHelp(info.data?.desktop)} />
      )}
      <div id="timetable" className="border-rule mt-12 scroll-mt-8 border-t pt-8">
        <TimetableSection />
      </div>
      <div className="border-rule mt-12 border-t pt-8">
        <DataSection />
      </div>
      {info.data && (
        <p className="text-muted mt-10 text-sm">
          Version {info.data.version}. Your data is in <code>{info.data.dataDir}</code>
        </p>
      )}
      {PLATFORM !== "linux" && <NewVersions />}
      {PLATFORM === "windows" && (
        <p className="text-muted mt-2 text-sm">
          Can't see the tray icon? Windows may keep it behind the ^ arrow next to the clock: drag it
          onto the taskbar to keep it in sight.
        </p>
      )}
    </Page>
  );
}

const HOTKEYS = [
  ["hotkeyStart", "Start or pause a session", "--toggle"],
  ["hotkeyDistraction", "Log a distraction", "--distraction"],
  ["hotkeyOpen", "Open Bollingen", "--show"],
] as const;

function SettingsForm({ stored, help }: { stored: Settings; help?: DesktopHelp }) {
  const [draft, setDraft] = useState(stored);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();
  // What the form started from. When the stored settings change elsewhere (the theme picker,
  // the Blocking page, an import), untouched fields follow them; fields you edited stay.
  const [base, setBase] = useState(stored);
  if (!sameValue(stored, base)) {
    setDraft({ ...stored, ...changedFields(base, draft) });
    setBase(stored);
  }
  const set = (patch: Partial<Settings>) => {
    setDraft({ ...draft, ...patch });
    setStatus(undefined);
  };

  return (
    <form
      className="grid max-w-md gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        // Only what you changed here: other screens' changes stay.
        api.updateSettings(changedFields(base, draft)).then(
          ({ settings, hotkeyErrors }) => {
            setDraft(settings);
            setBase(settings);
            setStatus(
              hotkeyErrors.length
                ? {
                    ok: false,
                    text: `Saved, but some shortcuts failed: ${hotkeyErrors.join("; ")}`,
                  }
                : { ok: true, text: "Settings saved" },
            );
          },
          (err: unknown) => setStatus({ ok: false, text: errorMessage(err) }),
        );
      }}
    >
      <fieldset className="grid gap-5">
        <legend className="mb-3 font-semibold">Days and weeks</legend>
        <label className="grid gap-1.5">
          A new day starts at
          <select
            name="dayStartHour"
            className="field"
            value={draft.dayStartHour}
            onChange={(e) => set({ dayStartHour: Number(e.target.value) })}
          >
            {Array.from({ length: 13 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, "0")}:00
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5">
          Weeks start on
          <select
            name="weekStartsOn"
            className="field"
            value={draft.weekStartsOn}
            onChange={(e) => set({ weekStartsOn: Number(e.target.value) })}
          >
            {WEEKDAYS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5">
          New sessions last (minutes)
          <input
            name="defaultSessionMinutes"
            type="number"
            min={1}
            max={720}
            className="field"
            value={draft.defaultSessionMinutes}
            onChange={(e) => set({ defaultSessionMinutes: Number(e.target.value) })}
          />
        </label>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-3 font-semibold">During a session</legend>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="miniWindow"
            className="accent-deep mt-1 size-4"
            checked={draft.miniWindow}
            onChange={(e) => set({ miniWindow: e.target.checked })}
          />
          <span>
            Show the mini window when you switch away
            <span className="text-muted block text-sm">
              A small timer with your intention and the minutes left.{" "}
              {PLATFORM === "linux" ? (
                <>
                  <kbd>M</kbd> or <code>bollingen --mini</code> toggles it.
                </>
              ) : (
                <>
                  <kbd>M</kbd> toggles it.
                </>
              )}
            </span>
            {help?.mini && (
              <span data-testid="mini-help" className="text-muted mt-1 block text-sm">
                {help.mini}
              </span>
            )}
          </span>
        </label>
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-1 font-semibold">Reminders</legend>
        <p className="text-muted text-sm">
          The only notifications besides the end of a session. Leave a time empty to turn one off.
        </p>
        <label className="grid gap-1.5">
          Remind me to shut down at
          <input
            name="shutdownTime"
            className="field"
            placeholder="17:30"
            value={draft.shutdownTime}
            onChange={(e) => set({ shutdownTime: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            Weekly review on
            <select
              name="reviewWeekday"
              className="field"
              value={draft.reviewWeekday}
              onChange={(e) => set({ reviewWeekday: Number(e.target.value) })}
            >
              {WEEKDAYS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5">
            at
            <input
              name="reviewTime"
              className="field"
              placeholder="15:00"
              value={draft.reviewTime}
              onChange={(e) => set({ reviewTime: e.target.value })}
            />
          </label>
        </div>
      </fieldset>

      {help ? (
        <WaylandShortcuts help={help} />
      ) : (
        <fieldset className="grid gap-5">
          <legend className="mb-1 font-semibold">Global shortcuts</legend>
          <p className="text-muted text-sm">
            Leave a field empty to turn that shortcut off.
            {PLATFORM === "linux" &&
              " On Wayland, bind the command shown under each field in your compositor instead."}
          </p>
          {HOTKEYS.map(([key, label, flag]) => (
            <label key={key} className="grid gap-1.5">
              {label}
              <input
                name={key}
                className="field"
                value={draft[key]}
                onChange={(e) => set({ [key]: e.target.value })}
              />
              {PLATFORM === "linux" && <code className="text-muted text-sm">bollingen {flag}</code>}
            </label>
          ))}
        </fieldset>
      )}

      <div className="flex items-center gap-4">
        <button type="submit" className="btn btn-primary">
          Save settings
        </button>
        {status && (
          <span role="status" className={status.ok ? "text-muted" : "text-alert"}>
            {status.text}
          </span>
        )}
      </div>
    </form>
  );
}

/** The app never checks by itself (no network requests): it opens the Releases page. */
function NewVersions() {
  const [error, setError] = useState<string>();
  return (
    <div className="text-muted mt-2 text-sm">
      <button
        type="button"
        className="text-ink cursor-pointer underline-offset-2 hover:underline"
        onClick={() => {
          setError(undefined);
          api.openReleases().catch((err: unknown) => setError(errorMessage(err)));
        }}
      >
        Check for new versions
      </button>{" "}
      opens the Releases page in your browser.
      <ErrorNote message={error} />
    </div>
  );
}

/** Applies at once, like the theme: the autostart entry is the setting, not the form. */
function StartAtLogin({ help }: { help?: DesktopHelp }) {
  const autostart = useQuery(api.autostart);
  const [error, setError] = useState<string>();
  const enabled = autostart.data?.enabled ?? false;
  return (
    <fieldset className="mb-10 grid max-w-md gap-3">
      <legend className="mb-3 font-semibold">Start at login</legend>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="autostart"
          className="accent-deep mt-1 size-4"
          checked={enabled}
          disabled={!autostart.data}
          onChange={(e) => {
            setError(undefined);
            api.setAutostart(e.target.checked).then(autostart.reload, (err: unknown) => {
              setError(errorMessage(err));
            });
          }}
        />
        <span>
          Open Bollingen when you log in
          <span className="text-muted block text-sm">
            It starts quietly, in the tray or minimised, so reminders, scheduled internet blocks and
            your shortcuts work from the start of the day.
          </span>
          {help?.login && (
            <span data-testid="login-help" className="text-muted mt-1 block text-sm">
              {help.login}
            </span>
          )}
        </span>
      </label>
      <ErrorNote message={error ?? autostart.error} />
    </fieldset>
  );
}

/** Wayland doesn't let apps grab shortcuts, so the desktop binds the commands instead. */
function WaylandShortcuts({ help }: { help: DesktopHelp }) {
  return (
    <section data-testid="wayland-shortcuts" className="grid gap-3">
      <h2 className="font-semibold">Shortcuts on {help.label}</h2>
      <p className="text-muted text-sm">
        On Wayland, apps can't set global shortcuts themselves. {help.shortcuts}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {COMMANDS.map(([label, command]) => (
          <div key={command} className="contents">
            <dt>{label}</dt>
            <dd>
              <code className="select-all">{command}</code>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Fixed colours, so each choice previews itself whatever the current theme. */
const SWATCH: Record<Exclude<Theme, "system">, { paper: string; ink: string; deep: string }> = {
  light: { paper: "#edf1f2", ink: "#152732", deep: "#1c5273" },
  dark: { paper: "#101a21", ink: "#dbe6ea", deep: "#6fb0cf" },
};

function Swatch({ theme }: { theme: Theme }) {
  const half = (t: keyof typeof SWATCH, clip?: string) => (
    <span
      className="absolute inset-0 grid content-center gap-1 px-2"
      style={{ background: SWATCH[t].paper, clipPath: clip }}
    >
      <span className="h-1 w-7 rounded-full" style={{ background: SWATCH[t].ink }} />
      <span className="h-1 w-4 rounded-full" style={{ background: SWATCH[t].deep }} />
    </span>
  );
  return (
    <span className="border-rule relative block h-10 w-16 overflow-hidden rounded border">
      {theme === "system" ? (
        <>
          {half("light")}
          {half("dark", "polygon(100% 0, 100% 100%, 0 100%)")}
        </>
      ) : (
        half(theme)
      )}
    </span>
  );
}

function ThemePicker() {
  const { theme, choose, error } = useTheme();
  return (
    <fieldset className="mb-10 grid max-w-md gap-3">
      <legend className="mb-3 font-semibold">Appearance</legend>
      <div role="radiogroup" aria-label="Theme" className="flex gap-3">
        {THEMES.map(({ id, label }) => (
          <label
            key={id}
            className="group has-[:checked]:text-ink text-muted grid cursor-pointer justify-items-start gap-1.5 text-sm"
          >
            <input
              type="radio"
              name="theme"
              value={id}
              className="peer sr-only"
              checked={theme === id}
              onChange={() => void choose(id)}
            />
            <span className="group-hover:outline-rule peer-checked:outline-deep! rounded-md outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-150 peer-focus-visible:outline-deep">
              <Swatch theme={id} />
            </span>
            {label}
          </label>
        ))}
      </div>
      <p className="text-muted text-sm">
        Sessions always sink into deep water, whatever you pick here.
      </p>
      {error && (
        <p role="alert" className="text-alert text-sm">
          {error}
        </p>
      )}
    </fieldset>
  );
}
