#include "hud-chord.h"
#include <cstdio>

static bool checkOverlayKeys() {
    INPUT tap[2]{};
    if (overlayTap(0,tap) || overlayTap(3,tap)) return false;
    for (unsigned action = 1; action <= 2; ++action) {
        if (!overlayTap(action,tap)) return false;
        for (int up = 0; up <= 1; ++up) {
            if (tap[up].type != INPUT_KEYBOARD || tap[up].ki.wVk != 0 ||
                tap[up].ki.wScan != (action == 1 ? 0x44 : 0x01) ||
                tap[up].ki.dwFlags != static_cast<DWORD>(KEYEVENTF_SCANCODE | (up ? KEYEVENTF_KEYUP : 0)))
                return false;
        }
    }
    return true;
}

int main() {
    if (!checkOverlayKeys()) return 1;
    puts("PASS only F10 and Esc scan-code pairs are built");
    const int keys[] = {VK_LCONTROL,VK_LSHIFT,VK_LMENU,VK_RCONTROL,VK_RSHIFT,VK_RMENU,
                        VK_LWIN,VK_RWIN,VK_OEM_4,'S',VK_F2,'K'};
    for (int mask = 0; mask < 4096; ++mask) {
        bool pressed[256]{};
        for (int i = 0; i < 12; ++i) pressed[keys[i]] = (mask & (1 << i)) != 0;
        auto down = [&](int key){ return pressed[key]; };
        const unsigned standard = (mask & 255) == 3 ? (mask >> 8) & 3 : 0;
        if (hudChords(down,0x3db,0x353) != standard) return 1;
        const unsigned custom = ((mask & 255) == 24 && pressed[VK_F2] ? 1u : 0u)
                              | ((mask & 255) == 4 && pressed['K'] ? 2u : 0u);
        if (hudChords(down,0x1871,0x44b) != custom) return 1;
    }
    if (hudChords([](int key){return key == VK_LCONTROL || key == VK_F10;},0x179,0)) return 1;
    puts("PASS 4096 input combinations for bracket/S defaults and custom right Ctrl + right Shift + F2 / left Alt + K");
}
