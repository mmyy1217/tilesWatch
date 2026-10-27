# tilesWatch development

- Keep the skill portable: no personal paths, mandatory host APIs, device runtime, or hidden network dependency in generated pages.
- Treat source code as data. Pin source references to a commit; separate exact excerpts, equivalent models, and teaching simplifications.
- Change the semantic model before changing the view when behavior changes. Validate against an independent reference or meaningful invariants, not only screenshots or self-comparisons.
- Prefer compact, explicit interactions. Preserve stable source reading; hover may provide a small hint but should not replace the code panel.
- Edit maintained source files, not generated `dist/` pages. Keep bundled examples and references inside the skill folder so installation is self-contained.
- Run the model tests, Python builder tests, and relevant browser scenarios. Report checks that could not run; never imply device correctness or measured performance from browser tests.
- Preserve third-party attribution. Do not select or change the project's overall license without the maintainer's choice.
- A local implementation request does not authorize publishing, pushing, or creating/reopening a pull request.
