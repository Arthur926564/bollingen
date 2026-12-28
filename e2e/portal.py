"""The desktop's light or dark preference, for the private test bus.

Usage: portal.py SCHEME -- 0 no preference, 1 dark, 2 light. Each line on stdin is a new one.
Prints "ready" once the app can ask.
"""
import os
import sys

import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib

SETTINGS = "org.freedesktop.portal.Settings"
KEY = ("org.freedesktop.appearance", "color-scheme")

DBusGMainLoop(set_as_default=True)


class Portal(dbus.service.Object):
    scheme = dbus.UInt32(int(sys.argv[1]))

    def __init__(self):
        name = dbus.service.BusName("org.freedesktop.portal.Desktop", dbus.SessionBus())
        super().__init__(name, "/org/freedesktop/portal/desktop")

    @dbus.service.method(SETTINGS, in_signature="ss", out_signature="v")
    def Read(self, namespace, key):
        if (namespace, key) != KEY:
            raise dbus.DBusException("no such setting")
        # The real one answers with a variant in a variant.
        return dbus.UInt32(self.scheme, variant_level=2)

    @dbus.service.signal(SETTINGS, signature="ssv")
    def SettingChanged(self, namespace, key, value):
        self.scheme = value


portal = Portal()


def on_input(fd, _):
    # Not `readline`: of two lines that come together, it would leave the second unseen.
    lines = os.read(fd, 1024).split()
    for line in lines:
        portal.SettingChanged(*KEY, dbus.UInt32(int(line)))
    return bool(lines)


GLib.io_add_watch(sys.stdin.fileno(), GLib.IO_IN | GLib.IO_HUP, on_input)
print("ready", flush=True)
GLib.MainLoop().run()
