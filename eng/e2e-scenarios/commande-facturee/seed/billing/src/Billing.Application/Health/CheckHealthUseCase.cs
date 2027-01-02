namespace Billing.Application.Health;

public sealed record Health(string Status);

public sealed class CheckHealthUseCase
{
    public Health Execute() => new("up");
}
