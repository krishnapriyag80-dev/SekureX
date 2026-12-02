$code = @'
using System;
using System.Diagnostics;
using System.IO;

namespace SekurexLauncher {
    public class Program {
        [STAThread]
        public static void Main() {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            
            // 1. Ensure Python relay is running
            try {
                ProcessStartInfo pyPsi = new ProcessStartInfo();
                pyPsi.FileName = "python";
                pyPsi.Arguments = "relay_server.py";
                pyPsi.WorkingDirectory = baseDir;
                pyPsi.WindowStyle = ProcessWindowStyle.Hidden;
                pyPsi.CreateNoWindow = true;
                pyPsi.UseShellExecute = false;
                Process.Start(pyPsi);
            } catch {}

            // 2. Launch unpacked Electron app
            string appExe = Path.Combine(baseDir, "frontend", "release", "win-unpacked", "Sekurex.exe");
            if (File.Exists(appExe)) {
                ProcessStartInfo appPsi = new ProcessStartInfo();
                appPsi.FileName = appExe;
                appPsi.WorkingDirectory = Path.GetDirectoryName(appExe);
                Process.Start(appPsi);
            }
        }
    }
}
'@

Add-Type -TypeDefinition $code -OutputAssembly "C:\Sekurex\SekureX.exe" -OutputType WindowsApplication
Write-Host "SekureX.exe compiled and placed in root successfully!"

