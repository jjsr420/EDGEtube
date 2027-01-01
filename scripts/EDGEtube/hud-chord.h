#pragma once
#include <windows.h>

// Low byte is a virtual key, upper bits are side-specific modifiers.
// Keep the bit order in sync with modifiers in shortcuts.mjs.
template<class IsDown>
unsigned hudChords(IsDown down, unsigned roll, unsigned pause) {
    const int keys[] = {VK_LCONTROL, VK_LSHIFT, VK_LMENU, VK_RCONTROL, VK_RSHIFT, VK_RMENU};
    unsigned mods = 0;
    for (unsigned i = 0; i < 6; ++i) if (down(keys[i])) mods |= 1u << i;
    if (!mods || down(VK_LWIN) || down(VK_RWIN)) return 0;
    const auto matches = [&](unsigned binding) {
        if ((binding >> 8) != mods) return false;
        const int key = binding & 255;
        const bool supported = (key >= '0' && key <= '9') || (key >= 'A' && key <= 'Z')
            || (key >= VK_F1 && key <= VK_F12 && key != VK_F10)
            || (key >= VK_OEM_1 && key <= VK_OEM_2)
            || key == VK_OEM_4 || key == VK_OEM_6 || key == VK_OEM_7;
        return supported && down(key);
    };
    return (matches(roll) ? 1u : 0u) | (matches(pause) ? 2u : 0u);
}

// After raw keyboard input starts REDnode ignores WM_KEYDOWN messages.
// Build one scan-code tap for REDnode. The caller checks game focus and
// waits for the shortcut modifiers to be released before submitting it.
inline bool overlayTap(unsigned action, INPUT (&tap)[2]) {
    if (action != 1 && action != 2) return false;
    const auto scan = static_cast<WORD>(MapVirtualKeyW(action == 1 ? VK_F10 : VK_ESCAPE, MAPVK_VK_TO_VSC));
    if (!scan) return false;
    tap[0] = {};
    tap[0].type = INPUT_KEYBOARD;
    tap[0].ki.wScan = scan;
    tap[0].ki.dwFlags = KEYEVENTF_SCANCODE;
    tap[1] = tap[0];
    tap[1].ki.dwFlags |= KEYEVENTF_KEYUP;
    return true;
}
