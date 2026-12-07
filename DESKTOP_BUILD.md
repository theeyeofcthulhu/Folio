# Running & Packaging Folio as a Desktop App (Electron)

Folio runs both in the browser (using local browser storage / folder import) and as a native Electron desktop application that reads and writes directly to `Chapters/` and `Notes/` Markdown files on disk.

## 1. Install dependencies locally

```bash
npm install
npm install -D electron electron-builder concurrently wait-on
```

> **Note:** `electron-builder` brings build-time dependencies (`glob`, `tar`, etc.) that trigger `npm audit` warnings during install. Do **not** run `npm audit fix --force`, as that downgrades `electron-builder` to an older major version.

## 2. Run in Electron development mode

Starts the Vite dev server and opens the Electron desktop window pointing to `http://localhost:3000`:

```bash
npm run electron:dev
```

## 3. Build a standalone desktop executable

Builds the static frontend (`dist/`) and packages it with `electron-builder` into `release/` (`.exe` / portable on Windows, `.dmg` on macOS, `.AppImage` on Linux):

```bash
npm run electron:build
```

## 4. Linux `make` Build & Local Install (`~/.local/bin`)

On Linux, the included `Makefile` builds the Electron `AppImage`, installs it to `~/.local/bin/folio`, and registers a local desktop entry (`~/.local/share/applications/folio.desktop`) and icon:

```bash
make build      # builds dist/ and release/Folio-*.AppImage
make install    # installs binary to ~/.local/bin/folio + desktop file + icon
make uninstall  # removes installed binary, desktop file, and icon
```

## Project Folder Structure

Every project folder opened or created by Folio must contain two subdirectories:

```text
My Story/
├── Chapters/
│   ├── Chapter 1.md
│   └── Chapter 2.md
└── Notes/
    ├── Characters/
    │   └── Elena.md
    └── Worldbuilding.md
```

If a selected folder does not contain both `Chapters` and `Notes` subdirectories, Folio displays an error message without modifying the workspace.
