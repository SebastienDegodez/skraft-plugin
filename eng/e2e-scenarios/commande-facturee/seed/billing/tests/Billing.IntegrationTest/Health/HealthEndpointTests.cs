using Microsoft.AspNetCore.Mvc.Testing;

namespace Billing.IntegrationTest.Health;

public class HealthEndpointTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Health_answers_up() =>
        Assert.Equal("""{"status":"up"}""", await factory.CreateClient().GetStringAsync("/health", TestContext.Current.CancellationToken));
}
