"""Ask the top-level X window titled TITLE of process PID to close, as a close button does
(WM_DELETE_WINDOW). WebDriver's own window close destroys the webview instead.

Usage: xclose.py PID TITLE
"""
import ctypes
import sys

pid, title = int(sys.argv[1]), sys.argv[2].encode()

x11 = ctypes.CDLL("libX11.so.6")
c_ulong_p = ctypes.POINTER(ctypes.c_ulong)
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XInternAtom.restype = ctypes.c_ulong
x11.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
x11.XQueryTree.argtypes = [
    ctypes.c_void_p,
    ctypes.c_ulong,
    c_ulong_p,
    c_ulong_p,
    ctypes.POINTER(c_ulong_p),
    ctypes.POINTER(ctypes.c_uint),
]
x11.XFetchName.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_char_p)]
x11.XGetWindowProperty.argtypes = [
    ctypes.c_void_p,
    ctypes.c_ulong,
    ctypes.c_ulong,
    ctypes.c_long,
    ctypes.c_long,
    ctypes.c_int,
    ctypes.c_ulong,
    c_ulong_p,
    ctypes.POINTER(ctypes.c_int),
    c_ulong_p,
    c_ulong_p,
    ctypes.POINTER(ctypes.c_void_p),
]
x11.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.c_void_p]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XFree.argtypes = [ctypes.c_void_p]


class ClientMessage(ctypes.Structure):
    _fields_ = [
        ("type", ctypes.c_int),
        ("serial", ctypes.c_ulong),
        ("send_event", ctypes.c_int),
        ("display", ctypes.c_void_p),
        ("window", ctypes.c_ulong),
        ("message_type", ctypes.c_ulong),
        ("format", ctypes.c_int),
        ("data", ctypes.c_long * 5),
        ("pad", ctypes.c_long * 24),  # XEvent is a 24-long union.
    ]


display = x11.XOpenDisplay(None)
if not display:
    sys.exit("cannot open display")
net_wm_pid = x11.XInternAtom(display, b"_NET_WM_PID", False)


def window_pid(window):
    kind, fmt, count, after = ctypes.c_ulong(), ctypes.c_int(), ctypes.c_ulong(), ctypes.c_ulong()
    data = ctypes.c_void_p()
    x11.XGetWindowProperty(
        display, window, net_wm_pid, 0, 1, False, 6,  # XA_CARDINAL
        ctypes.byref(kind), ctypes.byref(fmt), ctypes.byref(count), ctypes.byref(after),
        ctypes.byref(data),
    )
    if not data.value:
        return None
    value = ctypes.cast(data, c_ulong_p)[0] if count.value else None
    x11.XFree(data)
    return value


root_out, parent = ctypes.c_ulong(), ctypes.c_ulong()
children, n = c_ulong_p(), ctypes.c_uint()
x11.XQueryTree(display, x11.XDefaultRootWindow(display), ctypes.byref(root_out),
               ctypes.byref(parent), ctypes.byref(children), ctypes.byref(n))
target = None
for i in range(n.value):
    window = children[i]
    name = ctypes.c_char_p()
    if x11.XFetchName(display, window, ctypes.byref(name)) and name.value == title:
        if window_pid(window) == pid:
            target = window
if not target:
    sys.exit(f"no window titled {title.decode()} for pid {pid}")

event = ClientMessage()
event.type = 33  # ClientMessage
event.window = target
event.message_type = x11.XInternAtom(display, b"WM_PROTOCOLS", False)
event.format = 32
event.data[0] = x11.XInternAtom(display, b"WM_DELETE_WINDOW", False)
x11.XSendEvent(display, target, False, 0, ctypes.byref(event))
x11.XFlush(display)
