#include "window_tools.h"

#include <Windows.h>
#include <dwmapi.h>

#include <cstdio>
#include <iostream>
#include <string>

namespace {

std::string toUtf8(const std::wstring& value) {
    if (value.empty()) {
        return {};
    }
    const int length = static_cast<int>(value.size());
    const int size = WideCharToMultiByte(CP_UTF8, 0, value.data(), length, nullptr, 0, nullptr, nullptr);
    if (size <= 0) {
        return {};
    }
    std::string out(static_cast<size_t>(size), '\0');
    WideCharToMultiByte(CP_UTF8, 0, value.data(), length, out.data(), size, nullptr, nullptr);
    return out;
}

std::string escapeJson(const std::string& value) {
    std::string out;
    out.reserve(value.size());
    for (const char ch : value) {
        const auto c = static_cast<unsigned char>(ch);
        if (c == '"') {
            out += "\\\"";
        } else if (c == '\\') {
            out += "\\\\";
        } else if (c < 0x20) {
            char escaped[8]{};
            std::snprintf(escaped, sizeof(escaped), "\\u%04x", c);
            out += escaped;
        } else {
            out += ch;
        }
    }
    return out;
}

BOOL CALLBACK printWindow(HWND hwnd, LPARAM) {
    if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) {
        return TRUE;
    }
    // Click-through overlays (game and GPU overlays) are not what the user points at.
    if ((GetWindowLongPtrW(hwnd, GWL_EXSTYLE) & WS_EX_TRANSPARENT) != 0) {
        return TRUE;
    }
    // Cloaked: a UWP app suspended in the background, or a window on another virtual desktop.
    DWORD cloaked = 0;
    if (SUCCEEDED(DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) &&
        cloaked != 0) {
        return TRUE;
    }
    // The visible frame, without the invisible resize borders GetWindowRect includes.
    RECT rect{};
    if (FAILED(DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, &rect, sizeof(rect))) &&
        !GetWindowRect(hwnd, &rect)) {
        return TRUE;
    }
    const LONG width = rect.right - rect.left;
    const LONG height = rect.bottom - rect.top;
    if (width <= 1 || height <= 1) {
        return TRUE;
    }
    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    wchar_t title[512]{};
    GetWindowTextW(hwnd, title, static_cast<int>(sizeof(title) / sizeof(title[0])));
    std::cout << "{\"x\":" << rect.left << ",\"y\":" << rect.top << ",\"width\":" << width
              << ",\"height\":" << height << ",\"pid\":" << pid << ",\"title\":\""
              << escapeJson(toUtf8(title)) << "\"}\n";
    return TRUE;
}

} // namespace

int runListWindows() {
    // EnumWindows walks top-level windows in z-order, topmost first.
    EnumWindows(printWindow, 0);
    std::cout.flush();
    return 0;
}

int runScroll(int x, int y, int delta) {
    if (!SetCursorPos(x, y)) {
        std::cerr << "ERROR: SetCursorPos failed: " << GetLastError() << std::endl;
        return 1;
    }
    INPUT input{};
    input.type = INPUT_MOUSE;
    input.mi.dwFlags = MOUSEEVENTF_WHEEL;
    input.mi.mouseData = static_cast<DWORD>(delta);
    if (SendInput(1, &input, sizeof(INPUT)) != 1) {
        std::cerr << "ERROR: SendInput failed: " << GetLastError() << std::endl;
        return 1;
    }
    return 0;
}
