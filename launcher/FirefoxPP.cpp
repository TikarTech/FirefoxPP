// FirefoxPP.cpp — портативный лаунчер для Firefox (только x64).
// Делает: data_dir, cache_dir, command_line, launch_on_startup, launch_on_exit, boss_key.
// Остальные функции (вкладки, мышь, клавиши) живут в core/firefoxpp.cfg внутри самого Firefox.
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <tlhelp32.h>
#include <mmdeviceapi.h>
#include <audiopolicy.h>
#include <cwctype>
#include <string>
#include <vector>
#include <map>
#include <set>
#include <algorithm>
#include <functional>

typedef std::map<std::wstring, std::wstring> Ini;

static std::wstring g_root;    // папка лаунчера
static std::wstring g_ffPath;  // <root>\core\firefox.exe
static Ini g_ini;              // актуальные настройки (перечитываются при изменении файла)
static std::wstring g_iniPath;
static FILETIME g_iniTime = {0, 0};
static bool g_hkOn = false;

// ---------------------------------------------------------------- строки

static std::wstring lower(std::wstring s) {
    std::transform(s.begin(), s.end(), s.begin(), [](wchar_t c) { return (wchar_t)towlower(c); });
    return s;
}

static std::wstring trim(const std::wstring& s) {
    size_t a = 0, b = s.size();
    while (a < b && iswspace(s[a])) a++;
    while (b > a && iswspace(s[b - 1])) b--;
    return s.substr(a, b - a);
}

static std::wstring replaceAll(std::wstring s, const std::wstring& from, const std::wstring& to) {
    std::wstring ls = lower(s), lf = lower(from);
    size_t p = 0;
    while ((p = ls.find(lf, p)) != std::wstring::npos) {
        s.replace(p, from.size(), to);
        ls = lower(s);
        p += to.size();
    }
    return s;
}

// ---------------------------------------------------------------- INI (UTF-8)

static std::wstring readTextFile(const std::wstring& path) {
    HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                           OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h == INVALID_HANDLE_VALUE) return L"";
    DWORD sz = GetFileSize(h, nullptr), rd = 0;
    std::string buf(sz, '\0');
    if (sz) ReadFile(h, &buf[0], sz, &rd, nullptr);
    CloseHandle(h);
    buf.resize(rd);
    if (buf.size() >= 3 && (unsigned char)buf[0] == 0xEF && (unsigned char)buf[1] == 0xBB &&
        (unsigned char)buf[2] == 0xBF)
        buf.erase(0, 3);
    if (buf.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, buf.data(), (int)buf.size(), nullptr, 0);
    std::wstring w(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, buf.data(), (int)buf.size(), &w[0], n);
    return w;
}

static Ini parseIni(const std::wstring& text) {
    Ini ini;
    std::wstring section = L"general";
    size_t pos = 0;
    while (pos <= text.size()) {
        size_t e = text.find(L'\n', pos);
        if (e == std::wstring::npos) e = text.size();
        std::wstring line = trim(text.substr(pos, e - pos));
        pos = e + 1;
        if (line.empty() || line[0] == L';' || line[0] == L'#') continue;
        if (line[0] == L'[' && line.back() == L']') {
            section = lower(trim(line.substr(1, line.size() - 2)));
            continue;
        }
        size_t eq = line.find(L'=');
        if (eq == std::wstring::npos) continue;
        ini[section + L"." + lower(trim(line.substr(0, eq)))] = trim(line.substr(eq + 1));
    }
    return ini;
}

static std::wstring iniGet(const Ini& ini, const std::wstring& key, const std::wstring& def) {
    auto it = ini.find(key);
    return it == ini.end() ? def : it->second;
}

// ---------------------------------------------------------------- пути

static std::wstring expandVars(std::wstring s) {
    s = replaceAll(s, L"%app%", g_root);
    std::vector<wchar_t> buf(32768);
    DWORD n = ExpandEnvironmentStringsW(s.c_str(), buf.data(), (DWORD)buf.size());
    if (n > 0 && n <= buf.size()) s = buf.data();
    return s;
}

static std::wstring expandPath(std::wstring s) {
    s = expandVars(s);
    if (s.empty()) return s;
    bool abs = (s.size() > 1 && s[1] == L':') || (s.size() > 1 && s[0] == L'\\' && s[1] == L'\\');
    if (!abs) s = g_root + L"\\" + s;
    while (s.size() > 3 && (s.back() == L'\\' || s.back() == L'/')) s.pop_back();
    return s;
}

// ---------------------------------------------------------------- процессы

static bool isFirefoxPid(DWORD pid) {
    HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (!h) return false;
    wchar_t p[MAX_PATH * 2];
    DWORD n = MAX_PATH * 2;
    bool ok = false;
    if (QueryFullProcessImageNameW(h, 0, p, &n)) ok = (lower(std::wstring(p, n)) == lower(g_ffPath));
    CloseHandle(h);
    return ok;
}

static DWORD findFirefoxPid() {
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) return 0;
    PROCESSENTRY32W pe;
    pe.dwSize = sizeof(pe);
    DWORD found = 0;
    if (Process32FirstW(snap, &pe)) {
        do {
            if (lower(pe.szExeFile) == L"firefox.exe" && isFirefoxPid(pe.th32ProcessID)) {
                found = pe.th32ProcessID;
                break;
            }
        } while (Process32NextW(snap, &pe));
    }
    CloseHandle(snap);
    return found;
}

static void runEntry(const std::wstring& raw, DWORD waitMs) {
    std::wstring cmd = trim(expandVars(raw));
    if (cmd.empty()) return;
    std::vector<wchar_t> buf(cmd.begin(), cmd.end());
    buf.push_back(0);
    STARTUPINFOW si;
    ZeroMemory(&si, sizeof(si));
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi;
    ZeroMemory(&pi, sizeof(pi));
    if (CreateProcessW(nullptr, buf.data(), nullptr, nullptr, FALSE, 0, nullptr, g_root.c_str(), &si, &pi)) {
        if (waitMs) WaitForSingleObject(pi.hProcess, waitMs);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
    } else {
        ShellExecuteW(nullptr, L"open", cmd.c_str(), nullptr, g_root.c_str(), SW_SHOWNORMAL);
    }
}

static void runList(const std::wstring& list, DWORD waitMs) {
    size_t pos = 0;
    while (pos <= list.size()) {
        size_t e = list.find(L'|', pos);
        if (e == std::wstring::npos) e = list.size();
        runEntry(list.substr(pos, e - pos), waitMs);
        pos = e + 1;
    }
}

// ---------------------------------------------------------------- boss key

template <class T> static void rel(T*& p) {
    if (p) { p->Release(); p = nullptr; }
}

static std::set<std::wstring> g_mutedIds;

static void setMute(bool mute) {
    IMMDeviceEnumerator* en = nullptr;
    IMMDevice* dev = nullptr;
    IAudioSessionManager2* mgr = nullptr;
    IAudioSessionEnumerator* se = nullptr;
    if (FAILED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                __uuidof(IMMDeviceEnumerator), (void**)&en)))
        return;
    if (SUCCEEDED(en->GetDefaultAudioEndpoint(eRender, eMultimedia, &dev)) &&
        SUCCEEDED(dev->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, (void**)&mgr)) &&
        SUCCEEDED(mgr->GetSessionEnumerator(&se))) {
        int n = 0;
        se->GetCount(&n);
        for (int i = 0; i < n; i++) {
            IAudioSessionControl* c = nullptr;
            IAudioSessionControl2* c2 = nullptr;
            ISimpleAudioVolume* v = nullptr;
            if (SUCCEEDED(se->GetSession(i, &c)) &&
                SUCCEEDED(c->QueryInterface(__uuidof(IAudioSessionControl2), (void**)&c2))) {
                DWORD pid = 0;
                c2->GetProcessId(&pid);
                if (pid && isFirefoxPid(pid) &&
                    SUCCEEDED(c->QueryInterface(__uuidof(ISimpleAudioVolume), (void**)&v))) {
                    LPWSTR id = nullptr;
                    std::wstring sid;
                    if (SUCCEEDED(c2->GetSessionInstanceIdentifier(&id)) && id) {
                        sid = id;
                        CoTaskMemFree(id);
                    }
                    BOOL m = FALSE;
                    v->GetMute(&m);
                    if (mute) {
                        if (!m) { v->SetMute(TRUE, nullptr); g_mutedIds.insert(sid); }
                    } else if (g_mutedIds.count(sid)) {
                        v->SetMute(FALSE, nullptr);
                    }
                }
            }
            rel(v); rel(c2); rel(c);
        }
        if (!mute) g_mutedIds.clear();
    }
    rel(se); rel(mgr); rel(dev); rel(en);
}

static std::vector<HWND> g_hidden;
static bool g_bossOn = false;

static BOOL CALLBACK enumProc(HWND h, LPARAM lp) {
    if (!IsWindowVisible(h)) return TRUE;
    DWORD pid = 0;
    GetWindowThreadProcessId(h, &pid);
    if (pid && isFirefoxPid(pid)) ((std::vector<HWND>*)lp)->push_back(h);
    return TRUE;
}

static void bossToggle() {
    if (!g_bossOn) {
        g_hidden.clear();
        EnumWindows(enumProc, (LPARAM)&g_hidden);
        for (HWND h : g_hidden) ShowWindow(h, SW_HIDE);
        setMute(true);
        g_bossOn = true;
    } else {
        for (auto it = g_hidden.rbegin(); it != g_hidden.rend(); ++it)
            if (IsWindow(*it)) ShowWindow(*it, SW_SHOW);
        if (!g_hidden.empty() && IsWindow(g_hidden.front())) SetForegroundWindow(g_hidden.front());
        g_hidden.clear();
        setMute(false);
        g_bossOn = false;
    }
}

static bool parseHotkey(const std::wstring& s, UINT& mod, UINT& vk) {
    mod = 0; vk = 0;
    std::vector<std::wstring> parts;
    size_t pos = 0;
    while (pos <= s.size()) {
        size_t e = s.find(L'+', pos);
        if (e == std::wstring::npos) e = s.size();
        std::wstring t = trim(s.substr(pos, e - pos));
        if (!t.empty()) parts.push_back(t);
        pos = e + 1;
    }
    if (parts.empty()) return false;
    for (size_t i = 0; i < parts.size(); i++) {
        std::wstring p = lower(parts[i]);
        if (i + 1 < parts.size()) {
            if (p == L"ctrl" || p == L"control") mod |= MOD_CONTROL;
            else if (p == L"alt") mod |= MOD_ALT;
            else if (p == L"shift") mod |= MOD_SHIFT;
            else if (p == L"win" || p == L"meta") mod |= MOD_WIN;
            else return false;
        } else {
            if (p.size() >= 2 && p[0] == L'f' && iswdigit(p[1])) {
                int n = _wtoi(p.c_str() + 1);
                if (n < 1 || n > 24) return false;
                vk = VK_F1 + (n - 1);
            } else if (p.size() == 1 && ((p[0] >= L'a' && p[0] <= L'z') || (p[0] >= L'0' && p[0] <= L'9'))) {
                vk = (UINT)towupper(p[0]);
            } else if (p == L"space") vk = VK_SPACE;
            else if (p == L"tab") vk = VK_TAB;
            else if (p == L"esc" || p == L"escape") vk = VK_ESCAPE;
            else if (p == L"enter") vk = VK_RETURN;
            else if (p == L"backspace") vk = VK_BACK;
            else if (p == L"insert") vk = VK_INSERT;
            else if (p == L"delete" || p == L"del") vk = VK_DELETE;
            else if (p == L"home") vk = VK_HOME;
            else if (p == L"end") vk = VK_END;
            else if (p == L"pgup") vk = VK_PRIOR;
            else if (p == L"pgdn") vk = VK_NEXT;
            else if (p == L"up") vk = VK_UP;
            else if (p == L"down") vk = VK_DOWN;
            else if (p == L"left") vk = VK_LEFT;
            else if (p == L"right") vk = VK_RIGHT;
            else if (p == L"`" || p == L"~") vk = VK_OEM_3;
            else return false;
        }
    }
    return vk != 0;
}

// ---------------------------------------------------------------- live-перечитывание INI (boss_key)

static FILETIME getIniTime() {
    WIN32_FILE_ATTRIBUTE_DATA d;
    FILETIME ft = {0, 0};
    if (GetFileAttributesExW(g_iniPath.c_str(), GetFileExInfoStandard, &d)) ft = d.ftLastWriteTime;
    return ft;
}

static void applyBossKey() {
    if (g_hkOn) { UnregisterHotKey(nullptr, 1); g_hkOn = false; }
    UINT mod = 0, vk = 0;
    std::wstring boss = iniGet(g_ini, L"general.boss_key", L"");
    if (!boss.empty() && parseHotkey(boss, mod, vk))
        g_hkOn = RegisterHotKey(nullptr, 1, mod | MOD_NOREPEAT, vk) != FALSE;
}

// Настройки меняются из about:preferences -> Firefox++, поэтому следим за файлом.
static void checkIni() {
    FILETIME ft = getIniTime();
    if (CompareFileTime(&ft, &g_iniTime) == 0) return;
    g_iniTime = ft;
    Ini ni = parseIni(readTextFile(g_iniPath));
    if (ni.empty()) return;  // файл в процессе записи
    g_ini = ni;
    applyBossKey();
}

// ---------------------------------------------------------------- цикл сообщений

static void pumpMessages() {
    MSG m;
    while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) {
        if (m.message == WM_HOTKEY && m.wParam == 1) {
            bossToggle();
        } else {
            TranslateMessage(&m);
            DispatchMessageW(&m);
        }
    }
}

static void waitHandle(HANDLE h) {
    for (;;) {
        DWORD r = MsgWaitForMultipleObjects(1, &h, FALSE, 1000, QS_ALLINPUT);
        if (r == WAIT_OBJECT_0) break;
        if (r == WAIT_OBJECT_0 + 1) pumpMessages();
        else if (r == WAIT_TIMEOUT) checkIni();
        else break;
    }
}

static void pumpFor(DWORD ms) {
    DWORD end = GetTickCount() + ms;
    while ((LONG)(end - GetTickCount()) > 0) {
        MsgWaitForMultipleObjects(0, nullptr, FALSE, 100, QS_ALLINPUT);
        pumpMessages();
    }
}

static std::wstring skipFirstArg(const wchar_t* cl) {
    const wchar_t* p = cl;
    if (*p == L'"') {
        p++;
        while (*p && *p != L'"') p++;
        if (*p) p++;
    } else {
        while (*p && *p != L' ' && *p != L'\t') p++;
    }
    while (*p == L' ' || *p == L'\t') p++;
    return p;
}

// ---------------------------------------------------------------- main

int WINAPI wWinMain(HINSTANCE, HINSTANCE, LPWSTR, int) {
    wchar_t self[MAX_PATH * 2];
    GetModuleFileNameW(nullptr, self, MAX_PATH * 2);
    g_root = self;
    g_root = g_root.substr(0, g_root.find_last_of(L'\\'));
    g_ffPath = g_root + L"\\core\\firefox.exe";
    std::wstring iniPath = g_root + L"\\FirefoxPP.ini";

    if (GetFileAttributesW(g_ffPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
        MessageBoxW(nullptr, L"Не найден core\\firefox.exe рядом с лаунчером.", L"FirefoxPP", MB_ICONERROR);
        return 1;
    }

    g_iniPath = iniPath;
    g_ini = parseIni(readTextFile(iniPath));
    g_iniTime = getIniTime();
    Ini& ini = g_ini;

    std::wstring dataDir = expandPath(iniGet(ini, L"general.data_dir", L"%app%\\Data\\profile"));
    if (dataDir.empty()) dataDir = g_root + L"\\Data\\profile";
    std::wstring cacheDir = expandPath(iniGet(ini, L"general.cache_dir", L"%app%\\Data\\cache"));
    SHCreateDirectoryExW(nullptr, dataDir.c_str(), nullptr);
    if (!cacheDir.empty()) SHCreateDirectoryExW(nullptr, cacheDir.c_str(), nullptr);

    SetEnvironmentVariableW(L"FFPP_ROOT", g_root.c_str());
    SetEnvironmentVariableW(L"FFPP_INI", iniPath.c_str());

    std::wstring cmd = L"\"" + g_ffPath + L"\" -profile \"" + dataDir + L"\"";
    std::wstring extra = trim(expandVars(iniGet(ini, L"general.command_line", L"")));
    if (!extra.empty()) cmd += L" " + extra;
    std::wstring passed = skipFirstArg(GetCommandLineW());
    if (!passed.empty()) cmd += L" " + passed;

    auto startFirefox = [&](PROCESS_INFORMATION& pi) -> bool {
        std::vector<wchar_t> buf(cmd.begin(), cmd.end());
        buf.push_back(0);
        STARTUPINFOW si;
        ZeroMemory(&si, sizeof(si));
        si.cb = sizeof(si);
        ZeroMemory(&pi, sizeof(pi));
        std::wstring coreDir = g_root + L"\\core";
        return CreateProcessW(g_ffPath.c_str(), buf.data(), nullptr, nullptr, FALSE, 0, nullptr,
                              coreDir.c_str(), &si, &pi) != FALSE;
    };

    // Один «главный» лаунчер на профиль; повторные запуски просто передают ссылки в Firefox.
    std::wstring mname = L"Local\\FirefoxPP_" + std::to_wstring(std::hash<std::wstring>()(lower(dataDir)));
    HANDLE mtx = CreateMutexW(nullptr, FALSE, mname.c_str());
    bool primary = (GetLastError() != ERROR_ALREADY_EXISTS);

    PROCESS_INFORMATION pi;
    if (!primary) {
        if (!startFirefox(pi)) return 1;
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 0;
    }

    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    runList(iniGet(ini, L"general.launch_on_startup", L""), 0);

    applyBossKey();

    if (!startFirefox(pi)) {
        MessageBoxW(nullptr, L"Не удалось запустить Firefox.", L"FirefoxPP", MB_ICONERROR);
        return 1;
    }
    CloseHandle(pi.hThread);
    HANDLE h = pi.hProcess;

    // Ждём, пока не закроется последний процесс firefox.exe из нашей папки
    // (учитывает перезапуск браузера самим Firefox).
    for (;;) {
        waitHandle(h);
        CloseHandle(h);
        pumpFor(2000);
        DWORD pid = findFirefoxPid();
        if (!pid) break;
        h = OpenProcess(SYNCHRONIZE, FALSE, pid);
        if (!h) break;
    }

    if (g_hkOn) UnregisterHotKey(nullptr, 1);
    if (g_bossOn) setMute(false);

    checkIni();
    runList(iniGet(ini, L"general.launch_on_exit", L""), 120000);

    CoUninitialize();
    if (mtx) CloseHandle(mtx);
    return 0;
}
