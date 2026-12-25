const $ = (id) => document.getElementById(id);

const DRAFT_KEY = "slayer-command-editor-draft";

let data = null; // the opened file, edited in place
let names = null; // emoji names, from emojiNames()
let selected = null; // the command in the form
let original = new Map(); // command -> its JSON when the file was opened
let saved = ""; // the file as last opened or downloaded
let draftStored = false; // whether the unsaved changes survive closing the page

// Always sets text and properties, never HTML, because files come from other people.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function setStatus(text, isError = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", isError);
}

// Browsers can block or fill up localStorage. Editing still works then, just without a draft.
function storeDraft(draft) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
    return true;
  } catch {
    return false;
  }
}

// Keeps a draft only while there are changes that were not downloaded.
function updateDraft() {
  if (!hasUnsavedChanges()) return storeDraft(null);
  return storeDraft({
    current: serialize(data),
    originals: data.commands.map((command) => original.get(command) ?? null),
    saved,
  });
}

function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (draft) openFile(draft.current, draft);
  } catch {
    storeDraft(null);
  }
}

const hasUnsavedChanges = () => data !== null && serialize(data) !== saved;

// draft is only given when continuing one, to know what was already edited.
function openFile(text, draft = null) {
  data = parseFile(text);
  names = emojiNames(data);
  original = new Map();
  data.commands.forEach((command, index) => {
    const before = draft ? draft.originals[index] : JSON.stringify(command);
    if (before) original.set(command, before);
  });
  saved = draft ? draft.saved : serialize(data);
  $("welcome").hidden = true;
  $("workspace").hidden = false;
  $("close").hidden = false;
  showAge();
  select(data.commands[0] ?? null);
}

function select(command) {
  const isOther = command !== selected;
  selected = command;
  renderForm();
  if (isOther) $("form").scrollTop = 0;
  refresh();
  document.querySelector("#commands [aria-current]")?.scrollIntoView({ block: "nearest" });
}

// Updates everything that depends on the data, but not the form, so typing keeps its focus.
function refresh() {
  const problems = validate(data);
  const broken = new Set(problems.map((problem) => problem.command));

  $("commands").replaceChildren(
    ...data.commands.map((command) => {
      const open = () => {
        select(command);
        document.querySelector("#commands [aria-current]").focus();
      };
      const button = el("button", { onclick: open }, command.name || "(no name)");
      if (command === selected) button.setAttribute("aria-current", "true");
      if (broken.has(command)) button.append(el("span", { className: "mark error" }, "fix"));
      else if (!original.has(command)) button.append(el("span", { className: "mark" }, "new"));
      else if (original.get(command) !== JSON.stringify(command)) {
        button.append(el("span", { className: "mark" }, "edited"));
      }
      return el("li", {}, button);
    }),
  );

  const own = problems.filter((problem) => problem.command === selected);
  $("problems")?.replaceChildren(...own.map((problem) => el("li", {}, problem.text)));
  if ($("problems")) $("problems").hidden = own.length === 0;

  $("preview").replaceChildren(...(selected ? [commandPreview(selected)] : []));

  draftStored = updateDraft();
  $("download").disabled = problems.length > 0;
  if (broken.size) setStatus(`Fix ${broken.size} command${broken.size > 1 ? "s" : ""} to download`, true);
  else if (!hasUnsavedChanges()) setStatus(`Revision ${data.revision}`);
  else setStatus(draftStored ? "Not downloaded yet, saved in this browser" : "Changes not downloaded yet");
}

// The server's emojis when the file has them, plus the ones already used in the commands.
function pickerEmojis() {
  const byId = new Map((data.emojis ?? []).map((emoji) => [emoji.id, emoji]));
  for (const emoji of names.values()) {
    if (!byId.has(emoji.id)) byId.set(emoji.id, emoji);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function openPicker(box) {
  const pick = (emoji) => {
    $("picker").close();
    box.setRangeText(toEditor(rawEmoji(emoji), names), box.selectionStart, box.selectionEnd, "end");
    box.dispatchEvent(new Event("input"));
    box.focus();
  };
  const emojis = pickerEmojis();
  const draw = () => {
    const search = $("picker-search").value.trim().toLowerCase();
    const found = emojis.filter((emoji) => emoji.name.toLowerCase().includes(search));
    $("picker-emojis").replaceChildren(
      ...found.map((emoji) => {
        const image = emojiImage(emoji);
        image.loading = "lazy";
        image.alt = "";
        return el("button", { onclick: () => pick(emoji) }, image, el("span", {}, emoji.name));
      }),
    );
    if (!found.length) $("picker-emojis").append("No emojis found.");
  };
  $("picker-search").value = "";
  $("picker-search").oninput = draw;
  draw();
  $("picker").showModal();
}

function showAge() {
  const time = data && exportTime(data);
  const text = time?.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  $("exported").textContent = time ? `Exported ${text}` : "";
  $("outdated").hidden = !data || !isOutdated(data);
  $("outdated").textContent = `This file was exported on ${text} and might be outdated. Ask an admin if anything was imported since then.`;
}

let inputCount = 0;

// A labelled text box. get and set use the text as it is in the file.
function textInput({ label, get, set, limit, hint, multiline = false, emojis = false }) {
  const id = `input-${++inputCount}`;
  const box = el(multiline ? "textarea" : "input", { id });
  if (!multiline) box.type = "text";
  box.value = emojis ? toEditor(get(), names) : get();

  const count = el("span", { className: "count" });
  const updateCount = () => {
    const length = textLength(get());
    count.textContent = `${length} / ${limit}`;
    count.classList.toggle("over", length > limit);
  };
  box.oninput = () => {
    set(emojis ? toFile(box.value, names) : box.value);
    if (limit) updateCount();
    refresh();
  };
  if (limit) updateCount();

  const top = el("div", { className: "input-top" }, el("label", { htmlFor: id }, label), count);
  if (emojis) top.append(el("button", { className: "small", onclick: () => openPicker(box) }, "Add emoji"));
  const wrapper = el("div", { className: "input" }, top, box);
  if (hint) wrapper.append(el("p", { className: "hint" }, hint));
  return wrapper;
}

// For optional parts of an embed: an empty box removes the key from the file.
function setOptional(object, key, value, isEmpty) {
  if (isEmpty) delete object[key];
  else object[key] = value;
}

// What the other type had before switching, so switching back restores it.
const switchedAway = new WeakMap();

function typeSwitch(command) {
  const option = (type, label) => {
    const radio = el("input", { type: "radio", name: "type", checked: type in command });
    radio.onchange = () => {
      const other = type === "embed" ? "message" : "embed";
      const restored = switchedAway.get(command) ?? (type === "embed" ? { fields: [] } : "");
      switchedAway.set(command, command[other]);
      delete command[other];
      command[type] = restored;
      select(command);
    };
    return el("label", {}, radio, ` ${label}`);
  };
  return el(
    "fieldset",
    {},
    el("legend", {}, "The bot answers with"),
    option("embed", "An embed"),
    option("message", "A plain message"),
  );
}

function fieldEditor(embed, field, index) {
  const move = (step) => {
    embed.fields.splice(index, 1);
    embed.fields.splice(index + step, 0, field);
    select(selected);
  };
  const remove = () => {
    embed.fields.splice(index, 1);
    select(selected);
  };
  const inline = el("input", { type: "checkbox", checked: field.inline });
  inline.onchange = () => {
    field.inline = inline.checked;
    refresh();
  };

  return el(
    "div",
    { className: "field" },
    el(
      "div",
      { className: "row" },
      el("h3", {}, `Field ${index + 1}`),
      el("button", { className: "small", disabled: index === 0, onclick: () => move(-1) }, "Move up"),
      el(
        "button",
        { className: "small", disabled: index === embed.fields.length - 1, onclick: () => move(1) },
        "Move down",
      ),
      el("button", { className: "small danger", onclick: remove }, "Remove"),
    ),
    textInput({
      label: "Name",
      get: () => field.name,
      set: (value) => (field.name = value),
      limit: LIMITS.fieldName,
      emojis: true,
    }),
    textInput({
      label: "Text",
      get: () => field.value,
      set: (value) => (field.value = value),
      limit: LIMITS.fieldValue,
      multiline: true,
      emojis: true,
    }),
    el("label", {}, inline, " Show side by side with other fields"),
  );
}

function embedEditor(embed) {
  const addField = () => {
    embed.fields = [...(embed.fields ?? []), { name: "", value: "", inline: false }];
    select(selected);
  };
  return [
    textInput({
      label: "Title",
      get: () => embed.title ?? "",
      set: (value) => setOptional(embed, "title", value, !value),
      limit: LIMITS.title,
      emojis: true,
    }),
    textInput({
      label: "Embed description",
      get: () => embed.description ?? "",
      set: (value) => setOptional(embed, "description", value, !value),
      limit: LIMITS.embedDescription,
      multiline: true,
      emojis: true,
    }),
    textInput({
      label: "Thumbnail link",
      get: () => embed.thumbnail?.url ?? "",
      set: (value) => setOptional(embed, "thumbnail", { url: value.trim() }, !value.trim()),
      hint: "The small image in the top right corner. Leave empty for none.",
    }),
    ...(embed.fields ?? []).map((field, index) => fieldEditor(embed, field, index)),
    el(
      "div",
      {},
      el("button", { onclick: addField, disabled: embed.fields?.length >= LIMITS.fields }, "Add field"),
    ),
    textInput({
      label: "Footer",
      get: () => embed.footer?.text ?? "",
      set: (value) => setOptional(embed, "footer", { text: value }, !value),
      limit: LIMITS.footer,
      multiline: true,
      hint: "Discord shows footers as plain text, without bold or server emojis.",
    }),
  ];
}

function renderForm() {
  if (!selected) {
    $("form").replaceChildren(el("p", {}, "No command selected. Pick one from the list or create a new one."));
    return;
  }
  const command = selected;
  const remove = () => {
    if (!confirm(`Delete /${command.name}?`)) return;
    data.commands.splice(data.commands.indexOf(command), 1);
    select(null);
  };

  $("form").replaceChildren(
    el(
      "div",
      { className: "row" },
      el("h2", {}, "Command"),
      el("button", { className: "danger", onclick: remove }, "Delete command"),
    ),
    el("ul", { id: "problems", className: "problems", hidden: true }),
    textInput({
      label: "Name",
      get: () => command.name,
      set: (value) => (command.name = value),
      limit: 32,
      hint: "What people type after the slash.",
    }),
    textInput({
      label: "Menu description",
      get: () => command.description,
      set: (value) => (command.description = value),
      limit: LIMITS.description,
      hint: "Shown next to the command in Discord's / menu.",
    }),
    textInput({
      label: "Aliases",
      get: () => command.aliases.join(", "),
      set: (value) => (command.aliases = value.split(/[\s,]+/).filter(Boolean)),
      hint: "Other names, separated by commas. They work when mentioning the bot, like @SlayerBot grow.",
    }),
    typeSwitch(command),
    ...("embed" in command
      ? embedEditor(command.embed)
      : [
          textInput({
            label: "Message",
            get: () => command.message,
            set: (value) => (command.message = value),
            limit: LIMITS.message,
            multiline: true,
            emojis: true,
          }),
        ]),
  );
}

$("file").onchange = async () => {
  const [file] = $("file").files;
  $("file").value = ""; // lets the same file be opened again
  if (!file) return;
  if (hasUnsavedChanges() && !confirm("Open another file and lose your changes?")) return;
  try {
    openFile(await file.text());
  } catch (error) {
    setStatus(error.message, true);
  }
};

$("close").onclick = () => {
  if (hasUnsavedChanges() && !confirm("Close the file and lose your changes?")) return;
  data = null;
  selected = null;
  storeDraft(null);
  $("workspace").hidden = true;
  $("close").hidden = true;
  $("download").disabled = true;
  $("welcome").hidden = false;
  showAge();
  setStatus("");
};

$("add").onclick = () => {
  const command = { name: "", description: "", aliases: [], embed: { fields: [] } };
  data.commands.push(command);
  select(command);
  $("form").querySelector("input").focus();
};

$("picker-close").onclick = () => $("picker").close();

$("download").onclick = () => {
  saved = serialize(data);
  const url = URL.createObjectURL(new Blob([saved], { type: "application/json" }));
  el("a", { href: url, download: "commands.json" }).click();
  URL.revokeObjectURL(url);
  refresh();
};

window.onbeforeunload = (event) => {
  if (hasUnsavedChanges() && !draftStored) event.preventDefault();
};

setInterval(showAge, 60 * 1000);
restoreDraft();
