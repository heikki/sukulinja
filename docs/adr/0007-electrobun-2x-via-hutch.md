# Move to Electrobun 2.x, built by Hutch

The desktop app builds on Electrobun 2.x. Its build toolchain is Hutch, and its default runtime for the main process is Cottontail. Before, the `electrobun` dependency had a pin to exactly `1.16.0`. That pin is gone, and the bug that caused it is gone too.

## The pin was about decorators, and Cottontail fixes them

The Lit decorators `@customElement`, `@property` and `@state` are legacy TypeScript decorators. So `tsconfig.json` has `experimentalDecorators: true` together with `useDefineForClassFields: false`. Electrobun 1.18+ ships a Bun whose programmatic `Bun.build()` ignores that flag. It emits TC39 standard decorators instead ([oven-sh/bun#30477](https://github.com/oven-sh/bun/issues/30477)). This breaks those decorators at runtime. A move away from them would need `accessor` on each field. 1.16.0 was the last version whose bundler still obeyed the flag. The upstream fix never landed. Upstream closed the PR without a merge when the Rust migration deleted its Zig implementation. So the pin had no condition left that could end it.

Electrobun 2.x bundles through Cottontail, not through `Bun.build()`. Cottontail obeys `experimentalDecorators`: the built view bundle has `__legacyDecorateClassTS`, not `__decorateElement`. The Lit decorators work without a change, and the TC39 migration is not necessary.

## The main process stays Bun

`build.mainProcess` is `'bun'`, not the 2.x default `'cottontail'`. The server process is not portable JavaScript. It serves the client from `Bun.serve`, with the idle timeout at its maximum. So a quiet period in the middle of an import does not drop the progress stream. It also reads datasets through `bun:sqlite`. Electrobun packages its own pinned Bun for this. So the electrobun version sets the runtime, not the `bun` on `PATH`. electrobun 2.0.8 pins Bun 1.4.4 in `.hutch/devkit/api/shared/bun-version.ts`. A project cannot select a different version, because Electrobun refuses a `build.bunVersion`. So the installed app runs on Bun 1.4.4. `bun run dev`, the tests and CI run on the Bun version that CI pins, and that version can be newer. Look at that file after each electrobun upgrade. A move to Cottontail would mean a new check of the server and SQLite APIs against a different runtime. This app would get nothing from it. It can be a separate change if it is ever worth it.

## The SDK is no longer in node_modules

Hutch puts the SDK into a generated `.hutch/devkit/` sysroot. The npm `electrobun` package only starts the toolchain. Some consequences:

- `.hutch/` is generated, and git ignores it. `electrobun sync` makes it, and **typecheck needs it**. `postinstall` runs it on each `bun install`. Without it, the `electrobun/*` imports do not resolve, and `tsc` fails with TS7016.
- `tsconfig.json` maps `electrobun` and `electrobun/main` into the devkit through `paths`. It does not extend `.hutch/devkit/tsconfig.json`. That file sets its own `baseUrl`, and the `paths` block of a child replaces the parent block and does not merge with it. So an extend would move the `@/*` alias into `.hutch/devkit/` without notice.
- The 1.16.0 SDK shipped raw `.ts` files. They imported the untyped `three`, and they indexed the FFI pointers of Bun in ways that newer `@types/bun` rejects. So `tsc` reported errors from inside `node_modules`. The SDK move removes those errors. Nothing in this repo imports three.
- `hutch.config.ts` declares `packageManager: 'bun'`. Without it, the built-in resolver of Hutch would own the dependencies and write its own `hutch.lock`. It would ignore `bun.lock` completely.

## Bundler plugins are gone, and were not needed

Electrobun 2.x serializes the config while it loads it. So bundler plugins that are functions cannot cross that boundary. The inline `tsconfig-paths` plugin resolved the `@/*` alias at bundle time. It is now deleted. The bundler of Cottontail reads `paths` from `tsconfig.json` directly, which is what the plugin did by hand. Now there is one copy of the alias list, not two.

The plugin also started from `resolve('.')`, which would break in any case. Hutch evaluates the config from a temporary directory, not from the project root. So a base relative to the working directory resolves to nothing.

## Considered options

- **Stay on 1.16.0.** Rejected: the condition that could end the pin can no longer occur. So the toolchain would stay fixed forever, on an old Bun, and drift away from all other dependencies.
- **Take 2.x, but move the main process to Cottontail** (the 2.x default). Rejected for now: it gives a smaller runtime that this app does not need. In return, `Bun.serve` and `bun:sqlite` would need a new check against a different runtime. This is independent of the upgrade, and it can come later.
- **Move from legacy decorators to TC39 standard decorators.** This was the other way out of the `Bun.build()` bug, and a future Lit will want it in any case. Rejected as unnecessary: Cottontail obeys the legacy flag. So the upgrade removes the need fully, without a change of each field to `accessor`.
- **Extend `.hutch/devkit/tsconfig.json`**, as the upstream migration guide suggests. Rejected: it moves the path aliases into the generated sysroot, and the breakage gives no error.

## Consequences

- After `bun install`, a new clone is ready for typecheck, because `postinstall` runs the sync. The build scripts make `.hutch/` themselves. `bun dev` never needed it, because that plain server path never imports `electrobun/*`.
- The alias list is in exactly one place: `tsconfig.json`. A new alias is an edit of one line, and both the typechecker and the bundler use it.
- `electrobun.config.ts` must stay serializable. It must have no functions, and it must read nothing from the environment or the working directory. Values that need a calculation go in the build script.
