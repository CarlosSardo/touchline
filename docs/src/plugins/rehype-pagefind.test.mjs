import assert from "node:assert/strict";
import test from "node:test";
import rehypePagefind from "./rehype-pagefind.mjs";

test("weights h2/h3 and ignores fenced code without changing content or other headings", () => {
  const elements = ["h1", "h2", "h3", "h4", "pre", "p"].map((tagName) => ({
    type: "element",
    tagName,
    properties: { id: tagName },
    children: [{ type: "text", value: `Content for ${tagName}` }],
  }));
  const original = structuredClone(elements);
  rehypePagefind()({ type: "root", children: elements });

  for (const [i, node] of elements.entries()) {
    assert.deepEqual(node.children, original[i].children);
    assert.equal(node.properties.id, node.tagName);
    assert.equal(node.properties.dataPagefindWeight, /h[23]/.test(node.tagName) ? "2" : undefined);
    assert.equal(node.properties.dataPagefindIgnore, node.tagName === "pre" ? "" : undefined);
  }
});
