using Billing.Application.Health;
using Billing.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
if (builder.Configuration["PORT"] is { } port) builder.WebHost.UseUrls($"http://127.0.0.1:{port}");
builder.Services.AddInfrastructure();

var app = builder.Build();
app.MapGet("/health", (CheckHealthUseCase health) => health.Execute());
app.Run();
