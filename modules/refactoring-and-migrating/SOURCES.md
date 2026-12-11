# Sources: the Enzyme to React Testing Library explainer

`enzyme-to-rtl.html` is canned and illustrative. There is no recorded run: Airbnb's script is not
public. It follows the module's "Case Study: Test Migration" slide (wording and the prompt's sections)
and Airbnb's write-up, "Accelerating Large-Scale Test Migration with LLMs" (Charles Covey-Brandt,
1 April 2025, https://airbnb.tech/infrastructure/accelerating-large-scale-test-migration-with-llms/).

## What comes from the write-up

- One job per file, run "on hundreds of files concurrently".
- A state machine per file, "moving the file to the next state only after validation on the previous
  state passed": Enzyme refactor, Jest, lint, TypeScript, complete. Each check has its own fix step.
- Retries send "the validation errors and the most recent version of the file" to the model, up to a
  configurable limit, and most files passed "by 10 attempts". At the limit "the file fails this run".
- The prompt's sections (SIBLING TESTS, RTL EXAMPLES, IMPORTS, COMPONENT SOURCE, TEST TO MIGRATE).
- The `MIGRATION STATUS` comment, and `llm-bulk-migration --step=fix-jest --match=...`.
- 75% after four hours; sample, tune, sweep for four days to 97%; the rest by hand.

## Simplifications

- PayButton and its test are the module's example. The other file names are made up, and eight stand
  for 3,500. Six of the eight are complete after the first run, to match 75%.
- The script is pseudocode, with the three checks unrolled. "At most 10 tries" is a stand-in: the
  write-up says only "a configurable number of attempts".
- The calls to the model are shown in the agent-conversation style of the other pages, but each call is
  separate, with a fresh prompt, because that is how Airbnb's script worked.
- The first draft's mistake is invented, but it's the classic one in moving from Enzyme's `shallow()`
  to React Testing Library: `shallow()` never rendered `PayButtonLabel`, which reads from the Redux store,
  so the old test passed without a store. React Testing Library renders everything, so the draft's bare
  `render()` fails with react-redux's "could not find react-redux context value" error until it uses the
  project's `renderWithProviders`, which the sibling test in the prompt already shows. Not checked
  against a real run (the author's call, 11 Dec: no testing for this).
- The lint step is `eslint --fix` followed by a model fix if errors remain; the page shows it as one
  ESLint check with a fix loop, like the module's figure.
- The status comment is simplified to one word per step (the write-up's has Jest's counts and an
  `enzyme` key). The write-up doesn't say when it's written; the page's
  script writes it, all pending, straight after the rewrite, and updates it as each check passes.
  The page leaves it out of the prompts and the model's replies.
- The fix prompt's wording is made up; the write-up gives only what goes in it. The real prompts ran
  to 40,000 to 100,000 tokens with up to 50 related files; the page shows a few lines of each section.
- The page never abbreviates React Testing Library (the author's call, 11 Dec), so the prompt's `RTL EXAMPLES`
  section reads `REACT TESTING LIBRARY EXAMPLES`.
- The prompt's sections hold code, as in the module's template (`${siblingTestFilesSourceCode}`,
  `${reactTestingLibraryExamples}`, `${nearestImportSourceCode}`). The code in them is made up, and each
  file is labelled with a path comment, which is a guess at how the real prompt labelled them.

## After the first run: tuning

- The write-up says engineers picked 5 to 10 files with the same failure, tuned the prompt or the
  script, tried the change on that sample, then swept the rest, and that four days of this took them
  from 75% to 97%, with the rest done by hand. The page shows one imagined round of that.
- The failed files, their errors and the translation problem are invented. 875 is 25% of 3,500.
- `llm-bulk-migration --step=fix-jest --match=...` is from the write-up; its output is made up. That it
  finds the files to retry from their status comments is a guess the write-up supports but doesn't
  state.
- The fix prompt is shown as a template with placeholders, as in the module's template. The tweak
  (an instruction and a TRANSLATIONS section) is invented.
- The last slide still shows one of the eight rows failed, though 97% would round to none of eight.
