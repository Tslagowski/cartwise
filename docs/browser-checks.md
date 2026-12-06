# Browser checks

This setup remains pending until a trusted CI receipt proves isolated fixtures, before/after phone and desktop screenshots, WebKit phone flows, private preview access and the exact served PR commit.

1. Review runner.browser.json. Its commands execute only inside disposable secret-free containers. Build an isolated fixture app when RUNNER_BROWSER_FIXTURES=1 and support RUNNER_PREVIEW_BASE as the deployment prefix.
2. Implement runner.browser.fixture.cjs. Export setup({page,fixture}), ready({page,caseId,fixture}) and flows keyed by every corePhoneFlows ID. Flows receive the trusted image's page, expect and prefixed origin. Use real state assertions and interactions. Never import another Playwright Test runtime. The starter intentionally fails until adapted.
3. Merge this setup PR. Existing CI is preserved. Caller workflows must remain identical to the reviewed runner templates; changing them requires a reviewed setup update.
   For private Runner tooling, store RUNNER_BROWSER_TOOLS_TOKEN (Contents: Read-only for only Tslagowski/project-runner) in this Project's default-branch-only runner-browser-tools environment. Generated callers explicitly forward its name; never use secrets: inherit. Cloud publication also needs that tooling token in runner-preview-publication. No token value belongs in this file or a Project container.
4. For cloud mode, create the private preview service and Cloudflare Access policies. Set Actions variable RUNNER_PREVIEW_ORIGIN. Store RUNNER_PREVIEW_PUBLISH_TOKEN, RUNNER_PREVIEW_ACCESS_CLIENT_ID and RUNNER_PREVIEW_ACCESS_CLIENT_SECRET only in environment runner-preview-publication, restricted to the default branch. Never put publication/deployment credentials in repository-level secrets. Deployment credentials stay in trusted CI, never the Mac or a Run. Tailnet mode uses the runner's separate private preview adapter.
Public same-owner Projects use the reviewed vendored tooling bundle on GitHub-hosted Ubuntu with tailnet previews. Actions artifacts contain sample data and are publicly visible. Existing private Projects keep their reusable workflows.

5. Open a same-repository UI PR. Missing access, fixtures, secrets or evidence remains Needs me. A green generic CI check or this setup PR alone does not establish browser evidence.

Full adapter contract: https://github.com/Tslagowski/project-runner/blob/main/docs/browser-ci.md
