# Moving the data folder to the app's name (design only)

**Not built** (Q19 in [DECISIONS.md](../DECISIONS.md)). On Linux the app is still
`local.deepwork.app` to the system, and its database `deepwork.db`, from before two renames (D26,
D33). This is how to change both without risking anyone's data.

|                 | Today                                    | After                                              |
| --------------- | ---------------------------------------- | -------------------------------------------------- |
| Identifier      | `local.deepwork.app`                     | `io.github.arthur926564.bollingen` (as macOS, D34) |
| Data folder     | `~/.local/share/local.deepwork.app/`     | `~/.local/share/io.github.arthur926564.bollingen/` |
| Database        | `deepwork.db`                            | `bollingen.db`                                     |
| One app at once | D-Bus name `<identifier>.SingleInstance` | the new name **and** the old one                   |

The identifier decides nothing else that matters: the helper, its hosts section, the shortcuts, the
desktop entry and the autostart entry go by the name `bollingen`. Repo builds (`….dev`) change
identifier without moving anything: their data is disposable.

**macOS and Windows** already use the new identifier but would create `deepwork.db`. Nobody has
data there yet, so name it `bollingen.db` before the first release on them, and they never need this.

## Rules

1. **Copy, never move.** Once the copy is made, the app never changes the old data and never uses it
   as its database again. It only looks there, read-only, for rows newer than the copy. The old folder
   is the backup, and an older version still opens it.
2. **One rename decides.** Until `bollingen.db` exists under that name in the new folder, nothing
   has happened, and the next start tries again.
3. **A failure before that rename doesn't stop the app**, and never shows an empty one: it goes on
   with the old database, writes the reason to the log, and tries again at the next start.
   **After it, there is no way back to the old database:** if `bollingen.db` can't be opened, the app
   says so and stops, as it does today. Falling back then would hide everything written since, or
   strand what is written next.
4. **Never two databases in use.** Old and new versions exclude each other before either opens one.

## Locks: old and new exclude each other

An older version (Bollingen or Cloister) only knows the old D-Bus name. So the new one:

1. Offers its arguments to a running app, as `handover.rs` does now: at the new name, then at the
   old one. If either answers, this launch is over. After an upgrade with the old version still
   running, that one simply stays in charge until it is closed, as today.
2. Takes the **old** name too, without queueing, and keeps it until it exits. It answers there with
   the same `ExecuteCallback`, at the old path, so an old version started later hands over and exits.
   The plugin holds one name only: the second is a small `zbus` service of ours.
3. Copies only if it has both names, and asks the bus who owns the new one: the plugin starts the app
   without a word when it couldn't take it. If another process has one, it hands over to that. With no
   session bus there is no lock to rely on, so it doesn't copy: it uses `bollingen.db` if it is
   there, the old database otherwise.

The old name can go once no supported version uses it; it costs nothing to keep.

## The copy

At start, after the locks and before anything makes a window: WebKit creates and fills the data folder.
The database is opened in Tauri's `setup` hook today, which is too late for this: the configured
windows exist by then. So the copy goes in a small plugin registered right after the single-instance
one, or before the `Builder`, with both names taken by our own code.

1. `bollingen.db` exists → open it. Done.
2. No old `deepwork.db` either → a new user: create `bollingen.db`.
3. Create the new folder, 0700 from the start (`make_private`, D40).
4. Remove a `bollingen.db.partial` left by an earlier try, then copy the database into it with
   `VACUUM INTO`, and make it 0600. That includes what is still in the write-ahead log, which copying
   the file would lose. The old database is opened read-only, without migrating it.
5. Check the copy: `PRAGMA integrity_check`, the same `user_version`, the same number of rows in
   every table.
6. Copy the files in `backups/` and `exports/`, if any, as 0600. WebKit's caches stay behind; the one
   thing kept there, the theme for the first paint, is written again from the settings.
7. Make the old folder 0700: old versions left it readable by other accounts. If that fails, log it
   and go on.
8. If "Start at login" is on, write its entry again for this program: it may name an old AppImage,
   which would start the old version on the old data at the next login. If that fails, go
   on, and say once in the app that the old entry must be removed by hand. It comes before the rename because step 1 skips everything after it, and it does no harm if
   the rename then fails.
9. Flush the copy and the folder to disk, rename the copy to `bollingen.db`, flush the folder again.
   From here rule 3's second half holds, even if that last flush fails.
10. Open `bollingen.db`. Schema migrations run now, on the copy, with their usual backup.

**This release adds no schema migration.** While the app has to go on with the old database (a copy
that failed, no session bus), it opens it as today, which would migrate it, and older versions refuse
a newer database. Someone who skipped a release still gets that release's migrations on the old
database in that case; the backup made before them is what their older version can open. The release
notes must say so.

`BOLLINGEN_DATA_DIR` names a folder outright, so it skips all of this. There the app opens
`bollingen.db`, or `deepwork.db` if only that one exists.

## What you would see

- Settings shows the new path and, while the old folder exists, one line: "Your data was copied
  here on `<date>`. The old copy is in `<path>`; you can delete it."
- **Going back** to an older version works, with the data as it was on that date: what came later
  stays in the new folder. The release notes must say so. Export before going back.
- **Going back, then forward again:** the app opens `bollingen.db` and never merges. If the old
  database holds rows newer than the copy, it says so once, so that they can be exported from there.

## Proof before release

| Case                                                               | Expected                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------- |
| Old folder with data only in the write-ahead log                   | Every row is in the copy; the old rows are unchanged |
| Killed at each step from 3 to 10, then started again               | Same result as an undisturbed start                  |
| Disk full, folder not writable, damaged old database               | Opens the old database, or reports it as today       |
| Old version running, new one started, and the reverse              | One process; the second launch's action reaches it   |
| New user; second start; old folder deleted later                   | No copy; no second copy; still opens                 |
| Opening `bollingen.db` fails after the rename (disk full, damaged) | The app says so; the old database isn't opened       |
| Folder and file modes                                              | 0700 for both folders, 0600 for new files            |
| The packaged app on a copy of real data, in a throwaway account    | Checked by hand                                      |

The tests need a data home of their own (`XDG_DATA_HOME`) and the private D-Bus that e2e already has.
The lock cases need an old build: v0.1.0's AppImage serves.

## When

In a release of its own, so that a problem has one possible cause, and the sooner the better: every
new user of the old name is one more folder to copy. Size: about a day, mostly the tests.
