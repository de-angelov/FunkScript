# FunkScript documentation audit and improvement plan

Baseline commit `dbe696c` after the 0.2.30 release. This is a maintainer document. Keep it outside the Starlight collection.

## Scope and evidence

I inventoried the homepage, error page, ten guides, eight references and three project pages. I compared the navigation, Markdown links, package exports, validation code and tests, documentation generator, release link rewriting and agent resource index. This is a source review and local build check. It includes no traffic measurements or assertions about user behavior. External starter repositories and every individual language example still need independent verification.

The strongest path is creating a CLI. The first tutorial includes a command, expected output, an edit that should fail a test and a way to inspect generated code. Use that sequence as the editorial model for new guides.

## Changes in this pass

| Evidence at baseline                                                                                                                                                          | Reader impact                                                                     | Change and check                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The splash page offered two hero actions and a selection of links. The sidebar held the complete list.                                                                        | Someone arriving directly at the homepage had to guess which guide to open.       | Added All documentation and a responsive directory grouped by task. Check every guide, reference and project slug against the directory during build.                                                   |
| Of 13 package entry points, Zod and Valibot are the two dedicated validator adapters. Only Valibot had a guide. The public API sent Zod readers to imported TypeScript types. | Type structure alone cannot express a runtime email check.                        | Added a decision table and a Zod guide with both conversion directions. Verified a transformed value and a nested error path. Linked both guides from the API, syntax, agent resources and feature map. |
| The generated package reference named implementation files without showing a validation workflow. The agent index listed neither validator.                                   | A reader or coding agent could duplicate a validator or pick the wrong direction. | Added links in the generator and agent index. Verify generated pages, raw links and pinned release URLs together.                                                                                       |
| The tooling page lacked a description. Pipeline examples use surrounding variables and functions.                                                                             | Search results lacked context and copying isolated fragments could fail.          | Added a summary and complete program links. Added a request validation step to the application guide.                                                                                                   |

## Follow-up implementation

- The example directory now filters 30 files by topic, task, environment, action and name. The catalog labels standalone programs, support modules and Vite. CI checks the greeting output. The starter guides include manual checks for Bun and React.
- All 13 exports have generated import examples. The diagnostic walkthrough reproduces a missing variant, fixes the function and links to configuration and the agent workflow.
- The language overview opens with tasks. The syntax tour points to complete programs. The agent guide and evaluation pages cover choosing a runtime validator.
- The new `npm run docs:test` CI step executes the documented imports and schema examples, checks both versions of the diagnostic and verifies CLI output. It does not execute every program or provision external services.

## Acceptance criteria and remaining review

### 1. Make runnable examples easy to select

The examples table contains file and kind, while the tested examples page contains five short behavior fixtures. The language reference has 212 fenced blocks. Treat those as distinct levels of evidence.

- Add task, environment, dependencies and run command metadata to example sources. Generate a task index for a CLI, HTTP request, typed recovery, service injection, SQL and JSX. Mark support modules explicitly.
- Start with one self-contained Node example, one Bun server and one Vite page. Include an expected result and one failure to investigate. Link each to its language section.
- Accept when a clean checkout can follow each command with the stated tools. CI should verify expected output for runnable examples and label compile-only examples separately.

### 2. Connect errors to fixes and integrations to working code

At baseline, 10 of 21 guide, reference and project pages had no inline relative Markdown links to other local pages. This count excludes sidebar links, external links and same-page anchors. Prioritize task completion over increasing link counts.

- Pair CLI check output with a diagnostic explanation, a minimal repair and the command to verify it. Cross-link configuration and the agent workflow from that example.
- Expand the generated API page with a purpose and a tested import for each public entry point. Separate schema validation from JavaScript calls, checked callbacks, record utilities, test helpers, build plugins and runtime support. Mark compiler-managed imports explicitly.
- Accept when every export has an owner and purpose, and a reader can follow a failing check to a verified repair without navigating the repository tree.

### 3. Reduce drift in long guides and agent instructions

The language overview spans 1,638 lines and overlaps with the short syntax tour and generated reference. The agent pilot describes one session on 0.2.29. Keep its limits and version visible.

- Use the syntax tour for first exposure, the overview for worked problems and the generated reference for lookup. Add a task index before splitting any pages. Preserve old fragment URLs.
- Compare the feature map against the CLI catalog and package exports on release. Add executable checks for documentation snippets that exercise async refinements, input transformations and failure paths. Flag prose fragments explicitly.
- Add a small agent evaluation covering the choice between an imported type and a runtime validator. Record compiler version, allowed context and repair attempts. Require invalid inputs to fail and valid inputs to decode to the expected type.

### 4. Check navigation on real devices

Review the homepage and directory at 360, 768 and 1280 pixels in light and dark themes. Tab through every card, check focus visibility, confirm the header leaves titles visible, and test a mixed-case documentation URL. Verify external application links and starter setup instructions before every release.

## Release checklist

1. Edit canonical source files for generated pages. Run `npm run docs:generate` and inspect the generated diff.
2. Run the focused adapter and site release tests with one worker. Build the documentation and run `node scripts/check-site-links.mjs`.
3. Check that the release build pins raw source links in `llms.txt` and preserves external app links. After publishing, verify the live homepage, directory and both adapter guides.
