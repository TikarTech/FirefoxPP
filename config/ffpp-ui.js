// Firefox++ — страница настроек в about:preferences.
// Загружается из firefoxpp.cfg со scope: { win, doc, FFPP, Services, Cc, Ci, Cu, ChromeUtils }
"use strict";
(function () {
  const NS = "http://www.w3.org/1999/xhtml";
  if (doc.getElementById("paneFfpp")) return;

  // ------------------------------------------------------------------ иконки
  const MONO_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="context-fill" fill-opacity="context-fill-opacity">' +
    '<path fill-rule="evenodd" d="M2 2l3.5 2.6h5L14 2v6C14 11.3 11.3 14 8 14S2 11.3 2 8z M4.8 6.8h1.2v1.2h1.2v1.2H6v1.2H4.8V9.2H3.6V8h1.2z M10 6.8h1.2V8h1.2v1.2h-1.2v1.2H10V9.2H8.8V8H10z"/></svg>';
  const COLOR_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 16 16"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#ffb02e"/><stop offset="1" stop-color="#ff3e62"/></linearGradient></defs>' +
    '<path fill="url(#g)" d="M2 2l3.5 2.6h5L14 2v6C14 11.3 11.3 14 8 14S2 11.3 2 8z"/>' +
    '<path fill="#fff" d="M4.8 6.8h1.2v1.2h1.2v1.2H6v1.2H4.8V9.2H3.6V8h1.2z M10 6.8h1.2V8h1.2v1.2h-1.2v1.2H10V9.2H8.8V8H10z"/></svg>';
  const svgUrl = (s) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  const MONO_URL = svgUrl(MONO_SVG);
  const COLOR_URL = svgUrl(COLOR_SVG);

  // ------------------------------------------------------------------ DOM-хелпер
  function h(tag, props, ...kids) {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k === "checked" || k === "value") e[k] = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      e.append(c);
    }
    return e;
  }

  // ------------------------------------------------------------------ схема настроек
  const RESTART_FULL = "full";
  const RESTART_BROWSER = "browser";

  const GROUPS = [
    {
      title: "Портативность и запуск",
      desc: "Эти параметры читает FirefoxPP.exe. Относительные пути считаются от папки программы, %app% — сама папка.",
      items: [
        { key: "data_dir", type: "text", label: "Папка профиля (data_dir)", hint: "Закладки, пароли, история, расширения.", restart: RESTART_FULL },
        { key: "cache_dir", type: "text", label: "Папка кэша (cache_dir)", hint: "Можно вынести на быстрый диск или RAM-диск.", restart: RESTART_BROWSER },
        { key: "command_line", type: "text", label: "Постоянные параметры запуска (command_line)", hint: "Например: -private-window", restart: RESTART_FULL },
        { key: "launch_on_startup", type: "text", label: "Запускать вместе с браузером (launch_on_startup)", hint: "Несколько программ — через символ |", restart: RESTART_FULL },
        { key: "launch_on_exit", type: "text", label: "Запускать при закрытии (launch_on_exit)", hint: "Например, очистка временных файлов или бэкап профиля." },
        { key: "boss_key", type: "hotkey", label: "Кнопка «Босс» (boss_key)", hint: "Глобальная: прячет все окна и выключает звук. Применяется сразу, пока запущен FirefoxPP.exe. Backspace — очистить." },
      ],
    },
    {
      title: "Вкладки и мышь",
      items: [
        { key: "double_click_close", type: "check", label: "Закрывать вкладку двойным кликом" },
        { key: "right_click_close", type: "check", label: "Закрывать вкладку правой кнопкой", hint: "Shift + правая кнопка открывает обычное меню." },
        { key: "keep_last_tab", type: "check", label: "Не закрывать окно при закрытии последней вкладки" },
        { key: "wheel_tab", type: "check", label: "Переключать вкладки колесиком над панелью вкладок" },
        { key: "wheel_tab_when_press_rbutton", type: "check", label: "Переключать вкладки колесиком при зажатой правой кнопке (где угодно)" },
        { key: "hover_tab", type: "check", label: "Переключать вкладку при наведении курсора" },
        { key: "hover_tab_delay", type: "number", label: "Задержка наведения, мс", min: 0, max: 2000 },
      ],
    },
    {
      title: "Открытие ссылок",
      items: [
        { key: "open_url_new_tab", type: "select", label: "Адресная строка и поиск открывают новую вкладку",
          options: [["0", "Нет"], ["1", "Да, переключаться на неё"], ["2", "Да, в фоне"]] },
        { key: "open_bookmark_new_tab", type: "select", label: "Закладки открываются в новой вкладке",
          options: [["0", "Нет"], ["1", "Да, переключаться на неё"], ["2", "Да, в фоне"]],
          hint: "Режим «в фоне» включает browser.tabs.loadInBackground и для обычных ссылок." },
        { key: "new_tab_disable", type: "check", label: "Если текущая вкладка пустая — открывать в ней" },
        { key: "new_tab_disable_name", type: "text", label: "Что считать пустой вкладкой", hint: "Адреса через символ |" },
      ],
    },
    {
      title: "Клавиши",
      items: [
        { key: "translate_key", type: "hotkey", label: "Перевод страницы (translate_key)", hint: "Открывает страницу в онлайн-переводчике." },
        { key: "translate_lang", type: "text", label: "Язык перевода", hint: "Код языка, например ru, en, de." },
        { key: "translate_url", type: "text", label: "Адрес переводчика", hint: "{url} — адрес страницы, {lang} — язык." },
      ],
      keymapping: true,
    },
    {
      id: "zen",
      title: "Zen mode",
      desc: "Чистое окно без отвлекающих элементов, как в Zen Browser: панели прячутся и выезжают, когда вы подводите курсор к верхнему краю окна.",
      zen: true,
      items: [
        { key: "zen_key", type: "hotkey", label: "Горячая клавиша Zen mode", hint: "Также есть кнопка на панели инструментов." },
        { key: "zen_autohide_toolbar", type: "check", label: "Прятать вкладки и адресную строку", hint: "Появляются при наведении на верхний край или при фокусе в адресной строке (Ctrl+L)." },
        { key: "zen_hide_bookmarks", type: "check", label: "Скрывать панель закладок" },
        { key: "zen_hide_sidebar", type: "check", label: "Прятать боковую панель (выезжает у левого края)", hint: "Экспериментально: зависит от версии Firefox." },
        { key: "zen_vertical_tabs", type: "check", label: "Вертикальные вкладки", hint: "Включает встроенные вертикальные вкладки Firefox." },
        { key: "zen_rounded", type: "check", label: "Скруглённая рамка вокруг страницы" },
        { key: "zen_fullscreen", type: "check", label: "Дополнительно разворачивать на весь экран" },
        { key: "zen_hover_delay", type: "number", label: "Задержка появления панелей, мс", min: 0, max: 2000 },
      ],
    },
    {
      title: "Прочее",
      items: [
        { key: "suppress_false_upgrade_notification", type: "check", label: "Не показывать уведомления об обновлении", hint: "Встроенное обновление отключено: новую версию берите из релиза на GitHub." },
        { key: "allow_unsigned_extensions", type: "check", label: "Разрешить неподписанные расширения", hint: "Работает только в ESR, Developer Edition и Nightly.", restart: RESTART_BROWSER },
      ],
    },
  ];

  // ------------------------------------------------------------------ состояние UI
  const refreshers = [];
  let flashTimer = 0;
  const status = h("span", { class: "ffpp-status" });

  function flash() {
    status.textContent = "✓ Сохранено в FirefoxPP.ini";
    status.classList.add("show");
    win.clearTimeout(flashTimer);
    flashTimer = win.setTimeout(() => status.classList.remove("show"), 1600);
  }
  function commit(key, value) {
    FFPP.set(key, value);
    flash();
  }

  function keyNameFromEvent(e) {
    if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
    if (/^Digit\d$/.test(e.code)) return e.code.slice(5);
    if (e.code === "Backquote") return "`";
    const k = e.key;
    if (k === " ") return "Space";
    if (k.length === 1) return k.toUpperCase();
    const map = { Escape: "Esc", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", PageUp: "PgUp", PageDown: "PgDn" };
    return map[k] || k;
  }
  function comboFromEvent(e) {
    const p = [];
    if (e.ctrlKey) p.push("Ctrl");
    if (e.altKey) p.push("Alt");
    if (e.shiftKey) p.push("Shift");
    if (e.metaKey) p.push("Win");
    p.push(keyNameFromEvent(e));
    return p.join("+");
  }

  // поле записи сочетания клавиш; onChange(value)
  function hotkeyInput(id, value, onChange) {
    const inp = h("input", { type: "text", id, class: "ffpp-hotkey", readonly: "readonly", placeholder: "не задана", value: value || "" });
    inp.addEventListener("focus", () => { FFPP.recording = true; });
    inp.addEventListener("blur", () => { FFPP.recording = false; });
    inp.addEventListener("keydown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      if ((e.key === "Backspace" || e.key === "Delete") && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        inp.value = "";
      } else {
        inp.value = comboFromEvent(e);
      }
      onChange(inp.value);
    });
    return inp;
  }

  function control(item, id) {
    const k = item.key;
    if (item.type === "check") {
      const c = h("input", { type: "checkbox", id });
      c.checked = FFPP.on(k);
      c.addEventListener("change", () => commit(k, c.checked ? "1" : "0"));
      refreshers.push(() => { c.checked = FFPP.on(k); });
      return c;
    }
    if (item.type === "select") {
      const s = h("select", { id }, item.options.map(([v, l]) => h("option", { value: v, text: l })));
      s.value = String(FFPP.num(k, 0));
      s.addEventListener("change", () => commit(k, s.value));
      refreshers.push(() => { s.value = String(FFPP.num(k, 0)); });
      return s;
    }
    if (item.type === "hotkey") {
      const inp = hotkeyInput(id, FFPP.get(k), (v) => commit(k, v));
      refreshers.push(() => { inp.value = FFPP.get(k); });
      return inp;
    }
    if (item.type === "number") {
      const n = h("input", { type: "number", id, min: item.min, max: item.max, value: FFPP.get(k) });
      n.addEventListener("change", () => commit(k, n.value === "" ? FFPP.defaults[k] : n.value));
      refreshers.push(() => { n.value = FFPP.get(k); });
      return n;
    }
    const t = h("input", { type: "text", id, value: FFPP.get(k), spellcheck: "false" });
    t.addEventListener("change", () => commit(k, t.value.trim()));
    refreshers.push(() => { if (doc.activeElement !== t) t.value = FFPP.get(k); });
    return t;
  }

  function row(item) {
    const id = "ffpp-" + item.key;
    const label = h("label", { for: id },
      h("span", { text: item.label }),
      item.restart ? h("span", { class: "badge", text: item.restart === RESTART_FULL ? "нужен полный перезапуск" : "после перезапуска Firefox" }) : null,
      item.hint ? h("span", { class: "hint", text: item.hint }) : null);
    const ctl = control(item, id);
    return h("div", { class: "row" + (item.type === "check" ? " check" : "") },
      item.type === "check" ? [ctl, label] : [label, ctl]);
  }

  // ------------------------------------------------------------------ переназначение клавиш
  function keymapEditor() {
    let list = FFPP.getKeymap();
    const box = h("div", { class: "keymap" });
    const save = () => { FFPP.setKeymap(list); flash(); };
    function render() {
      box.replaceChildren();
      list.forEach((r, i) => {
        const combo = hotkeyInput("ffpp-km-" + i, r.combo, (v) => { r.combo = v; save(); });
        const action = h("input", { type: "text", value: r.action, placeholder: "none | cmd:id | url:адрес | js:код | translate | zen", spellcheck: "false" });
        action.addEventListener("change", () => { r.action = action.value.trim(); save(); });
        const del = h("button", { type: "button", class: "ffpp-small", text: "Удалить", onclick: () => { list.splice(i, 1); save(); render(); } });
        box.append(h("div", { class: "km-row" }, combo, action, del));
      });
      box.append(h("button", { type: "button", class: "ffpp-small", text: "+ Добавить сочетание", onclick: () => { list.push({ combo: "", action: "" }); render(); } }));
    }
    render();
    return h("div", { class: "keymap-wrap" },
      h("h3", { text: "Переназначение клавиш (keymapping)" }),
      h("p", { class: "ffpp-desc", text: "none — заблокировать сочетание; cmd:<id> — выполнить команду или нажать элемент интерфейса; url:<адрес> — открыть в новой вкладке; js:<код> — выполнить JS в окне браузера." }),
      box);
  }

  // ------------------------------------------------------------------ Zen блок
  function zenHeader() {
    const btn = h("button", { type: "button", class: "primary ffpp-zen-btn", onclick: () => FFPP.zenToggle() });
    const upd = () => { btn.textContent = FFPP.on("zen_mode") ? "Выключить Zen mode" : "Включить Zen mode"; };
    upd();
    refreshers.push(upd);
    return h("div", { class: "row" },
      h("label", {}, h("span", { text: "Состояние" }),
        h("span", { class: "hint", text: "Запоминается между запусками (параметр zen_mode)." })),
      btn);
  }

  // ------------------------------------------------------------------ сборка страницы
  function buildPane() {
    const pane = h("div", { id: "paneFfpp", "data-category": "paneFfpp", hidden: "true", class: "ffpp-pane" });
    pane.append(h("div", { class: "ffpp-head" },
      h("img", { src: COLOR_URL, alt: "" }),
      h("div", {}, h("h1", { text: "Firefox++" }),
        h("p", { class: "ffpp-sub" }, "Все изменения сразу сохраняются в FirefoxPP.ini ", status))));

    for (const g of GROUPS) {
      const sec = h("section", { class: "ffpp-group" }, h("h2", { text: g.title }));
      if (g.desc) sec.append(h("p", { class: "ffpp-desc", text: g.desc }));
      if (g.zen) sec.append(zenHeader());
      for (const it of g.items) sec.append(row(it));
      if (g.keymapping) sec.append(keymapEditor());
      pane.append(sec);
    }

    pane.append(h("div", { class: "ffpp-footer" },
      h("button", { type: "button", text: "Открыть FirefoxPP.ini", onclick: () => FFPP.revealIni() }),
      h("button", { type: "button", class: "primary", text: "Перезапустить Firefox", onclick: () => FFPP.restart() })));
    return pane;
  }

  const CSS = `
#paneFfpp .ffpp-head { display: flex; align-items: center; gap: 14px; margin-block: 0 18px; }
#paneFfpp .ffpp-head img { width: 48px; height: 48px; }
#paneFfpp h1 { margin: 0; font-size: 1.7em; }
#paneFfpp .ffpp-sub { margin: 2px 0 0; opacity: .75; }
#paneFfpp .ffpp-status { margin-inline-start: 8px; opacity: 0; transition: opacity .25s; color: var(--in-content-accent-color, #0060df); }
#paneFfpp .ffpp-status.show { opacity: 1; }
#paneFfpp .ffpp-group { background: var(--in-content-box-background, transparent); border: 1px solid var(--in-content-box-border-color, rgba(128,128,128,.35)); border-radius: 8px; padding: 14px 18px; margin-block: 0 14px; }
#paneFfpp h2 { margin: 0 0 4px; font-size: 1.15em; }
#paneFfpp h3 { margin: 16px 0 4px; font-size: 1em; }
#paneFfpp .ffpp-desc { margin: 0 0 8px; opacity: .72; font-size: .92em; }
#paneFfpp .row { display: flex; align-items: center; gap: 12px; padding-block: 7px; min-height: 32px; }
#paneFfpp .row label { flex: 1; display: flex; flex-direction: column; gap: 2px; margin: 0; }
#paneFfpp .row.check { align-items: flex-start; }
#paneFfpp .row.check input { margin-top: 3px; flex: none; }
#paneFfpp .row input[type="text"], #paneFfpp .row select { flex: 0 0 270px; width: 270px; margin: 0; }
#paneFfpp .row input[type="number"] { flex: 0 0 110px; width: 110px; margin: 0; }
#paneFfpp .hint { font-size: .85em; opacity: .68; }
#paneFfpp .badge { display: inline-block; align-self: flex-start; font-size: .75em; opacity: .75; border: 1px solid currentColor; border-radius: 10px; padding: 0 7px; margin-block: 2px; }
#paneFfpp .ffpp-hotkey { cursor: pointer; }
#paneFfpp .km-row { display: flex; gap: 8px; align-items: center; margin-block: 4px; }
#paneFfpp .km-row input[type="text"] { margin: 0; }
#paneFfpp .km-row input.ffpp-hotkey { flex: 0 0 170px; width: 170px; }
#paneFfpp .km-row input:not(.ffpp-hotkey) { flex: 1; }
#paneFfpp .ffpp-footer { display: flex; gap: 10px; justify-content: flex-end; margin-block: 6px 40px; }
#category-ffpp .category-icon { list-style-image: url("${MONO_URL}"); -moz-context-properties: fill, fill-opacity; fill: currentColor; }
`;

  // ------------------------------------------------------------------ встраивание в about:preferences
  const main = doc.getElementById("mainPrefPane");
  const cats = doc.getElementById("categories");
  if (!main || !cats) { Cu.reportError("Firefox++: не найден about:preferences DOM (mainPrefPane/categories)"); return; }

  doc.documentElement.append(h("style", { id: "ffpp-style", text: CSS }));
  const pane = buildPane();
  main.append(pane);

  // чтобы gotoPref() Firefox не ругался на незарегистрированную категорию
  try { if (typeof win.register_module === "function") win.register_module("paneFfpp", { init() {} }); } catch (e) {}

  let item;
  const nav = doc.querySelector("moz-page-nav");
  if (cats.localName === "richlistbox") {
    // классический список слева
    item = doc.createXULElement("richlistitem");
    item.id = "category-ffpp";
    item.className = "category";
    item.setAttribute("value", "paneFfpp");
    item.setAttribute("align", "center");
    item.setAttribute("tooltiptext", "Firefox++");
    const img = doc.createXULElement("image");
    img.className = "category-icon";
    const lab = doc.createXULElement("label");
    lab.className = "category-name";
    lab.setAttribute("crop", "end");
    lab.setAttribute("flex", "1");
    lab.setAttribute("value", "Firefox++");
    item.append(img, lab);
    const after = cats.querySelector("#category-sync") || cats.querySelector("#category-privacy");
    cats.insertBefore(item, after ? after.nextSibling : null);
  } else if (nav) {
    // новая боковая панель (moz-page-nav)
    item = doc.createElement("moz-page-nav-button");
    item.id = "category-ffpp";
    item.setAttribute("view", "paneFfpp");
    item.setAttribute("href", "#ffpp");
    item.setAttribute("iconsrc", MONO_URL);
    item.textContent = "Firefox++";
    const firstSecondary = nav.querySelector('[slot="secondary-nav"]');
    nav.insertBefore(item, firstSecondary);
  } else {
    Cu.reportError("Firefox++: не найдено меню категорий about:preferences");
    return;
  }

  let showing = false;
  function show() {
    if (showing) return;
    showing = true;
    try {
      for (const c of main.children) {
        if (c === pane) c.hidden = false;
        else if (c.hasAttribute("data-category")) c.hidden = true;
      }
      if (cats.localName === "richlistbox" && cats.selectedItem !== item) cats.selectedItem = item;
      main.scrollTop = 0;
    } finally {
      win.setTimeout(() => { showing = false; }, 0);
    }
  }

  // Firefox сам показывает панель через gotoPref(); show() — страховка на случай изменений в его коде
  if (cats.localName === "richlistbox") {
    cats.addEventListener("select", () => { if (cats.selectedItem === item) win.setTimeout(show, 0); });
  }
  item.addEventListener("click", () => win.setTimeout(show, 50));
  win.addEventListener("hashchange", () => { if (win.location.hash === "#ffpp") win.setTimeout(show, 50); });
  if (win.location.hash === "#ffpp") win.setTimeout(show, 300);

  // синхронизация, если настройка изменилась снаружи (горячая клавиша Zen, правка из другого окна)
  const listener = () => refreshers.forEach((f) => { try { f(); } catch (e) {} });
  FFPP.listeners.add(listener);
  win.addEventListener("unload", () => { FFPP.listeners.delete(listener); FFPP.recording = false; });
})();
