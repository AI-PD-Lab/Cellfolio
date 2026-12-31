// Electron exports the Node-API functions from the running executable.
// Resolve the delayed imports directly from that image, independent of its name.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <delayimp.h>
#include <cstring>

static FARPROC WINAPI resolve_node(unsigned event, PDelayLoadInfo info) {
    if (event != dliNotePreLoadLibrary || info == nullptr || info->szDll == nullptr)
        return nullptr;
    if (_stricmp(info->szDll, "node.exe") != 0 && _stricmp(info->szDll, "node.dll") != 0)
        return nullptr;
    return reinterpret_cast<FARPROC>(GetModuleHandleW(nullptr));
}
extern "C" const PfnDliHook __pfnDliNotifyHook2 = resolve_node;
