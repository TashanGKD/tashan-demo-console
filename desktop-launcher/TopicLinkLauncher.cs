using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Windows.Forms;

namespace TopicLinkLauncher
{
    public class LauncherForm : Form
    {
        private readonly string outputRoot;
        private readonly TextBox logBox;
        private readonly Label[] statusLabels;
        private readonly Timer timer;
        private readonly int[] ports = new int[] { 8090, 8787, 8788, 4001, 7860, 5173, 8000 };
        private readonly string[] names = new string[] { "工作台", "业务后端", "智能体服务", "模型调度", "数据管理", "运行台", "运行后端" };

        public LauncherForm()
        {
            outputRoot = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
            Text = "他山世界企业工作台启动器";
            Width = 760;
            Height = 570;
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular);
            BackColor = Color.FromArgb(245, 247, 251);

            var title = new Label
            {
                Text = "他山世界企业工作台",
                Font = new Font("Microsoft YaHei UI", 16F, FontStyle.Bold),
                Left = 24,
                Top = 22,
                Width = 360,
                Height = 34
            };
            Controls.Add(title);

            var sub = new Label
            {
                Text = "一键启动本机服务，保留 8090 调试入口，并提供演示前健康检查。",
                ForeColor = Color.FromArgb(82, 100, 128),
                Left = 26,
                Top = 58,
                Width = 620,
                Height = 24
            };
            Controls.Add(sub);

            var startButton = NewButton("启动/唤起服务", 24, 98, 150, true);
            startButton.Click += delegate { StartServices(); };
            Controls.Add(startButton);

            var openButton = NewButton("打开工作台", 186, 98, 120, false);
            openButton.Click += delegate { OpenUrl("http://127.0.0.1:8090/app/index.html"); };
            Controls.Add(openButton);

            var flowButton = NewButton("打开数据管理", 318, 98, 130, false);
            flowButton.Click += delegate { OpenUrl("http://127.0.0.1:8090/app/workflows.html"); };
            Controls.Add(flowButton);

            var healthButton = NewButton("快速自检", 460, 98, 100, false);
            healthButton.Click += delegate { RunHealthCheck(); };
            Controls.Add(healthButton);

            var preflightButton = NewButton("完整自检", 572, 98, 100, false);
            preflightButton.Click += delegate { StartPreflight(); };
            Controls.Add(preflightButton);

            var logsButton = NewButton("日志目录", 24, 138, 100, false);
            logsButton.Click += delegate { OpenPath(Path.Combine(outputRoot, "logs")); };
            Controls.Add(logsButton);

            var latestReportButton = NewButton("最新报告", 136, 138, 100, false);
            latestReportButton.Click += delegate { OpenLatestPreflightReport(); };
            Controls.Add(latestReportButton);

            var screenshotsButton = NewButton("截图目录", 248, 138, 100, false);
            screenshotsButton.Click += delegate { OpenPath(Path.Combine(outputRoot, "页面浏览图")); };
            Controls.Add(screenshotsButton);

            var statusPanel = new Panel
            {
                Left = 24,
                Top = 184,
                Width = 690,
                Height = 154,
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(statusPanel);

            statusLabels = new Label[ports.Length];
            for (int i = 0; i < ports.Length; i++)
            {
                var label = new Label
                {
                    Left = 18 + (i % 3) * 220,
                    Top = 18 + (i / 3) * 46,
                    Width = 205,
                    Height = 30,
                    Text = names[i] + " " + ports[i] + " · 检查中",
                    ForeColor = Color.FromArgb(82, 100, 128)
                };
                statusPanel.Controls.Add(label);
                statusLabels[i] = label;
            }

            logBox = new TextBox
            {
                Left = 24,
                Top = 358,
                Width = 690,
                Height = 160,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                BackColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(logBox);

            var hint = new Label
            {
                Left = 24,
                Top = 526,
                Width = 690,
                Height = 26,
                ForeColor = Color.FromArgb(112, 128, 152),
                Text = "说明：启动器不替代真实后端；完整自检会写入 logs/preflight-*.json。首次缺少密钥时 PowerShell 会提示输入。"
            };
            Controls.Add(hint);

            timer = new Timer();
            timer.Interval = 3000;
            timer.Tick += delegate { RefreshPorts(false); };
            timer.Start();
            Shown += delegate { RunHealthCheck(); };
        }

        private Button NewButton(string text, int left, int top, int width, bool primary)
        {
            var button = new Button
            {
                Text = text,
                Left = left,
                Top = top,
                Width = width,
                Height = 36,
                FlatStyle = FlatStyle.Flat,
                BackColor = primary ? Color.FromArgb(37, 99, 235) : Color.White,
                ForeColor = primary ? Color.White : Color.FromArgb(15, 23, 42)
            };
            button.FlatAppearance.BorderColor = Color.FromArgb(198, 210, 228);
            return button;
        }

        private void StartServices()
        {
            var script = Path.Combine(outputRoot, "启动他山平台.ps1");
            if (!File.Exists(script))
            {
                AppendLog("启动失败：未找到 " + script);
                return;
            }
            var info = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\"",
                WorkingDirectory = outputRoot,
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Normal
            };
            Process.Start(info);
            AppendLog("已调用真实启动脚本，服务状态会在下方自动刷新。");
        }

        private void RunHealthCheck()
        {
            RefreshPorts(true);
            try
            {
                using (var client = new WebClient())
                {
                    client.Encoding = Encoding.UTF8;
                    var body = client.DownloadString("http://127.0.0.1:8090/health_check");
                    AppendLog("工作台 /health_check 通过：" + Compact(body));
                    var apiBody = client.DownloadString("http://127.0.0.1:8787/api/health");
                    AppendLog("业务后端 /api/health 通过：" + Compact(apiBody));
                    var modelBody = client.DownloadString("http://127.0.0.1:8090/model-console/status");
                    AppendLog("模型调度 /model-console/status 通过：" + Compact(modelBody));
                    var flowBody = client.DownloadString("http://127.0.0.1:8090/flows");
                    AppendLog("数据管理 /flows 通过：" + Compact(flowBody));
                }
            }
            catch (Exception ex)
            {
                AppendLog("/health_check 未通过：" + ex.Message);
            }
        }

        private void StartPreflight()
        {
            var script = Path.Combine(outputRoot, "tools", "演示前自检.ps1");
            if (!File.Exists(script))
            {
                AppendLog("完整自检失败：未找到 " + script);
                return;
            }
            Directory.CreateDirectory(Path.Combine(outputRoot, "logs"));
            var info = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\"",
                WorkingDirectory = outputRoot,
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Normal
            };
            Process.Start(info);
            AppendLog("已启动完整演示前自检；结果写入 logs/preflight-*.json。");
        }

        private void OpenLatestPreflightReport()
        {
            var logDir = Path.Combine(outputRoot, "logs");
            Directory.CreateDirectory(logDir);
            var files = Directory.GetFiles(logDir, "preflight-*.json");
            if (files.Length == 0)
            {
                AppendLog("未找到 preflight-*.json，请先运行完整自检。");
                return;
            }
            Array.Sort(files, delegate (string a, string b) {
                return File.GetLastWriteTimeUtc(b).CompareTo(File.GetLastWriteTimeUtc(a));
            });
            OpenPath(files[0]);
            AppendLog("已打开最新自检报告：" + Path.GetFileName(files[0]));
        }

        private void RefreshPorts(bool verbose)
        {
            for (int i = 0; i < ports.Length; i++)
            {
                bool ok = IsPortOpen(ports[i]);
                statusLabels[i].Text = names[i] + " " + ports[i] + " · " + (ok ? "在线" : "未就绪");
                statusLabels[i].ForeColor = ok ? Color.FromArgb(18, 130, 72) : Color.FromArgb(180, 83, 9);
            }
            if (verbose) AppendLog("端口自检完成：" + DateTime.Now.ToString("HH:mm:ss"));
        }

        private bool IsPortOpen(int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var result = client.BeginConnect("127.0.0.1", port, null, null);
                    bool ok = result.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(350));
                    if (!ok) return false;
                    client.EndConnect(result);
                    return true;
                }
            }
            catch
            {
                return false;
            }
        }

        private void OpenUrl(string url)
        {
            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }

        private void OpenPath(string path)
        {
            if (Directory.Exists(path))
            {
                Process.Start(new ProcessStartInfo { FileName = path, UseShellExecute = true });
                return;
            }
            if (File.Exists(path))
            {
                Process.Start(new ProcessStartInfo { FileName = path, UseShellExecute = true });
                return;
            }
            Directory.CreateDirectory(path);
            Process.Start(new ProcessStartInfo { FileName = path, UseShellExecute = true });
        }

        private void AppendLog(string text)
        {
            logBox.AppendText("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + text + Environment.NewLine);
        }

        private string Compact(string text)
        {
            if (text == null) return "";
            text = text.Replace("\r", "").Replace("\n", " ").Trim();
            return text.Length > 180 ? text.Substring(0, 180) + "..." : text;
        }

        [STAThread]
        public static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm());
        }
    }
}
