# Working in this repository

## Documentation is part of every change

This repository's developer documentation is `README.md` and `docs/`. It follows the iLab
documentation standard (kept in the iLab maintenance toolkit). Start from the
README and the relevant `docs/` file to understand an area before changing it, but the
**source code is the evidence** of what the application actually does: confirm in the code
anything your change depends on.

**When you change behavior, update the docs in the same branch, before the PR is opened.**
A change is significant (docs required) if it:

- changes a calculation, data mapping, unit, rounding or display format;
- adds, removes or renames a data column, data source, route, URL/share parameter,
  persisted key (sessionStorage/localStorage), environment variable, analytics event or
  external service;
- changes what is stored in state, when it is reset, or what a route does on entry;
- adds a place that must be edited together with another (a duplicated list, preset or mapping);
- changes build, deploy, Node version or verification steps.

Styling, copy edits and refactors with no behavior change need no doc update, unless a doc
names the thing you changed.

**How to update:**

1. Edit the section that describes the area; don't append a changelog. Keep the prose
   explaining logic, not just names.
2. If you changed a calculation, recompute the affected worked example by running the code,
   and update the figures and their data date.
3. If you added a coordinated edit or an invariant, add it to the relevant task list.
4. Label anything you didn't verify **Inferred:** and anything you don't know **Unknown:**.
   Never invent rationale; cite the issue, commit or developer when you give one.
5. Record the source revision you verified against (the commit you read), or
   "updated in PR #N". Don't try to reference the commit that contains the doc edit itself.
   Later commits that don't touch the documented behavior don't make the docs stale.
6. Don't fix unrelated bugs in a docs update; list them in the PR description.

**PR description:** include a "Documentation" line: the docs updated, or "No doc change
needed: <reason>".

If the docs and the code disagree and you didn't cause it, classify it:

- **Documentation error** — the code's behavior is clearly intended (consistent with
  comments, commits, issues or the rest of the design) and the doc is simply wrong:
  correct the doc within your task's scope, verify the correction in the code, and mention
  it in the PR description. No developer input needed.
- **Implementation defect** — the code contradicts clearly intended behavior: don't fix it
  outside your approved scope; report it with evidence.
- **Unclear intended behavior** — you can't tell which is right: leave both, and ask
  (grouped with your other questions).
