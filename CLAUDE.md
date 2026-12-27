# appfolio-mcp

## Passwords and secrets (1Password)

Master copy: `~/.claude/CLAUDE.md` on the Mac Studio, section "1Password: vaults and Environments". This block is a summary of it for sessions that can't read that file (cloud threads). If they differ, the master wins; fix this block.

- One 1Password account (metroplexhomebuyersllc). Never print, paste or commit a secret value. Never ask Bret for a password: generate it in 1Password.
- **Bret doesn't handle passwords; Claude drives.** Generate and save logins in 1Password yourself, and fill them with 1Password for Claude. Only when a password must go into a page and that fill can't work: on the Studio put it on the clipboard with `op read "op://<vault>/<item>/password" --no-newline | pbcopy` (never print it), have the page open in front in the Claude · Studio Chrome window, and tell Bret in one line to paste it.
- **Deprecated, never use or cite:** "Me an Claude", "MHB Dev Secrets" (now "MHB - Cloud Agents"), "Access Realty Dev Secrets", "Shared".
- **App env vars:** 1Password Environments **MHB**, **Access Realty**, **PPM**.
- **Logins and keys agents use:** vaults **MHB - Agents**, **Access Realty - Agents**, **PPM - Agents**, **Shared - Agents** (cross-company only). Cloud MHB threads read **MHB - Cloud Agents**.
- **Human/staff logins:** **MHB - Logins**, **Access Realty - Logins**, **PPM - Logins** (agents can't read these). Banking: **MHB - Banking**. **Employee** is Bret's personal vault: never put company or agent logins there.
- Vault names use " - " (hyphen), not " · ".

On the Studio (service account studio-agents, no prompts):
- Env vars: `mhb-env run -- <cmd>`, `ar-env run -- <cmd>`, `ppm-env run -- <cmd>` (also `get NAME`, `names`). Don't read `.env.local`: it's a 1Password mount that hangs when the app is locked.
- Read an item: `op read "op://PPM - Agents/<item>/<field>"`.
- New agent login: `op item create --category Login --vault "PPM - Agents" --title "<Site> - <who>" --url https://<site> username=<email> --generate-password='letters,digits,symbols,24' >/dev/null`. The password never appears on screen. Fill it into the site with 1Password for Claude (`request_credentials` / `autofill_credential`), never by typing a value read with `op`.

In a cloud thread: `op run --environment "$OP_ENVIRONMENT_ID" -- <cmd>` and `op read "op://MHB - Cloud Agents/<item>/<field>"` where the environment has a token (MHB, Access Realty). PPM cloud threads have no 1Password service account yet: send 1Password steps to a Studio thread.
