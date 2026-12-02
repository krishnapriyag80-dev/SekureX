$staging = "frontend/release/staging"
if (Test-Path $staging) { Remove-Item -Recurse -Force $staging }
New-Item -ItemType Directory -Path "$staging/dist" -Force | Out-Null
New-Item -ItemType Directory -Path "$staging/electron" -Force | Out-Null
Copy-Item -Path "frontend/dist/*" -Destination "$staging/dist" -Recurse -Force
Copy-Item -Path "frontend/electron/*" -Destination "$staging/electron" -Recurse -Force
Copy-Item -Path "frontend/package.json" -Destination "$staging/package.json" -Force
cmd /c "npx --prefix frontend asar pack frontend/release/staging frontend/release/win-unpacked/resources/app.asar"
Remove-Item -Recurse -Force $staging
Write-Host "app.asar packaged successfully!"

