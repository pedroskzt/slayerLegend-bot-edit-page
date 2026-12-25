// File format logic shared by the page and the tests. No page access in here.

const RAW_EMOJI = /<(a?):(\w+):(\d+)>/g;

// Maps emoji names to emojis, so the editor can show :Rave: instead of <:Rave:123>.
// If two emojis share a name, only the first gets the short form.
function emojiNames(data) {
  const names = new Map();
  const add = (emoji) => {
    if (!names.has(emoji.name)) names.set(emoji.name, emoji);
  };
  (data.emojis || []).forEach(add);
  for (const [, animated, name, id] of JSON.stringify(data.commands).matchAll(RAW_EMOJI)) {
    add({ name, id, animated: animated === "a" });
  }
  return names;
}

function rawEmoji(emoji) {
  return `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
}

// Calls replace(match, backslash, name) for every :name: outside a raw emoji.
function replaceShortcodes(text, names, replace) {
  const pattern = /<a?:\w+:\d+>|(\\?):(\w+):/g;
  let result = "";
  let position = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match[2] === undefined) continue;
    if (!names.has(match[2])) {
      // The closing colon can be the start of the next one, as in 9:30:Rave:
      pattern.lastIndex = match.index + match[0].length - 1;
      continue;
    }
    result += text.slice(position, match.index) + replace(match[0], match[1], match[2]);
    position = pattern.lastIndex;
  }
  return result + text.slice(position);
}

// File text to editor text. Text that already looks like :Rave: becomes \:Rave:
function toEditor(text, names) {
  return replaceShortcodes(text, names, (match) => "\\" + match).replace(
    RAW_EMOJI,
    (raw, animated, name, id) => (names.get(name)?.id === id ? `:${name}:` : raw),
  );
}

// Editor text to file text, the reverse of toEditor.
function toFile(text, names) {
  return replaceShortcodes(text, names, (match, backslash, name) =>
    backslash ? match.slice(1) : rawEmoji(names.get(name)),
  );
}

// Counts like the bot does: one per character, also for emojis like 🌲.
function textLength(text) {
  return [...text].length;
}

function embedLength(embed) {
  const texts = [embed.title, embed.description, embed.footer?.text];
  for (const field of embed.fields || []) texts.push(field.name, field.value);
  return texts.reduce((total, text) => total + textLength(text || ""), 0);
}

const LIMITS = {
  description: 100,
  message: 2000,
  title: 256,
  embedDescription: 4096,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
  fields: 25,
  embedTotal: 6000,
};

// Same rules as validate() in the bot's content_commands.py, which has the final say.
// Returns [{ command, text }], where command is the one with the problem.
function validate(data) {
  const problems = [];
  const used = new Set();

  for (const command of data.commands) {
    const report = (text) => problems.push({ command, text });
    const checkText = (label, text, limit) => {
      if (!text?.trim()) report(`${label} is empty`);
      else if (textLength(text) > limit) report(`${label} is over ${limit} characters`);
    };

    for (const name of [command.name, ...command.aliases]) {
      if (!/^[a-z0-9_-]{1,32}$/.test(name)) {
        report(`"${name}" is not a valid name. Use up to 32 lowercase letters, numbers, - or _`);
      } else if (used.has(name)) {
        report(`"${name}" is already used by another command or alias`);
      }
      used.add(name);
    }
    checkText("Menu description", command.description, LIMITS.description);

    if (command.message !== undefined) {
      checkText("Message", command.message, LIMITS.message);
      continue;
    }

    const { title, description, thumbnail, fields = [], footer } = command.embed;
    if (title === undefined && description === undefined && !fields.length) {
      report("The embed needs a title, a description or a field");
    }
    if (title !== undefined) checkText("Title", title, LIMITS.title);
    if (description !== undefined) checkText("Embed description", description, LIMITS.embedDescription);
    if (thumbnail && !/^https?:\/\/\S+$/.test(thumbnail.url)) report("Thumbnail must be an http(s) link");
    if (footer) checkText("Footer", footer.text, LIMITS.footer);
    if (fields.length > LIMITS.fields) report(`More than ${LIMITS.fields} fields`);
    fields.forEach((field, index) => {
      checkText(`Field ${index + 1} name`, field.name, LIMITS.fieldName);
      checkText(`Field ${index + 1} text`, field.value, LIMITS.fieldValue);
    });
    if (embedLength(command.embed) > LIMITS.embedTotal) {
      report(`The embed is over ${LIMITS.embedTotal} characters in total`);
    }
  }
  return problems;
}

// Reads an exported file. Throws an Error with a readable message if it isn't one.
function parseFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This is not a valid JSON file.");
  }
  const looksRight =
    Number.isInteger(data?.revision) &&
    Array.isArray(data.commands) &&
    data.commands.every(
      (command) =>
        typeof command?.name === "string" &&
        Array.isArray(command.aliases) &&
        (typeof command.message === "string") !== (typeof command.embed === "object" && command.embed !== null),
    );
  if (!looksRight) throw new Error("This file was not made by /slayer export.");
  return data;
}

const OUTDATED_AFTER = 6 * 60 * 60 * 1000;

// When the bot exported the file, or null if the file doesn't say.
function exportTime(data) {
  const time = new Date(data.exported_at ?? NaN);
  return Number.isNaN(time.getTime()) ? null : time;
}

function isOutdated(data, now = Date.now()) {
  const time = exportTime(data);
  return time !== null && now - time.getTime() > OUTDATED_AFTER;
}

function serialize(data) {
  return JSON.stringify(data, null, 2);
}

if (typeof module !== "undefined") {
  module.exports = {
    emojiNames,
    rawEmoji,
    toEditor,
    toFile,
    textLength,
    embedLength,
    validate,
    parseFile,
    exportTime,
    isOutdated,
    serialize,
  };
}
