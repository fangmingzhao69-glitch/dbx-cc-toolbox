using System.Diagnostics;
using System.Text;
using System.Text.Json;

internal sealed class JsonLineSidecar(string executable, string? argument = null) : IDisposable
{
    private Process? process;
    private long nextRequest;

    public JsonElement Call(string method, JsonElement parameters)
    {
        var child = GetProcess();
        var id = ++nextRequest;
        try
        {
            child.StandardInput.WriteLine(JsonSerializer.Serialize(new
            {
                jsonrpc = "2.0",
                id,
                method,
                @params = parameters.ValueKind == JsonValueKind.Undefined ? (JsonElement?)null : parameters,
            }));
            var line = child.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(110)).GetAwaiter().GetResult();
            if (line is null) throw new IOException(executable + " 后端提前退出");
            using var response = JsonDocument.Parse(line);
            if (!response.RootElement.TryGetProperty("id", out var responseId) || responseId.GetInt64() != id)
                throw new IOException(executable + " 返回了错误的请求 ID");
            return response.RootElement.Clone();
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    private Process GetProcess()
    {
        if (process is { HasExited: false }) return process;
        process?.Dispose();
        var startInfo = new ProcessStartInfo
        {
            FileName = Path.Combine(AppContext.BaseDirectory, executable),
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
        };
        if (argument is not null) startInfo.ArgumentList.Add(argument);
        process = Process.Start(startInfo) ?? throw new IOException("无法启动 " + executable);
        return process;
    }

    public void Dispose()
    {
        var child = process;
        process = null;
        if (child is null) return;
        using (child)
        {
            try
            {
                child.StandardInput.Dispose();
                if (!child.WaitForExit(1500)) child.Kill();
            }
            catch (InvalidOperationException) when (child.HasExited) { }
            catch (IOException) when (child.HasExited) { }
        }
    }
}
