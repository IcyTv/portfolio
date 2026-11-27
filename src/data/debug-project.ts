import type { Project } from './projects';

export const debugProject: Project = {
	name: '__markdown-debug__',
	readme: `# GitHub Markdown showcase

This fake README exercises the project page's Markdown renderer.

## Text and links

**Bold**, *italic*, ***both***, ~~strikethrough~~, and \`inline code\`.
Escaped punctuation: \\*not italic\\*. HTML entities: &amp; &copy;.
This line ends with a hard break.  
This line follows it.

[GitHub](https://github.com) · [Reference link][guide] · https://example.com · <hello@example.com>

[guide]: https://docs.github.com/ "GitHub documentation"

![GitHub logo](https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png "GitHub")

## Headings

### Third level
#### Fourth level
##### Fifth level
###### Sixth level

## Lists

- First item
  - Nested item
- Second item

1. First
2. Second
   1. Nested ordered item

- [x] Completed task
- [ ] Open task

## Quotes and alerts

> A blockquote with **formatting**.
>
> > A nested quote.

> [!NOTE]
> Useful information.

> [!TIP]
> Helpful advice.

> [!IMPORTANT]
> Important context.

> [!WARNING]
> A potential problem.

> [!CAUTION]
> A serious risk.

## Table

| Left | Center | Right |
| :--- | :----: | ----: |
| Text | **Bold** | 42 |
| [Link](https://example.com) | \`code\` | 7 |

## Code

\`\`\`typescript
const message: string = 'Hello, Markdown!';
console.log(message);
\`\`\`

\`\`\`nix
{ pkgs, ... }: { environment.systemPackages = [ pkgs.git ]; }
\`\`\`

    Indented code block

---

## Footnotes and HTML

Footnotes can contain links and formatting.[^example]

[^example]: A footnote with **bold text** and [a link](https://example.com).

<details>
<summary>Expandable details</summary>

Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to copy.

</details>
`,
};
