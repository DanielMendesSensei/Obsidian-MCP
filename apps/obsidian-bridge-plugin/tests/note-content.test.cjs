const test = require("node:test");
const assert = require("node:assert/strict");

const { patchFrontmatter, patchHeading } = require("../dist/lib/note-content.js");

test("patchFrontmatter merges and removes keys", () => {
  const source = `---\nstatus: active\nowner: founders\n---\n\n# Note\n`;

  const result = patchFrontmatter(source, {
    set: { status: "archive", tags: ["vault", "ops"] },
    remove: ["owner"],
  });

  assert.match(result, /status: archive/);
  assert.doesNotMatch(result, /owner:/);
  assert.match(result, /tags:/);
});

test("patchHeading replaces an existing section", () => {
  const source = `# Root\n\n## Summary\nOld text\n\n## Next\nLater text\n`;

  const result = patchHeading(source, {
    heading: "Summary",
    content: "New text",
    mode: "replace",
  });

  assert.match(result, /## Summary\n\nNew text/);
  assert.doesNotMatch(result, /Old text/);
  assert.match(result, /## Next/);
});

test("patchHeading appends when requested", () => {
  const source = `# Root\n\n## Summary\nOld text\n`;

  const result = patchHeading(source, {
    heading: "Summary",
    content: "New text",
    mode: "append",
  });

  assert.match(result, /Old text\n\nNew text/);
});

test("patchHeading creates the heading when it does not exist", () => {
  const source = `# Root\n`;

  const result = patchHeading(source, {
    heading: "Fresh Section",
    content: "Seed text",
  });

  assert.match(result, /## Fresh Section\n\nSeed text/);
});
