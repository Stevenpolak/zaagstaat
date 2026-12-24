# Old projects must keep opening

Zaagstaat is live and students reopen projects by code. Before every release,
run `npm test`. If a sample here fails, do not release.

`samples/` holds projects exactly as each version's own app and worker saved them.
The content is made up; there is no student data.

| Sample | Why it is here |
| --- | --- |
| `v1.0` | No project name, no cut lines. **Known: does not open since the validation added in v1.6.0.** |
| `v1.1.0`, `v1.4.0` | Project name and cut lines added |
| `v1.5.0`, `v1.6.1` | Strip-based cutting plan, only the active plan saved |
| `v1.6.2` | Both cutting plans saved, second one active |
| `v1.6.2-unfinished` | Empty rows, not calculated yet |
| `v1.6.2-limits` | Largest and smallest values v1.6.2 accepts. Fails if a limit is tightened. |

## Rules

- Never edit or remove a sample to make a test pass. Convert old data on loading.
- When the saved format or a limit changes, add a sample saved by the new version.
- Use invented data only.

## Adding a sample

Run the app and worker locally, save a made-up project, and copy the JSON returned
by `GET /project/<code>` to `samples/v<version>.json`. It is picked up automatically.
