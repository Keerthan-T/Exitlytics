# Exitlytics • 13A, 13B and 13C

This package follows Phase 12. It does not install 13D, change ports, deploy a site, introduce more analytics or enable Gmail. No new package dependencies. Keep the Phase 12 launcher and your existing .env files.

## Install from PowerShell

Stop the development servers. Extract the archive so Exitlytics_ABC is inside the root folder beside backend, frontend and dashboard. Open PowerShell in that root.

    node .\Exitlytics_ABC\install.cjs
    node .\Exitlytics_ABC\install.cjs --apply

The first command previews files. The installer checks the expected code fragments before writing and stops on a mismatch. It copies previous versions to a dated folder under your profile in Exitlytics-backups. Keep the printed path. The installed project works independently of the extracted package.

## 13A • Dashboard and landing page

- Consistent header buttons, typography, tab titles and Exitlytics SVG icon. Hard refresh if the old tab icon persists.
- Loading placeholder while the first account request runs. Animation respects reduced motion.
- Dismissible classification and reset feedback. Destructive actions still need confirmation. Existing price warnings stay beside the price status.
- Try a nonexistent ticker, then Show all trades. This clears the query, verdict and scope. Under 760 pixels, swipe horizontally inside the ledger. The stock column stays visible.
- Verify both charts, assessment and IPO history on your own portfolio. Existing analytics formulas and trade classification rules are unchanged.

## 13B • Local repository review

    npm run audit:repo

This is a preview. It lists candidate installer directories and potential credential paths without printing secret values. It scans tracked working files, including selected text files up to 2 MB, using a few signatures. It does not inspect historical commits, untracked files, every possible token or the GitHub server. Review findings locally. A finding returns exit code 1. Review tracked .env files even if they only contain local ports. Keep required public defaults in example files. Ignore rules do not untrack a file already in Git. If you confirm a private .env is tracked, preserve it locally and run git rm --cached -- path/to/.env for that exact path. Rotate exposed credentials with the provider. Review the staged change before committing.

Optional, after reviewing the preview and verifying your working app:

    npm run audit:repo -- --archive
    git status --short

Only previously known Import, Gmail, Notes and Polish installer folders are eligible. Expected file names and content must match the package manifest after line ending normalization, installed counterparts must exist and staged changes are skipped. Changed or unfamiliar packages stay in place. Archives move beside the project under Exitlytics-backups. The active application files remain in place. Git shows tracked archived files as deletions until you decide how to commit them. The tool never stages, commits, pushes, rewrites history or removes anything from GitHub. Avoid separately deleting the same directories through GitHub.

## 13C • Verification

    npm run check:abc
    npm run test:exits
    npm run check:build
    npm run dev

The first command uses the local account handler, ledger and market client with mock storage and simulated market responses. It checks session expiry, session scope, request origin, dashboard header, owner isolation, invalid orders, provider errors, duplicate imports, split fills and conflicting trades. No Atlas or Yahoo access is required. The stock calculation tests come from Phase 12. The last build command builds each React project in sequence, replacing generated build output. Check builds on the actual source before deployment.

Try an empty workbook or a plain text file renamed to .xlsx. The dashboard checks the file header before handing it to the existing parser. This is a quick format check, not comprehensive validation of workbook contents. A price refresh now times out after 90 seconds and keeps previous prices. If your internet connection is slow, retry.

## Rollback

Stop the servers. Review new-files.txt in the printed backup directory. Remove only the listed new files if you have not edited them, then copy the backed-up originals into their matching project paths. Restore any archived folders separately from the sibling Exitlytics-backups directory. Review git status before committing. No database migration is involved.

## Test scope

The package was exercised on the available earlier project files using a browser test build and mock services. No live user account, production build of your exact checkout, or real portfolio data was used.
