# AWS Amplify deployment

Canopy Plan runs in the visitor’s browser. Amplify Gen 3 serves the static files on its Basic plan. The application keeps drafts in browser storage and carries shared snapshots in URL fragments. It requires no backend, user account, secret, or AWS service besides Amplify. The estimated Amplify cost is **$0 per month** within Basic allowances. AWS pauses the affected service if it reaches an allowance. [AWS Amplify pricing](https://aws.amazon.com/amplify/pricing/)

## Build and preview

Run these commands from the repository root with Node.js 22.12 or later. The build copies `site/` to `dist/`, the output directory declared in `amplify.jsonc`.

```sh
node --test
node tools/build.mjs
```

The app serves `index.html` and its assets from the site root. Full-plan links and individual arrival links carry their data in browser URL fragments, so they use the same network path as the home page. Amplify needs no rewrite rules for those links.

Install or update [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html). Creating the app requires a signed-in AWS identity with access to a region where Amplify Gen 3 is available. The examples use Ohio. Check that the account is on the Basic plan.

```sh
aws amplifygen3 help
aws sts get-caller-identity
aws amplifygen3 app list --region us-east-2
```

Create the app once using the committed `amplify.jsonc`. If the name already belongs to a different app in your account, choose an available name and update the configuration before creating it. [AWS guide to working with coding agents](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html)

```sh
aws amplifygen3 create --name canopy-plan --region us-east-2
aws amplifygen3 deploy --env preview --region us-east-2
```

The `deploy` command runs the build in Amplify. To upload the local build, run `aws amplifygen3 deploy --prebuilt dist --env preview --region us-east-2`. You can also package a ZIP on Windows. This command runs tests, builds the project, and records the ZIP's SHA-256 digest.

```powershell
$canopyZip = Join-Path $env:TEMP 'canopy-plan-amplify.zip'
pwsh -File tools/package.ps1 -OutputPath $canopyZip
```

Provide the ZIP to `--prebuilt` in place of `dist`. Use the `Visit` URL from the successful deployment. Open it in an incognito browser window, run the rain sample, open a shared plan and an arrival slip on a phone, and check CSV export. Verify the production URL with the same steps before putting it in the submission. [Amplify configuration file](https://docs.aws.amazon.com/amplify/latest/userguide/build-settings-configuration.html) · [Amplify deploy command](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/deploy.html)

## Amplify skill evidence

On December 10, 2026, this project installed the official AWS Agent Toolkit `aws-amplify` Gen 3 skill in `.agents/skills/aws-amplify` from the pinned AWS repository. All 99 files in the upstream skill directory were individually matched to their Git blob hashes before installation. The skill informed the static output configuration, the separation of `site/` from the generated `dist/`, fragment-only links, and the preview deployment procedure. [Pinned AWS Agent Toolkit skill](https://github.com/aws/agent-toolkit-for-aws/tree/afd964a30cb729bb3a67a44f47b3b59f2f859324/plugins/aws-core/skills/aws-amplify) · [AWS instructions for installing skills locally](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/skills.html)

| Verification item | Value |
| --- | --- |
| Upstream Git commit | `afd964a30cb729bb3a67a44f47b3b59f2f859324` |
| Amplify skill Git subtree | `9983d2a68de5143a074d9555d51ea935c6c99b73` |
| `SKILL.md` SHA-256 | `38837c007b7da897c8f87b6e5fddc9a0ae2149aeace2c375c3843be6e60ed1cd` |

The local installation lives outside the app build and public source. The `aws agent-toolkit add-skill` command is a separate installation method that writes to the agent’s global configuration. If you choose that method, retain the output of `aws agent-toolkit list-installed-skills --agent codex` as additional entry evidence. After deployment, retain the successful deploy output and the verified public URL. [AWS CLI skill installation scope](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/aws-cli.html)

The [local evidence record](entry/aws-evidence.md) includes the signed Windows CLI package, extracted CLI version, and public AWS catalog confirmation for the Amplify skill.

## Submission requirements

- Use January 16, 2027 at 15:59 Beijing time as the deadline. That is the event page’s January 15 at 11:59 p.m. PST. The rules text gives a later closing date.
- Keep the Basic-plan Amplify URL accessible during judging. Publish the project source, README, and MIT license to a public GitHub repository. Tag the entry `#workplace-efficiency`.
- Record a demo under three minutes and say “AWS Amplify your Ideas Competition” in the audio. Start the description with `#AWSAmplifyCompetition` and make the video public on YouTube, Vimeo, Facebook Video, or Youku.
- Publish at least 500 words on AWS Builder Center about the problem, the build, an insight, a resource for other builders, lessons and future changes, and running cost. Include the category tag and links to the public app, repository, and demo.

[AWS Amplify Your Ideas rules](https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules)
