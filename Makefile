APP_NAME := folio
BIN_DIR := $(HOME)/.local/bin
APP_DIR := $(HOME)/.local/share/applications
ICON_DIR := $(HOME)/.local/share/icons/hicolor/scalable/apps

BIN_PATH := $(BIN_DIR)/$(APP_NAME)
DESKTOP_PATH := $(APP_DIR)/$(APP_NAME).desktop
ICON_PATH := $(ICON_DIR)/$(APP_NAME).svg

.PHONY: all build install uninstall clean

all: build

node_modules:
	npm install

build: node_modules
	npm run build
	npx electron-builder --linux AppImage --win

install: build
	@mkdir -p "$(BIN_DIR)" "$(APP_DIR)" "$(ICON_DIR)"
	@APPIMAGE=$$(ls -t release/*.AppImage 2>/dev/null | head -n 1); \
	if [ -z "$$APPIMAGE" ]; then \
		echo "Error: No AppImage found in release/. Run 'make build' first." >&2; \
		exit 1; \
	fi; \
	install -m 755 "$$APPIMAGE" "$(BIN_PATH)"
	@install -m 644 electron/icon.svg "$(ICON_PATH)"
	@printf '%s\n' \
		'[Desktop Entry]' \
		'Type=Application' \
		'Name=Folio' \
		'Comment=Markdown fiction and fanfiction writing studio' \
		'Exec=$(BIN_PATH) %U' \
		'Icon=$(APP_NAME)' \
		'Terminal=false' \
		'Categories=Office;WordProcessor;TextEditor;' \
		'StartupWMClass=Folio' \
		> "$(DESKTOP_PATH)"
	@chmod 644 "$(DESKTOP_PATH)"
	@command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$(APP_DIR)" || true
	@command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$(HOME)/.local/share/icons/hicolor" >/dev/null 2>&1 || true
	@echo "Installed binary to $(BIN_PATH)"
	@echo "Installed desktop entry to $(DESKTOP_PATH)"

uninstall:
	@rm -f "$(BIN_PATH)" "$(DESKTOP_PATH)" "$(ICON_PATH)"
	@command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$(APP_DIR)" || true
	@echo "Uninstalled $(APP_NAME) from $(BIN_DIR) and $(APP_DIR)"

clean:
	@rm -rf dist release
