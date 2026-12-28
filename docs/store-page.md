# The Microsoft Store page

What to enter in Partner Center, and in which order (D54). The Windows version has no site or app
blocking and no start at login yet: nothing here may promise them.

## Texts

**Short description** (the first 270 characters show)

> A quiet notebook for deep work. Plan your day in blocks, give one thing your full attention, write
> down how it went, and end the day properly. Free, open source, no account.

**Description**

> Needs Microsoft Edge WebView2, which is free and already on most Windows computers.
>
> Some work needs an hour or two without interruption: writing, studying, designing, solving something hard.
> That is deep work. Bollingen helps you plan time for it, notice what pulls you away, and see how much of
> it you really had.
>
> Plan your day in blocks. Put your deep work, meetings, email and breaks on one timeline. Import
> your calendar from a file. When the day changes, plan the rest again from now.
>
> Start a session. Say what you want to produce, then begin. When you feel the urge to check something,
> press D, or Alt+Shift+D from another app. Bollingen counts the urge, and you carry on working. A small window can show the minutes left, wherever you put it.
>
> Write down how it went. What you got done, how focused it felt, and where to pick it up next time.
>
> End the day. A short checklist you can edit, then the workday is over.
>
> Look back once a week. See your hours, what pulled you away, and choose next week's target.
>
> Bollingen is not a Pomodoro timer. You choose how long each session lasts, from a few minutes
> to a whole morning, and only three things ever notify you: the end of a session, the end of your day and your weekly review.
>
> Most screens have a small "Why?" that says what research found about the practice, and what it
> doesn't show.
>
> Your notes stay on your computer: no account, no tracking, no network requests. Uninstalling the app deletes
> them, so export them from Settings first if you want to keep them.
>
> On Windows, Bollingen does not block websites or apps yet. The Blocking page only keeps your lists for later.
>
> Bollingen is free software (GPL-3.0). It is inspired by the book Deep Work and is not affiliated with its
> author or publisher.

**Features** (one per line)

- Plan the day in blocks on a timeline, and see the whole week
- Import a calendar from an .ics file, and export your week as one
- Sessions of any length you choose, up to 12 hours
- Count an urge with a keypress instead of following it
- A small window with the minutes left
- Find past sessions by their words, with the hours they add up to
- A shutdown checklist for the end of the day
- A weekly review and a target of deep hours
- Light and dark
- Export everything as JSON or CSV

**What's new** (0.4.1, together with 0.4.0's)

> See your whole week in Plan: press Week, or W. Press a day to open and change it.
>
> Copy a week into Google Calendar, Outlook or another calendar: Export week… saves it as a file, with or without the titles.
>
> The light theme is easier to read.
>
> Forgot the timer? Add a session of today or yesterday by hand. It always shows that no timer measured it.
>
> Take back a session you started or logged by mistake. You have 30 seconds to undo that.
>
> Press a recent session to read it, correct it or delete it.
>
> A shutdown is final: once your workday is over, Bollingen stays closed until the next day. Pressed by mistake? Undo is there for 30 seconds.
>
> Moving to another computer takes one file: export it on the old one, import it on the new one. Settings says how.
>
> "Abandon" is now "End early", which is what it does: the session is kept.
>
> Shortcuts from other apps start as Alt+Shift+S, D and O on a new install: Ctrl+Alt types letters on some keyboards. If yours still use Ctrl+Alt, you can change them in Settings.
>
> If Bollingen can't open your notebook, it now tells you why.

## Pictures

From [`screenshots/store/`](screenshots/store) (`make store-screenshots`), in this order, with these captions:

1. `plan.png`: Your day on one timeline. When it changes, plan the rest again.
2. `session.png`: One thing, your full attention.
3. `log.png`: Write down what got done and how it felt.
4. `scoreboard.png`: The deep hours you really had, against your own target.
5. `weekly-review.png`: Once a week, see what pulled you away.
6. `shutdown.png`: End the day on purpose.
7. `plan-in-session.png`: During a session the whole app goes quiet.

App tile icon, 300 × 300: `packaging/windows/store-icon.png`.

## Other fields

- **Price:** free. **Category:** Productivity.
- **Privacy policy:** `https://github.com/Arthur926564/bollingen/blob/main/PRIVACY.md`
- **Website:** `https://github.com/Arthur926564/bollingen`. **Support:** its `/issues` page.
- **Age rating:** answer the questionnaire as it applies: no violence, no chat, no purchases, no location, nothing
  shared with others.
- **Why `runFullTrust`:** "Bollingen is a desktop app written in Rust with Tauri. It needs full trust to run as an ordinary
  desktop program: a tray icon, keyboard shortcuts that work from other apps, a small always-on-top timer, and
  a local SQLite database."
- **Audience:** Private audience, with a group holding the email addresses of the testers' personal Microsoft accounts. It
  can become public later; a public app can't become private.

## Steps

1. The release is out and its version is not 0.1.0.
2. Actions → Previews → Run workflow, on the release's tag (`v0.4.1`), not on `main`. The package is there even when a test
   failed: only if all three jobs are green, download `windows-store-package` from the run and unzip it.
3. Partner Center → Bollingen → Start submission. Upload the `.msix`; it needs no signature.
4. In Partner Center, create a known user group with the testers' addresses. Fill in the fields above, choose Private
   audience with that group, and submit. Microsoft reviews it.
5. Once approved, install it with the testers' link on the computer that refused the installer, signed in with one of
   those accounts. Follow the checklist in [cross-platform-plan.md](cross-platform-plan.md).
6. **An update:** the same package from steps 1 to 3, in a new submission. Replace the old package, and paste the "What's new"
   text and whatever changed above, pictures included.
7. When that went well: a new submission with the audience set to Public.
