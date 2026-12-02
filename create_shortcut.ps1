$wsh = New-Object -ComObject WScript.Shell
$shortcut = $wsh.CreateShortcut("C:\Sekurex\Open_SekureX_App.lnk")
$shortcut.TargetPath = "C:\Sekurex\frontend\release\win-unpacked\SekureX.exe"
$shortcut.WorkingDirectory = "C:\Sekurex\frontend\release\win-unpacked"
$shortcut.IconLocation = "C:\Sekurex\frontend\release\win-unpacked\SekureX.exe,0"
$shortcut.Save()
Write-Host "Created Open_SekureX_App.lnk successfully!"

