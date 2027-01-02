using Microsoft.Extensions.DependencyInjection;
using Billing.Application.Health;

namespace Billing.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services) =>
        services.AddScoped<CheckHealthUseCase>();
}
