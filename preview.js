// Draws a command the way Discord shows it. Covers the formatting the bot uses, not all of Discord's.

// Standard emojis written as text in the current commands.
const STANDARD_EMOJIS = { cloud_tornado: "🌪️", earth_africa: "🌍", fire: "🔥", bubbles: "🫧" };

function emojiUrl(emoji) {
  return `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? "gif" : "webp"}?size=48`;
}

function emojiImage(emoji) {
  return el("img", { className: "emoji", src: emojiUrl(emoji), alt: `:${emoji.name}:`, title: `:${emoji.name}:` });
}

function link(url, ...children) {
  return el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, ...children);
}

// Each rule turns a match into a node. The first rule wins when two match at the same place.
const INLINE_RULES = [
  [/```(?:\w*\n)?([\s\S]+?)```/, (match) => el("pre", {}, match[1])],
  [/`([^`]+)`/, (match) => el("code", {}, match[1])],
  [/\\([*_~`|\\:<>#-])/, (match) => match[1]],
  [/<(a?):(\w+):(\d+)>/, (match) => emojiImage({ animated: match[1] === "a", name: match[2], id: match[3] })],
  [/<#\d+>/, () => el("span", { className: "mention" }, "#channel")],
  [/<@&?!?\d+>/, () => el("span", { className: "mention" }, "@mention")],
  [/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/, (match) => link(match[2], ...inline(match[1]))],
  [/<(https?:\/\/[^\s>]+)>/, (match) => link(match[1], match[1])],
  [/https?:\/\/[^\s<]+/, (match) => link(match[0], match[0])],
  [/\*\*([\s\S]+?)\*\*(?!\*)/, (match) => el("strong", {}, ...inline(match[1]))],
  [/__([\s\S]+?)__(?!_)/, (match) => el("u", {}, ...inline(match[1]))],
  [/\*(?!\s)([^*]+?)\*/, (match) => el("em", {}, ...inline(match[1]))],
  [/\b_([^_]+)_\b/, (match) => el("em", {}, ...inline(match[1]))],
  [/~~([\s\S]+?)~~/, (match) => el("s", {}, ...inline(match[1]))],
  [/\|\|([\s\S]+?)\|\|/, (match) => el("span", { className: "spoiler" }, ...inline(match[1]))],
  [/:(cloud_tornado|earth_africa|fire|bubbles):/, (match) => STANDARD_EMOJIS[match[1]]],
];

function inline(text) {
  const nodes = [];
  while (text) {
    let first = null;
    for (const [pattern, build] of INLINE_RULES) {
      const match = pattern.exec(text);
      if (match && (!first || match.index < first.match.index)) first = { match, build };
    }
    if (!first) {
      nodes.push(text);
      break;
    }
    const { match, build } = first;
    nodes.push(text.slice(0, match.index), build(match));
    text = text.slice(match.index + match[0].length);
  }
  return nodes;
}

// Headings, quotes and lists take a whole line. Everything else keeps its line breaks.
const LINE_RULES = [
  [/^(#{1,3}) +(.+)$/, (match) => el("div", { className: `heading-${match[1].length}` }, ...inline(match[2]))],
  [/^-# +(.+)$/, (match) => el("div", { className: "subtext" }, ...inline(match[1]))],
  [/^> (.*)$/, (match) => el("div", { className: "quote" }, ...inline(match[1]))],
  [/^\s*[-*] +(.+)$/, (match) => el("div", { className: "bullet" }, ...inline(match[1]))],
];

function markdown(text) {
  const nodes = [];
  let plain = [];
  const flush = () => {
    if (plain.length) nodes.push(el("div", {}, ...inline(plain.join("\n"))));
    plain = [];
  };
  for (const line of text.split("\n")) {
    const rule = LINE_RULES.find(([pattern]) => pattern.test(line));
    if (rule) {
      flush();
      nodes.push(rule[1](rule[0].exec(line)));
    } else {
      plain.push(line);
    }
  }
  flush();
  return nodes;
}

// Discord puts up to three side by side fields in a row.
function fieldRows(fields) {
  const rows = [];
  let inlineRow = null;
  for (const field of fields) {
    if (!field.inline) {
      rows.push([field]);
      inlineRow = null;
    } else if (inlineRow && inlineRow.length < 3) {
      inlineRow.push(field);
    } else {
      inlineRow = [field];
      rows.push(inlineRow);
    }
  }
  return rows;
}

function embedPreview(embed) {
  const body = el("div", { className: "embed-body" });
  if (embed.title) body.append(el("div", { className: "embed-title" }, ...inline(embed.title)));
  if (embed.description) body.append(el("div", {}, ...markdown(embed.description)));
  for (const row of fieldRows(embed.fields ?? [])) {
    body.append(
      el(
        "div",
        { className: "embed-row" },
        ...row.map((field) =>
          el(
            "div",
            {},
            el("div", { className: "embed-field-name" }, ...inline(field.name)),
            ...markdown(field.value),
          ),
        ),
      ),
    );
  }
  if (embed.footer) body.append(el("div", { className: "embed-footer" }, embed.footer.text));

  const box = el("div", { className: "embed" }, body);
  if (embed.thumbnail) box.append(el("img", { className: "thumbnail", src: embed.thumbnail.url, alt: "Thumbnail" }));
  return box;
}

function commandPreview(command) {
  return el(
    "div",
    { className: "message" },
    el("div", { className: "author" }, "Slayer Bot ", el("span", { className: "app-tag" }, "APP")),
    ...("embed" in command ? [embedPreview(command.embed)] : markdown(command.message)),
  );
}
