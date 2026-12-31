// Console entry point for Cellfolio's Windows desktop MCP server.
// A GUI process can put a blank line on its inherited stdout before JS starts.
// Keep JSON-RPC on its own pipe. Forward UTF-8 bytes directly (including lines
// larger than the pipe buffer) and keep diagnostics on the caller's stderr.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cstdio>
#include <string>

static bool send(HANDLE dest, const char* data, DWORD size) {
    while (size) {
        DWORD n = 0;
        if (!WriteFile(dest, data, size, &n, nullptr) || !n) return false;
        size -= n;
        data += n;
    }
    return true;
}

static bool forward(HANDLE source, HANDLE dest) {
    char buffer[32768];
    bool start = true;
    for (;;) {
        DWORD n = 0;
        if (!ReadFile(source, buffer, sizeof(buffer), &n, nullptr))
            return GetLastError() == ERROR_BROKEN_PIPE && start;
        if (!n) return start;
        DWORD begin = 0;
        for (DWORD i = 0; i < n; ++i) {
            if (buffer[i] == '\r' || (start && buffer[i] == '\n')) {
                if (i > begin && !send(dest, buffer + begin, i - begin)) return false;
                begin = i + 1;
                continue;
            }
            if (start && buffer[i] != '{') {
                std::fputs("Unexpected desktop output before a JSON message.\n", stderr);
                return false;
            }
            start = buffer[i] == '\n';
        }
        if (n > begin && !send(dest, buffer + begin, n - begin)) return false;
    }
}

static HANDLE inherited(DWORD id) {
    HANDLE child = nullptr;
    DuplicateHandle(GetCurrentProcess(), GetStdHandle(id), GetCurrentProcess(),
                    &child, 0, TRUE, DUPLICATE_SAME_ACCESS);
    return child;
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

    HANDLE read = nullptr;
    STARTUPINFOW input{};
    input.cb = sizeof(input);
    input.dwFlags = STARTF_USESTDHANDLES;
    input.hStdInput = inherited(STD_INPUT_HANDLE);
    input.hStdError = inherited(STD_ERROR_HANDLE);
    SECURITY_ATTRIBUTES sa = {sizeof(sa), nullptr, TRUE};
    if (!input.hStdInput || !input.hStdError ||
        !CreatePipe(&read, &input.hStdOutput, &sa, 0) ||
        !SetHandleInformation(read, HANDLE_FLAG_INHERIT, 0)) return 4;
    SetEnvironmentVariableW(L"ELECTRON_RUN_AS_NODE", nullptr);
    SetEnvironmentVariableW(L"ELECTRON_NO_ATTACH_CONSOLE", L"1");
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, TRUE,
                        CREATE_NO_WINDOW, nullptr, nullptr, &input, &process)) {
        std::fprintf(stderr, "Cellfolio could not start (%lu).\n", GetLastError());
        return 5;
    }
    CloseHandle(input.hStdInput);
    CloseHandle(input.hStdOutput);
    CloseHandle(input.hStdError);
    CloseHandle(process.hThread);
    const bool ok = forward(read, GetStdHandle(STD_OUTPUT_HANDLE));
    CloseHandle(read);
    if (!ok) TerminateProcess(process.hProcess, 6);
    WaitForSingleObject(process.hProcess, INFINITE);
    DWORD code = 1;
    GetExitCodeProcess(process.hProcess, &code);
    CloseHandle(process.hProcess);
    return ok ? static_cast<int>(code) : 6;
}
