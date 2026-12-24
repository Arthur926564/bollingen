D := scripts/with-devroot.sh
# Everything built from the repo runs as a separate "dev" app: its own data folder, its own
# single-instance lock, dry-run blocking. Only the Arch package (`make package`) is the real app.
DEV_CONFIG := --config src-tauri/tauri.dev.conf.json

.PHONY: dist check audit coverage cross fmt lint test bindings build dev e2e devroot package bundle screenshots store-screenshots site

check: lint test bindings
	@echo "check: all green"

# src-tauri embeds the web bundle at compile time, even for clippy: any build of it will do.
dist:
	@[ -d dist ] || npm run --silent build:web

lint: dist
	npm run --silent format:check
	npm run --silent lint
	npm run --silent typecheck
	cargo fmt --all --check
	$(D) cargo clippy --workspace --all-targets --quiet -- -D warnings

test: dist
	$(D) cargo test --workspace --quiet
	npm run --silent test

# Clippy for Windows and macOS from Linux (needs `rustup target add` of both, nothing else).
cross:
	scripts/check-cross.sh x86_64-pc-windows-gnu
	scripts/check-cross.sh aarch64-apple-darwin
	@echo "cross: all green"

# Line coverage, which may not fall below coverage.json.
coverage:
	scripts/coverage.sh

# Fails if the generated TypeScript bindings, or the variables in docs/development.md (env.rs),
# are not what is committed/staged.
bindings:
	git diff --exit-code --stat -- src/bindings docs/development.md
	@new=$$(git ls-files --others --exclude-standard -- src/bindings); \
		[ -z "$$new" ] || { echo "New bindings to commit: $$new" >&2; exit 1; }
	cmp packaging/arch/bollingen.install packaging/aur/bollingen-bin/bollingen-bin.install

	@! grep -rhE '^[ -]*uses:' .github | grep -vE '@[0-9a-f]{40} # v|uses: \./' \
		|| { echo "Pin the actions above by commit, with the tag in a comment" >&2; exit 1; }
	@d=$$(grep -oE '^## D[0-9]+' DECISIONS.md | tr -d '# '); \
		i=$$(grep -oE '^- \*\*D[0-9]+' DECISIONS.md | tr -d '* -'); \
		[ "$$d" = "$$i" ] || { echo "DECISIONS.md: list every decision in the index, in order" >&2; exit 1; }

# Known flaws, licences and origins of the dependencies (deny.toml). Needs the network, so it
# isn't part of `make check`; CI runs it. Once: cargo install cargo-deny --locked
audit:
	PATH="$(CURDIR)/.devroot/cargo/bin:$$PATH" cargo deny check
	npm audit --omit=dev --audit-level=high

fmt:
	cargo fmt --all
	npm run --silent format

build:
	$(D) npx tauri build --no-bundle $(DEV_CONFIG)
	cargo build --release --quiet -p bollingen-blockd
	cargo build --release --quiet -p bollingen-core --example bollingen-seed

dev:
	$(D) npx tauri dev $(DEV_CONFIG)

# The landing page, on this computer only. The Site workflow puts it online.
site:
	scripts/site.sh
	python3 -m http.server --bind 127.0.0.1 --directory target/site 8123

e2e: build
	$(D) e2e/all.sh

devroot:
	scripts/devroot-setup.sh

# Arch package of the current commit, which its version names; ALLOW_DIRTY=1 packages
# uncommitted changes. -d skips pacman's dependency check, because Rust may come from rustup's
# own installer and webkit2gtk-4.1 from the dev root (D7); a missing tool still fails the build.
# Output: packaging/arch/*.pkg.tar.zst
package:
	cd packaging/arch && ../../$(D) makepkg -f -d --noconfirm --cleanbuild

# The release packages (.deb, .rpm, AppImage) as .github/workflows/release.yml builds them,
# with the real identity, in target/prod/release/bundle. The .deb and .rpm include the helper.
bundle:
	cargo build --release --quiet -p bollingen-blockd
	CARGO_TARGET_DIR=$(CURDIR)/target/prod $(D) npx tauri build --config src-tauri/tauri.bundle.conf.json

# Regenerate the README screenshots from seeded demo data, using a build with the real
# identity (no "dev build" badge) kept apart in target/prod. Still fully isolated by e2e/run.sh.
screenshots:
	CARGO_TARGET_DIR=$(CURDIR)/target/prod $(D) npx tauri build --no-bundle
	cargo build --release --quiet -p bollingen-blockd
	BOLLINGEN_BINARY=$(CURDIR)/target/prod/release/bollingen SHOTS_DIR=$(CURDIR)/docs/screenshots \
		$(D) e2e/run.sh e2e/screenshots.e2e.mjs

# The Microsoft Store page's pictures (docs/store-page.md), with the build of `make screenshots`.
store-screenshots:
	CARGO_TARGET_DIR=$(CURDIR)/target/prod $(D) npx tauri build --no-bundle
	cargo build --release --quiet -p bollingen-blockd
	STORE_SHOTS=1 E2E_SCREEN=1440x900 BOLLINGEN_BINARY=$(CURDIR)/target/prod/release/bollingen \
		SHOTS_DIR=$(CURDIR)/docs/screenshots/store $(D) e2e/run.sh e2e/screenshots.e2e.mjs
