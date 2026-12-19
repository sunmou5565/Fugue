using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Fugue")]
[assembly: AssemblyProduct("Fugue")]
[assembly: AssemblyDescription("Fugue desktop launcher")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

internal static class FugueLauncher
{
    // Electron 45.7.0 on Windows 11 build 26200+ crashes its sandboxed GPU
    // process before the main script runs. Passing --no-sandbox from this
    // launcher is the known mitigation; unaffected systems keep the sandbox.
    private const int WindowsGpuSandboxFallbackMinBuild = 26200;

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string launcherDirectory = Path.GetDirectoryName(Application.ExecutablePath);
            if (String.IsNullOrEmpty(launcherDirectory))
            {
                launcherDirectory = AppDomain.CurrentDomain.BaseDirectory;
            }

            string runtimePath = FindRuntime(launcherDirectory);
            if (runtimePath == null)
            {
                MessageBox.Show(
                    "未找到 Fugue 运行时（Fugue-electron.exe 或 Fugue-portable.exe）。请重新解压完整的发行目录。",
                    "Fugue",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }

            string arguments = BuildArguments(args);
            ProcessStartInfo startInfo = new ProcessStartInfo();
            startInfo.FileName = runtimePath;
            startInfo.Arguments = arguments;
            startInfo.WorkingDirectory = launcherDirectory;
            startInfo.UseShellExecute = false;

            Process process = Process.Start(startInfo);
            if (process == null)
            {
                throw new InvalidOperationException("无法创建 Fugue 进程。");
            }
            process.WaitForExit();
            return process.ExitCode;
        }
        catch (Exception error)
        {
            MessageBox.Show(
                "Fugue 启动失败：\r\n" + error.Message,
                "Fugue",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string FindRuntime(string directory)
    {
        string[] candidates = { "Fugue-electron.exe", "Fugue-portable.exe" };
        for (int index = 0; index < candidates.Length; index++)
        {
            string candidate = Path.Combine(directory, candidates[index]);
            if (File.Exists(candidate))
            {
                return candidate;
            }
        }
        return null;
    }

    private static string BuildArguments(string[] args)
    {
        bool useSandboxFallback = ReadWindowsBuild() >= WindowsGpuSandboxFallbackMinBuild;
        StringBuilder builder = new StringBuilder();
        if (useSandboxFallback)
        {
            builder.Append("--no-sandbox");
        }
        for (int index = 0; index < args.Length; index++)
        {
            if (builder.Length > 0)
            {
                builder.Append(' ');
            }
            builder.Append(QuoteArgument(args[index]));
        }
        return builder.ToString();
    }

    private static int ReadWindowsBuild()
    {
        try
        {
            object value = Registry.GetValue(
                @"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion",
                "CurrentBuildNumber",
                null);
            int build;
            if (value != null && Int32.TryParse(value.ToString(), out build))
            {
                return build;
            }
        }
        catch (Exception)
        {
            // Treat an unreadable build number as unaffected rather than disabling the sandbox.
        }
        return 0;
    }

    private static string QuoteArgument(string argument)
    {
        if (argument.Length != 0 && argument.IndexOfAny(new char[] { ' ', '\t', '\n', '\v', '"' }) < 0)
        {
            return argument;
        }

        StringBuilder quoted = new StringBuilder();
        quoted.Append('"');
        int backslashes = 0;
        for (int index = 0; index < argument.Length; index++)
        {
            char character = argument[index];
            if (character == '\\')
            {
                backslashes++;
            }
            else if (character == '"')
            {
                quoted.Append('\\', backslashes * 2 + 1);
                quoted.Append('"');
                backslashes = 0;
            }
            else
            {
                if (backslashes > 0)
                {
                    quoted.Append('\\', backslashes);
                    backslashes = 0;
                }
                quoted.Append(character);
            }
        }
        if (backslashes > 0)
        {
            quoted.Append('\\', backslashes * 2);
        }
        quoted.Append('"');
        return quoted.ToString();
    }
}
