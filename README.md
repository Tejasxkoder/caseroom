# Game

A browser game built from scratch. The original HTML prototype lives in `reference/`
and is **not** part of this repository — it is only there for us to read and learn from.

## Repo rule

Everything that matters is **code**. There are no binary assets:

- Art → drawn in code (canvas / inline SVG)
- Audio → synthesised in code (WebAudio)
- Data → plain JS/JSON

Anything that is only "for reference" stays local and never gets committed.

| Folder        | In git? | What goes here                                |
| ------------- | ------- | --------------------------------------------- |
| `src/`        | yes     | All game code we write                        |
| `index.html`  | yes     | The single entry page                         |
| `tests/`      | yes     | Tests                                         |
| `reference/`  | **no**  | Prototype HTML, zip, screenshots, experiments |

`reference/` is gitignored on purpose. Anything dropped there stays local.

## Status

Scaffolding. Stack and structure TBD — waiting on the prototype.
