// EDGEtube's configurable HUD shortcuts. No keyboard hook, system-wide key registration,
// or keystroke history. Only REDnode's F10/Esc go to the foreground game window.
#define WIN32_LEAN_AND_MEAN
#define BUILDING_NODE_EXTENSION
#define NAPI_VERSION 8
#include <windows.h>
#include <node_api.h>
#include <cwchar>
#include "hud-chord.h"

static bool gameInFront(HWND window) {
    DWORD pid = 0;
    if (!window || !GetWindowThreadProcessId(window, &pid) || !pid) return false;
    static thread_local HWND previous = nullptr;
    static thread_local DWORD previousPid = 0;
    static thread_local bool game = false;
    if (window != previous || pid != previousPid) {
        HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
        if (!process) return false;
        wchar_t path[1024];
        DWORD length = ARRAYSIZE(path);
        const BOOL found = QueryFullProcessImageNameW(process, 0, path, &length);
        CloseHandle(process);
        if (!found) return false;
        const wchar_t* name = wcsrchr(path, L'\\');
        game = name && _wcsicmp(name + 1, L"Cyberpunk2077.exe") == 0;
        previous = window;
        previousPid = pid;
    }
    return game;
}

static bool held(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }

static napi_value hudKeys(napi_env env, napi_callback_info info) {
    size_t count = 2;
    napi_value args[2];
    uint32_t roll, pause;
    unsigned down = 0;
    if (gameInFront(GetForegroundWindow()) && napi_get_cb_info(env, info, &count, args, nullptr, nullptr) == napi_ok
        && count == 2 && napi_get_value_uint32(env, args[0], &roll) == napi_ok
        && napi_get_value_uint32(env, args[1], &pause) == napi_ok) {
        down = hudChords(held, roll, pause);
    }
    napi_value result;
    return napi_create_uint32(env, down, &result) == napi_ok ? result : nullptr;
}

// 0 cancels, 1 means submitted, 2 means a modifier is still down.
// Never emit Ctrl+Esc (Start) or Shift+F10 (context menu).
static napi_value overlayKey(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value arg;
    uint32_t action = 0;
    unsigned status = 0;
    INPUT tap[2]{};
    if (napi_get_cb_info(env, info, &count, &arg, nullptr, nullptr) == napi_ok && count == 1
        && napi_get_value_uint32(env, arg, &action) == napi_ok && overlayTap(action, tap)) {
        HWND window = GetForegroundWindow();
        if (gameInFront(window) && !held(VK_F10) && !held(VK_ESCAPE) && !held(VK_LWIN) && !held(VK_RWIN)) {
            if (held(VK_CONTROL) || held(VK_SHIFT) || held(VK_MENU)) status = 2;
            else if (window == GetForegroundWindow() && SendInput(2, tap, sizeof(INPUT)) == 2) status = 1;
        }
    }
    napi_value result;
    return napi_create_uint32(env, status, &result) == napi_ok ? result : nullptr;
}

NAPI_MODULE_INIT() {
    napi_value fn;
    if (napi_create_function(env, "hudKeys", NAPI_AUTO_LENGTH, hudKeys, nullptr, &fn) != napi_ok ||
        napi_set_named_property(env, exports, "hudKeys", fn) != napi_ok ||
        napi_create_function(env, "overlayKey", NAPI_AUTO_LENGTH, overlayKey, nullptr, &fn) != napi_ok ||
        napi_set_named_property(env, exports, "overlayKey", fn) != napi_ok) return nullptr;
    return exports;
}
