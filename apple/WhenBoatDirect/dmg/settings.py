# dmgbuild settings for WhenBoat's DMG (docs/release/mac-direct.md): the app
# and an Applications link on the background from web/brand/sync-assets.mjs.
# mac-direct.sh passes the app (-D app=...) and the joined Retina background
# (-D background=...).
import os.path

application = defines["app"]  # noqa: F821 (dmgbuild provides defines)
appname = os.path.basename(application)

format = "UDZO"
filesystem = "HFS+"
files = [application]
symlinks = {"Applications": "/Applications"}
# No hide_extensions: it sets a Finder flag on the app, which
# `codesign --verify --strict` rejects.

background = defines["background"]  # noqa: F821
window_rect = ((200, 120), (600, 400))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
icon_size = 128
text_size = 13
icon_locations = {appname: (165, 190), "Applications": (435, 190)}
