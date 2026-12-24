# Installing the site-blocking helper (manual, needs sudo)

The app never runs as root. To let it block sites, install `bollingen-blockd` once. With the
packages, the Blocking page's **Turn on site blocking** button does the enabling step below
for you: your system asks for an administrator's password.

## With the Arch package (recommended)

The package (`make package`) ships the helper and its unit. Enable it for your user:

```sh
sudo systemctl enable --now bollingen-blockd@$(id -u).service
```

## With the AppImage

Each release has a `bollingen-blockd_<version>_x86_64.tar.gz` next to the AppImage:

```sh
tar -xzf bollingen-blockd_*_x86_64.tar.gz && cd bollingen-blockd_*_x86_64
sudo install -Dm755 bollingen-blockd /usr/local/bin/bollingen-blockd
sed 's|/usr/bin/|/usr/local/bin/|' bollingen-blockd@.service \
  | sudo tee /etc/systemd/system/bollingen-blockd@.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now bollingen-blockd@$(id -u).service
```

## From a source checkout

```sh
cargo build --release -p bollingen-blockd
sudo install -Dm755 target/release/bollingen-blockd /usr/local/bin/bollingen-blockd
sed 's|/usr/bin/|/usr/local/bin/|' packaging/bollingen-blockd@.service \
  | sudo tee /etc/systemd/system/bollingen-blockd@.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable --now bollingen-blockd@$(id -u).service
```

Check it with `systemctl status bollingen-blockd@$(id -u)`. The app's Blocking page should
say "Site blocking helper connected."

## What it does and doesn't do

- It only touches the lines between `# BEGIN bollingen-blockd` and `# END bollingen-blockd`
  in `/etc/hosts`, and only maps names to `0.0.0.0` / `::`.
- It drops the block when the app stops renewing it (within 90 s of a crash), when it
  starts (boot) and when it stops.
- A write cut short (power loss) is finished at the next start from a journal in
  `/var/lib/bollingen-blockd`. Even without the journal (a full disk), a cut write never
  leaves a site blocked and keeps every line of yours above Bollingen's section; lines you
  added below it come back only through the journal.
- A file with nothing of Bollingen's in it is never rewritten, and a file that isn't UTF-8 is
  kept byte for byte.
- If `/etc/hosts` is replaced by another program (a rename), it restarts on the new file.
  A program that keeps replacing it can hit systemd's limit of 5 starts in 10 seconds: the
  helper then stays off (nothing stays blocked) until `sudo systemctl restart
bollingen-blockd@$(id -u)`.
- Its socket is `0600` and owned by your UID; it also checks who connects (only you and
  root).
- systemd confines it: read-only system except `/etc/hosts` and its own folders, no network,
  no devices, only the system calls a service needs. `systemd-analyze security` scores it
  about 1.1 (lower is safer); CI fails above 2.0.
- It never stops programs: the app does that, as you, and never touches those that keep your
  desktop running.

## Updating your own install: checklist and rollback

For the package you build yourself (`make package`). Its version names the commit it was built
from (`pacman -Q bollingen` shows `0.2.0.r310.g1a2b3c4-1`), so `packaging/arch/` keeps earlier
packages. pacman keeps no copy of a package installed from a file: set the current one aside.

Before:

```sh
# Exactly one file there: the version installed now.
rm -rf ~/bollingen-previous && mkdir ~/bollingen-previous
cp "packaging/arch/bollingen-$(pacman -Q bollingen | cut -d' ' -f2)-x86_64.pkg.tar.zst" \
  ~/bollingen-previous/
```

Install (the helper restarts on the new binary by itself):

```sh
make package
sudo pacman -U packaging/arch/bollingen-<version>-1-x86_64.pkg.tar.zst
```

Check, in this order (a minute):

1. `systemctl status bollingen-blockd@$(id -u)`: active. `journalctl -u
bollingen-blockd@$(id -u) -b` shows no errors.
2. `grep -c bollingen-blockd /etc/hosts` prints `0` with no session running.
3. Open the app: your plan and history are there. The Blocking page says the helper is
   connected.
4. Put a site you don't need on the list, start a 1-minute session: `getent ahostsv4
<site>` shows `0.0.0.0`. End the session: within seconds it resolves normally again.
5. `ls -ld ~/.local/share/local.deepwork.app` starts with `drwx------`.

Roll back if anything is off:

```sh
sudo pacman -U ~/bollingen-previous/bollingen-*.pkg.tar.zst   # pacman warns: downgrading
```

- If the new version updated the database, the older one refuses to open it and names the
  backup folder. Quit the app first, then put the newest pre-migration backup in place. Move
  the database's side files (`-wal`, `-shm`) aside too: left there, they would be replayed
  onto the restored file and could corrupt it.

  ```sh
  cd ~/.local/share/local.deepwork.app
  mkdir -p rolled-back && mv deepwork.db deepwork.db-wal deepwork.db-shm rolled-back/ 2>/dev/null
  cp "$(ls backups/before-migration-*.db | tail -1)" deepwork.db
  ```

  `rolled-back/` keeps the newer data in case you update again later. Backups are never
  deleted by a rollback; the newest 5 of each kind are kept.

- If `/etc/hosts` still has a Bollingen section, `sudo systemctl stop
bollingen-blockd@$(id -u)` removes it (or `sudo bollingen-blockd --clear` without systemd).

## Uninstall

```sh
sudo systemctl disable --now bollingen-blockd@$(id -u).service   # also clears the block
# AppImage or source install only:
sudo rm /etc/systemd/system/bollingen-blockd@.service /usr/local/bin/bollingen-blockd
sudo systemctl daemon-reload
```
