using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using static ThrRemote.Check;

namespace ThrRemote;

internal sealed class Studio : Window
{
    const string Nameplate = "THR'd Party Remote";
    const string PageUrl = "https://studio.invalid/index.html";
    readonly WebView2 view = new() { DefaultBackgroundColor = System.Drawing.Color.FromArgb(23, 23, 25) };
    readonly Device device = new(UsbMidi.Detected, () => new UsbMidi());
    readonly Library library;
    readonly Chat chat;
    readonly SemaphoreSlim io = new(1);
    bool dirty, closing;
    int writes;

    [STAThread]
    public static void Main()
    {
        try { new Application().Run(new Studio()); }
        catch (Exception e) { MessageBox.Show(e.Message, Nameplate); }
    }
    Studio()
    {
        string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "My THR Remote");
        library = new Library(Directory.CreateDirectory(folder).FullName);
        chat = new Chat(folder);
        Title = Nameplate;
        Background = new SolidColorBrush(Color.FromRgb(23, 23, 25));
        MinWidth = 960;
        MinHeight = 640;
        Width = Math.Min(1366, SystemParameters.WorkArea.Width * .96);
        Height = Math.Min(895, SystemParameters.WorkArea.Height * .96);
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Content = view;
        Loaded += async (_, _) =>
        {
            try { await Start(); }
            catch (Exception e)
            {
                MessageBox.Show(this, e is WebView2RuntimeNotFoundException
                    ? Text("Microsoft Edge WebView2 Runtime을 설치해 주세요.", "Install Microsoft Edge WebView2 Runtime.")
                    : e.Message, Title);
                Close();
            }
        };
        Closing += async (_, e) =>
        {
            if (closing) return;
            e.Cancel = true;
            if (writes != 0) return;
            if (dirty && MessageBox.Show(this, Text("저장하지 않고 종료할까요?", "Quit without saving changes?"),
                Title, MessageBoxButton.YesNo, MessageBoxImage.Question, MessageBoxResult.No) != MessageBoxResult.Yes) return;
            closing = true;
            chat.Cancel();
            view.Dispose();
            await System.Windows.Threading.Dispatcher.Yield();
            await io.WaitAsync();
            try { device.Dispose(); }
            finally { io.Release(); Close(); }
        };
    }
    async Task Start()
    {
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(library.Root, "WebView2"));
        if (closing) return;
        await view.EnsureCoreWebView2Async(env);
        if (closing) return;
        var core = view.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.SetVirtualHostNameToFolderMapping("studio.invalid", Path.Combine(AppContext.BaseDirectory, "web"),
            CoreWebView2HostResourceAccessKind.Deny);
        bool navigated = false;
        core.NavigationStarting += (_, e) =>
        {
            e.Cancel = navigated || e.Uri != PageUrl;
            if (!e.Cancel) navigated = true;
        };
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.WebMessageReceived += Message;
        using var stream = typeof(Studio).Assembly.GetManifestResourceStream("ThrRemote.bridge.js")!;
        using var reader = new StreamReader(stream);
        await core.AddScriptToExecuteOnDocumentCreatedAsync($"window.thrLanguage = '{(Korean ? "ko" : "en")}';\n" + reader.ReadToEnd());
        if (!closing) core.Navigate(PageUrl);
    }

    async void Message(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (closing || e.Source != PageUrl) return;
        long id = 0;
        object? result = null;
        string? error = null;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            id = doc.RootElement.GetProperty("id").GetInt64();
            var args = doc.RootElement.GetProperty("request");
            string action = args.GetProperty("action").GetString() ?? throw Invalid();
            result = await Dispatch(action, args);
        }
        catch (TimeoutException) { error = Text("응답 시간이 초과되었습니다.", "The request timed out."); }
        catch (Exception ex) { error = ex.Message; }
        if (!closing) view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, result, error }));
    }

    async Task<object> Dispatch(string action, JsonElement args)
    {
        if (action.StartsWith("ai", StringComparison.Ordinal)) return await chat.Handle(action, args);
        if (action == "dirty") { dirty = args.GetProperty("value").GetBoolean(); return true; }
        const string filter = "THR preset (*.thrl6p)|*.thrl6p";
        if (action == "open")
        {
            var dialog = new OpenFileDialog { Filter = filter };
            if (dialog.ShowDialog(this) != true) return false;
            var file = new FileInfo(dialog.FileName);
            Require(file.Extension.Equals(".thrl6p", StringComparison.OrdinalIgnoreCase) && file.Length < 1_000_000);
            return File.ReadAllText(file.FullName);
        }
        if (action == "export")
        {
            string name = string.Join("-", args.GetProperty("name").GetString()!.Split(Path.GetInvalidFileNameChars()));
            var dialog = new SaveFileDialog { Filter = filter, DefaultExt = ".thrl6p", FileName = name + ".thrl6p" };
            if (dialog.ShowDialog(this) != true) return false;
            Require(Path.GetExtension(dialog.FileName).Equals(".thrl6p", StringComparison.OrdinalIgnoreCase));
            Library.Write(dialog.FileName, Encoding.UTF8.GetBytes(args.GetProperty("data").GetString()!));
            return true;
        }
        bool write = action is "save" or "favorites" or "adjust" or "recall" or "assign" or "setOutput";
        if (write) writes++;
        await io.WaitAsync();
        try
        {
            if (closing) return false;
            return await Task.Run(() => action is "init" or "save" or "favorites"
                ? library.Handle(action, args) : device.Handle(action, args, library.Backup));
        }
        finally { io.Release(); if (write) writes--; }
    }
}
