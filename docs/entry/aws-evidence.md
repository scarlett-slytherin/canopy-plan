# AWS Amplify build evidence

Local checks completed December 10, 2026.

| Check | Result |
| --- | --- |
| Official Windows AWS CLI MSI | Windows Authenticode status `Valid`. Signer `Amazon Web Services, Inc.` |
| MSI SHA-256 | `8c7623c4c1057950c304a96e23f692ae61818e9ddec38ee26d9b3adad95681ce` |
| Extracted CLI executable | `aws-cli/2.43.6 Python/3.14.10 Windows/11 exe/AMD64` |
| Gen 3 command | `aws amplifygen3 help` exited successfully with the Windows pager |
| AWS public skill catalog | `aws-amplify`, version `v3`. Confirmed with an unsigned metadata request to `us-east-1` |
| Project skill directory | `.agents/skills/aws-amplify`. All 99 files in the pinned upstream skill directory matched their Git blob hashes |

The CLI was extracted into a temporary administrative source image. This leaves the system installation and PATH alone. The skill was installed using AWS’s documented project-local source method and used to prepare the build and deployment settings. [Official Windows CLI download](https://awscli.amazonaws.com/AWSCLIV2.msi) · [Windows Installer source images](https://learn.microsoft.com/en-us/windows/win32/msi/administrative-installation) · [AWS skill installation methods](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/skills.html)

The CLI and skill checks above are local build evidence. The authenticated Amplify deployment, public URL, and a verification run against that URL are pending. The [deployment guide](../aws.md) records the skill commit and file digest, along with the commands for those checks.
