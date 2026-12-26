# Test report

26 December 2026, on a Windows 11 developer machine with the services in Docker. Fictional data only.

| Check                                   | Command                                        | Result                                                                                                |
| --------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Formatting                              | `pnpm format:check`                            | Passed                                                                                                |
| Lint                                    | `pnpm lint`                                    | Passed, with one compiler notice in the web app that predates these phases                            |
| Type checks                             | `pnpm typecheck`                               | Passed                                                                                                |
| Unit tests                              | `pnpm test`                                    | Passed (API 150, UI 112, web 58, permissions 24, worker 16, validation 14, utilities 6, API client 4) |
| Integration tests                       | `pnpm test:integration`                        | 734 API and 1 worker passed, 1 skipped; affected files rerun after the last change                    |
| Browser tests                           | `pnpm test:e2e`                                | 340 passed on desktop and phone layouts; some tests are skipped by design on one layout               |
| Build                                   | `pnpm build`                                   | Passed                                                                                                |
| Migrations from empty, dump and restore | temporary databases                            | All 44 applied; restored copy had the same tables, migrations and triggers                            |
| Virus scanner                           | real ClamAV 1.4                                | Test signature reported, clean sample passed                                                          |
| Performance                             | `pnpm --filter @carenest/api test:performance` | See [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md)                                                    |
| Dependency audit                        | `pnpm audit --prod`                            | No known vulnerabilities, after version overrides in `pnpm-workspace.yaml`                            |

## Notes

- An earlier browser run had four failures. One was a real defect (the new settings panel
  overflowed a small phone screen), now fixed. Three were timeouts under load that passed alone and
  in the final run. Timeouts of this kind can recur on a busy machine.
- The integration suite ran before the last change (organization name, logo and default time zone,
  and removal of an unused currency field); the sign-in, configuration and care files were rerun.
- The CI workflows have **not** run on GitHub. No formal accessibility or security assessment has
  been made, and nothing was tried on physical phones.
