# Changelog

All notable changes to Bollingen. Versions follow [semantic versioning](https://semver.org/);
before 1.0, a minor version may change things in ways you notice.

## 0.4.1

- **See the whole week in Plan.** Press **Week**, or `W`: seven days side by side with their deep hours, next to your weekly target if you set one. Press a
  day or a block to open that day and change it. The week fills the window, whatever its size. The last step of the weekly review leads there too.
- **Copy a week into another calendar.** **Export week…** saves your blocks as a file that Google Calendar, Outlook and others can import, with or
  without their titles. It is a copy: later changes here don't follow.
- **On Linux, lists and menus have Bollingen's theme.** With the light theme on a dark desktop, a black list opened on a pale page, and the other way round.
- **"System" finds a dark theme set only in GTK's settings file,** as is usual on Hyprland and Sway.
- **The light theme is easier to read:** borders, the page you are on, and empty days on the Scoreboard stand out more.

Coming from 0.3.0? Read [what 0.4.0 changed](https://github.com/Arthur926564/bollingen/blob/main/CHANGELOG.md#040) too: it is the larger of the two.

## 0.4.0

What your notebook says is what happened: a slip can be taken back, and forgotten work added.

- **Add a session you forgot to time.** Under your recent sessions, **Add a session by hand** takes today's or yesterday's work. It asks what got
  done, why the timer didn't run, and for your word that you really did it. It always shows as added by hand, and the weekly review says how much of
  your week no timer measured. The same minutes can't count twice.
- **Take back a session.** Started or logged one by mistake? Press **Delete this session** on the log form, or press the session in
  your recent sessions, then **Delete**. **Undo** or `Ctrl+Z` brings it back for 30 seconds, unless you start another session or add one by hand. A session you
  hadn't logged yet fills the start form in again, so a wrong length costs no retyping.
- **Press a recent session and you see that one,** marked, also among many with the same words.
- **A shutdown is final.** After _Shutdown complete_, Bollingen stays closed until the next day; you can no longer reopen the workday in the
  evening, and no reminder comes after it. Pressed by mistake? **Undo** is there for 30 seconds.
- **Moving to another computer** takes one file: export JSON on the old one, import it on the new one. Settings and the guide now say so.
- **"Abandon" is now "End early"**, which is what it does: the session is kept.
- **After several sessions without a log,** Bollingen asks first about the one you just ended.
- **`Ctrl+Enter` pressed twice** when you correct a log no longer reaches the form above, where it could start or log another session.
- **Notifications on Linux can't be cut off by a bad message.** One from another program could have silenced them until you restarted Bollingen.
- **An export with swapped shortcuts can be imported.** If one of your shortcuts used the keys another one starts with, the new computer refused the file.
- **On Windows, shortcuts start as `Alt+Shift+S`, `D` and `O`.** `Ctrl+Alt` is also AltGr there, so the old ones took letters such as ś and ó from every
  app. Importing a file from Linux changes them too, and says so. An installed copy keeps its own: change them in Settings.
- **If Bollingen can't open your notebook, it says why,** and in which folder your data is. Before, it just didn't start.
- **On Windows, starting Bollingen twice in quick succession** no longer ends it before its window appears.
- **If the file with your data is gone, its newest daily copy is opened,** as when it is damaged. Bollingen used to start empty, and in time replaced the copies.
- **A weekly target set on the Scoreboard after the weekly review holds.** On Monday, the review's target came back.
- **Outlook calendars from another time zone** come in at the right hour. To correct one you already have, choose **Update from file…** under Timetable in Settings: importing it anew would add it twice.
- **A key held down counts once.** Holding `D` logged many urges, and holding `R` re-planned the day many times.
- **`Enter` no longer ends more than you meant:** on a step of the shutdown checklist it ended the day, and pressed twice on **Next** it completed the weekly review.
- **During a session, the Scoreboard's colours** no longer run backwards in the light theme.

## 0.3.0

Your notebook gives back what you put in it, and looks after it.

- **Find past work.** Above your recent sessions, type a few words, such as "thesis": every session that mentions
  them, what got done, where you stopped, and the hours they add up to. Press a recent session to see the others with
  the same words, or **Show all** to read back your latest 200 sessions. No projects or tags: your own words are enough.
- **Correct a log.** A typo or a wrong number in a saved log can be fixed: find the session, then press **Correct**. The
  timer's own minutes never change and stay beside yours when they differ.
- **A refused change to your plan is always reported.** When a change is refused just as you leave Plan, or go to another day, the
  app now says which day it was about and why.
- **The mini window goes where you put it.** On Windows it couldn't be moved, and appeared near the top left. It now starts at
  the bottom right, follows the mouse when you drag it by its text, and is where you left it the next time, even after
  a screen was unplugged. Moving or clicking it never takes the keyboard from the app you are working in. It is also
  no longer missing when Bollingen opened behind another app. On Linux, where your window manager allows it, you can drag it
  the same way.
- **The mini window has an ×**, which hides it until the session ends. `M` or the tray icon brings it back. On a touch screen, a
  tap shows its buttons.
- **Your notebook survives a damaged file.** Bollingen now keeps a copy of your data for each of the last five days it ran. If the
  file is damaged, by a power cut for example, it opens the newest good copy and tells you which day it is from; what you
  added after that copy is missing. Before, the app might not open at all.
- **Short blocks can be read.** A 15-minute block in Plan showed only the top half of its title and times. It is also
  easier to move: pulling its lower half used to resize it.

## 0.2.0

- **Cloister is now called Bollingen**, after the tower where Carl Jung went to think, which
  opens _Deep Work_. Two other Mac apps already use the name Cloister. Your data carries over
  as is, Cloister exports still import, and the new helper clears any block the old one left
  behind. The command is now `bollingen`, the helper `bollingen-blockd`, and the mini
  window's title "Bollingen mini": update your shortcuts and window rules. If you turned on
  the site-blocking helper, turn on `bollingen-blockd` once more (the Blocking page offers
  it). The new packages replace the `cloister` package. **Quit Cloister from its tray icon before you
  install:** while it runs, starting Bollingen only brings Cloister back.

### Planning

- **Free time in the day.** Plan lists the free stretches from now to your last block; **Use** puts a
  deep block in one. It never fills your day by itself.
- **Move the meeting, not the work.** When moving one of your own blocks would make room for one more
  90-minute block, Plan says which and where. **Move it** does it, and Undo takes it back.
- **Import your timetable** from an .ics file (Settings → Timetable): lectures become
  commitments in your plan, a year ahead at most. Update it from a newer file, or remove it,
  from today on; blocks you changed stay as you left them.
- Commitments may now overlap other blocks; overlapping blocks are drawn side by side.
- **Undo a deleted block.** For 8 seconds, in the planner and in the review: click Undo or
  press `Ctrl Z`. The block comes back with its sessions and its weekly repeat.
- **The planner keeps up with the clock.** The red line moves, and a page left open overnight shows
  the new day. It waits while you are typing.

### Sessions

- **Easier to begin.** The start form's "Last time…" line has **Start now**, which picks the work up
  again in one press, and there is a 10-minute length for short gaps.
- **Where you stopped.** While paused, press `N` and write where you stopped; it shows when you
  resume and in the mini window. A session that stopped before its plan asks for a next step,
  the start form offers it next time ("Continue this"), and Shutdown lists what you left open
  today, each with its next step.
- **Planned vs actual.** After five sessions, the start form shows how long your sessions
  planned there really ran (medians). The weekly review lists the deep time each day's first
  plan held next to what you logged.
- **The timer next to your count.** When the minutes you count differ from the timer's, the log
  form, Recent sessions and the review show both. The focus rating asks how focused the session
  felt.
- Sessions you abandon are called "ended early", and their log asks what got in the way. A week
  below its target is "under the target".

### Looking back

- **A Scoreboard that forgives a bad week.** It counts your weeks on target in the last 12
  ("3 of 11") instead of a run that resets to zero; the current and longest runs sit in a quiet
  line below. After a week or more away, the start form and the Scoreboard say welcome back.
- **An if-then plan from your weekly review.** The review asks for one plan for next week:
  "If it's around 14:00 and I want to check chat, then I'll close it and press D." It shows
  above the start form all week, and the next review asks whether it happened. You can still
  write freely instead.
- **No verdict on weeks before you started.** The review and the Scoreboard no longer compare them
  with a target you never set.
- **"Why?" on most screens**: what studies found about the practice, how strong that evidence is and
  what it doesn't show, with sources. The same page is in the documentation.
- The weekly review plans blocks of any 5-minute length, such as 25 or 50, and a refused number says
  why.
- Shutdown tells you when sessions still wait for their log, since their minutes don't count yet.

### Blocking

- **Turn on site blocking from the app:** when the helper is installed but off, the Blocking
  page offers a button; your system asks for your password. If it can't (no password dialog
  on the desktop), the page shows the command to run instead.
- **Safer blocking.** The blocklist refuses programs that keep your desktop running (your
  shell, compositor, audio…) and runtimes such as python or node, and says why. The site
  helper survives a power cut mid-write without leaving sites blocked or losing your own
  lines in `/etc/hosts`, follows the file if another program replaces it, and runs under
  tighter limits. It no longer rewrites a hosts file that holds nothing of Bollingen's. Up to
  500 sites can be switched on at once.
- **The Blocking page tells you when your sites are not blocked**, and why. It said they were
  even when the helper couldn't write the block. It also says when they are still blocked.
- Removing the Arch package turns the site helper off first.

### On your desktop

- **Start at login** (Settings): Bollingen then starts in the tray, or minimised where there is no
  tray, so reminders and scheduled blocks run all day. Off until you turn it on.
- **At home on more desktops.** On Wayland, Settings shows how to bind the shortcuts on yours (GNOME,
  KDE, Sway, Hyprland), and outside Hyprland the mini window starts turned off on a new install, since it can't stay on
  top there. A workaround for NVIDIA cards on Wayland, where the window could open blank, is applied by itself. Without a tray, closing
  the window minimises it during a session and quits otherwise.
- **Easier to read.** Nothing fades below a readable contrast any more: the sidebar during a
  session, blocks before a re-plan, block times, hints in empty fields, and the coloured
  blocks in dark mode.
- **The keyboard help lists every shortcut**, Enter and Delete included, and the keys behind it
  wait until you close it: Space no longer pauses the session under it.
- **Keys go where you expect.** Space pauses even after you click "Urge resisted"; Enter on a
  button you reached with Tab presses that button.
- **`Ctrl Enter` works wherever you are** on Shutdown and in the weekly review, and saves the session
  log too.
- Questions such as "Replace all your data?" can be answered from the keyboard, and `Esc` cancels.
- Screen readers hear which block you are on in the planner.

### Your data

- **What you typed waits for you.** Look at another screen in the middle of the start form, the
  session log, the weekly review, your goal or the checklist, and it is still there when you
  come back, until you save, cancel or quit. The review also saves itself when you leave it.
- **Imports are checked** against the same rules as the app, so a damaged or edited file is
  refused with the row named, and your data stays as it was. A blocked app that is now
  protected (say `java`) comes in switched off, and the import tells you.
- Importing a damaged export can no longer leave Plan, Shutdown and Review unable to open: it is
  refused, and the message says where.
- A file crafted to crash the app on import no longer can.
- Your data folder, backups and exports are readable by you only. Only the newest 5 backups
  of each kind are kept.
- **You can check a download.** Each file of a release comes with a signed statement of the
  commit it was built from; the release notes say how to verify it.

### Fixes and details

- **Settings scrolls once.** The window around it could scroll too, past the end of the page.
- **A window that never freezes.** Exports, imports and timetable files are handled off the
  window's thread, and the Blocking page never waits for the site helper: a helper that
  stopped answering used to freeze the app.
- **Lighter in the background**: under a third of the database reads per second, and the
  planner and start form stay quick after a year of use.
- Changing a setting on one screen no longer undoes a change made on another. A stored
  setting the app can't use (from an older version, say) is set aside and noted in the log,
  instead of blocking every change, even the theme.
- The tray no longer keeps showing a session you just ended.
- **No more blank or silent screens.** A page that fails shows what went wrong with a Try
  again button; failed loads and actions say so, in the mini window too.
- **Number fields** no longer jump to 0 when you clear them, and say what's wrong with a
  value when you leave them. A start or end time the planner can't use says why.
- Your settings keep the values you started with when a later version changes a default.
- A tick made while the previous one was being saved could, rarely, jump back unsaved.
- `bollingen --toggle`, `--mini` and the like no longer crash on their way out, which happened
  about once in 1,300 times (the action itself always worked).
- The tally is called "urges" everywhere (the tray and Settings said "distractions"), and the
  weekly target's editor has a Cancel button.
- A screen opened just as a save finished could keep showing what was there before. It no longer misses it.
- **Planner: a title or a valid time you are typing is no longer lost** when you press the timeline
  before leaving the field: another block, an empty spot, or a drag of the same block.
- Planner: starting a session or re-planning right after an edit waits for it to be saved, and
  stops if it wasn't. The two halves of a re-planned block no longer mix up their titles.
- Imported shortcuts work at once instead of after a restart. The internet schedule keeps your
  unsaved edits when you switch screens.
- A reminder set after midnight comes that night, not the next morning.

## 0.1.0

The first public release. Cloister is a planner and focus app for Linux, inspired by the
book _Deep Work_.

- **Deep sessions:** say what you'll produce, where, and your rules, then focus. Pause, end or
  abandon; an honest end-of-session log (minutes that count, quality, what got done, what
  distracted you). A crash or sleep never inflates your time.
- **Time-block planner:** plan the day on a timeline with the mouse or keyboard; deep,
  shallow, break, admin and commitment blocks; weekly repeating blocks; _re-plan from now_
  keeps every version of the day.
- **Scoreboard:** one goal, a weekly deep-hours target, weeks on target in a row, a 12-week
  heatmap.
- **Shutdown ritual and weekly review:** an end-of-day checklist and a calm screen until
  morning; a guided weekly review.
- **Distraction control:** block sites and apps during sessions and outside your internet
  windows. Site blocking uses a small optional helper (`cloister-blockd`) that lifts the
  block by itself if the app crashes.
- **Tray, mini window and command-line actions** (`cloister --toggle`, `--distraction`,
  `--mini`, `--show`) for Wayland compositors such as Hyprland.
- **Your data:** one local SQLite file; export everything to JSON or CSV, import with an
  automatic backup. No account, no telemetry.
- **Packages:** .deb, .rpm and AppImage on the Releases page; an Arch package from the
  repository. The .deb and .rpm include the site-blocking helper.

Before this release the app was called "Deep Work". If you used that version: your data
carries over as is, exports from it still import, and the new helper clears any block the
old one left behind. Replace `deepwork` with `cloister` in your shortcuts, and the mini
window's title is now "Cloister mini".
