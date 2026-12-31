// Console entry point for the Windows desktop MCP server. The GUI subsystem
// does not reliably inherit stdin. Relay the caller's UTF-8 bytes over two
// private, single-client, local pipes. Only the exact child can attach.
// Separate directions allow the caller to close stdin and drain responses.
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <bcrypt.h>
#include <cstdio>
#include <string>
#pragma comment(lib, "bcrypt.lib")

static HANDLE channel(const std::wstring& name) {
    return CreateNamedPipeW(name.c_str(),
        PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
        PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
        1, 65536, 65536, 0, nullptr);
}

struct Link {
    HANDLE pipe;
    DWORD pid;
    bool request;
};

static DWORD WINAPI relay(void* raw) {
    const Link link = *static_cast<Link*>(raw);
    if (!ConnectNamedPipe(link.pipe, nullptr) && GetLastError() != ERROR_PIPE_CONNECTED)
        return 10;
    ULONG client = 0;
    if (!GetNamedPipeClientProcessId(link.pipe, &client) || client != link.pid)
        return 11;
    HANDLE from = link.request ? GetStdHandle(STD_INPUT_HANDLE) : link.pipe;
    HANDLE to = link.request ? link.pipe : GetStdHandle(STD_OUTPUT_HANDLE);
    char data[32768];
    for (;;) {
        DWORD n = 0;
        if (!ReadFile(from, data, sizeof(data), &n, nullptr)) {
            const DWORD err = GetLastError();
            if (err != ERROR_BROKEN_PIPE && err != ERROR_PIPE_NOT_CONNECTED && err != ERROR_HANDLE_EOF)
                return 12;
            break;
        }
        if (!n) break;
        for (DWORD i = 0; i < n; ) {
            DWORD sent = 0;
            if (!WriteFile(to, data + i, n - i, &sent, nullptr) || !sent) return 13;
            i += sent;
        }
    }
    if (link.request) FlushFileBuffers(link.pipe);
    // There is no next client. Closing the only server handle signals EOF
    // without forcing a disconnection of the peer's still-open read handle.
    CloseHandle(link.pipe);
    return 0;
}

int wmain(int argc, wchar_t** argv) {
    bool smoke = false;
    for (int i = 1; i < argc; ++i) {
        const std::wstring arg = argv[i];
        if (arg == L"--smoke-test") smoke = true;
        else if (arg != L"--mcp") return 2;
    }
    std::wstring exe(32768, L'\0');
    DWORD n = GetModuleFileNameW(nullptr, exe.data(), static_cast<DWORD>(exe.size()));
    if (!n || n >= exe.size()) return 3;
    exe.resize(n);
    exe.resize(exe.find_last_of(L'\\') + 1);
    exe += L"Cellfolio.exe";
    std::wstring command = L"\"" + exe + L"\" --mcp";
    if (smoke) command += L" --smoke-test";

    UCHAR random[16];
    if (BCryptGenRandom(nullptr, random, sizeof(random), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0)
        return 4;
    std::wstring token;
    for (const auto b : random) {
        token += L"0123456789abcdef"[b >> 4];
        token += L"0123456789abcdef"[b & 15];
    }
    const std::wstring base = L"\\\\.\\pipe\\Cellfolio-MCP-" + token;
    const HANDLE input = channel(base + L"-in"), output = channel(base + L"-out");
    if (input == INVALID_HANDLE_VALUE || output == INVALID_HANDLE_VALUE ||
        !SetEnvironmentVariableW(L"CELLFOLIO_MCP_CHANNEL", token.c_str())) return 5;
    SetEnvironmentVariableW(L"ELECTRON_RUN_AS_NODE", nullptr);
    SetEnvironmentVariableW(L"ELECTRON_NO_ATTACH_CONSOLE", L"1");

    // The child has no access to the caller's stdin or stdout. Keep diagnostic
    // messages on stderr, including startup errors before the pipes connect.
    SECURITY_ATTRIBUTES sa = {sizeof(sa), nullptr, TRUE};
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    startup.dwFlags = STARTF_USESTDHANDLES;
    startup.hStdInput = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &sa, OPEN_EXISTING, 0, nullptr);
    startup.hStdOutput = CreateFileW(L"NUL", GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, &sa, OPEN_EXISTING, 0, nullptr);
    if (!DuplicateHandle(GetCurrentProcess(), GetStdHandle(STD_ERROR_HANDLE), GetCurrentProcess(),
                         &startup.hStdError, 0, TRUE, DUPLICATE_SAME_ACCESS))
        startup.hStdError = startup.hStdOutput;
    SetHandleInformation(GetStdHandle(STD_INPUT_HANDLE), HANDLE_FLAG_INHERIT, 0);
    SetHandleInformation(GetStdHandle(STD_OUTPUT_HANDLE), HANDLE_FLAG_INHERIT, 0);
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, TRUE,
                        CREATE_NO_WINDOW, nullptr, nullptr, &startup, &process)) {
        std::fprintf(stderr, "Cellfolio could not start (%lu).\n", GetLastError());
        return 6;
    }
    CloseHandle(process.hThread);
    Link incoming{input, process.dwProcessId, true};
    Link outgoing{output, process.dwProcessId, false};
    HANDLE tasks[] = {
        process.hProcess,
        CreateThread(nullptr, 0, relay, &outgoing, 0, nullptr),
        CreateThread(nullptr, 0, relay, &incoming, 0, nullptr),
    };
    DWORD count = 3;
    for (;;) {
        DWORD event = WaitForMultipleObjects(count, tasks, FALSE, INFINITE);
        if (event == WAIT_OBJECT_0) {
            DWORD code = 1, forwarded = 0;
            GetExitCodeProcess(process.hProcess, &code);
            if (WaitForSingleObject(tasks[1], 5000) != WAIT_OBJECT_0 ||
                !GetExitCodeThread(tasks[1], &forwarded)) forwarded = 7;
            if (code || forwarded)
                std::fprintf(stderr, "Cellfolio MCP stopped (editor %lu, response %lu).\n", code, forwarded);
            // Returning from main also releases a reader waiting for caller input.
            return static_cast<int>(code ? code : forwarded);
        }
        DWORD reason = 8;
        if (event == WAIT_OBJECT_0 + 1 || event == WAIT_OBJECT_0 + 2)
            GetExitCodeThread(tasks[event - WAIT_OBJECT_0], &reason);
        if (!reason) {
            // At EOF the app finishes the last request and flushes its replies.
            if (event == WAIT_OBJECT_0 + 2) count = 2;
            else count = 1;
            continue;
        }
        std::fprintf(stderr, "Cellfolio MCP channel stopped (%lu).\n", reason);
        TerminateProcess(process.hProcess, reason);
        return static_cast<int>(reason);
    }
}
