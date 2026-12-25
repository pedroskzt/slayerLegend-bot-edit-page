const test = require("node:test");
const assert = require("node:assert/strict");
const { emojiNames, toEditor, toFile, validate, parseFile, exportTime, isOutdated, serialize } = require("./format.js");

const command = (changes) => ({ name: "a", description: "A", aliases: [], message: "hi", ...changes });
const embedCommand = (embed) => ({ name: "a", description: "A", aliases: [], embed });
const file = (...commands) => ({ revision: 1, commands });

const names = emojiNames({
  emojis: [
    { name: "Rave", id: "1", animated: false },
    { name: "Dance", id: "2", animated: true },
  ],
  commands: [command({ message: "<:Old:3> <:Rave:99>" })],
});

test("emoji text survives the trip to the editor and back", () => {
  const cases = {
    "<:Rave:1><a:Dance:2>\n<:Old:3>": ":Rave::Dance:\n:Old:",
    "9:30<:Rave:1>": "9:30:Rave:",
    "typed :Rave: as text": "typed \\:Rave: as text",
    "<:Rave:99> has a taken name": "<:Rave:99> has a taken name",
    ":fire: <#123> https://a.b/c:80:": ":fire: <#123> https://a.b/c:80:",
  };
  for (const [raw, shown] of Object.entries(cases)) {
    assert.equal(toEditor(raw, names), shown);
    assert.equal(toFile(shown, names), raw);
  }
});

test("saving an unedited file gives the same file", () => {
  const text = serialize({ ...file(command({ message: "🌲 é" })), emojis: [] });
  assert.equal(serialize(parseFile(text)), text);
});

test("files that are not exports are refused", () => {
  for (const text of ["nope", "null", "[]", "{}", '{"revision":1,"commands":[{}]}']) {
    assert.throws(() => parseFile(text), Error, text);
  }
});

test("valid commands have no problems", () => {
  const field = { name: "n", value: "v", inline: true };
  const full = {
    title: "t",
    description: "d",
    thumbnail: { url: "https://a.b/c.png" },
    fields: [field],
    footer: { text: "f" },
  };
  assert.deepEqual(validate(file(command(), { ...embedCommand(full), name: "b" })), []);
});

test("invalid commands are reported", () => {
  const field = { name: "n", value: "v", inline: true };
  const cases = [
    command({ name: "Big Name" }),
    command({ description: "" }),
    command({ description: "x".repeat(101) }),
    command({ aliases: ["a"] }),
    command({ message: " " }),
    command({ message: "x".repeat(2001) }),
    embedCommand({}),
    embedCommand({ fields: [] }),
    embedCommand({ title: "t", thumbnail: { url: "javascript:alert(1)" } }),
    embedCommand({ fields: [{ ...field, value: "" }] }),
    embedCommand({ fields: Array(26).fill(field) }),
    embedCommand({ fields: Array(6).fill({ ...field, value: "x".repeat(1024) }) }),
  ];
  for (const item of cases) {
    assert.equal(validate(file(item)).length, 1, JSON.stringify(item).slice(0, 80));
  }
  assert.equal(validate(file(command(), command({ name: "b", aliases: ["a"] }))).length, 1);
});

test("a file is outdated 6 hours after its export", () => {
  const exported = { exported_at: "2026-12-24T12:00:00+00:00" };
  assert.equal(isOutdated(exported, Date.parse("2026-12-24T18:00:00Z")), false);
  assert.equal(isOutdated(exported, Date.parse("2026-12-24T18:00:01Z")), true);
  for (const data of [{}, { exported_at: "soon" }, { exported_at: null }]) {
    assert.equal(exportTime(data), null);
    assert.equal(isOutdated(data), false);
  }
});
