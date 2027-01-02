import { getSchema, type JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import type { Schema } from "@tiptap/pm/model";
import { describe, expect, it } from "vitest";

import { createRichTextExtensions, removeEmptyParagraphs } from "./richTextExtensions";

const markdown = new MarkdownManager({ extensions: createRichTextExtensions() });

function roundTrip(text: string): string {
    return markdown.serialize(markdown.parse(text));
}

// The href that the first link of the document renders, as the editor writes it into the page
function linkHref(document: JSONContent): unknown {
    const schema: Schema = getSchema(createRichTextExtensions());
    let href: unknown;
    schema.nodeFromJSON(document).descendants((node) => {
        const mark = node.marks.find(({ type }) => type.name === "link");
        if (mark) {
            const [, attributes] = schema.marks.link.spec.toDOM?.(mark, true) as unknown as [string, { href: unknown }];
            href = attributes.href;
        }
    });
    return href;
}

describe("createRichTextExtensions", () => {
    it.each([
        ["checklists", "- [ ] Open\n- [x] Done\n  - [ ] Nested"],
        ["lists", "- One\n- Two\n\n1. First\n2. Second"],
        ["headings and marks", "# Goal\n\n## Steps\n\n### Details\n\nText with **bold**, *italic* and `code`."],
        ["links", "See [the pull request](https://github.com/Rxphee/plannr/pull/12)."],
        ["code blocks and quotes", "> Quote\n\n```ts\nconst answer = 42;\n```"],
        ["images", "Before\n\n![Screenshot](/images/0a98e070-7ed8-4bf8-92b3-cce9382336b2)\n\nAfter"],
        ["images without alt text", "![](/images/0a98e070-7ed8-4bf8-92b3-cce9382336b2)"],
    ])("keeps %s when the Markdown is read and written again", (_, text) => {
        expect(roundTrip(text)).toBe(text);
    });
});

describe("links", () => {
    it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:alert(1)"])(
        "never link to %s",
        (url) => {
            for (const text of [`[Link](${url})`, `[Link](<${url}>)`, `<${url}>`]) {
                expect(linkHref(markdown.parse(text))).toBeFalsy();
            }
        },
    );

    it("keep their address when it is safe", () => {
        expect(linkHref(markdown.parse("[Link](https://example.com/)"))).toBe("https://example.com/");
    });
});

describe("removeEmptyParagraphs", () => {
    it("drops the empty paragraphs between blocks", () => {
        expect(removeEmptyParagraphs("Intro\n\n&nbsp;\n\n&nbsp;\n\n- [ ] Retest\n\n&nbsp;")).toBe("Intro\n\n- [ ] Retest");
    });

    it("keeps a non-breaking space inside a line", () => {
        expect(removeEmptyParagraphs("10&nbsp;km")).toBe("10&nbsp;km");
    });
});
