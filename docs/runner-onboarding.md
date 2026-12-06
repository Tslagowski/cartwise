# Cartwise browser checks and Pages tracking

Status — C1/C2 implemented in PRs #4/#5; merge, deployment and onboarding activation authorized on 2026-12-06. Implements the owner's requested first Project Runner trial using browser checks, private previews and basic Pages tracking. Runtime baseline is v0.10.2 at `b95ed3b`, including the latest Claude clothing-category and store-management changes.

Runner's companion specification is `Tslagowski/project-runner/docs/cartwise-onboarding.md`. R1/R2 in that document define public browser support and opt-in Pages observation. C1–C4 below are ready to be copied into implementation issues with their dependencies. These identifiers are planning references, not existing issue numbers.

## Intended result

The first small UI Task is implemented by Runner, published as a bot PR, checked in a browser with sample data, Cross-reviewed, merged automatically, and tracked through a successful Pages publication. The owner can inspect a private phone preview and follow the final live link.

Use the existing vanilla JavaScript app, IndexedDB behavior, offline npm tests, GitHub-hosted CI, GitHub Pages, and Cloudflare lookup Worker. Fixtures run on disposable browser profiles with synthetic data. The Wardrobe experiment retains its separate database and validation scope. Browser test setup exercises current features, including the new store controls.

## Dependencies and order

| Task | Purpose | Prerequisites |
|---|---|---|
| C1 | Deterministic fixture build and browser flows | Runner R1 interface agreed |
| C2 | Distinct deployment identities and a published commit endpoint | Existing Pages workflow |
| C3 | Activate public browser evidence and Pages observation | C1/C2 merged, Runner R1/R2 deployed |
| C4 | Add Wardrobe Preview navigation and prove the complete flow | C3 verified |

C1 and C2 can be implemented independently. The agent reviews setup code before merging it; the owner delegated this onboarding review and no further owner approval is required for merge, deployment or activation. C3 is the one-time activation task. C4 is the first feature Task to enter automatic delivery. File implementation issues without scheduling labels until their dependencies are fulfilled. Cross-repository blockers require explicit issue links and manual release into the queue if Runner cannot resolve them.

## C1 — Isolated fixture app and repeatable browser flows

Add `runner.browser.json`, `runner.browser.fixture.cjs`, a dependency-free Node static fixture builder/server if required, and a short local verification guide. The reviewed public adapter from R1 supplies its pinned browser runtime and trusted workflow. Reuse that runtime for WebKit core flows and Chromium screenshots. Keep the existing offline `npm test` command. A new browser package is unnecessary if the trusted runtime can execute every required assertion.

The build copies an allowlisted static app tree, supports `RUNNER_PREVIEW_BASE`, and works at an immutable nested preview path. It excludes `.git`, local exports and untracked personal files. The server binds only inside its isolated test container and supports the harness's configured port. Node tooling avoids relying on Python being installed in ordinary Runs.

Install deterministic sample records before application startup using a fresh browser context, with a fixed clock and synthetic image bytes. Fixtures must support both baseline and candidate app versions. Use current store fields such as `kind` and `onGroceries`, and seed legacy-shaped records only for a deliberate compatibility case. Sample photo fixtures remain local. Remote lookup calls are mocked with bounded synthetic responses, with zero live Worker, Microlink or shop calls. Fixture mutation persists within its own test context and resets between tests. Production builds keep their ordinary local data and offline behavior.

Cases for phone/desktop screenshots

- Groceries with usuals and an item in the cart.
- Wishlist with the new clothing categories and a populated item editor.
- Store management with grocery visibility controls.
- Wardrobe closet with owned and prospective pieces.
- Wardrobe outfit board with a partial outfit and two pieces in one category.

Core WebKit phone flows

- Navigate Groceries, Wishlist and Prices, and verify each rendered screen.
- Add a wish, edit it and reopen it, confirming its saved fields and category. Use a local photo or mocked lookup response.
- Open Settings → Stores and change grocery visibility on a synthetic store, confirming the chips reflect it and existing trips remain linked.
- In the Wardrobe preview, add a piece from a local synthetic image, save a partial outfit, reopen it after reload, and confirm the prospective label.

Acceptance

- Given a fresh fixture browser, each configured case renders deterministically in phone and desktop captures without loading owner data.
- Given a nested preview prefix, navigation, assets, local photos and Wardrobe work within that prefix. There is no service-worker registration in the fixture preview and no live external integration request.
- Given an owned or prospective sample piece, saving/reopening preserves its local image and outfit references inside the disposable context.
- Given 375, 390 and 430 CSS-pixel widths, the tested screens have no page-level horizontal overflow, and key actions remain reachable.
- Given a deliberately broken save interaction, the phone flow fails and automatic merging is blocked.
- Given the same current app without fixture mode, normal IndexedDB behavior and offline loading remain available and `npm test` passes offline.

Evidence must identify exact baseline/candidate commits, fixtures and results. Persist a synthetic pre-existing record across the tested actions to catch accidental replacement. Reuse focused existing Wardrobe tests and add only missing regression coverage.

## C2 — Distinct deployment identities and served commit

Give the Pages and lookup Worker jobs distinct stable names, such as `pages-deploy` and `lookup-worker-deploy`. Runner selects Pages by workflow file identity plus its exact check/job identity. Update matching documentation and diagnostics together.

Generate `version.json` inside the Pages artifact with the exact checked-out commit as `servedSha`. Generate it during packaging from the checked-out source. Its URL is `/cartwise/version.json` on the production origin. Cache-bypassing reads must obtain it through the service worker using network-first behavior, without presenting an older HTML fallback as a valid version response. A bounded stale response during Pages propagation remains pending or superseded according to the observed SHA.

The Pages publication still includes the current app, icons/vendor files and `experimental/wardrobe/`. Keep Worker deployment limited to its existing changed paths. Follow the existing cache/release version rules when runtime files change.

Acceptance

- Given a successful Pages deployment, `/cartwise/version.json` reports the exact artifact commit and the existing app plus Wardrobe route still load.
- Given a Worker-only result, its distinct job cannot satisfy Runner's Pages identity.
- Given a cached prior version, Runner's bounded version check identifies it as stale and retries or records uncertainty.
- Given normal app update and offline reload, the existing Cartwise and Wardrobe offline flows continue to work.
- Given no new code in the lookup Worker, its deployment trigger remains unchanged.

## C3 — Activate browser evidence and Pages observation

After R1/R2 ship, the agent prepares and reviews Cartwise's public browser setup through Runner without an owner approval pause. Inspect the minimal public tooling bundle and trusted caller diff, then merge the setup PR. The caller uses standard GitHub-hosted Ubuntu and the reviewed public adapter, with synthetic-only artifacts.

Confirm the existing preview gateway on Runner's distinct HTTPS origin. Reuse existing Tailscale/Runner sign-in and enable a missing Serve handler through supported setup. Any account or credential gap must identify the exact missing action and a recheck. The phone needs Tailscale connected for the private preview.

Explicitly select Pages observation for Cartwise, using `.github/workflows/pages.yml`, its exact Pages check identity, the Pages environment, and `https://tslagowski.github.io/cartwise/` as the live base. Check `/` and `/experimental/wardrobe/` relative to that base. Preserve the `/cartwise/` path when composing both URLs. Use the commit endpoint from C2 for current-version detail.

The selected mode records publication and reachability. Full production browser verification remains a separate status. Automatic rollback belongs to the later managed-production work.

Reconcile existing issue #2 using actual historical failures and later successful Pages/Worker runs. Preserve an unresolved actionable failure if any remains. Issue #3 still requires the owner's real-piece validation, even after synthetic browser checks pass.

Acceptance

- Given a passing same-repository PR, Runner shows current phone/desktop evidence and an authenticated preview serving its exact head. A fresh unauthorized browser cannot view the preview.
- Given a deliberately failing browser flow or a new commit after the capture, automatic merging is blocked until current checks pass. Restore the intentional failure before the trial.
- Given a successful Pages deployment for the trial merge SHA, Runner records its publication, workflow link and reachability, with production browser verification visibly unconfigured.
- Given the Worker succeeds while Pages fails, Runner reports the Pages failure and performs no automatic recovery.
- Given repeated syncs or a restart, publication results and setup status survive without duplicated notifications or setup PRs.

Record active settings, reviewed release/bundle identity, gateway status and verification links in the implementation issue. Do not save credentials in evidence.

## C4 — Add Wardrobe Preview entry and prove automatic delivery

Create a small Runner Task to add a clearly named `Wardrobe Preview` link in Cartwise's Settings, using the existing settings layout. Show its experimental/local/not-backed-up status alongside the entry. The link resolves to `experimental/wardrobe/` relative to Cartwise's app base and works under both GitHub Pages and the private preview prefix.

This exposes the existing prototype and retains its Closet/Outfits navigation, database isolation and owner-feedback boundary. Preserve draft-discard behavior when navigation leaves an edited form. Add the link to the existing fixture phone flow. Update cache/release versions in the usual way.

Acceptance

- Given Cartwise Settings, tapping Wardrobe Preview opens the prototype's Closet and Outfits screens with experimental storage status visible.
- Given existing synthetic Cartwise records, visiting and using the preview preserves those records.
- Given an edited draft, leaving it follows the existing discard confirmation behavior.
- Given the Task reaches review, current CI, Cross-review and browser evidence pass at its exact PR head, and Runner automatically merges it in the normal profile.
- Given the merge publishes, Runner links to the successful Pages workflow and records the live commit. The final URL opens the new entry on the owner's phone.

Record the issue, Run, bot PR, checks, review, preview, merge SHA and Pages publication. Record each intervention so the next Task removes avoidable friction.

Device check — open Wardrobe from Cartwise

1. Open the updated Cartwise app on the iPhone.
2. Open Settings.
3. Tap Wardrobe Preview.
4. Tap Outfits.

Expected result — the preview opens and Closet/Outfits are usable with experimental storage status visible. Record Safari or Home Screen mode, iPhone/iOS version, and Passed / Failed / Skip for now. The separate 5–10 real-piece Wardrobe exercise remains owner validation.

## Completion and future work

C4's recorded automated result plus the owner's phone result complete this onboarding trial. The owner then decides whether the workflow is smooth enough for further Tasks. Owner review is not a prerequisite for the agent to complete C1–C4; actual account/credential gaps and the phone/prototype feedback remain owner inputs. CI, Cross-review, exact-head evidence and trusted-setup verification remain required. Full production browser baselines, serialized Pages recovery, automatic rollback, general no-CI merging, and later Wardrobe features require their subsequent milestones.

## Local fixture verification

C1 implementation supplies a dependency-free fixture build and server. Use `RUNNER_BROWSER_FIXTURES=1 RUNNER_PREVIEW_BASE=/previews/local/ node scripts/browser-preview.mjs build`, then run `RUNNER_PREVIEW_BASE=/previews/local/ node scripts/browser-preview.mjs serve`. Open `http://127.0.0.1:4173/previews/local/`. Its synthetic Cartwise and Wardrobe databases are namespaced to that preview path. Production source files and databases are used only by the ordinary build.

The trusted Runner harness executes `runner.browser.fixture.cjs` using its pinned Playwright runtime. The four flows cover navigation, wish save/edit/reload, store visibility with preserved trip references, and photo/outfit save/reload. Five screenshot cases cover groceries, the wish editor, stores, closet, and the outfit board. All 64 npm tests pass locally, including exclusion of personal exports and photos from fixture artifacts. WebKit flows and Chromium phone captures passed locally at a nested preview path. The browser-only Docker harness also passed with external networking disabled, producing 20 phone/desktop before/after screenshots, four passing WebKit flows and 30 static assets. Both local snapshots used the candidate version and synthetic workflow identities. Live GitHub workflow evidence remains pending.

## GitHub tracking

[C1 #6](https://github.com/Tslagowski/cartwise/issues/6), [C2 #7](https://github.com/Tslagowski/cartwise/issues/7), [C3 #8](https://github.com/Tslagowski/cartwise/issues/8), [C4 #9](https://github.com/Tslagowski/cartwise/issues/9). Runner dependencies: [R1 #150](https://github.com/Tslagowski/project-runner/issues/150), [R2 #151](https://github.com/Tslagowski/project-runner/issues/151).
