using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

namespace StoryAliveSetup;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Length > 0 && args[0].Equals("--launch", StringComparison.OrdinalIgnoreCase))
        {
            LaunchInstalledApp();
            return;
        }
        Application.Run(new SetupForm());
    }

    private static void LaunchInstalledApp()
    {
        var appRoot = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        var nodePath = Path.Combine(appRoot, "runtime", "node.exe");
        var serverPath = Path.Combine(appRoot, "server.ts");
        var tsxPath = Path.Combine(appRoot, "node_modules", "tsx", "dist", "cli.mjs");
        var distPath = Path.Combine(appRoot, "dist");
        var dataRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StoryAliveStudio");
        var port = "3001";
        var address = $"http://127.0.0.1:{port}/";

        try
        {
            if (!File.Exists(nodePath) || !File.Exists(serverPath) || !File.Exists(tsxPath) || !File.Exists(Path.Combine(distPath, "index.html")))
                throw new InvalidOperationException("A telepített alkalmazás hiányos. Futtasd újra a telepítőt a kiválasztott projektmappára.");

            Directory.CreateDirectory(dataRoot);
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(1) };
            if (!IsHealthy(client, address))
            {
                var startInfo = new ProcessStartInfo(nodePath)
                {
                    WorkingDirectory = appRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                startInfo.ArgumentList.Add(tsxPath);
                startInfo.ArgumentList.Add(serverPath);
                startInfo.Environment["NODE_ENV"] = "production";
                startInfo.Environment["HOST"] = "127.0.0.1";
                startInfo.Environment["PORT"] = port;
                startInfo.Environment["STORYALIVE_ROOT_DIR"] = appRoot;
                startInfo.Environment["STORYALIVE_DIST_DIR"] = distPath;
                startInfo.Environment["STORYALIVE_DATA_DIR"] = dataRoot;

                var logPath = Path.Combine(dataRoot, "server.log");
                var logLock = new object();
                void WriteLog(string? line)
                {
                    if (string.IsNullOrWhiteSpace(line)) return;
                    lock (logLock) File.AppendAllText(logPath, $"{DateTimeOffset.Now:u} {line}{Environment.NewLine}");
                }

                var process = new Process { StartInfo = startInfo, EnableRaisingEvents = true };
                process.OutputDataReceived += (_, eventArgs) => WriteLog(eventArgs.Data);
                process.ErrorDataReceived += (_, eventArgs) => WriteLog(eventArgs.Data);
                if (!process.Start()) throw new InvalidOperationException("A StoryAlive helyi kiszolgálója nem indult el.");
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                File.WriteAllText(Path.Combine(dataRoot, "server.pid"), process.Id.ToString());

                var ready = false;
                for (var attempt = 0; attempt < 40; attempt++)
                {
                    if (process.HasExited) break;
                    if (IsHealthy(client, address)) { ready = true; break; }
                    Thread.Sleep(500);
                }
                if (!ready)
                {
                    var details = File.Exists(logPath) ? File.ReadAllText(logPath) : "";
                    throw new InvalidOperationException("A helyi StoryAlive szerver nem állt készen 20 másodpercen belül.\n\n" + details);
                }
            }

            Process.Start(new ProcessStartInfo(address) { UseShellExecute = true });
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "StoryAlive indítási hiba", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static bool IsHealthy(HttpClient client, string address)
    {
        try
        {
            using var response = client.GetAsync(new Uri(new Uri(address), "api/desktop-health")).GetAwaiter().GetResult();
            return response.StatusCode == HttpStatusCode.OK;
        }
        catch (HttpRequestException) { return false; }
        catch (TaskCanceledException) { return false; }
    }
}

internal sealed class SetupForm : Form
{
    private readonly TextBox _source = new();
    private readonly TextBox _destination = new();
    private readonly TextBox _log = new();
    private readonly Button _install = new();

    public SetupForm()
    {
        Text = "StoryAlive Studio telepítő készítő";
        Width = 820;
        Height = 570;
        MinimumSize = new System.Drawing.Size(720, 500);
        StartPosition = FormStartPosition.CenterScreen;

        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(18), ColumnCount = 3, RowCount = 7 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 155));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 58));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 52));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        Controls.Add(layout);

        var intro = new Label
        {
            Text = "Válaszd ki a StoryAlive forrásmappáját. A telepítő ellenőrzi és elkészíti az offline használatra csomagolt Windows-változatot.",
            Dock = DockStyle.Fill,
            AutoSize = false,
            TextAlign = System.Drawing.ContentAlignment.MiddleLeft
        };
        layout.Controls.Add(intro, 0, 0);
        layout.SetColumnSpan(intro, 3);

        _source.Dock = DockStyle.Fill;
        _source.Text = Environment.CurrentDirectory;
        layout.Controls.Add(new Label { Text = "Projekt munkakönyvtár", Dock = DockStyle.Fill, TextAlign = System.Drawing.ContentAlignment.MiddleLeft }, 0, 1);
        layout.Controls.Add(_source, 1, 1);
        var sourceBrowse = new Button { Text = "Tallózás…", Dock = DockStyle.Fill };
        sourceBrowse.Click += (_, _) => BrowseForFolder(_source, "Válaszd ki a StoryAlive projekt gyökérmappáját");
        layout.Controls.Add(sourceBrowse, 2, 1);

        _destination.Dock = DockStyle.Fill;
        _destination.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "StoryAliveStudio");
        layout.Controls.Add(new Label { Text = "Telepítési mappa", Dock = DockStyle.Fill, TextAlign = System.Drawing.ContentAlignment.MiddleLeft }, 0, 2);
        layout.Controls.Add(_destination, 1, 2);
        var destinationBrowse = new Button { Text = "Tallózás…", Dock = DockStyle.Fill };
        destinationBrowse.Click += (_, _) => BrowseForFolder(_destination, "Válaszd ki az alkalmazás telepítési helyét");
        layout.Controls.Add(destinationBrowse, 2, 2);

        var offlineNote = new Label
        {
            Text = "A futtatókörnyezet és a függőségek a telepített példányba kerülnek. A projektadatokat és beállításokat a telepítő külön, a felhasználói profil alatt tárolja. AI szolgáltatás nélkül a helyi írás, szerkesztés és a beépített funkciók használhatók; online modellekhez internet és API-kulcs kell.",
            Dock = DockStyle.Fill,
            AutoSize = false,
            ForeColor = System.Drawing.Color.DarkSlateGray
        };
        layout.Controls.Add(offlineNote, 0, 3);
        layout.SetColumnSpan(offlineNote, 3);

        _install.Text = "Ellenőrzés és telepítés";
        _install.Dock = DockStyle.Right;
        _install.AutoSize = true;
        _install.Click += async (_, _) => await InstallAsync();
        layout.Controls.Add(_install, 0, 4);
        layout.SetColumnSpan(_install, 3);

        _log.Multiline = true;
        _log.ReadOnly = true;
        _log.ScrollBars = ScrollBars.Vertical;
        _log.Dock = DockStyle.Fill;
        _log.Font = new System.Drawing.Font("Consolas", 9);
        layout.Controls.Add(_log, 0, 5);
        layout.SetColumnSpan(_log, 3);

        var footer = new Label
        {
            Text = "A telepítés nem törli a forrásmappát. Az asztali parancsikon a localhoston futó, különálló példányt indítja.",
            Dock = DockStyle.Fill,
            TextAlign = System.Drawing.ContentAlignment.MiddleLeft
        };
        layout.Controls.Add(footer, 0, 6);
        layout.SetColumnSpan(footer, 3);
    }

    private void BrowseForFolder(TextBox target, string title)
    {
        using var dialog = new FolderBrowserDialog { Description = title, UseDescriptionForTitle = true };
        if (Directory.Exists(target.Text)) dialog.SelectedPath = target.Text;
        if (dialog.ShowDialog(this) == DialogResult.OK) target.Text = dialog.SelectedPath;
    }

    private async Task InstallAsync()
    {
        var source = Path.GetFullPath(_source.Text.Trim());
        var destination = Path.GetFullPath(_destination.Text.Trim());
        if (!Directory.Exists(source) || !File.Exists(Path.Combine(source, "package.json")) || !File.Exists(Path.Combine(source, "server.ts")))
        {
            MessageBox.Show(this, "A kiválasztott mappában nem található a StoryAlive projekt (package.json és server.ts szükséges).", "Nem érvényes projektmappa", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }
        if (IsSameOrChild(destination, source) || IsSameOrChild(source, destination))
        {
            MessageBox.Show(this, "A telepítési mappa nem fedheti át a forrásprojekt mappáját. Válassz külön telepítési útvonalat.", "Nem biztonságos telepítési hely", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }
        if (Directory.Exists(destination) && Directory.EnumerateFileSystemEntries(destination).Any()
            && MessageBox.Show(this, "A telepítési mappa már tartalmaz fájlokat. A programfájlok frissülnek, a többi fájl megmarad. Folytatod?", "Telepítés megerősítése", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            return;

        _install.Enabled = false;
        _log.Clear();
        var progress = new Progress<string>(message => _log.AppendText(message + Environment.NewLine));
        try
        {
            await Task.Run(() => BuildAndInstall(source, destination, progress));
            AppendLog("Kész. Az asztali StoryAlive Studio parancsikon létrejött.");
            MessageBox.Show(this, "A StoryAlive Studio telepítése elkészült. Az asztali parancsikonról indítható.", "Telepítés kész", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception error)
        {
            AppendLog("HIBA: " + error.Message);
            MessageBox.Show(this, error.Message, "A telepítés nem sikerült", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            _install.Enabled = true;
        }
    }

    private static void BuildAndInstall(string source, string destination, IProgress<string> progress)
    {
        progress.Report("1/4 — Node.js ellenőrzése…");
        var nodeExe = FindNodeExecutable(progress);
        if (!File.Exists(nodeExe)) throw new InvalidOperationException("A Node.js futtatókörnyezet nem található. Telepítsd a Node.js LTS-t, majd futtasd újra a telepítőt.");

        progress.Report("2/4 — A projekt elkülönített telepítési példányának másolása…");
        Directory.CreateDirectory(destination);
        CopyProjectFiles(source, destination, progress);

        var python = FindPythonExecutable(progress);
        if (string.IsNullOrEmpty(python)) throw new InvalidOperationException("A buildhez Python 3 szükséges. Telepítsd a Python 3-at, add a PATH-hoz, majd indítsd újra a telepítőt.");
        var shimDirectory = Path.Combine(Path.GetTempPath(), "StoryAliveSetup", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(shimDirectory);
        try
        {
            File.WriteAllText(Path.Combine(shimDirectory, "python3.cmd"), "@echo off\r\n\"" + python + "\" %*\r\n", new UTF8Encoding(false));
            var tsx = Path.Combine(destination, "node_modules", "tsx", "dist", "cli.mjs");
            if (!File.Exists(tsx))
                RunNpmCommand(destination, ["ci", "--prefer-offline", "--no-audit", "--no-fund"], progress, "Függőségek telepítése", shimDirectory);
            if (!File.Exists(tsx)) throw new InvalidOperationException("A projekt függőségei hiányoznak. Telepítsd a Node.js-t, és ellenőrizd az internetkapcsolatot vagy az npm gyorsítótárat, majd próbáld újra.");

            progress.Report("3/4 — Offline app-felület összeállítása…");
            RunNpmCommand(destination, ["run", "build"], progress, "Alkalmazás build", shimDirectory);
        }
        finally
        {
            if (Directory.Exists(shimDirectory)) Directory.Delete(shimDirectory, true);
        }
        if (!File.Exists(Path.Combine(destination, "dist", "index.html"))) throw new InvalidOperationException("A build nem készítette el a dist/index.html fájlt.");

        progress.Report("4/4 — Indító és asztali parancsikon létrehozása…");
        var runtime = Path.Combine(destination, "runtime");
        Directory.CreateDirectory(runtime);
        File.Copy(nodeExe, Path.Combine(runtime, "node.exe"), true);

        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StoryAliveStudio");
        Directory.CreateDirectory(Path.Combine(data, "config", "projects"));
        var configPath = Path.Combine(data, "config", "ai_config.json");
        if (!File.Exists(configPath)) File.WriteAllText(configPath, "{}", new UTF8Encoding(false));
        var shortcutPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "StoryAlive Studio.lnk");
        var installedLauncher = Path.Combine(destination, "StoryAliveSetup.exe");
        File.Copy(Environment.ProcessPath ?? Application.ExecutablePath, installedLauncher, true);
        CreateShortcut(shortcutPath, installedLauncher, destination);

        progress.Report("Telepítés befejezve.");
    }

    private static string FindNodeExecutable(IProgress<string> progress)
    {
        try
        {
            var info = new ProcessStartInfo("where.exe", "node") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true };
            using var process = Process.Start(info) ?? throw new InvalidOperationException("A where.exe nem indítható.");
            var output = process.StandardOutput.ReadToEnd();
            process.WaitForExit(5000);
            foreach (var candidate in output.Split(["\r\n", "\n"], StringSplitOptions.RemoveEmptyEntries))
            {
                var path = candidate.Trim();
                if (Path.GetFileName(path).Equals("node.exe", StringComparison.OrdinalIgnoreCase) && File.Exists(path)) return path;
            }
        }
        catch (Exception error) { progress.Report("Node.js keresési hiba: " + error.Message); }
        return "";
    }

    private static string FindPythonExecutable(IProgress<string> progress)
    {
        foreach (var command in new[] { "python3", "python" })
        {
            try
            {
                var info = new ProcessStartInfo("where.exe", command) { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true };
                using var process = Process.Start(info);
                if (process is null) continue;
                var output = process.StandardOutput.ReadToEnd();
                process.WaitForExit(5000);
                var executable = output.Split(["\r\n", "\n"], StringSplitOptions.RemoveEmptyEntries)
                    .Select(path => path.Trim())
                    .FirstOrDefault(path => File.Exists(path) && Path.GetFileName(path).Equals(command + ".exe", StringComparison.OrdinalIgnoreCase));
                if (executable is not null) return executable;
            }
            catch (Exception error) { progress.Report($"Python keresési hiba ({command}): {error.Message}"); }
        }
        progress.Report("Python nem található: a build Python 3-at igényel.");
        return "";
    }

    private static void RunNpmCommand(string workingDirectory, string[] arguments, IProgress<string> progress, string label, string shimDirectory)
    {
        var commandArguments = new[] { "/c", "npm.cmd" }.Concat(arguments).ToArray();
        RunCommand(workingDirectory, "cmd.exe", commandArguments, progress, label, shimDirectory);
    }

    private static void RunCommand(string workingDirectory, string fileName, string[] arguments, IProgress<string> progress, string label, string? prependPath = null)
    {
        progress.Report($"  {label}…");
        var startInfo = new ProcessStartInfo(fileName)
        {
            WorkingDirectory = workingDirectory,
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true
        };
        if (!string.IsNullOrEmpty(prependPath))
        {
            var existingPath = startInfo.Environment["PATH"] ?? "";
            startInfo.Environment["PATH"] = prependPath + Path.PathSeparator + existingPath;
        }
        foreach (var argument in arguments) startInfo.ArgumentList.Add(argument);
        using var process = Process.Start(startInfo) ?? throw new InvalidOperationException($"Nem sikerült elindítani: {fileName}.");
        var output = new StringBuilder();
        process.OutputDataReceived += (_, eventArgs) => { if (!string.IsNullOrWhiteSpace(eventArgs.Data)) { output.AppendLine(eventArgs.Data); progress.Report(eventArgs.Data); } };
        process.ErrorDataReceived += (_, eventArgs) => { if (!string.IsNullOrWhiteSpace(eventArgs.Data)) { output.AppendLine(eventArgs.Data); progress.Report(eventArgs.Data); } };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        process.WaitForExit();
        if (process.ExitCode != 0)
        {
            var details = output.ToString();
            throw new InvalidOperationException($"{label} sikertelen (exit code {process.ExitCode}).\n{details}");
        }
    }

    private static void CopyProjectFiles(string source, string destination, IProgress<string> progress)
    {
        var excludedDirectories = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { ".git", ".vs", "node_modules", "dist", "config", "x64", "bin", "obj", "installer-output", ".assets_prev", "tool-results" };
        var fileCount = 0;
        void CopyDirectory(string from, string to, bool applyProjectExclusions)
        {
            Directory.CreateDirectory(to);
            foreach (var directory in Directory.EnumerateDirectories(from))
            {
                var name = Path.GetFileName(directory);
                if (applyProjectExclusions && (excludedDirectories.Contains(name)
                    || name.StartsWith("backup_", StringComparison.OrdinalIgnoreCase)
                    || name.StartsWith("backup-", StringComparison.OrdinalIgnoreCase))) continue;
                CopyDirectory(directory, Path.Combine(to, name), applyProjectExclusions);
            }
            foreach (var file in Directory.EnumerateFiles(from))
            {
                var name = Path.GetFileName(file);
                var extension = Path.GetExtension(file);
                // 2026-12-17: mentés/backup és kulcsfájl sem kerülhet a
                // telepítőbe, még ha a projektmappában fekszik is.
                if (applyProjectExclusions && (name.Equals(".env", StringComparison.OrdinalIgnoreCase)
                    || name.StartsWith(".env.", StringComparison.OrdinalIgnoreCase)
                    || name.StartsWith("ai_config", StringComparison.OrdinalIgnoreCase)
                    || name.StartsWith("credentials", StringComparison.OrdinalIgnoreCase)
                    || (name.IndexOf("backup", StringComparison.OrdinalIgnoreCase) >= 0
                        && (extension.Equals(".json", StringComparison.OrdinalIgnoreCase)
                            || extension.Equals(".zip", StringComparison.OrdinalIgnoreCase)
                            || extension.Equals(".txt", StringComparison.OrdinalIgnoreCase)))
                    || extension.Equals(".pem", StringComparison.OrdinalIgnoreCase)
                    || extension.Equals(".key", StringComparison.OrdinalIgnoreCase)
                    || extension.Equals(".log", StringComparison.OrdinalIgnoreCase)
                    || extension.Equals(".user", StringComparison.OrdinalIgnoreCase)
                    || extension.Equals(".story", StringComparison.OrdinalIgnoreCase))) continue;
                File.Copy(file, Path.Combine(to, name), true);
                fileCount++;
                if (fileCount % 1000 == 0) progress.Report($"  {fileCount} fájl másolva…");
            }
        }
        CopyDirectory(source, destination, true);
        var sourceModules = Path.Combine(source, "node_modules");
        if (Directory.Exists(sourceModules)) CopyDirectory(sourceModules, Path.Combine(destination, "node_modules"), false);
        var sourceDist = Path.Combine(source, "dist");
        if (Directory.Exists(sourceDist)) CopyDirectory(sourceDist, Path.Combine(destination, "dist"), false);
        progress.Report($"  {fileCount} projekt- és függőségfájl másolva.");
    }

    private static bool IsSameOrChild(string candidate, string parent)
    {
        var fullCandidate = Path.GetFullPath(candidate).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var fullParent = Path.GetFullPath(parent).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        return fullCandidate.StartsWith(fullParent, StringComparison.OrdinalIgnoreCase)
            || string.Equals(fullCandidate, fullParent, StringComparison.OrdinalIgnoreCase);
    }

    private static void CreateShortcut(string shortcutPath, string target, string workingDirectory)
    {
        var shellType = Type.GetTypeFromProgID("WScript.Shell") ?? throw new InvalidOperationException("Windows Script Host nem érhető el, ezért az asztali parancsikon nem hozható létre.");
        object? shell = null;
        object? shortcut = null;
        try
        {
            shell = Activator.CreateInstance(shellType) ?? throw new InvalidOperationException("A Windows parancsikon-szolgáltatás nem indítható.");
            dynamic shellObject = shell;
            shortcut = shellObject.CreateShortcut(shortcutPath);
            dynamic shortcutObject = shortcut;
            shortcutObject.TargetPath = target;
            shortcutObject.Arguments = "--launch";
            shortcutObject.WorkingDirectory = workingDirectory;
            shortcutObject.Description = "StoryAlive Studio — helyi, offline-képes alkalmazás";
            shortcutObject.IconLocation = target + ",0";
            shortcutObject.Save();
        }
        finally
        {
            if (shortcut is not null && Marshal.IsComObject(shortcut)) Marshal.FinalReleaseComObject(shortcut);
            if (shell is not null && Marshal.IsComObject(shell)) Marshal.FinalReleaseComObject(shell);
        }
    }

    private void AppendLog(string message)
    {
        if (InvokeRequired) { BeginInvoke(new Action(() => AppendLog(message))); return; }
        _log.AppendText(message + Environment.NewLine);
    }
}
