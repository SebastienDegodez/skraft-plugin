using Billing.Application.Health;

namespace Billing.UnitTest.Health;

public class CheckHealthUseCaseTests
{
    [Fact]
    public void The_service_says_it_is_up() => Assert.Equal("up", new CheckHealthUseCase().Execute().Status);
}
