# Evidence

Actual results that show whether acceptance criteria were met. One folder for each phase: `phase-0/`, `phase-1/` and so on.

## Each phase folder contains

- `README.md`, with one entry for every criterion: result, command and link to the output
- Raw output that is small enough to read, such as test summaries and benchmark tables
- Screenshots, where appearance is what is being shown

## Every result states

- the exact commit tested
- the command, and how to repeat it
- the date and environment, with hardware for any timing
- the seed and data, labelled **synthetic** when generated
- whether it passed, failed or was not run

## Rules

- Save failures as well as successes. Do not replace an old result. Add the new one beside it.
- Never write a result from memory or estimate one.
- Leave out secrets, tokens and real people's data.
- Keep large files out of the repository. Commit a summary and the command that recreates them.

## Documentation check

`check_docs.py` checks links, headings, table layout, references to acceptance criteria and decision numbers. It needs only Python 3.

```bash
python3 docs/evidence/check_docs.py
```

The live demonstration has its own page: [release](release/README.md).
