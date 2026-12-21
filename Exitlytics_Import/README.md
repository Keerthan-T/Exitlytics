# Exitlytics import window

Install over the Portfolios edition. The installer only updates five dashboard files.
Stop dashboard with Ctrl+C. Extract so Exitlytics_Import sits beside dashboard.
In PowerShell at the original project root run

    node .\Exitlytics_Import\install.cjs --apply
    cd .\dashboard
    npm start

Omit --apply for a preview. The installer saves replaced files in the printed
backup directory under %USERPROFILE%\Exitlytics-backups. Restore by copying
its dashboard folder over the original with the dashboard stopped.

Groww imports reuse matching saved market quotes. Use Refresh Prices for
updated Yahoo Finance closes. Missing quotes stay unavailable. Separate
CSV imports and the sample demo remain available. No database changes.
