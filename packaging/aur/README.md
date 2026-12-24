# AUR packages

`bollingen-bin/` repackages the `.deb` from a GitHub release: the app, the site-blocking helper
and its systemd unit. Nothing is compiled. Only the maintainer publishes it.

It waits for the first release under the name Bollingen (D33): 0.1.0 shipped as
`Cloister_0.1.0_amd64.deb`. Set `pkgver` and `sha256sums` from the new release before
publishing. Until then the checksum is zeros and it doesn't build.

## Publish the first time

You need an [AUR account](https://aur.archlinux.org/register) with your SSH public key added.

```sh
git clone ssh://aur@aur.archlinux.org/bollingen-bin.git ~/aur/bollingen-bin
cp packaging/aur/bollingen-bin/{PKGBUILD,.SRCINFO,bollingen-bin.install} ~/aur/bollingen-bin/
cd ~/aur/bollingen-bin
makepkg -f && namcap PKGBUILD *.pkg.tar.zst   # builds from the release, installs nothing
git add PKGBUILD .SRCINFO bollingen-bin.install
git commit -m "bollingen-bin 0.1.0-1"
git push
```

## After each release

1. In `bollingen-bin/PKGBUILD`, set `pkgver` to the new version, `pkgrel=1`, and the new
   `sha256sums` (the `.deb` line of the release's `SHA256SUMS`).
2. `makepkg --printsrcinfo > .SRCINFO`, then build and push as above.

`namcap` warns that `libayatana-appindicator` may not be needed: the app loads it at run time
for the tray icon, so the dependency stays.
