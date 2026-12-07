import { visit } from "unist-util-visit";

export default function rehypePagefind() {
  return (tree) => {
    visit(tree, "element", (node) => {
      if (node.tagName === "h2" || node.tagName === "h3") {
        node.properties.dataPagefindWeight = "2";
      } else if (node.tagName === "pre") {
        node.properties.dataPagefindIgnore = "";
      }
    });
  };
}
