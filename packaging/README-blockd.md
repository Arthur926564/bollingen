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
- Its socket is `0600` and owned by your UID: other users can't use it.
- systemd confines it: read-only system except `/etc/hosts`, no network, no new privileges.

## Uninstall

```sh
sudo systemctl disable --now bollingen-blockd@$(id -u).service   # also clears the block
# AppImage or source install only:
sudo rm /etc/systemd/system/bollingen-blockd@.service /usr/local/bin/bollingen-blockd
sudo systemctl daemon-reload
```
